// src/panel/mcp-panel.js
// Side Panel Local MCP settings & one-shot approval modal controller.

import {
  MCP_TOOL_CATALOG,
  MCP_SUPPORTED_ENGINE_LIST,
  MCP_UNSUPPORTED_ENGINE_LIST,
  filterMcpProfiles,
  groupMcpProfilesByFolder,
  buildMcpClientConfigJson,
  resolveMcpUnsupportedHintKey,
  tokenizeMcpHighlightSegments,
  normalizeStatusKind,
  parseValidPort,
  extractHostPort,
  isProfileEligibleForClient,
  getEligibleClientProfiles,
} from '../shared-mcp-catalog.js'

const ACCESS_VALUES = ['blocked', 'readOnly', 'readWrite']
const MCP_TABS = ['server', 'connections', 'clients', 'tools']
const TOOL_CATEGORIES = ['all', 'catalog', 'read', 'write']
const MIN_PORT = 1024
const MAX_PORT = 65535
const DEFAULT_PORT = 38337
const MAX_CLIENTS = 32
const COPY_FEEDBACK_MS = 1200
const SVG_NS = 'http://www.w3.org/2000/svg'

function isDocumentVisible() {
  return typeof document !== 'undefined' && document.visibilityState === 'visible'
}

function createFolderChevronSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'mcp-folder-chevron')
  svg.setAttribute('width', '12')
  svg.setAttribute('height', '12')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  const polyline = document.createElementNS(SVG_NS, 'polyline')
  polyline.setAttribute('points', '6 9 12 15 18 9')
  svg.appendChild(polyline)
  return svg
}

function createFolderIconSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'mcp-folder-icon')
  svg.setAttribute('width', '12')
  svg.setAttribute('height', '12')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.8')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute(
    'd',
    'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'
  )
  svg.appendChild(path)
  return svg
}

function execCommandCopyFallback(text) {
  if (typeof document === 'undefined' || !document.body) return false
  try {
    const prevActive = document.activeElement
    const ta = document.createElement('textarea')
    ta.value = String(text ?? '')
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '-9999px'
    ta.style.left = '-9999px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus({ preventScroll: true })
    ta.select()
    let copied = false
    try {
      if (typeof document.execCommand === 'function') {
        copied = Boolean(document.execCommand('copy'))
      }
    } catch {}
    ta.remove()
    if (prevActive && typeof prevActive.focus === 'function') {
      try {
        prevActive.focus({ preventScroll: true })
      } catch {
        prevActive.focus()
      }
    }
    return copied
  } catch {
    return false
  }
}

function getNormalizedProfiles(profiles) {
  return (Array.isArray(profiles) ? profiles : []).filter((p) => Boolean(p?.id))
}

