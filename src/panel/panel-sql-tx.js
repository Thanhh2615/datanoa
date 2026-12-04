// src/panel/panel-sql-tx.js
// Side Panel Manual Transaction Toolbar & lifecycle controller backed by tx.* RPCs

import { t } from '../shared-i18n.js'

const DEFAULT_TX_STATE = {
  active: false,
  autoCommit: true,
  statementCount: 0,
  supported: false,
}

const SVG_NS = 'http://www.w3.org/2000/svg'

function createChevronSvg() {
  const svg =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, 'svg')
      : document.createElement('svg')
  svg.setAttribute('width', '11')
  svg.setAttribute('height', '11')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2.2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  const poly =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, 'polyline')
      : document.createElement('polyline')
  poly.setAttribute('points', '9 18 15 12 9 6')
  svg.appendChild(poly)
  return svg
}

function describeError(err) {
  return err instanceof Error ? err.message : String(err || '')
}

export function createPanelTransactionController(ctx) {
  const {
    rpc,
    getActiveConn,
    isReadOnly,
    isQueryRunning,
    showBanner,
    onTransactionSettled,
  } = ctx

  let groupEl = null
  let trayMountEl = null
  let toggleBtn = null
  let toggleDotEl = null
  let toggleLabelEl = null
  let toggleChevEl = null
  let trayEl = null
  let autoCommitBtn = null
  let beginBtn = null
  let commitBtn = null
  let rollbackBtn = null
  let badgeEl = null

  let txState = { ...DEFAULT_TX_STATE }
  let isExpanded = false
  let busy = false
  let refreshSeq = 0
  let contextGeneration = 0
  let destroyed = false
  const knownTxTokens = new Map()
  const cleanups = []

  function getActiveConnId() {
    return getActiveConn?.()?.id || null
  }

  function recordToken(connId, res) {
    if (!connId || !res || typeof res !== 'object') return
    if (typeof res.txToken === 'number' && Number.isFinite(res.txToken)) {
      knownTxTokens.set(connId, res.txToken)
    } else if (!res.active && res.autoCommit) {
      knownTxTokens.delete(connId)
    }
  }

  function applyStateResponse(connId, res) {
    if (!res || typeof res !== 'object') {
      txState = { ...DEFAULT_TX_STATE }
      updateToolbar()
      return
    }
    txState = {
      active: Boolean(res.active),
      autoCommit: res.autoCommit !== false,
      statementCount: Number.isFinite(res.statementCount) ? Number(res.statementCount) : 0,
      supported: Boolean(res.supported),
    }
    recordToken(connId, res)
    if (txState.active && !isExpanded) {
      isExpanded = true
    }
    updateToolbar()
  }

  function syncDrawerState() {
    if (!groupEl || !toggleBtn || !trayEl) return
    const expanded = isExpanded && !toggleBtn.disabled
    groupEl.classList.toggle('is-expanded', expanded)
    toggleBtn.setAttribute('aria-expanded', String(expanded))
    trayEl.setAttribute('aria-hidden', String(!expanded))
    trayEl.hidden = !expanded
    if (trayMountEl) {
      trayMountEl.hidden = !expanded
      trayMountEl.classList.toggle('is-open', expanded && txState.active)
      trayMountEl.classList.toggle('is-manual', expanded && !txState.active && !txState.autoCommit)
    }
    const tabIdx = expanded ? 0 : -1
    for (const btn of [autoCommitBtn, beginBtn, commitBtn, rollbackBtn]) {
      if (btn) btn.tabIndex = tabIdx
    }
  }

  function getDisabledReason() {
    const connId = getActiveConnId()
    if (!connId) return t('panel.tx.noActiveConnReason')
    if (isReadOnly?.()) return t('panel.tx.readOnlyReason')
    if (!txState.supported) return t('panel.tx.notSupportedReason')
    if (busy) return t('panel.tx.inProgressReason')
    if (isQueryRunning?.()) return t('panel.tx.queryRunningReason')
    return ''
  }

  function updateToolbar() {
    if (!groupEl || !toggleBtn) return
    const connId = getActiveConnId()
    const readOnly = Boolean(isReadOnly?.())
    const queryBusy = Boolean(isQueryRunning?.())
    const supported = Boolean(connId && !readOnly && txState.supported)
    const controlsLocked = !supported || busy || queryBusy
    const reason = getDisabledReason()

    toggleBtn.disabled = !supported
    toggleBtn.classList.toggle('is-open', supported && txState.active)
    toggleBtn.classList.toggle('is-manual', supported && !txState.active && !txState.autoCommit)

    if (toggleLabelEl) {
      if (supported && txState.active) {
        toggleLabelEl.textContent = t('panel.tx.openBadge')
      } else if (supported && !txState.autoCommit) {
        toggleLabelEl.textContent = t('panel.tx.manualTxLabel')
      } else {
        toggleLabelEl.textContent = t('panel.tx.txLabel')
      }
    }

    if (!supported) {
      isExpanded = false
      toggleBtn.title = t('panel.tx.controlsLockedTitle', {
        reason: reason || t('panel.tx.notSupportedReason'),
      })
    } else {
      toggleBtn.title = isExpanded ? t('panel.tx.collapseTitle') : t('panel.tx.toggleTitle')
    }

    if (autoCommitBtn) {
      const manual = !txState.autoCommit
      autoCommitBtn.classList.toggle('active', manual)
      autoCommitBtn.setAttribute('aria-pressed', String(manual))
      autoCommitBtn.textContent = manual
        ? t('panel.tx.manualTxLabel')
        : t('panel.tx.autoCommitBtn')
      autoCommitBtn.disabled = controlsLocked || txState.active
      autoCommitBtn.title = txState.active
        ? t('panel.tx.commitBlockedTitle')
        : controlsLocked
          ? t('panel.tx.controlsLockedTitle', { reason })
          : manual
            ? t('panel.tx.autoCommitOffTitle')
            : t('panel.tx.autoCommitOnTitle')
    }

    if (beginBtn) {
      beginBtn.disabled = controlsLocked || txState.active
      beginBtn.title = txState.active
        ? t('panel.tx.txAlreadyOpenTitle')
        : controlsLocked
          ? t('panel.tx.controlsLockedTitle', { reason })
          : t('panel.tx.beginTitle')
    }

    if (commitBtn) {
      commitBtn.disabled = controlsLocked || !txState.active
      commitBtn.title = !txState.active
        ? t('panel.tx.noActiveTxTitle')
        : controlsLocked
          ? t('panel.tx.controlsLockedTitle', { reason })
          : t('panel.tx.commitTitle')
    }

    if (rollbackBtn) {
      rollbackBtn.disabled = controlsLocked || !txState.active
      rollbackBtn.title = !txState.active
        ? t('panel.tx.noActiveTxTitle')
        : controlsLocked
          ? t('panel.tx.controlsLockedTitle', { reason })
          : t('panel.tx.rollbackTitle')
    }

    if (badgeEl) {
      if (supported && txState.active) {
        badgeEl.hidden = false
        badgeEl.textContent =
          txState.statementCount > 0
            ? t('panel.tx.openCount', { count: txState.statementCount })
            : t('panel.tx.openLabel')
      } else {
        badgeEl.hidden = true
      }
    }

    syncDrawerState()
  }

  function toggleDrawer() {
    if (!toggleBtn || toggleBtn.disabled) {
      isExpanded = false
      syncDrawerState()
      return
    }
    isExpanded = !isExpanded
    updateToolbar()
  }

  async function refreshState(connIdOverride) {
    const connId = connIdOverride !== undefined ? connIdOverride : getActiveConnId()
    const seq = ++refreshSeq
    const gen = contextGeneration
    if (!connId) {
      txState = { ...DEFAULT_TX_STATE }
      updateToolbar()
      return
    }
    try {
      const res = await rpc('tx.status', { connectionId: connId })
      if (destroyed || seq !== refreshSeq || gen !== contextGeneration || getActiveConnId() !== connId) {
        return
      }
      applyStateResponse(connId, res)
    } catch {
      if (destroyed || seq !== refreshSeq || gen !== contextGeneration || getActiveConnId() !== connId) {
        return
      }
      txState = { ...DEFAULT_TX_STATE }
      updateToolbar()
    }
  }

  let activeOpenTxOp = null

  async function runTxAction(method, payload, opts) {
    const connId = getActiveConnId()
    if (!connId || destroyed || busy || isReadOnly?.() || isQueryRunning?.()) return
    const gen = contextGeneration
    const isCurrent = () => !destroyed && gen === contextGeneration && getActiveConnId() === connId
    const isOpeningTx =
      method === 'tx.begin' || (method === 'tx.setAutoCommit' && payload?.enabled === false)
    const openOp = isOpeningTx ? { connId, gen, rolledBack: false } : null
    if (openOp) activeOpenTxOp = openOp
    busy = true
    updateToolbar()
    try {
      const res = await rpc(method, { connectionId: connId, ...payload })
      if (!isCurrent()) {
        if (res?.active || res?.autoCommit === false) {
          if (!openOp || !openOp.rolledBack || (typeof res.txToken === 'number' && Number.isFinite(res.txToken))) {
            if (openOp) openOp.rolledBack = true
            issueCleanupRollback(connId, res.txToken, { fromStaleResponse: true })
          }
        }
        return
      }
      refreshSeq += 1
      applyStateResponse(connId, res)
      if (opts?.successMsg) {
        showBanner?.(opts.successMsg, opts.bannerTone || 'success')
      }
      if (opts?.settled) {
        onTransactionSettled?.(connId)
      }
    } catch (err) {
      if (!isCurrent()) {
        if (openOp && !openOp.rolledBack && err && err.name === 'AbortError') {
          openOp.rolledBack = true
          issueCleanupRollback(connId, undefined, { fromStaleResponse: true })
        }
        return
      }
      const errTitle = opts?.errorTitle || t('panel.tx.errorTitle')
      showBanner?.(
        t('panel.tx.errorPrefix', { title: errTitle, message: describeError(err) }),
        'danger'
      )
      void refreshState(connId)
    } finally {
      if (openOp && activeOpenTxOp === openOp) {
        activeOpenTxOp = null
      }
      if (gen === contextGeneration) {
        busy = false
        if (isCurrent()) updateToolbar()
      }
    }
  }

  async function begin() {
    await runTxAction('tx.begin', {}, {
      successMsg: t('panel.tx.startedStatus'),
      bannerTone: 'neutral',
      errorTitle: t('panel.tx.errorTitle'),
    })
  }

  async function commit() {
    await runTxAction('tx.commit', {}, {
      successMsg: t('panel.tx.committedStatus'),
      bannerTone: 'success',
      errorTitle: t('panel.tx.commitFailedTitle'),
      settled: true,
    })
  }

  async function rollback() {
    await runTxAction('tx.rollback', {}, {
      successMsg: t('panel.tx.rolledBackStatus'),
      bannerTone: 'neutral',
      errorTitle: t('panel.tx.rollbackFailedTitle'),
      settled: true,
    })
  }

  async function toggleAutoCommit() {
    const nextEnabled = !txState.autoCommit
    await runTxAction(
      'tx.setAutoCommit',
      { enabled: nextEnabled },
      {
        successMsg: nextEnabled
          ? t('panel.tx.autoCommitEnabled')
          : t('panel.tx.autoCommitDisabled'),
        bannerTone: 'neutral',
        errorTitle: t('panel.tx.errorTitle'),
      }
    )
  }

  function issueCleanupRollback(connId, explicitToken, opts) {
    if (!connId) return
    const hasExplicitToken = typeof explicitToken === 'number' && Number.isFinite(explicitToken)
    let txToken
    if (opts?.fromStaleResponse) {
      if (hasExplicitToken) {
        txToken = explicitToken
        if (knownTxTokens.get(connId) === txToken) {
          knownTxTokens.delete(connId)
        }
      } else if (knownTxTokens.has(connId)) {
        // A newer transaction token is already tracked for this connection; avoid tokenless rollback.
        return
      }
    } else {
      txToken = hasExplicitToken ? explicitToken : knownTxTokens.get(connId)
      if (!hasExplicitToken || knownTxTokens.get(connId) === txToken) {
        knownTxTokens.delete(connId)
      }
    }
    try {
      const promise = rpc('tx.rollback', {
        connectionId: connId,
        onlyIfOwner: true,
        ...(txToken !== undefined ? { txToken } : {}),
      })
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {})
      }
    } catch {
      // Best-effort unload/switch cleanup
    }
  }

  function hasActiveOrManualTx() {
    return Boolean(txState.supported && (txState.active || !txState.autoCommit))
  }

  function resetForConnectionSwitch(prevConnId) {
    const shouldRollback = Boolean(prevConnId && hasActiveOrManualTx())
    contextGeneration += 1
    refreshSeq += 1
    busy = false
    isExpanded = false
    txState = { ...DEFAULT_TX_STATE }
    updateToolbar()
    if (shouldRollback) {
      issueCleanupRollback(prevConnId)
    }
  }

  function rollbackOnUnload(opts = {}) {
    const connId = getActiveConnId()
    const shouldRollback = Boolean(connId && hasActiveOrManualTx())
    const pendingOpen =
      opts?.includeInFlightOpen && activeOpenTxOp && !activeOpenTxOp.rolledBack
        ? activeOpenTxOp
        : null
    contextGeneration += 1
    refreshSeq += 1
    busy = false
    isExpanded = false
    txState = { ...DEFAULT_TX_STATE }
    if (!destroyed) updateToolbar()
    if (shouldRollback) {
      issueCleanupRollback(connId)
    } else if (pendingOpen && (!connId || pendingOpen.connId === connId)) {
      pendingOpen.rolledBack = true
      issueCleanupRollback(pendingOpen.connId)
    }
  }

  function mount(parentEl, externalTrayMountEl = null) {
    if (!parentEl) return
    parentEl.textContent = ''
    trayMountEl = externalTrayMountEl || null
    if (trayMountEl) {
      trayMountEl.textContent = ''
      trayMountEl.hidden = true
    }
    groupEl = document.createElement('div')
    groupEl.className = 'datanoa-tx-group'

    toggleBtn = document.createElement('button')
    toggleBtn.type = 'button'
    toggleBtn.className = 'btn btn-ghost btn-sm datanoa-tx-toggle-btn'
    toggleBtn.setAttribute('aria-expanded', 'false')

    toggleDotEl = document.createElement('span')
    toggleDotEl.className = 'datanoa-tx-dot'
    toggleDotEl.setAttribute('aria-hidden', 'true')

    toggleLabelEl = document.createElement('span')
    toggleLabelEl.className = 'datanoa-tx-toggle-label'
    toggleLabelEl.textContent = t('panel.tx.txLabel')

    toggleChevEl = document.createElement('span')
    toggleChevEl.className = 'datanoa-tx-toggle-chev'
    toggleChevEl.setAttribute('aria-hidden', 'true')
    toggleChevEl.appendChild(createChevronSvg())

    toggleBtn.append(toggleDotEl, toggleLabelEl, toggleChevEl)
    const onToggle = () => toggleDrawer()
    toggleBtn.addEventListener('click', onToggle)
    cleanups.push(() => toggleBtn?.removeEventListener('click', onToggle))

    trayEl = document.createElement('div')
    trayEl.className = trayMountEl ? 'datanoa-tx-tray is-full-bar' : 'datanoa-tx-tray'
    trayEl.setAttribute('aria-hidden', 'true')
    trayEl.hidden = true

    const leftSlot = document.createElement('div')
    leftSlot.className = 'datanoa-tx-tray-group'
    const rightSlot = document.createElement('div')
    rightSlot.className = 'datanoa-tx-tray-group'

    autoCommitBtn = document.createElement('button')
    autoCommitBtn.type = 'button'
    autoCommitBtn.className = 'btn btn-sm datanoa-tx-autocommit-btn'
    autoCommitBtn.textContent = t('panel.tx.autoCommitBtn')
    const onAuto = () => void toggleAutoCommit()
    autoCommitBtn.addEventListener('click', onAuto)
    cleanups.push(() => autoCommitBtn?.removeEventListener('click', onAuto))

    beginBtn = document.createElement('button')
    beginBtn.type = 'button'
    beginBtn.className = 'btn btn-sm datanoa-tx-begin-btn'
    beginBtn.textContent = 'BEGIN' // i18n-ignore: SQL transaction keyword
    const onBegin = () => void begin()
    beginBtn.addEventListener('click', onBegin)
    cleanups.push(() => beginBtn?.removeEventListener('click', onBegin))

    commitBtn = document.createElement('button')
    commitBtn.type = 'button'
    commitBtn.className = 'btn btn-sm datanoa-tx-commit-btn'
    commitBtn.textContent = 'COMMIT' // i18n-ignore: SQL transaction keyword
    const onCommit = () => void commit()
    commitBtn.addEventListener('click', onCommit)
    cleanups.push(() => commitBtn?.removeEventListener('click', onCommit))

    rollbackBtn = document.createElement('button')
    rollbackBtn.type = 'button'
    rollbackBtn.className = 'btn btn-sm datanoa-tx-rollback-btn'
    rollbackBtn.textContent = 'ROLLBACK' // i18n-ignore: SQL transaction keyword
    const onRollback = () => void rollback()
    rollbackBtn.addEventListener('click', onRollback)
    cleanups.push(() => rollbackBtn?.removeEventListener('click', onRollback))

    badgeEl = document.createElement('span')
    badgeEl.className = 'badge badge-warn datanoa-tx-badge'
    badgeEl.setAttribute('role', 'status')
    badgeEl.setAttribute('aria-live', 'polite')
    badgeEl.hidden = true

    leftSlot.append(autoCommitBtn, badgeEl)
    rightSlot.append(beginBtn, commitBtn, rollbackBtn)
    trayEl.append(leftSlot, rightSlot)
    groupEl.appendChild(toggleBtn)
    if (trayMountEl) {
      trayMountEl.appendChild(trayEl)
    } else {
      groupEl.appendChild(trayEl)
    }
    parentEl.appendChild(groupEl)
    updateToolbar()
  }

  function applyLocale() {
    updateToolbar()
  }

  function destroy() {
    const connId = getActiveConnId()
    const shouldRollback = Boolean(!destroyed && connId && hasActiveOrManualTx())
    destroyed = true
    contextGeneration += 1
    refreshSeq += 1
    busy = false
    isExpanded = false
    txState = { ...DEFAULT_TX_STATE }
    if (shouldRollback) {
      issueCleanupRollback(connId)
    }
    while (cleanups.length > 0) {
      const fn = cleanups.pop()
      try {
        fn?.()
      } catch {}
    }
    groupEl?.remove()
    trayEl?.remove()
    if (trayMountEl) trayMountEl.hidden = true
    groupEl = null
    trayMountEl = null
    toggleBtn = null
    toggleDotEl = null
    toggleLabelEl = null
    toggleChevEl = null
    trayEl = null
    autoCommitBtn = null
    beginBtn = null
    commitBtn = null
    rollbackBtn = null
    badgeEl = null
  }

  return {
    mount,
    refreshState,
    updateToolbar,
    toggleDrawer,
    begin,
    commit,
    rollback,
    toggleAutoCommit,
    isBusy: () => busy,
    hasActiveOrManualTx,
    getState: () => ({ ...txState }),
    resetForConnectionSwitch,
    rollbackOnUnload,
    applyLocale,
    destroy,
  }
}
