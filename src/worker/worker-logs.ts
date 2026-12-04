// src/worker/worker-logs.ts
// Bounded, credential-scrubbed in-memory runtime log ring buffer & Orca worker log wrapper.

import type { OrcaWorkerApi } from 'orca/worker'
import { scrubDriverErrorText } from '../drivers/common/sql-credentials'
import type {
  PluginLogEntry,
  PluginLogLevel,
  PluginLogsSnapshot,
  PluginLogsUpdatedEvent,
} from '../protocol'
import { scrubSensitiveText } from '../shared-sql-safety.js'
import type { WorkerRegisterHandler } from './worker-utils'

export const DEFAULT_MAX_LOG_ENTRIES = 400
export const DEFAULT_MAX_LOG_MESSAGE_CHARS = 1500
export const DEFAULT_LOG_NOTIFY_DELAY_MS = 250

const BRACKET_SOURCE_RE = /^\s*\[([A-Za-z0-9_.-]{1,32})\]\s*(.*)$/
const ERROR_SIGNAL_RE =
  /\b(error|failed|failure|fatal|exception|denied|refused|timeout|timed out|aborted|unreachable|invalid|rejected)\b/i
const WARN_SIGNAL_RE = /\b(warn|warning|stale|retry|retrying|fallback|skipped|deprecated|cancelled|canceled)\b/i
const LOG_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

export interface WorkerLogBufferOptions {
  maxEntries?: number
  maxMessageChars?: number
  notifyDelayMs?: number
  onNotify?: (summary: PluginLogsUpdatedEvent) => void
}

function clampPositiveInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  const intVal = Math.trunc(raw)
  if (intVal < min) return min
  if (intVal > max) return max
  return intVal
}

/**
 * Redacts credentials/tokens and normalizes control characters / whitespace into a bounded single-line log string.
 */
export function sanitizePluginLogMessage(
  rawMessage: unknown,
  maxChars = DEFAULT_MAX_LOG_MESSAGE_CHARS
): string {
  const rawStr =
    typeof rawMessage === 'string'
      ? rawMessage
      : rawMessage instanceof Error
        ? rawMessage.message
        : String(rawMessage ?? '')
  const normalizedWhitespace = rawStr
    .replace(LOG_CONTROL_CHARS_RE, '')
    .replace(/\r?\n+/g, ' ')
    .trim()
  if (!normalizedWhitespace) return ''
  const scrubbed = scrubDriverErrorText(
    scrubSensitiveText(normalizedWhitespace, { stripOpaqueFragment: true })
  )
  const cap = clampPositiveInt(maxChars, DEFAULT_MAX_LOG_MESSAGE_CHARS, 40, 8000)
  if (scrubbed.length <= cap) return scrubbed
  return `${scrubbed.slice(0, Math.max(0, cap - 3))}...`
}

function parseLogMetadata(
  sanitizedMessage: string,
  explicitLevel?: PluginLogLevel,
  explicitSource?: string
): { source: string; body: string; level: PluginLogLevel } {
  let source = typeof explicitSource === 'string' && explicitSource.trim() ? explicitSource.trim().slice(0, 32) : ''
  let body = sanitizedMessage
  const bracketMatch = BRACKET_SOURCE_RE.exec(sanitizedMessage)
  if (bracketMatch) {
    if (!source) source = bracketMatch[1]
    body = bracketMatch[2].trim() || sanitizedMessage
  }
  if (!source) {
    source = sanitizedMessage.startsWith('Datanoa:') ? 'Command' : 'Worker'
  }
  let level: PluginLogLevel
  if (explicitLevel === 'info' || explicitLevel === 'warn' || explicitLevel === 'error') {
    level = explicitLevel
  } else if (ERROR_SIGNAL_RE.test(sanitizedMessage)) {
    level = 'error'
  } else if (WARN_SIGNAL_RE.test(sanitizedMessage)) {
    level = 'warn'
  } else {
    level = 'info'
  }
  return { source, body, level }
}

/**
 * In-memory ring buffer storing recent sanitized plugin logs with coalesced update notifications.
 */
export class WorkerLogBuffer {
  private readonly maxEntries: number
  private readonly maxMessageChars: number
  private readonly notifyDelayMs: number
  private onNotify?: (summary: PluginLogsUpdatedEvent) => void
  private entries: PluginLogEntry[] = []
  private seq = 0
  private droppedCount = 0
  private notifyTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor(options: WorkerLogBufferOptions = {}) {
    this.maxEntries = clampPositiveInt(options.maxEntries, DEFAULT_MAX_LOG_ENTRIES, 1, 2000)
    this.maxMessageChars = clampPositiveInt(
      options.maxMessageChars,
      DEFAULT_MAX_LOG_MESSAGE_CHARS,
      40,
      8000
    )
    this.notifyDelayMs = clampPositiveInt(options.notifyDelayMs, DEFAULT_LOG_NOTIFY_DELAY_MS, 0, 10_000)
    this.onNotify = options.onNotify
  }

