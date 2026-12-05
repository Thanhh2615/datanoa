// src/editor/document-meta.ts
// Document metadata header parsing/serialization, persisted view state, and initial host theme detection.

import {
  sanitizeJsonPayload,
  type ConnectionProfile,
  type QueryResult,
  type SchemaObject,
  type SchemaObjectKind,
  type SshJumpHostProfile,
  type StudioViewMode,
  type TableBrowseResult,
} from '../protocol.js'
import {
  containsSensitiveSqlText,
  scrubConnectionNameForStorage,
  scrubLibsqlUrl,
  scrubSensitiveText,
} from '../shared-sql-safety.js'
import { normalizeFolderOrder } from '../shared-connection-order.js'
import { isValidStudioDocumentUuid } from '../studio-document-key.js'
import type { PersistedConsoleTabsState } from './console-tabs.js'

export { extractDatanoaDocumentKey, isValidStudioDocumentUuid } from '../studio-document-key.js'

export interface DocumentSessionLike {
  value?: unknown
  readOnly?: boolean
  change?: (next: string) => void
  onReplace?: (handler: (next: unknown) => void) => { dispose(): void } | void
  dispose?: () => void
}

export interface ParsedDatanoaDocument {
  metadataLines: string[]
  cleanSql: string
  connectionId?: string
  studioId?: string
  docPath?: string
  table?: string
  schema?: string
  viewMode?: StudioViewMode
}

export function isValidStudioViewMode(value: unknown): value is StudioViewMode {
  return (
    value === 'split' ||
    value === 'grid' ||
    value === 'sql' ||
    value === 'inspector' ||
    value === 'er'
  )
}

export function stripDatanoaViewModeHeader(metadataLines: readonly string[]): string[] {
  return metadataLines.filter((line) => !/^--\s*datanoa:\s*viewMode=/i.test(line))
}

export interface TableColumnConfig {
  hidden: string[]
  pinned: string[]
}

export interface StudioPersistedViewState {
  updatedAt?: number
  activeViewMode?: StudioViewMode
  activeConnectionId?: string | null
  activeTable?: string | null
  activeSchema?: string
  selectedSchema?: string
  selectedSchemaByConn?: Record<string, string>
  selectedSchemaUpdatedAtByConn?: Record<string, number>
  currentPage?: number
  pageSize?: number
  activeWhereClause?: string
  activeOrderByClause?: string
  clientFilter?: string
  filterQuery?: string
  isTransposed?: boolean
  gridViewLayout?: 'rail' | 'toolbar'
  sidebarCollapsed?: boolean
  customSqlPanePx?: number | null
  sqlDraft?: string
  consoleTabs?: PersistedConsoleTabsState
  columnConfigByTable?: Record<string, TableColumnConfig>
  scrollState?: {
    sidebarTop?: number
    gridTop?: number
    gridLeft?: number
  }
}

export const STUDIO_VIEW_STATE_STORAGE_KEY = 'datanoa.studioViewState'
export const STUDIO_VIEW_STATES_BY_CONN_STORAGE_KEY = 'datanoa.studioViewStatesByConn'
export const STUDIO_WARM_CACHE_STORAGE_KEY = 'datanoa.studioWarmCache'
export const STUDIO_WARM_CACHES_BY_CONN_STORAGE_KEY = 'datanoa.studioWarmCachesByConn'
const MAX_SCOPED_LOCAL_STUDIO_ENTRIES = 25

export interface StudioWarmCacheSnapshot {
  updatedAt: number
  connections?: ConnectionProfile[]
  folderOrder?: string[]
  activeConnectionId?: string | null
  activeTable?: string | null
  activeSchema?: string
  activeObjectKind?: SchemaObjectKind | null
  activeReadOnlyObject?: SchemaObject | null
  availableSchemas?: string[]
  defaultSchema?: string
  selectedSchema?: string
  selectedSchemaByConn?: Record<string, string>
  availableSchemasByConn?: Record<string, string[]>
  defaultSchemaByConn?: Record<string, string>
  schemaObjectsByKey?: Record<string, SchemaObject[]>
  isShowingSqlResult?: boolean
  whereClause?: string
  orderByClause?: string
  page?: number
  pageSize?: number
  schemaMap?: Record<string, string[]> | null
  schemaObjects?: SchemaObject[] | null
  pageData?: TableBrowseResult | null
  lastSqlResult?: QueryResult | null
}

