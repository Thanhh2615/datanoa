// src/panel/panel-connection-form.js
// Side Panel Connection Form, Engine Selector, URI Parser & Workspace Auto-Discovery

import { isReservedFolderName, normalizeConnectionFolderKey } from '../shared-connection-order.js'
import { getDriverCapabilityNotice } from '../shared-driver-capabilities.js'
import { getCredentialStatusMessage } from '../shared-connection-credential.js'
import { workspaceIdsMatch } from '../shared-workspace-id.js'
import {
  isCloudDatabaseHost,
  sanitizeLibsqlFormUrlAndName,
  scrubNetworkFormUrl,
  validateReadOnlyProfileOptions,
} from '../shared-sql-safety.js'
import {
  ENGINES,
  ENGINE_BY_ID,
  compactPathLabel,
  maskConnectionUriSecret,
} from './panel-core.js'
import {
  $,
  setDbLogoElement,
  rpc,
  setButtonLoading,
  getFolderSvgMarkup,
  enhanceCollapsibleSelectDropdown,
  syncSelectTooltip,
  openPanelFilePickerModal,
  writeTextToClipboard,
} from './panel-utils.js'
import { formatNumber, t, tp } from '../shared-i18n.js'

function deriveSmartSqliteConnName(filePath) {
  const parts = String(filePath || '')
    .split(/[\\/]/)
    .filter(Boolean)
  const base = parts[parts.length - 1] || 'database.db'
  const parent = parts.length > 1 ? parts[parts.length - 2] : ''
  const stem = base.replace(/\.(?:db|sqlite|sqlite3|db3)$/i, '')
  if (!stem || stem === '.' || stem.startsWith('.')) {
    return parent ? `${parent}/${base}` : base
  }
  return base
}

function extractScannedFolderName(rawPath) {
  const trimmed = String(rawPath || '').trim().replace(/[\\/]+$/, '')
  if (!trimmed) return String(rawPath || '').trim()
  const parts = trimmed.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || trimmed
}

export function formatConnSubtitle(conn) {
  if (!conn) return ''
  if (conn.driver === 'sqlite' || conn.driver === 'duckdb') return conn.filePath || conn.database
  if (conn.driver === 'libsql') return conn.url ? maskConnectionUriSecret(conn.url) : conn.database
  if (conn.driver === 'd1') {
    const acct = String(conn.d1AccountId || '').trim()
    const dbId = String(conn.d1DatabaseId || conn.database || '').trim()
    if (acct && dbId) return `${acct}/${dbId}`
    if (dbId) return dbId
    if (conn.url) return maskConnectionUriSecret(conn.url)
    return 'Cloudflare D1'
  }
  if (conn.driver === 'redis') {
    const db = conn.redisDb ?? 0
    return `${conn.host || 'localhost'}:${conn.port || 6379}/db${db}`
  }
  const meta = ENGINE_BY_ID[conn.driver]
  const port = conn.port || meta?.defaultPort || 5432
  return `${conn.user ? `${conn.user}@` : ''}${conn.host || 'localhost'}:${port}/${conn.database}`
}

function isPanelOptionsDriver(driver) {
  return (
    driver === 'postgres' ||
    driver === 'cockroachdb' ||
    driver === 'snowflake' ||
    driver === 'bigquery' ||
    driver === 'cassandra'
  )
}

function isPanelUrlFieldDriver(driver) {
  return (
    driver === 'clickhouse' ||
    driver === 'mongodb' ||
    driver === 'elasticsearch' ||
    driver === 'neo4j' ||
    driver === 'custom'
  )
}