  setNotifier(fn: ((summary: PluginLogsUpdatedEvent) => void) | undefined): void {
    this.onNotify = fn
  }

  append(
    rawMessage: unknown,
    options?: { level?: PluginLogLevel; source?: string; ts?: number }
  ): PluginLogEntry | null {
    if (this.disposed) return null
    const safeFull = sanitizePluginLogMessage(rawMessage, this.maxMessageChars)
    if (!safeFull) return null
    const { source, body, level } = parseLogMetadata(safeFull, options?.level, options?.source)
    this.seq += 1
    const entry: PluginLogEntry = {
      seq: this.seq,
      ts: typeof options?.ts === 'number' && Number.isFinite(options.ts) ? options.ts : Date.now(),
      level,
      source,
      message: body,
    }
    this.entries.push(entry)
    while (this.entries.length > this.maxEntries) {
      this.entries.shift()
      this.droppedCount += 1
    }
    this.scheduleNotify()
    return entry
  }

  getSummary(): PluginLogsUpdatedEvent {
    let errorCount = 0
    let warnCount = 0
    for (const item of this.entries) {
      if (item.level === 'error') errorCount += 1
      else if (item.level === 'warn') warnCount += 1
    }
    return {
      latestSeq: this.seq,
      totalCount: this.entries.length,
      errorCount,
      warnCount,
    }
  }

  snapshot(query?: {
    sinceSeq?: number
    level?: PluginLogLevel | 'all'
    limit?: number
  }): PluginLogsSnapshot {
    const sinceSeq =
      typeof query?.sinceSeq === 'number' && Number.isFinite(query.sinceSeq)
        ? Math.max(0, Math.trunc(query.sinceSeq))
        : 0
    const levelFilter =
      query?.level === 'info' || query?.level === 'warn' || query?.level === 'error'
        ? query.level
        : 'all'
    const limit = clampPositiveInt(query?.limit, this.maxEntries, 1, this.maxEntries)
    const filtered = this.entries.filter(
      (entry) => entry.seq > sinceSeq && (levelFilter === 'all' || entry.level === levelFilter)
    )
    const sliced = filtered.length > limit ? filtered.slice(filtered.length - limit) : filtered
    const summary = this.getSummary()
    return {
      entries: sliced.map((item) => ({ ...item })),
      latestSeq: summary.latestSeq,
      totalCount: summary.totalCount,
      droppedCount: this.droppedCount,
      maxEntries: this.maxEntries,
      errorCount: summary.errorCount,
      warnCount: summary.warnCount,
    }
  }

  clear(): { ok: true; cleared: number; latestSeq: number } {
    const cleared = this.entries.length
    this.entries = []
    this.droppedCount = 0
    this.scheduleNotify()
    return { ok: true, cleared, latestSeq: this.seq }
  }

  private scheduleNotify(): void {
    if (this.disposed || !this.onNotify) return
    if (this.notifyDelayMs === 0) {
      this.emitSummary()
      return
    }
    if (this.notifyTimer !== null) return
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null
      this.emitSummary()
    }, this.notifyDelayMs)
  }

  private emitSummary(): void {
    if (this.disposed || !this.onNotify) return
    try {
      this.onNotify(this.getSummary())
    } catch {
      // Never propagate panel broadcast errors from logging path
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.notifyTimer !== null) {
      clearTimeout(this.notifyTimer)
      this.notifyTimer = null
    }
    this.entries = []
    this.onNotify = undefined
  }
}

/**
 * Wraps `orca.log` so every worker log line is credential-scrubbed, retained in `buffer`,
 * and still forwarded to Orca's host `orca.log(...)`.
 */
export function createLoggedOrcaApi(rawOrca: OrcaWorkerApi, buffer: WorkerLogBuffer): OrcaWorkerApi {
  buffer.setNotifier((summary) => {
    try {
      rawOrca.panels?.post?.('logs.updated', summary)
    } catch {
      // Optional event bus in test/minimal hosts
    }
  })
  const loggedLog = (message: string): void => {
    const safeText = sanitizePluginLogMessage(message)
    if (!safeText) return
    buffer.append(safeText)
    try {
      rawOrca.log?.(safeText)
    } catch {
      // Ignore host logger failures
    }
  }
  // Orca freezes rawOrca before activate(), making `log` non-writable and non-configurable,
  // which causes a Proxy over rawOrca to throw a [[Get]] invariant TypeError.
  return {
    get api() {
      return rawOrca.api
    },
    get commands() {
      return rawOrca.commands
    },
    get events() {
      return rawOrca.events
    },
    get hooks() {
      return rawOrca.hooks
    },
    get host() {
      return rawOrca.host
    },
    get panels() {
      return rawOrca.panels
    },
    get storage() {
      return rawOrca.storage
    },
    get settings() {
      return rawOrca.settings
    },
    get secrets() {
      return rawOrca.secrets
    },
    get grantedCapabilities() {
      return rawOrca.grantedCapabilities
    },
    log: loggedLog,
  }
}

