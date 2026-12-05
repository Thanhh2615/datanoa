// src/shared-rpc-scheduler.js
// Priority concurrency scheduler & rate-limit backoff for Orca plugin RPCs, plus snapshot write coalescing.

const BYPASS_METHODS = new Set([
  'query.cancel',
  'tx.rollback',
  'ssh.hostKey.resolve',
  'mcp.approval.claim',
  'mcp.approval.resolve',
  'data.copyImport.abort',
])

const BACKGROUND_METHODS = new Set([
  'ui.saveSessionSnapshot',
  'schema.countRows',
  'data.releasePageChunks',
  'logs.list',
  'ai.status.get',
  'mcp.settings.get',
  'drivers.list',
  'drivers.defaultPaths',
  'workspace.listScopes',
  'host:editor.readTypography',
  'host:storage.set',
  'host:storage.delete',
])

const RETRYABLE_READ_METHODS = new Set([
  'connections.list',
  'folders.order.get',
  'connection.credentialStatus',
  'connection.parseUri',
  'schema.listObjects',
  'schema.listObjectsCatalog',
  'schema.erGraph',
  'schema.tableDetails',
  'schema.listSchemas',
  'schema.getObjectDdl',
  'schema.exportSchemaDdl',
  'schema.countRows',
  'data.fetchPage',
  'data.fetchPageChunk',
  'data.previewChanges',
  'schema.generateDdl',
  'sqlite.scanFolder',
  'studio.readOpenIntent',
  'workspace.detectConnections',
  'workspace.listScopes',
  'query.history.list',
  'queries.saved.list',
  'tx.status',
  'drivers.list',
  'drivers.inspectLocal',
  'drivers.defaultPaths',
  'fs.listDir',
  'ui.getSessionSnapshot',
  'ui.tableDisplayState.get',
  'ui.erLayoutState.get',
  'logs.list',
  'host:workspace.readContext',
  'host:editor.readTypography',
  'host:settings.get',
  'host:storage.get',
  'host:storage.keys',
  'host:document.session',
])

const RATE_LIMIT_CODES = new Set(['rate_limited', 'too_many_requests', 'TOO_MANY_REQUESTS'])
const UNSUPPORTED_METHOD_CODES = new Set([
  'method_not_found',
  'not_implemented',
  'unsupported_method',
])

/**
 * Returns true when an RPC method is strictly read-only/idempotent and safe to auto-retry on panel IPC throttling.
 * @param {string} methodName
 */
export function isRetryableRpcMethod(methodName) {
  return RETRYABLE_READ_METHODS.has(String(methodName || ''))
}

/**
 * Returns true when an error indicates genuine host-side panel IPC rate limiting (not an upstream DB/AI 429).
 * @param {unknown} err
 */
function isGenuineHostPanelRateLimitError(err) {
  const code = err && typeof err === 'object' ? String(err.code || '') : ''
  if (RATE_LIMIT_CODES.has(code)) return true
  const msg = err && typeof err === 'object' ? String(err.message || '') : String(err || '')
  return /too many panel requests/i.test(msg)
}

/**
 * Returns true when an error indicates host-side panel RPC rate/concurrency throttling.
 * @param {unknown} err
 */
export function isPanelRateLimitError(err) {
  const code = err && typeof err === 'object' ? String(err.code || '') : ''
  if (RATE_LIMIT_CODES.has(code)) return true
  const msg = err && typeof err === 'object' ? String(err.message || '') : String(err || '')
  return /too many (?:panel )?requests|rate ?limit|throttl/i.test(msg)
}

/**
 * Returns true when an RPC failure means the host/worker does not implement the requested method.
 * @param {unknown} err
 */
export function isUnsupportedRpcMethodError(err) {
  const code = err && typeof err === 'object' ? String(err.code || '') : ''
  if (UNSUPPORTED_METHOD_CODES.has(code)) return true
  const msg = err && typeof err === 'object' ? String(err.message || '') : String(err || '')
  return /unknown.*(?:method|action|handler|rpc)|unsupported.*(?:method|action|handler|rpc)|not implemented|no handler|method not found/i.test(
    msg
  )
}

/**
 * Maps an RPC method name to its default scheduler priority tier.
 * @param {string} methodName
 * @returns {'bypass' | 'foreground' | 'background'}
 */
export function inferDefaultRpcPriority(methodName) {
  if (BYPASS_METHODS.has(methodName)) return 'bypass'
  if (BACKGROUND_METHODS.has(methodName)) return 'background'
  return 'foreground'
}