export function parseDatanoaDocument(docText: string): ParsedDatanoaDocument {
  const lines = docText.split('\n')
  const metadataLines: string[] = []
  let connectionId: string | undefined
  let studioId: string | undefined
  let docPath: string | undefined
  let table: string | undefined
  let schema: string | undefined
  let viewMode: StudioViewMode | undefined

  let i = 0
  while (i < lines.length) {
    const rawLine = lines[i].replace(/\r$/, '')
    const match = /^--\s*datanoa:\s*(.+)$/i.exec(rawLine)
    if (!match) break

    metadataLines.push(rawLine)
    const pairs = match[1].trim()
    const kv = /^([A-Za-z0-9_]+)=(.*)$/.exec(pairs)
    if (kv) {
      const key = kv[1].toLowerCase()
      const val = kv[2].trim()
      if (key === 'connectionid' && val) connectionId = val
      else if (key === 'studioid' && isValidStudioDocumentUuid(val)) studioId = val
      else if (key === 'docpath' && val) docPath = val
      else if (key === 'table' && val) table = val
      else if (key === 'schema' && val) schema = val
      else if (key === 'viewmode' && isValidStudioViewMode(val)) viewMode = val
    }
    i++
  }

  const cleanSql = lines.slice(i).join('\n')
  return {
    metadataLines,
    cleanSql,
    connectionId,
    ...(studioId ? { studioId } : {}),
    ...(docPath ? { docPath } : {}),
    table,
    schema,
    ...(viewMode ? { viewMode } : {}),
  }
}

export function composeDatanoaDocument(
  metadataLines: readonly string[],
  visibleSql: string
): string {
  if (metadataLines.length === 0) {
    return visibleSql
  }
  return `${metadataLines.join('\n')}\n${visibleSql}`
}

export function upsertDatanoaMetadataHeader(
  metadataLines: string[],
  key: 'connectionId' | 'table' | 'schema',
  value: string
): void {
  const safeValue = String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
  const prefix = `-- datanoa: ${key}=`
  const idx = metadataLines.findIndex((line) =>
    line.toLowerCase().startsWith(prefix.toLowerCase())
  )
  const nextLine = `${prefix}${safeValue}`
  if (idx >= 0) {
    metadataLines[idx] = nextLine
  } else {
    metadataLines.push(nextLine)
  }
}

export function removeDatanoaMetadataHeader(
  metadataLines: string[],
  key: 'connectionId' | 'table' | 'schema'
): boolean {
  const prefix = `-- datanoa: ${key}=`.toLowerCase()
  let removed = false
  for (let i = metadataLines.length - 1; i >= 0; i--) {
    if (metadataLines[i].trim().toLowerCase().startsWith(prefix)) {
      metadataLines.splice(i, 1)
      removed = true
    }
  }
  return removed
}

const FORBIDDEN_RECORD_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
])

export function sanitizeStringRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw)) {
    if (
      typeof k === 'string' &&
      k.length > 0 &&
      !FORBIDDEN_RECORD_KEYS.has(k) &&
      typeof v === 'string'
    ) {
      const trimmed = v.trim()
      if (trimmed.length > 0) {
        out[k] = trimmed
      }
    }
  }
  return out
}

export function sanitizeNumberRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw)) {
    if (
      typeof k === 'string' &&
      k.length > 0 &&
      !FORBIDDEN_RECORD_KEYS.has(k) &&
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= 0
    ) {
      out[k] = v
    }
  }
  return out
}

export function sanitizeStringArrayRecord(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k.length > 0 && !FORBIDDEN_RECORD_KEYS.has(k) && Array.isArray(v)) {
      out[k] = Array.from(
        new Set(v.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean))
      )
    }
  }
  return out
}

function normalizeLocalScopeKey(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 128 || FORBIDDEN_RECORD_KEYS.has(trimmed)) return ''
  return trimmed
}

