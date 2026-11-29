// src/editor/connection-modal.ts
// Fullscreen Studio 9-Engine Connection Manager Modal (URI parser, .env & .db workspace scanner, test/save/delete)

import type {
  ConnectionAiPolicy,
  ConnectionColorTag,
  ConnectionProfile,
  ConnectionProfileInput,
  DatabaseDriverType,
  DiscoveredDockerComposeConnection,
  DriverInspectResult,
  DriverRegistryItem,
  SshHostKeyChallenge,
  SshHostKeyDecision,
  SshJumpHopSecret,
  SshJumpHostProfile,
  SslMode,
  TlsFailure,
} from '../protocol.js'
import { t, tp } from '../shared-i18n.js'
import {
  renderSharedTlsFailureRemedy,
  runWithSshHostKeyRetry,
  type SshRetryableResult,
} from '../shared-ssh-hostkey-modal.js'
import {
  BYOD_ENGINES,
  CONNECTION_ENV_TAGS,
  STUDIO_ENGINES,
  closeActiveStudioCollapsibleDropdown,
  copyTextFallback,
  createDbLogoSvg,
  createFolderIconSvg,
  enhanceStudioCollapsibleSelect,
  getStudioEngineMeta,
  isByodConnectionDriver,
  isKnownConnectionDriver,
  setButtonLoading,
  syncStudioSelectTooltip,
} from './db-icons.js'
import {
  buildByodInstallCommand,
  getByodNpmPackage,
  getByodStarterTemplate,
} from './driver-manager-modal.js'
import { openStudioFilePickerModal } from './file-picker-modal.js'

import { DEFAULT_RPC_TIMEOUT_MS } from '../shared-constants.js'
import { isReservedFolderName, normalizeConnectionFolderKey } from '../shared-connection-order.js'
import { getDriverCapabilityNotice } from '../shared-driver-capabilities.js'
import {
  findCredentialAuthorityAtIndex,
  isCloudDatabaseHost,
  isSensitiveUriParamKey,
  maskConnectionUriSecret as sharedMaskConnectionUriSecret,
  scrubSensitiveText,
} from '../shared-sql-safety.js'

export function maskUriSecret(rawUri: string): string {
  return sharedMaskConnectionUriSecret(rawUri)
}

export const maskConnectionUriSecret = maskUriSecret