function createAbortError(message = 'Aborted') {
  const err = new Error(message)
  err.name = 'AbortError'
  return err
}

/**
 * Creates a prioritized concurrency scheduler with shared cooldown/backoff on host rate limits.
 * @param {{
 *   maxConcurrent?: number;
 *   initialMaxConcurrent?: number;
 *   bootYieldMicrotasks?: number;
 *   maxBackgroundConcurrent?: number;
 *   maxRateLimitRetries?: number;
 *   baseBackoffMs?: number;
 *   maxBackoffMs?: number;
 * }} [config]
 */
export function createPanelRpcScheduler(config = {}) {
  const maxConcurrent = Math.max(1, Number(config.maxConcurrent) || 4)
  const rawInitial = Number(config.initialMaxConcurrent)
  const initialMaxConcurrent =
    Number.isFinite(rawInitial) && rawInitial > 0
      ? Math.max(1, Math.min(maxConcurrent, Math.floor(rawInitial)))
      : maxConcurrent
  const rawBootYield = Number(config.bootYieldMicrotasks)
  const bootYieldMicrotasks =
    Number.isFinite(rawBootYield) && rawBootYield > 0 ? Math.min(8, Math.floor(rawBootYield)) : 0
  const maxBackgroundConcurrent = Math.max(1, Number(config.maxBackgroundConcurrent) || 1)
  const defaultMaxRetries =
    Number.isFinite(Number(config.maxRateLimitRetries)) ? Math.max(0, Number(config.maxRateLimitRetries)) : 3
  const baseBackoffMs = Math.max(20, Number(config.baseBackoffMs) || 120)
  const maxBackoffMs = Math.max(baseBackoffMs, Number(config.maxBackoffMs) || 1000)

  let epoch = 0
  let inFlight = 0
  let bgInFlight = 0
  let bootRamped = initialMaxConcurrent >= maxConcurrent
  let bootYieldDone = bootYieldMicrotasks === 0
  let bootYieldScheduled = false
  let cooldownUntil = 0
  let cooldownTimer = null
  const fgQueue = []
  const bgQueue = []
  const activeEntries = new Set()
  const pendingRetryTimers = new Map()

  function clearRetryTimer(entry) {
    if (!entry || entry.retryTimer === null) return
    const timer = entry.retryTimer
    entry.retryTimer = null
    pendingRetryTimers.delete(timer)
    clearTimeout(timer)
  }

  function clearCooldownTimer() {
    if (cooldownTimer !== null) {
      clearTimeout(cooldownTimer)
      cooldownTimer = null
    }
  }

  function armCooldownTimer(waitMs) {
    if (waitMs <= 0) return
    clearCooldownTimer()
    const runEpoch = epoch
    cooldownTimer = setTimeout(() => {
      cooldownTimer = null
      if (runEpoch === epoch) drainQueues()
    }, waitMs)
  }

  function removeQueuedEntry(entry) {
    const fgIdx = fgQueue.indexOf(entry)
    if (fgIdx >= 0) fgQueue.splice(fgIdx, 1)
    const bgIdx = bgQueue.indexOf(entry)
    if (bgIdx >= 0) bgQueue.splice(bgIdx, 1)
  }

  function cleanupAbort(entry) {
    if (entry.signal && entry.onAbort) {
      entry.signal.removeEventListener('abort', entry.onAbort)
      entry.onAbort = null
    }
  }

  function releaseEntrySlot(entry) {
    if (!entry.tracksSlot || entry.slotReleased) return
    entry.slotReleased = true
    inFlight = Math.max(0, inFlight - 1)
    if (entry.isBackground) bgInFlight = Math.max(0, bgInFlight - 1)
  }

  function finishQueuedEntry(entry, err, value) {
    if (entry.settled) return
    entry.settled = true
    clearRetryTimer(entry)
    cleanupAbort(entry)
    if (err !== null) entry.reject(err)
    else entry.resolve(value)
  }

  function executeAttempt(entry, runEpoch, tracksSlot) {
    entry.tracksSlot = tracksSlot
    entry.slotReleased = false
    if (runEpoch !== epoch) {
      releaseEntrySlot(entry)
      finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
      return
    }
    if (entry.signal?.aborted) {
      releaseEntrySlot(entry)
      finishQueuedEntry(entry, createAbortError(), undefined)
      return
    }

    activeEntries.add(entry)
    let attemptPromise
    try {
      attemptPromise = Promise.resolve(entry.fn())
    } catch (syncErr) {
      attemptPromise = Promise.reject(syncErr)
    }

    attemptPromise
      .then(
        (res) => {
          activeEntries.delete(entry)
          releaseEntrySlot(entry)
          if (runEpoch !== epoch) {
            finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
            drainQueues()
            return
          }
          if (tracksSlot && !bootRamped) {
            bootRamped = true
          }
          finishQueuedEntry(entry, null, res)
          drainQueues()
        },
        (err) => {
          activeEntries.delete(entry)
          releaseEntrySlot(entry)
          if (runEpoch !== epoch) {
            finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
            drainQueues()
            return
          }
          const rateLimited = entry.retryableMethod
            ? isPanelRateLimitError(err)
            : isGenuineHostPanelRateLimitError(err)
          if (!rateLimited && tracksSlot && !bootRamped) {
            bootRamped = true
          }
          const shouldRetry =
            entry.retryableMethod &&
            rateLimited &&
            entry.attempt < entry.maxRetries &&
            !entry.signal?.aborted
          if (rateLimited) {
            const expBackoff = Math.min(maxBackoffMs, baseBackoffMs * 2 ** entry.attempt)
            const rawRetryAfter =
              err && typeof err === 'object' ? Number(err.retryAfterMs) : Number.NaN
            const backoffMs =
              Number.isFinite(rawRetryAfter) && rawRetryAfter > 0
                ? Math.min(Math.max(maxBackoffMs, 5000), Math.max(expBackoff, Math.ceil(rawRetryAfter)))
                : expBackoff
            const nextCooldown = Date.now() + backoffMs
            if (nextCooldown > cooldownUntil) cooldownUntil = nextCooldown
            if (!shouldRetry) {
              armCooldownTimer(cooldownUntil - Date.now())
            } else {
              const hasBudget = !entry.deadline || Date.now() + backoffMs < entry.deadline
              if (hasBudget) {
                entry.attempt += 1
                if (tracksSlot) {
                  // Re-enqueue after cooldown so foreground still takes priority over background
                  const retryTimer = setTimeout(() => {
                    pendingRetryTimers.delete(retryTimer)
                    if (entry.retryTimer === retryTimer) entry.retryTimer = null
                    if (runEpoch !== epoch) {
                      finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
                      return
                    }
                    if (entry.settled || entry.signal?.aborted) {
                      finishQueuedEntry(entry, createAbortError(), undefined)
                      return
                    }
                    if (entry.isBackground) bgQueue.push(entry)
                    else fgQueue.unshift(entry)
                    drainQueues()
                  }, backoffMs)
                  entry.retryTimer = retryTimer
                  pendingRetryTimers.set(retryTimer, entry)
                } else {
                  const retryTimer = setTimeout(() => {
                    pendingRetryTimers.delete(retryTimer)
                    if (entry.retryTimer === retryTimer) entry.retryTimer = null
                    executeAttempt(entry, runEpoch, false)
                  }, backoffMs)
                  entry.retryTimer = retryTimer
                  pendingRetryTimers.set(retryTimer, entry)
                }
                armCooldownTimer(backoffMs)
                return
              }
            }
          }
          finishQueuedEntry(entry, err, undefined)
          drainQueues()
        }
      )
  }

  function scheduleBootYieldDrain() {
    if (bootYieldDone || bootYieldScheduled) return
    bootYieldScheduled = true
    const runEpoch = epoch
    let chain = Promise.resolve()
    for (let i = 0; i < bootYieldMicrotasks; i++) {
      chain = chain.then(() => undefined)
    }
    void chain.then(() => {
      if (runEpoch !== epoch) return
      bootYieldScheduled = false
      bootYieldDone = true
      drainQueues()
    })
  }

  function drainQueues() {
    if (!bootYieldDone) {
      if (fgQueue.length > 0 || bgQueue.length > 0) {
        scheduleBootYieldDrain()
      }
      return
    }
    const now = Date.now()
    if (now < cooldownUntil && (fgQueue.length > 0 || bgQueue.length > 0)) {
      armCooldownTimer(cooldownUntil - now)
      return
    }

    const activeMaxConcurrent = bootRamped ? maxConcurrent : initialMaxConcurrent
    while (fgQueue.length > 0 && inFlight < activeMaxConcurrent) {
      const entry = fgQueue.shift()
      if (!entry || entry.settled) continue
      if (entry.signal?.aborted) {
        finishQueuedEntry(entry, createAbortError(), undefined)
        continue
      }
      inFlight += 1
      executeAttempt(entry, entry.epoch, true)
    }

    const bgCap = activeMaxConcurrent <= 2 ? activeMaxConcurrent : activeMaxConcurrent - 1
    while (
      fgQueue.length === 0 &&
      bgQueue.length > 0 &&
      bgInFlight < maxBackgroundConcurrent &&
      inFlight < bgCap
    ) {
      const entry = bgQueue.shift()
      if (!entry || entry.settled) continue
      if (entry.signal?.aborted) {
        finishQueuedEntry(entry, createAbortError(), undefined)
        continue
      }
      inFlight += 1
      bgInFlight += 1
      executeAttempt(entry, entry.epoch, true)
    }
  }

  function schedule(fn, opts = {}) {
    const priority =
      opts.priority === 'bypass' || opts.priority === 'background' ? opts.priority : 'foreground'
    if (opts.signal?.aborted) {
      return Promise.reject(createAbortError())
    }
    const methodName = typeof opts.method === 'string' ? opts.method.trim() : ''
    const retryableMethod = methodName ? isRetryableRpcMethod(methodName) : false
    const maxRetries = !retryableMethod
      ? 0
      : Number.isFinite(Number(opts.maxRetries))
        ? Math.max(0, Number(opts.maxRetries))
        : priority === 'background'
          ? 0
          : defaultMaxRetries
    const timeoutMs = Number(opts.timeoutMs)
    const deadline = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Date.now() + timeoutMs : 0

    return new Promise((resolve, reject) => {
      const entry = {
        fn,
        resolve,
        reject,
        isBackground: priority === 'background',
        priority,
        retryableMethod,
        tracksSlot: false,
        slotReleased: false,
        signal: opts.signal,
        onAbort: null,
        attempt: 0,
        maxRetries,
        deadline,
        epoch,
        settled: false,
        retryTimer: null,
      }

      if (opts.signal) {
        entry.onAbort = () => {
          removeQueuedEntry(entry)
          finishQueuedEntry(entry, createAbortError(), undefined)
        }
        opts.signal.addEventListener('abort', entry.onAbort, { once: true })
      }

      if (priority === 'bypass') {
        executeAttempt(entry, entry.epoch, false)
        return
      }
      if (entry.isBackground) {
        bgQueue.push(entry)
      } else {
        fgQueue.push(entry)
      }
      drainQueues()
    })
  }

  function reset() {
    epoch += 1
    bootRamped = initialMaxConcurrent >= maxConcurrent
    bootYieldDone = bootYieldMicrotasks === 0
    bootYieldScheduled = false
    cooldownUntil = 0
    clearCooldownTimer()
    const retryEntries = Array.from(pendingRetryTimers.entries())
    pendingRetryTimers.clear()
    for (const [timer, entry] of retryEntries) {
      clearTimeout(timer)
      if (entry.retryTimer === timer) entry.retryTimer = null
      finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
    }
    const queued = fgQueue.splice(0).concat(bgQueue.splice(0))
    for (const entry of queued) {
      finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
    }
    for (const entry of Array.from(activeEntries)) {
      finishQueuedEntry(entry, createAbortError('RPC scheduler reset'), undefined)
    }
  }

  return {
    schedule,
    reset,
    dispose: reset,
  }
}