export function readLocalStudioViewState(scopeKey?: string): StudioPersistedViewState | null {
  if (typeof window === 'undefined') return null
  const cleanScope = normalizeLocalScopeKey(scopeKey)
  try {
    if (cleanScope) {
      const rawMap = window.localStorage?.getItem(STUDIO_VIEW_STATES_BY_CONN_STORAGE_KEY)
      if (rawMap) {
        const parsedMap = JSON.parse(rawMap) as Record<string, StudioPersistedViewState>
        if (
          parsedMap &&
          typeof parsedMap === 'object' &&
          !Array.isArray(parsedMap) &&
          Object.prototype.hasOwnProperty.call(parsedMap, cleanScope)
        ) {
          const entry = parsedMap[cleanScope]
          if (entry && typeof entry === 'object') return entry
        }
      }
      // Safe migration fallback: use legacy singleton only if it belonged to this exact connection.
      const legacyRaw = window.localStorage?.getItem(STUDIO_VIEW_STATE_STORAGE_KEY)
      if (!legacyRaw) return null
      const legacyParsed = JSON.parse(legacyRaw) as StudioPersistedViewState
      if (
        legacyParsed &&
        typeof legacyParsed === 'object' &&
        legacyParsed.activeConnectionId === cleanScope
      ) {
        return legacyParsed
      }
      return null
    }
    const raw = window.localStorage?.getItem(STUDIO_VIEW_STATE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StudioPersistedViewState
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function containsSensitiveSqlLiteral(sql: string): boolean {
  return containsSensitiveSqlText(sql)
}

export function scrubSensitiveStringForLocalStorage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  return scrubSensitiveText(trimmed, {
    stripOpaqueFragment: true,
    stripAllFragments: false,
  })
}

function scrubWarmConnectionFieldForLocalStorage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  return scrubSensitiveText(trimmed, {
    stripOpaqueFragment: true,
    stripAllFragments: false,
  })
}

function sanitizeStudioSnapshotForLocalStorage(
  snapshot: StudioPersistedViewState
): StudioPersistedViewState {
  const safe: StudioPersistedViewState = { ...snapshot }
  if (safe.selectedSchemaByConn !== undefined) {
    safe.selectedSchemaByConn = sanitizeStringRecord(safe.selectedSchemaByConn)
  }
  if (safe.selectedSchemaUpdatedAtByConn !== undefined) {
    safe.selectedSchemaUpdatedAtByConn = sanitizeNumberRecord(safe.selectedSchemaUpdatedAtByConn)
  }
  if (typeof safe.activeWhereClause === 'string' && containsSensitiveSqlLiteral(safe.activeWhereClause)) {
    safe.activeWhereClause = ''
  }
  if (
    typeof safe.activeOrderByClause === 'string' &&
    containsSensitiveSqlLiteral(safe.activeOrderByClause)
  ) {
    safe.activeOrderByClause = ''
  }
  if (typeof safe.clientFilter === 'string' && containsSensitiveSqlLiteral(safe.clientFilter)) {
    safe.clientFilter = ''
  }
  if (typeof safe.sqlDraft === 'string' && containsSensitiveSqlLiteral(safe.sqlDraft)) {
    delete safe.sqlDraft
  }
  if (safe.consoleTabs && Array.isArray(safe.consoleTabs.tabs)) {
    safe.consoleTabs = {
      ...safe.consoleTabs,
      tabs: safe.consoleTabs.tabs.map((tab) =>
        tab && typeof tab.sql === 'string' && containsSensitiveSqlLiteral(tab.sql)
          ? { ...tab, sql: '' }
          : tab
      ),
    }
  }
  return sanitizeJsonPayload(safe) as StudioPersistedViewState
}

export function writeStudioViewStateSnapshot(
  snapshot: StudioPersistedViewState,
  scopeKey?: string
): void {
  if (typeof window === 'undefined') return
  const cleanScope = normalizeLocalScopeKey(scopeKey)
  try {
    const safe = sanitizeStudioSnapshotForLocalStorage(snapshot)
    if (cleanScope) {
      let map: Record<string, StudioPersistedViewState> = {}
      const rawMap = window.localStorage?.getItem(STUDIO_VIEW_STATES_BY_CONN_STORAGE_KEY)
      if (rawMap) {
        try {
          const parsed = JSON.parse(rawMap) as Record<string, StudioPersistedViewState>
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            map = { ...parsed }
          }
        } catch {
          map = {}
        }
      }
      delete map[cleanScope]
      map[cleanScope] = safe
      const keys = Object.keys(map)
      while (keys.length > MAX_SCOPED_LOCAL_STUDIO_ENTRIES) {
        const oldest = keys.shift()
        if (oldest) delete map[oldest]
      }
      window.localStorage?.setItem(STUDIO_VIEW_STATES_BY_CONN_STORAGE_KEY, JSON.stringify(map))
      window.localStorage?.setItem(STUDIO_VIEW_STATE_STORAGE_KEY, JSON.stringify(safe))
      return
    }
    window.localStorage?.setItem(STUDIO_VIEW_STATE_STORAGE_KEY, JSON.stringify(safe))
  } catch {
    // Ignore storage quota errors
  }
}