export function createPanelMcpController(deps) {
  const { $, rpc, t, isPanelActive, trackOrcaDisposable, copyText } = deps

  let settingsSnapshot = null
  let settingsBusy = false
  let settingsModalOpen = false
  let settingsModalEpoch = 0
  let settingsLoadSeq = 0
  let revealedToken = ''
  let guideExpanded = true
  let noteDetailsExpanded = false
  let activeTab = 'server'
  let profilesSearchQuery = ''
  let clientProfilesSearchQuery = ''
  let toolsSearchQuery = ''
  let toolsCategory = 'all'
  let pendingRevokeClientId = null
  const selectedClientProfileIds = new Set()
  const collapsedPolicyFolders = new Set()
  const collapsedClientFolders = new Set()
  let activeApproval = null
  let claimingApprovalId = null
  const inFlightClaimIds = new Set()
  const closedApprovalIds = new Set()
  const copyResetTimers = new Map()
  let resolvingApproval = false
  let lastSettingsTrigger = null
  let lastApprovalTrigger = null
  let bound = false
  let disposed = false
  let eventsAbort = null
  let settingsAbort = null

  function isSettingsSessionActive(epoch) {
    return !disposed && isPanelActive() && settingsModalOpen && settingsModalEpoch === epoch
  }

  function clearCopyButtonTimers() {
    for (const [btn, entry] of copyResetTimers.entries()) {
      clearTimeout(entry.timerId)
      if (btn) {
        btn.textContent = entry.origKey ? t(entry.origKey) : entry.origText
      }
    }
    copyResetTimers.clear()
  }

  function setCopyButtonFeedback(btn) {
    if (!(btn instanceof HTMLButtonElement)) return
    const existing = copyResetTimers.get(btn)
    const origKey = existing ? existing.origKey : btn.getAttribute('data-i18n')
    const origText = existing ? existing.origText : btn.textContent || t('common.copy')
    if (existing) {
      clearTimeout(existing.timerId)
    }
    btn.textContent = t('common.copied')
    const timerId = setTimeout(() => {
      copyResetTimers.delete(btn)
      btn.textContent = origKey ? t(origKey) : origText
    }, COPY_FEEDBACK_MS)
    copyResetTimers.set(btn, { timerId, origKey, origText })
  }

  async function performCopy(text, triggerBtn, successNoticeKey) {
    const epoch = settingsModalEpoch
    const val = String(text ?? '')
    if (!val) return false
    let copied = false
    if (typeof copyText === 'function') {
      try {
        const res = await copyText(val)
        copied = res !== false
      } catch {
        copied = false
      }
    } else {
      if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(val)
          copied = true
        } catch {
          copied = false
        }
      }
      if (!copied) {
        copied = execCommandCopyFallback(val)
      }
    }
    if (!isSettingsSessionActive(epoch)) return copied
    if (copied) {
      setCopyButtonFeedback(triggerBtn)
      setSettingsNotice(t(successNoticeKey), 'success')
    } else {
      setSettingsNotice(t('panel.mcp.copyFailed'), 'danger')
    }
    return copied
  }

  function setSettingsNotice(message, tone = 'info') {
    const box = $('mcpSettingsNotice')
    const textEl = $('mcpSettingsNoticeText')
    if (!box || !textEl) return
    if (!message) {
      textEl.textContent = ''
      box.hidden = true
      box.className = 'banner'
      return
    }
    textEl.textContent = String(message)
    const isSuccess = tone === 'ok' || tone === 'success'
    box.className = tone === 'danger' ? 'banner danger' : isSuccess ? 'banner success' : 'banner'
    box.setAttribute('role', tone === 'danger' ? 'alert' : 'status')
    box.hidden = false
  }

  function setActiveTab(tabId, focusTab = false) {
    const nextTab = MCP_TABS.includes(tabId) ? tabId : 'server'
    if (nextTab !== 'clients' && pendingRevokeClientId !== null) {
      pendingRevokeClientId = null
      if (settingsSnapshot) {
        renderClients(settingsSnapshot.clients, settingsSnapshot.profiles)
      }
    }
    activeTab = nextTab
    const tabsBar = $('mcpTabsBar')
    if (tabsBar) {
      for (const tabBtn of tabsBar.querySelectorAll('.mcp-tab')) {
        const isCurrent = tabBtn.dataset.mcpTab === nextTab
        tabBtn.classList.toggle('is-active', isCurrent)
        tabBtn.setAttribute('aria-selected', isCurrent ? 'true' : 'false')
        tabBtn.setAttribute('tabindex', isCurrent ? '0' : '-1')
        if (focusTab && isCurrent && typeof tabBtn.focus === 'function') {
          tabBtn.focus()
        }
      }
    }
    const modal = $('mcpSettingsModal')
    if (modal) {
      for (const panel of modal.querySelectorAll('.mcp-tab-panel')) {
        panel.hidden = panel.dataset.mcpPanel !== nextTab
      }
    }
  }

  function resolveSnippetEndpoint() {
    const portInputVal = parseValidPort($('mcpPortInput')?.value)
    const snapshotPort = parseValidPort(settingsSnapshot?.port)
    if (portInputVal !== null && (!settingsSnapshot?.endpoint || portInputVal !== snapshotPort)) {
      return `http://127.0.0.1:${portInputVal}/mcp`
    }
    if (settingsSnapshot?.endpoint) {
      return String(settingsSnapshot.endpoint)
    }
    const fallbackPort = snapshotPort ?? portInputVal ?? DEFAULT_PORT
    return `http://127.0.0.1:${fallbackPort}/mcp`
  }

  function updateConfigSnippet() {
    const snippetEl = $('mcpConfigSnippet')
    if (!snippetEl) return
    snippetEl.textContent = buildMcpClientConfigJson(resolveSnippetEndpoint(), revealedToken)
  }

  function setGuideExpanded(expanded) {
    guideExpanded = Boolean(expanded)
    const group = $('mcpGuideGroup')
    const toggleBtn = $('mcpGuideToggleBtn')
    const body = $('mcpGuideBody')
    if (group) group.classList.toggle('is-expanded', guideExpanded)
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', guideExpanded ? 'true' : 'false')
    if (body) body.hidden = !guideExpanded
  }

  function setNoteDetailsExpanded(expanded) {
    noteDetailsExpanded = Boolean(expanded)
    const group = $('mcpNoteDetailsGroup')
    const toggleBtn = $('mcpNoteDetailsBtn')
    const body = $('mcpNoteDetailsBody')
    if (group) group.classList.toggle('is-expanded', noteDetailsExpanded)
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', noteDetailsExpanded ? 'true' : 'false')
    if (body) body.hidden = !noteDetailsExpanded
  }

  function renderHighlightedDataI18nElement(el) {
    if (!el) return
    const key = el.getAttribute('data-i18n')
    const translated = key ? t(key) : ''
    // Preserve static English HTML text when a test stub echoes raw i18n keys.
    const rawText = translated && translated !== key ? translated : (el.textContent || key || '')
    const segments = tokenizeMcpHighlightSegments(rawText)
    if (segments.length === 0) {
      el.textContent = ''
      return
    }
    const nodes = []
    for (const seg of segments) {
      if (seg.kind === 'plain') {
        nodes.push(document.createTextNode(seg.text))
      } else {
        const span = document.createElement(seg.kind === 'strong' ? 'strong' : 'span')
        span.className = seg.kind === 'strong' ? 'mcp-hl-lead' : 'mcp-inline-token'
        span.textContent = seg.text
        nodes.push(span)
      }
    }
    el.replaceChildren(...nodes)
  }

  function renderCompatEngineChips(container, entries, supported) {
    if (!container) return
    const nodes = []
    for (const entry of entries) {
      const chip = document.createElement('span')
      chip.className = `mcp-engine-chip ${supported ? 'is-supported' : 'is-unsupported'}`
      chip.dataset.engine = entry.id
      if (entry.labelKey) {
        chip.setAttribute('data-i18n', entry.labelKey)
        const translated = t(entry.labelKey)
        chip.textContent = translated && translated !== entry.labelKey ? translated : entry.labelKey
      } else {
        chip.textContent = entry.label || ''
      }
      nodes.push(chip)
    }
    container.replaceChildren(...nodes)
  }

  function renderOverviewCompat() {
    const highlightedIds = [
      'mcpOverviewAuthLi',
      'mcpOverviewPoliciesLi',
      'mcpOverviewEligibilityLi',
      'mcpCompatRuleNetworkSql',
      'mcpCompatRuleSqlite',
      'mcpCompatRuleCloud',
      'mcpCompatRuleNosql',
    ]
    for (const id of highlightedIds) {
      renderHighlightedDataI18nElement($(id))
    }
    renderCompatEngineChips($('mcpCompatSupportedChips'), MCP_SUPPORTED_ENGINE_LIST, true)
    renderCompatEngineChips($('mcpCompatUnsupportedChips'), MCP_UNSUPPORTED_ENGINE_LIST, false)
  }

  function clearTokenReveal() {
    revealedToken = ''
    const box = $('mcpTokenRevealBox')
    const val = $('mcpTokenValue')
    if (val) val.textContent = ''
    if (box) box.hidden = true
    updateConfigSnippet()
  }

  function showTokenReveal(token) {
    const box = $('mcpTokenRevealBox')
    const val = $('mcpTokenValue')
    revealedToken = String(token || '')
    if (revealedToken) {
      setActiveTab('clients')
    }
    if (box && val) {
      val.textContent = revealedToken
      box.hidden = !revealedToken
      if (revealedToken) val.focus()
    }
    updateConfigSnippet()
  }

  function setSettingsBusy(busy) {
    settingsBusy = Boolean(busy)
    const ids = ['mcpSaveBtn', 'mcpEnabledCheckbox', 'mcpAutoApproveWritesCheckbox', 'mcpPortInput', 'mcpCreateClientBtn']
    for (const id of ids) {
      const el = $(id)
      if (el) el.disabled = settingsBusy
    }
    const profilesList = $('mcpProfilesList')
    if (profilesList) {
      for (const select of profilesList.querySelectorAll('.mcp-access-select')) {
        select.disabled = settingsBusy || select.dataset.unsupported === 'true'
      }
    }
    const checkList = $('mcpClientProfilesList')
    if (checkList) {
      for (const cb of checkList.querySelectorAll('input[type="checkbox"]')) {
        cb.disabled = settingsBusy || cb.dataset.ineligible === 'true'
      }
    }
    updateClientSelectedPill()
    const clientsList = $('mcpClientsList')
    if (clientsList) {
      for (const btn of clientsList.querySelectorAll(
        '.mcp-revoke-client-btn, .mcp-revoke-cancel-btn, .mcp-revoke-confirm-btn'
      )) {
        btn.disabled = settingsBusy
      }
    }
  }

  function syncStatusElement(el, kind, label, preserveBaseClasses) {
    if (!el) return
    el.textContent = label
    el.dataset.status = kind
    const toneClass =
      kind === 'listening'
        ? 'mcp-status-listening'
        : kind === 'error'
          ? 'mcp-status-error'
          : 'mcp-status-off'
    if (preserveBaseClasses) {
      el.classList.remove('mcp-status-listening', 'mcp-status-error', 'mcp-status-off')
      el.classList.add(toneClass)
    } else {
      el.className = `mcp-status ${toneClass}`
    }
  }

  function renderStatusBadge(status) {
    const kind = normalizeStatusKind(status)
    const label =
      kind === 'listening'
        ? t('panel.mcp.statusListening')
        : kind === 'error'
          ? t('panel.mcp.statusError')
          : t('panel.mcp.statusOff')
    syncStatusElement($('mcpStatusBadge'), kind, label, false)
    syncStatusElement($('headerMoreMcpBadge'), kind, label, true)
  }

  function renderBindPill(snapshot) {
    const pill = $('mcpServerBindPill')
    if (!pill) return
    const kind = normalizeStatusKind(snapshot?.status)
    const portNum = parseValidPort(snapshot?.port) ?? DEFAULT_PORT
    const hostPort = extractHostPort(snapshot?.endpoint, portNum)
    if (kind === 'listening') {
      pill.textContent = hostPort
      pill.dataset.tone = 'ok'
      return
    }
    if (kind === 'error') {
      pill.textContent = `${hostPort} · ${t('panel.mcp.statusError')}`
      pill.dataset.tone = 'danger'
      return
    }
    pill.textContent = t('panel.mcp.endpointUnavailable')
    pill.dataset.tone = 'neutral'
  }

  function getAccessLabel(access) {
    if (access === 'readWrite') return t('panel.mcp.accessReadWrite')
    if (access === 'readOnly') return t('panel.mcp.accessReadOnly')
    return t('panel.mcp.accessBlocked')
  }

  function getUnsupportedHint(profile) {
    if (typeof profile?.unsupportedReason === 'string' && profile.unsupportedReason.trim()) {
      return profile.unsupportedReason.trim()
    }
    return t(resolveMcpUnsupportedHintKey(profile))
  }

  function syncSelectedClientProfileIdsFromDom() {
    const checkList = $('mcpClientProfilesList')
    if (!checkList) return
    for (const cb of checkList.querySelectorAll('.mcp-check-item input[type="checkbox"]')) {
      if (cb.dataset.ineligible === 'true') {
        selectedClientProfileIds.delete(cb.value)
      } else if (cb.checked) {
        selectedClientProfileIds.add(cb.value)
      } else {
        selectedClientProfileIds.delete(cb.value)
      }
    }
  }

  function pruneIneligibleSelectedProfileIds(items) {
    const eligibleIds = new Set(
      items.filter((p) => isProfileEligibleForClient(p)).map((p) => String(p.id))
    )
    for (const id of Array.from(selectedClientProfileIds)) {
      if (!eligibleIds.has(id)) {
        selectedClientProfileIds.delete(id)
      }
    }
  }

  function syncFolderCheckboxes() {
    const checkList = $('mcpClientProfilesList')
    if (!checkList) return
    for (const groupEl of checkList.querySelectorAll('.mcp-folder-group')) {
      const folderCb = groupEl.querySelector('.mcp-folder-checkbox')
      if (!folderCb) continue
      const itemCbs = Array.from(
        groupEl.querySelectorAll('.mcp-check-item input[type="checkbox"]')
      ).filter((cb) => cb.dataset.ineligible !== 'true')
      if (itemCbs.length === 0) {
        folderCb.dataset.ineligible = 'true'
        folderCb.disabled = true
        folderCb.checked = false
        folderCb.indeterminate = false
        continue
      }
      delete folderCb.dataset.ineligible
      folderCb.disabled = settingsBusy
      const checkedCount = itemCbs.filter((cb) => selectedClientProfileIds.has(cb.value)).length
      folderCb.checked = checkedCount === itemCbs.length
      folderCb.indeterminate = checkedCount > 0 && checkedCount < itemCbs.length
    }
  }

  function updateClientSelectedPill() {
    const items = getNormalizedProfiles(settingsSnapshot?.profiles)
    const allEligible = getEligibleClientProfiles(items, '')
    const visibleEligible = getEligibleClientProfiles(items, clientProfilesSearchQuery)
    const pill = $('mcpClientSelectedPill')
    if (pill) {
      if (allEligible.length === 0) {
        pill.textContent = ''
        pill.removeAttribute('aria-label')
        pill.hidden = true
      } else {
        pill.textContent = `${selectedClientProfileIds.size}/${allEligible.length}`
        pill.setAttribute(
          'aria-label',
          t('panel.mcp.clientSelectedCount', { count: selectedClientProfileIds.size })
        )
        pill.hidden = false
      }
    }
    const selectAllBtn = $('mcpClientSelectAllBtn')
    if (selectAllBtn) {
      const allVisibleSelected =
        visibleEligible.length > 0 &&
        visibleEligible.every((p) => selectedClientProfileIds.has(String(p.id)))
      selectAllBtn.textContent = allVisibleSelected
        ? t('panel.mcp.clearSelection')
        : t('panel.mcp.selectAll')
      selectAllBtn.dataset.state = allVisibleSelected ? 'clear' : 'select'
      selectAllBtn.disabled = settingsBusy || visibleEligible.length === 0
    }
  }

  function handleToggleSelectAllClients() {
    if (settingsBusy) return
    const items = getNormalizedProfiles(settingsSnapshot?.profiles)
    const visibleEligible = getEligibleClientProfiles(items, clientProfilesSearchQuery)
    if (visibleEligible.length === 0) return
    const allVisibleSelected = visibleEligible.every((p) =>
      selectedClientProfileIds.has(String(p.id))
    )
    for (const profile of visibleEligible) {
      const id = String(profile.id)
      if (allVisibleSelected) {
        selectedClientProfileIds.delete(id)
      } else {
        selectedClientProfileIds.add(id)
      }
    }
    const checkList = $('mcpClientProfilesList')
    if (checkList) {
      for (const cb of checkList.querySelectorAll('.mcp-check-item input[type="checkbox"]')) {
        if (cb.dataset.ineligible !== 'true') {
          cb.checked = selectedClientProfileIds.has(cb.value)
        }
      }
    }
    syncFolderCheckboxes()
    updateClientSelectedPill()
  }

  function captureCheckedProfileIds() {
    syncSelectedClientProfileIdsFromDom()
    const items = getNormalizedProfiles(settingsSnapshot?.profiles)
    if (items.length > 0) {
      pruneIneligibleSelectedProfileIds(items)
    }
    return new Set(selectedClientProfileIds)
  }

  function restoreCheckedProfileIds(checkedIds) {
    selectedClientProfileIds.clear()
    const items = getNormalizedProfiles(settingsSnapshot?.profiles)
    const eligibleIds = new Set(
      items.filter((p) => isProfileEligibleForClient(p)).map((p) => String(p.id))
    )
    if (checkedIds) {
      for (const id of checkedIds) {
        if (items.length === 0 || eligibleIds.has(id)) {
          selectedClientProfileIds.add(id)
        }
      }
    }
    const checkList = $('mcpClientProfilesList')
    if (checkList) {
      for (const cb of checkList.querySelectorAll('.mcp-check-item input[type="checkbox"]')) {
        cb.checked = cb.dataset.ineligible !== 'true' && selectedClientProfileIds.has(cb.value)
      }
    }
    syncFolderCheckboxes()
    updateClientSelectedPill()
  }

  function buildFolderGroupElement(group, options = {}) {
    const {
      compact = false,
      collapsedSet = null,
      enableSelectAll = false,
      onToggleFolder = null,
    } = options
    const isCollapsed = collapsedSet ? collapsedSet.has(group.key) : false
    const folderLabel = group.isDefault ? t('panel.mcp.ungroupedFolder') : group.folder

    const wrapper = document.createElement('div')
    wrapper.className = compact ? 'mcp-folder-group mcp-folder-group-compact' : 'mcp-folder-group'
    if (isCollapsed) wrapper.classList.add('is-collapsed')
    wrapper.dataset.folderKey = group.key

    const head = document.createElement('div')
    head.className = 'mcp-folder-head'

    if (enableSelectAll) {
      const folderEligibleIds = group.profiles
        .filter((p) => isProfileEligibleForClient(p))
        .map((p) => String(p.id))
      const folderCb = document.createElement('input')
      folderCb.type = 'checkbox'
      folderCb.className = 'mcp-folder-checkbox'
      folderCb.setAttribute('aria-label', t('panel.mcp.folderSelectAllAria', { folder: folderLabel }))
      if (folderEligibleIds.length === 0) {
        folderCb.dataset.ineligible = 'true'
        folderCb.disabled = true
      } else {
        folderCb.disabled = settingsBusy
        const selectedCount = folderEligibleIds.filter((id) =>
          selectedClientProfileIds.has(id)
        ).length
        folderCb.checked = selectedCount === folderEligibleIds.length
        folderCb.indeterminate = selectedCount > 0 && selectedCount < folderEligibleIds.length
      }
      folderCb.addEventListener('click', (e) => {
        e.stopPropagation()
      })
      folderCb.addEventListener('change', () => {
        if (folderCb.disabled) return
        const shouldSelect = folderCb.checked
        for (const id of folderEligibleIds) {
          if (shouldSelect) {
            selectedClientProfileIds.add(id)
          } else {
            selectedClientProfileIds.delete(id)
          }
        }
        for (const cb of rows.querySelectorAll('.mcp-check-item input[type="checkbox"]')) {
          if (cb.dataset.ineligible !== 'true') {
            cb.checked = selectedClientProfileIds.has(cb.value)
          }
        }
        folderCb.indeterminate = false
        updateClientSelectedPill()
      })
      head.appendChild(folderCb)
    }

    const toggleBtn = document.createElement('button')
    toggleBtn.type = 'button'
    toggleBtn.className = 'mcp-folder-toggle'
    toggleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true')
    toggleBtn.appendChild(createFolderChevronSvg())
    toggleBtn.appendChild(createFolderIconSvg())

    const folderName = document.createElement('span')
    folderName.className = 'mcp-folder-name'
    folderName.textContent = folderLabel
    toggleBtn.appendChild(folderName)

    const folderCount = document.createElement('span')
    folderCount.className = 'mcp-folder-count'
    folderCount.textContent = String(group.profiles.length)
    toggleBtn.appendChild(folderCount)

    const rows = document.createElement('div')
    rows.className = 'mcp-folder-rows'
    rows.hidden = isCollapsed

    toggleBtn.addEventListener('click', () => {
      const nextCollapsed = !rows.hidden
      rows.hidden = nextCollapsed
      wrapper.classList.toggle('is-collapsed', nextCollapsed)
      toggleBtn.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true')
      if (collapsedSet) {
        if (nextCollapsed) collapsedSet.add(group.key)
        else collapsedSet.delete(group.key)
      }
      if (typeof onToggleFolder === 'function') onToggleFolder()
    })

    head.appendChild(toggleBtn)
    wrapper.appendChild(head)
    wrapper.appendChild(rows)
    return { wrapper, rows }
  }

  function buildProfilePolicyRow(profile) {
    const id = String(profile.id)
    const name = String(profile.name || id)
    const driver = String(profile.driver || '').toUpperCase()
    const supported = profile.supported !== false
    const writable = profile.writable !== false
    const rawAccess = ACCESS_VALUES.includes(profile.access) ? profile.access : 'blocked'
    const access = !writable && rawAccess === 'readWrite' ? 'readOnly' : rawAccess

    const row = document.createElement('div')
    row.className = 'mcp-row'

    const info = document.createElement('div')
    info.className = 'mcp-row-info'

    const titleLine = document.createElement('div')
    titleLine.className = 'mcp-row-title-line'

    const nameEl = document.createElement('span')
    nameEl.className = 'mcp-row-title'
    nameEl.textContent = name
    titleLine.appendChild(nameEl)

    if (driver) {
      const enginePill = document.createElement('span')
      enginePill.className = 'mcp-engine-pill'
      enginePill.textContent = driver
      titleLine.appendChild(enginePill)
    }

    if (!supported) {
      const unsupportedPill = document.createElement('span')
      unsupportedPill.className = 'mcp-unsupported-badge'
      unsupportedPill.textContent = t('panel.mcp.unsupportedBadge')
      titleLine.appendChild(unsupportedPill)
    }

    info.appendChild(titleLine)

    if (!supported) {
      const meta = document.createElement('span')
      meta.className = 'mcp-row-sub'
      meta.textContent = getUnsupportedHint(profile)
      info.appendChild(meta)
    } else if (!writable) {
      const meta = document.createElement('span')
      meta.className = 'mcp-row-sub'
      meta.textContent = t('panel.mcp.profileReadOnlySourceHint')
      info.appendChild(meta)
    }

    const select = document.createElement('select')
    select.className = 'select mcp-access-select'
    select.setAttribute('aria-label', t('panel.mcp.profilePolicyAria', { name }))
    if (!supported) select.dataset.unsupported = 'true'
    select.disabled = !supported || settingsBusy
    for (const optVal of ACCESS_VALUES) {
      if (!writable && optVal === 'readWrite') continue
      const opt = document.createElement('option')
      opt.value = optVal
      opt.textContent = getAccessLabel(optVal)
      opt.selected = optVal === access
      select.appendChild(opt)
    }
    select.addEventListener('change', () => {
      void handleProfileAccessChange(id, select.value)
    })

    row.appendChild(info)
    row.appendChild(select)
    return row
  }

  function buildClientProfileCheckItem(profile) {
    const id = String(profile.id)
    const name = String(profile.name || id)
    const driver = String(profile.driver || '').toUpperCase()
    const supported = profile.supported !== false
    const writable = profile.writable !== false
    const rawAccess = ACCESS_VALUES.includes(profile.access) ? profile.access : 'blocked'
    const access = !writable && rawAccess === 'readWrite' ? 'readOnly' : rawAccess
    const canAssignClient = supported && access !== 'blocked'

    const checkRow = document.createElement('label')
    checkRow.className = canAssignClient
      ? 'checkbox-row mcp-check-item'
      : 'checkbox-row mcp-check-item is-disabled'
    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.value = id
    if (!canAssignClient) {
      cb.dataset.ineligible = 'true'
    }
    cb.disabled = !canAssignClient || settingsBusy
    cb.checked = canAssignClient && selectedClientProfileIds.has(id)
    cb.addEventListener('change', () => {
      if (!cb.disabled && cb.checked) {
        selectedClientProfileIds.add(id)
      } else {
        selectedClientProfileIds.delete(id)
      }
      syncFolderCheckboxes()
      updateClientSelectedPill()
    })

    const checkName = document.createElement('span')
    checkName.className = 'mcp-check-name'
    checkName.textContent = name

    const checkBadges = document.createElement('span')
    checkBadges.className = 'mcp-check-badges'

    if (driver) {
      const engineTag = document.createElement('span')
      engineTag.className = 'mcp-engine-pill'
      engineTag.textContent = driver
      checkBadges.appendChild(engineTag)
    }

    const accessPill = document.createElement('span')
    accessPill.className = 'mcp-access-pill'
    if (!supported) {
      accessPill.dataset.tone = 'unsupported'
      accessPill.textContent = t('panel.mcp.unsupportedBadge')
    } else if (access === 'blocked') {
      accessPill.dataset.tone = 'blocked'
      accessPill.textContent = t('panel.mcp.accessBlocked')
    } else if (access === 'readWrite') {
      accessPill.dataset.tone = 'rw'
      accessPill.textContent = t('panel.mcp.badgeRw')
      accessPill.title = t('panel.mcp.accessReadWrite')
    } else {
      accessPill.dataset.tone = 'ro'
      accessPill.textContent = t('panel.mcp.badgeRo')
      accessPill.title = t('panel.mcp.accessReadOnly')
    }
    checkBadges.appendChild(accessPill)

    checkRow.appendChild(cb)
    checkRow.appendChild(checkName)
    checkRow.appendChild(checkBadges)
    return checkRow
  }

  function hasFolderedProfiles(items) {
    return items.some((p) => typeof p?.folder === 'string' && p.folder.trim().length > 0)
  }

  function syncToggleFoldersButton(btnId, listId, collapsedSet) {
    const btn = $(btnId)
    const listEl = $(listId)
    if (!btn) return
    const groupEls = listEl ? Array.from(listEl.querySelectorAll('.mcp-folder-group')) : []
    if (groupEls.length === 0) {
      btn.hidden = true
      return
    }
    btn.hidden = false
    const allCollapsed = groupEls.every((el) => collapsedSet.has(el.dataset.folderKey))
    btn.dataset.state = allCollapsed ? 'collapsed' : 'expanded'
    btn.textContent = allCollapsed
      ? t('panel.mcp.expandAllFolders')
      : t('panel.mcp.collapseAllFolders')
  }

  function handleToggleAllFolders(listId, collapsedSet, btnId) {
    const listEl = $(listId)
    if (!listEl) return
    const groupEls = Array.from(listEl.querySelectorAll('.mcp-folder-group'))
    if (groupEls.length === 0) return
    const allCollapsed = groupEls.every((el) => collapsedSet.has(el.dataset.folderKey))
    const nextCollapsed = !allCollapsed
    for (const wrapper of groupEls) {
      const key = wrapper.dataset.folderKey
      if (nextCollapsed) collapsedSet.add(key)
      else collapsedSet.delete(key)
      wrapper.classList.toggle('is-collapsed', nextCollapsed)
      const rows = wrapper.querySelector('.mcp-folder-rows')
      if (rows) rows.hidden = nextCollapsed
      const toggleBtn = wrapper.querySelector('.mcp-folder-toggle')
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true')
    }
    syncToggleFoldersButton(btnId, listId, collapsedSet)
  }

  function renderProfilePolicyList(items) {
    const list = $('mcpProfilesList')
    if (!list) return
    list.replaceChildren()

    if (items.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'mcp-empty'
      empty.textContent = t('panel.mcp.noProfiles')
      list.appendChild(empty)
      syncToggleFoldersButton('mcpProfilesToggleFoldersBtn', 'mcpProfilesList', collapsedPolicyFolders)
      return
    }

    const filtered = filterMcpProfiles(items, profilesSearchQuery)
    if (filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'mcp-empty'
      empty.textContent = t('panel.mcp.noSearchMatches', { query: profilesSearchQuery.trim() })
      list.appendChild(empty)
      syncToggleFoldersButton('mcpProfilesToggleFoldersBtn', 'mcpProfilesList', collapsedPolicyFolders)
      return
    }

    if (hasFolderedProfiles(items)) {
      const groups = groupMcpProfilesByFolder(filtered)
      for (const group of groups) {
        const { wrapper, rows } = buildFolderGroupElement(group, {
          compact: false,
          collapsedSet: collapsedPolicyFolders,
          enableSelectAll: false,
          onToggleFolder: () =>
            syncToggleFoldersButton(
              'mcpProfilesToggleFoldersBtn',
              'mcpProfilesList',
              collapsedPolicyFolders
            ),
        })
        for (const profile of group.profiles) {
          rows.appendChild(buildProfilePolicyRow(profile))
        }
        list.appendChild(wrapper)
      }
      syncToggleFoldersButton('mcpProfilesToggleFoldersBtn', 'mcpProfilesList', collapsedPolicyFolders)
      return
    }

    for (const profile of filtered) {
      list.appendChild(buildProfilePolicyRow(profile))
    }
    syncToggleFoldersButton('mcpProfilesToggleFoldersBtn', 'mcpProfilesList', collapsedPolicyFolders)
  }

  function renderClientProfileChecklist(items) {
    const checkList = $('mcpClientProfilesList')
    const checkHint = $('mcpClientProfilesHint')
    if (!checkList) return
    checkList.replaceChildren()
    pruneIneligibleSelectedProfileIds(items)
    updateClientSelectedPill()

    if (checkHint) {
      checkHint.hidden = items.length === 0
    }

    if (items.length === 0) {
      const emptyCheck = document.createElement('div')
      emptyCheck.className = 'mcp-empty'
      emptyCheck.textContent = t('panel.mcp.noProfiles')
      checkList.appendChild(emptyCheck)
      syncToggleFoldersButton('mcpClientToggleFoldersBtn', 'mcpClientProfilesList', collapsedClientFolders)
      return
    }

    const filtered = filterMcpProfiles(items, clientProfilesSearchQuery)
    if (filtered.length === 0) {
      const emptyCheck = document.createElement('div')
      emptyCheck.className = 'mcp-empty'
      emptyCheck.textContent = t('panel.mcp.noSearchMatches', {
        query: clientProfilesSearchQuery.trim(),
      })
      checkList.appendChild(emptyCheck)
      syncToggleFoldersButton('mcpClientToggleFoldersBtn', 'mcpClientProfilesList', collapsedClientFolders)
      return
    }

    if (hasFolderedProfiles(items)) {
      const groups = groupMcpProfilesByFolder(filtered)
      for (const group of groups) {
        const { wrapper, rows } = buildFolderGroupElement(group, {
          compact: true,
          collapsedSet: collapsedClientFolders,
          enableSelectAll: true,
          onToggleFolder: () =>
            syncToggleFoldersButton(
              'mcpClientToggleFoldersBtn',
              'mcpClientProfilesList',
              collapsedClientFolders
            ),
        })
        for (const profile of group.profiles) {
          rows.appendChild(buildClientProfileCheckItem(profile))
        }
        checkList.appendChild(wrapper)
      }
      syncToggleFoldersButton('mcpClientToggleFoldersBtn', 'mcpClientProfilesList', collapsedClientFolders)
      return
    }

    for (const profile of filtered) {
      checkList.appendChild(buildClientProfileCheckItem(profile))
    }
    syncToggleFoldersButton('mcpClientToggleFoldersBtn', 'mcpClientProfilesList', collapsedClientFolders)
  }

  function renderProfiles(profiles) {
    const countPill = $('mcpProfilesCountPill')
    const tabCount = $('mcpTabProfilesCount')
    const items = getNormalizedProfiles(profiles)
    const eligibleCount = items.filter((p) => p?.supported !== false).length
    if (countPill) {
      countPill.textContent = t('panel.mcp.profilesCountPill', {
        eligible: eligibleCount,
        total: items.length,
      })
    }
    if (tabCount) {
      tabCount.textContent = String(items.length)
    }

    renderProfilePolicyList(items)
    renderClientProfileChecklist(items)
  }

  function findClientActionButton(list, attr, clientId) {
    if (!list) return null
    for (const el of list.querySelectorAll(`[${attr}]`)) {
      if (el.getAttribute(attr) === clientId) return el
    }
    return null
  }

  function captureFocusedClientAction() {
    if (typeof document === 'undefined') return null
    const list = $('mcpClientsList')
    const activeEl = document.activeElement
    if (!list || !activeEl || typeof activeEl.getAttribute !== 'function') return null
    for (const attr of ['data-mcp-revoke', 'data-mcp-revoke-cancel', 'data-mcp-revoke-confirm']) {
      const clientId = activeEl.getAttribute(attr)
      if (clientId && findClientActionButton(list, attr, clientId) === activeEl) {
        return { attr, clientId }
      }
    }
    return null
  }

  function restoreFocusedClientAction(action) {
    if (!action) return
    const target = findClientActionButton($('mcpClientsList'), action.attr, action.clientId)
    if (target && typeof target.focus === 'function') {
      target.focus()
    }
  }

  function buildClientRow(list, client, profileNameById) {
    const id = String(client.id)
    const label = String(client.label || id)
    const profileIds = Array.isArray(client.profileIds) ? client.profileIds : []
    const profileNames = profileIds.map((pid) => profileNameById.get(String(pid)) || String(pid))

    const row = document.createElement('div')
    row.className = 'mcp-row'

    const info = document.createElement('div')
    info.className = 'mcp-row-info'

    const titleEl = document.createElement('span')
    titleEl.className = 'mcp-row-title'
    titleEl.textContent = label
    info.appendChild(titleEl)

    const subEl = document.createElement('span')
    subEl.className = 'mcp-row-sub'
    subEl.textContent =
      profileNames.length > 0
        ? t('panel.mcp.clientProfilesSummary', { profiles: profileNames.join(', ') })
        : t('panel.mcp.clientNoProfiles')
    info.appendChild(subEl)

    row.appendChild(info)

    if (pendingRevokeClientId !== id) {
      const revokeBtn = document.createElement('button')
      revokeBtn.type = 'button'
      revokeBtn.className = 'btn btn-danger btn-sm mcp-revoke-client-btn'
      revokeBtn.setAttribute('data-mcp-revoke', id)
      revokeBtn.setAttribute('aria-label', t('panel.mcp.revokeClientAria', { label }))
      revokeBtn.textContent = t('panel.mcp.revokeBtn')
      revokeBtn.disabled = settingsBusy
      revokeBtn.addEventListener('click', () => {
        if (settingsBusy || !isSettingsSessionActive(settingsModalEpoch)) return
        pendingRevokeClientId = id
        renderClients(settingsSnapshot?.clients, settingsSnapshot?.profiles)
        const nextCancelBtn = findClientActionButton(list, 'data-mcp-revoke-cancel', id)
        if (nextCancelBtn && typeof nextCancelBtn.focus === 'function') {
          nextCancelBtn.focus()
        }
      })
      row.appendChild(revokeBtn)
      return row
    }

    const confirmGroup = document.createElement('div')
    confirmGroup.className = 'mcp-revoke-confirm-group'
    confirmGroup.setAttribute('role', 'group')
    confirmGroup.setAttribute('aria-label', t('panel.mcp.confirmRevokeAria', { label }))

    const promptEl = document.createElement('span')
    promptEl.className = 'mcp-revoke-prompt'
    promptEl.textContent = t('panel.mcp.confirmRevokePrompt')

    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'btn btn-ghost btn-sm mcp-revoke-cancel-btn'
    cancelBtn.setAttribute('data-mcp-revoke-cancel', id)
    cancelBtn.setAttribute('aria-label', t('panel.mcp.cancelRevokeAria', { label }))
    cancelBtn.textContent = t('common.cancel')
    cancelBtn.disabled = settingsBusy
    cancelBtn.addEventListener('click', () => {
      if (settingsBusy || !isSettingsSessionActive(settingsModalEpoch)) return
      pendingRevokeClientId = null
      renderClients(settingsSnapshot?.clients, settingsSnapshot?.profiles)
      const nextRevokeBtn = findClientActionButton(list, 'data-mcp-revoke', id)
      if (nextRevokeBtn && typeof nextRevokeBtn.focus === 'function') {
        nextRevokeBtn.focus()
      }
    })

    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.className = 'btn btn-danger-solid btn-sm mcp-revoke-confirm-btn'
    confirmBtn.setAttribute('data-mcp-revoke-confirm', id)
    confirmBtn.setAttribute('aria-label', t('panel.mcp.confirmRevokeAria', { label }))
    confirmBtn.textContent = t('panel.mcp.confirmRevokeBtn')
    confirmBtn.disabled = settingsBusy
    confirmBtn.addEventListener('click', () => {
      void handleRevokeClient(id)
    })

    confirmGroup.appendChild(promptEl)
    confirmGroup.appendChild(cancelBtn)
    confirmGroup.appendChild(confirmBtn)
    row.appendChild(confirmGroup)
    return row
  }

  function renderClients(clients, profiles) {
    const list = $('mcpClientsList')
    const countPill = $('mcpClientsCountPill')
    const tabCount = $('mcpTabClientsCount')
    if (!list) return
    list.replaceChildren()

    const items = (Array.isArray(clients) ? clients : []).filter((c) => Boolean(c?.id))
    if (countPill) {
      countPill.textContent = `${items.length} / ${MAX_CLIENTS}`
      countPill.setAttribute(
        'aria-label',
        t('panel.mcp.clientsCountAria', { count: items.length, max: MAX_CLIENTS })
      )
    }
    if (tabCount) {
      tabCount.textContent = String(items.length)
    }

    if (items.length === 0) {
      pendingRevokeClientId = null
      const empty = document.createElement('div')
      empty.className = 'mcp-empty'
      empty.textContent = t('panel.mcp.noClients')
      list.appendChild(empty)
      return
    }

    if (
      pendingRevokeClientId !== null &&
      !items.some((client) => String(client.id) === pendingRevokeClientId)
    ) {
      pendingRevokeClientId = null
    }

    const profileNameById = new Map()
    for (const p of Array.isArray(profiles) ? profiles : []) {
      if (p?.id) profileNameById.set(String(p.id), String(p.name || p.id))
    }

    for (const client of items) {
      list.appendChild(buildClientRow(list, client, profileNameById))
    }
  }

  function getToolModeBadgeLabel(tool) {
    if (tool.category === 'catalog') return t('panel.mcp.toolsFilterCatalog')
    if (tool.requiresApproval || tool.category === 'write') {
      return t('panel.mcp.toolModeWriteApproval')
    }
    return t('panel.mcp.accessReadOnly')
  }

  function setToolsCategory(category) {
    toolsCategory = TOOL_CATEGORIES.includes(category) ? category : 'all'
    const filterGroup = $('mcpToolsFilterGroup')
    if (filterGroup) {
      for (const pill of filterGroup.querySelectorAll('.mcp-filter-pill')) {
        const active = pill.dataset.mcpToolCat === toolsCategory
        pill.classList.toggle('is-active', active)
        pill.setAttribute('aria-pressed', active ? 'true' : 'false')
      }
    }
    renderTools()
  }

  function renderTools() {
    const list = $('mcpToolsList')
    const countPill = $('mcpToolsCountPill')
    const tabCount = $('mcpTabToolsCount')
    const total = MCP_TOOL_CATALOG.length
    if (tabCount) {
      tabCount.textContent = String(total)
    }
    if (!list) return
    list.replaceChildren()

    const query = toolsSearchQuery.trim().toLowerCase()
    const filtered = MCP_TOOL_CATALOG.filter((tool) => {
      if (toolsCategory !== 'all' && tool.category !== toolsCategory) return false
      if (!query) return true
      const desc = String(t(tool.descKey) || '').toLowerCase()
      const badge = String(getToolModeBadgeLabel(tool) || '').toLowerCase()
      return tool.name.toLowerCase().includes(query) || desc.includes(query) || badge.includes(query)
    })

    if (countPill) {
      countPill.textContent = filtered.length === total ? String(total) : `${filtered.length} / ${total}`
    }

    if (filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'mcp-empty'
      empty.textContent = t('panel.mcp.noToolsMatch')
      list.appendChild(empty)
      return
    }

    for (const tool of filtered) {
      const item = document.createElement('div')
      item.className = 'mcp-tool-item'
      item.dataset.toolName = tool.name
      item.dataset.toolCategory = tool.category

      const head = document.createElement('div')
      head.className = 'mcp-tool-head'

      const nameEl = document.createElement('code')
      nameEl.className = 'mcp-tool-name'
      nameEl.textContent = tool.name
      head.appendChild(nameEl)

      const badge = document.createElement('span')
      badge.className = 'mcp-tool-badge'
      badge.dataset.tone = tool.category
      badge.textContent = getToolModeBadgeLabel(tool)
      head.appendChild(badge)

      const descEl = document.createElement('p')
      descEl.className = 'mcp-tool-desc'
      descEl.textContent = t(tool.descKey)

      item.appendChild(head)
      item.appendChild(descEl)
      list.appendChild(item)
    }
  }

  function resetSearchAndFilterState() {
    profilesSearchQuery = ''
    clientProfilesSearchQuery = ''
    toolsSearchQuery = ''
    toolsCategory = 'all'
    const profilesSearchEl = $('mcpProfilesSearchInput')
    if (profilesSearchEl) profilesSearchEl.value = ''
    const clientSearchEl = $('mcpClientProfilesSearchInput')
    if (clientSearchEl) clientSearchEl.value = ''
    const toolsSearchEl = $('mcpToolsSearchInput')
    if (toolsSearchEl) toolsSearchEl.value = ''
    setToolsCategory('all')
  }

  function renderSettings(snapshot) {
    settingsSnapshot = snapshot || null
    const enabledEl = $('mcpEnabledCheckbox')
    const autoApproveEl = $('mcpAutoApproveWritesCheckbox')
    const portEl = $('mcpPortInput')
    const endpointEl = $('mcpEndpointValue')
    const copyEndpointBtn = $('mcpCopyEndpointBtn')

    if (enabledEl) enabledEl.checked = Boolean(snapshot?.enabled)
    if (autoApproveEl) autoApproveEl.checked = Boolean(snapshot?.autoApproveWrites)
    if (portEl) {
      const portNum = Number(snapshot?.port)
      portEl.value = Number.isInteger(portNum) && portNum > 0 ? String(portNum) : ''
    }
    const endpointStr = snapshot?.endpoint ? String(snapshot.endpoint) : ''
    if (endpointEl) {
      endpointEl.textContent = endpointStr || t('panel.mcp.endpointUnavailable')
    }
    if (copyEndpointBtn) {
      copyEndpointBtn.disabled = !endpointStr
    }

    renderStatusBadge(snapshot?.status)
    renderBindPill(snapshot)
    renderProfiles(snapshot?.profiles)
    renderClients(snapshot?.clients, snapshot?.profiles)
    renderTools()
    updateConfigSnippet()
  }

  async function hydrateStatus() {
    if (disposed || !isPanelActive() || settingsModalOpen) return
    try {
      const data = await rpc('mcp.settings.get', {}, { timeoutMs: 8000 })
      if (disposed || !isPanelActive() || !data || typeof data !== 'object') return
      if (!settingsModalOpen) {
        settingsSnapshot = data
        renderStatusBadge(settingsSnapshot.status)
      }
    } catch {
      // Ignore boot hydration failures on hosts without Local MCP support
    }
  }

  async function refreshSettings(epoch = settingsModalEpoch, isInitialOpen = false) {
    if (!isSettingsSessionActive(epoch)) return
    const seq = ++settingsLoadSeq
    settingsAbort?.abort()
    settingsAbort = typeof AbortController === 'function' ? new AbortController() : null
    const rpcOpts = settingsAbort
      ? { signal: settingsAbort.signal, timeoutMs: 10000 }
      : { timeoutMs: 10000 }
    setSettingsBusy(true)
    try {
      const data = await rpc('mcp.settings.get', {}, rpcOpts)
      if (!isSettingsSessionActive(epoch) || seq !== settingsLoadSeq) return
      renderSettings(data)
    } catch {
      if (!isSettingsSessionActive(epoch) || seq !== settingsLoadSeq) return
      setSettingsNotice(t('panel.mcp.loadFailed'), 'danger')
    } finally {
      if (isSettingsSessionActive(epoch) && seq === settingsLoadSeq) {
        setSettingsBusy(false)
        if (isInitialOpen && activeTab === 'server') {
          const enabledEl = $('mcpEnabledCheckbox')
          const modal = $('mcpSettingsModal')
          const active = typeof document !== 'undefined' ? document.activeElement : null
          const insideModal = active && active !== document.body && modal?.contains?.(active)
          if (enabledEl && !enabledEl.disabled && !insideModal) {
            enabledEl.focus()
          }
        }
      }
    }
  }

  async function handleSaveSettings() {
    const epoch = settingsModalEpoch
    if (settingsBusy || !isSettingsSessionActive(epoch)) return
    const enabled = Boolean($('mcpEnabledCheckbox')?.checked)
    const autoApproveWrites = Boolean($('mcpAutoApproveWritesCheckbox')?.checked)
    const rawPort = String($('mcpPortInput')?.value ?? '').trim()
    const port = Number(rawPort)
    if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
      setSettingsNotice(t('panel.mcp.invalidPort', { min: MIN_PORT, max: MAX_PORT }), 'danger')
      return
    }
    setSettingsNotice('')
    setSettingsBusy(true)
    try {
      const res = await rpc('mcp.settings.save', { enabled, port, autoApproveWrites })
      if (!isSettingsSessionActive(epoch)) return
      if (res?.ok === false || normalizeStatusKind(res?.status) === 'error') {
        setSettingsNotice(t('panel.mcp.saveFailed'), 'danger')
      } else {
        setSettingsNotice(t('panel.mcp.savedNotice'), 'success')
      }
      await refreshSettings(epoch)
    } catch {
      if (!isSettingsSessionActive(epoch)) return
      setSettingsNotice(t('panel.mcp.saveFailed'), 'danger')
      setSettingsBusy(false)
    }
  }

  async function handleProfileAccessChange(profileId, access) {
    const epoch = settingsModalEpoch
    if (settingsBusy || !ACCESS_VALUES.includes(access) || !isSettingsSessionActive(epoch)) return
    const preservedChecked = captureCheckedProfileIds()
    setSettingsNotice('')
    setSettingsBusy(true)
    try {
      await rpc('mcp.profile.set', { profileId, access })
      if (!isSettingsSessionActive(epoch)) return
      setSettingsNotice(t('panel.mcp.profileUpdated'), 'success')
      await refreshSettings(epoch)
      if (isSettingsSessionActive(epoch)) {
        restoreCheckedProfileIds(preservedChecked)
      }
    } catch {
      if (!isSettingsSessionActive(epoch)) return
      setSettingsBusy(false)
      if (settingsSnapshot) {
        renderProfiles(settingsSnapshot.profiles)
        restoreCheckedProfileIds(preservedChecked)
      }
      setSettingsNotice(t('panel.mcp.profileUpdateFailed'), 'danger')
    }
  }

  async function handleCreateClient() {
    const epoch = settingsModalEpoch
    if (settingsBusy || !isSettingsSessionActive(epoch)) return
    const labelInput = $('mcpClientLabelInput')
    const label = String(labelInput?.value ?? '').trim()
    if (!label) {
      setSettingsNotice(t('panel.mcp.clientLabelRequired'), 'danger')
      labelInput?.focus()
      return
    }
    const profileIds = Array.from(captureCheckedProfileIds())
    if (profileIds.length === 0) {
      setSettingsNotice(t('panel.mcp.clientProfilesRequired'), 'danger')
      return
    }

    if (pendingRevokeClientId !== null) {
      pendingRevokeClientId = null
      if (settingsSnapshot) {
        renderClients(settingsSnapshot.clients, settingsSnapshot.profiles)
      }
    }
    setSettingsNotice('')
    clearTokenReveal()
    setSettingsBusy(true)
    try {
      const res = await rpc('mcp.client.create', { label, profileIds })
      if (!isSettingsSessionActive(epoch)) return
      if (labelInput) labelInput.value = ''
      selectedClientProfileIds.clear()
      clientProfilesSearchQuery = ''
      const clientSearchEl = $('mcpClientProfilesSearchInput')
      if (clientSearchEl) clientSearchEl.value = ''
      updateClientSelectedPill()
      if (isDocumentVisible() && res && typeof res.token === 'string' && res.token.length > 0) {
        showTokenReveal(res.token)
      }
      setSettingsNotice(t('panel.mcp.clientCreated'), 'success')
      await refreshSettings(epoch)
    } catch {
      if (!isSettingsSessionActive(epoch)) return
      setSettingsNotice(t('panel.mcp.clientCreateFailed'), 'danger')
      setSettingsBusy(false)
    }
  }

  async function handleRevokeClient(clientId) {
    const epoch = settingsModalEpoch
    if (settingsBusy || !clientId || !isSettingsSessionActive(epoch)) return
    const wasConfirmFocused = captureFocusedClientAction()
    setSettingsNotice('')
    setSettingsBusy(true)
    try {
      await rpc('mcp.client.revoke', { clientId })
      if (!isSettingsSessionActive(epoch)) return
      pendingRevokeClientId = null
      setSettingsNotice(t('panel.mcp.clientRevoked'), 'success')
      await refreshSettings(epoch)
      if (isSettingsSessionActive(epoch) && wasConfirmFocused) {
        const nextRevoke = $('mcpClientsList')?.querySelector('.mcp-revoke-client-btn')
        if (nextRevoke && typeof nextRevoke.focus === 'function') {
          nextRevoke.focus()
        } else {
          $('mcpClientLabelInput')?.focus()
        }
      }
    } catch {
      if (!isSettingsSessionActive(epoch)) return
      pendingRevokeClientId = null
      if (settingsSnapshot) {
        renderClients(settingsSnapshot.clients, settingsSnapshot.profiles)
      }
      setSettingsNotice(t('panel.mcp.clientRevokeFailed'), 'danger')
      setSettingsBusy(false)
      if (wasConfirmFocused) {
        const revokeBtn = findClientActionButton($('mcpClientsList'), 'data-mcp-revoke', String(clientId))
        if (revokeBtn && typeof revokeBtn.focus === 'function') {
          revokeBtn.focus()
        }
      }
    }
  }

  function openSettingsModal() {
    if (disposed || !isPanelActive()) return
    const modal = $('mcpSettingsModal')
    if (!modal) return
    settingsModalOpen = true
    settingsModalEpoch += 1
    pendingRevokeClientId = null
    lastSettingsTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : $('mcpBtn')
    clearCopyButtonTimers()
    clearTokenReveal()
    selectedClientProfileIds.clear()
    collapsedPolicyFolders.clear()
    collapsedClientFolders.clear()
    updateClientSelectedPill()
    resetSearchAndFilterState()
    setActiveTab('server')
    setGuideExpanded(true)
    setNoteDetailsExpanded(false)
    renderOverviewCompat()
    setSettingsNotice('')
    if (settingsSnapshot) {
      renderSettings(settingsSnapshot)
    } else {
      renderStatusBadge('off')
      renderBindPill(null)
      const endpointEl = $('mcpEndpointValue')
      if (endpointEl) endpointEl.textContent = t('panel.mcp.endpointUnavailable')
      renderTools()
      updateConfigSnippet()
    }
    modal.hidden = false
    $('mcpEnabledCheckbox')?.focus()
    void refreshSettings(settingsModalEpoch, true)
  }

  function closeSettingsModal() {
    const modal = $('mcpSettingsModal')
    settingsModalOpen = false
    settingsModalEpoch += 1
    settingsLoadSeq += 1
    settingsAbort?.abort()
    settingsAbort = null
    pendingRevokeClientId = null
    setSettingsBusy(false)
    clearCopyButtonTimers()
    clearTokenReveal()
    selectedClientProfileIds.clear()
    collapsedPolicyFolders.clear()
    collapsedClientFolders.clear()
    updateClientSelectedPill()
    resetSearchAndFilterState()
    setActiveTab('server')
    setGuideExpanded(true)
    setNoteDetailsExpanded(false)
    renderOverviewCompat()
    setSettingsNotice('')
    const labelInput = $('mcpClientLabelInput')
    if (labelInput) labelInput.value = ''
    if (modal) modal.hidden = true
    if (lastSettingsTrigger && typeof lastSettingsTrigger.focus === 'function') {
      lastSettingsTrigger.focus()
    }
    lastSettingsTrigger = null
  }

  function clearApprovalDom() {
    const ids = ['mcpApprovalClient', 'mcpApprovalProfile', 'mcpApprovalPreview', 'mcpApprovalModeBadge']
    for (const id of ids) {
      const el = $(id)
      if (el) el.textContent = ''
    }
    const errEl = $('mcpApprovalError')
    if (errEl) {
      errEl.textContent = ''
      errEl.hidden = true
    }
  }

  function dismissApprovalModal(restoreFocus = true) {
    const modal = $('mcpApprovalModal')
    activeApproval = null
    resolvingApproval = false
    clearApprovalDom()
    const approveBtn = $('mcpApprovalApproveBtn')
    const denyBtn = $('mcpApprovalDenyBtn')
    if (approveBtn) approveBtn.disabled = false
    if (denyBtn) denyBtn.disabled = false
    if (modal) modal.hidden = true
    if (restoreFocus && lastApprovalTrigger && typeof lastApprovalTrigger.focus === 'function') {
      lastApprovalTrigger.focus()
    }
    lastApprovalTrigger = null
  }

  function renderApprovalModal(claim) {
    const modal = $('mcpApprovalModal')
    if (!modal) return
    const clientEl = $('mcpApprovalClient')
    const profileEl = $('mcpApprovalProfile')
    const previewEl = $('mcpApprovalPreview')
    const modeBadge = $('mcpApprovalModeBadge')

    if (clientEl) clientEl.textContent = String(claim.clientLabel || '')
    if (profileEl) profileEl.textContent = String(claim.profileName || claim.profileId || '')
    if (previewEl) previewEl.textContent = String(claim.preview || '')
    if (modeBadge) {
      const isWrite = String(claim.mode || '').toLowerCase() === 'write'
      modeBadge.textContent = isWrite ? t('panel.mcp.modeWrite') : t('panel.mcp.modeRead')
      modeBadge.className = isWrite ? 'mcp-mode-pill mcp-mode-write' : 'mcp-mode-pill mcp-mode-read'
    }

    lastApprovalTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    modal.hidden = false
    $('mcpApprovalDenyBtn')?.focus()
  }

  async function resolveActiveApproval(approved) {
    if (!activeApproval || resolvingApproval) return
    if (approved && (!isPanelActive() || !isDocumentVisible())) {
      return
    }
    const id = activeApproval.id
    resolvingApproval = true
    const approveBtn = $('mcpApprovalApproveBtn')
    const denyBtn = $('mcpApprovalDenyBtn')
    if (approveBtn) approveBtn.disabled = true
    if (denyBtn) denyBtn.disabled = true
    try {
      await rpc('mcp.approval.resolve', { id, approved: Boolean(approved) })
      if (activeApproval && activeApproval.id === id) {
        dismissApprovalModal(true)
      }
    } catch {
      if (!isPanelActive() || !activeApproval || activeApproval.id !== id) return
      resolvingApproval = false
      if (approved && !isDocumentVisible()) {
        void resolveActiveApproval(false)
        return
      }
      if (approveBtn) approveBtn.disabled = false
      if (denyBtn) denyBtn.disabled = false
      const errEl = $('mcpApprovalError')
      if (errEl) {
        errEl.textContent = t('panel.mcp.approvalResolveFailed')
        errEl.hidden = false
      }
    }
  }

  function denyActiveApproval() {
    if (!activeApproval) return
    void resolveActiveApproval(false)
  }

  async function handleApprovalRequested(ev) {
    const id = ev && typeof ev.id === 'string' ? ev.id.trim() : ''
    if (!id) return
    if (!isPanelActive() || !isDocumentVisible()) return
    if (activeApproval || claimingApprovalId) return

    claimingApprovalId = id
    inFlightClaimIds.add(id)
    try {
      const claim = await rpc('mcp.approval.claim', { id })
      const claimed = Boolean(claim && typeof claim === 'object' && claim.id === id)
      const wasClaiming = claimingApprovalId === id
      if (wasClaiming) {
        claimingApprovalId = null
      }
      const wasClosed = closedApprovalIds.delete(id)
      if (!claimed || wasClosed) return
      if (!wasClaiming || !isPanelActive() || !isDocumentVisible()) {
        void rpc('mcp.approval.resolve', { id, approved: false }).catch(() => {})
        return
      }
      activeApproval = claim
      renderApprovalModal(claim)
    } catch {
      if (claimingApprovalId === id) {
        claimingApprovalId = null
      }
      closedApprovalIds.delete(id)
    } finally {
      inFlightClaimIds.delete(id)
    }
  }

  function handleApprovalClosed(ev) {
    const id = ev && typeof ev.id === 'string' ? ev.id.trim() : ''
    if (!id) return
    if (inFlightClaimIds.has(id)) {
      closedApprovalIds.add(id)
    }
    if (claimingApprovalId === id) {
      claimingApprovalId = null
    }
    if (activeApproval && activeApproval.id === id) {
      dismissApprovalModal(true)
    }
  }

  function onVisibilityChange() {
    if (!isDocumentVisible()) {
      clearTokenReveal()
      if (activeApproval) {
        void resolveActiveApproval(false)
      }
    }
  }

  function onLocaleChanged() {
    clearCopyButtonTimers()
    if (settingsSnapshot) {
      const focusedClientAction = captureFocusedClientAction()
      let draft = null
      if (settingsModalOpen) {
        const enabledEl = $('mcpEnabledCheckbox')
        const autoApproveEl = $('mcpAutoApproveWritesCheckbox')
        const portEl = $('mcpPortInput')
        const labelEl = $('mcpClientLabelInput')
        draft = {
          enabled: enabledEl ? Boolean(enabledEl.checked) : undefined,
          autoApproveWrites: autoApproveEl ? Boolean(autoApproveEl.checked) : undefined,
          portValue: portEl ? String(portEl.value) : undefined,
          labelValue: labelEl ? String(labelEl.value) : undefined,
          checkedProfileIds: captureCheckedProfileIds(),
          guideExpanded,
          noteDetailsExpanded,
          activeTab,
        }
      }
      renderSettings(settingsSnapshot)
      renderOverviewCompat()
      if (draft) {
        const enabledEl = $('mcpEnabledCheckbox')
        const autoApproveEl = $('mcpAutoApproveWritesCheckbox')
        const portEl = $('mcpPortInput')
        const labelEl = $('mcpClientLabelInput')
        if (enabledEl && draft.enabled !== undefined) enabledEl.checked = draft.enabled
        if (autoApproveEl && draft.autoApproveWrites !== undefined) {
          autoApproveEl.checked = draft.autoApproveWrites
        }
        if (portEl && draft.portValue !== undefined) portEl.value = draft.portValue
        if (labelEl && draft.labelValue !== undefined) labelEl.value = draft.labelValue
        restoreCheckedProfileIds(draft.checkedProfileIds)
        setGuideExpanded(draft.guideExpanded)
        setNoteDetailsExpanded(draft.noteDetailsExpanded)
        setActiveTab(draft.activeTab)
        updateConfigSnippet()
      }
      restoreFocusedClientAction(focusedClientAction)
    } else {
      renderOverviewCompat()
      renderStatusBadge('off')
      renderBindPill(null)
      const endpointEl = $('mcpEndpointValue')
      if (endpointEl) endpointEl.textContent = t('panel.mcp.endpointUnavailable')
      renderTools()
      updateConfigSnippet()
    }
    if (activeApproval) {
      const modeBadge = $('mcpApprovalModeBadge')
      if (modeBadge) {
        const isWrite = String(activeApproval.mode || '').toLowerCase() === 'write'
        modeBadge.textContent = isWrite ? t('panel.mcp.modeWrite') : t('panel.mcp.modeRead')
      }
    }
  }

  function bindEvents() {
    if (bound && !disposed) return
    bound = true
    disposed = false
    eventsAbort?.abort()
    eventsAbort = typeof AbortController === 'function' ? new AbortController() : null
    const sig = eventsAbort ? { signal: eventsAbort.signal } : undefined

    renderOverviewCompat()
    const mcpBtn = $('mcpBtn')
    if (mcpBtn) {
      mcpBtn.addEventListener('click', openSettingsModal, sig)
    }
    $('mcpSettingsCloseBtn')?.addEventListener('click', closeSettingsModal, sig)
    $('mcpModalDoneBtn')?.addEventListener('click', closeSettingsModal, sig)
    $('mcpSaveBtn')?.addEventListener('click', () => {
      void handleSaveSettings()
    }, sig)
    $('mcpCopyEndpointBtn')?.addEventListener('click', (e) => {
      const endpoint = settingsSnapshot?.endpoint ? String(settingsSnapshot.endpoint) : ''
      if (!endpoint) return
      void performCopy(endpoint, e.currentTarget, 'panel.mcp.endpointCopied')
    }, sig)
    $('mcpGuideToggleBtn')?.addEventListener('click', () => {
      setGuideExpanded(!guideExpanded)
    }, sig)
    $('mcpNoteDetailsBtn')?.addEventListener('click', () => {
      setNoteDetailsExpanded(!noteDetailsExpanded)
    }, sig)
    $('mcpViewCompatBtn')?.addEventListener('click', () => {
      setActiveTab('server')
      setNoteDetailsExpanded(true)
      const group = $('mcpNoteDetailsGroup')
      if (group && typeof group.scrollIntoView === 'function') {
        group.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
      $('mcpNoteDetailsBtn')?.focus()
    }, sig)
    $('mcpCopyConfigBtn')?.addEventListener('click', (e) => {
      const snippet = $('mcpConfigSnippet')?.textContent || ''
      void performCopy(snippet, e.currentTarget, 'panel.mcp.configCopied')
    }, sig)
    const portInput = $('mcpPortInput')
    if (portInput) {
      portInput.addEventListener('input', updateConfigSnippet, sig)
      portInput.addEventListener('change', updateConfigSnippet, sig)
    }

    const tabsBar = $('mcpTabsBar')
    if (tabsBar) {
      for (const tabBtn of tabsBar.querySelectorAll('.mcp-tab')) {
        tabBtn.addEventListener('click', () => {
          setActiveTab(tabBtn.dataset.mcpTab)
        }, sig)
      }
      tabsBar.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
        const idx = MCP_TABS.indexOf(activeTab)
        let nextIdx = idx >= 0 ? idx : 0
        if (e.key === 'ArrowRight') nextIdx = (nextIdx + 1) % MCP_TABS.length
        else if (e.key === 'ArrowLeft') nextIdx = (nextIdx - 1 + MCP_TABS.length) % MCP_TABS.length
        else if (e.key === 'Home') nextIdx = 0
        else if (e.key === 'End') nextIdx = MCP_TABS.length - 1
        e.preventDefault()
        setActiveTab(MCP_TABS[nextIdx], true)
      }, sig)
    }

    const profilesSearchInput = $('mcpProfilesSearchInput')
    if (profilesSearchInput) {
      profilesSearchInput.addEventListener('input', () => {
        profilesSearchQuery = String(profilesSearchInput.value || '')
        renderProfilePolicyList(getNormalizedProfiles(settingsSnapshot?.profiles))
      }, sig)
    }

    $('mcpProfilesToggleFoldersBtn')?.addEventListener('click', () => {
      handleToggleAllFolders('mcpProfilesList', collapsedPolicyFolders, 'mcpProfilesToggleFoldersBtn')
    }, sig)

    const clientProfilesSearchInput = $('mcpClientProfilesSearchInput')
    if (clientProfilesSearchInput) {
      clientProfilesSearchInput.addEventListener('input', () => {
        syncSelectedClientProfileIdsFromDom()
        clientProfilesSearchQuery = String(clientProfilesSearchInput.value || '')
        renderClientProfileChecklist(getNormalizedProfiles(settingsSnapshot?.profiles))
      }, sig)
    }

    $('mcpClientToggleFoldersBtn')?.addEventListener('click', () => {
      handleToggleAllFolders('mcpClientProfilesList', collapsedClientFolders, 'mcpClientToggleFoldersBtn')
    }, sig)

    const toolsSearchInput = $('mcpToolsSearchInput')
    if (toolsSearchInput) {
      toolsSearchInput.addEventListener('input', () => {
        toolsSearchQuery = String(toolsSearchInput.value || '')
        renderTools()
      }, sig)
    }

    const toolsFilterGroup = $('mcpToolsFilterGroup')
    if (toolsFilterGroup) {
      for (const pill of toolsFilterGroup.querySelectorAll('.mcp-filter-pill')) {
        pill.addEventListener('click', () => {
          setToolsCategory(pill.dataset.mcpToolCat)
        }, sig)
      }
    }

    $('mcpTokenCopyBtn')?.addEventListener('click', (e) => {
      const tokenVal = revealedToken || $('mcpTokenValue')?.textContent || ''
      if (!tokenVal) return
      void performCopy(tokenVal, e.currentTarget, 'panel.mcp.tokenCopied')
    }, sig)
    $('mcpCreateClientBtn')?.addEventListener('click', () => {
      void handleCreateClient()
    }, sig)
    $('mcpClientSelectAllBtn')?.addEventListener('click', () => {
      handleToggleSelectAllClients()
    }, sig)
    $('mcpTokenDismissBtn')?.addEventListener('click', clearTokenReveal, sig)
    $('mcpApprovalDenyBtn')?.addEventListener('click', () => {
      void resolveActiveApproval(false)
    }, sig)
    $('mcpApprovalApproveBtn')?.addEventListener('click', () => {
      void resolveActiveApproval(true)
    }, sig)

    const settingsModal = $('mcpSettingsModal')
    if (settingsModal) {
      let pointerDownTarget = null
      settingsModal.addEventListener('pointerdown', (e) => {
        pointerDownTarget = e.target
      }, sig)
      settingsModal.addEventListener('mousedown', (e) => {
        pointerDownTarget = e.target
      }, sig)
      settingsModal.addEventListener('click', (e) => {
        const startedOnBackdrop = !pointerDownTarget || pointerDownTarget === settingsModal
        pointerDownTarget = null
        if (e.target === settingsModal && startedOnBackdrop) closeSettingsModal()
      }, sig)
    }

    if (window.orca?.plugin?.on) {
      try {
        trackOrcaDisposable(window.orca.plugin.on('mcp.approval.requested', (ev) => {
          void handleApprovalRequested(ev)
        }))
        trackOrcaDisposable(window.orca.plugin.on('mcp.approval.closed', (ev) => {
          handleApprovalClosed(ev)
        }))
      } catch (err) {
        console.warn('[PanelMcp] Failed to subscribe to MCP approval events:', err)
      }
    }
  }

  function dispose() {
    disposed = true
    bound = false
    eventsAbort?.abort()
    eventsAbort = null
    settingsAbort?.abort()
    settingsAbort = null
    settingsModalOpen = false
    settingsModalEpoch += 1
    settingsLoadSeq += 1
    pendingRevokeClientId = null
    setSettingsBusy(false)
    clearCopyButtonTimers()
    claimingApprovalId = null
    clearTokenReveal()
    selectedClientProfileIds.clear()
    collapsedPolicyFolders.clear()
    collapsedClientFolders.clear()
    updateClientSelectedPill()
    resetSearchAndFilterState()
    setActiveTab('server')
    setGuideExpanded(true)
    setNoteDetailsExpanded(false)
    renderOverviewCompat()
    setSettingsNotice('')
    if (activeApproval) {
      const id = activeApproval.id
      dismissApprovalModal(false)
      void rpc('mcp.approval.resolve', { id, approved: false }).catch(() => {})
    } else {
      dismissApprovalModal(false)
    }
    const settingsModal = $('mcpSettingsModal')
    if (settingsModal) settingsModal.hidden = true
  }

  return {
    bindEvents,
    hydrateStatus,
    openSettingsModal,
    closeSettingsModal,
    denyActiveApproval,
    onVisibilityChange,
    onLocaleChanged,
    dispose,
  }
}