/**
 * Coalesces bursts of `ui.saveSessionSnapshot` patches (viewState / dataCache) within a microtask
 * and serializes in-flight writes so at most one save runs at a time, preserving strict monotonic order.
 * @param {(patch: Record<string, unknown>, meta?: { sync: boolean; seq: number }) => Promise<unknown> | void} sendFn
 */
export function createSessionSnapshotCoalescer(sendFn) {
  let pendingPatch = null
  let microtaskScheduled = false
  let inFlight = false
  let urgentFlushPending = false
  let flushSeq = 0
  let disposed = false

  function mergePatch(patch) {
    if (!patch || typeof patch !== 'object') return
    pendingPatch = pendingPatch ? { ...pendingPatch, ...patch } : { ...patch }
  }

  function dispatchPayload(payload, isSync) {
    inFlight = true
    const seq = ++flushSeq
    const onSettled = () => {
      inFlight = false
      if (urgentFlushPending && pendingPatch) {
        urgentFlushPending = false
        const nextPayload = pendingPatch
        pendingPatch = null
        dispatchPayload(nextPayload, true)
        return
      }
      if (disposed || !pendingPatch) {
        urgentFlushPending = false
        return
      }
      if (!microtaskScheduled) {
        microtaskScheduled = true
        Promise.resolve().then(drain)
      }
    }
    try {
      Promise.resolve(sendFn(payload, { sync: isSync, seq }))
        .catch(() => {})
        .finally(onSettled)
    } catch {
      onSettled()
    }
  }

  function drain() {
    microtaskScheduled = false
    if (disposed || inFlight || !pendingPatch) return
    const payload = pendingPatch
    pendingPatch = null
    const isSync = urgentFlushPending
    urgentFlushPending = false
    dispatchPayload(payload, isSync)
  }

  function enqueue(patch) {
    if (disposed) return
    mergePatch(patch)
    if (!inFlight && !microtaskScheduled) {
      microtaskScheduled = true
      Promise.resolve().then(drain)
    }
  }

  function flushSync() {
    if (disposed || !pendingPatch) return
    if (inFlight) {
      urgentFlushPending = true
      return
    }
    const payload = pendingPatch
    pendingPatch = null
    urgentFlushPending = false
    dispatchPayload(payload, true)
  }

  function reset() {
    disposed = true
    microtaskScheduled = false
    if (inFlight && urgentFlushPending && pendingPatch) {
      // Preserve the queued terminal urgent flush (e.g. unload/destroy `{ dataCache: null }`)
      // so `onSettled()` still dispatches it once the in-flight snapshot settles.
      return
    }
    pendingPatch = null
    urgentFlushPending = false
  }

  return {
    enqueue,
    flushSync,
    reset,
  }
}