const MAX_STUDIO_WARM_CACHE_BYTES = 350_000

function measureWarmCacheBytes(json: string): number {
  try {
    return typeof TextEncoder === 'function' ? new TextEncoder().encode(json).length : json.length * 2
  } catch {
    return json.length * 2
  }
}

function sanitizeWarmJumpHosts(raw: unknown): SshJumpHostProfile[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: SshJumpHostProfile[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const hopId = typeof rec.hopId === 'string' ? rec.hopId.trim() : ''
    const host = typeof rec.host === 'string' ? rec.host.trim() : ''
    if (!hopId && !host) continue
    const safeHop: SshJumpHostProfile = {
      hopId,
      host,
      ...(typeof rec.port === 'number' && Number.isFinite(rec.port) ? { port: rec.port } : {}),
      ...(typeof rec.user === 'string' ? { user: rec.user } : {}),
      ...(rec.authMethod === 'agent' || rec.authMethod === 'key' || rec.authMethod === 'password'
        ? { authMethod: rec.authMethod }
        : {}),
      ...(typeof rec.privateKeyPath === 'string' ? { privateKeyPath: rec.privateKeyPath } : {}),
      ...(typeof rec.hasPassphrase === 'boolean' ? { hasPassphrase: rec.hasPassphrase } : {}),
      ...(typeof rec.hasPassword === 'boolean' ? { hasPassword: rec.hasPassword } : {}),
    }
    out.push(safeHop)
  }
  return out
}

export function sanitizeWarmConnections(conns: ConnectionProfile[] | undefined): ConnectionProfile[] | undefined {
  if (!Array.isArray(conns)) return undefined
  return conns.slice(0, 120).map((c) => {
    const copy = { ...c } as Record<string, unknown>
    delete copy.password
    delete copy.authToken
    delete copy.sshPassword
    delete copy.sshPassphrase
    delete copy.sslKeyPassphrase
    delete copy.sshJumpHopSecrets
    if (Array.isArray(copy.sshJumpHosts)) {
      copy.sshJumpHosts = sanitizeWarmJumpHosts(copy.sshJumpHosts)
    }
    if (typeof copy.name === 'string') {
      copy.name = scrubConnectionNameForStorage(copy.name)
    }
    if (typeof copy.url === 'string') {
      copy.url =
        copy.driver === 'libsql'
          ? scrubLibsqlUrl(copy.url, (networkUrl) => scrubWarmConnectionFieldForLocalStorage(networkUrl) ?? '') ||
            undefined
          : scrubWarmConnectionFieldForLocalStorage(copy.url)
    }
    if (typeof copy.options === 'string') {
      copy.options = scrubWarmConnectionFieldForLocalStorage(copy.options)
    }
    return copy as unknown as ConnectionProfile
  })
}