export function createPanelConnectionFormController(ctx) {
  const {
    state,
    showBanner,
    showFormNotice,
    clearFormNotice,
    setFormOpen,
    updateViewportLayout,
    savePanelViewState,
    copyText,
    clearUriPasteTimer,
  } = ctx

  let detectSeq = 0
  const detectBtnSeq = new WeakMap()
  let parseUriSeq = 0
  let refreshByodSeq = 0
  let credentialStatusSeq = 0
  let dockerApplySeq = 0
  let byodActionBusy = false
  let activeAutoCandidateId = null
  let activeAutoRawUri = null
  let activeAutoDisplayUri = null
  let lastParsedDisplayUri = ''
  let lastParsedCandidateId = ''
  let spotlightTimer = null
  let byodGroupEl = null
  let byodToggleBtn = null
  let byodToggleCountEl = null
  let byodTilesGridEl = null
  let byodEnginesCount = 0
  let byodGroupExpanded = false
  let orgSafetyExpanded = false

  function prefersReducedMotionUi() {
    try {
      return Boolean(
        typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
    } catch {
      return false
    }
  }

  function focusElementWithoutScroll(el) {
    if (!el || typeof el.focus !== 'function') return
    try {
      el.focus({ preventScroll: true })
    } catch {
      el.focus()
    }
  }

  function setByodGroupExpanded(expanded) {
    byodGroupExpanded = Boolean(expanded)
    if (byodGroupEl) byodGroupEl.classList.toggle('is-expanded', byodGroupExpanded)
    if (byodToggleBtn) {
      byodToggleBtn.setAttribute('aria-expanded', byodGroupExpanded ? 'true' : 'false')
    }
    if (byodTilesGridEl) byodTilesGridEl.hidden = !byodGroupExpanded
  }

  function syncByodToggleBadge(driverId) {
    if (!byodToggleCountEl) return
    if (BYOD_IDS.has(driverId)) {
      byodToggleCountEl.textContent = ENGINE_BY_ID[driverId]?.label || driverId
    } else {
      byodToggleCountEl.textContent = String(byodEnginesCount)
    }
  }

  function setOrgSafetyExpanded(expanded) {
    orgSafetyExpanded = Boolean(expanded)
    const grp = $('connOrgSafetyGroup')
    const toggle = $('connOrgSafetyToggle')
    const bodyEl = $('connOrgSafetyBody')
    if (grp) grp.classList.toggle('is-expanded', orgSafetyExpanded)
    if (toggle) toggle.setAttribute('aria-expanded', orgSafetyExpanded ? 'true' : 'false')
    if (bodyEl) bodyEl.hidden = !orgSafetyExpanded
  }

  function hasNonDefaultOrgSafety() {
    const folder = ($('formFolder')?.value || '').trim()
    const scope = ($('formWorkspaceScope')?.value || '').trim()
    const policy = ($('formAiPolicy')?.value || '').trim()
    const ro = Boolean($('formReadOnly')?.checked)
    const tag = state.formColorTag && state.formColorTag !== 'none'
    return Boolean(folder || scope || policy || ro || tag)
  }

  function syncOrgSafetySummary() {
    const summaryEl = $('connOrgSafetySummary')
    if (!summaryEl) return
    const parts = []
    if (state.formColorTag && state.formColorTag !== 'none') {
      const lbl =
        state.formColorTag === 'prod'
          ? t('panel.form.envProd')
          : state.formColorTag === 'staging'
            ? t('panel.form.envStaging')
            : t('panel.form.envDev')
      parts.push(lbl)
    }
    if ($('formReadOnly')?.checked) parts.push(t('panel.form.summaryReadOnly'))
    const folder = ($('formFolder')?.value || '').trim()
    if (folder) parts.push(folder.length > 18 ? `${folder.slice(0, 17)}…` : folder)
    if (($('formWorkspaceScope')?.value || '').trim()) parts.push(t('panel.form.summaryPinned'))
    const policy = ($('formAiPolicy')?.value || '').trim()
    if (policy) parts.push(t('panel.form.summaryAi', { policy }))
    summaryEl.textContent = parts.join(' · ')
    summaryEl.hidden = parts.length === 0
  }

  function syncOrgSafetyState() {
    setOrgSafetyExpanded(hasNonDefaultOrgSafety())
    syncOrgSafetySummary()
  }

  function clearFormImportSpotlight(clearSourcePill = true) {
    if (spotlightTimer !== null) {
      clearTimeout(spotlightTimer)
      spotlightTimer = null
    }
    const card = $('connDetailsCard')
    if (card) card.classList.remove('is-form-spotlight')
    if (clearSourcePill) {
      const pill = $('connDetailsSourcePill')
      if (pill) {
        pill.textContent = ''
        pill.hidden = true
      }
    }
  }

  function focusConnectionFormAfterImport(opts = {}) {
    const { sourceLabel = '', preferredField = null, collapseDiscovery = false } = opts
    if (collapseDiscovery) {
      state.discoveredSearch = ''
      if ($('discoveredSearchInput')) $('discoveredSearchInput').value = ''
      state.discoveryCollapsed = { env: true, docker: true, sqlite: true }
      renderDiscoveredItems()
    }
    clearFormImportSpotlight(false)
    const pill = $('connDetailsSourcePill')
    if (pill && sourceLabel) {
      pill.textContent = t('panel.form.filledFrom', { source: sourceLabel })
      pill.hidden = false
    }

    const driver = state.formDriver
    let targetEl = preferredField || null
    if (!targetEl) {
      if ((driver === 'sqlite' || driver === 'duckdb') && !$('formFilePath')?.value.trim()) {
        targetEl = $('formFilePath')
      } else if (driver === 'libsql' && !$('formLibsqlUrl')?.value.trim()) {
        targetEl = $('formLibsqlUrl')
      } else if (
        driver !== 'sqlite' &&
        driver !== 'duckdb' &&
        driver !== 'libsql' &&
        !$('formHost')?.value.trim()
      ) {
        targetEl = $('formHost')
      } else {
        targetEl = $('formName')
      }
    }

    const card = $('connDetailsCard')
    const scrollBehavior = prefersReducedMotionUi() ? 'auto' : 'smooth'
    const scrollTarget = preferredField || card || targetEl
    if (scrollTarget && typeof scrollTarget.scrollIntoView === 'function') {
      scrollTarget.scrollIntoView({
        behavior: scrollBehavior,
        block: preferredField ? 'center' : 'nearest',
      })
    }
    if (targetEl && typeof targetEl.focus === 'function') {
      focusElementWithoutScroll(targetEl)
      if (targetEl === $('formName') && targetEl.value && typeof targetEl.select === 'function') {
        targetEl.select()
      }
    }
    if (card) {
      card.classList.add('is-form-spotlight')
      spotlightTimer = setTimeout(() => {
        spotlightTimer = null
        card.classList.remove('is-form-spotlight')
      }, 1400)
    }
  }

  function clearActiveAutoUri() {
    activeAutoCandidateId = null
    activeAutoRawUri = null
    activeAutoDisplayUri = null
  }

  function syncSslVerifyUi() {
    const sslOn = Boolean($('formSsl')?.checked)
    const verifyRow = $('sslVerifyRow')
    const verifyEl = $('formSslVerify')
    const sniRow = $('tlsServernameRow')
    const caRow = $('sslCaPathRow')
    if (verifyRow) {
      verifyRow.hidden = !sslOn
    }
    if (sniRow) {
      sniRow.hidden = !sslOn && !($('formTlsServername')?.value || '').trim()
    }
    if (caRow) {
      caRow.hidden = !sslOn && !($('formSslCaPath')?.value || '').trim()
    }
    if (verifyEl) {
      if (
        state.formSslMode === 'verify-ca' ||
        state.formSslMode === 'verify-full' ||
        state.formSslMode === 'strict'
      ) {
        verifyEl.checked = true
        verifyEl.disabled = true
      } else if (sslOn) {
        verifyEl.disabled = false
        verifyEl.checked =
          state.formSslRejectUnauthorized !== undefined
            ? state.formSslRejectUnauthorized !== false
            : state.formSslMode !== 'require'
      } else {
        verifyEl.disabled = true
        verifyEl.checked = true
      }
    }
  }

  function syncSshStatusUi(profile) {
    const row = $('sshStatusRow')
    const txt = $('sshStatusText')
    const btn = $('disableSshBtn')
    if (!row || !txt || !btn) return
    const target =
      profile ||
      (state.editingId && Array.isArray(state.connections)
        ? state.connections.find((c) => c && c.id === state.editingId)
        : state.sourceSecretConnId && Array.isArray(state.connections)
          ? state.connections.find((c) => c && c.id === state.sourceSecretConnId)
          : null)
    const hasSsh = Boolean(
      target && (target.sshEnabled || (Array.isArray(target.sshJumpHosts) && target.sshJumpHosts.length > 0))
    )
    if (!hasSsh) {
      row.hidden = true
      return
    }
    row.hidden = false
    if (state.sshExplicitlyDisabled === true) {
      txt.textContent = t('panel.form.sshDisabled')
      btn.textContent = t('panel.form.undoDisableSsh')
    } else {
      const hopCount = Array.isArray(target?.sshJumpHosts) ? target.sshJumpHosts.length : 0
      txt.textContent =
        hopCount > 0
          ? tp('panel.form.sshConfiguredHops', hopCount, { count: formatNumber(hopCount) })
          : t('panel.form.sshConfigured')
      btn.textContent = t('panel.form.disableSsh')
    }
  }
  const BYOD_IDS = new Set([
    'duckdb',
    'snowflake',
    'bigquery',
    'cassandra',
    'elasticsearch',
    'neo4j',
    'custom',
  ])
  const BYOD_NPM_PKGS = {
    duckdb: '@duckdb/node-api',
    snowflake: 'snowflake-sdk',
    bigquery: '@google-cloud/bigquery',
    cassandra: 'cassandra-driver',
    elasticsearch: '@elastic/elasticsearch',
    neo4j: 'neo4j-driver',
    custom: '',
  }
  const byodDefaultDirs = {}
  let byodHostPlatform = 'win32'
  let byodRegistryMap = new Map()
  let byodPendingSha = new Map()
  let byodStarterTemplates = {}

  function buildPanelByodCmd(driverId, folderPath) {
    const rawDir = (folderPath || '').replace(/[\r\n\0]/g, '').trim().replace(/[/\\]index\.m?js$/i, '')
    const fallbackDir =
      byodDefaultDirs[driverId] ||
      (byodHostPlatform === 'win32'
        ? `C:\\datanoa-drivers\\${driverId}`
        : `$HOME/datanoa-drivers/${driverId}`)
    const cleanDir = rawDir || fallbackDir
    const pkg = BYOD_NPM_PKGS[driverId] || ''
    const installStep = pkg ? ` && npm install --ignore-scripts ${pkg}` : ''
    if (byodHostPlatform === 'win32') {
      const psQuoted = `'${cleanDir.replace(/'/g, "''")}'`
      const psInstall = pkg ? `; if ($?) { npm install --ignore-scripts ${pkg} }` : ''
      return (
        `New-Item -ItemType Directory -Force -Path ${psQuoted} | Out-Null; ` +
        `Set-Location -LiteralPath ${psQuoted}; ` +
        `if ($?) { npm init -y }; ` +
        `if ($?) { npm pkg set type=module main=index.mjs }${psInstall}`
      )
    }
    const posixQuoted = cleanDir.startsWith('$HOME/')
      ? `"$HOME/${cleanDir.slice('$HOME/'.length).replace(/(["$`\\])/g, '\\$1')}"`
      : `'${cleanDir.replace(/'/g, `'\\''`)}'`
    return `mkdir -p ${posixQuoted} && cd ${posixQuoted} && npm init -y && npm pkg set type=module main=index.mjs${installStep}`
  }

  function syncPanelEngineCapNote() {
    const noteEl = $('panelEngineCapNote')
    if (!noteEl) return
    const notice = getDriverCapabilityNotice(state.formDriver)
    if (!notice) {
      noteEl.hidden = true
      return
    }
    noteEl.dataset.tone = notice.tone
    const titleEl = $('panelEngineCapTitle')
    const detailEl = $('panelEngineCapDetail')
    if (titleEl) titleEl.textContent = t(notice.titleKey)
    if (detailEl) detailEl.textContent = t(notice.detailKey, notice.detailParams)
    noteEl.hidden = false
  }

  function syncPanelByodBox() {
    const box = $('panelByodSetupBox')
    if (!box) return
    const driver = state.formDriver
    if (!BYOD_IDS.has(driver)) {
      box.hidden = true
      return
    }
    box.hidden = false
    const meta = ENGINE_BY_ID[driver]
    const item = byodRegistryMap.get(driver)
    const isVerified = item?.status === 'local-verified'
    $('panelByodTitle').textContent = t('panel.form.byodTitleDriver', {
      driver: meta?.label || driver,
    })
    const badge = $('panelByodStatusBadge')
    badge.className = `badge ${isVerified ? 'badge-ok' : 'badge-neutral'}`
    badge.textContent = isVerified
      ? t('panel.form.byodVerifiedBadge', { hash: (item?.sha256 || '').slice(0, 8) })
      : t('panel.form.byodNotConfigured')
    const hasNpmPkg = Boolean(BYOD_NPM_PKGS[driver])
    $('panelByodGuide').textContent = isVerified
      ? t('panel.form.byodGuideVerified', { path: item?.resolvedEntry || item?.localPath || '' })
      : hasNpmPkg
        ? t('panel.form.byodGuideNpm', { driver: meta?.label || driver })
        : t('panel.form.byodGuideCustom')
    const autoSetupBtn = $('panelByodAutoSetupBtn')
    if (autoSetupBtn) {
      const autoSetupKey = hasNpmPkg
        ? 'panel.form.byodAutoSetupCmd'
        : 'panel.form.byodAutoSetupStarter'
      autoSetupBtn.setAttribute('data-i18n', autoSetupKey)
      if (!autoSetupBtn.classList.contains('is-loading') && autoSetupBtn.getAttribute('aria-busy') !== 'true') {
        autoSetupBtn.textContent = t(autoSetupKey)
      }
    }
    const folderInp = $('panelByodFolderInput')
    const resolvedDefault = item?.localPath || byodDefaultDirs[driver] || ''
    if (
      !folderInp.value.trim() ||
      folderInp.dataset.driver !== driver ||
      (folderInp.dataset.isFallback === '1' && resolvedDefault)
    ) {
      folderInp.dataset.driver = driver
      if (resolvedDefault) {
        folderInp.value = resolvedDefault
        folderInp.dataset.isFallback = '0'
      } else {
        folderInp.value =
          byodHostPlatform === 'win32'
            ? `C:\\datanoa-drivers\\${driver}`
            : `$HOME/datanoa-drivers/${driver}`
        folderInp.dataset.isFallback = '1'
      }
    }
    $('panelByodCmdInput').value = buildPanelByodCmd(driver, folderInp.value)
    $('panelByodTrustBtn').disabled = !byodPendingSha.get(driver)
  }

  let lastWorkspacesRes = null

  function serializeWorkspaceSelectDom(wsSel) {
    const entries = []
    for (const child of Array.from(wsSel.children || [])) {
      if (child.tagName === 'OPTGROUP') {
        const opts = Array.from(child.children || [])
          .filter((o) => o.tagName === 'OPTION')
          .map((o) => [
            o.value,
            o.textContent || '',
            o.dataset?.subtitle || '',
            o.dataset?.fullTitle || '',
            o.dataset?.isCurrent || '',
          ])
        entries.push(['G', child.getAttribute('label') || child.label || '', opts])
      } else if (child.tagName === 'OPTION') {
        entries.push([
          'O',
          child.value,
          child.textContent || '',
          child.dataset?.subtitle || '',
          child.dataset?.fullTitle || '',
          child.dataset?.isCurrent || '',
        ])
      }
    }
    return JSON.stringify(entries)
  }

  function renderWorkspaceScopeOptions(wsRes) {
    lastWorkspacesRes = wsRes ?? lastWorkspacesRes
    const wsSel = $('formWorkspaceScope')
    if (!wsSel) return
    const desiredScope =
      typeof state.pendingWorkspaceScope === 'string'
        ? state.pendingWorkspaceScope
        : wsSel.value
    const globalLabel = t('panel.form.workspaceGlobal')
    const desiredEntries = [['O', '', globalLabel, '', globalLabel, '']]

    const rawWs = Array.isArray(lastWorkspacesRes?.workspaces) ? lastWorkspacesRes.workspaces : []
    const seen = new Set()
    const byProject = new Map()
    for (const w of rawWs) {
      if (!w?.id || seen.has(w.id)) continue
      seen.add(w.id)
      if (w.isCurrent) {
        const shortCur = `${w.name}${w.branch ? ` (${w.branch})` : ''}`
        desiredEntries.push([
          'O',
          w.id,
          t('panel.form.workspaceCurrent', { name: shortCur }),
          w.path || '',
          t('panel.form.workspaceCurrent', { name: w.label }),
          '1',
        ])
        continue
      }
      const proj = (w.projectFolder || w.name || t('panel.form.workspacesFallback')).trim()
      if (!byProject.has(proj)) byProject.set(proj, [])
      byProject.get(proj).push(w)
    }

    const sortedProjects = Array.from(byProject.keys()).sort((a, b) => a.localeCompare(b))
    for (const proj of sortedProjects) {
      const groupOpts = byProject.get(proj).map((w) => [
        w.id,
        `${w.name}${w.branch ? ` (${w.branch})` : ''}`,
        w.path || '',
        `[${proj}] ${w.label}`,
        w.isCurrent ? '1' : '0',
      ])
      desiredEntries.push(['G', proj, groupOpts])
    }

    const matchingIds = seen.has(desiredScope) ? [] : Array.from(seen).filter((id) => workspaceIdsMatch(id, desiredScope))
    const targetValue = matchingIds.length === 1 ? matchingIds[0] : desiredScope || ''
    if (targetValue && !seen.has(targetValue)) {
      const savedLabel = t('panel.form.workspaceSaved', { scope: targetValue })
      desiredEntries.push(['O', targetValue, savedLabel, '', savedLabel, ''])
    }

    const dropdownOpts = {
      tooltipPrefix: t('panel.form.workspaceTooltipPrefix'),
      searchPlaceholder: t('panel.form.workspaceSearchPlaceholder'),
      searchAriaLabel: t('panel.form.workspaceSearchAria'),
      defaultCollapseNonActiveFolders: true,
      leadingIconType: 'workspace',
    }
    const desiredDropdownSig = JSON.stringify([
      dropdownOpts.tooltipPrefix,
      dropdownOpts.searchPlaceholder,
      dropdownOpts.searchAriaLabel,
    ])
    const desiredDomSig = JSON.stringify(desiredEntries)
    const currentDomSig = serializeWorkspaceSelectDom(wsSel)
    const currentDropdownSig = wsSel.dataset?.scopeDropdownSig || ''
    const hasDropdownApi = Boolean(wsSel._customDropdownApi)

    if (
      currentDomSig === desiredDomSig &&
      currentDropdownSig === desiredDropdownSig &&
      hasDropdownApi
    ) {
      state.pendingWorkspaceScope = null
      if (wsSel.value !== targetValue) {
        wsSel.value = targetValue
        syncSelectTooltip(wsSel)
        syncOrgSafetySummary()
        wsSel._customDropdownSync?.()
      }
      return
    }

    wsSel.textContent = ''
    for (const entry of desiredEntries) {
      if (entry[0] === 'O') {
        const opt = document.createElement('option')
        opt.value = entry[1]
        opt.textContent = entry[2]
        if (entry[3]) opt.dataset.subtitle = entry[3]
        opt.dataset.fullTitle = entry[4]
        if (entry[5]) opt.dataset.isCurrent = entry[5]
        wsSel.appendChild(opt)
      } else {
        const grp = document.createElement('optgroup')
        grp.label = entry[1]
        for (const optSpec of entry[2]) {
          const opt = document.createElement('option')
          opt.value = optSpec[0]
          opt.textContent = optSpec[1]
          opt.dataset.subtitle = optSpec[2]
          opt.dataset.fullTitle = optSpec[3]
          opt.dataset.isCurrent = optSpec[4]
          grp.appendChild(opt)
        }
        wsSel.appendChild(grp)
      }
    }

    wsSel.value = targetValue
    if (wsSel.dataset) {
      wsSel.dataset.scopeDropdownSig = desiredDropdownSig
    }
    state.pendingWorkspaceScope = null
    syncSelectTooltip(wsSel)
    syncOrgSafetySummary()
    enhanceCollapsibleSelectDropdown(wsSel, dropdownOpts)
  }

  let inFlightByodRefreshPromise = null
  let pendingForcedByodRefresh = false

  async function refreshPanelByodAndWorkspaces(options) {
    const force = Boolean(options?.force)
    if (inFlightByodRefreshPromise) {
      if (force) pendingForcedByodRefresh = true
      return inFlightByodRefreshPromise
    }
    const reqSeq = ++refreshByodSeq
    const run = (async () => {
      try {
        const [drvRes, defRes, wsRes] = await Promise.all([
          rpc('drivers.list').catch(() => null),
          rpc('drivers.defaultPaths').catch(() => null),
          rpc('workspace.listScopes').catch(() => null),
        ])
        if (reqSeq !== refreshByodSeq) return
        if (defRes?.platform) {
          byodHostPlatform = defRes.platform
        }
        if (defRes?.paths) {
          Object.assign(byodDefaultDirs, defRes.paths)
        }
        if (defRes?.templates && typeof defRes.templates === 'object') {
          byodStarterTemplates = { ...byodStarterTemplates, ...defRes.templates }
        }
        const list = Array.isArray(drvRes) ? drvRes : Array.isArray(drvRes?.drivers) ? drvRes.drivers : []
        byodRegistryMap = new Map(list.filter((i) => i?.id).map((i) => [i.id, i]))
        syncPanelByodBox()
        renderWorkspaceScopeOptions(wsRes)
      } catch {}
    })()
    inFlightByodRefreshPromise = run
    try {
      return await run
    } finally {
      if (inFlightByodRefreshPromise === run) {
        inFlightByodRefreshPromise = null
        if (pendingForcedByodRefresh) {
          pendingForcedByodRefresh = false
          void refreshPanelByodAndWorkspaces()
        }
      }
    }
  }

  function renderPanelFolderChips() {
    const wrap = $('formFolderChips')
    if (!wrap) return
    wrap.textContent = ''
    const existing = Array.isArray(state.connections)
      ? state.connections.map((c) => normalizeConnectionFolderKey(c?.folder)).filter(Boolean)
      : []
    const folders = Array.from(new Set(existing)).sort((a, b) => a.localeCompare(b))
    if (folders.length === 0) {
      wrap.hidden = true
      return
    }
    wrap.hidden = false
    for (const fName of folders) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn btn-sm'
      btn.title = t('panel.form.assignFolderTitle', { folder: fName })
      const ico = document.createElement('span')
      ico.style.display = 'inline-flex'
      ico.style.color = 'var(--info)'
      ico.innerHTML = getFolderSvgMarkup(false, 12)
      const txt = document.createElement('span')
      txt.textContent = fName
      btn.append(ico, txt)
      btn.addEventListener('click', () => {
        if ($('formFolder')) {
          $('formFolder').value = fName
          syncOrgSafetySummary()
          savePanelViewState?.()
        }
      })
      wrap.appendChild(btn)
    }
  }

  function isProdTagValue(tag) {
    const norm = String(tag || '').trim().toLowerCase()
    return norm === 'prod' || norm === 'production'
  }

  function syncAiPolicyHint() {
    const hintEl = $('formAiPolicyHint')
    if (!hintEl) return
    const isProd = isProdTagValue(state.formColorTag)
    const policy = $('formAiPolicy')?.value || ''
    hintEl.hidden = !isProd
    if (isProd) {
      hintEl.textContent =
        policy === 'allow'
          ? t('panel.form.aiHintAllow')
          : policy === 'never'
            ? t('panel.form.aiHintNever')
            : t('panel.form.aiHintDefault')
    }
  }

  function clearStoredSecretFlags() {
    state.formHadPassword = false
    state.formHadAuthToken = false
    state.sourceSecretConnId = null
    if ($('formPassword') && !$('formPassword').value) {
      $('formPassword').placeholder = t('common.optional')
    }
    if ($('formAuthToken') && !$('formAuthToken').value) {
      $('formAuthToken').placeholder = t('panel.form.authTokenPlaceholder')
    }
  }

  function setFormColorTag(tag) {
    const norm = String(tag || '').trim().toLowerCase()
    const mapped = norm === 'production' ? 'prod' : norm
    state.formColorTag = ['dev', 'staging', 'prod'].includes(mapped) ? mapped : 'none'
    document.querySelectorAll('.env-pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.env === state.formColorTag)
    })
    syncAiPolicyHint()
    syncOrgSafetySummary()
    savePanelViewState?.()
  }

  function setFormDriver(driver, applyDefaults = true) {
    const prevDriver = state.formDriver
    const valid = ENGINE_BY_ID[driver] && !ENGINE_BY_ID[driver].studioOnly ? driver : 'sqlite'
    if (applyDefaults && prevDriver && prevDriver !== valid) {
      clearStoredSecretFlags()
    }
    state.formDriver = valid
    document.querySelectorAll('.engine-tile').forEach((tile) => {
      tile.classList.toggle('active', tile.dataset.driver === valid)
    })
    if (BYOD_IDS.has(valid)) {
      setByodGroupExpanded(true)
    } else if (prevDriver && BYOD_IDS.has(prevDriver)) {
      setByodGroupExpanded(false)
    }
    syncByodToggleBadge(valid)

    const isSqlite = valid === 'sqlite'
    const isDuckdb = valid === 'duckdb'
    const isFileDb = isSqlite || isDuckdb
    const isLibsql = valid === 'libsql'
    const isRedis = valid === 'redis'
    const isClickhouse = valid === 'clickhouse'
    const isMongo = valid === 'mongodb'
    const isElastic = valid === 'elasticsearch'
    const isNeo4j = valid === 'neo4j'
    const hasUrlRow = isPanelUrlFieldDriver(valid)
    const hasOptionsRow = isPanelOptionsDriver(valid)

    $('sqliteFields').hidden = !isFileDb
    $('libsqlFields').hidden = !isLibsql
    $('serverFields').hidden = isFileDb || isLibsql
    $('clickhouseUrlRow').hidden = !hasUrlRow
    const urlLabel = $('clickhouseUrlRow')?.querySelector?.('.field-label')
    if (urlLabel) {
      urlLabel.textContent = isMongo
        ? t('panel.form.mongoUrlLabel')
        : t('panel.form.endpointUrlLabel')
    }
    if ($('formClickhouseUrl')) {
      $('formClickhouseUrl').placeholder = isMongo
        ? t('panel.form.mongoUrlPlaceholder')
        : isElastic
          ? 'https://my-cluster.es.elastic.cloud:443' // i18n-ignore: Example URL syntax
          : isNeo4j
            ? 'neo4j+s://host:7687' // i18n-ignore: Example URL syntax
            : isClickhouse
              ? 'http://localhost:8123' // i18n-ignore: Example URL syntax
              : 'https://host:443' // i18n-ignore: Example URL syntax
    }
    if ($('pgOptionsRow')) $('pgOptionsRow').hidden = !hasOptionsRow
    if ($('formOptions')) {
      $('formOptions').placeholder =
        valid === 'snowflake'
          ? t('panel.form.optionsSnowflakePlaceholder')
          : valid === 'bigquery'
            ? t('panel.form.optionsBigqueryPlaceholder')
            : valid === 'cassandra'
              ? t('panel.form.optionsCassandraPlaceholder')
              : t('panel.form.optionsPlaceholder')
    }
    if ($('formFilePath')) {
      $('formFilePath').placeholder = isDuckdb
        ? t('panel.form.duckdbPathPlaceholderJs')
        : t('panel.form.filePathPlaceholder')
    }
    $('sqlDbRow').hidden = isRedis
    $('redisDbRow').hidden = !isRedis

    if (!hasUrlRow || (applyDefaults && prevDriver !== valid)) {
      if ($('formClickhouseUrl')) $('formClickhouseUrl').value = ''
    }
    if (!hasOptionsRow || (applyDefaults && prevDriver !== valid)) {
      state.formOptions = ''
      if ($('formOptions')) $('formOptions').value = ''
    }

    if (applyDefaults && !isFileDb && !isLibsql) {
      const meta = ENGINE_BY_ID[valid]
      const defaultSsl = Boolean(
        meta?.defaultSsl ??
          (valid === 'cockroachdb' || valid === 'snowflake' || valid === 'bigquery')
      )
      $('formPort').value = String(meta.defaultPort)
      $('formDatabase').placeholder = meta.defaultDb
      $('formUser').value = meta.defaultUser
      $('formSsl').checked = defaultSsl
      state.formSslMode = undefined
      state.formSslRejectUnauthorized = defaultSsl ? true : undefined
      state.formSslTouched = false
    }
    syncSslVerifyUi()
    renderDiscoveredItems()
    syncPanelEngineCapNote()
    syncPanelByodBox()
    clearFormNotice()
    savePanelViewState?.()
  }

  function initStaticSelectors() {
    const grid = $('engineGrid')
    grid.textContent = ''
    grid.classList.add('engine-groups')

    const builtinEngines = ENGINES.filter((eng) => !eng.studioOnly && !BYOD_IDS.has(eng.id))
    const byodEngines = ENGINES.filter((eng) => !eng.studioOnly && BYOD_IDS.has(eng.id))

    const appendEngineGroup = (groupKey, labelText, engines, collapsible = false) => {
      if (engines.length === 0) return
      const groupEl = document.createElement('div')
      groupEl.className = 'engine-group'
      groupEl.dataset.engineGroup = groupKey

      const tilesGrid = document.createElement('div')
      tilesGrid.className = 'engine-group-grid'
      tilesGrid.setAttribute('role', 'group')
      tilesGrid.setAttribute('aria-label', labelText)

      for (const eng of engines) {
        const displayEngineLabel =
          eng.id === 'custom' ? t('panel.form.customByod') : eng.label
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = `engine-tile${eng.id === state.formDriver ? ' active' : ''}`
        btn.dataset.driver = eng.id
        btn.title =
          groupKey === 'byod'
            ? t('panel.form.byodTileTitle', { label: displayEngineLabel })
            : displayEngineLabel
        const ico = document.createElement('span')
        setDbLogoElement(ico, eng.id, 15)
        const lbl = document.createElement('span')
        lbl.className = 'engine-tile-label'
        lbl.textContent = displayEngineLabel
        btn.append(ico, lbl)
        btn.addEventListener('click', () => setFormDriver(eng.id, true))
        tilesGrid.appendChild(btn)
      }

      if (collapsible) {
        const toggleBtn = document.createElement('button')
        toggleBtn.type = 'button'
        toggleBtn.id = 'panelByodGroupToggle'
        toggleBtn.className = 'engine-group-toggle'
        toggleBtn.setAttribute('aria-controls', 'panelByodTilesGrid')
        tilesGrid.id = 'panelByodTilesGrid'
        const chev = document.createElement('span')
        chev.className = 'engine-group-toggle-chevron'
        chev.setAttribute('aria-hidden', 'true')
        chev.textContent = '\u25b8'
        const txt = document.createElement('span')
        txt.className = 'engine-group-label'
        txt.textContent = labelText
        const cnt = document.createElement('span')
        cnt.className = 'engine-group-toggle-count'
        cnt.textContent = `${engines.length}`
        toggleBtn.append(chev, txt, cnt)
        toggleBtn.addEventListener('click', () => {
          setByodGroupExpanded(!byodGroupExpanded)
        })
        byodGroupEl = groupEl
        byodToggleBtn = toggleBtn
        byodToggleCountEl = cnt
        byodEnginesCount = engines.length
        byodTilesGridEl = tilesGrid
        groupEl.append(toggleBtn, tilesGrid)
        setByodGroupExpanded(BYOD_IDS.has(state.formDriver))
        syncByodToggleBadge(state.formDriver)
      } else {
        const labelEl = document.createElement('div')
        labelEl.className = 'engine-group-label'
        labelEl.textContent = labelText
        groupEl.append(labelEl, tilesGrid)
      }
      grid.appendChild(groupEl)
    }

    appendEngineGroup('builtin', t('panel.form.builtinEngines'), builtinEngines, false)
    appendEngineGroup('byod', t('panel.form.byodEngines'), byodEngines, true)
    syncPanelEngineCapNote()

    const orgToggle = $('connOrgSafetyToggle')
    if (orgToggle) {
      orgToggle.addEventListener('click', () => {
        setOrgSafetyExpanded(!orgSafetyExpanded)
      })
    }
    setOrgSafetyExpanded(hasNonDefaultOrgSafety())
    syncOrgSafetySummary()

    const redisSel = $('formRedisDb')
    redisSel.textContent = ''
    for (let i = 0; i <= 15; i++) {
      const opt = document.createElement('option')
      opt.value = String(i)
      opt.textContent = `db${i}`
      redisSel.appendChild(opt)
    }

    document.querySelectorAll('.env-pill').forEach((pill) => {
      pill.addEventListener('click', () => setFormColorTag(pill.dataset.env || 'none'))
    })

    const pickAndFillLocalSqliteFile = () => {
      if (state.formBusy || !state.formOpen) return
      const isDuck = state.formDriver === 'duckdb'
      void openPanelFilePickerModal({
        title: isDuck ? t('panel.form.selectDuckdbTitle') : t('panel.form.selectSqliteTitle'),
        mode: 'file',
        initialDir: $('formFilePath')?.value.trim() || undefined,
        extensions: isDuck ? ['.duckdb', '.ddb', '.db'] : ['.db', '.sqlite', '.sqlite3', '.db3'],
      })
        .then((res) => {
          if (!state.formOpen) return
          if (res?.ok && res.path) {
            if (state.formDriver !== 'sqlite' && state.formDriver !== 'duckdb') {
              setFormDriver('sqlite', false)
            }
            $('formFilePath').value = res.path
            const smartName = deriveSmartSqliteConnName(res.path)
            const curName = $('formName').value.trim()
            if (
              !curName ||
              curName === 'Local SQLite' || // i18n-ignore: Default profile auto-name guard
              (state.lastAutoFilledSqliteName && curName === state.lastAutoFilledSqliteName)
            ) {
              $('formName').value = smartName
              state.lastAutoFilledSqliteName = smartName
            }
            clearFormNotice()
            focusConnectionFormAfterImport({
              sourceLabel: t('panel.form.sourceLocalFile'),
              collapseDiscovery: true,
            })
            savePanelViewState?.()
          }
        })
        .catch(() => {})
    }

    if ($('browseSqliteFileBtn')) {
      $('browseSqliteFileBtn').addEventListener('click', pickAndFillLocalSqliteFile)
    }
    if ($('quickBrowseDbFileBtn')) {
      $('quickBrowseDbFileBtn').addEventListener('click', pickAndFillLocalSqliteFile)
    }
    if ($('quickScanFolderBtn')) {
      $('quickScanFolderBtn').addEventListener('click', () => {
        if (state.formBusy || !state.formOpen) return
        void openPanelFilePickerModal({
          title: t('panel.form.selectScanFolderTitle'),
          mode: 'folder',
          initialDir: $('formFilePath')?.value.trim() || undefined,
        })
          .then((res) => {
            if (!state.formOpen) return
            if (res?.ok && res.path) {
              void detectWorkspace(res.path, true)
            }
          })
          .catch(() => {})
      })
    }

    const toggleBindings = [
      ['env', 'discoveredEnvToggle'],
      ['docker', 'discoveredDockerToggle'],
      ['sqlite', 'discoveredFileToggle'],
    ]
    for (const [groupKey, toggleId] of toggleBindings) {
      const toggleBtn = $(toggleId)
      if (!toggleBtn) continue
      toggleBtn.addEventListener('click', () => {
        const curCollapsed = toggleBtn.dataset.collapsed === '1'
        if (!state.discoveryCollapsed || typeof state.discoveryCollapsed !== 'object') {
          state.discoveryCollapsed = { env: null, docker: null, sqlite: null }
        }
        state.discoveryCollapsed[groupKey] = !curCollapsed
        renderDiscoveredItems()
      })
    }

    if ($('panelByodFolderInput')) {
      $('panelByodFolderInput').addEventListener('input', () => {
        const folderInp = $('panelByodFolderInput')
        folderInp.dataset.isFallback = '0'
        byodPendingSha.delete(state.formDriver)
        if ($('panelByodTrustBtn')) $('panelByodTrustBtn').disabled = true
        $('panelByodCmdInput').value = buildPanelByodCmd(state.formDriver, folderInp.value)
        savePanelViewState?.()
      })
    }
    if ($('panelByodBrowseBtn')) {
      $('panelByodBrowseBtn').addEventListener('click', () => {
        if (state.formBusy || byodActionBusy || !state.formOpen) return
        const targetDriver = state.formDriver
        void openPanelFilePickerModal({
          title: t('panel.form.byodSelectFolderDriverTitle', { driver: targetDriver }),
          mode: 'folder',
          initialDir: $('panelByodFolderInput').value.trim() || undefined,
        })
          .then((res) => {
            if (!state.formOpen || state.formDriver !== targetDriver) return
            if (res?.ok && res.path) {
              const folderInp = $('panelByodFolderInput')
              folderInp.value = res.path
              folderInp.dataset.driver = targetDriver
              folderInp.dataset.isFallback = '0'
              byodPendingSha.delete(targetDriver)
              if ($('panelByodTrustBtn')) $('panelByodTrustBtn').disabled = true
              $('panelByodCmdInput').value = buildPanelByodCmd(targetDriver, res.path)
              savePanelViewState?.()
            }
          })
          .catch(() => {})
      })
    }
    if ($('panelByodCopyCmdBtn')) {
      $('panelByodCopyCmdBtn').addEventListener('click', (e) => {
        const val = $('panelByodCmdInput').value
        if (typeof copyText === 'function') {
          void copyText(val, t('panel.form.byodCmdCopiedShort'), e.currentTarget)
        } else {
          navigator.clipboard?.writeText(val).catch(() => {})
        }
      })
    }
    if ($('panelByodCopyStarterBtn')) {
      $('panelByodCopyStarterBtn').addEventListener('click', async (e) => {
        const btn = e.currentTarget
        const drv = state.formDriver
        let tpl = byodStarterTemplates[drv]
        if (!tpl) {
          const defRes = await rpc('drivers.defaultPaths').catch(() => null)
          if (defRes?.templates && typeof defRes.templates === 'object') {
            byodStarterTemplates = { ...byodStarterTemplates, ...defRes.templates }
            tpl = byodStarterTemplates[drv]
          }
        }
        if (!tpl) {
          showFormNotice(t('panel.form.byodStarterUnavailable', { driver: drv }), 'danger')
          return
        }
        if (typeof copyText === 'function') {
          void copyText(tpl, t('panel.form.byodStarterCopiedFor', { driver: drv }), btn)
        } else {
          navigator.clipboard?.writeText(tpl).catch(() => {})
        }
      })
    }
    if ($('panelByodAutoSetupBtn')) {
      $('panelByodAutoSetupBtn').addEventListener('click', async () => {
        if (byodActionBusy || state.formBusy) return
        byodActionBusy = true
        const driverId = state.formDriver
        const targetDir = $('panelByodFolderInput').value.trim()
        const btn = $('panelByodAutoSetupBtn')
        setButtonLoading(btn, true, t('panel.form.byodCreatingFolder'))
        try {
          const res = await rpc('drivers.setupLocal', {
            driverId,
            localPath: targetDir,
            autoTrust: true,
          })
          if (state.formDriver !== driverId) return
          if (res?.ok && res.inspect?.sha256) {
            const installCmd = buildPanelByodCmd(driverId, res.dirPath || targetDir)
            if ($('panelByodCmdInput')) $('panelByodCmdInput').value = installCmd
            if (res.installPackage && res.item?.status !== 'local-verified') {
              void writeTextToClipboard(installCmd)
            }
            if (res.item?.status === 'local-verified') {
              byodPendingSha.delete(driverId)
              await refreshPanelByodAndWorkspaces({ force: true })
              if (state.formDriver === driverId) {
                showFormNotice(t('panel.form.byodDriverVerified', { driver: driverId }), 'success')
              }
            } else {
              byodPendingSha.set(driverId, { localPath: res.dirPath || targetDir, sha256: res.inspect.sha256 })
              await refreshPanelByodAndWorkspaces({ force: true })
              if (state.formDriver === driverId) {
                showFormNotice(
                  res.installPackage
                    ? t('panel.form.byodCreatedCmdCopy')
                    : t('panel.form.byodCreatedSha', { hash: res.inspect.sha256.slice(0, 16) }),
                  'warn'
                )
              }
            }
          }
        } catch (err) {
          if (state.formDriver === driverId) {
            showFormNotice(err?.message || String(err), 'danger')
          }
        } finally {
          byodActionBusy = false
          setButtonLoading(btn, false)
        }
      })
    }
    if ($('panelByodInspectBtn')) {
      $('panelByodInspectBtn').addEventListener('click', async () => {
        if (byodActionBusy || state.formBusy) return
        byodActionBusy = true
        const driverId = state.formDriver
        const targetDir = $('panelByodFolderInput').value.trim()
        const btn = $('panelByodInspectBtn')
        setButtonLoading(btn, true, t('panel.form.byodInspecting'))
        try {
          let res
          try {
            res = await rpc('drivers.inspectLocal', { driverId, localPath: targetDir })
          } catch (inspectErr) {
            const msg = inspectErr?.message || String(inspectErr)
            if (msg.includes('No driver entry found') || msg.includes('does not exist')) {
              const scaffolded = await rpc('drivers.setupLocal', {
                driverId,
                localPath: targetDir,
                autoTrust: false,
              })
              res = scaffolded?.inspect
            } else {
              throw inspectErr
            }
          }
          if (state.formDriver !== driverId) return
          if (res?.ok && res.sha256) {
            byodPendingSha.set(driverId, { localPath: targetDir, sha256: res.sha256 })
            syncPanelByodBox()
            showFormNotice(
              t('panel.form.byodInspectShaPrompt', { hash: res.sha256.slice(0, 16) }),
              'success'
            )
          } else {
            showFormNotice(res?.message || t('panel.form.byodInspectFailed'), 'danger')
          }
        } catch (err) {
          if (state.formDriver === driverId) {
            showFormNotice(err?.message || String(err), 'danger')
          }
        } finally {
          byodActionBusy = false
          setButtonLoading(btn, false)
        }
      })
    }
    if ($('panelByodTrustBtn')) {
      $('panelByodTrustBtn').addEventListener('click', async () => {
        if (byodActionBusy || state.formBusy) return
        const driverId = state.formDriver
        const pending = byodPendingSha.get(driverId)
        if (!pending) return
        byodActionBusy = true
        const btn = $('panelByodTrustBtn')
        setButtonLoading(btn, true, t('panel.form.byodVerifying'))
        try {
          await rpc('drivers.configureLocal', {
            driverId,
            localPath: pending.localPath,
            trustedSha256: pending.sha256,
          })
          byodPendingSha.delete(driverId)
          await refreshPanelByodAndWorkspaces({ force: true })
          if (state.formDriver === driverId) {
            showFormNotice(t('panel.form.byodDriverVerifiedReady', { driver: driverId }), 'success')
          }
        } catch (err) {
          if (state.formDriver === driverId) {
            showFormNotice(err?.message || String(err), 'danger')
          }
        } finally {
          byodActionBusy = false
          setButtonLoading(btn, false)
        }
      })
    }

    const trackedInputIds = [
      'uriInput',
      'formName',
      'formFolder',
      'formWorkspaceScope',
      'formFilePath',
      'formLibsqlUrl',
      'formLibsqlDb',
      'formHost',
      'formPort',
      'formDatabase',
      'formUser',
      'formClickhouseUrl',
      'formOptions',
      'formRedisDb',
      'formSsl',
      'formSslVerify',
      'formTlsServername',
      'formSslCaPath',
      'formReadOnly',
      'formAiPolicy',
    ]
    const secretTargetInputIds = new Set([
      'formHost',
      'formPort',
      'formUser',
      'formClickhouseUrl',
      'formLibsqlUrl',
    ])
    for (const id of trackedInputIds) {
      const el = $(id)
      if (!el) continue
      const isSelect =
        el.tagName === 'SELECT' ||
        (typeof HTMLSelectElement !== 'undefined' && el instanceof HTMLSelectElement)
      const isCheckbox = el.type === 'checkbox'
      const evName = isSelect || isCheckbox ? 'change' : 'input'
      el.addEventListener(evName, () => {
        if (secretTargetInputIds.has(id)) {
          clearStoredSecretFlags()
        }
        if (id === 'formAiPolicy') {
          syncAiPolicyHint()
          syncOrgSafetySummary()
        }
        if (id === 'formWorkspaceScope') {
          state.pendingWorkspaceScope = null
          syncOrgSafetySummary()
        }
        if (id === 'formFolder' || id === 'formReadOnly') {
          syncOrgSafetySummary()
        }
        if (id === 'formSsl') {
          state.formSslTouched = true
          if (el.checked) {
            state.formSslMode = 'auto'
            state.formSslRejectUnauthorized = true
          } else {
            state.formSslMode = 'disable'
            state.formSslRejectUnauthorized = undefined
          }
          syncSslVerifyUi()
        }
        if (id === 'formSslVerify') {
          state.formSslTouched = true
          state.formSslRejectUnauthorized = Boolean(el.checked)
          if (!el.checked) {
            if ($('formSsl')) $('formSsl').checked = true
            if (
              state.formSslMode === undefined ||
              state.formSslMode === 'auto' ||
              state.formSslMode === 'verify-ca' ||
              state.formSslMode === 'verify-full' ||
              state.formSslMode === 'strict'
            ) {
              state.formSslMode = 'require'
            }
          } else if (state.formSslMode === 'require') {
            state.formSslMode = 'auto'
          }
          syncSslVerifyUi()
        }
        if (id === 'formTlsServername') {
          state.formTlsServernameTouched = true
        }
        if (id === 'formSslCaPath') {
          state.formSslCaPathTouched = true
        }
        if (isSelect) syncSelectTooltip(el)
        savePanelViewState?.()
      })
    }

    const redisDbEl = $('formRedisDb')
    if (redisDbEl) {
      enhanceCollapsibleSelectDropdown(redisDbEl, {
        popoverMinWidth: 160,
        popoverMaxHeight: 280,
      })
      syncSelectTooltip(redisDbEl)
    }

    if ($('browseSslCaBtn')) {
      $('browseSslCaBtn').addEventListener('click', () => {
        if (state.formBusy || !state.formOpen) return
        void openPanelFilePickerModal({
          title: t('panel.conn.selectCaTitle'),
          mode: 'file',
          initialDir: $('formSslCaPath')?.value.trim() || undefined,
          extensions: ['.pem', '.crt', '.cer', '.ca-bundle'],
        })
          .then((res) => {
            if (!state.formOpen) return
            if (res?.ok && res.path) {
              if ($('formSslCaPath')) $('formSslCaPath').value = res.path
              state.formSslCaPathTouched = true
              if ($('formSsl')) $('formSsl').checked = true
              if (
                state.formSslMode === 'disable' ||
                state.formSslMode === 'require' ||
                !state.formSslMode
              ) {
                state.formSslMode = 'verify-ca'
                state.formSslRejectUnauthorized = true
                state.formSslTouched = true
              }
              syncSslVerifyUi()
              savePanelViewState?.()
            }
          })
          .catch(() => {})
      })
    }

    if ($('disableSshBtn')) {
      $('disableSshBtn').addEventListener('click', () => {
        if (state.formBusy || !state.formOpen) return
        state.sshExplicitlyDisabled = !state.sshExplicitlyDisabled
        syncSshStatusUi()
        savePanelViewState?.()
      })
    }

    renderPanelFolderChips()
    if (state.formOpen) {
      void refreshPanelByodAndWorkspaces()
    }
  }

  function resetConnectionForm() {
    dockerApplySeq++
    parseUriSeq++
    clearUriPasteTimer?.()
    clearActiveAutoUri()
    lastParsedDisplayUri = ''
    lastParsedCandidateId = ''
    state.editingId = null
    state.formHadPassword = false
    state.formHadAuthToken = false
    state.placeholderPasswordPending = false
    state.lastParsedPlaceholderUri = false
    state.sourceSecretConnId = null
    state.lastParsedUri = ''
    state.formOptions = ''
    state.formSslMode = undefined
    state.formSslRejectUnauthorized = undefined
    state.formSslTouched = false
    state.formTlsServernameTouched = false
    state.formSslCaPathTouched = false
    state.sshExplicitlyDisabled = false
    state.parsedOracleUrl = ''
    state.lastAutoFilledSqliteName = ''
    state.discoveredSearch = ''
    if ($('discoveredSearchInput')) $('discoveredSearchInput').value = ''
    $('connFormTitle').textContent = t('panel.form.titleNew')
    $('saveFormBtn').setAttribute('data-i18n', 'panel.form.saveConnect')
    $('saveFormBtn').textContent = t('panel.form.saveConnect')
    $('uriInput').value = ''
    $('formName').value = ''
    $('formFilePath').value = ''
    $('formLibsqlUrl').value = ''
    $('formAuthToken').value = ''
    $('formAuthToken').placeholder = t('panel.form.authTokenPlaceholder')
    $('formLibsqlDb').value = ''
    $('formHost').value = 'localhost'
    $('formDatabase').value = ''
    $('formClickhouseUrl').value = ''
    if ($('formOptions')) $('formOptions').value = ''
    $('formRedisDb').value = '0'
    $('formPassword').value = ''
    $('formPassword').placeholder = t('common.optional')
    $('formSsl').checked = false
    if ($('formTlsServername')) $('formTlsServername').value = ''
    if ($('formSslCaPath')) $('formSslCaPath').value = ''
    syncSslVerifyUi()
    syncSshStatusUi(null)
    $('formReadOnly').checked = false
    if ($('formAiPolicy')) {
      $('formAiPolicy').value = ''
      syncSelectTooltip($('formAiPolicy'))
    }
    if ($('formFolder')) $('formFolder').value = ''
    state.pendingWorkspaceScope = ''
    if ($('formWorkspaceScope')) {
      $('formWorkspaceScope').value = ''
      syncSelectTooltip($('formWorkspaceScope'))
      $('formWorkspaceScope')._customDropdownSync?.()
    }
    syncSelectTooltip($('formRedisDb'))
    renderPanelFolderChips()
    void refreshPanelByodAndWorkspaces()
    setFormColorTag('none')
    setByodGroupExpanded(false)
    setOrgSafetyExpanded(false)
    syncOrgSafetySummary()
    syncPanelEngineCapNote()
    clearFormImportSpotlight(true)
    clearFormNotice()
  }

  function clearFormFields() {
    const keepDriver = state.formDriver || 'sqlite'
    resetConnectionForm()
    setFormDriver(keepDriver, true)
    showFormNotice(t('panel.form.cleared'), 'neutral')
    $('formName')?.focus()
    savePanelViewState?.()
  }

  function populateFormFromProfile(profile, mode = 'edit', opts = {}) {
    const credentialRequest = ++credentialStatusSeq
    if (!profile?.driver || !ENGINE_BY_ID[profile.driver] || ENGINE_BY_ID[profile.driver].studioOnly) {
      showBanner(
        t('panel.form.studioOnlyBanner', {
          driver: String(profile?.driver || t('panel.form.studioOnlyFallbackNoun')),
        }),
        'warn'
      )
      return
    }
    resetConnectionForm()
    const driver = profile.driver
    if (mode === 'edit') {
      state.editingId = profile.id
      state.formHadPassword = Boolean(profile.hasPassword)
      state.formHadAuthToken = profile.hasAuthToken
      $('connFormTitle').textContent = t('panel.form.titleEdit', { name: profile.name })
      $('saveFormBtn').setAttribute('data-i18n', 'panel.form.updateConnection')
      $('saveFormBtn').textContent = t('panel.form.updateConnection')
      $('formName').value = profile.name || ''
    } else if (mode === 'duplicate') {
      state.sourceSecretConnId = profile.id
      state.formHadPassword = Boolean(profile.hasPassword)
      state.formHadAuthToken = profile.hasAuthToken
      $('connFormTitle').textContent = t('panel.form.titleDuplicate', { name: profile.name })
      $('saveFormBtn').setAttribute('data-i18n', 'panel.form.saveCopy')
      $('saveFormBtn').textContent = t('panel.form.saveCopy')
      $('formName').value = t('panel.form.copyNameSuffix', { name: profile.name || driver })
    } else {
      $('formName').value = profile.name || ''
    }

    setFormDriver(driver, false)
    setFormColorTag(profile.colorTag || 'none')
    $('formReadOnly').checked = Boolean(profile.readOnly)
    if ($('formAiPolicy')) {
      const pPolicy =
        profile.aiPolicy === 'allow' || profile.aiPolicy === 'ask' || profile.aiPolicy === 'never'
          ? profile.aiPolicy
          : ''
      $('formAiPolicy').value = pPolicy
      syncSelectTooltip($('formAiPolicy'))
    }
    syncAiPolicyHint()
    if ($('formFolder')) $('formFolder').value = profile.folder || ''
    state.pendingWorkspaceScope = profile.workspaceScope || ''
    if ($('formWorkspaceScope')) {
      const wsSel = $('formWorkspaceScope')
      const desired = profile.workspaceScope || ''
      if (desired && !Array.from(wsSel.options).some((o) => o.value === desired)) {
        const opt = document.createElement('option')
        opt.value = desired
        opt.textContent = t('panel.form.workspaceSaved', { scope: desired })
        opt.dataset.fullTitle = t('panel.form.workspaceSaved', { scope: desired })
        wsSel.appendChild(opt)
      }
      wsSel.value = desired
      syncSelectTooltip(wsSel)
      wsSel._customDropdownSync?.()
    }

    state.parsedOracleUrl = driver === 'oracle' && typeof profile.url === 'string' ? profile.url : ''
    if (driver === 'sqlite' || driver === 'duckdb') {
      $('formFilePath').value = profile.filePath || profile.database || ''
    } else if (driver === 'libsql') {
      $('formLibsqlUrl').value = profile.url
        ? sanitizeLibsqlFormUrlAndName(profile.url).cleanUrl ||
          scrubNetworkFormUrl(profile.url)
        : ''
      $('formLibsqlDb').value = profile.database || ''
      if (profile.hasAuthToken && (mode === 'edit' || mode === 'duplicate')) {
        $('formAuthToken').placeholder = t('panel.form.authTokenStoredPlaceholder')
      }
    } else {
      const hostValue = profile.host || 'localhost'
      $('formHost').value = hostValue
      $('formPort').value = String(profile.port || ENGINE_BY_ID[driver].defaultPort)
      $('formUser').value = profile.user || ''
      const isCloudAutoSsl =
        profile.ssl === undefined &&
        profile.sslMode !== 'disable' &&
        (driver === 'cockroachdb' || isCloudDatabaseHost(hostValue))
      const hasExplicitTlsMode =
        profile.sslMode === 'require' ||
        profile.sslMode === 'verify-ca' ||
        profile.sslMode === 'verify-full' ||
        profile.sslMode === 'strict' ||
        Boolean(profile.sslCaPath || profile.sslCertPath || profile.sslKeyPath)
      const effectiveSsl =
        profile.sslMode === 'disable'
          ? false
          : profile.ssl !== undefined
            ? Boolean(profile.ssl)
            : isCloudAutoSsl || hasExplicitTlsMode
      $('formSsl').checked = effectiveSsl
      if ($('formTlsServername')) {
        $('formTlsServername').value = typeof profile.tlsServername === 'string' ? profile.tlsServername : ''
      }
      if ($('formSslCaPath')) {
        $('formSslCaPath').value = typeof profile.sslCaPath === 'string' ? profile.sslCaPath : ''
      }
      state.formSslMode = profile.sslMode
      state.formSslRejectUnauthorized = profile.sslRejectUnauthorized
      state.formSslTouched = false
      state.formTlsServernameTouched = false
      state.formSslCaPathTouched = false
      state.sshExplicitlyDisabled = false
      syncSslVerifyUi()
      syncSshStatusUi(profile)
      if (driver === 'redis') {
        $('formRedisDb').value = String(profile.redisDb ?? 0)
        syncSelectTooltip($('formRedisDb'))
      } else {
        $('formDatabase').value = profile.database || ''
      }
      if (isPanelUrlFieldDriver(driver)) {
        $('formClickhouseUrl').value = profile.url ? scrubNetworkFormUrl(profile.url) : ''
      }
      if (isPanelOptionsDriver(driver)) {
        const optsVal = typeof profile.options === 'string' ? profile.options : ''
        state.formOptions = optsVal
        if ($('formOptions')) $('formOptions').value = optsVal
      }
      if (profile.hasPassword && (mode === 'edit' || mode === 'duplicate')) {
        $('formPassword').placeholder = t('panel.form.passwordStoredPlaceholder')
      }
    }

    setOrgSafetyExpanded(hasNonDefaultOrgSafety() || opts?.focusSection === 'ai')
    syncOrgSafetySummary()
    clearFormImportSpotlight(true)
    setFormOpen(true)
    const usesToken = driver === 'libsql'
    if ((mode === 'edit' || mode === 'duplicate') &&
        (usesToken ? profile.hasAuthToken : profile.hasPassword)) {
      void rpc('connection.credentialStatus', { connectionId: profile.id })
        .then((result) => {
          const input = $(usesToken ? 'formAuthToken' : 'formPassword')
          const currentId = mode === 'edit' ? state.editingId : state.sourceSecretConnId
          if (credentialRequest !== credentialStatusSeq || currentId !== profile.id ||
              !state.formOpen || state.formBusy || state.formDriver !== driver || !input || input.value) return
          const message = getCredentialStatusMessage(result?.status)
          if (!message) return
          input.placeholder = ''
          if ($('formNotice')?.hidden !== false) showFormNotice(message, 'warn')
        })
        .catch(() => {})
    }
    if (opts?.focusSection === 'tls') {
      const targetEl = $('formSslVerify') && !$('sslVerifyRow')?.hidden ? $('formSslVerify') : $('formSsl')
      targetEl?.scrollIntoView?.({ block: 'center' })
      targetEl?.focus?.()
    } else if (opts?.focusSection === 'ai') {
      const targetEl = $('formAiPolicy')
      targetEl?.scrollIntoView?.({ block: 'center' })
      targetEl?.focus?.()
    }
  }

  function buildFormSubmission(id) {
    const driver = state.formDriver
    const name = $('formName').value.trim()
    const readOnly = Boolean($('formReadOnly').checked)
    const colorTag = state.formColorTag
    const rawAiPolicy = $('formAiPolicy')?.value || ''
    const aiPolicy =
      rawAiPolicy === 'allow' || rawAiPolicy === 'ask' || rawAiPolicy === 'never'
        ? rawAiPolicy
        : null
    const folder = normalizeConnectionFolderKey($('formFolder') ? $('formFolder').value : '')
    const workspaceScope = ($('formWorkspaceScope') ? $('formWorkspaceScope').value : '').trim().slice(0, 260)

    if (driver === 'sqlite' || driver === 'duckdb') {
      const filePath = $('formFilePath').value.trim()
      const defaultFile = driver === 'duckdb' ? 'analytics.duckdb' : 'database.db'
      const baseName = filePath.split(/[\\/]/).filter(Boolean).pop() || defaultFile
      return {
        profile: {
          id,
          name: name || baseName,
          driver,
          database: baseName,
          filePath,
          readOnly,
          colorTag,
          aiPolicy,
          folder,
          workspaceScope,
        },
      }
    }

    if (driver === 'libsql') {
      const rawUrl = $('formLibsqlUrl').value.trim()
      const { cleanUrl, defaultName } = sanitizeLibsqlFormUrlAndName(rawUrl)
      const url = cleanUrl || rawUrl
      const authToken = $('formAuthToken').value
      const database = $('formLibsqlDb').value.trim() || 'turso'
      const storedTokenFlag =
        state.editingId === id || state.sourceSecretConnId ? state.formHadAuthToken : false
      return {
        profile: {
          id,
          name: name || defaultName,
          driver: 'libsql',
          database,
          url,
          ssl: /^(?:https|libsql|wss):\/\//i.test(url) || !/^http:\/\//i.test(url),
          readOnly,
          colorTag,
          aiPolicy,
          hasAuthToken: authToken ? true : storedTokenFlag,
          folder,
          workspaceScope,
        },
        ...(authToken ? { authToken } : {}),
        ...(state.sourceSecretConnId ? { sourceConnectionId: state.sourceSecretConnId } : {}),
      }
    }

    const meta = ENGINE_BY_ID[driver]
    const host = $('formHost').value.trim() || 'localhost'
    const parsedPort = Number.parseInt($('formPort').value.trim(), 10)
    const port =
      Number.isFinite(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
        ? parsedPort
        : meta.defaultPort
    const user = $('formUser').value.trim()
    const password = $('formPassword').value
    const ssl = Boolean($('formSsl').checked)
    const keepStoredPassword =
      (state.editingId === id || Boolean(state.sourceSecretConnId)) && state.formHadPassword

    const profile = {
      id,
      name: name || `${driver}@${host}`,
      driver,
      database:
        driver === 'redis'
          ? String(Number.parseInt($('formRedisDb').value || '0', 10) || 0)
          : $('formDatabase').value.trim() || meta.defaultDb,
      host,
      port,
      ...(user ? { user } : {}),
      ssl,
      readOnly,
      colorTag,
      aiPolicy,
      hasPassword: Boolean(password) || keepStoredPassword,
      folder,
      workspaceScope,
    }

    if (driver === 'redis') {
      const rdb = Number.parseInt($('formRedisDb').value || '0', 10)
      profile.redisDb = Number.isFinite(rdb) && rdb >= 0 && rdb <= 15 ? rdb : 0
    }

    if (isPanelOptionsDriver(driver)) {
      const pgOptions = ($('formOptions') ? $('formOptions').value : state.formOptions || '').trim()
      if (pgOptions) profile.options = pgOptions
    }

    let urlForcedSsl = null
    if (driver === 'mongodb') {
      const mongoUrl = scrubNetworkFormUrl($('formClickhouseUrl')?.value || '')
      if (mongoUrl) {
        profile.url = mongoUrl
        try {
          const parsedMongo = new URL(mongoUrl)
          if (parsedMongo.hostname) profile.host = parsedMongo.hostname
          if (parsedMongo.port) {
            const parsedMongoPort = Number.parseInt(parsedMongo.port, 10)
            if (Number.isFinite(parsedMongoPort) && parsedMongoPort >= 1 && parsedMongoPort <= 65535) {
              profile.port = parsedMongoPort
            }
          }
          const mongoTls = parsedMongo.searchParams.get('tls') || parsedMongo.searchParams.get('ssl')
          if (mongoTls === 'true') {
            profile.ssl = true
            urlForcedSsl = true
          } else if (mongoTls === 'false') {
            profile.ssl = false
            urlForcedSsl = false
          }
        } catch {}
      }
    }

    if (driver === 'oracle' && state.parsedOracleUrl) {
      profile.url = scrubNetworkFormUrl(state.parsedOracleUrl)
    }

    if (driver === 'elasticsearch' || driver === 'neo4j' || driver === 'custom') {
      const endpointUrl = scrubNetworkFormUrl($('formClickhouseUrl')?.value || '')
      if (endpointUrl) {
        profile.url = endpointUrl
        try {
          const parsedUrl = new URL(endpointUrl)
          if (parsedUrl.hostname) profile.host = parsedUrl.hostname
          if (parsedUrl.port) {
            const parsedUrlPort = Number.parseInt(parsedUrl.port, 10)
            if (Number.isFinite(parsedUrlPort) && parsedUrlPort >= 1 && parsedUrlPort <= 65535) {
              profile.port = parsedUrlPort
            }
          } else if (parsedUrl.protocol === 'https:') {
            profile.port = 443
          } else if (parsedUrl.protocol === 'http:') {
            profile.port = 80
          }
          if (parsedUrl.protocol === 'https:') {
            profile.ssl = true
            urlForcedSsl = true
          } else if (
            parsedUrl.protocol === 'neo4j+s:' ||
            parsedUrl.protocol === 'bolt+s:'
          ) {
            profile.ssl = true
            urlForcedSsl = true
          } else if (
            parsedUrl.protocol === 'neo4j+ssc:' ||
            parsedUrl.protocol === 'bolt+ssc:'
          ) {
            profile.ssl = true
            urlForcedSsl = true
            if (
              state.formSslMode === 'verify-full' ||
              state.formSslMode === 'verify-ca' ||
              state.formSslMode === 'strict'
            ) {
              profile.url = endpointUrl.replace(/\+ssc:\/\//i, '+s://')
            }
          } else if (
            parsedUrl.protocol === 'bolt:' ||
            parsedUrl.protocol === 'neo4j:'
          ) {
            if (ssl && state.formSslMode !== 'disable') {
              const suffix =
                state.formSslMode === 'require' || state.formSslRejectUnauthorized === false
                  ? '+ssc'
                  : '+s'
              profile.ssl = true
              urlForcedSsl = true
              profile.url = endpointUrl.replace(
                /^(bolt|neo4j):\/\//i,
                (_, fam) => `${fam.toLowerCase()}${suffix}://`
              )
            } else {
              profile.ssl = false
              urlForcedSsl = false
            }
          } else if (parsedUrl.protocol === 'http:') {
            profile.ssl = false
            urlForcedSsl = false
          }
        } catch {}
      }
    }

    if (driver === 'clickhouse') {
      const chUrl = scrubNetworkFormUrl($('formClickhouseUrl').value)
      const generatedUrl = `${ssl ? 'https' : 'http'}://${host}:${port}`
      if (chUrl) {
        profile.url = chUrl
        try {
          const parsedCh = new URL(chUrl)
          if (parsedCh.hostname) profile.host = parsedCh.hostname
          if (parsedCh.port) {
            const parsedChPort = Number.parseInt(parsedCh.port, 10)
            if (Number.isFinite(parsedChPort) && parsedChPort >= 1 && parsedChPort <= 65535) {
              profile.port = parsedChPort
            }
          } else if (parsedCh.protocol === 'https:') {
            profile.port = parsedPort === 443 ? 443 : 8443
          } else if (parsedCh.protocol === 'http:') {
            profile.port = parsedPort === 80 ? 80 : 8123
          }
          if (parsedCh.protocol === 'https:') {
            profile.ssl = true
            urlForcedSsl = true
          } else if (parsedCh.protocol === 'http:') {
            profile.ssl = false
            urlForcedSsl = false
          }
        } catch {}
      } else {
        profile.url = generatedUrl
      }
    }

    if (
      state.formSslMode === 'auto' ||
      state.formSslMode === 'disable' ||
      state.formSslMode === 'require' ||
      state.formSslMode === 'verify-ca' ||
      state.formSslMode === 'verify-full' ||
      state.formSslMode === 'strict'
    ) {
      profile.sslMode = state.formSslMode
    }
    if (urlForcedSsl === false) {
      profile.sslMode = 'disable'
    } else if (urlForcedSsl === true && profile.sslMode === 'disable') {
      profile.sslMode = 'auto'
    }
    if (typeof state.formSslRejectUnauthorized === 'boolean') {
      profile.sslRejectUnauthorized = state.formSslRejectUnauthorized
      if (
        profile.ssl &&
        state.formSslRejectUnauthorized === false &&
        (profile.sslMode === undefined || profile.sslMode === 'auto')
      ) {
        profile.sslMode = 'require'
      }
    } else if (profile.ssl && profile.sslMode !== 'require' && profile.sslMode !== 'disable') {
      profile.sslRejectUnauthorized = true
    }

    const tlsServername = ($('formTlsServername')?.value || '').trim()
    if (tlsServername) {
      profile.tlsServername = tlsServername
    }
    const sslCaPath = ($('formSslCaPath')?.value || '').trim()
    if (sslCaPath) {
      profile.sslCaPath = sslCaPath
    }

    const preserveSourceId =
      state.editingId === id ? id : state.sourceSecretConnId || null
    if (preserveSourceId && Array.isArray(state.connections)) {
      const existing = state.connections.find((c) => c && c.id === preserveSourceId)
      if (existing && existing.driver === driver) {
        const sshKeys = new Set([
          'sshEnabled',
          'sshHost',
          'sshPort',
          'sshUser',
          'sshAuthMethod',
          'sshPrivateKeyPath',
          'hasSshPassphrase',
          'hasSshPassword',
          'sshJumpHosts',
        ])
        const extendedKeys = [
          'sslMode',
          'sslCaPath',
          'sslCertPath',
          'sslKeyPath',
          'hasSslKeyPassphrase',
          'sslRejectUnauthorized',
          'tlsServername',
          'sshEnabled',
          'sshHost',
          'sshPort',
          'sshUser',
          'sshAuthMethod',
          'sshPrivateKeyPath',
          'hasSshPassphrase',
          'hasSshPassword',
          'sshJumpHosts',
          'd1AccountId',
          'd1DatabaseId',
        ]
        for (const key of extendedKeys) {
          if (state.formSslTouched && (key === 'sslMode' || key === 'sslRejectUnauthorized')) {
            continue
          }
          if (key === 'tlsServername' && ($('formTlsServername') || state.formTlsServernameTouched)) {
            continue
          }
          if (key === 'sslCaPath' && ($('formSslCaPath') || state.formSslCaPathTouched)) {
            continue
          }
          if (state.sshExplicitlyDisabled === true && sshKeys.has(key)) {
            continue
          }
          if (existing[key] !== undefined && profile[key] === undefined) {
            profile[key] =
              key === 'sshJumpHosts' && Array.isArray(existing[key])
                ? existing[key].map((hop) => (hop && typeof hop === 'object' ? { ...hop } : hop))
                : existing[key]
          }
        }
      }
    }
    if (state.sshExplicitlyDisabled === true) {
      profile.sshEnabled = false
      profile.sshJumpHosts = []
    }

    return {
      profile,
      ...(password ? { password } : {}),
      ...(state.sshExplicitlyDisabled === true ? { sshExplicitlyDisabled: true } : {}),
      ...(state.sourceSecretConnId ? { sourceConnectionId: state.sourceSecretConnId } : {}),
    }
  }

  function resolveUriInputForParse(explicitRaw) {
    const uriEl = $('uriInput')
    if (explicitRaw && typeof explicitRaw === 'object') {
      const candidateId =
        typeof explicitRaw.candidateId === 'string' && explicitRaw.candidateId.trim()
          ? explicitRaw.candidateId.trim()
          : undefined
      const uri =
        typeof explicitRaw.uri === 'string' && explicitRaw.uri.trim()
          ? explicitRaw.uri.trim()
          : undefined
      const displayUri = String(explicitRaw.displayUri ?? uriEl?.value ?? uri ?? '').trim()
      return { ...(candidateId ? { candidateId } : {}), ...(uri ? { uri } : {}), displayUri }
    }
    const displayUri = String(explicitRaw ?? uriEl?.value ?? '').trim()
    if (activeAutoDisplayUri !== null && displayUri === activeAutoDisplayUri) {
      if (activeAutoCandidateId) {
        return { candidateId: activeAutoCandidateId, displayUri }
      }
      if (activeAutoRawUri) {
        return { uri: activeAutoRawUri, displayUri }
      }
    } else if (
      explicitRaw === undefined &&
      (activeAutoDisplayUri !== null || activeAutoCandidateId !== null || activeAutoRawUri !== null)
    ) {
      clearActiveAutoUri()
    }
    if (state.lastParsedUri && lastParsedDisplayUri && displayUri === lastParsedDisplayUri) {
      return { uri: state.lastParsedUri, displayUri }
    }
    return { uri: displayUri, displayUri }
  }

  async function handleParseUri(rawUri, options = {}) {
    const target = resolveUriInputForParse(rawUri)
    if (!target.candidateId && !target.uri) return false
    const seq = ++parseUriSeq
    const parseBtn = $('parseUriBtn')
    clearFormNotice()
    setButtonLoading(parseBtn, true, t('panel.form.parsing'))
    try {
      const payload = target.candidateId
        ? { candidateId: target.candidateId, preferredDriver: state.formDriver }
        : { uri: target.uri, preferredDriver: state.formDriver }
      const res = await rpc('connection.parseUri', payload)
      if (seq !== parseUriSeq) return false
      if (!res?.ok || !res.profile) {
        showFormNotice(res?.error || t('panel.form.parseUriFailed'), 'danger')
        return false
      }
      const p = res.profile
      if (!p.driver || !ENGINE_BY_ID[p.driver] || ENGINE_BY_ID[p.driver].studioOnly) {
        showFormNotice(
          t('panel.form.studioOnlyNotice', {
            driver: String(p.driver || t('panel.form.studioOnlyFallbackNoun')),
          }),
          'warn'
        )
        return false
      }
      const driver = p.driver
      const prevDriver = state.formDriver
      const prevHost = $('formHost').value.trim().toLowerCase()
      const prevPort = $('formPort').value.trim()
      const prevUser = $('formUser').value.trim()
      const prevLibsqlUrl = $('formLibsqlUrl').value.trim().toLowerCase()
      const prevNetworkUrl = $('formClickhouseUrl').value.trim().toLowerCase()
      const nextHost = String(p.host || '').trim().toLowerCase()
      const nextPort = p.port ? String(p.port).trim() : ''
      const nextUser = String(p.user || '').trim()
      const nextLibsqlUrl = String(p.url || '').trim().toLowerCase()
      const nextNetworkUrl =
        isPanelUrlFieldDriver(driver) && p.url
          ? scrubNetworkFormUrl(p.url).trim().toLowerCase()
          : ''
      const wasDuplicate = Boolean(state.sourceSecretConnId)
      const wasEditing = Boolean(state.editingId)
      const targetChanged =
        driver !== prevDriver ||
        (driver === 'libsql'
          ? nextLibsqlUrl !== prevLibsqlUrl
          : driver !== 'sqlite' &&
            driver !== 'duckdb' &&
            (nextHost !== prevHost ||
              nextPort !== prevPort ||
              nextUser !== prevUser ||
              (isPanelUrlFieldDriver(driver) && nextNetworkUrl !== prevNetworkUrl)))

      state.sourceSecretConnId = null
      const dropStoredSecret = Boolean(
        options.clearMissingSecret || wasDuplicate || (wasEditing && targetChanged)
      )
      if (dropStoredSecret || res.password !== undefined || res.placeholderPassword) {
        state.formHadPassword = false
      }
      if (dropStoredSecret || res.authToken !== undefined) {
        state.formHadAuthToken = false
      }
      const nextPassword =
        res.password !== undefined
          ? res.password
          : dropStoredSecret || res.placeholderPassword
            ? ''
            : $('formPassword').value
      const nextAuthToken =
        res.authToken !== undefined
          ? res.authToken
          : dropStoredSecret
            ? ''
            : $('formAuthToken').value
      $('formFilePath').value = ''
      $('formLibsqlUrl').value = ''
      $('formAuthToken').value = ''
      $('formAuthToken').placeholder =
        state.formHadAuthToken && state.editingId
          ? t('panel.form.authTokenStoredPlaceholder')
          : t('panel.form.authTokenPlaceholder')
      $('formLibsqlDb').value = ''
      $('formHost').value = 'localhost'
      $('formDatabase').value = ''
      $('formClickhouseUrl').value = ''
      state.formOptions = ''
      if ($('formOptions')) $('formOptions').value = ''
      $('formRedisDb').value = '0'
      syncSelectTooltip($('formRedisDb'))
      $('formPassword').value = ''
      setFormDriver(driver, true)
      state.parsedOracleUrl = driver === 'oracle' && p.url ? scrubNetworkFormUrl(p.url) : ''
      if (p.name) $('formName').value = p.name
      if (p.readOnly !== undefined) {
        $('formReadOnly').checked = Boolean(p.readOnly)
        syncOrgSafetySummary()
      }
      if (driver === 'sqlite' || driver === 'duckdb') {
        $('formFilePath').value = p.filePath || ''
      } else if (driver === 'libsql') {
        $('formLibsqlUrl').value = p.url
          ? sanitizeLibsqlFormUrlAndName(p.url).cleanUrl || scrubNetworkFormUrl(p.url)
          : ''
        $('formLibsqlDb').value = p.database || ''
        $('formAuthToken').value = nextAuthToken
      } else {
        if (p.host) $('formHost').value = p.host
        if (p.port) $('formPort').value = String(p.port)
        if (p.user !== undefined) {
          $('formUser').value = p.user
        } else if (driver === 'elasticsearch') {
          // Elastic Cloud Serverless uses API Key auth without a username; clear default 'elastic'
          $('formUser').value = ''
        }
        state.formSslTouched = true
        if (p.ssl !== undefined) $('formSsl').checked = Boolean(p.ssl)
        if (
          p.sslMode === 'auto' ||
          p.sslMode === 'disable' ||
          p.sslMode === 'require' ||
          p.sslMode === 'verify-ca' ||
          p.sslMode === 'verify-full' ||
          p.sslMode === 'strict'
        ) {
          state.formSslMode = p.sslMode
          if (p.sslMode === 'disable') $('formSsl').checked = false
          else if (
            p.sslMode === 'require' ||
            p.sslMode === 'verify-ca' ||
            p.sslMode === 'verify-full' ||
            p.sslMode === 'strict'
          ) {
            $('formSsl').checked = true
          }
        } else if (p.ssl === false) {
          state.formSslMode = 'disable'
        } else if (p.ssl) {
          state.formSslMode = 'auto'
        } else {
          state.formSslMode = undefined
        }
        if (p.sslRejectUnauthorized !== undefined) {
          state.formSslRejectUnauthorized = Boolean(p.sslRejectUnauthorized)
        } else if ($('formSsl').checked) {
          state.formSslRejectUnauthorized = true
        } else {
          state.formSslRejectUnauthorized = undefined
        }
        syncSslVerifyUi()
        if (driver === 'redis') {
          $('formRedisDb').value = String(p.redisDb ?? 0)
          syncSelectTooltip($('formRedisDb'))
        } else if (p.database !== undefined) {
          $('formDatabase').value = p.database
        }
        if (isPanelUrlFieldDriver(driver) && p.url) {
          $('formClickhouseUrl').value = scrubNetworkFormUrl(p.url)
        }
        if (isPanelOptionsDriver(driver) && typeof p.options === 'string' && p.options.trim()) {
          state.formOptions = p.options.trim()
          if ($('formOptions')) $('formOptions').value = state.formOptions
        }
        $('formPassword').value = nextPassword
      }
      const maskedDisplayUri = target.uri
        ? maskConnectionUriSecret(target.uri)
        : target.displayUri
      const uriEl = $('uriInput')
      if (
        uriEl &&
        !target.candidateId &&
        target.uri &&
        maskedDisplayUri &&
        uriEl.value.trim() === target.uri
      ) {
        uriEl.value = maskedDisplayUri
      }
      state.lastParsedUri = target.uri || ''
      lastParsedCandidateId = target.candidateId || ''
      lastParsedDisplayUri = maskedDisplayUri
      state.lastParsedPlaceholderUri = Boolean(res.placeholderPassword)
      const missingPlaceholderPassword =
        state.lastParsedPlaceholderUri && !$('formPassword').value
      state.placeholderPasswordPending = missingPlaceholderPassword
      if (missingPlaceholderPassword) {
        $('formPassword').placeholder = t('panel.form.passwordRequiredPlaceholder')
        showFormNotice(
          t('panel.form.parsedUriPlaceholderPassword', { driver: ENGINE_BY_ID[driver].label }),
          'danger'
        )
      } else {
        $('formPassword').placeholder =
          state.formHadPassword && (state.editingId || state.sourceSecretConnId)
            ? t('panel.form.passwordStoredPlaceholder')
            : t('common.optional')
        showFormNotice(
          t('panel.form.parsedUriSuccess', { driver: ENGINE_BY_ID[driver].label }),
          'success'
        )
      }
      if (!options.skipFocus || missingPlaceholderPassword) {
        focusConnectionFormAfterImport({
          sourceLabel: options.sourceLabel || t('panel.form.sourceUri'),
          preferredField: missingPlaceholderPassword ? $('formPassword') : null,
          collapseDiscovery: options.collapseDiscovery !== false,
        })
      }
      savePanelViewState?.()
      return true
    } catch (err) {
      if (seq !== parseUriSeq) return false
      showFormNotice(t('panel.form.uriError', { error: err?.message || err }), 'danger')
      return false
    } finally {
      if (seq === parseUriSeq) {
        setButtonLoading(parseBtn, false)
        if (state.formBusy && parseBtn instanceof HTMLButtonElement) {
          parseBtn.disabled = true
        }
      }
    }
  }

  async function detectWorkspace(folderPath, isManual = false) {
    const seq = ++detectSeq
    const detectBtn = (folderPath ? $('quickScanFolderBtn') : null) || $('detectWorkspaceBtn')
    if (detectBtn) detectBtnSeq.set(detectBtn, seq)
    setButtonLoading(detectBtn, true, t('panel.form.scanning'))
    try {
      const [wsRes, folderRes] = await Promise.all([
        rpc('workspace.detectConnections', folderPath ? { folderPath: folderPath.trim() } : {}),
        folderPath
          ? rpc('sqlite.scanFolder', { folderPath: folderPath.trim() }).catch(() => null)
          : Promise.resolve(null),
      ])
      if (seq !== detectSeq) return
      state.discoveredEnvs = Array.isArray(wsRes?.envConnections) ? wsRes.envConnections : []
      state.discoveredDocker = Array.isArray(wsRes?.dockerComposeConnections)
        ? wsRes.dockerComposeConnections
        : []
      const scannedDirs = Array.isArray(wsRes?.scannedDirs)
        ? wsRes.scannedDirs.map((d) => String(d || '').trim()).filter(Boolean)
        : []
      state.discoveredScannedDirs = scannedDirs
      state.discoveredFolderScoped = wsRes?.folderScoped ?? Boolean(folderPath && folderPath.trim())
      state.discoveredDockerScopeLabel =
        wsRes?.dockerScopeLabel === 'Docker Context' || wsRes?.dockerIsLocal === false
          ? 'Docker Context' // i18n-ignore: Internal Docker scope discriminant
          : 'Local Docker' // i18n-ignore: Internal Docker scope discriminant
      const scopeHintEl = $('discoveredScopeHint')
      if (scopeHintEl && scannedDirs.length > 0) {
        scopeHintEl.title = scannedDirs.join(', ')
        if (state.discoveredFolderScoped) {
          const shortName = extractScannedFolderName(scannedDirs[0])
          scopeHintEl.textContent = t('panel.form.discoveryScannedFolder', { folder: shortName })
        } else {
          const folderSummary =
            scannedDirs.length === 1
              ? t('panel.form.discoveryLocalWorkspaceOne')
              : t('panel.form.discoveryLocalWorkspaceMany', {
                  count: formatNumber(scannedDirs.length),
                })
          if (state.discoveredDockerScopeLabel === 'Docker Context') {
            scopeHintEl.textContent = t('panel.form.discoveryScannedDockerContext', {
              summary: folderSummary,
            })
          } else {
            scopeHintEl.textContent = t('panel.form.discoveryScannedDockerLocal', {
              summary: folderSummary,
            })
          }
        }
      } else if (scopeHintEl) {
        scopeHintEl.title = ''
      }
      const wsFiles = Array.isArray(wsRes?.sqliteFiles) ? wsRes.sqliteFiles : []
      const extraFiles = Array.isArray(folderRes?.files) ? folderRes.files : []
      const seenPaths = new Set()
      state.discoveredFiles = []
      for (const f of [...extraFiles, ...wsFiles]) {
        if (f?.filePath && !seenPaths.has(f.filePath)) {
          seenPaths.add(f.filePath)
          state.discoveredFiles.push(f)
        }
      }
      state.discoveryCollapsed = { env: null, docker: null, sqlite: null }
      if (
        isManual &&
        state.discoveredEnvs.length === 0 &&
        state.discoveredDocker.length === 0 &&
        state.discoveredFiles.length === 0
      ) {
        showFormNotice(t('panel.form.discoveryNoneFound'), 'neutral')
      }
    } catch {
      if (seq !== detectSeq) return
      state.discoveredEnvs = []
      state.discoveredDocker = []
      state.discoveredFiles = []
      if (isManual) {
        showFormNotice(t('panel.form.discoveryFailed'), 'danger')
      }
    } finally {
      if (detectBtn && detectBtnSeq.get(detectBtn) === seq) {
        setButtonLoading(detectBtn, false)
        if (state.formBusy && detectBtn instanceof HTMLButtonElement) {
          detectBtn.disabled = true
        }
      }
    }
    renderDiscoveredItems()
  }

  function applyDiscoveredDockerCompose(item) {
    if (!item?.driver || !ENGINE_BY_ID[item.driver] || ENGINE_BY_ID[item.driver].studioOnly) {
      showFormNotice(
        t('panel.form.studioOnlyDockerNotice', {
          driver: String(item?.driver || t('panel.form.studioOnlyFallbackNoun')),
        }),
        'warn'
      )
      return
    }
    const seq = ++dockerApplySeq
    clearActiveAutoUri()
    lastParsedDisplayUri = ''
    lastParsedCandidateId = ''
    state.sourceSecretConnId = null
    state.formHadPassword = false
    state.formHadAuthToken = false
    state.placeholderPasswordPending = false
    state.lastParsedPlaceholderUri = false
    state.lastParsedUri = ''
    if (item.url) {
      const maskedUrl = maskConnectionUriSecret(item.url)
      $('uriInput').value = maskedUrl
      activeAutoCandidateId = item.candidateId || null
      activeAutoRawUri = item.candidateId ? null : item.url
      activeAutoDisplayUri = maskedUrl
      state.lastParsedUri = item.candidateId ? '' : item.url
      lastParsedCandidateId = item.candidateId || ''
      lastParsedDisplayUri = maskedUrl
    } else {
      $('uriInput').value = ''
    }
    $('formPassword').value = ''
    $('formPassword').placeholder = item.passwordFromFile
      ? t('panel.form.passwordRequiredFilePlaceholder', { value: item.passwordFromFile })
      : t('common.optional')
    $('formAuthToken').value = ''
    $('formAuthToken').placeholder = t('panel.form.authTokenPlaceholder')

    if ($('formClickhouseUrl')) $('formClickhouseUrl').value = ''
    setFormDriver(item.driver, true)
    $('formName').value = item.name || `${item.project} · ${item.service}`
    if (item.driver === 'libsql') {
      $('formLibsqlUrl').value = item.url
        ? sanitizeLibsqlFormUrlAndName(item.url).cleanUrl || scrubNetworkFormUrl(item.url)
        : `http://${item.host || '127.0.0.1'}:${item.port || 8080}`
      $('formLibsqlDb').value = item.database || 'main'
    } else {
      $('formHost').value = item.host || '127.0.0.1'
      $('formPort').value = String(item.port || ENGINE_BY_ID[item.driver].defaultPort)
      $('formUser').value = item.user || ''
      $('formSsl').checked = Boolean(item.ssl)
      state.formSslTouched = true
      state.formSslMode = item.ssl ? 'auto' : undefined
      state.formSslRejectUnauthorized = item.ssl ? true : undefined
      syncSslVerifyUi()
      if (item.driver === 'redis') {
        $('formRedisDb').value = String(item.redisDb ?? 0)
        syncSelectTooltip($('formRedisDb'))
      } else {
        $('formDatabase').value = item.database || ENGINE_BY_ID[item.driver].defaultDb || ''
      }
      if (item.driver === 'clickhouse') {
        $('formClickhouseUrl').value = item.url
          ? scrubNetworkFormUrl(item.url)
          : `http://${item.host || '127.0.0.1'}:${item.port || 8123}`
      } else if (isPanelUrlFieldDriver(item.driver)) {
        $('formClickhouseUrl').value = item.url ? scrubNetworkFormUrl(item.url) : ''
      }
      if (item.password !== undefined) {
        $('formPassword').value = item.password
      }
    }

    if (item.hint) {
      showFormNotice(item.hint, 'warn')
    } else {
      showFormNotice(
        t('panel.form.discoveryImportedDocker', {
          driver: ENGINE_BY_ID[item.driver].label,
          name: item.name,
        }),
        'success'
      )
    }
    focusConnectionFormAfterImport({
      sourceLabel: t('panel.form.sourceDocker'),
      preferredField: item.passwordFromFile ? $('formPassword') : null,
      collapseDiscovery: true,
    })
    savePanelViewState?.()

    if (item.candidateId) {
      const candidateId = item.candidateId
      void rpc('workspace.resolveDetectedCandidate', { candidateId })
        .then((resolved) => {
          if (seq !== dockerApplySeq || !resolved?.ok) return
          if (resolved.password !== undefined && item.driver !== 'libsql') {
            $('formPassword').value = resolved.password
          }
          if (resolved.authToken !== undefined && item.driver === 'libsql') {
            $('formAuthToken').value = resolved.authToken
          }
          if (resolved.url) {
            if (item.driver === 'libsql') {
              $('formLibsqlUrl').value =
                sanitizeLibsqlFormUrlAndName(resolved.url).cleanUrl ||
                scrubNetworkFormUrl(resolved.url)
            } else if (isPanelUrlFieldDriver(item.driver)) {
              $('formClickhouseUrl').value = scrubNetworkFormUrl(resolved.url)
            }
          }
          if (item.url && activeAutoCandidateId === candidateId && activeAutoDisplayUri) {
            lastParsedCandidateId = candidateId
            lastParsedDisplayUri = activeAutoDisplayUri
          }
        })
        .catch(() => {
          // Best-effort secret resolution; Save/Parse URI falls back to connection.parseUri({ candidateId })
        })
    }
  }

  function applyGroupCollapseState(groupKey, groupEl, toggleBtn, bodyEl, countEl, totalCount, filteredCount, hasQuery) {
    let collapsed
    if (hasQuery) {
      collapsed = filteredCount === 0
    } else if (
      state.discoveryCollapsed &&
      typeof state.discoveryCollapsed[groupKey] === 'boolean'
    ) {
      collapsed = state.discoveryCollapsed[groupKey]
    } else if (groupKey === 'sqlite' && state.formDriver !== 'sqlite') {
      collapsed = true
    } else {
      collapsed = totalCount > 5
    }
    groupEl.classList.toggle('is-expanded', !collapsed)
    toggleBtn.dataset.collapsed = collapsed ? '1' : '0'
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    bodyEl.hidden = collapsed
    countEl.textContent = hasQuery
      ? `${formatNumber(filteredCount)} / ${formatNumber(totalCount)}`
      : t('panel.form.discoveryCount', { count: formatNumber(totalCount) })
  }

  function appendDiscoveryEmptyMessage(containerEl, text) {
    const emptyEl = document.createElement('div')
    emptyEl.style.padding = '8px 6px'
    emptyEl.style.color = 'var(--t3)'
    emptyEl.style.fontSize = '11.5px'
    emptyEl.textContent = text
    containerEl.appendChild(emptyEl)
  }

  function renderDiscoveredItems() {
    const box = $('discoveredBox')
    const groupsWrap = $('discoveredGroupsWrap')
    const envGroup = $('discoveredEnvGroup')
    const envList = $('discoveredEnvList')
    const dockerGroup = $('discoveredDockerGroup')
    const dockerList = $('discoveredDockerList')
    const fileGroup = $('discoveredFileGroup')
    const fileList = $('discoveredList')
    if (!box || !envGroup || !envList || !dockerGroup || !dockerList || !fileGroup || !fileList) {
      return
    }
    envList.textContent = ''
    dockerList.textContent = ''
    fileList.textContent = ''

    const envs = Array.isArray(state.discoveredEnvs) ? state.discoveredEnvs : []
    const dockers = Array.isArray(state.discoveredDocker) ? state.discoveredDocker : []
    const files = Array.isArray(state.discoveredFiles) ? state.discoveredFiles : []

    const hasEnv = envs.length > 0
    const hasDocker = dockers.length > 0
    const hasFiles = files.length > 0

    box.hidden = !hasEnv && !hasDocker && !hasFiles
    envGroup.hidden = !hasEnv
    dockerGroup.hidden = !hasDocker
    fileGroup.hidden = !hasFiles

    if (groupsWrap) {
      const order =
        state.formDriver === 'sqlite'
          ? [fileGroup, envGroup, dockerGroup]
          : [envGroup, dockerGroup, fileGroup]
      for (const grp of order) groupsWrap.appendChild(grp)
    }

    const q = String(state.discoveredSearch || '').trim().toLowerCase()
    const hasQuery = q.length > 0

    if (hasEnv) {
      const filteredEnvs = hasQuery
        ? envs.filter((item) => {
            const masked = maskConnectionUriSecret(item.uri)
            return [item.envKey, item.name, item.driver, item.sourceFile, masked]
              .join(' ')
              .toLowerCase()
              .includes(q)
          })
        : envs
      applyGroupCollapseState(
        'env',
        envGroup,
        $('discoveredEnvToggle'),
        $('discoveredEnvBody'),
        $('discoveredEnvCount'),
        envs.length,
        filteredEnvs.length,
        hasQuery
      )
      if (filteredEnvs.length === 0) {
        appendDiscoveryEmptyMessage(
          envList,
          t('panel.form.discoveryNoMatchEnv', { query: state.discoveredSearch })
        )
      }
      for (const item of filteredEnvs) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'file-chip'
        const maskedUri = maskConnectionUriSecret(item.uri)
        chip.title = `${item.sourceFile} (${item.envKey}): ${maskedUri}`

        const top = document.createElement('div')
        top.className = 'file-chip-top'
        const title = document.createElement('span')
        title.className = 'file-chip-title'
        const ico = document.createElement('span')
        setDbLogoElement(ico, item.driver, 14)
        const nm = document.createElement('span')
        nm.className = 'file-chip-name'
        nm.textContent = `${item.envKey} (${item.name || item.driver})`
        title.append(ico, nm)

        const badge = document.createElement('span')
        badge.className = 'badge badge-neutral'
        badge.textContent = compactPathLabel(item.sourceFile || '.env')
        top.append(title, badge)

        const sub = document.createElement('div')
        sub.className = 'file-chip-path'
        sub.textContent = maskedUri
        chip.append(top, sub)

        chip.addEventListener('click', () => {
          dockerApplySeq++
          const uriEl = $('uriInput')
          uriEl.value = maskedUri
          activeAutoCandidateId = item.candidateId || null
          activeAutoRawUri = item.candidateId ? null : item.uri
          activeAutoDisplayUri = maskedUri
          if (!$('formName').value.trim()) $('formName').value = item.name || item.envKey
          void handleParseUri(
            {
              ...(item.candidateId ? { candidateId: item.candidateId } : { uri: item.uri }),
              displayUri: maskedUri,
            },
            {
              clearMissingSecret: true,
              sourceLabel: t('panel.form.sourceEnvFile'),
              collapseDiscovery: true,
            }
          )
        })
        envList.appendChild(chip)
      }
    }

    if (hasDocker) {
      const filteredDocker = hasQuery
        ? dockers.filter((item) =>
            [
              item.project,
              item.service,
              item.name,
              item.driver,
              item.host,
              String(item.port || ''),
              item.database,
              item.user || '',
              item.status,
              item.sourceFile,
            ]
              .join(' ')
              .toLowerCase()
              .includes(q)
          )
        : dockers
      applyGroupCollapseState(
        'docker',
        dockerGroup,
        $('discoveredDockerToggle'),
        $('discoveredDockerBody'),
        $('discoveredDockerCount'),
        dockers.length,
        filteredDocker.length,
        hasQuery
      )
      if (filteredDocker.length === 0) {
        appendDiscoveryEmptyMessage(
          dockerList,
          t('panel.form.discoveryNoMatchDocker', { query: state.discoveredSearch })
        )
      }
      for (const item of filteredDocker) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'file-chip'
        chip.title = `${item.name} (${item.driver}) — ${item.host}:${item.port} [${item.status}]`

        const top = document.createElement('div')
        top.className = 'file-chip-top'
        const title = document.createElement('span')
        title.className = 'file-chip-title'
        const ico = document.createElement('span')
        setDbLogoElement(ico, item.driver, 14)
        const nm = document.createElement('span')
        nm.className = 'file-chip-name'
        nm.textContent = item.name || `${item.project} · ${item.service}`
        title.append(ico, nm)

        const badges = document.createElement('span')
        badges.className = 'discovery-chip-badges'
        if (item.workspaceMatched) {
          const wsBadge = document.createElement('span')
          wsBadge.className = 'badge badge-info'
          wsBadge.textContent = t('panel.form.discoveryWorkspaceBadge')
          badges.appendChild(wsBadge)
        } else {
          const otherBadge = document.createElement('span')
          otherBadge.className = 'badge badge-neutral'
          const isRemoteContext = state.discoveredDockerScopeLabel === 'Docker Context'
          otherBadge.textContent = isRemoteContext
            ? t('panel.form.discoveryOtherDockerContext')
            : t('panel.form.discoveryOtherLocalDocker')
          otherBadge.title = isRemoteContext
            ? t('panel.form.discoveryRemoteContextTitle')
            : t('panel.form.discoveryLocalDockerTitle')
          badges.appendChild(otherBadge)
        }
        const statusBadge = document.createElement('span')
        statusBadge.className =
          item.status === 'running'
            ? 'badge badge-ok'
            : item.status === 'compose file'
              ? 'badge badge-neutral'
              : 'badge badge-danger'
        statusBadge.textContent =
          item.status === 'compose file'
            ? t('panel.form.discoveryStatusCompose')
            : item.status || t('panel.form.discoveryStatusLive')
        badges.appendChild(statusBadge)
        top.append(title, badges)

        const sub = document.createElement('div')
        sub.className = 'file-chip-path'
        const targetDb = item.driver === 'redis' ? `db${item.redisDb ?? 0}` : item.database || ''
        const userPrefix = item.user ? `${item.user}@` : ''
        sub.textContent = `${userPrefix}${item.host}:${item.port}${targetDb ? `/${targetDb}` : ''} · ${compactPathLabel(item.sourceFile || '')}`
        chip.append(top, sub)

        chip.addEventListener('click', () => applyDiscoveredDockerCompose(item))
        dockerList.appendChild(chip)
      }
    }

    if (hasFiles) {
      const filteredFiles = hasQuery
        ? files.filter(
            (f) =>
              String(f.name || '').toLowerCase().includes(q) ||
              String(f.filePath || '').toLowerCase().includes(q)
          )
        : files
      applyGroupCollapseState(
        'sqlite',
        fileGroup,
        $('discoveredFileToggle'),
        $('discoveredFileBody'),
        $('discoveredCount'),
        files.length,
        filteredFiles.length,
        hasQuery
      )
      if (filteredFiles.length === 0) {
        appendDiscoveryEmptyMessage(
          fileList,
          t('panel.form.discoveryNoMatchSqlite', { query: state.discoveredSearch })
        )
      }
      for (const file of filteredFiles) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = `file-chip${$('formFilePath').value.trim() === file.filePath ? ' selected' : ''}`
        chip.title = file.filePath

        const top = document.createElement('div')
        top.className = 'file-chip-top'
        const title = document.createElement('span')
        title.className = 'file-chip-title'
        const ico = document.createElement('span')
        setDbLogoElement(ico, 'sqlite', 14)
        const nm = document.createElement('span')
        nm.className = 'file-chip-name'
        nm.textContent = file.name
        title.append(ico, nm)

        const sz = document.createElement('span')
        sz.className = 'badge badge-ok'
        sz.textContent = file.sizeLabel || `${file.sizeBytes} B`
        top.append(title, sz)

        const sub = document.createElement('div')
        sub.className = 'file-chip-path'
        sub.textContent = compactPathLabel(file.filePath)
        sub.title = file.filePath

        chip.append(top, sub)
        chip.addEventListener('click', () => {
          setFormDriver('sqlite', false)
          $('formFilePath').value = file.filePath
          const curName = $('formName').value.trim()
          if (
            !curName ||
            curName === 'Local SQLite' || // i18n-ignore: Default profile auto-name guard
            (state.lastAutoFilledSqliteName && curName === state.lastAutoFilledSqliteName)
          ) {
            $('formName').value = file.name
            state.lastAutoFilledSqliteName = file.name
          }
          clearFormNotice()
          focusConnectionFormAfterImport({
            sourceLabel: t('panel.form.sourceSqliteFile'),
            collapseDiscovery: true,
          })
          savePanelViewState?.()
        })
        fileList.appendChild(chip)
      }
    }

    updateViewportLayout()
  }

  function setFormControlsBusy(busy) {
    const ids = [
      'testFormBtn',
      'saveFormBtn',
      'clearFormBtn',
      'uriInput',
      'parseUriBtn',
      'quickBrowseDbFileBtn',
      'quickScanFolderBtn',
      'detectWorkspaceBtn',
    ]
    for (const id of ids) {
      const el = $(id)
      if (el) el.disabled = Boolean(busy)
    }
  }

  async function ensureUriParsedBeforeAction() {
    const target = resolveUriInputForParse()
    if (!target.candidateId && !target.uri) {
      return true
    }
    if (
      target.candidateId &&
      lastParsedCandidateId &&
      target.candidateId === lastParsedCandidateId &&
      target.displayUri === lastParsedDisplayUri
    ) {
      return true
    }
    if (
      target.uri &&
      (target.uri === state.lastParsedUri ||
        (state.lastParsedUri &&
          (target.uri === maskConnectionUriSecret(state.lastParsedUri) ||
            target.displayUri === maskConnectionUriSecret(state.lastParsedUri))) ||
        (lastParsedDisplayUri && target.displayUri === lastParsedDisplayUri))
    ) {
      return true
    }
    return await handleParseUri(target, { skipFocus: true, collapseDiscovery: false })
  }

  function ensureRequiredPasswordBeforeSubmit(targetId) {
    if (state.formDriver === 'sqlite' || state.formDriver === 'duckdb' || state.formDriver === 'libsql') {
      return true
    }
    const typedPassword = $('formPassword').value
    if (state.placeholderPasswordPending && !typedPassword) {
      showFormNotice(t('panel.form.passwordRequiredPrompt'), 'danger')
      $('formPassword').focus()
      return false
    }
    const keepStored =
      Boolean(targetId) &&
      (state.editingId === targetId || Boolean(state.sourceSecretConnId)) &&
      state.formHadPassword
    if (typedPassword || keepStored) return true

    const host = $('formHost').value.trim()
    const isSupabaseHost = /\.supabase\.(?:co|com)$/i.test(host)
    if (
      (state.formDriver === 'postgres' || state.formDriver === 'cockroachdb') &&
      isSupabaseHost
    ) {
      showFormNotice(t('panel.form.supabasePasswordRequired'), 'danger')
      $('formPassword').focus()
      return false
    }
    return true
  }

  function ensureValidFolderBeforeSubmit() {
    const folderInp = $('formFolder')
    if (folderInp && isReservedFolderName(folderInp.value)) {
      setOrgSafetyExpanded(true)
      showFormNotice(t('panel.form.reservedFolderError'), 'danger')
      folderInp.focus?.()
      return false
    }
    return true
  }

  function refreshLocale() {
    const grid = $('engineGrid')
    if (grid) {
      const builtinGroup = grid.querySelector('[data-engine-group="builtin"]')
      if (builtinGroup) {
        const lbl = builtinGroup.querySelector('.engine-group-label')
        if (lbl) lbl.textContent = t('panel.form.builtinEngines')
        builtinGroup.querySelector('.engine-group-grid')?.setAttribute('aria-label', t('panel.form.builtinEngines'))
      }
      const byodGroup = grid.querySelector('[data-engine-group="byod"]')
      if (byodGroup) {
        const lbl = byodGroup.querySelector('.engine-group-label')
        if (lbl) lbl.textContent = t('panel.form.byodEngines')
        byodGroup.querySelector('.engine-group-grid')?.setAttribute('aria-label', t('panel.form.byodEngines'))
        byodGroup.querySelectorAll('.engine-tile').forEach((tile) => {
          const drv = tile.dataset.driver
          if (!drv) return
          const displayEngineLabel =
            drv === 'custom' ? t('panel.form.customByod') : ENGINE_BY_ID[drv]?.label || drv
          if (drv === 'custom') {
            const tileLbl = tile.querySelector('.engine-tile-label')
            if (tileLbl) tileLbl.textContent = displayEngineLabel
          }
          tile.title = t('panel.form.byodTileTitle', { label: displayEngineLabel })
        })
      }
    }
    const driver = state.formDriver || 'sqlite'
    const urlLabel = $('clickhouseUrlRow')?.querySelector?.('.field-label')
    if (urlLabel) {
      urlLabel.textContent =
        driver === 'mongodb' ? t('panel.form.mongoUrlLabel') : t('panel.form.endpointUrlLabel')
    }
    if ($('formClickhouseUrl')) {
      $('formClickhouseUrl').placeholder =
        driver === 'mongodb'
          ? t('panel.form.mongoUrlPlaceholder')
          : driver === 'elasticsearch'
            ? 'https://my-cluster.es.elastic.cloud:443' // i18n-ignore: Example URL syntax
            : driver === 'neo4j'
              ? 'neo4j+s://host:7687' // i18n-ignore: Example URL syntax
              : driver === 'clickhouse'
                ? 'http://localhost:8123' // i18n-ignore: Example URL syntax
                : 'https://host:443' // i18n-ignore: Example URL syntax
    }
    if ($('formOptions')) {
      $('formOptions').placeholder =
        driver === 'snowflake'
          ? t('panel.form.optionsSnowflakePlaceholder')
          : driver === 'bigquery'
            ? t('panel.form.optionsBigqueryPlaceholder')
            : driver === 'cassandra'
              ? t('panel.form.optionsCassandraPlaceholder')
              : t('panel.form.optionsPlaceholder')
    }
    if ($('formFilePath')) {
      $('formFilePath').placeholder =
        driver === 'duckdb' ? t('panel.form.duckdbPathPlaceholderJs') : t('panel.form.filePathPlaceholder')
    }
    const editMatch =
      state.editingId && Array.isArray(state.connections)
        ? state.connections.find((c) => c && c.id === state.editingId)
        : null
    const dupMatch =
      !editMatch && state.sourceSecretConnId && Array.isArray(state.connections)
        ? state.connections.find((c) => c && c.id === state.sourceSecretConnId)
        : null
    const saveBtn = $('saveFormBtn')
    if ($('connFormTitle') && saveBtn) {
      const saveBtnLoading =
        saveBtn.classList.contains('is-loading') || saveBtn.getAttribute('aria-busy') === 'true'
      if (editMatch) {
        $('connFormTitle').textContent = t('panel.form.titleEdit', { name: editMatch.name })
        saveBtn.setAttribute('data-i18n', 'panel.form.updateConnection')
        if (!saveBtnLoading) saveBtn.textContent = t('panel.form.updateConnection')
      } else if (dupMatch) {
        $('connFormTitle').textContent = t('panel.form.titleDuplicate', { name: dupMatch.name })
        saveBtn.setAttribute('data-i18n', 'panel.form.saveCopy')
        if (!saveBtnLoading) saveBtn.textContent = t('panel.form.saveCopy')
      } else if (!state.editingId && !state.sourceSecretConnId) {
        $('connFormTitle').textContent = t('panel.form.titleNew')
        saveBtn.setAttribute('data-i18n', 'panel.form.saveConnect')
        if (!saveBtnLoading) saveBtn.textContent = t('panel.form.saveConnect')
      }
    }
    if ($('formPassword') && !$('formPassword').value) {
      $('formPassword').placeholder = state.placeholderPasswordPending
        ? t('panel.form.passwordRequiredPlaceholder')
        : state.formHadPassword && (state.editingId || state.sourceSecretConnId)
          ? t('panel.form.passwordStoredPlaceholder')
          : t('common.optional')
    }
    if ($('formAuthToken') && !$('formAuthToken').value) {
      $('formAuthToken').placeholder =
        state.formHadAuthToken && (state.editingId || state.sourceSecretConnId)
          ? t('panel.form.authTokenStoredPlaceholder')
          : t('panel.form.authTokenPlaceholder')
    }
    const scopeHintEl = $('discoveredScopeHint')
    if (scopeHintEl) {
      const scannedDirs = Array.isArray(state.discoveredScannedDirs) ? state.discoveredScannedDirs : []
      if (scannedDirs.length > 0) {
        if (state.discoveredFolderScoped) {
          const shortName = extractScannedFolderName(scannedDirs[0])
          scopeHintEl.textContent = t('panel.form.discoveryScannedFolder', { folder: shortName })
        } else {
          const folderSummary =
            scannedDirs.length === 1
              ? t('panel.form.discoveryLocalWorkspaceOne')
              : t('panel.form.discoveryLocalWorkspaceMany', {
                  count: formatNumber(scannedDirs.length),
                })
          scopeHintEl.textContent =
            state.discoveredDockerScopeLabel === 'Docker Context'
              ? t('panel.form.discoveryScannedDockerContext', { summary: folderSummary })
              : t('panel.form.discoveryScannedDockerLocal', { summary: folderSummary })
        }
      } else {
        scopeHintEl.textContent = t('panel.form.discoveryScopeDefault')
      }
    }
    syncPanelEngineCapNote()
    syncPanelByodBox()
    syncAiPolicyHint()
    syncSshStatusUi()
    renderPanelFolderChips()
    renderWorkspaceScopeOptions()
    renderDiscoveredItems()
  }

  function ensureValidReadOnlyProfileBeforeSubmit(profile) {
    const check = validateReadOnlyProfileOptions(profile)
    if (check && check.ok === false) {
      const msg = check.messageKey
        ? t(check.messageKey, check.messageParams)
        : check.message
      showFormNotice(msg || check.message, 'danger')
      return false
    }
    return true
  }

  return {
    initStaticSelectors,
    setFormColorTag,
    setFormDriver,
    syncSslVerifyUi,
    syncOrgSafetyState,
    clearFormImportSpotlight,
    clearActiveAutoUri,
    getParseUriSeq: () => parseUriSeq,
    resetConnectionForm,
    clearFormFields,
    populateFormFromProfile,
    buildFormSubmission,
    handleParseUri,
    detectWorkspace,
    renderDiscoveredItems,
    renderPanelFolderChips,
    refreshPanelByodAndWorkspaces,
    setFormControlsBusy,
    ensureUriParsedBeforeAction,
    ensureValidFolderBeforeSubmit,
    ensureRequiredPasswordBeforeSubmit,
    ensureValidReadOnlyProfileBeforeSubmit,
    refreshLocale,
  }
}