export function registerLogHandlers(
  registerHandler: WorkerRegisterHandler,
  buffer: WorkerLogBuffer
): void {
  registerHandler('logs.list', (input) => {
    const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
    const sinceSeq = typeof raw.sinceSeq === 'number' ? raw.sinceSeq : undefined
    const level =
      raw.level === 'info' || raw.level === 'warn' || raw.level === 'error' || raw.level === 'all'
        ? raw.level
        : 'all'
    const limit = typeof raw.limit === 'number' ? raw.limit : undefined
    return buffer.snapshot({ sinceSeq, level, limit })
  })

  registerHandler('logs.clear', () => {
    return buffer.clear()
  })
}

const SAFE_ERROR_CODE_RE = /^[A-Za-z0-9_.:-]{1,40}$/
const SAFE_SQL_STATE_RE = /^[A-Za-z0-9]{2,12}$/

function classifyQueryFailureCategory(err: unknown, code: string): string {
  const lowerCode = code.toLowerCase()
  const name =
    err && typeof err === 'object' && typeof (err as { name?: unknown }).name === 'string'
      ? (err as { name: string }).name.toLowerCase()
      : ''
  const rawMsg =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : String(err ?? '')
  const lowerMsg = rawMsg.toLowerCase()
  if (lowerCode === 'cancelled' || name === 'aborterror' || /\b(cancel|aborted)\b/.test(lowerMsg)) {
    return 'cancelled'
  }
  if (
    lowerCode === 'timeout' ||
    lowerCode.includes('timedout') ||
    /\b(timeout|timed out)\b/.test(lowerMsg)
  ) {
    return 'timeout'
  }
  if (
    (err && typeof err === 'object' && (err as { tlsFailure?: unknown }).tlsFailure) ||
    lowerCode.includes('cert') ||
    lowerCode.includes('tls') ||
    lowerCode.includes('ssl')
  ) {
    return 'tls'
  }
  if (
    lowerCode === 'econnrefused' ||
    lowerCode === 'econnreset' ||
    lowerCode === 'enotfound' ||
    lowerCode === 'ehostunreach' ||
    lowerCode === 'epipe' ||
    /\b(econnrefused|econnreset|enotfound|connection refused|socket hang up)\b/.test(lowerMsg)
  ) {
    return 'network'
  }
  if (
    lowerCode === 'not_permitted' ||
    /\b(permission denied|not permitted|unauthorized|authentication failed|access denied)\b/.test(lowerMsg)
  ) {
    return 'auth'
  }
  if (lowerCode.startsWith('42') || lowerCode === 'er_parse_error' || /\bsyntax error\b/.test(lowerMsg)) {
    return 'syntax'
  }
  if (lowerCode.startsWith('23') || /\bconstraint\b/.test(lowerMsg)) {
    return 'constraint'
  }
  return 'execution error'
}

/**
 * Formats a structured, zero-SQL/zero-table/zero-secret query failure line for `orca.log`.
 */
export function formatSafeQueryFailureLog(driver: unknown, err: unknown): string {
  const safeDriver =
    typeof driver === 'string' && SAFE_ERROR_CODE_RE.test(driver.trim())
      ? driver.trim()
      : 'database'
  const rec = err && typeof err === 'object' ? (err as Record<string, unknown>) : null
  const rawCode = typeof rec?.code === 'string' ? rec.code.trim() : ''
  const code = SAFE_ERROR_CODE_RE.test(rawCode) ? rawCode : ''
  const rawSqlState = typeof rec?.sqlState === 'string' ? rec.sqlState.trim() : ''
  const sqlState = SAFE_SQL_STATE_RE.test(rawSqlState) ? rawSqlState : ''
  const errno =
    typeof rec?.errno === 'number' && Number.isFinite(rec.errno) ? Math.trunc(rec.errno) : null
  const tlsRec =
    rec?.tlsFailure && typeof rec.tlsFailure === 'object'
      ? (rec.tlsFailure as Record<string, unknown>)
      : null
  const rawTlsCode =
    typeof tlsRec?.code === 'string'
      ? tlsRec.code.trim()
      : typeof tlsRec?.kind === 'string'
        ? tlsRec.kind.trim()
        : ''
  const tlsCode = SAFE_ERROR_CODE_RE.test(rawTlsCode) ? rawTlsCode : ''

  const category = classifyQueryFailureCategory(err, code || tlsCode)
  const parts: string[] = [safeDriver, category]
  if (code) parts.push(`code=${code}`)
  if (sqlState && sqlState !== code) parts.push(`sqlState=${sqlState}`)
  if (errno !== null) parts.push(`errno=${errno}`)
  if (tlsCode && tlsCode !== code) parts.push(`tls=${tlsCode}`)
  return `[Query] Execution failed (${parts.join(', ')})`
}