export function readLocalStudioWarmCache(scopeKey?: string): StudioWarmCacheSnapshot | null {
  if (typeof window === 'undefined') return null
  const cleanScope = normalizeLocalScopeKey(scopeKey)
  try {
    if (cleanScope) {
      const rawMap = window.localStorage?.getItem(STUDIO_WARM_CACHES_BY_CONN_STORAGE_KEY)
      if (rawMap) {
        const parsedMap = JSON.parse(rawMap) as Record<string, StudioWarmCacheSnapshot>
        if (
          parsedMap &&
          typeof parsedMap === 'object' &&
          !Array.isArray(parsedMap) &&
          Object.prototype.hasOwnProperty.call(parsedMap, cleanScope)
        ) {
          const entry = parsedMap[cleanScope]
          if (entry && typeof entry === 'object') {
            if (entry.pageData != null || entry.lastSqlResult != null) {
              const cleaned = stripLiveRowsForWarmCache(entry)
              writeLocalStudioWarmCache(cleaned, cleanScope)
              return cleaned
            }
            return entry
          }
        }
      }
      const legacyRaw = window.localStorage?.getItem(STUDIO_WARM_CACHE_STORAGE_KEY)
      if (!legacyRaw) return null
      const legacyParsed = JSON.parse(legacyRaw) as StudioWarmCacheSnapshot
      if (
        legacyParsed &&
        typeof legacyParsed === 'object' &&
        legacyParsed.activeConnectionId === cleanScope
      ) {
        if (legacyParsed.pageData != null || legacyParsed.lastSqlResult != null) {
          const cleaned = stripLiveRowsForWarmCache(legacyParsed)
          writeLocalStudioWarmCache(cleaned, cleanScope)
          return cleaned
        }
        return legacyParsed
      }
      return null
    }
    const raw = window.localStorage?.getItem(STUDIO_WARM_CACHE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StudioWarmCacheSnapshot
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.pageData != null || parsed.lastSqlResult != null) {
      const cleaned = stripLiveRowsForWarmCache(parsed)
      writeLocalStudioWarmCache(cleaned)
      return cleaned
    }
    return parsed
  } catch {
    return null
  }
}

/**
 * Strips all live database rows and SQL query result payloads from a Studio warm cache
 * snapshot so plaintext table/query data and result metadata are never persisted in `localStorage`.
 */
export function stripLiveRowsForWarmCache(
  snapshot: StudioWarmCacheSnapshot
): StudioWarmCacheSnapshot {
  return {
    ...snapshot,
    updatedAt: Number.isFinite(snapshot.updatedAt) ? snapshot.updatedAt : Date.now(),
    connections: sanitizeWarmConnections(snapshot.connections),
    ...(Array.isArray(snapshot.folderOrder)
      ? { folderOrder: normalizeFolderOrder(snapshot.folderOrder) }
      : {}),
    ...(snapshot.selectedSchemaByConn
      ? { selectedSchemaByConn: sanitizeStringRecord(snapshot.selectedSchemaByConn) }
      : {}),
    ...(snapshot.availableSchemasByConn
      ? { availableSchemasByConn: sanitizeStringArrayRecord(snapshot.availableSchemasByConn) }
      : {}),
    ...(snapshot.defaultSchemaByConn
      ? { defaultSchemaByConn: sanitizeStringRecord(snapshot.defaultSchemaByConn) }
      : {}),
    whereClause:
      typeof snapshot.whereClause === 'string' && containsSensitiveSqlLiteral(snapshot.whereClause)
        ? ''
        : snapshot.whereClause,
    orderByClause:
      typeof snapshot.orderByClause === 'string' &&
      containsSensitiveSqlLiteral(snapshot.orderByClause)
        ? ''
        : snapshot.orderByClause,
    pageData: null,
    lastSqlResult: null,
  }
}