const bulkSettingsSupportByApi = new WeakMap()

/**
 * Reads Orca plugin settings with minimal host IPC round-trips:
 * - Single key: one scheduled `settings.get(key)` call.
 * - Multiple keys: one scheduled `settings.get()` snapshot call, falling back sequentially
 *   per key only for minimal test mocks where `get()` without arguments returns a non-object.
 * @param {{ get?: (key?: string) => unknown } | null | undefined} settingsApi
 * @param {readonly string[]} keys
 * @param {<T>(fn: () => Promise<T> | T, opts?: { method?: string; priority?: 'bypass' | 'foreground' | 'background' }) => Promise<T>} [scheduleFn]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readCoalescedOrcaSettings(settingsApi, keys, scheduleFn) {
  if (!settingsApi || typeof settingsApi.get !== 'function') return {}
  const keyList = Array.isArray(keys)
    ? keys.filter((k) => typeof k === 'string' && k.length > 0)
    : []
  const runScheduled = (fn) =>
    typeof scheduleFn === 'function'
      ? scheduleFn(() => Promise.resolve(fn()), {
          method: 'host:settings.get',
          priority: 'foreground',
        })
      : Promise.resolve(fn())

  if (keyList.length === 1) {
    try {
      const val = await runScheduled(() => settingsApi.get(keyList[0]))
      return val !== undefined ? { [keyList[0]]: val } : {}
    } catch {
      return {}
    }
  }

  const cachedBulkSupport = bulkSettingsSupportByApi.get(settingsApi)
  if (cachedBulkSupport !== false) {
    let snapshot
    let aborted = false
    let rateLimited = false
    try {
      snapshot = await runScheduled(() => settingsApi.get())
    } catch (err) {
      aborted = Boolean(err && typeof err === 'object' && err.name === 'AbortError')
      rateLimited = isPanelRateLimitError(err)
      snapshot = undefined
    }

    if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)) {
      bulkSettingsSupportByApi.set(settingsApi, true)
      if (keyList.length === 0) return { ...snapshot }
      const out = {}
      for (const key of keyList) {
        if (Object.prototype.hasOwnProperty.call(snapshot, key)) {
          out[key] = snapshot[key]
        }
      }
      return out
    }

    if (aborted || rateLimited) return {}
    bulkSettingsSupportByApi.set(settingsApi, false)
  }

  if (keyList.length === 0) return {}

  const out = {}
  for (const key of keyList) {
    try {
      const val = await runScheduled(() => settingsApi.get(key))
      if (val !== undefined) out[key] = val
    } catch (err) {
      if (
        (err && typeof err === 'object' && err.name === 'AbortError') ||
        isPanelRateLimitError(err)
      ) {
        break
      }
    }
  }
  return out
}