const FALLBACK_SECRET_QUERY_KV_RE =
  /([?&#])(?:[^=&\s#]*(?:api[-_]?key|apikey|auth[-_]?token|authtoken|access[-_]?token|refresh[-_]?token|id[-_]?token|client[-_]?secret|private[-_]?key|token|jwt|secret|pass(?:word|wd|phrase)?|pwd|bearer|credentials?|authorization|key)|sig(?:nature)?)=[^&\s#]*/gi

function stripEmbeddedSchemeCredentials(raw: string): string {
  return raw.replace(
    /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^\s'"<>(),;]+)/g,
    (full, scheme: string, rest: string) => {
      const delimIdx = rest.search(/[:/?#@]/)
      if (delimIdx < 0 || rest[delimIdx] !== ':') return full
      const atIdx = findCredentialAuthorityAtIndex(scheme, rest, delimIdx)
      return atIdx > 0 ? `${scheme}${rest.slice(atIdx + 1)}` : full
    }
  )
}

function scrubFallbackSecretUrlText(raw: string): string {
  const scrubbed = scrubSensitiveText(stripEmbeddedSchemeCredentials(raw), {
    stripOpaqueFragment: true,
  })
  return scrubbed
    .replace(FALLBACK_SECRET_QUERY_KV_RE, '$1')
    .replace(/\?&+/g, '?')
    .replace(/#&+/g, '#')
    .replace(/[?&]+#/g, '#')
    .replace(/&{2,}/g, '&')
    .replace(/[?&#]+(?=$|\s)/g, '')
}

function scrubParsedUrlSecrets(parsed: URL): void {
  parsed.username = ''
  parsed.password = ''
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (isSensitiveUriParamKey(key)) {
      parsed.searchParams.delete(key)
    }
  }
  if (parsed.hash.length > 1) {
    const rawFrag = parsed.hash.slice(1)
    if (!rawFrag.includes('=')) {
      parsed.hash = ''
      return
    }
    const qIdx = rawFrag.indexOf('?')
    const cleanPairs = (seg: string): string =>
      seg
        .split('&')
        .filter((pair) => {
          const eqIdx = pair.indexOf('=')
          if (eqIdx <= 0) return true
          const rawKey = pair.slice(0, eqIdx).trim()
          let decodedKey = rawKey
          try {
            decodedKey = decodeURIComponent(rawKey)
          } catch {
            // Keep rawKey when percent-decoding fails
          }
          return !(isSensitiveUriParamKey(rawKey) || isSensitiveUriParamKey(decodedKey))
        })
        .join('&')
    const cleaned =
      qIdx >= 0
        ? (() => {
            const pfx = cleanPairs(rawFrag.slice(0, qIdx))
            const tail = cleanPairs(rawFrag.slice(qIdx + 1))
            return tail ? `${pfx}?${tail}` : pfx
          })()
        : cleanPairs(rawFrag)
    parsed.hash = cleaned ? `#${cleaned}` : ''
  }
}

function parseNetworkUrlSafely(rawWithScheme: string): URL | null {
  try {
    const direct = new URL(rawWithScheme)
    if (direct.username === '' && direct.password === '') {
      const recovered = stripEmbeddedSchemeCredentials(rawWithScheme)
      if (recovered !== rawWithScheme) {
        return new URL(recovered)
      }
    }
    return direct
  } catch {
    return null
  }
}

function sanitizeLibsqlFormUrlAndName(rawUrl: string): { cleanUrl: string; defaultName: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed) return { cleanUrl: '', defaultName: 'LibSQL' }
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`
  const parsed = parseNetworkUrlSafely(withScheme)
  if (!parsed) {
    return { cleanUrl: scrubFallbackSecretUrlText(trimmed), defaultName: 'LibSQL' }
  }
  const hostname = parsed.hostname || 'LibSQL'
  scrubParsedUrlSecrets(parsed)
  const cleanPath =
    parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : ''
  const cleanSearch = parsed.searchParams.toString()
  const cleanUrl = `${parsed.protocol}//${parsed.host}${cleanPath}${cleanSearch ? `?${cleanSearch}` : ''}`
  return { cleanUrl, defaultName: hostname }
}

function scrubStudioNetworkFormUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  const parsed = parseNetworkUrlSafely(trimmed)
  if (!parsed) {
    return scrubFallbackSecretUrlText(trimmed)
  }
  scrubParsedUrlSecrets(parsed)
  return parsed.toString()
}

const STUDIO_OPTIONS_DRIVERS: ReadonlySet<string> = new Set([
  'postgres',
  'cockroachdb',
  'snowflake',
  'bigquery',
  'cassandra',
])

const STUDIO_FILE_DB_DRIVERS: ReadonlySet<string> = new Set(['sqlite', 'duckdb'])

const STUDIO_URL_FIELD_DRIVERS: ReadonlySet<string> = new Set([
  'clickhouse',
  'mongodb',
  'elasticsearch',
  'neo4j',
  'custom',
])

function isStudioOptionsDriver(d: string): boolean {
  return STUDIO_OPTIONS_DRIVERS.has(d)
}

function isStudioFileDbDriver(d: string): boolean {
  return STUDIO_FILE_DB_DRIVERS.has(d)
}

function isStudioUrlFieldDriver(d: string): boolean {
  return STUDIO_URL_FIELD_DRIVERS.has(d)
}

function extractScannedFolderName(rawPath: string): string {
  const trimmed = String(rawPath || '').trim().replace(/[\\/]+$/, '')
  if (!trimmed) return String(rawPath || '').trim()
  const parts = trimmed.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || trimmed
}

export function compactFilePath(filePath: string, maxLen = 48): string {
  const raw = String(filePath || '').trim()
  if (raw.length <= maxLen) return raw
  const parts = raw.split(/[\\/]/).filter(Boolean)
  if (parts.length <= 2) {
    return `...${raw.slice(-(maxLen - 3))}`
  }
  const tail = `${parts[parts.length - 2]}/${parts[parts.length - 1]}`
  if (tail.length + 4 >= maxLen) {
    return `.../${parts[parts.length - 1]}`
  }
  return `${parts[0]}/.../${tail}`
}

export type ConnectionSubmission = {
  profile: ConnectionProfileInput
  password?: string
  authToken?: string
  sslKeyPassphrase?: string
  sshPassphrase?: string
  sshPassword?: string
  sshExplicitlyDisabled?: boolean
  sshJumpHopSecrets?: Record<string, SshJumpHopSecret>
}

export interface ParseUriResponse {
  ok: boolean
  profile?: Partial<ConnectionProfile>
  password?: string
  authToken?: string
  placeholderPassword?: boolean
  error?: string
}

export interface DiscoveredSqliteFile {
  name: string
  filePath: string
  sizeBytes: number
  sizeLabel: string
}

export interface DiscoveredEnvConnection {
  candidateId?: string
  envKey: string
  sourceFile: string
  driver: DatabaseDriverType
  name: string
  uri: string
}

export interface WorkspaceDetectResponse {
  sqliteFiles?: DiscoveredSqliteFile[]
  envConnections?: DiscoveredEnvConnection[]
  dockerComposeConnections?: DiscoveredDockerComposeConnection[]
  scannedDirs?: string[]
  folderScoped?: boolean
  dockerIsLocal?: boolean
  dockerScopeLabel?: string
}

export interface StudioConnectionModalContext {
  isBackdropActive: (backdrop: HTMLDivElement | null) => boolean
  mountModal: (modalEl: HTMLElement, canClose?: () => boolean) => HTMLDivElement | null
  closeModal: () => void
  requestPlugin: <T = unknown>(
    method: string,
    payload?: Record<string, unknown>,
    options?: { timeoutMs?: number }
  ) => Promise<T>
  createElapsedTimer: (onTick: (elapsedText: string, elapsedMs: number) => void) => () => void
  updateStatus: (stateText: string, metricsText?: string) => void
  activateSavedConnection: (savedId: string) => Promise<void>
  onConnectionDeleted: (deletedId: string) => Promise<void>
  /** Active Orca workspace / document scope key used by the "Pin to current workspace" toggle. */
  currentWorkspaceScope?: string
}

export interface OpenConnectionModalOptions {
  focusSection?: 'tls' | 'ai'
}

export function openStudioConnectionModal(
  ctx: StudioConnectionModalContext,
  editProfile?: ConnectionProfile,
  options?: OpenConnectionModalOptions
): void {
  if (typeof document === 'undefined') return
  const isEdit = editProfile !== undefined
  const editId = editProfile?.id ?? ''

  let driver: DatabaseDriverType = editProfile ? editProfile.driver : 'sqlite'
  if (!isKnownConnectionDriver(driver)) driver = 'sqlite'
  const rawTag = String(editProfile?.colorTag ?? 'none').trim().toLowerCase()
  let colorTag: ConnectionColorTag =
    rawTag === 'production'
      ? 'prod'
      : rawTag === 'dev' || rawTag === 'staging' || rawTag === 'prod'
        ? rawTag
        : 'none'
  let hadPassword = Boolean(editProfile?.hasPassword)
  let hadAuthToken = Boolean(editProfile?.hasAuthToken)
  let hadSslKeyPassphrase = Boolean(editProfile?.hasSslKeyPassphrase)
  let hadSshPassphrase = Boolean(editProfile?.hasSshPassphrase)
  let hadSshPassword = Boolean(editProfile?.hasSshPassword)
  let lastParsedUri = ''
  let lastParsedDisplayUri = ''
  let lastParsedCandidateId = ''
  let activeAutoCandidateId: string | null = null
  let activeAutoRawUri: string | null = null
  let activeAutoDisplayUri: string | null = null
  let dockerApplySeq = 0
  let pendingDockerResolve: Promise<void> | null = null
  const clearActiveAutoUri = (): void => {
    activeAutoCandidateId = null
    activeAutoRawUri = null
    activeAutoDisplayUri = null
  }
  let lastOracleParsedUrl =
    editProfile?.driver === 'oracle' && typeof editProfile.url === 'string'
      ? scrubStudioNetworkFormUrl(editProfile.url)
      : ''
  let lastParsedPlaceholder = false
  let placeholderPending = false
  let lastAutoName = ''
  let isBusy = false
  let parseSeq = 0
  let detectSeq = 0
  const detectBtnSeq = new WeakMap<HTMLButtonElement, number>()
  let discoveredEnvs: DiscoveredEnvConnection[] = []
  let discoveredDocker: DiscoveredDockerComposeConnection[] = []
  let discoveredFiles: DiscoveredSqliteFile[] = []
  let discoveredDockerIsRemoteContext = false
  let discoveredSearch = ''
  const discoveryCollapsed: Record<'env' | 'docker' | 'sqlite', boolean | null> = {
    env: null,
    docker: null,
    sqlite: null,
  }
  let deleteArmed = false
  let deleteTimer: ReturnType<typeof setTimeout> | null = null
  let spotlightTimer: ReturnType<typeof setTimeout> | null = null
  let pasteTimer: ReturnType<typeof setTimeout> | null = null
  let suppressPasteInputCancel = false
  const clearDeleteTimer = (): void => {
    if (deleteTimer !== null) {
      clearTimeout(deleteTimer)
      deleteTimer = null
    }
    deleteArmed = false
  }
  const clearSpotlightTimer = (): void => {
    if (spotlightTimer !== null) {
      clearTimeout(spotlightTimer)
      spotlightTimer = null
    }
  }
  const clearPasteTimer = (): void => {
    suppressPasteInputCancel = false
    if (pasteTimer !== null) {
      clearTimeout(pasteTimer)
      pasteTimer = null
    }
  }
  const focusElementWithoutScroll = (el: HTMLElement | null): void => {
    if (!el || typeof el.focus !== 'function') return
    try {
      el.focus({ preventScroll: true })
    } catch {
      el.focus()
    }
  }
  const prefersReducedMotion = (): boolean => {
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
  let backdropRef: HTMLDivElement | null = null
  const isModalOpen = (): boolean => ctx.isBackdropActive(backdropRef)
  const closeModalClean = (): void => {
    clearDeleteTimer()
    clearSpotlightTimer()
    clearPasteTimer()
    pendingDockerResolve = null
    lastParsedUri = ''
    clearActiveAutoUri()
    closeActiveStudioCollapsibleDropdown()
    ctx.closeModal()
  }

  const createInput = (placeholder: string, mono = false): HTMLInputElement => {
    const el = document.createElement('input')
    el.type = 'text'
    el.className = `datanoa-conn-input${mono ? ' is-mono' : ''}`
    el.placeholder = placeholder
    el.setAttribute('autocomplete', 'off')
    el.spellcheck = false
    return el
  }

  let fieldSeq = 0
  const createField = (
    labelText: string,
    control: HTMLElement,
    full = false,
    labelTarget?: HTMLElement
  ): HTMLDivElement => {
    const wrap = document.createElement('div')
    wrap.className = `datanoa-conn-field${full ? ' is-full' : ''}`
    const targetEl =
      labelTarget ??
      (control.tagName === 'INPUT' ||
      control.tagName === 'SELECT' ||
      control.tagName === 'TEXTAREA'
        ? control
        : null)
    const isCheckWrapper = control.classList.contains('datanoa-conn-check')
    const useLabel = !isCheckWrapper && targetEl !== null
    const label = document.createElement(useLabel ? 'label' : 'span')
    if (useLabel && targetEl) {
      const id = targetEl.id || `datanoa-conn-field-${++fieldSeq}`
      targetEl.id = id
      label.setAttribute('for', id)
    }
    label.textContent = labelText
    wrap.appendChild(label)
    wrap.appendChild(control)
    return wrap
  }

  const createCheck = (labelText: string): { wrap: HTMLLabelElement; input: HTMLInputElement } => {
    const wrap = document.createElement('label')
    wrap.className = 'datanoa-conn-check'
    const input = document.createElement('input')
    input.type = 'checkbox'
    const text = document.createElement('span')
    text.textContent = labelText
    wrap.appendChild(input)
    wrap.appendChild(text)
    return { wrap, input }
  }

  const createSelect = (options: Array<{ value: string; label: string }>): HTMLSelectElement => {
    const sel = document.createElement('select')
    sel.className = 'datanoa-conn-select'
    for (const item of options) {
      const opt = document.createElement('option')
      opt.value = item.value
      opt.textContent = item.label
      sel.appendChild(opt)
    }
    return sel
  }

  let collapsibleSeq = 0
  const createCollapsible = (
    titleText: string
  ): {
    root: HTMLDivElement
    head: HTMLButtonElement
    bodyEl: HTMLDivElement
    setExpanded: (expanded: boolean) => void
    sync: (activeLabel: string | null) => void
  } => {
    const root = document.createElement('div')
    root.className = 'datanoa-conn-collapsible'
    const head = document.createElement('button')
    head.type = 'button'
    head.className = 'datanoa-conn-collapsible-head'
    const chevron = document.createElement('span')
    chevron.className = 'datanoa-conn-chevron'
    chevron.textContent = '\u25b8'
    chevron.setAttribute('aria-hidden', 'true')
    const title = document.createElement('span')
    title.className = 'datanoa-conn-collapsible-title'
    title.textContent = titleText
    const pill = document.createElement('span')
    pill.className = 'datanoa-conn-collapsible-pill'
    const bodyEl = document.createElement('div')
    bodyEl.className = 'datanoa-conn-collapsible-body'
    collapsibleSeq += 1
    bodyEl.id = `datanoa-conn-collapsible-body-${collapsibleSeq}`
    head.setAttribute('aria-controls', bodyEl.id)
    head.appendChild(chevron)
    head.appendChild(title)
    head.appendChild(pill)
    root.appendChild(head)
    root.appendChild(bodyEl)
    let expanded = false
    const setExpanded = (next: boolean): void => {
      expanded = next
      root.classList.toggle('is-expanded', next)
      head.setAttribute('aria-expanded', next ? 'true' : 'false')
      showEl(bodyEl, next)
    }
    const sync = (activeLabel: string | null): void => {
      pill.textContent = activeLabel ?? ''
      showEl(pill, Boolean(activeLabel))
    }
    head.addEventListener('click', () => {
      if (isBusy) return
      setExpanded(!expanded)
    })
    setExpanded(false)
    return { root, head, bodyEl, setExpanded, sync }
  }

  const createButton = (text: string, extraClass = ''): HTMLButtonElement => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `datanoa-btn datanoa-btn-sm${extraClass ? ` ${extraClass}` : ''}`
    btn.textContent = text
    return btn
  }

  const showEl = (el: HTMLElement, visible: boolean): void => {
    el.style.display = visible ? '' : 'none'
  }

  // ---- Shell ----
  const modal = document.createElement('div')
  modal.className = 'datanoa-conn-modal'

  const head = document.createElement('div')
  head.className = 'datanoa-modal-head'
  const headTitle = document.createElement('span')
  headTitle.textContent = isEdit
    ? t('studio.connModal.editTitle', { name: editProfile?.name ?? '' })
    : t('studio.connModal.newTitle')
  head.appendChild(headTitle)

  const body = document.createElement('div')
  body.className = 'datanoa-modal-body'

  const noticeBox = document.createElement('div')
  noticeBox.className = 'datanoa-modal-box is-pinned'
  noticeBox.style.display = 'none'
  noticeBox.setAttribute('role', 'status')
  const tlsRemedyBox = document.createElement('div')
  tlsRemedyBox.className = 'datanoa-tls-remedy'
  tlsRemedyBox.dataset.tlsRemedyPanel = 'true'
  tlsRemedyBox.style.display = 'none'
  const clearTlsRemedy = (): void => {
    tlsRemedyBox.innerHTML = ''
    tlsRemedyBox.style.display = 'none'
    tlsRemedyBox.classList.remove('is-hard-error')
  }
  const showNotice = (kind: 'error' | 'warn' | 'success' | 'neutral', text: string): void => {
    noticeBox.className = `datanoa-modal-box is-pinned${kind === 'neutral' ? '' : ` ${kind}`}`
    noticeBox.setAttribute('role', kind === 'error' ? 'alert' : 'status')
    noticeBox.textContent = text
    noticeBox.style.display = 'block'
  }

  // ---- Quick Import: Paste URI + Workspace Auto-Discovery ----
  const quickImportCard = document.createElement('div')
  quickImportCard.className = 'datanoa-conn-quick-card'

  const uriBar = document.createElement('div')
  uriBar.className = 'datanoa-conn-uri-bar'
  uriBar.style.padding = '0'
  uriBar.style.border = '0'
  uriBar.style.background = 'transparent'
  const uriLabel = document.createElement('div')
  uriLabel.className = 'datanoa-conn-section-label'
  uriLabel.textContent = t('studio.connModal.quickConnectHeader')
  const uriRow = document.createElement('div')
  uriRow.className = 'datanoa-conn-row'
  const uriInp = createInput(t('studio.connModal.quickConnectPlaceholder'), true)
  uriInp.setAttribute('aria-label', t('studio.connModal.quickConnectAria'))
  uriInp.classList.add('datanoa-conn-uri-input')
  const parseBtn = createButton(t('studio.connModal.parseUriBtn'))
  uriRow.appendChild(uriInp)
  uriRow.appendChild(parseBtn)
  uriBar.appendChild(uriLabel)
  uriBar.appendChild(uriRow)
  quickImportCard.appendChild(uriBar)

  // ---- Workspace Auto-Detect controls ----
  const discoverySection = document.createElement('div')
  discoverySection.className = 'datanoa-conn-discovery-section'
  const discoveryBar = document.createElement('div')
  discoveryBar.className = 'datanoa-conn-discovery-bar'
  const discoveryLabel = document.createElement('span')
  discoveryLabel.className = 'datanoa-conn-section-label'
  discoveryLabel.textContent = t('studio.connModal.autoDetectSection')
  const detectRow = document.createElement('div')
  detectRow.className = 'datanoa-conn-discovery-actions'
  const quickBrowseDbBtn = createButton(t('studio.connModal.browseDbBtn'))
  quickBrowseDbBtn.title = t('studio.connModal.browseDbTitle')
  const scanFolderBtn = createButton(t('studio.connModal.scanFolderBtn'))
  scanFolderBtn.title = t('studio.connModal.scanFolderTitle')
  const detectBtn = createButton(t('studio.connModal.autoDetectBtn'))
  detectBtn.title = t('studio.connModal.autoDetectTitle')
  let lastScannedFolder = ''
  scanFolderBtn.addEventListener('click', () => {
    if (isBusy) return
    void openStudioFilePickerModal(ctx, {
      title: t('studio.connModal.pickScanFolderTitle'),
      mode: 'folder',
      initialDir: lastScannedFolder || filePathInp.value.trim() || undefined,
    })
      .then((res) => {
        if (!isModalOpen()) return
        if (res?.ok && res.path) {
          lastScannedFolder = res.path
          void detectWorkspace(res.path, true)
        }
      })
      .catch(() => {})
  })
  detectRow.appendChild(quickBrowseDbBtn)
  detectRow.appendChild(scanFolderBtn)
  detectRow.appendChild(detectBtn)
  discoveryBar.appendChild(discoveryLabel)
  discoveryBar.appendChild(detectRow)
  const discoveryScopeNote = document.createElement('div')
  discoveryScopeNote.className = 'datanoa-conn-hint'
  discoveryScopeNote.textContent = t('studio.connModal.autoDetectHintDefault')
  const discoveredBox = document.createElement('div')
  discoveredBox.className = 'datanoa-conn-discovered'
  discoveredBox.style.display = 'none'
  discoverySection.appendChild(discoveryBar)
  discoverySection.appendChild(discoveryScopeNote)
  discoverySection.appendChild(discoveredBox)
  quickImportCard.appendChild(discoverySection)
  body.appendChild(quickImportCard)

  // ---- Engine grid ----
  const engineLabel = document.createElement('div')
  engineLabel.className = 'datanoa-conn-section-label'
  engineLabel.textContent = t('studio.connModal.builtInEngines')
  const engineGrid = document.createElement('div')
  engineGrid.className = 'datanoa-engine-grid'
  const engineTiles = new Map<DatabaseDriverType, HTMLButtonElement>()
  for (const eng of STUDIO_ENGINES) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'datanoa-engine-tile'
    tile.dataset.driver = eng.id
    tile.title = eng.label
    tile.appendChild(createDbLogoSvg(eng.id))
    const tileLabel = document.createElement('span')
    tileLabel.textContent = eng.label
    tile.appendChild(tileLabel)
    tile.addEventListener('click', () => {
      if (isBusy || driver === eng.id) return
      applyDriver(eng.id, true)
    })
    engineTiles.set(eng.id, tile)
    engineGrid.appendChild(tile)
  }
  body.appendChild(engineLabel)
  body.appendChild(engineGrid)

  const byodEngineGrid = document.createElement('div')
  byodEngineGrid.className = 'datanoa-engine-grid'
  const byodRegistryStatus = new Map<string, DriverRegistryItem>()
  const byodDefaultFolders = new Map<string, string>([
    ['duckdb', 'C:\\datanoa-drivers\\duckdb'],
    ['snowflake', 'C:\\datanoa-drivers\\snowflake'],
    ['bigquery', 'C:\\datanoa-drivers\\bigquery'],
    ['cassandra', 'C:\\datanoa-drivers\\cassandra'],
    ['elasticsearch', 'C:\\datanoa-drivers\\elasticsearch'],
    ['neo4j', 'C:\\datanoa-drivers\\neo4j'],
    ['custom', 'C:\\datanoa-drivers\\custom'],
  ])
  let byodHostPlatform = 'win32'
  const byodCustomFolderInputs = new Map<string, string>()
  const byodPendingInspects = new Map<string, { rawPath: string; result: DriverInspectResult }>()

  // Inline BYOD Driver Setup Card rendered directly inside the selected BYOD SQL page
  const byodStatusBanner = document.createElement('div')
  byodStatusBanner.className = 'datanoa-driver-mgr-byod'
  byodStatusBanner.style.display = 'none'

  let byodRefreshSeq = 0

  const refreshByodRegistry = async (): Promise<void> => {
    const seq = ++byodRefreshSeq
    try {
      const [listRes, defaultsRes] = await Promise.all([
        ctx.requestPlugin<{ drivers?: DriverRegistryItem[] } | DriverRegistryItem[]>('drivers.list'),
        ctx
          .requestPlugin<{ platform?: string; paths?: Record<string, string> }>('drivers.defaultPaths')
          .catch(() => null),
      ])
      if (!isModalOpen() || seq !== byodRefreshSeq) return
      if (defaultsRes?.platform) byodHostPlatform = defaultsRes.platform
      if (defaultsRes?.paths) {
        for (const [k, v] of Object.entries(defaultsRes.paths)) {
          if (typeof v === 'string' && v.trim()) byodDefaultFolders.set(k, v.trim())
        }
      }
      const list = Array.isArray(listRes)
        ? listRes
        : Array.isArray(listRes?.drivers)
          ? listRes.drivers
          : []
      for (const item of list) {
        if (item && typeof item.id === 'string') {
          byodRegistryStatus.set(item.id, item)
        }
      }
      syncByodBanner()
    } catch {
      if (isModalOpen() && seq === byodRefreshSeq) syncByodBanner()
    }
  }

  const syncByodBanner = (): void => {
    if (!isByodConnectionDriver(driver)) {
      byodStatusBanner.style.display = 'none'
      return
    }
    const driverId = String(driver)
    const meta = getStudioEngineMeta(driver)
    const item = byodRegistryStatus.get(driverId)
    const defaultFolder =
      byodCustomFolderInputs.get(driverId) ??
      item?.localPath ??
      byodDefaultFolders.get(driverId) ??
      `C:\\datanoa-drivers\\${driverId}`
    const pendingInspect = byodPendingInspects.get(driverId)
    const isVerified = item?.status === 'local-verified'
    const npmPkg = getByodNpmPackage(driverId)

    byodStatusBanner.innerHTML = ''
    byodStatusBanner.style.display = 'flex'
    byodStatusBanner.style.flexDirection = 'column'
    byodStatusBanner.style.gap = '8px'

    const topRow = document.createElement('div')
    topRow.className = 'datanoa-driver-mgr-byod-head'
    const titleSpan = document.createElement('span')
    titleSpan.className = 'datanoa-driver-mgr-name'
    titleSpan.style.display = 'inline-flex'
    titleSpan.style.alignItems = 'center'
    titleSpan.style.gap = '7px'
    titleSpan.appendChild(createDbLogoSvg(driver))
    const titleTxt = document.createElement('span')
    titleTxt.textContent = t('studio.connModal.byodConfigHeading', { label: meta.label })
    titleSpan.appendChild(titleTxt)

    const statusPill = document.createElement('span')
    statusPill.className = `datanoa-driver-mgr-pill ${
      isVerified ? 'is-verified' : item?.status === 'local-error' ? 'is-error' : 'is-unconfigured'
    }`
    statusPill.textContent = isVerified
      ? t('studio.connModal.byodVerifiedBadge', { sha: (item?.sha256 || '').slice(0, 10) })
      : item?.status === 'local-error'
        ? t('studio.connModal.byodNeedsRetrust')
        : t('studio.connModal.byodNotConfigured')
    topRow.appendChild(titleSpan)
    topRow.appendChild(statusPill)
    byodStatusBanner.appendChild(topRow)

    const guideDesc = document.createElement('div')
    guideDesc.className = 'datanoa-driver-mgr-meta'
    guideDesc.textContent = isVerified
      ? t('studio.connModal.byodVerifiedActive', {
          entry: item?.resolvedEntry || defaultFolder,
          label: meta.label,
        })
      : npmPkg
        ? t('studio.connModal.byodNpmNotice', { label: meta.label })
        : t('studio.connModal.byodCustomNotice')
    byodStatusBanner.appendChild(guideDesc)

    // Folder input + Browse Folder button
    const folderRow = document.createElement('div')
    folderRow.className = 'datanoa-conn-row'
    const folderPathInp = createInput(defaultFolder, true)
    folderPathInp.setAttribute(
      'aria-label',
      t('studio.connModal.byodFolderInputAria', { label: meta.label })
    )
    folderPathInp.value = defaultFolder
    folderPathInp.style.flex = '1 1 220px'
    const browseDriverDirBtn = createButton(t('studio.connModal.browseFolderBtn'))
    folderRow.appendChild(folderPathInp)
    folderRow.appendChild(browseDriverDirBtn)
    byodStatusBanner.appendChild(folderRow)

    // Dynamic command preview that updates live whenever folderPathInp changes
    const cmdWrap = document.createElement('div')
    cmdWrap.style.display = 'flex'
    cmdWrap.style.flexDirection = 'column'
    cmdWrap.style.gap = '4px'
    const cmdLabel = document.createElement('div')
    cmdLabel.className = 'datanoa-driver-mgr-meta'
    cmdLabel.textContent = npmPkg
      ? t('studio.connModal.byodTermCmdWithPkg', { npmPkg })
      : t('studio.connModal.byodTermCmdPlain')
    const cmdRow = document.createElement('div')
    cmdRow.className = 'datanoa-conn-row'
    const cmdInp = createInput('', true)
    cmdInp.setAttribute(
      'aria-label',
      t('studio.connModal.byodNpmCmdAria', { label: meta.label })
    )
    cmdInp.readOnly = true
    cmdInp.style.flex = '1 1 220px'
    cmdInp.value = buildByodInstallCommand(driverId, folderPathInp.value, byodHostPlatform)
    const copyCmdBtn = createButton(t('studio.connModal.byodCopyCmd'))
    copyCmdBtn.addEventListener('click', () => {
      copyTextFallback(cmdInp.value, copyCmdBtn)
    })
    cmdRow.appendChild(cmdInp)
    cmdRow.appendChild(copyCmdBtn)
    cmdWrap.appendChild(cmdLabel)
    cmdWrap.appendChild(cmdRow)
    byodStatusBanner.appendChild(cmdWrap)

    folderPathInp.addEventListener('input', () => {
      const nextVal = folderPathInp.value.trim()
      byodCustomFolderInputs.set(driverId, nextVal)
      byodPendingInspects.delete(driverId)
      trustBtn.disabled = true
      cmdInp.value = buildByodInstallCommand(driverId, nextVal, byodHostPlatform)
    })

    browseDriverDirBtn.addEventListener('click', () => {
      if (isBusy) return
      void openStudioFilePickerModal(ctx, {
        title: t('studio.connModal.byodPickFolderTitle', { label: meta.label }),
        mode: 'folder',
        initialDir: folderPathInp.value.trim() || undefined,
      })
        .then((res) => {
          if (!isModalOpen()) return
          if (res?.ok && res.path) {
            folderPathInp.value = res.path
            byodCustomFolderInputs.set(driverId, res.path)
            byodPendingInspects.delete(driverId)
            trustBtn.disabled = true
            cmdInp.value = buildByodInstallCommand(driverId, res.path, byodHostPlatform)
          }
        })
        .catch(() => {})
    })

    if (pendingInspect && pendingInspect.result.ok) {
      const inspectBox = document.createElement('div')
      inspectBox.className = 'datanoa-modal-box'
      inspectBox.style.display = 'block'
      inspectBox.textContent = t('studio.connModal.byodInspectedBanner', {
        entry: pendingInspect.result.resolvedEntry,
        sha: pendingInspect.result.sha256,
      })
      byodStatusBanner.appendChild(inspectBox)
    }

    // Action buttons row
    const btnRow = document.createElement('div')
    btnRow.className = 'datanoa-conn-row is-wrap'
    const autoSetupBtn = createButton(
      npmPkg
        ? t('studio.connModal.byodCreateFolderCmd', { npmPkg })
        : t('studio.connModal.byodCreateFolderStarter'),
      'datanoa-btn-primary'
    )
    const copyStarterBtn = createButton(t('studio.connModal.byodStarterAction'))
    const inspectBtn = createButton(t('studio.connModal.byodInspectBtn'))
    const trustBtn = createButton(t('studio.connModal.byodTrustVerifyBtn'))
    trustBtn.disabled = !pendingInspect?.result.ok

    autoSetupBtn.addEventListener('click', () => {
      if (isBusy) return
      const targetDir = folderPathInp.value.trim() || defaultFolder
      setBusy(true)
      setButtonLoading(autoSetupBtn, true, t('studio.connModal.byodCreatingFolder'))
      showNotice(
        'neutral',
        t('studio.connModal.byodCreatingStatus', { label: meta.label, dir: targetDir })
      )
      void ctx
        .requestPlugin<{
          ok: boolean
          dirPath: string
          inspect: DriverInspectResult
          item?: DriverRegistryItem
          wroteCanonicalEntry?: boolean
          installPackage?: string
        }>(
          'drivers.setupLocal',
          {
            driverId,
            localPath: targetDir,
            autoTrust: true,
          },
          { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
        )
        .then(async (res) => {
          if (!isModalOpen()) return
          if (!res?.ok || !res.inspect?.ok || !res.inspect.sha256) {
            showNotice('error', t('studio.connModal.byodSetupFolderFailed'))
            return
          }
          byodCustomFolderInputs.set(driverId, res.dirPath)
          const installCmd = buildByodInstallCommand(driverId, res.dirPath, byodHostPlatform)
          cmdInp.value = installCmd
          if (res.installPackage && res.item?.status !== 'local-verified') {
            copyTextFallback(installCmd)
          }
          if (res.item?.status === 'local-verified') {
            byodPendingInspects.delete(driverId)
            await refreshByodRegistry()
            if (!isModalOpen()) return
            showNotice(
              'success',
              t('studio.connModal.byodVerifiedInDir', {
                label: meta.label,
                dir: res.dirPath,
                sha: res.inspect.sha256.slice(0, 12),
              })
            )
          } else {
            byodPendingInspects.set(driverId, { rawPath: res.dirPath, result: res.inspect })
            await refreshByodRegistry()
            if (!isModalOpen()) return
            showNotice(
              'neutral',
              res.installPackage
                ? t('studio.connModal.byodFolderCreatedCopied', {
                    sha: res.inspect.sha256.slice(0, 12),
                  })
                : t('studio.connModal.byodFolderCreatedReview', {
                    dir: res.dirPath,
                    sha: res.inspect.sha256.slice(0, 12),
                  })
            )
          }
        })
        .catch((err: unknown) => {
          if (!isModalOpen()) return
          showNotice(
            'error',
            t('studio.connModal.byodSetupFailed', {
              message: err instanceof Error ? err.message : String(err),
            })
          )
        })
        .finally(() => {
          setButtonLoading(autoSetupBtn, false)
          setBusy(false)
        })
    })

    copyStarterBtn.addEventListener('click', () => {
      copyTextFallback(getByodStarterTemplate(driverId), copyStarterBtn)
    })

    inspectBtn.addEventListener('click', () => {
      if (isBusy) return
      const targetDir = folderPathInp.value.trim()
      if (!targetDir) {
        showNotice('error', t('studio.connModal.byodEnterFolderFirst'))
        return
      }
      setBusy(true)
      setButtonLoading(inspectBtn, true, t('studio.connModal.byodInspecting'))
      void ctx
        .requestPlugin<DriverInspectResult>('drivers.inspectLocal', {
          driverId,
          localPath: targetDir,
        })
        .catch(async (inspectErr: unknown) => {
          const msg = inspectErr instanceof Error ? inspectErr.message : String(inspectErr)
          if (/not found|does not exist|enoent|no (?:driver )?entry|missing/i.test(msg)) {
            const setupRes = await ctx.requestPlugin<{
              ok: boolean
              dirPath: string
              inspect: DriverInspectResult
            }>('drivers.setupLocal', {
              driverId,
              localPath: targetDir,
              autoTrust: false,
            })
            if (setupRes?.ok && setupRes.inspect?.ok) {
              byodCustomFolderInputs.set(driverId, setupRes.dirPath)
              return setupRes.inspect
            }
          }
          throw inspectErr
        })
        .then((res) => {
          if (!isModalOpen()) return
          if (!res?.ok) {
            showNotice('error', t('studio.connModal.byodInspectFailed'))
            return
          }
          byodPendingInspects.set(driverId, { rawPath: targetDir, result: res })
          syncByodBanner()
          showNotice(
            'neutral',
            t('studio.connModal.byodInspectedNotice', { sha: res.sha256, label: meta.label })
          )
        })
        .catch((err: unknown) => {
          if (!isModalOpen()) return
          showNotice('error', err instanceof Error ? err.message : String(err))
        })
        .finally(() => {
          setButtonLoading(inspectBtn, false)
          setBusy(false)
        })
    })

    trustBtn.addEventListener('click', () => {
      if (isBusy) return
      const pending = byodPendingInspects.get(driverId)
      if (!pending?.result.sha256) return
      setBusy(true)
      setButtonLoading(trustBtn, true, t('studio.connModal.byodVerifying'))
      void ctx
        .requestPlugin('drivers.configureLocal', {
          driverId,
          localPath: pending.rawPath,
          trustedSha256: pending.result.sha256,
        })
        .then(async () => {
          if (!isModalOpen()) return
          byodPendingInspects.delete(driverId)
          await refreshByodRegistry()
          if (!isModalOpen()) return
          showNotice('success', t('studio.connModal.byodVerifiedReady', { label: meta.label }))
        })
        .catch((err: unknown) => {
          if (!isModalOpen()) return
          showNotice('error', err instanceof Error ? err.message : String(err))
        })
        .finally(() => {
          setButtonLoading(trustBtn, false)
          setBusy(false)
        })
    })

    btnRow.appendChild(autoSetupBtn)
    btnRow.appendChild(copyStarterBtn)
    btnRow.appendChild(inspectBtn)
    btnRow.appendChild(trustBtn)

    byodStatusBanner.appendChild(btnRow)
  }

  const byodSection = createCollapsible(t('studio.connModal.byodSection'))
  byodSection.sync(`${BYOD_ENGINES.length}`)
  for (const eng of BYOD_ENGINES) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'datanoa-engine-tile'
    tile.dataset.driver = eng.id
    tile.title = t('studio.connModal.byodEngineItem', { label: eng.label })
    tile.appendChild(createDbLogoSvg(eng.id))
    const tileLabel = document.createElement('span')
    tileLabel.textContent = eng.label
    tile.appendChild(tileLabel)
    tile.addEventListener('click', () => {
      if (isBusy || driver === eng.id) return
      applyDriver(eng.id, true)
    })
    engineTiles.set(eng.id, tile)
    byodEngineGrid.appendChild(tile)
  }
  byodSection.bodyEl.appendChild(byodEngineGrid)
  body.appendChild(byodSection.root)

  const engineCapNote = document.createElement('div')
  engineCapNote.className = 'datanoa-conn-cap-note'
  engineCapNote.setAttribute('role', 'note')
  engineCapNote.dataset.tone = 'info'
  showEl(engineCapNote, false)

  const engineCapHead = document.createElement('div')
  engineCapHead.className = 'datanoa-conn-cap-head'
  const engineCapDot = document.createElement('span')
  engineCapDot.className = 'datanoa-conn-cap-dot'
  engineCapDot.setAttribute('aria-hidden', 'true')
  const engineCapTitle = document.createElement('span')
  engineCapTitle.className = 'datanoa-conn-cap-title'
  engineCapHead.appendChild(engineCapDot)
  engineCapHead.appendChild(engineCapTitle)

  const engineCapDetail = document.createElement('div')
  engineCapDetail.className = 'datanoa-conn-cap-detail'

  engineCapNote.appendChild(engineCapHead)
  engineCapNote.appendChild(engineCapDetail)

  const syncEngineCapNote = (): void => {
    const notice = getDriverCapabilityNotice(driver)
    if (!notice) {
      showEl(engineCapNote, false)
      return
    }
    engineCapNote.dataset.tone = notice.tone
    engineCapTitle.textContent = t(notice.titleKey)
    engineCapDetail.textContent = t(notice.detailKey, notice.detailParams)
    showEl(engineCapNote, true)
  }

  body.appendChild(engineCapNote)
  body.appendChild(byodStatusBanner)
  void refreshByodRegistry()

  // ---- Fields ----
  const nameInp = createInput(t('studio.connModal.placeholderName'))
  const filePathInp = createInput(t('studio.connModal.placeholderSqlitePath'), true)
  const libsqlUrlInp = createInput('libsql://your-db.turso.io', true) // i18n-ignore: sample URI syntax
  const authTokenInp = createInput(t('studio.connModal.placeholderToken'))
  authTokenInp.type = 'password'
  authTokenInp.setAttribute('autocomplete', 'new-password')
  const libsqlDbInp = createInput(t('studio.connModal.libsqlLabelPlaceholder'))
  const d1AccountInp = createInput(t('studio.connModal.d1AccountPlaceholder'), true)
  const d1DatabaseInp = createInput(t('studio.connModal.d1DatabasePlaceholder'), true)
  const d1EndpointInp = createInput(t('studio.connModal.d1OptionsPlaceholder'), true)
  const hostInp = createInput('localhost', true) // i18n-ignore: standard hostname
  const portInp = createInput(t('studio.connModal.fieldPort'), true)
  portInp.inputMode = 'numeric'
  const userInp = createInput(t('common.optional'))
  const passwordInp = createInput(t('common.optional'))
  passwordInp.type = 'password'
  passwordInp.setAttribute('autocomplete', 'new-password')
  const databaseInp = createInput(t('studio.connModal.fieldDatabase'))
  const redisDbSel = document.createElement('select')
  redisDbSel.className = 'datanoa-conn-select'
  for (let i = 0; i <= 15; i++) {
    const opt = document.createElement('option')
    opt.value = String(i)
    opt.textContent = `db${i}`
    redisDbSel.appendChild(opt)
  }
  const chUrlInp = createInput(t('studio.connModal.clickhouseUrlPlaceholder'), true)
  const optionsInp = createInput(t('studio.connModal.optClusterPlaceholder'), true)
  const sslCheck = createCheck(t('studio.connModal.sslCheckLabel'))
  const roCheck = createCheck(t('studio.connModal.readOnlyLabel'))
  roCheck.input.checked = Boolean(editProfile?.readOnly)

  const aiPolicySel = createSelect([
    { value: '', label: t('studio.connModal.aiPolicyAuto') },
    { value: 'allow', label: t('studio.connModal.aiPolicyAllow') },
    { value: 'ask', label: t('studio.connModal.aiPolicyAsk') },
    { value: 'never', label: t('studio.connModal.aiPolicyNever') },
  ])
  aiPolicySel.setAttribute('aria-label', t('studio.connModal.aiPolicyLabel'))
  if (
    editProfile?.aiPolicy === 'allow' ||
    editProfile?.aiPolicy === 'ask' ||
    editProfile?.aiPolicy === 'never'
  ) {
    aiPolicySel.value = editProfile.aiPolicy
  }
  const aiPolicyHint = document.createElement('div')
  aiPolicyHint.className = 'datanoa-conn-hint'
  aiPolicyHint.style.marginTop = '4px'
  const isProdColorTag = (tag: string): boolean => {
    const norm = String(tag || '').trim().toLowerCase()
    return norm === 'prod' || norm === 'production'
  }
  const syncAiPolicyHint = (): void => {
    const isProd = isProdColorTag(colorTag)
    showEl(aiPolicyHint, isProd)
    if (isProd) {
      aiPolicyHint.textContent =
        aiPolicySel.value === 'allow'
          ? t('studio.connModal.aiPolicyProdAllowed')
          : aiPolicySel.value === 'never'
            ? t('studio.connModal.aiPolicyProdBlocked')
            : t('studio.connModal.aiPolicyProdDefault')
    }
  }
  aiPolicySel.addEventListener('change', () => {
    syncStudioSelectTooltip(aiPolicySel, t('studio.connModal.aiPolicyLabel'))
    syncAiPolicyHint()
  })
  const aiPolicyWrap = document.createElement('div')
  aiPolicyWrap.appendChild(aiPolicySel)
  aiPolicyWrap.appendChild(aiPolicyHint)
  const rowAiPolicy = createField(t('studio.connModal.aiPolicyLabel'), aiPolicyWrap, true, aiPolicySel)

  const envPills = document.createElement('div')
  envPills.className = 'datanoa-conn-env-pills'
  const envPillBtns = new Map<ConnectionColorTag, HTMLButtonElement>()
  const syncEnvPills = (): void => {
    envPillBtns.forEach((btn, id) => btn.classList.toggle('active', id === colorTag))
    syncAiPolicyHint()
  }
  for (const tag of CONNECTION_ENV_TAGS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `datanoa-conn-env-pill env-${tag.id}`
    if (tag.id !== 'none') {
      const dot = document.createElement('span')
      dot.className = `datanoa-conn-env-dot env-${tag.id}`
      dot.setAttribute('aria-hidden', 'true')
      btn.appendChild(dot)
    }
    btn.appendChild(document.createTextNode(tag.label))
    btn.addEventListener('click', () => {
      if (isBusy) return
      colorTag = tag.id
      syncEnvPills()
    })
    envPillBtns.set(tag.id, btn)
    envPills.appendChild(btn)
  }

  const fieldsGrid = document.createElement('div')
  fieldsGrid.className = 'datanoa-conn-fields'
  const rowName = createField(t('studio.connModal.fieldConnName'), nameInp, true)
  const envRow = document.createElement('div')
  envRow.className = 'datanoa-conn-row is-wrap'
  envRow.appendChild(envPills)
  envRow.appendChild(roCheck.wrap)
  const rowEnv = createField(t('studio.connModal.envTagLabel'), envRow, true)

  // ---- Folder / Group & Workspace Scope (Phase 5B) ----
  const folderGroupInp = createInput(t('studio.connModal.folderPlaceholder'))
  folderGroupInp.maxLength = 64
  if (editProfile?.folder) folderGroupInp.value = normalizeConnectionFolderKey(editProfile.folder)
  const folderPresetsRow = document.createElement('div')
  folderPresetsRow.className = 'datanoa-conn-row is-wrap'
  folderPresetsRow.style.marginTop = '4px'
  folderPresetsRow.style.gap = '4px'
  folderPresetsRow.style.display = 'none'
  const renderFolderChips = (folders: string[]): void => {
    folderPresetsRow.innerHTML = ''
    const unique = Array.from(
      new Set(folders.map((f) => normalizeConnectionFolderKey(f)).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b))
    if (unique.length === 0) {
      folderPresetsRow.style.display = 'none'
      return
    }
    folderPresetsRow.style.display = 'flex'
    for (const fName of unique) {
      const chip = createButton('')
      chip.title = t('studio.connModal.folderAssignTitle', { folder: fName })
      const ico = document.createElement('span')
      ico.style.display = 'inline-flex'
      ico.style.color = 'var(--info)'
      ico.appendChild(createFolderIconSvg(false, 12))
      const txt = document.createElement('span')
      txt.textContent = fName
      chip.appendChild(ico)
      chip.appendChild(txt)
      chip.addEventListener('click', () => {
        if (isBusy) return
        folderGroupInp.value = fName
      })
      folderPresetsRow.appendChild(chip)
    }
  }
  renderFolderChips([])
  void ctx
    .requestPlugin<ConnectionProfile[]>('connections.list')
    .then((conns) => {
      if (!isModalOpen() || !Array.isArray(conns)) return
      const existingFolders = conns
        .map((c) => (typeof c?.folder === 'string' ? c.folder.trim() : ''))
        .filter(Boolean)
      renderFolderChips(existingFolders)
    })
    .catch(() => {})
  const folderGroupWrap = document.createElement('div')
  folderGroupWrap.appendChild(folderGroupInp)
  folderGroupWrap.appendChild(folderPresetsRow)
  const rowFolderGroup = createField(
    t('studio.connModal.folderLabel'),
    folderGroupWrap,
    true,
    folderGroupInp
  )
  const currentScope = (ctx.currentWorkspaceScope || '').trim()
  const storedScope = (editProfile?.workspaceScope || '').trim()
  const formatScopeFallbackLabel = (rawId: string): string => {
    if (!rawId) return ''
    if (/^folder:[0-9a-f-]+$/i.test(rawId)) return t('studio.connModal.currentOrcaWorkspace')
    return rawId
  }
  const workspaceScopeSel = createSelect([
    { value: '', label: t('studio.connModal.globalWorkspace') },
  ])
  let workspaceScopeInitialized = false
  const populateWorkspaceScopeOptions = (
    items: Array<{
      id: string
      name: string
      branch?: string
      path?: string
      projectFolder?: string
      label: string
      isCurrent: boolean
    }>,
    activeScopeId: string,
    activeScopeLabel: string
  ): void => {
    const prevVal = workspaceScopeInitialized ? workspaceScopeSel.value : storedScope
    workspaceScopeInitialized = true
    workspaceScopeSel.innerHTML = ''
    const globalOpt = document.createElement('option')
    globalOpt.value = ''
    globalOpt.textContent = t('studio.connModal.globalWorkspace')
    if (globalOpt.dataset) {
      globalOpt.dataset.fullTitle = t('studio.connModal.globalWorkspace')
    }
    workspaceScopeSel.appendChild(globalOpt)

    const seenIds = new Set<string>()
    const byProject = new Map<
      string,
      Array<{
        id: string
        name: string
        branch?: string
        path?: string
        projectFolder?: string
        label: string
        isCurrent: boolean
      }>
    >()

    for (const item of items) {
      if (!item?.id || seenIds.has(item.id)) continue
      seenIds.add(item.id)
      if (item.isCurrent) {
        const opt = document.createElement('option')
        opt.value = item.id
        opt.textContent = t('studio.connModal.currentWorkspacePrefix', {
          label: `${item.name}${item.branch ? ` (${item.branch})` : ''}`,
        })
        if (opt.dataset) {
          opt.dataset.subtitle = item.path || ''
          opt.dataset.fullTitle = t('studio.connModal.currentWorkspacePrefix', {
            label: item.label,
          })
          opt.dataset.isCurrent = '1'
        }
        workspaceScopeSel.appendChild(opt)
        continue
      }
      const proj = (item.projectFolder || item.name || t('studio.connModal.workspaceGroupLabel')).trim()
      const list = byProject.get(proj)
      if (list) list.push(item)
      else byProject.set(proj, [item])
    }

    const effCurr = activeScopeId || currentScope
    if (effCurr && !seenIds.has(effCurr)) {
      seenIds.add(effCurr)
      const opt = document.createElement('option')
      opt.value = effCurr
      const lbl = activeScopeLabel || formatScopeFallbackLabel(effCurr)
      opt.textContent = t('studio.connModal.currentWorkspacePrefix', { label: lbl })
      if (opt.dataset) {
        opt.dataset.fullTitle = t('studio.connModal.currentWorkspacePrefix', { label: lbl })
        opt.dataset.isCurrent = '1'
      }
      workspaceScopeSel.appendChild(opt)
    }

    for (const proj of Array.from(byProject.keys()).sort((a, b) => a.localeCompare(b))) {
      const grp = document.createElement('optgroup')
      grp.label = proj
      for (const item of byProject.get(proj) || []) {
        const opt = document.createElement('option')
        opt.value = item.id
        opt.textContent = `${item.name}${item.branch ? ` (${item.branch})` : ''}`
        if (opt.dataset) {
          opt.dataset.subtitle = item.path || ''
          opt.dataset.fullTitle = `[${proj}] ${item.label}`
          opt.dataset.isCurrent = item.isCurrent ? '1' : '0'
        }
        grp.appendChild(opt)
      }
      workspaceScopeSel.appendChild(grp)
    }

    if (storedScope && !seenIds.has(storedScope)) {
      seenIds.add(storedScope)
      const opt = document.createElement('option')
      opt.value = storedScope
      const lbl = formatScopeFallbackLabel(storedScope)
      opt.textContent = t('studio.connModal.pinnedWorkspacePrefix', { label: lbl })
      if (opt.dataset) {
        opt.dataset.fullTitle = t('studio.connModal.pinnedWorkspacePrefix', { label: lbl })
      }
      workspaceScopeSel.appendChild(opt)
    }

    workspaceScopeSel.value = prevVal && seenIds.has(prevVal) ? prevVal : ''
    workspaceScopeSel.dataset.searchAriaLabel = t('studio.connModal.searchWorkspacesAria')
    enhanceStudioCollapsibleSelect(workspaceScopeSel, {
      tooltipPrefix: t('studio.connModal.workspaceScopeField'),
      searchPlaceholder: t('studio.connModal.searchWorkspacesPlaceholder'),
      defaultCollapseNonActiveFolders: true,
      leadingIconType: 'workspace',
    })
  }
  const rowWorkspacePin = createField(
    t('studio.connModal.workspaceScopeLabel'),
    workspaceScopeSel,
    true
  )
  populateWorkspaceScopeOptions([], currentScope, formatScopeFallbackLabel(currentScope))
  if (storedScope) {
    workspaceScopeSel.value = storedScope
    syncStudioSelectTooltip(workspaceScopeSel, t('studio.connModal.workspaceScopeField'))
  }
  void ctx
    .requestPlugin<{
      currentScopeId?: string
      currentScopeLabel?: string
      workspaces?: Array<{
        id: string
        name: string
        branch?: string
        path?: string
        projectFolder?: string
        label: string
        isCurrent: boolean
      }>
    }>('workspace.listScopes')
    .then((res) => {
      if (!isModalOpen()) return
      populateWorkspaceScopeOptions(
        Array.isArray(res?.workspaces) ? res.workspaces : [],
        res?.currentScopeId || currentScope,
        res?.currentScopeLabel || ''
      )
      syncOrgSafetyUi()
    })
    .catch(() => {})

  const deriveStudioSqliteName = (rawPath: string): string => {
    const parts = rawPath.split(/[\\/]/).filter(Boolean)
    const base = parts[parts.length - 1] || 'database.db'
    const parent = parts.length > 1 ? parts[parts.length - 2] : ''
    const stem = base.replace(/\.(?:db|sqlite|sqlite3|db3)$/i, '')
    if (!stem || stem === '.' || stem.startsWith('.')) {
      return parent ? `${parent}/${base}` : base
    }
    return base
  }

  const sqliteFileRowWrap = document.createElement('div')
  sqliteFileRowWrap.className = 'datanoa-conn-row'
  filePathInp.style.flex = '1 1 220px'
  const browseSqliteFileBtn = createButton(t('studio.connModal.browseFileBtn'))
  const detailsCard = document.createElement('div')
  detailsCard.className = 'datanoa-conn-details-card'
  const detailsHead = document.createElement('div')
  detailsHead.className = 'datanoa-conn-details-head'
  const detailsTitle = document.createElement('span')
  detailsTitle.className = 'datanoa-conn-details-title'
  detailsTitle.textContent = t('studio.connModal.detailsSection')
  const detailsSourcePill = document.createElement('span')
  detailsSourcePill.className = 'datanoa-conn-source-pill'
  showEl(detailsSourcePill, false)
  detailsHead.appendChild(detailsTitle)
  detailsHead.appendChild(detailsSourcePill)

  const clearFormSpotlight = (clearSourcePill = true): void => {
    clearSpotlightTimer()
    detailsCard.classList.remove('is-form-spotlight')
    if (clearSourcePill) {
      detailsSourcePill.textContent = ''
      showEl(detailsSourcePill, false)
    }
  }

  const focusFormAfterImport = (opts: {
    sourceLabel?: string
    preferredField?: HTMLElement | null
    collapseDiscovery?: boolean
  }): void => {
    const { sourceLabel = '', preferredField = null, collapseDiscovery = false } = opts
    if (collapseDiscovery) {
      discoveredSearch = ''
      discoverySearchInp.value = ''
      discoveryCollapsed.env = true
      discoveryCollapsed.docker = true
      discoveryCollapsed.sqlite = true
      renderDiscoveredGroups()
    }
    clearFormSpotlight(false)
    if (sourceLabel) {
      detailsSourcePill.textContent = t('studio.connModal.discoveredFilledFrom', { sourceLabel })
      showEl(detailsSourcePill, true)
    }
    let targetEl: HTMLElement | null = preferredField ?? null
    if (!targetEl) {
      if (isStudioFileDbDriver(driver) && !filePathInp.value.trim()) {
        targetEl = filePathInp
      } else if (driver === 'libsql' && !libsqlUrlInp.value.trim()) {
        targetEl = libsqlUrlInp
      } else if (driver === 'd1' && !d1EndpointInp.value.trim()) {
        targetEl = !d1AccountInp.value.trim()
          ? d1AccountInp
          : !d1DatabaseInp.value.trim()
            ? d1DatabaseInp
            : nameInp
      } else if (
        !isStudioFileDbDriver(driver) &&
        driver !== 'libsql' &&
        driver !== 'd1' &&
        !hostInp.value.trim()
      ) {
        targetEl = hostInp
      } else {
        targetEl = nameInp
      }
    }
    const scrollBehavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth'
    const scrollTarget = preferredField ?? detailsCard
    scrollTarget.scrollIntoView?.({
      behavior: scrollBehavior,
      block: preferredField ? 'center' : 'nearest',
    })
    focusElementWithoutScroll(targetEl)
    if (targetEl === nameInp && nameInp.value) {
      nameInp.select?.()
    }
    detailsCard.classList.add('is-form-spotlight')
    spotlightTimer = setTimeout(() => {
      spotlightTimer = null
      detailsCard.classList.remove('is-form-spotlight')
    }, 1400)
  }

  const handlePickLocalSqliteFile = (): void => {
    if (isBusy) return
    const currentDriver: string = driver
    const isDuck = currentDriver === 'duckdb'
    void openStudioFilePickerModal(ctx, {
      title: isDuck ? t('studio.connModal.pickDuckdbTitle') : t('studio.connModal.pickSqliteTitle'),
      mode: 'file',
      initialDir: filePathInp.value.trim() || undefined,
      extensions: isDuck ? ['.duckdb', '.ddb', '.db'] : ['.db', '.sqlite', '.sqlite3', '.db3'],
    })
      .then((res) => {
        if (!isModalOpen()) return
        if (res?.ok && res.path) {
          if (!isStudioFileDbDriver(driver)) {
            applyDriver('sqlite', false)
          }
          filePathInp.value = res.path
          const smartName = deriveStudioSqliteName(res.path)
          if (smartName && (!nameInp.value.trim() || nameInp.value === lastAutoName)) {
            nameInp.value = smartName
            lastAutoName = smartName
          }
          focusFormAfterImport({
            sourceLabel: t('studio.connModal.badgeLocalFile'),
            collapseDiscovery: true,
          })
        }
      })
      .catch(() => {})
  }
  browseSqliteFileBtn.addEventListener('click', handlePickLocalSqliteFile)
  quickBrowseDbBtn.addEventListener('click', handlePickLocalSqliteFile)
  sqliteFileRowWrap.appendChild(filePathInp)
  sqliteFileRowWrap.appendChild(browseSqliteFileBtn)
  const rowFilePath = createField(
    t('studio.connModal.fieldSqlitePath'),
    sqliteFileRowWrap,
    true,
    filePathInp
  )
  const filePathLabel = rowFilePath.querySelector('label')
  const rowLibsqlUrl = createField(t('studio.connModal.fieldTursoUrl'), libsqlUrlInp, true)
  const rowAuthToken = createField(t('studio.connModal.fieldAuthToken'), authTokenInp)
  const rowLibsqlDb = createField(t('studio.connModal.fieldDatabaseLabel'), libsqlDbInp)
  const rowD1Account = createField(t('studio.connModal.fieldD1AccountId'), d1AccountInp)
  const rowD1Database = createField(t('studio.connModal.fieldD1DatabaseId'), d1DatabaseInp)
  const authTokenLabel = rowAuthToken.querySelector('label')
  const rowD1Endpoint = createField(t('studio.connModal.fieldCustomEndpointUrl'), d1EndpointInp, true)
  const rowHost = createField(t('studio.connModal.fieldHost'), hostInp)
  const rowPort = createField(t('studio.connModal.fieldPort'), portInp)
  const rowUser = createField(t('studio.connModal.fieldUser'), userInp)
  const rowPassword = createField(t('studio.connModal.fieldPassword'), passwordInp)
  const rowDatabase = createField(t('studio.connModal.fieldDatabase'), databaseInp)
  const rowRedisDb = createField(t('studio.connModal.fieldRedisDbIndex'), redisDbSel)
  const rowSsl = createField(t('studio.connModal.fieldSecurity'), sslCheck.wrap)
  const rowChUrl = createField(t('studio.connModal.fieldHttpEndpointUrl'), chUrlInp, true)
  const chUrlLabel = rowChUrl.querySelector('label')
  const rowOptions = createField(t('studio.connModal.fieldOptionsCluster'), optionsInp, true)
  for (const row of [
    rowName,
    rowFilePath,
    rowLibsqlUrl,
    rowLibsqlDb,
    rowD1Account,
    rowD1Database,
    rowAuthToken,
    rowD1Endpoint,
    rowHost,
    rowPort,
    rowUser,
    rowPassword,
    rowDatabase,
    rowRedisDb,
    rowSsl,
    rowChUrl,
    rowOptions,
  ]) {
    fieldsGrid.appendChild(row)
  }
  detailsCard.appendChild(detailsHead)
  detailsCard.appendChild(fieldsGrid)
  body.appendChild(detailsCard)

  // ---- Organization & Safety (Collapsible) ----
  const orgSafetySection = createCollapsible(t('studio.connModal.organizationSection'))
  const orgSafetyGrid = document.createElement('div')
  orgSafetyGrid.className = 'datanoa-conn-fields'
  for (const row of [rowFolderGroup, rowWorkspacePin, rowEnv, rowAiPolicy]) {
    orgSafetyGrid.appendChild(row)
  }
  orgSafetySection.bodyEl.appendChild(orgSafetyGrid)
  body.appendChild(orgSafetySection.root)

  const hasNonDefaultOrgSafety = (): boolean =>
    Boolean(
      folderGroupInp.value.trim() ||
        (workspaceScopeSel.value || '').trim() ||
        colorTag !== 'none' ||
        roCheck.input.checked ||
        aiPolicySel.value.trim()
    )

  const syncOrgSafetyUi = (): void => {
    const parts: string[] = []
    if (colorTag !== 'none') {
      parts.push(
        colorTag === 'prod'
          ? t('studio.env.prod')
          : colorTag === 'staging'
            ? t('studio.env.staging')
            : t('studio.env.dev')
      )
    }
    if (roCheck.input.checked) parts.push(t('studio.connModal.badgeReadOnly'))
    const folder = folderGroupInp.value.trim()
    if (folder) parts.push(folder.length > 18 ? `${folder.slice(0, 17)}…` : folder)
    if ((workspaceScopeSel.value || '').trim()) parts.push(t('studio.connModal.badgePinned'))
    const policy = aiPolicySel.value.trim()
    if (policy) parts.push(t('studio.connModal.badgeAiPolicy', { policy }))
    orgSafetySection.sync(parts.length > 0 ? parts.join(' · ') : null)
  }
  folderGroupInp.addEventListener('input', syncOrgSafetyUi)
  workspaceScopeSel.addEventListener('change', syncOrgSafetyUi)
  roCheck.input.addEventListener('change', syncOrgSafetyUi)
  aiPolicySel.addEventListener('change', syncOrgSafetyUi)
  envPillBtns.forEach((btn) => btn.addEventListener('click', syncOrgSafetyUi))
  folderPresetsRow.addEventListener('click', syncOrgSafetyUi)

  // ---- TLS / Custom Certificates (mTLS) ----
  const tlsSection = createCollapsible(t('studio.connModal.tlsSection'))
  const sslModeSel = createSelect([
    { value: 'auto', label: t('studio.connModal.sslModeAuto') },
    { value: 'disable', label: t('studio.connModal.sslModeDisable') },
    { value: 'require', label: t('studio.connModal.sslModeRequire') },
    { value: 'verify-ca', label: t('studio.connModal.sslModeVerifyCa') },
    { value: 'verify-full', label: t('studio.connModal.sslModeVerifyFull') },
    { value: 'strict', label: t('studio.connModal.sslModeStrict') },
  ])
  const sslCaPathInp = createInput('/path/to/ca.pem', true)
  const sslCertPathInp = createInput('/path/to/client-cert.pem', true)
  const sslKeyPathInp = createInput('/path/to/client-key.pem', true)
  const sslKeyPassphraseInp = createInput(t('studio.connModal.placeholderKeyPass'))
  sslKeyPassphraseInp.type = 'password'
  sslKeyPassphraseInp.setAttribute('autocomplete', 'new-password')
  const tlsServernameInp = createInput(t('studio.connModal.placeholderSni'), false)
  tlsServernameInp.dataset.tlsServername = 'true'
  const sslRejectCheck = createCheck(t('studio.connModal.rejectUnauthorized'))
  sslRejectCheck.input.checked =
    editProfile?.sslRejectUnauthorized !== undefined
      ? Boolean(editProfile.sslRejectUnauthorized)
      : editProfile?.sslMode !== 'require'
  const tlsGrid = document.createElement('div')
  tlsGrid.className = 'datanoa-conn-fields'
  tlsGrid.appendChild(createField(t('studio.connModal.fieldSslMode'), sslModeSel))
  tlsGrid.appendChild(
    createField(t('studio.connModal.fieldCertVerification'), sslRejectCheck.wrap)
  )
  tlsGrid.appendChild(createField(t('studio.connModal.fieldTlsServerName'), tlsServernameInp, true))
  tlsGrid.appendChild(createField(t('studio.connModal.fieldCaCertPath'), sslCaPathInp, true))
  tlsGrid.appendChild(createField(t('studio.connModal.fieldClientCertPath'), sslCertPathInp, true))
  tlsGrid.appendChild(createField(t('studio.connModal.fieldClientKeyPath'), sslKeyPathInp, true))
  tlsGrid.appendChild(createField(t('studio.connModal.fieldKeyPassphrase'), sslKeyPassphraseInp, true))
  tlsSection.bodyEl.appendChild(tlsGrid)
  body.appendChild(tlsSection.root)

  // ---- SSH Tunnel (Bastion + Multi-Hop Chain 0..4) ----
  const sshSection = createCollapsible(t('studio.connModal.sshSection'))
  const sshCheck = createCheck(t('studio.connModal.enableSshTunnel'))
  const sshHostInp = createInput('bastion.example.com', true)
  const sshPortInp = createInput('22', true)
  sshPortInp.inputMode = 'numeric'
  sshPortInp.value = '22'
  const sshUserInp = createInput('ubuntu')
  const sshAuthSel = createSelect([
    { value: 'agent', label: t('studio.connModal.authAgent') },
    { value: 'key', label: t('studio.connModal.authKey') },
    { value: 'password', label: t('studio.connModal.authPassword') },
  ])
  const sshKeyPathInp = createInput('~/.ssh/id_ed25519', true)
  const sshPassphraseInp = createInput(t('studio.connModal.placeholderSshPassphrase'))
  sshPassphraseInp.type = 'password'
  sshPassphraseInp.setAttribute('autocomplete', 'new-password')
  const sshPasswordInp = createInput(t('studio.connModal.placeholderSshPassword'))
  sshPasswordInp.type = 'password'
  sshPasswordInp.setAttribute('autocomplete', 'new-password')
  const sshPasswordHint = document.createElement('div')
  sshPasswordHint.className = 'datanoa-conn-hint'
  sshPasswordHint.textContent = t('studio.connModal.sshAdvice')

  interface EditableJumpHopState {
    hopId: string
    host: string
    port: number
    user: string
    authMethod: 'agent' | 'key' | 'password'
    privateKeyPath: string
    hasPassphrase: boolean
    hasPassword: boolean
    passphrase: string
    password: string
  }

  let jumpHops: EditableJumpHopState[] = Array.isArray(editProfile?.sshJumpHosts)
    ? editProfile.sshJumpHosts.slice(0, 4).map((hop, idx) => ({
        hopId: hop.hopId || `hop_${idx + 1}`,
        host: hop.host || '',
        port: typeof hop.port === 'number' && hop.port >= 1 && hop.port <= 65535 ? hop.port : 22,
        user: hop.user || '',
        authMethod:
          hop.authMethod === 'key' || hop.authMethod === 'password' ? hop.authMethod : 'agent',
        privateKeyPath: hop.privateKeyPath || '',
        hasPassphrase: Boolean(hop.hasPassphrase),
        hasPassword: Boolean(hop.hasPassword),
        passphrase: '',
        password: '',
      }))
    : []

  const jumpHopsWrap = document.createElement('div')
  jumpHopsWrap.className = 'datanoa-jump-hops-section'
  const jumpHopsHead = document.createElement('div')
  jumpHopsHead.className = 'datanoa-jump-hops-head'
  const jumpHopsTitle = document.createElement('span')
  jumpHopsTitle.textContent = t('studio.connModal.jumpHostsHeader')
  const addJumpHopBtn = document.createElement('button')
  addJumpHopBtn.type = 'button'
  addJumpHopBtn.className = 'datanoa-btn datanoa-btn-sm'
  addJumpHopBtn.dataset.sshAddHop = 'true'
  addJumpHopBtn.textContent = t('studio.connModal.addJumpHost')
  jumpHopsHead.appendChild(jumpHopsTitle)
  jumpHopsHead.appendChild(addJumpHopBtn)

  const jumpHopsList = document.createElement('div')
  jumpHopsList.className = 'datanoa-jump-hops-list'
  jumpHopsWrap.appendChild(jumpHopsHead)
  jumpHopsWrap.appendChild(jumpHopsList)

  const renderJumpHops = (): void => {
    jumpHopsList.innerHTML = ''
    addJumpHopBtn.disabled = jumpHops.length >= 4
    jumpHops.forEach((hop, idx) => {
      const card = document.createElement('div')
      card.className = 'datanoa-jump-hop-card'
      card.dataset.sshHopRow = String(idx)
      card.dataset.hopId = hop.hopId

      const bar = document.createElement('div')
      bar.className = 'datanoa-jump-hop-bar'
      const barTitle = document.createElement('span')
      barTitle.textContent = t('studio.connModal.jumpHopLabel', { index: idx + 1 })
      const removeBtn = document.createElement('button')
      removeBtn.type = 'button'
      removeBtn.className = 'datanoa-btn datanoa-btn-sm'
      removeBtn.textContent = t('studio.connModal.removeBtn')
      removeBtn.addEventListener('click', () => {
        jumpHops.splice(idx, 1)
        renderJumpHops()
      })
      bar.appendChild(barTitle)
      bar.appendChild(removeBtn)

      const fields = document.createElement('div')
      fields.className = 'datanoa-jump-hop-fields'

      const hInp = createInput('jump.example.com', true) // i18n-ignore: sample hostname
      hInp.dataset.sshHopHost = 'true'
      hInp.value = hop.host
      hInp.addEventListener('input', () => {
        hop.host = hInp.value
        hop.hasPassword = false
        hop.hasPassphrase = false
      })

      const pInp = createInput('22', true)
      pInp.dataset.sshHopPort = 'true'
      pInp.inputMode = 'numeric'
      pInp.value = String(hop.port || 22)
      pInp.addEventListener('input', () => {
        const parsed = Number.parseInt(pInp.value.trim(), 10)
        hop.port = Number.isFinite(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : 22
        hop.hasPassword = false
        hop.hasPassphrase = false
      })

      const uInp = createInput('ubuntu') // i18n-ignore: sample username
      uInp.dataset.sshHopUser = 'true'
      uInp.value = hop.user
      uInp.addEventListener('input', () => {
        hop.user = uInp.value
        hop.hasPassword = false
        hop.hasPassphrase = false
      })

      const aSel = createSelect([
        { value: 'agent', label: t('studio.connModal.authAgentShort') },
        { value: 'key', label: t('studio.connModal.authKeyShort') },
        { value: 'password', label: t('studio.connModal.authPasswordShort') },
      ])
      aSel.value = hop.authMethod
      aSel.addEventListener('change', () => {
        hop.authMethod =
          aSel.value === 'key' || aSel.value === 'password' ? aSel.value : 'agent'
        hop.hasPassword = false
        hop.hasPassphrase = false
        renderJumpHops()
      })

      fields.appendChild(hInp)
      fields.appendChild(pInp)
      fields.appendChild(uInp)
      fields.appendChild(aSel)

      card.appendChild(bar)
      card.appendChild(fields)

      if (hop.authMethod === 'key') {
        const keyInp = createInput('~/.ssh/id_ed25519', true) // i18n-ignore: sample key path
        keyInp.value = hop.privateKeyPath
        keyInp.addEventListener('input', () => {
          hop.privateKeyPath = keyInp.value
          hop.hasPassphrase = false
        })
        const passInp = createInput(
          hop.hasPassphrase
            ? t('studio.connModal.placeholderStoredPassphraseKeep')
            : t('studio.connModal.jumpHopPassPlaceholder')
        )
        passInp.type = 'password'
        passInp.value = hop.passphrase
        passInp.addEventListener('input', () => {
          hop.passphrase = passInp.value
        })
        card.appendChild(keyInp)
        card.appendChild(passInp)
      } else if (hop.authMethod === 'password') {
        const pwInp = createInput(
          hop.hasPassword
            ? t('studio.connModal.placeholderStoredPasswordKeep')
            : t('studio.connModal.jumpHopPwdPlaceholder')
        )
        pwInp.type = 'password'
        pwInp.value = hop.password
        pwInp.addEventListener('input', () => {
          hop.password = pwInp.value
        })
        card.appendChild(pwInp)
      }

      jumpHopsList.appendChild(card)
    })
  }

  addJumpHopBtn.addEventListener('click', () => {
    if (jumpHops.length >= 4) return
    jumpHops.push({
      hopId: `hop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      host: '',
      port: 22,
      user: '',
      authMethod: 'agent',
      privateKeyPath: '',
      hasPassphrase: false,
      hasPassword: false,
      passphrase: '',
      password: '',
    })
    renderJumpHops()
  })
  renderJumpHops()

  const sshGrid = document.createElement('div')
  sshGrid.className = 'datanoa-conn-fields'
  const rowSshEnable = createField(t('studio.connModal.tunnelSubsection'), sshCheck.wrap, true)
  const rowSshHost = createField(t('studio.connModal.fieldBastionHost'), sshHostInp)
  const rowSshPort = createField(t('studio.connModal.fieldSshPort'), sshPortInp)
  const rowSshUser = createField(t('studio.connModal.fieldSshUsername'), sshUserInp)
  const rowSshAuth = createField(t('studio.connModal.fieldAuthMethod'), sshAuthSel)
  const rowSshKey = createField(t('studio.connModal.fieldPrivateKeyPath'), sshKeyPathInp, true)
  const rowSshPassphrase = createField(t('studio.connModal.fieldKeyPassphrase'), sshPassphraseInp, true)
  const rowSshPassword = createField(t('studio.connModal.fieldSshPassword'), sshPasswordInp, true)
  for (const row of [
    rowSshEnable,
    rowSshHost,
    rowSshPort,
    rowSshUser,
    rowSshAuth,
    rowSshKey,
    rowSshPassphrase,
    rowSshPassword,
    sshPasswordHint,
    jumpHopsWrap,
  ]) {
    sshGrid.appendChild(row)
  }
  sshSection.bodyEl.appendChild(sshGrid)
  body.appendChild(sshSection.root)

  const syncTlsUi = (): void => {
    const mode = sslModeSel.value
    const customMode = mode !== 'auto' && mode !== 'disable'
    const hasCert = Boolean(
      sslCaPathInp.value.trim() ||
        sslCertPathInp.value.trim() ||
        sslKeyPathInp.value.trim() ||
        tlsServernameInp.value.trim()
    )
    const hasPassphrase = Boolean(sslKeyPassphraseInp.value) || hadSslKeyPassphrase
    const rejectDisabled = sslRejectCheck.input.checked === false
    tlsSection.sync(
      customMode || hasCert || hasPassphrase || rejectDisabled
        ? t('studio.connModal.mTLSLabel')
        : null
    )
  }
  const reconcileSslCheckWithMode = (): void => {
    const mode = sslModeSel.value
    if (mode === 'disable') sslCheck.input.checked = false
    else if (
      mode === 'require' ||
      mode === 'verify-ca' ||
      mode === 'verify-full' ||
      mode === 'strict'
    ) {
      sslCheck.input.checked = true
    }
  }
  const syncSshUi = (): void => {
    sshSection.sync(sshCheck.input.checked ? t('studio.connModal.sshShort') : null)
    const method = sshAuthSel.value
    showEl(rowSshKey, method === 'key')
    showEl(rowSshPassphrase, method === 'key')
    showEl(rowSshPassword, method === 'password')
    showEl(sshPasswordHint, method === 'password')
    showEl(jumpHopsWrap, sshCheck.input.checked)
  }
  sslCheck.input.addEventListener('change', () => {
    sslModeSel.value = sslCheck.input.checked ? 'auto' : 'disable'
    if (sslCheck.input.checked) {
      sslRejectCheck.input.checked = true
    }
    syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
    syncTlsUi()
  })
  sslModeSel.addEventListener('change', () => {
    sslCheck.input.checked = sslModeSel.value !== 'disable'
    if (sslModeSel.value === 'require') {
      sslRejectCheck.input.checked = false
    } else if (
      sslModeSel.value === 'verify-ca' ||
      sslModeSel.value === 'verify-full' ||
      sslModeSel.value === 'strict'
    ) {
      sslRejectCheck.input.checked = true
    }
    syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
    syncTlsUi()
  })
  sslRejectCheck.input.addEventListener('change', () => {
    if (!sslRejectCheck.input.checked) {
      sslCheck.input.checked = true
      if (
        sslModeSel.value === 'auto' ||
        sslModeSel.value === 'disable' ||
        sslModeSel.value === 'verify-ca' ||
        sslModeSel.value === 'verify-full' ||
        sslModeSel.value === 'strict'
      ) {
        sslModeSel.value = 'require'
        syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
      }
    } else if (sslModeSel.value === 'require') {
      sslModeSel.value = 'auto'
      syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
    }
    syncTlsUi()
  })
  redisDbSel.addEventListener('change', () => {
    syncStudioSelectTooltip(redisDbSel, t('studio.connModal.fieldRedisDbIndex'))
  })
  for (const inp of [
    sslCaPathInp,
    sslCertPathInp,
    sslKeyPathInp,
    sslKeyPassphraseInp,
    tlsServernameInp,
  ]) {
    inp.addEventListener('input', syncTlsUi)
  }
  const invalidateDbStoredSecrets = (): void => {
    hadPassword = false
    hadAuthToken = false
    if (!passwordInp.value && !placeholderPending) {
      passwordInp.placeholder = t('common.optional')
    }
    if (!authTokenInp.value) {
      authTokenInp.placeholder =
        driver === 'd1'
          ? t('studio.connModal.placeholderD1Token')
          : t('studio.connModal.placeholderToken')
    }
  }
  const invalidateSslStoredSecret = (): void => {
    hadSslKeyPassphrase = false
    if (!sslKeyPassphraseInp.value) {
      sslKeyPassphraseInp.placeholder = t('studio.connModal.placeholderKeyPass')
    }
  }
  const invalidateSshStoredSecrets = (): void => {
    hadSshPassphrase = false
    hadSshPassword = false
    if (!sshPassphraseInp.value) {
      sshPassphraseInp.placeholder = t('studio.connModal.placeholderSshPassphrase')
    }
    if (!sshPasswordInp.value) {
      sshPasswordInp.placeholder = t('studio.connModal.placeholderSshPassword')
    }
  }
  const markAutoUriConsumedOnManualEdit = (): void => {
    if (activeAutoDisplayUri && uriInp.value.trim() === activeAutoDisplayUri) {
      if (activeAutoCandidateId) {
        lastParsedCandidateId = activeAutoCandidateId
      } else if (activeAutoRawUri) {
        lastParsedUri = activeAutoRawUri
      }
      lastParsedDisplayUri = activeAutoDisplayUri
    }
  }
  for (const inp of [
    hostInp,
    portInp,
    userInp,
    chUrlInp,
    libsqlUrlInp,
    d1AccountInp,
    d1DatabaseInp,
    d1EndpointInp,
  ]) {
    inp.addEventListener('input', () => {
      invalidateDbStoredSecrets()
      markAutoUriConsumedOnManualEdit()
    })
  }
  databaseInp.addEventListener('input', markAutoUriConsumedOnManualEdit)
  passwordInp.addEventListener('input', markAutoUriConsumedOnManualEdit)
  sslKeyPathInp.addEventListener('input', invalidateSslStoredSecret)
  for (const inp of [sshHostInp, sshPortInp, sshUserInp, sshKeyPathInp]) {
    inp.addEventListener('input', invalidateSshStoredSecrets)
  }
  sshCheck.input.addEventListener('change', syncSshUi)
  sshAuthSel.addEventListener('change', () => {
    invalidateSshStoredSecrets()
    syncStudioSelectTooltip(sshAuthSel, t('studio.connModal.fieldSshAuthMethod'))
    syncSshUi()
  })

  // ---- Footer ----
  const actions = document.createElement('div')
  actions.className = 'datanoa-modal-actions'
  const deleteBtn = createButton(t('studio.connModal.deleteBtn'), 'datanoa-btn-danger')
  deleteBtn.style.marginRight = 'auto'
  const testBtn = createButton(t('studio.connModal.testBtn'))
  const clearBtn = createButton(t('common.clear'))
  clearBtn.title = t('studio.connModal.clearTitle')
  const cancelBtn = createButton(t('common.cancel'), 'datanoa-btn-cancel')
  const saveBtn = createButton(
    isEdit ? t('studio.connModal.updateBtn') : t('studio.connModal.saveAndConnectBtn'),
    'datanoa-btn-primary'
  )
  if (isEdit) actions.appendChild(deleteBtn)
  actions.appendChild(testBtn)
  actions.appendChild(clearBtn)
  actions.appendChild(cancelBtn)
  actions.appendChild(saveBtn)

  const busyControls: Array<HTMLInputElement | HTMLSelectElement | HTMLButtonElement> = [
    uriInp,
    parseBtn,
    quickBrowseDbBtn,
    scanFolderBtn,
    detectBtn,
    browseSqliteFileBtn,
    nameInp,
    filePathInp,
    libsqlUrlInp,
    authTokenInp,
    libsqlDbInp,
    d1AccountInp,
    d1DatabaseInp,
    d1EndpointInp,
    hostInp,
    portInp,
    userInp,
    passwordInp,
    databaseInp,
    redisDbSel,
    chUrlInp,
    optionsInp,
    sslCheck.input,
    roCheck.input,
    aiPolicySel,
    folderGroupInp,
    workspaceScopeSel,
    sslModeSel,
    tlsServernameInp,
    sslCaPathInp,
    sslCertPathInp,
    sslKeyPathInp,
    sslKeyPassphraseInp,
    sslRejectCheck.input,
    sshCheck.input,
    sshHostInp,
    sshPortInp,
    sshUserInp,
    sshAuthSel,
    sshKeyPathInp,
    sshPassphraseInp,
    sshPasswordInp,
    deleteBtn,
    testBtn,
    clearBtn,
    cancelBtn,
    saveBtn,
    byodSection.head,
    orgSafetySection.head,
    tlsSection.head,
    sshSection.head,
    addJumpHopBtn,
    ...Array.from(engineTiles.values()),
    ...Array.from(envPillBtns.values()),
  ]
  const setBusy = (busy: boolean): void => {
    isBusy = busy
    for (const ctrl of busyControls) {
      ctrl.disabled = busy
    }
    addJumpHopBtn.disabled = busy || jumpHops.length >= 4
    jumpHopsList
      .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
        'input, select, button'
      )
      .forEach((ctrl) => {
        ctrl.disabled = busy
      })
    folderPresetsRow.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.disabled = busy
    })
    discoverySearchInp.disabled = busy
    syncStudioSelectTooltip(workspaceScopeSel, t('studio.connModal.workspaceScopeField'))
  }

  // ---- Discovery rendering ----
  const discoverySearchInp = createInput(t('studio.connModal.discoveredSearchPlaceholder'))
  discoverySearchInp.type = 'search'
  discoverySearchInp.setAttribute('aria-label', t('studio.connModal.discoveredSearchAria'))
  discoverySearchInp.classList.add('datanoa-discovery-search')
  const discoveryGroupsWrap = document.createElement('div')
  discoveryGroupsWrap.className = 'datanoa-discovery-groups'

  const compactStudioSource = (raw: string): string => {
    const clean = String(raw || '').trim()
    const parts = clean.split(/[\\/]/).filter(Boolean)
    if (parts.length <= 4) return clean.replace(/\\/g, '/')
    return `.../${parts.slice(-4).join('/')}`
  }

  const resetFormAuthAndTunnels = (): void => {
    hadPassword = false
    hadAuthToken = false
    hadSslKeyPassphrase = false
    hadSshPassphrase = false
    hadSshPassword = false
    lastParsedUri = ''
    lastOracleParsedUrl = ''
    lastParsedPlaceholder = false
    placeholderPending = false
    uriInp.value = ''
    authTokenInp.value = ''
    authTokenInp.placeholder = t('studio.connModal.placeholderToken')
    passwordInp.value = ''
    passwordInp.placeholder = t('common.optional')
    sslModeSel.value = 'auto'
    tlsServernameInp.value = ''
    sslCaPathInp.value = ''
    sslCertPathInp.value = ''
    sslKeyPathInp.value = ''
    sslKeyPassphraseInp.value = ''
    sslKeyPassphraseInp.placeholder = t('studio.connModal.placeholderKeyPass')
    sslRejectCheck.input.checked = true
    sshCheck.input.checked = false
    sshHostInp.value = ''
    sshPortInp.value = '22'
    sshUserInp.value = ''
    sshAuthSel.value = 'agent'
    sshKeyPathInp.value = ''
    sshPassphraseInp.value = ''
    sshPassphraseInp.placeholder = t('studio.connModal.placeholderSshPassphrase')
    sshPasswordInp.value = ''
    sshPasswordInp.placeholder = t('studio.connModal.placeholderSshPassword')
    tlsSection.setExpanded(false)
    sshSection.setExpanded(false)
    syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
    syncStudioSelectTooltip(sshAuthSel, t('studio.connModal.fieldSshAuthMethod'))
    syncSshUi()
  }

  const applyDockerComposeItem = (item: DiscoveredDockerComposeConnection): void => {
    if (!isKnownConnectionDriver(item.driver)) {
      showNotice(
        'error',
        t('studio.connModal.discoveredDockerUnsupported', { driver: String(item.driver) })
      )
      return
    }
    const seq = ++dockerApplySeq
    pendingDockerResolve = null
    resetFormAuthAndTunnels()
    clearActiveAutoUri()
    if (item.url) {
      const maskedUrl = maskUriSecret(item.url)
      uriInp.value = maskedUrl
      activeAutoCandidateId = item.candidateId || null
      activeAutoRawUri = item.candidateId ? null : item.url
      activeAutoDisplayUri = maskedUrl
      const hasUnparsedSecret =
        Boolean(item.candidateId) || (item.password === undefined && maskedUrl !== item.url)
      if (hasUnparsedSecret) {
        lastParsedUri = ''
        lastParsedCandidateId = ''
        lastParsedDisplayUri = ''
      } else {
        lastParsedUri = item.url
        lastParsedCandidateId = ''
        lastParsedDisplayUri = maskedUrl
      }
    } else {
      uriInp.value = ''
    }
    portInp.value = ''
    chUrlInp.value = ''
    applyDriver(item.driver, true)
    nameInp.value = item.name || `${item.project} · ${item.service}`
    lastAutoName = nameInp.value
    if (item.driver === 'libsql') {
      libsqlUrlInp.value = item.url
        ? sanitizeLibsqlFormUrlAndName(item.url).cleanUrl || scrubStudioNetworkFormUrl(item.url)
        : `http://${item.host || '127.0.0.1'}:${item.port || 8080}`
      libsqlDbInp.value = item.database || 'main'
    } else {
      hostInp.value = item.host || '127.0.0.1'
      portInp.value = String(item.port || getStudioEngineMeta(item.driver).defaultPort)
      userInp.value = item.user || ''
      sslCheck.input.checked = Boolean(item.ssl)
      reconcileSslCheckWithMode()
      syncTlsUi()
      if (item.driver === 'redis') {
        redisDbSel.value = String(item.redisDb ?? 0)
        syncStudioSelectTooltip(redisDbSel, t('studio.connModal.fieldRedisDbIndex'))
      } else {
        databaseInp.value = item.database || getStudioEngineMeta(item.driver).defaultDb
      }
      if (item.driver === 'clickhouse') {
        chUrlInp.value = item.url
          ? scrubStudioNetworkFormUrl(item.url)
          : `http://${item.host || '127.0.0.1'}:${item.port || 8123}`
      } else if (isStudioUrlFieldDriver(item.driver)) {
        chUrlInp.value = item.url ? scrubStudioNetworkFormUrl(item.url) : ''
      }
      if (item.password !== undefined) {
        passwordInp.value = item.password
      }
      if (item.passwordFromFile) {
        passwordInp.placeholder = t('studio.connModal.discoveredDockerPasswordRequired', {
          path: item.passwordFromFile,
        })
      }
    }
    if (item.hint) {
      showNotice('warn', item.hint)
    } else {
      showNotice(
        'success',
        t('studio.connModal.discoveredDockerImported', {
          driver: getStudioEngineMeta(item.driver).label,
          name: item.name,
        })
      )
    }
    focusFormAfterImport({
      sourceLabel: 'Docker', // i18n-ignore: Docker brand name
      preferredField: item.passwordFromFile ? passwordInp : null,
      collapseDiscovery: true,
    })

    if (item.candidateId) {
      const candidateId = item.candidateId
      const resolvePromise = ctx
        .requestPlugin<{
          ok: boolean
          parsed?: ParseUriResponse
          password?: string
          authToken?: string
          url?: string
        }>('workspace.resolveDetectedCandidate', { candidateId })
        .then((resolved) => {
          if (seq !== dockerApplySeq || !isModalOpen() || !resolved?.ok) return
          if (resolved.password !== undefined && item.driver !== 'libsql') {
            passwordInp.value = resolved.password
          }
          if (resolved.authToken !== undefined && item.driver === 'libsql') {
            authTokenInp.value = resolved.authToken
          }
          if (resolved.url) {
            if (item.driver === 'libsql') {
              libsqlUrlInp.value =
                sanitizeLibsqlFormUrlAndName(resolved.url).cleanUrl ||
                scrubStudioNetworkFormUrl(resolved.url)
            } else if (isStudioUrlFieldDriver(item.driver)) {
              chUrlInp.value = scrubStudioNetworkFormUrl(resolved.url)
            }
          }
          if (item.url && activeAutoCandidateId === candidateId && activeAutoDisplayUri) {
            lastParsedCandidateId = candidateId
            lastParsedDisplayUri = activeAutoDisplayUri
          }
        })
        .catch(() => {
          // Best-effort secret resolution; Save/Parse URI still falls back to connection.parseUri({ candidateId })
        })
        .finally(() => {
          if (pendingDockerResolve === resolvePromise) {
            pendingDockerResolve = null
          }
        })
      pendingDockerResolve = resolvePromise
    }
  }

  const createDiscoveryGroupCard = (
    groupKey: 'env' | 'docker' | 'sqlite',
    pillText: string,
    pillClass: string,
    titleText: string,
    totalCount: number,
    filteredCount: number,
    hasQuery: boolean,
    emptyText: string,
    buildChips: (listEl: HTMLDivElement) => void
  ): HTMLDivElement => {
    let collapsed: boolean
    if (hasQuery) {
      collapsed = filteredCount === 0
    } else if (typeof discoveryCollapsed[groupKey] === 'boolean') {
      collapsed = discoveryCollapsed[groupKey] === true
    } else if (groupKey === 'sqlite' && driver !== 'sqlite') {
      collapsed = true
    } else {
      collapsed = totalCount > 5
    }

    const group = document.createElement('div')
    group.className = `datanoa-discovery-group${collapsed ? '' : ' is-expanded'}`
    group.dataset.group = groupKey

    const headBtn = document.createElement('button')
    headBtn.type = 'button'
    headBtn.className = 'datanoa-discovery-head'
    const bodyEl = document.createElement('div')
    bodyEl.className = 'datanoa-discovery-body'
    bodyEl.id = `datanoa-discovery-body-${groupKey}`
    headBtn.setAttribute('aria-controls', bodyEl.id)
    headBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true')

    const chev = document.createElement('span')
    chev.className = 'datanoa-discovery-chevron'
    chev.textContent = '\u25b8'
    chev.setAttribute('aria-hidden', 'true')

    const pill = document.createElement('span')
    pill.className = `datanoa-discovery-pill ${pillClass}`
    pill.textContent = pillText

    const titleSpan = document.createElement('span')
    titleSpan.className = 'datanoa-discovery-title'
    titleSpan.textContent = titleText

    const countSpan = document.createElement('span')
    countSpan.className = 'datanoa-discovery-count'
    countSpan.textContent = hasQuery
      ? t('studio.connModal.discoveredCountFiltered', {
          filtered: filteredCount,
          total: totalCount,
        })
      : t('studio.connModal.discoveredCountTotal', { total: totalCount })

    headBtn.appendChild(chev)
    headBtn.appendChild(pill)
    headBtn.appendChild(titleSpan)
    headBtn.appendChild(countSpan)
    headBtn.addEventListener('click', () => {
      if (isBusy) return
      discoveryCollapsed[groupKey] = !collapsed
      renderDiscoveredGroups()
    })

    const listEl = document.createElement('div')
    listEl.className = 'datanoa-conn-chip-list'
    if (filteredCount === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-cell-null'
      empty.textContent = emptyText
      listEl.appendChild(empty)
    } else {
      buildChips(listEl)
    }
    bodyEl.appendChild(listEl)
    showEl(bodyEl, !collapsed)

    group.appendChild(headBtn)
    group.appendChild(bodyEl)
    return group
  }

  const renderDiscoveredGroups = (): void => {
    discoveryGroupsWrap.innerHTML = ''
    const hasEnvs = discoveredEnvs.length > 0
    const hasDocker = discoveredDocker.length > 0
    const hasFiles = discoveredFiles.length > 0
    if (!hasEnvs && !hasDocker && !hasFiles) {
      showEl(discoveredBox, false)
      return
    }
    showEl(discoveredBox, true)

    const q = discoveredSearch.trim().toLowerCase()
    const hasQuery = q.length > 0

    const makeEnvGroup = (): HTMLDivElement | null => {
      if (!hasEnvs) return null
      const filtered = hasQuery
        ? discoveredEnvs.filter((item) =>
            [item.envKey, item.name, item.driver, item.sourceFile, maskUriSecret(item.uri)]
              .join(' ')
              .toLowerCase()
              .includes(q)
          )
        : discoveredEnvs
      return createDiscoveryGroupCard(
        'env',
        '.env', // i18n-ignore: dotenv file extension
        'is-env',
        t('studio.connModal.discoveredEnvTitle'),
        discoveredEnvs.length,
        filtered.length,
        hasQuery,
        t('studio.connModal.discoveredEnvNoneMatch', { query: discoveredSearch }),
        (list) => {
          for (const item of filtered) {
            const chip = document.createElement('button')
            chip.type = 'button'
            chip.className = 'datanoa-conn-chip'
            const masked = maskUriSecret(item.uri)
            chip.title = `${item.sourceFile} (${item.envKey}): ${masked}`
            const top = document.createElement('div')
            top.className = 'datanoa-conn-chip-top'
            const title = document.createElement('span')
            title.className = 'datanoa-conn-chip-title'
            if (isKnownConnectionDriver(item.driver)) title.appendChild(createDbLogoSvg(item.driver))
            const titleText = document.createElement('span')
            titleText.className = 'datanoa-conn-chip-name'
            titleText.textContent = `${item.envKey} (${item.name || item.driver})`
            title.appendChild(titleText)
            const badge = document.createElement('span')
            badge.className = 'datanoa-badge datanoa-badge-neutral'
            badge.textContent = compactStudioSource(item.sourceFile || '.env')
            top.appendChild(title)
            top.appendChild(badge)
            const sub = document.createElement('div')
            sub.className = 'datanoa-conn-chip-sub'
            sub.textContent = masked
            chip.appendChild(top)
            chip.appendChild(sub)
            chip.addEventListener('click', () => {
              if (isBusy) return
              dockerApplySeq++
              pendingDockerResolve = null
              uriInp.value = masked
              activeAutoCandidateId = item.candidateId || null
              activeAutoRawUri = item.candidateId ? null : item.uri
              activeAutoDisplayUri = masked
              if (!nameInp.value.trim()) {
                nameInp.value = item.name || item.envKey
                lastAutoName = nameInp.value
              }
              void parseUri(
                {
                  ...(item.candidateId ? { candidateId: item.candidateId } : { uri: item.uri }),
                  displayUri: masked,
                },
                true,
                { sourceLabel: '.env', collapseDiscovery: true } // i18n-ignore: dotenv file extension
              )
            })
            list.appendChild(chip)
          }
        }
      )
    }

    const makeDockerGroup = (): HTMLDivElement | null => {
      if (!hasDocker) return null
      const filtered = hasQuery
        ? discoveredDocker.filter((item) =>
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
        : discoveredDocker
      return createDiscoveryGroupCard(
        'docker',
        'Docker', // i18n-ignore: Docker brand name
        'is-docker',
        t('studio.connModal.discoveredComposeTitle'),
        discoveredDocker.length,
        filtered.length,
        hasQuery,
        t('studio.connModal.discoveredDockerNoneMatch', { query: discoveredSearch }),
        (list) => {
          for (const item of filtered) {
            const chip = document.createElement('button')
            chip.type = 'button'
            chip.className = 'datanoa-conn-chip'
            chip.title = `${item.name} (${item.driver}) — ${item.host}:${item.port} [${item.status}]`
            const top = document.createElement('div')
            top.className = 'datanoa-conn-chip-top'
            const title = document.createElement('span')
            title.className = 'datanoa-conn-chip-title'
            if (isKnownConnectionDriver(item.driver)) title.appendChild(createDbLogoSvg(item.driver))
            const titleText = document.createElement('span')
            titleText.className = 'datanoa-conn-chip-name'
            titleText.textContent = item.name || `${item.project} · ${item.service}`
            title.appendChild(titleText)

            const badges = document.createElement('span')
            badges.className = 'datanoa-discovery-badges'
            if (item.workspaceMatched) {
              const wsBadge = document.createElement('span')
              wsBadge.className = 'datanoa-badge datanoa-badge-info'
              wsBadge.textContent = t('studio.connModal.badgeWorkspace')
              badges.appendChild(wsBadge)
            } else {
              const otherBadge = document.createElement('span')
              otherBadge.className = 'datanoa-badge datanoa-badge-neutral'
              const isRemoteContext = discoveredDockerIsRemoteContext
              otherBadge.textContent = isRemoteContext
                ? t('studio.connModal.discoveredOtherDockerCtx')
                : t('studio.connModal.discoveredOtherDockerLocal')
              otherBadge.title = isRemoteContext
                ? t('studio.connModal.discoveredOtherDockerCtxDesc')
                : t('studio.connModal.discoveredOtherDockerLocalDesc')
              badges.appendChild(otherBadge)
            }
            const statusBadge = document.createElement('span')
            statusBadge.className = `datanoa-badge ${
              item.status === 'running'
                ? 'datanoa-badge-ok'
                : item.status === 'compose file'
                  ? 'datanoa-badge-neutral'
                  : 'datanoa-badge-danger'
            }`
            statusBadge.textContent =
              item.status === 'compose file'
                ? t('studio.connModal.badgeCompose')
                : item.status || 'live' // i18n-ignore: container runtime state
            badges.appendChild(statusBadge)

            top.appendChild(title)
            top.appendChild(badges)

            const sub = document.createElement('div')
            sub.className = 'datanoa-conn-chip-sub'
            const targetDb = item.driver === 'redis' ? `db${item.redisDb ?? 0}` : item.database || ''
            const userPrefix = item.user ? `${item.user}@` : ''
            sub.textContent = `${userPrefix}${item.host}:${item.port}${targetDb ? `/${targetDb}` : ''} · ${compactStudioSource(item.sourceFile)}`

            chip.appendChild(top)
            chip.appendChild(sub)
            chip.addEventListener('click', () => {
              if (!isBusy) applyDockerComposeItem(item)
            })
            list.appendChild(chip)
          }
        }
      )
    }

    const makeSqliteGroup = (): HTMLDivElement | null => {
      if (!hasFiles) return null
      const filtered = hasQuery
        ? discoveredFiles.filter(
            (f) => f.name.toLowerCase().includes(q) || f.filePath.toLowerCase().includes(q)
          )
        : discoveredFiles
      return createDiscoveryGroupCard(
        'sqlite',
        'SQLite', // i18n-ignore: engine brand name
        'is-sqlite',
        t('studio.connModal.discoveredSqliteTitle'),
        discoveredFiles.length,
        filtered.length,
        hasQuery,
        t('studio.connModal.discoveredSqliteNoneMatch', { query: discoveredSearch }),
        (list) => {
          for (const file of filtered) {
            const chip = document.createElement('button')
            chip.type = 'button'
            chip.className = `datanoa-conn-chip${filePathInp.value.trim() === file.filePath ? ' selected' : ''}`
            chip.title = file.filePath
            const top = document.createElement('div')
            top.className = 'datanoa-conn-chip-top'
            const title = document.createElement('span')
            title.className = 'datanoa-conn-chip-title'
            title.appendChild(createDbLogoSvg('sqlite'))
            const titleText = document.createElement('span')
            titleText.className = 'datanoa-conn-chip-name'
            titleText.textContent = file.name
            title.appendChild(titleText)
            const size = document.createElement('span')
            size.className = 'datanoa-badge datanoa-badge-ok'
            size.textContent = file.sizeLabel || `${file.sizeBytes} B`
            top.appendChild(title)
            top.appendChild(size)
            const sub = document.createElement('div')
            sub.className = 'datanoa-conn-chip-sub'
            sub.textContent = compactStudioSource(file.filePath)
            sub.title = file.filePath
            chip.appendChild(top)
            chip.appendChild(sub)
            chip.addEventListener('click', () => {
              if (isBusy) return
              if (driver !== 'sqlite') {
                applyDriver('sqlite', false)
              }
              filePathInp.value = file.filePath
              if (!nameInp.value.trim() || nameInp.value === lastAutoName) {
                nameInp.value = file.name
                lastAutoName = file.name
              }
              focusFormAfterImport({
                sourceLabel: t('studio.connModal.badgeSqliteFile'),
                collapseDiscovery: true,
              })
            })
            list.appendChild(chip)
          }
        }
      )
    }

    const ordered =
      driver === 'sqlite'
        ? [makeSqliteGroup(), makeEnvGroup(), makeDockerGroup()]
        : [makeEnvGroup(), makeDockerGroup(), makeSqliteGroup()]
    for (const grp of ordered) {
      if (grp) discoveryGroupsWrap.appendChild(grp)
    }
  }

  discoverySearchInp.addEventListener('input', () => {
    discoveredSearch = discoverySearchInp.value
    renderDiscoveredGroups()
  })

  const renderDiscovered = (): void => {
    if (discoveredBox.childElementCount === 0) {
      discoveredBox.appendChild(discoverySearchInp)
      discoveredBox.appendChild(discoveryGroupsWrap)
    }
    discoverySearchInp.value = discoveredSearch
    renderDiscoveredGroups()
  }

  // ---- Driver switching ----
  const syncAuthTokenPlaceholder = (): void => {
    if (hadAuthToken && isEdit) {
      authTokenInp.placeholder = t('studio.connModal.placeholderStoredToken')
      return
    }
    authTokenInp.placeholder =
      driver === 'd1'
        ? t('studio.connModal.placeholderD1Token')
        : t('studio.connModal.placeholderToken')
  }
  const applyDriver = (next: DatabaseDriverType, applyDefaults: boolean): void => {
    const prevDriver = driver
    const prevMeta = getStudioEngineMeta(driver)
    if (applyDefaults && prevDriver !== next) {
      invalidateDbStoredSecrets()
      invalidateSslStoredSecret()
      invalidateSshStoredSecrets()
    }
    driver = next
    const meta = getStudioEngineMeta(next)
    engineTiles.forEach((tile, id) => {
      const isSelected = id === next
      tile.classList.toggle('active', isSelected)
      if (!isSelected && typeof document !== 'undefined' && document.activeElement === tile) {
        tile.blur?.()
      }
    })
    const nextId: string = next
    const isDuckdb = nextId === 'duckdb'
    const isFileDb = isStudioFileDbDriver(nextId)
    const isLibsql = next === 'libsql'
    const isD1 = next === 'd1'
    const isServer = !isFileDb && !isLibsql && !isD1
    const isMongo = next === 'mongodb'
    const isNeo4j = nextId === 'neo4j'
    const isElastic = nextId === 'elasticsearch'
    const hasUrlField = isStudioUrlFieldDriver(nextId)
    const hasOptionsField = isStudioOptionsDriver(nextId)
    showEl(rowFilePath, isFileDb)
    if (filePathLabel) {
      filePathLabel.textContent = isDuckdb
        ? t('studio.connModal.fieldDuckdbPath')
        : t('studio.connModal.fieldSqlitePath')
    }
    filePathInp.placeholder = isDuckdb
      ? t('studio.connModal.duckdbFilePlaceholder')
      : '/path/to/database.db' // i18n-ignore: POSIX file path example
    showEl(rowLibsqlUrl, isLibsql)
    showEl(rowAuthToken, isLibsql || isD1)
    rowAuthToken.classList.toggle('is-full', isD1)
    if (authTokenLabel) {
      authTokenLabel.textContent = isD1
        ? t('studio.connModal.fieldCloudflareApiToken')
        : t('studio.connModal.fieldAuthToken')
    }
    syncAuthTokenPlaceholder()
    showEl(rowLibsqlDb, isLibsql)
    showEl(rowD1Account, isD1)
    showEl(rowD1Database, isD1)
    showEl(rowD1Endpoint, isD1)
    showEl(rowHost, isServer)
    showEl(rowPort, isServer)
    showEl(rowUser, isServer)
    showEl(rowPassword, isServer)
    showEl(rowDatabase, isServer && next !== 'redis')
    showEl(rowRedisDb, next === 'redis')
    showEl(rowSsl, isServer)
    showEl(tlsSection.root, isServer)
    showEl(sshSection.root, isServer)
    showEl(rowChUrl, hasUrlField)
    if (chUrlLabel) {
      chUrlLabel.textContent = isMongo
        ? t('studio.connModal.fieldConnUrlOptSrv')
        : t('studio.connModal.fieldHttpEndpointUrl')
    }
    chUrlInp.placeholder = isMongo
      ? t('studio.connModal.mongoUrlPlaceholder')
      : isElastic
        ? 'https://my-cluster.es.elastic.cloud:443' // i18n-ignore: sample URL syntax
        : isNeo4j
          ? 'neo4j+s://host:7687' // i18n-ignore: sample URL syntax
          : 'http://localhost:8123' // i18n-ignore: localhost sample URL
    showEl(rowOptions, hasOptionsField)
    optionsInp.placeholder =
      nextId === 'snowflake'
        ? t('studio.connModal.snowflakeOptionsPlaceholder')
        : nextId === 'bigquery'
          ? t('studio.connModal.bigqueryOptionsPlaceholder')
          : nextId === 'cassandra'
            ? t('studio.connModal.cassandraOptionsPlaceholder')
            : t('studio.connModal.optClusterExamplePlaceholder')
    databaseInp.placeholder = meta.defaultDb
    userInp.placeholder = meta.defaultUser || t('common.optional')
    if (applyDefaults) {
      if (!hasUrlField || prevDriver !== next) {
        chUrlInp.value = ''
      }
      const curPort = portInp.value.trim()
      if (!curPort || curPort === String(prevMeta.defaultPort)) {
        portInp.value = meta.defaultPort > 0 ? String(meta.defaultPort) : ''
      }
      sslCheck.input.checked = meta.defaultSsl
      sslModeSel.value = 'auto'
      syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldTlsVerifyMode'))
    }
    reconcileSslCheckWithMode()
    syncTlsUi()
    if (isByodConnectionDriver(next)) {
      byodSection.setExpanded(true)
      byodSection.sync(meta.label)
    } else {
      if (isByodConnectionDriver(prevDriver)) {
        byodSection.setExpanded(false)
      }
      byodSection.sync(`${BYOD_ENGINES.length}`)
    }
    syncEngineCapNote()
    syncByodBanner()
    renderDiscovered()
  }

  const clearModalFields = (): void => {
    if (isBusy) return
    dockerApplySeq++
    pendingDockerResolve = null
    parseSeq++
    clearPasteTimer()
    resetFormAuthAndTunnels()
    uriInp.value = ''
    clearActiveAutoUri()
    lastParsedUri = ''
    lastParsedDisplayUri = ''
    lastParsedCandidateId = ''
    nameInp.value = ''
    lastAutoName = ''
    folderGroupInp.value = ''
    workspaceScopeSel.value = ''
    syncStudioSelectTooltip(workspaceScopeSel, t('studio.connModal.workspaceScopeField'))
    colorTag = 'none'
    aiPolicySel.value = ''
    syncStudioSelectTooltip(aiPolicySel, t('studio.connModal.aiPolicyLabel'))
    syncEnvPills()
    roCheck.input.checked = false
    orgSafetySection.setExpanded(false)
    syncOrgSafetyUi()
    clearFormSpotlight(true)
    filePathInp.value = ''
    libsqlUrlInp.value = ''
    libsqlDbInp.value = ''
    d1AccountInp.value = ''
    d1DatabaseInp.value = ''
    d1EndpointInp.value = ''
    hostInp.value = 'localhost'
    portInp.value = ''
    userInp.value = ''
    databaseInp.value = ''
    redisDbSel.value = '0'
    syncStudioSelectTooltip(redisDbSel, t('studio.connModal.fieldRedisDbIndex'))
    chUrlInp.value = ''
    optionsInp.value = ''
    discoveredSearch = ''
    discoverySearchInp.value = ''
    lastScannedFolder = ''
    byodSection.setExpanded(BYOD_ENGINES.some((e) => e.id === driver))
    applyDriver(driver, true)
    showNotice('neutral', t('studio.connModal.formCleared'))
    nameInp.focus?.()
  }

  // ---- Submission ----
  const buildSubmission = (id: string): ConnectionSubmission => {
    const name = nameInp.value.trim()
    const readOnly = roCheck.input.checked
    const sameDriverAsStored = isEdit && editProfile?.driver === driver
    const folderValue = normalizeConnectionFolderKey(folderGroupInp.value).slice(0, 64)
    const scopeValue = (workspaceScopeSel.value || '').trim().slice(0, 260)
    const rawAiPolicy = aiPolicySel.value
    const aiPolicy: ConnectionAiPolicy | undefined =
      rawAiPolicy === 'allow' || rawAiPolicy === 'ask' || rawAiPolicy === 'never'
        ? rawAiPolicy
        : undefined
    const attachFolderScope = <T extends ConnectionProfileInput>(profile: T): T => {
      profile.folder = folderValue
      profile.workspaceScope = scopeValue
      profile.aiPolicy = aiPolicy ?? null
      return profile
    }

    if (isStudioFileDbDriver(driver)) {
      const driverId: string = driver
      const filePath = filePathInp.value.trim()
      const defaultFile = driverId === 'duckdb' ? 'analytics.duckdb' : 'database.db'
      const baseName = filePath.split(/[\\/]/).filter(Boolean).pop() || defaultFile
      return {
        profile: attachFolderScope({
          id,
          name: name || baseName,
          driver,
          database: baseName,
          filePath,
          readOnly,
          colorTag,
        }),
      }
    }

    if (driver === 'd1') {
      const authToken = authTokenInp.value
      const keepStoredToken = sameDriverAsStored && hadAuthToken
      const submission: ConnectionSubmission = {
        profile: attachFolderScope({
          id,
          name: name || d1DatabaseInp.value.trim() || 'Cloudflare D1',
          driver: 'd1',
          database: d1DatabaseInp.value.trim() || 'main',
          d1AccountId: d1AccountInp.value.trim(),
          d1DatabaseId: d1DatabaseInp.value.trim(),
          url: scrubStudioNetworkFormUrl(d1EndpointInp.value) || undefined,
          ssl: true,
          readOnly,
          colorTag,
          hasAuthToken: Boolean(authToken) || keepStoredToken,
        }),
      }
      if (authToken) submission.authToken = authToken
      return submission
    }

    if (driver === 'libsql') {
      const rawUrl = libsqlUrlInp.value.trim()
      const { cleanUrl, defaultName } = sanitizeLibsqlFormUrlAndName(rawUrl)
      const url = cleanUrl || rawUrl
      const authToken = authTokenInp.value
      const keepStoredToken = sameDriverAsStored && hadAuthToken
      const submission: ConnectionSubmission = {
        profile: attachFolderScope({
          id,
          name: name || defaultName,
          driver: 'libsql',
          database: libsqlDbInp.value.trim() || 'turso',
          url,
          ssl: /^(?:https|libsql|wss):\/\//i.test(url) || !/^http:\/\//i.test(url),
          readOnly,
          colorTag,
          hasAuthToken: Boolean(authToken) || keepStoredToken,
        }),
      }
      if (authToken) submission.authToken = authToken
      return submission
    }

    const meta = getStudioEngineMeta(driver)
    const host = hostInp.value.trim() || 'localhost'
    const parsedPort = Number.parseInt(portInp.value.trim(), 10)
    const port =
      Number.isFinite(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
        ? parsedPort
        : meta.defaultPort
    const user = userInp.value.trim()
    const password = passwordInp.value
    const ssl = sslCheck.input.checked
    const keepStoredPassword = sameDriverAsStored && hadPassword

    const profile: ConnectionProfileInput = {
      id,
      name: name || `${driver}@${host}`,
      driver,
      database:
        driver === 'redis'
          ? String(Number.parseInt(redisDbSel.value || '0', 10) || 0)
          : databaseInp.value.trim() || meta.defaultDb,
      host,
      port,
      ssl,
      readOnly,
      colorTag,
      hasPassword: Boolean(password) || keepStoredPassword,
    }
    if (user) profile.user = user
    if (driver === 'redis') {
      const rdb = Number.parseInt(redisDbSel.value || '0', 10)
      profile.redisDb = Number.isFinite(rdb) && rdb >= 0 && rdb <= 15 ? rdb : 0
    }
    if (isStudioOptionsDriver(driver)) {
      const pgOptions = optionsInp.value.trim()
      if (pgOptions) profile.options = pgOptions
    }
    let urlForcedSsl: boolean | null = null
    if (driver === 'mongodb') {
      const mongoUrl = scrubStudioNetworkFormUrl(chUrlInp.value)
      if (mongoUrl) {
        profile.url = mongoUrl
        try {
          const parsedMongo = new URL(mongoUrl)
          if (parsedMongo.hostname) profile.host = parsedMongo.hostname
          if (parsedMongo.port) {
            const mongoPort = Number.parseInt(parsedMongo.port, 10)
            if (Number.isFinite(mongoPort) && mongoPort >= 1 && mongoPort <= 65535) {
              profile.port = mongoPort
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
        } catch {
          // Keep the scrubbed URL string as entered when URL parser fails
        }
      }
    }
    if (driver === 'oracle' && lastOracleParsedUrl) {
      profile.url = scrubStudioNetworkFormUrl(lastOracleParsedUrl)
    }
    const driverId: string = driver
    if (driverId === 'elasticsearch' || driverId === 'neo4j' || driverId === 'custom') {
      const endpointUrl = scrubStudioNetworkFormUrl(chUrlInp.value)
      if (endpointUrl) {
        profile.url = endpointUrl
        try {
          const parsedUrl = new URL(endpointUrl)
          if (parsedUrl.hostname) profile.host = parsedUrl.hostname
          if (parsedUrl.port) {
            const parsedPortNum = Number.parseInt(parsedUrl.port, 10)
            if (Number.isFinite(parsedPortNum) && parsedPortNum >= 1 && parsedPortNum <= 65535) {
              profile.port = parsedPortNum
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
              sslModeSel.value === 'verify-full' ||
              sslModeSel.value === 'verify-ca' ||
              sslModeSel.value === 'strict'
            ) {
              profile.url = endpointUrl.replace(/\+ssc:\/\//i, '+s://')
            }
          } else if (
            parsedUrl.protocol === 'bolt:' ||
            parsedUrl.protocol === 'neo4j:'
          ) {
            if (ssl && sslModeSel.value !== 'disable') {
              const suffix =
                sslModeSel.value === 'require' || !sslRejectCheck.input.checked ? '+ssc' : '+s'
              profile.ssl = true
              urlForcedSsl = true
              profile.url = endpointUrl.replace(/^(bolt|neo4j):\/\//i, (_, fam: string) => `${fam.toLowerCase()}${suffix}://`)
            } else {
              profile.ssl = false
              urlForcedSsl = false
            }
          } else if (parsedUrl.protocol === 'http:') {
            profile.ssl = false
            urlForcedSsl = false
          }
        } catch {
          // Keep the typed URL verbatim when it is not a valid absolute URL
        }
      }
    }
    if (driver === 'clickhouse') {
      const chUrl = scrubStudioNetworkFormUrl(chUrlInp.value)
      if (chUrl) {
        profile.url = chUrl
        try {
          const parsedCh = new URL(chUrl)
          if (parsedCh.hostname) profile.host = parsedCh.hostname
          if (parsedCh.port) {
            const chPort = Number.parseInt(parsedCh.port, 10)
            if (Number.isFinite(chPort) && chPort >= 1 && chPort <= 65535) profile.port = chPort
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
        } catch {
          // Keep the typed URL verbatim when it is not a valid absolute URL
        }
      } else {
        profile.url = `${ssl ? 'https' : 'http'}://${host}:${port}`
      }
    }
    const keepStoredSslPassphrase = sameDriverAsStored && hadSslKeyPassphrase
    const sslKeyPassphrase = sslKeyPassphraseInp.value
    const sslMode = sslModeSel.value
    if (
      sslMode === 'auto' ||
      sslMode === 'disable' ||
      sslMode === 'require' ||
      sslMode === 'verify-ca' ||
      sslMode === 'verify-full' ||
      sslMode === 'strict'
    ) {
      profile.sslMode = sslMode
    }
    if (urlForcedSsl === false) {
      profile.sslMode = 'disable'
    } else if (urlForcedSsl === true && profile.sslMode === 'disable') {
      profile.sslMode = 'auto'
    }
    const sslCaPath = sslCaPathInp.value.trim()
    const sslCertPath = sslCertPathInp.value.trim()
    const sslKeyPath = sslKeyPathInp.value.trim()
    const tlsServername = tlsServernameInp.value.trim()
    profile.sslCaPath = sslCaPath
    profile.sslCertPath = sslCertPath
    profile.sslKeyPath = sslKeyPath
    if (tlsServername) {
      profile.tlsServername = tlsServername
    }
    profile.hasSslKeyPassphrase = Boolean(sslKeyPassphrase) || keepStoredSslPassphrase
    profile.sslRejectUnauthorized = sslRejectCheck.input.checked
    if (
      profile.ssl &&
      profile.sslRejectUnauthorized === false &&
      (profile.sslMode === undefined || profile.sslMode === 'auto')
    ) {
      profile.sslMode = 'require'
    }

    const sshEnabled = sshCheck.input.checked
    profile.sshEnabled = sshEnabled
    let sshPassphrase = ''
    let sshPassword = ''
    const jumpHopSecrets: Record<string, SshJumpHopSecret> = {}
    if (sshEnabled) {
      profile.sshHost = sshHostInp.value.trim()
      const sshPortNum = Number.parseInt(sshPortInp.value.trim(), 10)
      profile.sshPort = Number.isFinite(sshPortNum) && sshPortNum >= 1 && sshPortNum <= 65535 ? sshPortNum : 22
      profile.sshUser = sshUserInp.value.trim()
      const sshAuthMethod = sshAuthSel.value
      if (sshAuthMethod === 'agent' || sshAuthMethod === 'key' || sshAuthMethod === 'password') {
        profile.sshAuthMethod = sshAuthMethod
      }
      if (sshAuthMethod === 'key') {
        const sshKeyPath = sshKeyPathInp.value.trim()
        if (sshKeyPath) profile.sshPrivateKeyPath = sshKeyPath
        sshPassphrase = sshPassphraseInp.value
      }
      if (sshAuthMethod === 'password') sshPassword = sshPasswordInp.value
      profile.hasSshPassphrase =
        Boolean(sshPassphrase) || (sshAuthMethod === 'key' && sameDriverAsStored && hadSshPassphrase)
      profile.hasSshPassword =
        Boolean(sshPassword) || (sshAuthMethod === 'password' && sameDriverAsStored && hadSshPassword)

      if (jumpHops.length > 0) {
        const builtHops: SshJumpHostProfile[] = []
        for (const hop of jumpHops.slice(0, 4)) {
          const hopHost = hop.host.trim()
          const hopUser = hop.user.trim()
          const hopProfile: SshJumpHostProfile = {
            hopId: hop.hopId,
            host: hopHost,
            port: typeof hop.port === 'number' && hop.port >= 1 && hop.port <= 65535 ? hop.port : 22,
            user: hopUser,
            authMethod: hop.authMethod,
            ...(hop.authMethod === 'key' && hop.privateKeyPath.trim()
              ? { privateKeyPath: hop.privateKeyPath.trim() }
              : {}),
            hasPassphrase:
              Boolean(hop.passphrase) || (hop.authMethod === 'key' && hop.hasPassphrase),
            hasPassword:
              Boolean(hop.password) || (hop.authMethod === 'password' && hop.hasPassword),
          }
          builtHops.push(hopProfile)
          const sec: SshJumpHopSecret = {}
          if (hop.authMethod === 'password' && hop.password) {
            sec.password = hop.password
          }
          if (hop.authMethod === 'key' && hop.passphrase) {
            sec.passphrase = hop.passphrase
          }
          if (sec.password || sec.passphrase) {
            jumpHopSecrets[hop.hopId] = sec
          }
        }
        profile.sshJumpHosts = builtHops
      } else {
        profile.sshJumpHosts = []
      }
    }

    const submission: ConnectionSubmission = { profile: attachFolderScope(profile) }
    if (
      !sshEnabled &&
      isEdit &&
      Boolean(editProfile?.sshEnabled || (editProfile?.sshJumpHosts && editProfile.sshJumpHosts.length > 0))
    ) {
      submission.sshExplicitlyDisabled = true
    }
    if (password) submission.password = password
    if (sslKeyPassphrase) submission.sslKeyPassphrase = sslKeyPassphrase
    if (sshPassphrase) submission.sshPassphrase = sshPassphrase
    if (sshPassword) submission.sshPassword = sshPassword
    if (Object.keys(jumpHopSecrets).length > 0) {
      submission.sshJumpHopSecrets = jumpHopSecrets
    }
    return submission
  }

  interface ResolvedUriParseTarget {
    uri?: string
    candidateId?: string
    displayUri: string
  }

  // ---- URI parsing ----
  const parseUri = async (
    targetInput: string | ResolvedUriParseTarget,
    clearMissingSecret = false,
    importOpts?: { sourceLabel?: string; collapseDiscovery?: boolean; skipFocus?: boolean }
  ): Promise<boolean> => {
    clearPasteTimer()
    const target: ResolvedUriParseTarget =
      typeof targetInput === 'string'
        ? { uri: targetInput.trim(), displayUri: targetInput.trim() }
        : {
            ...(targetInput.uri ? { uri: targetInput.uri.trim() } : {}),
            ...(targetInput.candidateId ? { candidateId: targetInput.candidateId.trim() } : {}),
            displayUri: targetInput.displayUri.trim(),
          }
    if (!target.candidateId && !target.uri) return false
    const seq = ++parseSeq
    setButtonLoading(parseBtn, true, t('studio.connModal.parsingUri'))
    try {
      const payload = target.candidateId
        ? { candidateId: target.candidateId }
        : { uri: target.uri, preferredDriver: driver }
      const res = await ctx.requestPlugin<ParseUriResponse>('connection.parseUri', payload)
      if (seq !== parseSeq || !isModalOpen()) return false
      if (!res.ok || !res.profile) {
        showNotice('error', res.error || t('studio.connModal.uriParseError'))
        return false
      }
      const p = res.profile
      const nextDriver: DatabaseDriverType = isKnownConnectionDriver(p.driver) ? p.driver : 'sqlite'
      const prevDriver = driver
      const prevHost = hostInp.value.trim().toLowerCase()
      const prevPort = portInp.value.trim()
      const prevUser = userInp.value.trim()
      const prevUrl = scrubStudioNetworkFormUrl(chUrlInp.value).toLowerCase()
      const prevLibsqlUrl = libsqlUrlInp.value.trim().toLowerCase()
      const prevD1Account = d1AccountInp.value.trim()
      const prevD1Database = d1DatabaseInp.value.trim()
      const prevD1Url = d1EndpointInp.value.trim().toLowerCase()
      const nextHost = String(p.host ?? '').trim().toLowerCase()
      const nextPort = p.port !== undefined && p.port !== null ? String(p.port).trim() : ''
      const nextUser = String(p.user ?? '').trim()
      const nextUrl = scrubStudioNetworkFormUrl(String(p.url ?? '')).toLowerCase()
      const nextLibsqlUrl = String(p.url ?? '').trim().toLowerCase()
      const nextD1Account = String(p.d1AccountId ?? '').trim()
      const nextD1Database = String(p.d1DatabaseId ?? '').trim()
      const nextD1Url = String(p.url ?? '').trim().toLowerCase()
      const targetChanged =
        nextDriver !== prevDriver ||
        (nextDriver === 'libsql'
          ? nextLibsqlUrl !== prevLibsqlUrl
          : nextDriver === 'd1'
            ? nextD1Account !== prevD1Account ||
              nextD1Database !== prevD1Database ||
              nextD1Url !== prevD1Url
            : nextDriver !== 'sqlite' &&
              (nextHost !== prevHost ||
                nextUser !== prevUser ||
                (Boolean(nextPort) && Boolean(prevPort) && nextPort !== prevPort) ||
                (Boolean(nextUrl) && Boolean(prevUrl) && nextUrl !== prevUrl)))

      // A manually parsed URI defines a fresh target: never inherit another target's stored secret
      const dropStored = clearMissingSecret || (isEdit && targetChanged)
      if (dropStored || res.password !== undefined || res.placeholderPassword) hadPassword = false
      if (dropStored || res.authToken !== undefined) hadAuthToken = false
      if (dropStored) {
        invalidateSslStoredSecret()
        invalidateSshStoredSecrets()
      }
      const nextPassword =
        res.password !== undefined
          ? res.password
          : dropStored || res.placeholderPassword
            ? ''
            : passwordInp.value
      const nextAuthToken =
        res.authToken !== undefined ? res.authToken : dropStored ? '' : authTokenInp.value

      filePathInp.value = ''
      libsqlUrlInp.value = ''
      authTokenInp.value = ''
      libsqlDbInp.value = ''
      d1AccountInp.value = ''
      d1DatabaseInp.value = ''
      d1EndpointInp.value = ''
      hostInp.value = 'localhost'
      portInp.value = ''
      userInp.value = ''
      databaseInp.value = ''
      chUrlInp.value = ''
      optionsInp.value = ''
      redisDbSel.value = '0'
      syncStudioSelectTooltip(redisDbSel, t('studio.connModal.fieldRedisDatabaseIndex'))
      passwordInp.value = ''
      applyDriver(nextDriver, true)
      lastOracleParsedUrl =
        nextDriver === 'oracle' && typeof p.url === 'string' && p.url.trim()
          ? scrubStudioNetworkFormUrl(p.url)
          : ''
      if (p.name) nameInp.value = p.name
      if (p.readOnly !== undefined) {
        roCheck.input.checked = Boolean(p.readOnly)
        syncOrgSafetyUi()
      }
      if (isStudioFileDbDriver(nextDriver)) {
        filePathInp.value = p.filePath || ''
      } else if (nextDriver === 'libsql') {
        libsqlUrlInp.value = p.url
          ? sanitizeLibsqlFormUrlAndName(p.url).cleanUrl || scrubStudioNetworkFormUrl(p.url)
          : ''
        libsqlDbInp.value = p.database || ''
        authTokenInp.value = nextAuthToken
      } else if (nextDriver === 'd1') {
        d1AccountInp.value = p.d1AccountId || ''
        d1DatabaseInp.value = p.d1DatabaseId || ''
        d1EndpointInp.value = p.url ? scrubStudioNetworkFormUrl(p.url) : ''
        authTokenInp.value = nextAuthToken
      } else {
        if (p.host) hostInp.value = p.host
        if (p.port) portInp.value = String(p.port)
        if (p.user !== undefined) userInp.value = p.user
        if (p.ssl !== undefined) {
          sslCheck.input.checked = Boolean(p.ssl)
        }
        if (
          p.sslMode === 'auto' ||
          p.sslMode === 'disable' ||
          p.sslMode === 'require' ||
          p.sslMode === 'verify-ca' ||
          p.sslMode === 'verify-full' ||
          p.sslMode === 'strict'
        ) {
          sslModeSel.value = p.sslMode
          syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldTlsVerifyMode'))
        } else if (p.ssl === false) {
          sslModeSel.value = 'disable'
          syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldTlsVerifyMode'))
        } else if (p.ssl && sslModeSel.value === 'disable') {
          sslModeSel.value = 'auto'
          syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldTlsVerifyMode'))
        }
        if (p.sslRejectUnauthorized !== undefined) {
          sslRejectCheck.input.checked = Boolean(p.sslRejectUnauthorized)
        } else if (p.sslMode === 'require') {
          sslRejectCheck.input.checked = false
        } else {
          sslRejectCheck.input.checked = true
        }
        if (p.tlsServername) {
          tlsServernameInp.value = p.tlsServername
        }
        reconcileSslCheckWithMode()
        if (nextDriver === 'redis') {
          redisDbSel.value = String(p.redisDb ?? 0)
          syncStudioSelectTooltip(redisDbSel, t('studio.connModal.fieldRedisDatabaseIndex'))
        } else if (p.database !== undefined) {
          databaseInp.value = p.database
        }
        if (isStudioUrlFieldDriver(nextDriver) && p.url) {
          chUrlInp.value = scrubStudioNetworkFormUrl(p.url)
        }
        if (
          isStudioOptionsDriver(nextDriver) &&
          typeof p.options === 'string' &&
          p.options.trim()
        ) {
          optionsInp.value = p.options.trim()
        }
        passwordInp.value = nextPassword
      }
      authTokenInp.placeholder =
        hadAuthToken && isEdit
          ? t('studio.connModal.placeholderStoredToken')
          : t('studio.connModal.placeholderToken')
      syncAuthTokenPlaceholder()
      const maskedDisplayUri = target.uri ? maskUriSecret(target.uri) : target.displayUri
      if (
        !target.candidateId &&
        target.uri &&
        maskedDisplayUri &&
        uriInp.value.trim() === target.uri
      ) {
        uriInp.value = maskedDisplayUri
      }
      lastParsedUri = target.uri || ''
      lastParsedCandidateId = target.candidateId || ''
      lastParsedDisplayUri = maskedDisplayUri
      lastParsedPlaceholder = Boolean(res.placeholderPassword)
      placeholderPending = lastParsedPlaceholder && !passwordInp.value
      const engineLabelText = getStudioEngineMeta(nextDriver).label
      if (placeholderPending) {
        passwordInp.placeholder = t('studio.connModal.placeholderRequiredPassword')
        showNotice(
          'error',
          t('studio.connModal.uriParsedPasswordPlaceholder', { engine: engineLabelText })
        )
      } else {
        passwordInp.placeholder =
          hadPassword && isEdit
            ? t('studio.connModal.placeholderStoredPassword')
            : t('common.optional')
        showNotice('success', t('studio.connModal.uriParsed', { engine: engineLabelText }))
      }
      syncTlsUi()
      if (!importOpts?.skipFocus || placeholderPending) {
        focusFormAfterImport({
          sourceLabel: importOpts?.sourceLabel || 'URI', // i18n-ignore: standard acronym
          preferredField: placeholderPending ? passwordInp : null,
          collapseDiscovery: importOpts?.collapseDiscovery !== false,
        })
      }
      return true
    } catch (err: unknown) {
      if (seq !== parseSeq || !isModalOpen()) return false
      showNotice(
        'error',
        t('studio.connModal.uriError', {
          message: err instanceof Error ? err.message : String(err),
        })
      )
      return false
    } finally {
      if (seq === parseSeq) {
        setButtonLoading(parseBtn, false)
        if (isBusy) parseBtn.disabled = true
      }
    }
  }

  const ensureUriParsed = async (): Promise<boolean> => {
    if (pendingDockerResolve) {
      await pendingDockerResolve
      if (!isModalOpen()) return false
    }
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
      (target.uri === lastParsedUri ||
        (lastParsedUri && target.displayUri === maskUriSecret(lastParsedUri)) ||
        (lastParsedDisplayUri && target.displayUri === lastParsedDisplayUri))
    ) {
      return true
    }
    return await parseUri(target, false, { skipFocus: true, collapseDiscovery: false })
  }

  const validateRequiredFields = (): boolean => {
    if (isReservedFolderName(folderGroupInp.value)) {
      orgSafetySection.setExpanded(true)
      showNotice('error', t('studio.connModal.validateFolderReserved'))
      folderGroupInp.focus?.()
      return false
    }
    const driverId: string = driver
    if (isStudioFileDbDriver(driverId) && !filePathInp.value.trim()) {
      showNotice(
        'error',
        driverId === 'duckdb'
          ? t('studio.connModal.validateDuckdbPath')
          : t('studio.connModal.validateSqlitePath')
      )
      return false
    }
    if (driver === 'libsql' && !libsqlUrlInp.value.trim()) {
      showNotice('error', t('studio.connModal.validateLibsqlUrl'))
      return false
    }
    if (driver === 'd1') {
      const account = d1AccountInp.value.trim()
      const database = d1DatabaseInp.value.trim()
      const customUrl = d1EndpointInp.value.trim()
      if (!customUrl && (!account || !database)) {
        showNotice('error', t('studio.connModal.validateD1Required'))
        if (!account) d1AccountInp.focus?.()
        else d1DatabaseInp.focus?.()
        return false
      }
    }
    if (
      !isStudioFileDbDriver(driver) &&
      driver !== 'libsql' &&
      driver !== 'd1' &&
      sshCheck.input.checked
    ) {
      const sshHost = sshHostInp.value.trim()
      const sshUser = sshUserInp.value.trim()
      const sshKeyPath = sshKeyPathInp.value.trim()
      const sshPortRaw = sshPortInp.value.trim()
      const sshPortNum = Number.parseInt(sshPortRaw, 10)
      const failSsh = (message: string, focusEl?: HTMLElement): false => {
        sshSection.setExpanded(true)
        showNotice('error', message)
        noticeBox.setAttribute('role', 'alert')
        focusEl?.focus?.()
        return false
      }
      const injected: Array<[string, string, HTMLElement]> = [
        [t('studio.connModal.fieldBastionHost'), sshHost, sshHostInp],
        [t('studio.connModal.fieldSshUsername'), sshUser, sshUserInp],
      ]
      if (sshAuthSel.value === 'key') {
        injected.push([t('studio.connModal.fieldPrivateKeyPath'), sshKeyPath, sshKeyPathInp])
      }
      const bad = injected.filter(([, value]) => value.startsWith('-'))
      if (bad.length > 0) {
        return failSsh(
          t('studio.connModal.validateSshInjection', {
            fields: bad.map(([label]) => label).join(', '),
          }),
          bad[0]?.[2]
        )
      }
      if (!sshHost) {
        return failSsh(t('studio.connModal.validateSshHost'), sshHostInp)
      }
      if (!sshUser) {
        return failSsh(t('studio.connModal.validateSshUser'), sshUserInp)
      }
      if (!/^\d+$/.test(sshPortRaw) || !Number.isFinite(sshPortNum) || sshPortNum < 1 || sshPortNum > 65535) {
        return failSsh(t('studio.connModal.validateSshPort'), sshPortInp)
      }
      if (sshAuthSel.value === 'key' && !sshKeyPath) {
        return failSsh(t('studio.connModal.validateSshKeyPath'), sshKeyPathInp)
      }
      for (let i = 0; i < jumpHops.length; i++) {
        const hop = jumpHops[i]
        const hopLabel = t('studio.connModal.jumpHopLabel', { index: i + 1 })
        const hopHost = hop.host.trim()
        const hopUser = hop.user.trim()
        const hopKey = hop.privateKeyPath.trim()
        if (hopHost.startsWith('-') || hopUser.startsWith('-') || hopKey.startsWith('-')) {
          return failSsh(t('studio.connModal.validateHopVerifyInjection', { hopLabel }))
        }
        if (!hopHost) {
          return failSsh(t('studio.connModal.validateHopHost', { hopLabel }))
        }
        if (!hopUser) {
          return failSsh(t('studio.connModal.validateHopUser', { hopLabel }))
        }
        if (!Number.isFinite(hop.port) || hop.port < 1 || hop.port > 65535) {
          return failSsh(t('studio.connModal.validateHopPort', { hopLabel }))
        }
        if (hop.authMethod === 'key' && !hopKey) {
          return failSsh(t('studio.connModal.validateHopKeyPath', { hopLabel }))
        }
      }
    }
    return true
  }

  const ensurePasswordBeforeSubmit = (): boolean => {
    if (isStudioFileDbDriver(driver) || driver === 'libsql' || driver === 'd1') {
      return true
    }
    const typed = passwordInp.value
    if (placeholderPending && !typed) {
      showNotice('error', t('studio.connModal.validatePasswordPlaceholder'))
      passwordInp.focus?.()
      return false
    }
    const keepStored = isEdit && editProfile?.driver === driver && hadPassword
    if (
      !typed &&
      !keepStored &&
      (driver === 'postgres' || driver === 'cockroachdb') &&
      /\.supabase\.(?:co|com)$/i.test(hostInp.value.trim())
    ) {
      showNotice('error', t('studio.connModal.validateSupabasePassword'))
      passwordInp.focus?.()
      return false
    }
    return true
  }

  // ---- Workspace discovery ----
  const detectWorkspace = async (folderPath: string, manual: boolean): Promise<void> => {
    const seq = ++detectSeq
    const activeBtn = folderPath ? scanFolderBtn : detectBtn
    detectBtnSeq.set(activeBtn, seq)
    setButtonLoading(activeBtn, true, t('studio.connModal.scanningBtn'))
    try {
      const folder = folderPath.trim()
      const [wsRes, folderRes] = await Promise.all([
        ctx.requestPlugin<WorkspaceDetectResponse>(
          'workspace.detectConnections',
          folder ? { folderPath: folder } : {}
        ),
        folder
          ? ctx
              .requestPlugin<{ files?: DiscoveredSqliteFile[] }>('sqlite.scanFolder', {
                folderPath: folder,
              })
              .catch(() => null)
          : Promise.resolve(null),
      ])
      if (seq !== detectSeq || !isModalOpen()) return
      discoveredEnvs = Array.isArray(wsRes?.envConnections) ? wsRes.envConnections : []
      discoveredDocker = Array.isArray(wsRes?.dockerComposeConnections)
        ? wsRes.dockerComposeConnections
        : []
      const wsFiles = Array.isArray(wsRes?.sqliteFiles) ? wsRes.sqliteFiles : []
      const extraFiles = Array.isArray(folderRes?.files) ? folderRes.files : []
      const seen = new Set<string>()
      discoveredFiles = []
      for (const f of [...extraFiles, ...wsFiles]) {
        if (f?.filePath && !seen.has(f.filePath)) {
          seen.add(f.filePath)
          discoveredFiles.push(f)
        }
      }
      const wsDirs = Array.isArray(wsRes?.scannedDirs)
        ? wsRes.scannedDirs.map((d) => String(d || '').trim()).filter(Boolean)
        : []
      const folderScoped = wsRes?.folderScoped ?? Boolean(folder)
      discoveredDockerIsRemoteContext =
        wsRes?.dockerScopeLabel === 'Docker Context' || wsRes?.dockerIsLocal === false
      if (wsDirs.length > 0) {
        discoveryScopeNote.title = wsDirs.join(', ')
        if (folderScoped) {
          const shortName = extractScannedFolderName(wsDirs[0])
          discoveryScopeNote.textContent = t('studio.connModal.discoveredScopeFolder', {
            shortName,
          })
        } else {
          const folderSummary = tp('studio.connModal.discoveredScopeFolderCount', wsDirs.length)
          if (discoveredDockerIsRemoteContext) {
            discoveryScopeNote.textContent = t('studio.connModal.discoveredScopeDockerCtx', {
              folderSummary,
            })
          } else {
            discoveryScopeNote.textContent = t('studio.connModal.discoveredScopeDockerLocal', {
              folderSummary,
            })
          }
        }
      } else {
        discoveryScopeNote.title = ''
      }
      discoveryCollapsed.env = null
      discoveryCollapsed.docker = null
      discoveryCollapsed.sqlite = null
      if (
        manual &&
        discoveredEnvs.length === 0 &&
        discoveredDocker.length === 0 &&
        discoveredFiles.length === 0
      ) {
        showNotice('neutral', t('studio.connModal.discoveredNoneFound'))
      }
    } catch (err: unknown) {
      if (seq !== detectSeq || !isModalOpen()) return
      discoveredEnvs = []
      discoveredDocker = []
      discoveredFiles = []
      discoveredDockerIsRemoteContext = false
      if (manual) {
        showNotice(
          'error',
          t('studio.connModal.discoveryFailed', {
            message: err instanceof Error ? err.message : String(err),
          })
        )
      }
    } finally {
      if (detectBtnSeq.get(activeBtn) === seq) {
        setButtonLoading(activeBtn, false)
        if (isBusy) activeBtn.disabled = true
      }
    }
    if (isModalOpen()) renderDiscovered()
  }

  // ---- Actions ----
  const applySslModeAndRetest = (mode: SslMode, confirmedUnverified = false): void => {
    sslModeSel.value = mode
    sslCheck.input.checked = mode !== 'disable'
    if (mode === 'require') {
      sslRejectCheck.input.checked = !confirmedUnverified
    } else if (mode === 'verify-ca' || mode === 'verify-full' || mode === 'strict') {
      sslRejectCheck.input.checked = true
    }
    syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
    syncTlsUi()
    clearTlsRemedy()
  }

  const showUnverifiedTlsConfirmation = (mode: SslMode, retest: boolean): void => {
    tlsRemedyBox.textContent = ''
    tlsRemedyBox.style.display = 'flex'
    const warn = document.createElement('div')
    warn.className = 'datanoa-conn-hint'
    warn.textContent = t('studio.connModal.tlsUnverifiedWarning', { mode })
    const actionsRow = document.createElement('div')
    actionsRow.className = 'datanoa-tls-remedy-actions'

    const safeBtn = document.createElement('button')
    safeBtn.type = 'button'
    safeBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary'
    safeBtn.dataset.tlsRemedyBtn = 'true'
    safeBtn.textContent = t('studio.connModal.useVerifiedTlsBtn')
    safeBtn.addEventListener('click', () => {
      applySslModeAndRetest('verify-full', false)
      if (retest) void runTest()
    })

    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.className = 'datanoa-btn datanoa-btn-sm'
    confirmBtn.dataset.tlsConfirmUnverified = 'true'
    confirmBtn.textContent = t('studio.connModal.confirmUnverifiedTls', { mode })
    confirmBtn.addEventListener('click', () => {
      applySslModeAndRetest(mode, true)
      if (retest) void runTest()
    })

    actionsRow.appendChild(safeBtn)
    actionsRow.appendChild(confirmBtn)
    tlsRemedyBox.appendChild(warn)
    tlsRemedyBox.appendChild(actionsRow)
  }

  const renderTlsFailureRemedy = (failure: TlsFailure): void => {
    renderSharedTlsFailureRemedy(tlsRemedyBox, failure, {
      displayMode: 'flex',
      hintClass: 'datanoa-conn-hint',
      actionsClass: 'datanoa-tls-remedy-actions',
      buttonClass: 'datanoa-btn datanoa-btn-sm',
      allowAutoSuggestedMode: true,
      onInspectCaCert: (kind) => {
        tlsSection.setExpanded(true)
        if (kind === 'UnknownIssuer') {
          void openStudioFilePickerModal(ctx, {
            title: t('studio.connModal.pickCaCertTitle'),
            mode: 'file',
            initialDir: sslCaPathInp.value.trim() || undefined,
            extensions: ['.pem', '.crt', '.cer', '.der', '.ca'],
          })
            .then((res) => {
              if (!isModalOpen()) return
              if (res?.ok && res.path) {
                sslCaPathInp.value = res.path
                syncTlsUi()
                clearTlsRemedy()
              }
              sslCaPathInp.focus?.()
            })
            .catch(() => {
              sslCaPathInp.focus?.()
            })
          return
        }
        sslCaPathInp.focus?.()
      },
      onInspectClientCert: () => {
        tlsSection.setExpanded(true)
        sslCertPathInp.focus?.()
      },
      onApplySslMode: (mode, retest) => {
        const requiresExplicitConfirm =
          (failure.kind === 'ServerRequiresTls' || failure.kind === 'ServerRefusedStrict') &&
          (mode === 'require' || mode === 'disable')
        if (requiresExplicitConfirm) {
          showUnverifiedTlsConfirmation(mode, retest)
          return
        }
        applySslModeAndRetest(mode, false)
        if (retest) void runTest()
      },
      onSetServerName: (targetHost) => {
        tlsSection.setExpanded(true)
        tlsServernameInp.value = targetHost
        syncTlsUi()
        clearTlsRemedy()
        void runTest()
      },
      onVerifyCaOnly: () => {
        tlsSection.setExpanded(true)
        sslModeSel.value = 'verify-ca'
        syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
        syncTlsUi()
      },
      onInspectTls: () => {
        tlsSection.setExpanded(true)
        sslModeSel.focus?.()
      },
    })
  }

  type ConnectionTestRpcResult = SshRetryableResult

  const executeConnectionTestWithHostKeyRetry = async (
    sub: ConnectionSubmission
  ): Promise<ConnectionTestRpcResult> =>
    runWithSshHostKeyRetry<ConnectionTestRpcResult>({
      connectionId: sub.profile.id,
      panelId: 'studio',
      jumpHosts: sub.profile.sshJumpHosts,
      isActive: isModalOpen,
      runAttempt: (retryCtx) =>
        ctx.requestPlugin<ConnectionTestRpcResult>(
          'connection.test',
          retryCtx?.sshRetryToken ? { ...sub, sshRetryToken: retryCtx.sshRetryToken } : sub,
          {
            timeoutMs: DEFAULT_RPC_TIMEOUT_MS,
          }
        ),
      resolveDecision: async (input) => {
        const r = await ctx.requestPlugin<{
          ok: boolean
          decision: SshHostKeyDecision
          savedPath?: string
          retryToken?: string
        }>('ssh.hostKey.resolve', input)
        return {
          ok: Boolean(r?.ok),
          decision: r?.decision ?? input.decision,
          savedPath: r?.savedPath,
          ...(typeof r?.retryToken === 'string' && r.retryToken ? { retryToken: r.retryToken } : {}),
        }
      },
    })

  const runTest = async (): Promise<void> => {
    if (isBusy) return
    setBusy(true)
    clearTlsRemedy()
    setButtonLoading(testBtn, true, t('studio.connModal.testingStart'))
    const stopTimer = ctx.createElapsedTimer((elapsed) => {
      setButtonLoading(testBtn, true, t('studio.connModal.testingElapsed', { elapsed }))
    })
    try {
      if (!(await ensureUriParsed()) || !isModalOpen()) return
      if (!validateRequiredFields() || !ensurePasswordBeforeSubmit()) return
      showNotice('neutral', t('studio.connModal.testingNotice'))
      const sub = buildSubmission(editId || `conn_test_${Date.now()}`)
      const res = await executeConnectionTestWithHostKeyRetry(sub)
      if (!isModalOpen()) return
      if (res.tlsFailure) {
        renderTlsFailureRemedy(res.tlsFailure)
      }
      showNotice(
        res.ok ? 'success' : 'error',
        res.message ||
          (res.ok
            ? t('studio.connModal.connectionVerified')
            : t('studio.connModal.connectionTestFailed'))
      )
    } catch (err: unknown) {
      if (!isModalOpen()) return
      const maybeTls =
        err && typeof err === 'object' && 'tlsFailure' in err
          ? (err as { tlsFailure?: TlsFailure }).tlsFailure
          : undefined
      if (maybeTls) renderTlsFailureRemedy(maybeTls)
      showNotice(
        'error',
        t('studio.connModal.errorPrefix', {
          message: err instanceof Error ? err.message : String(err),
        })
      )
    } finally {
      stopTimer()
      if (isModalOpen()) {
        setButtonLoading(testBtn, false)
        setBusy(false)
      }
    }
  }

  const runSave = async (): Promise<void> => {
    if (isBusy) return
    setBusy(true)
    clearTlsRemedy()
    let phase = t('studio.connModal.testingPhase')
    setButtonLoading(saveBtn, true, t('studio.connModal.testingStart'))
    const stopTimer = ctx.createElapsedTimer((elapsed) => {
      setButtonLoading(saveBtn, true, t('studio.connModal.testingProgress', { phase, elapsed }))
    })
    let savedId = ''
    try {
      if (!(await ensureUriParsed()) || !isModalOpen()) return
      if (!validateRequiredFields()) return
      const targetId = editId || `conn_${driver}_${Date.now()}`
      if (!ensurePasswordBeforeSubmit()) return
      showNotice('neutral', t('studio.connModal.verifyingAndSaving'))
      const sub = buildSubmission(targetId)
      try {
        const testRes = await executeConnectionTestWithHostKeyRetry(sub)
        if (!isModalOpen()) return
        if (!testRes.ok) {
          if (testRes.tlsFailure) {
            renderTlsFailureRemedy(testRes.tlsFailure)
          }
          showNotice('error', testRes.message || t('studio.connModal.connectionTestFailed'))
          return
        }
      } catch (testErr: unknown) {
        if (!isModalOpen()) return
        const maybeTls =
          testErr && typeof testErr === 'object' && 'tlsFailure' in testErr
            ? (testErr as { tlsFailure?: TlsFailure }).tlsFailure
            : undefined
        if (maybeTls) renderTlsFailureRemedy(maybeTls)
        showNotice(
          'error',
          t('studio.connModal.connectionFailed', {
            message: testErr instanceof Error ? testErr.message : String(testErr),
          })
        )
        return
      }
      phase = t('studio.connModal.savingBtn')
      const res = await ctx.requestPlugin<{ ok: boolean; id: string }>(
        'connection.save',
        sub,
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (!isModalOpen()) return
      if (!res.ok) {
        showNotice('error', t('studio.connModal.failedSave'))
        return
      }
      savedId = res.id || targetId
    } catch (err: unknown) {
      if (!isModalOpen()) return
      showNotice(
        'error',
        t('studio.connModal.errorPrefix', {
          message: err instanceof Error ? err.message : String(err),
        })
      )
    } finally {
      stopTimer()
      if (isModalOpen()) {
        setButtonLoading(saveBtn, false)
        setBusy(false)
      }
    }
    if (!savedId) return
    if (isModalOpen()) closeModalClean()
    ctx.updateStatus(
      t('studio.connModal.connectedStatus', { target: nameInp.value.trim() || savedId })
    )
    await ctx.activateSavedConnection(savedId)
  }

  const runDelete = async (): Promise<void> => {
    if (isBusy || !isEdit) return
    if (!deleteArmed) {
      deleteArmed = true
      deleteBtn.textContent = t('studio.connModal.confirmDeleteBtn')
      if (deleteTimer !== null) clearTimeout(deleteTimer)
      deleteTimer = setTimeout(() => {
        deleteArmed = false
        deleteTimer = null
        if (isModalOpen()) deleteBtn.textContent = t('studio.connModal.deleteBtn')
      }, 4000)
      return
    }
    clearDeleteTimer()
    setBusy(true)
    setButtonLoading(deleteBtn, true, t('studio.connModal.deletingBtn'))
    let deleted = false
    try {
      const res = await ctx.requestPlugin<{ ok: boolean }>('connection.delete', { id: editId })
      if (!res.ok) {
        if (isModalOpen()) showNotice('error', t('studio.connModal.failedDelete'))
        return
      }
      deleted = true
    } catch (err: unknown) {
      if (isModalOpen()) {
        showNotice(
          'error',
          t('studio.connModal.deleteFailed', {
            message: err instanceof Error ? err.message : String(err),
          })
        )
      }
    } finally {
      setButtonLoading(deleteBtn, false)
      setBusy(false)
    }
    if (!deleted) return
    if (isModalOpen()) closeModalClean()
    await ctx.onConnectionDeleted(editId)
  }

  const resolveUriInputForParse = (): ResolvedUriParseTarget => {
    const displayUri = uriInp.value.trim()
    if (activeAutoDisplayUri !== null && displayUri === activeAutoDisplayUri) {
      if (activeAutoCandidateId) {
        return { candidateId: activeAutoCandidateId, displayUri }
      }
      if (activeAutoRawUri) {
        return { uri: activeAutoRawUri, displayUri }
      }
    } else if (
      activeAutoDisplayUri !== null ||
      activeAutoCandidateId !== null ||
      activeAutoRawUri !== null
    ) {
      clearActiveAutoUri()
    }
    if (lastParsedUri && lastParsedDisplayUri && displayUri === lastParsedDisplayUri) {
      return { uri: lastParsedUri, displayUri }
    }
    return { uri: displayUri, displayUri }
  }

  uriInp.addEventListener('input', (e) => {
    const inputType = typeof (e as InputEvent).inputType === 'string' ? (e as InputEvent).inputType : ''
    const isPasteOriginated =
      inputType === 'insertFromPaste' || (inputType === '' && suppressPasteInputCancel)
    if (isPasteOriginated) {
      suppressPasteInputCancel = false
    } else {
      clearPasteTimer()
    }
    clearActiveAutoUri()
  })
  uriInp.addEventListener('paste', (e) => {
    clearPasteTimer()
    clearActiveAutoUri()
    const pasted = e.clipboardData?.getData('text')
    if (pasted && pasted.trim()) {
      const seqAtPaste = parseSeq
      suppressPasteInputCancel = true
      pasteTimer = setTimeout(() => {
        pasteTimer = null
        suppressPasteInputCancel = false
        if (!isModalOpen() || isBusy || seqAtPaste !== parseSeq) return
        const nextVal = uriInp.value.trim() || pasted.trim()
        if (nextVal) void parseUri(nextVal, false)
      }, 0)
    }
  })
  parseBtn.addEventListener('click', () => {
    if (isBusy) return
    const target = resolveUriInputForParse()
    if (!target.candidateId && !target.uri) {
      showNotice('error', t('studio.connModal.pasteUriFirst'))
      return
    }
    void parseUri(target, false)
  })
  uriInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      const target = resolveUriInputForParse()
      if (!isBusy && (target.candidateId || target.uri)) void parseUri(target, false)
    }
  })
  detectBtn.addEventListener('click', () => {
    if (!isBusy) void detectWorkspace('', true)
  })
  nameInp.addEventListener('input', () => {
    lastAutoName = ''
  })
  passwordInp.addEventListener('input', () => {
    dockerApplySeq++
    pendingDockerResolve = null
    placeholderPending = lastParsedPlaceholder && !passwordInp.value
    passwordInp.placeholder = placeholderPending
      ? t('studio.connModal.placeholderRequiredPassword')
      : hadPassword && isEdit
        ? t('studio.connModal.placeholderStoredPassword')
        : t('common.optional')
  })
  authTokenInp.addEventListener('input', () => {
    dockerApplySeq++
    pendingDockerResolve = null
  })
  testBtn.addEventListener('click', () => {
    void runTest()
  })
  clearBtn.addEventListener('click', () => {
    clearModalFields()
  })
  saveBtn.addEventListener('click', () => {
    void runSave()
  })
  deleteBtn.addEventListener('click', () => {
    void runDelete()
  })
  cancelBtn.addEventListener('click', () => {
    if (!isBusy) closeModalClean()
  })

  // ---- Initial population ----
  const hasCustomTls = Boolean(
    editProfile &&
      ((editProfile.sslMode &&
        editProfile.sslMode !== 'auto' &&
        editProfile.sslMode !== 'disable') ||
        editProfile.sslCaPath ||
        editProfile.sslCertPath ||
        editProfile.sslKeyPath ||
        editProfile.tlsServername ||
        editProfile.hasSslKeyPassphrase ||
        editProfile.sslRejectUnauthorized === false)
  )
  const sshEnabledInitially = Boolean(editProfile?.sshEnabled)
  if (editProfile) {
    nameInp.value = editProfile.name || ''
    const meta = getStudioEngineMeta(driver)
    if (isStudioFileDbDriver(driver)) {
      filePathInp.value = editProfile.filePath || editProfile.database || ''
    } else if (driver === 'libsql') {
      libsqlUrlInp.value = editProfile.url
        ? sanitizeLibsqlFormUrlAndName(editProfile.url).cleanUrl ||
          scrubStudioNetworkFormUrl(editProfile.url)
        : ''
      libsqlDbInp.value = editProfile.database || ''
      if (hadAuthToken) authTokenInp.placeholder = t('studio.connModal.placeholderStoredToken')
    } else if (driver === 'd1') {
      d1AccountInp.value = editProfile.d1AccountId || ''
      d1DatabaseInp.value = editProfile.d1DatabaseId || ''
      d1EndpointInp.value = editProfile.url ? scrubStudioNetworkFormUrl(editProfile.url) : ''
      if (hadAuthToken) authTokenInp.placeholder = t('studio.connModal.placeholderStoredToken')
    } else {
      const editHost = editProfile.host || 'localhost'
      hostInp.value = editHost
      portInp.value = String(editProfile.port || meta.defaultPort)
      userInp.value = editProfile.user || ''
      const isCloudAutoSsl =
        editProfile.ssl === undefined &&
        editProfile.sslMode !== 'disable' &&
        (driver === 'cockroachdb' || isCloudDatabaseHost(editHost))
      sslCheck.input.checked =
        editProfile.sslMode === 'disable'
          ? false
          : editProfile.ssl !== undefined
            ? Boolean(editProfile.ssl)
            : isCloudAutoSsl
      if (driver === 'redis') {
        redisDbSel.value = String(editProfile.redisDb ?? 0)
      } else {
        databaseInp.value = editProfile.database || ''
      }
      if (isStudioUrlFieldDriver(driver)) {
        chUrlInp.value = editProfile.url ? scrubStudioNetworkFormUrl(editProfile.url) : ''
      }
      if (typeof editProfile.options === 'string') optionsInp.value = editProfile.options
      if (hadPassword) passwordInp.placeholder = t('studio.connModal.placeholderStoredPassword')
      sslModeSel.value = editProfile.sslMode || 'auto'
      tlsServernameInp.value = editProfile.tlsServername || ''
      sslCaPathInp.value = editProfile.sslCaPath || ''
      sslCertPathInp.value = editProfile.sslCertPath || ''
      sslKeyPathInp.value = editProfile.sslKeyPath || ''
      if (editProfile.hasSslKeyPassphrase) {
        sslKeyPassphraseInp.placeholder = t('studio.connModal.placeholderStoredKeep')
      }
      sslRejectCheck.input.checked =
        editProfile.sslRejectUnauthorized !== undefined
          ? Boolean(editProfile.sslRejectUnauthorized)
          : editProfile.sslMode !== 'require'
      sshCheck.input.checked = sshEnabledInitially
      sshHostInp.value = editProfile.sshHost || ''
      sshPortInp.value = String(editProfile.sshPort || 22)
      sshUserInp.value = editProfile.sshUser || ''
      sshAuthSel.value = editProfile.sshAuthMethod || 'agent'
      sshKeyPathInp.value = editProfile.sshPrivateKeyPath || ''
      if (editProfile.hasSshPassphrase) {
        sshPassphraseInp.placeholder = t('studio.connModal.placeholderStoredKeep')
      }
      if (editProfile.hasSshPassword) {
        sshPasswordInp.placeholder = t('studio.connModal.placeholderStoredKeep')
      }
    }
    applyDriver(driver, false)
  } else {
    hostInp.value = 'localhost'
    applyDriver(driver, true)
  }
  orgSafetySection.setExpanded(hasNonDefaultOrgSafety() || options?.focusSection === 'ai')
  tlsSection.setExpanded(hasCustomTls || options?.focusSection === 'tls')
  sshSection.setExpanded(sshEnabledInitially)
  syncOrgSafetyUi()
  syncTlsUi()
  syncSshUi()
  syncEnvPills()
  syncStudioSelectTooltip(redisDbSel, t('studio.connModal.fieldRedisDbIndex'))
  syncStudioSelectTooltip(sslModeSel, t('studio.connModal.fieldSslMode'))
  syncStudioSelectTooltip(sshAuthSel, t('studio.connModal.fieldSshAuthMethod'))
  syncStudioSelectTooltip(aiPolicySel, t('studio.connModal.aiPolicyLabel'))

  modal.appendChild(head)
  modal.appendChild(noticeBox)
  modal.appendChild(tlsRemedyBox)
  modal.appendChild(body)
  modal.appendChild(actions)
  backdropRef = ctx.mountModal(modal, () => {
    if (isBusy) return false
    clearDeleteTimer()
    clearSpotlightTimer()
    clearPasteTimer()
    pendingDockerResolve = null
    lastParsedUri = ''
    clearActiveAutoUri()
    closeActiveStudioCollapsibleDropdown()
    return true
  })
  if (!backdropRef) return
  if (options?.focusSection === 'tls') {
    tlsSection.root.scrollIntoView?.({ block: 'center' })
    sslModeSel.focus?.()
  } else if (options?.focusSection === 'ai') {
    rowAiPolicy.scrollIntoView?.({ block: 'center' })
    aiPolicySel.focus?.()
  } else if (isEdit) {
    nameInp.focus?.()
    nameInp.select?.()
  } else {
    uriInp.focus?.()
  }
}