export function writeLocalStudioWarmCache(
  snapshot: StudioWarmCacheSnapshot,
  scopeKey?: string
): void {
  if (typeof window === 'undefined') return
  const cleanScope = normalizeLocalScopeKey(scopeKey)
  try {
    const candidate = stripLiveRowsForWarmCache(snapshot)
    const clean = sanitizeJsonPayload(candidate) as StudioWarmCacheSnapshot
    clean.pageData = null
    clean.lastSqlResult = null
    if (cleanScope) {
      let map: Record<string, StudioWarmCacheSnapshot> = {}
      const rawMap = window.localStorage?.getItem(STUDIO_WARM_CACHES_BY_CONN_STORAGE_KEY)
      if (rawMap) {
        try {
          const parsed = JSON.parse(rawMap) as Record<string, StudioWarmCacheSnapshot>
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            map = { ...parsed }
          }
        } catch {
          map = {}
        }
      }
      delete map[cleanScope]
      map[cleanScope] = clean
      const evictToFit = (): string => {
        const keys = Object.keys(map)
        while (keys.length > MAX_SCOPED_LOCAL_STUDIO_ENTRIES) {
          const oldest = keys.shift()
          if (oldest) delete map[oldest]
        }
        let serialized = JSON.stringify(map)
        while (measureWarmCacheBytes(serialized) > MAX_STUDIO_WARM_CACHE_BYTES) {
          const otherKey = Object.keys(map).find((k) => k !== cleanScope)
          if (otherKey) {
            delete map[otherKey]
            serialized = JSON.stringify(map)
            continue
          }
          if (clean.schemaObjectsByKey) {
            delete clean.schemaObjectsByKey
            serialized = JSON.stringify(map)
            continue
          }
          if (clean.schemaObjects) {
            clean.schemaObjects = null
            serialized = JSON.stringify(map)
            continue
          }
          break
        }
        return serialized
      }
      const serialized = evictToFit()
      if (measureWarmCacheBytes(serialized) <= MAX_STUDIO_WARM_CACHE_BYTES) {
        window.localStorage?.setItem(STUDIO_WARM_CACHES_BY_CONN_STORAGE_KEY, serialized)
      } else {
        window.localStorage?.removeItem?.(STUDIO_WARM_CACHES_BY_CONN_STORAGE_KEY)
      }
      // Also mirror sanitized zero-row snapshot to legacy warm cache key for backward-compatible readers.
      const singleSerialized = JSON.stringify(clean)
      if (measureWarmCacheBytes(singleSerialized) <= MAX_STUDIO_WARM_CACHE_BYTES) {
        window.localStorage?.setItem(STUDIO_WARM_CACHE_STORAGE_KEY, singleSerialized)
      }
      return
    }
    let serialized = JSON.stringify(clean)
    if (measureWarmCacheBytes(serialized) > MAX_STUDIO_WARM_CACHE_BYTES && clean.schemaObjectsByKey) {
      delete clean.schemaObjectsByKey
      serialized = JSON.stringify(clean)
    }
    if (measureWarmCacheBytes(serialized) > MAX_STUDIO_WARM_CACHE_BYTES) {
      clean.schemaObjects = null
      serialized = JSON.stringify(clean)
    }
    if (measureWarmCacheBytes(serialized) <= MAX_STUDIO_WARM_CACHE_BYTES) {
      window.localStorage?.setItem(STUDIO_WARM_CACHE_STORAGE_KEY, serialized)
    } else {
      window.localStorage?.removeItem?.(STUDIO_WARM_CACHE_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function syncInitialThemeFromHost(options?: { forceTokenProbe?: boolean }): boolean | null {
  if (typeof document === 'undefined' || !document.body) return null
  if (
    !options?.forceTokenProbe &&
    (document.documentElement.classList.contains('light') ||
      document.documentElement.classList.contains('dark'))
  ) {
    const isLight = document.documentElement.classList.contains('light')
    document.body.classList.toggle('light', isLight)
    document.body.classList.toggle('dark', !isLight)
    return isLight
  }
  try {
    const probe = document.createElement('div')
    probe.style.position = 'absolute'
    probe.style.visibility = 'hidden'
    probe.style.background = 'var(--orca-background, #000000)'
    document.body.appendChild(probe)
    const bg = getComputedStyle(probe).backgroundColor
    probe.remove()
    const isColorFunc = /^color\(\s*[a-z0-9-]+\s+/i.test(bg.trim())
    const parts = bg.match(/[\d.]+/g)
    if (!parts || parts.length < 3 || (parts.length > 3 && Number(parts[3]) === 0)) return null
    const toLin = (c: number) => {
      const s = isColorFunc ? Math.max(0, Math.min(1, c)) : Math.max(0, Math.min(1, c / 255))
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    const lum =
      0.2126 * toLin(Number(parts[0])) +
      0.7152 * toLin(Number(parts[1])) +
      0.0722 * toLin(Number(parts[2]))
    const isLight = lum > 0.45
    document.documentElement.classList.toggle('light', isLight)
    document.documentElement.classList.toggle('dark', !isLight)
    document.body.classList.toggle('light', isLight)
    document.body.classList.toggle('dark', !isLight)
    return isLight
  } catch {
    // Non-browser environment
    return null
  }
}
