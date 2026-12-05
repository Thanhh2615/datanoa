import { createHash, randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { JsonValue, OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import {
  ACTIVE_CONNECTION_STORAGE_KEY,
  sanitizeJsonPayload,
  type ConnectionColorTag,
  type ConnectionProfile,
  type ConnectionProfileInput,
  type DatabaseDriverType,
  type ErLayoutStateEntry,
  type PersistedLocalDriverConfig,
  type QueryResult,
  type SavedQueryEntry,
  type SslMode,
  type SshJumpHostProfile,
  type StudioOpenIntent,
  type StudioViewMode,
  type TableDisplayStateEntry,
  type TlsFailure,
  type TlsFailureKind,
  type TlsRemedyAction,
} from '../protocol'
import type { IDatabaseSession } from '../drivers'
import { copyFailedStatementMeta } from '../drivers/common/driver'
import { getCanonicalByodStarterCode } from '../drivers/common/byod-templates'
import { scrubUrlCredentials, SUPPORTED_DRIVERS } from '../drivers/common/connection-uri'
import { detectRecognizableSqlCredential } from '../drivers/common/sql-credentials'
import { quoteIdentForDialect } from '../drivers/common/sql-tools'
import { createSerializedQueue, type SerializedQueue } from '../drivers/common/ssh-host-keys'
import {
  ACTIONABLE_TLS_CERT_ERROR_HINT,
  appendActionableTlsErrorHint,
} from '../drivers/common/tls-and-tunnel'
import { isReservedFolderName, normalizeFolderOrder } from '../shared-connection-order.js'
import { buildInjectiveTableDisplayKey } from '../shared-table-display.js'
import { folderWorkspaceIdentity, workspaceIdsMatch } from '../shared-workspace-id.js'
import {
  extractDatanoaDocumentKey,
  extractDatanoaHeaderValue,
  isValidStudioDocumentUuid,
  STUDIO_DOCUMENT_HEADER_READ_BYTES,
} from '../studio-document-key.js'
import {
  containsSensitiveSqlText,
  isSensitiveUriParamKey,
  scrubConnectionNameForStorage,
  scrubErrorValueForStorage,
  scrubLibsqlUrl,
  scrubSensitiveText,
} from '../shared-sql-safety.js'
import {
  computePhysicalTargetKey,
  doesManagedDocPathMatchProfile,
  normalizeManagedStudioDocPath,
  resolveUniqueManagedDocRelPath,
  sanitizeConnectionTabBaseName,
} from './connection-identity'
import {
  isBlockedScanRoot,
  isLocalWorkspaceHost,
  normalizePathForCompare,
  resolveSqliteFilePath,
} from './discovery'
import type { SessionManager } from './session-manager'
import type { StudioTabRegistry } from './studio-tab-registry'

export {
  ACTIONABLE_TLS_CERT_ERROR_HINT,
  appendActionableTlsErrorHint,
  buildInjectiveTableDisplayKey,
  createSerializedQueue,
  type SerializedQueue,
}

export type WorkerRegisterHandler = OrcaWorkerApi['panels']['handle']

export const READ_ONLY_MUTATION_ERROR =
  'Connection is Read-Only. Uncheck Read-Only in connection settings to modify data.'
export const QUERY_HISTORY_STORAGE_KEY = 'datanoa.queryHistory'
export const MAX_QUERY_HISTORY = 50
export const MAX_SAVED_QUERIES = 200
const SAVED_QUERY_NAME_MAX = 120
const SAVED_QUERY_SQL_MAX = 100_000
const SAVED_QUERY_DESC_MAX = 300
const SAVED_QUERY_TAG_MAX = 32
const SAVED_QUERY_TAGS_MAX = 10
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g
const SQL_DISALLOWED_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const PRE_CANCELLED_QUERY_TTL_MS = 60_000

const STUDIO_DOCUMENT_FILE_NAME = 'studio.datanoa'
const STUDIO_DOCUMENT_REL_PATH = `.datanoa/${STUDIO_DOCUMENT_FILE_NAME}`
const WORKSPACE_STUDIO_DOCS_STORAGE_KEY = 'datanoa.workspaceStudioDocs'
const SCOPED_STUDIO_VIEW_STATES_STORAGE_KEY = 'datanoa.studioViewStatesByConn'
const MAX_WORKSPACE_STUDIO_DOC_WORKSPACES = 50
const MAX_WORKSPACE_STUDIO_DOC_PER_WS = 100
const MAX_SCOPED_STUDIO_VIEW_STATES = 30
const STUDIO_OPEN_INTENT_TTL_MS = 120_000
const MAX_STUDIO_OPEN_INTENTS = 64
const HARD_LINK_UNSUPPORTED_CODES = new Set(['EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EMLINK'])

export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_RE, '')
}

export function stripDisallowedSqlControlChars(value: string): string {
  return value.replace(SQL_DISALLOWED_CONTROL_CHARS_RE, '')
}

export interface SanitizedSavedQueryInput {
  name: string
  sql: string
  description?: string
  dialect?: DatabaseDriverType
  tags?: string[]
}

export const ORCA_HOST_ERROR_CODES: ReadonlySet<string> = new Set([
  'invalid_request',
  'invalid_params',
  'unknown_method',
  'capability_denied',
  'consent_required',
  'not_permitted',
  'rate_limited',
  'unavailable',
  'action_failed',
  'cancelled',
  'timeout',
  'conflict',
  'too_large',
])

export function createHostError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  return err
}

const INTERNAL_TO_ORCA_HOST_ERROR_CODE: Readonly<Record<string, string>> = {
  forbidden: 'not_permitted',
  COPY_IN_PROGRESS: 'conflict',
  INVALID_STATE: 'conflict',
  session_closed: 'unavailable',
  SESSION_CLOSED: 'unavailable',
}

function mapToOrcaHostErrorCode(rawCode: unknown): string {
  if (typeof rawCode !== 'string') return 'action_failed'
  if (ORCA_HOST_ERROR_CODES.has(rawCode)) return rawCode
  return INTERNAL_TO_ORCA_HOST_ERROR_CODE[rawCode] ?? 'action_failed'
}

function isUnsafeObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype'
}

/**
 * Normalizes any thrown worker error into an Error carrying a valid Orca HostErrorCode
 * (`action_failed` fallback) so Orca IPC preserves the scrubbed diagnostic message instead
 * of masking unrecognized or uncoded errors as `"plugin command failed"`.
 */
export function normalizeOrcaWorkerError(err: unknown): Error & { code: string } {
  const scrubbed = scrubAndEnhanceWorkerError(err)
  if (scrubbed instanceof Error) {
    const rec = scrubbed as Error & {
      code?: unknown
      tlsFailure?: unknown
      sshChallenge?: unknown
    }
    if (typeof rec.code === 'string' && ORCA_HOST_ERROR_CODES.has(rec.code)) {
      if (rec.tlsFailure !== undefined) {
        const safeTlsFailure = sanitizeTlsFailure(rec.tlsFailure)
        if (safeTlsFailure !== undefined) {
          rec.tlsFailure = safeTlsFailure
        } else {
          delete rec.tlsFailure
        }
      }
      if (rec.sshChallenge !== undefined) {
        rec.sshChallenge = sanitizeJsonPayload(rec.sshChallenge)
      }
      return rec as Error & { code: string }
    }
    const mappedCode = mapToOrcaHostErrorCode(rec.code)
    const normalized = createHostError(mappedCode, scrubbed.message || 'Operation failed') as Error & {
      code: string
      tlsFailure?: unknown
      sshChallenge?: unknown
    }
    normalized.name = scrubbed.name
    const safeTlsFailure = sanitizeTlsFailure(rec.tlsFailure)
    if (safeTlsFailure !== undefined) normalized.tlsFailure = safeTlsFailure
    if (rec.sshChallenge !== undefined) {
      normalized.sshChallenge = sanitizeJsonPayload(rec.sshChallenge)
    }
    return copyFailedStatementMeta(scrubbed, normalized) as Error & { code: string }
  }
  const obj = scrubbed && typeof scrubbed === 'object' ? (scrubbed as Record<string, unknown>) : null
  const rawCode = mapToOrcaHostErrorCode(obj?.code)
  const rawMsg = obj && 'message' in obj
    ? String(obj.message ?? '')
    : String(scrubbed ?? '')
  const normalized = createHostError(rawCode, rawMsg || 'Operation failed') as Error & {
    code: string
    tlsFailure?: unknown
    sshChallenge?: unknown
  }
  const safeTlsFailure = sanitizeTlsFailure(obj?.tlsFailure)
  if (safeTlsFailure !== undefined) normalized.tlsFailure = safeTlsFailure
  if (obj?.sshChallenge !== undefined) {
    normalized.sshChallenge = sanitizeJsonPayload(obj.sshChallenge)
  }
  return normalized
}

export function sanitizeSavedQueryInput(input: {
  name?: unknown
  sql?: unknown
  description?: unknown
  dialect?: unknown
  tags?: unknown
}): SanitizedSavedQueryInput {
  if (typeof input.name !== 'string') {
    throw createHostError('invalid_params', 'Saved query name is required')
  }
  const name = stripControlChars(input.name).trim().slice(0, SAVED_QUERY_NAME_MAX)
  if (!name) {
    throw createHostError('invalid_params', 'Saved query name cannot be empty')
  }

  if (typeof input.sql !== 'string') {
    throw createHostError('invalid_params', 'Saved query SQL is required')
  }
  const sql = stripDisallowedSqlControlChars(input.sql).trim()
  if (!sql) {
    throw createHostError('invalid_params', 'Saved query SQL cannot be empty')
  }
  if (sql.length > SAVED_QUERY_SQL_MAX) {
    throw createHostError(
      'invalid_params',
      `Saved query SQL exceeds ${SAVED_QUERY_SQL_MAX} characters`
    )
  }

  let description: string | undefined
  if (typeof input.description === 'string') {
    const cleaned = stripControlChars(input.description).trim().slice(0, SAVED_QUERY_DESC_MAX)
    description = cleaned.length > 0 ? cleaned : undefined
  }

  let dialect: DatabaseDriverType | undefined
  if (input.dialect !== undefined) {
    if (
      typeof input.dialect !== 'string' ||
      !SUPPORTED_DRIVERS.includes(input.dialect as DatabaseDriverType)
    ) {
      throw createHostError('invalid_params', `Unsupported query dialect: ${String(input.dialect)}`)
    }
    dialect = input.dialect as DatabaseDriverType
  }

  let tags: string[] | undefined
  if (Array.isArray(input.tags)) {
    const seen = new Set<string>()
    const cleanedTags: string[] = []
    for (const rawTag of input.tags) {
      if (typeof rawTag !== 'string') continue
      const tag = stripControlChars(rawTag).trim().slice(0, SAVED_QUERY_TAG_MAX)
      if (!tag) continue
      const key = tag.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      cleanedTags.push(tag)
      if (cleanedTags.length >= SAVED_QUERY_TAGS_MAX) break
    }
    tags = cleanedTags.length > 0 ? cleanedTags : undefined
  }

  if (detectRecognizableSqlCredential(sql, dialect) !== null) {
    throw createHostError(
      'invalid_params',
      'Saved queries cannot contain inline database passwords or credential URIs. Use bind parameters or saved connection profiles instead.'
    )
  }

  return { name, sql, description, dialect, tags }
}

export function readSavedQueries(raw: unknown): SavedQueryEntry[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (entry): entry is SavedQueryEntry =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      typeof (entry as SavedQueryEntry).id === 'string' &&
      typeof (entry as SavedQueryEntry).name === 'string' &&
      typeof (entry as SavedQueryEntry).sql === 'string'
  )
}

export async function assertMutableConnection(
  sessionManager: SessionManager,
  connectionId: string
): Promise<ConnectionProfile> {
  const profile = await sessionManager.findProfile(connectionId)
  if (!profile) {
    throw createHostError('invalid_params', `Connection '${connectionId}' not found in storage`)
  }
  if (profile.readOnly) {
    throw createHostError('not_permitted', READ_ONLY_MUTATION_ERROR)
  }
  return profile
}

export function normalizeColorTag(tag: unknown): ConnectionColorTag | undefined {
  if (tag === 'none' || tag === 'dev' || tag === 'staging' || tag === 'prod') {
    return tag
  }
  return undefined
}

const MAX_SSH_JUMP_HOPS = 8
const SSH_HOP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

function sanitizeSshJumpHosts(raw: unknown): SshJumpHostProfile[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  const cleaned: SshJumpHostProfile[] = []
  const seenHopIds = new Set<string>()
  for (const item of raw.slice(0, MAX_SSH_JUMP_HOPS)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    const hopId = typeof rec.hopId === 'string' ? rec.hopId.trim() : ''
    const host = typeof rec.host === 'string' ? rec.host.trim() : ''
    if (!SSH_HOP_ID_RE.test(hopId) || !host) continue
    if (seenHopIds.has(hopId)) {
      throw createHostError(
        'invalid_params',
        `Duplicate SSH jump hopId "${hopId}" — each intermediate hop must have a unique hopId.`
      )
    }
    seenHopIds.add(hopId)
    const port =
      typeof rec.port === 'number' &&
      Number.isInteger(rec.port) &&
      rec.port >= 1 &&
      rec.port <= 65535
        ? rec.port
        : undefined
    const user = typeof rec.user === 'string' && rec.user.trim().length > 0 ? rec.user.trim() : undefined
    const authMethod =
      rec.authMethod === 'agent' || rec.authMethod === 'key' || rec.authMethod === 'password'
        ? rec.authMethod
        : undefined
    const privateKeyPath =
      typeof rec.privateKeyPath === 'string' && rec.privateKeyPath.trim().length > 0
        ? rec.privateKeyPath.trim()
        : undefined
    cleaned.push({
      hopId,
      host,
      ...(port !== undefined ? { port } : {}),
      ...(user !== undefined ? { user } : {}),
      ...(authMethod !== undefined ? { authMethod } : {}),
      ...(privateKeyPath !== undefined ? { privateKeyPath } : {}),
      ...(rec.hasPassphrase ? { hasPassphrase: true } : {}),
      ...(rec.hasPassword ? { hasPassword: true } : {}),
    })
  }
  return cleaned.length > 0 ? cleaned : undefined
}

export function sanitizeConnectionProfile(conn: ConnectionProfileInput): ConnectionProfile {
  const redisDb =
    typeof conn.redisDb === 'number' &&
    Number.isInteger(conn.redisDb) &&
    conn.redisDb >= 0 &&
    conn.redisDb <= 15
      ? conn.redisDb
      : undefined
  const rawUrl =
    typeof conn.url === 'string' && conn.url.trim().length > 0 ? conn.url.trim() : undefined
  const url = rawUrl
    ? conn.driver === 'libsql'
      ? scrubLibsqlUrlDraft(rawUrl)
      : scrubSensitiveUrlDraft(rawUrl)
    : undefined
  const cleanedOptions =
    typeof conn.options === 'string'
      ? conn.options.replace(SQL_DISALLOWED_CONTROL_CHARS_RE, '').trim()
      : ''
  const options = cleanedOptions.length > 0 ? cleanedOptions : undefined

  const text = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
  const scopedText = (value: unknown, max: number): string | undefined => {
    if (typeof value !== 'string') return undefined
    const cleaned = value.replace(CONTROL_CHARS_RE, '').trim()
    return cleaned.length > 0 ? cleaned.slice(0, max) : undefined
  }
  const rawFolder = scopedText(conn.folder, 64)
  const folder = rawFolder && !isReservedFolderName(rawFolder) ? rawFolder : undefined
  const workspaceScope = scopedText(conn.workspaceScope, 260)
  const sslMode =
    conn.sslMode === 'auto' ||
    conn.sslMode === 'disable' ||
    conn.sslMode === 'require' ||
    conn.sslMode === 'verify-ca' ||
    conn.sslMode === 'verify-full' ||
    conn.sslMode === 'strict'
      ? conn.sslMode
      : undefined
  const sshJumpHosts = sanitizeSshJumpHosts(conn.sshJumpHosts)
  const sshAuthMethod =
    conn.sshAuthMethod === 'agent' ||
    conn.sshAuthMethod === 'key' ||
    conn.sshAuthMethod === 'password'
      ? conn.sshAuthMethod
      : undefined
  const sshPort =
    typeof conn.sshPort === 'number' &&
    Number.isInteger(conn.sshPort) &&
    conn.sshPort >= 1 &&
    conn.sshPort <= 65535
      ? conn.sshPort
      : undefined
  const aiPolicy =
    conn.aiPolicy === 'allow' || conn.aiPolicy === 'ask' || conn.aiPolicy === 'never'
      ? conn.aiPolicy
      : undefined

  const rawFilePath =
    typeof conn.filePath === 'string' ? stripControlChars(conn.filePath).trim() : ''
  const filePath =
    rawFilePath.length > 0 && !/^(?:\/\/|\\\\)/.test(rawFilePath) ? rawFilePath : undefined

  return sanitizeJsonPayload({
    id: conn.id,
    name: scrubConnectionName(conn.name),
    driver: conn.driver,
    database: conn.database,
    filePath,
    host: conn.host,
    port: conn.port,
    user: conn.user,
    hasPassword: Boolean(conn.hasPassword),
    hasAuthToken: conn.hasAuthToken !== undefined ? Boolean(conn.hasAuthToken) : undefined,
    d1AccountId: scopedText(conn.d1AccountId, 128),
    d1DatabaseId: scopedText(conn.d1DatabaseId, 128),
    ssl: conn.ssl,
    readOnly: conn.readOnly,
    url,
    redisDb,
    colorTag: normalizeColorTag(conn.colorTag),
    options,
    folder,
    workspaceScope,
    sslMode,
    sslCaPath: text(conn.sslCaPath),
    sslCertPath: text(conn.sslCertPath),
    sslKeyPath: text(conn.sslKeyPath),
    hasSslKeyPassphrase: conn.hasSslKeyPassphrase ? true : undefined,
    sslRejectUnauthorized:
      conn.sslRejectUnauthorized !== undefined
        ? Boolean(conn.sslRejectUnauthorized)
        : undefined,
    tlsServername: scopedText(conn.tlsServername, 255),
    sshEnabled: conn.sshEnabled ? true : undefined,
    sshHost: text(conn.sshHost),
    sshPort,
    sshUser: text(conn.sshUser),
    sshAuthMethod,
    sshPrivateKeyPath: text(conn.sshPrivateKeyPath),
    hasSshPassphrase: conn.hasSshPassphrase ? true : undefined,
    hasSshPassword: conn.hasSshPassword ? true : undefined,
    ...(sshJumpHosts !== undefined ? { sshJumpHosts } : {}),
    ...(aiPolicy !== undefined ? { aiPolicy } : {}),
  })
}

export async function normalizeSqliteProfile(
  profile: ConnectionProfileInput
): Promise<ConnectionProfileInput> {
  if (profile.driver !== 'sqlite') {
    return sanitizeJsonPayload(profile)
  }
  const rawTarget = profile.filePath || profile.database || ''
  const resolvedPath = await resolveSqliteFilePath(rawTarget)
  const dbName =
    resolvedPath && resolvedPath !== ':memory:'
      ? path.basename(resolvedPath)
      : profile.database || ':memory:'
  return sanitizeJsonPayload({
    ...profile,
    database: dbName,
    filePath: resolvedPath || profile.filePath,
  })
}

function normalizeStudioViewMode(raw: unknown): StudioViewMode | undefined {
  return raw === 'split' || raw === 'grid' || raw === 'sql' || raw === 'inspector' || raw === 'er'
    ? raw
    : undefined
}

function readFsErrorCode(err: unknown): string {
  return err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
}

export interface StudioOpenIntentQuery {
  workspaceId?: unknown
  documentKey?: unknown
  docPath?: unknown
}

export interface StudioOpenIntentStore {
  nextSequence(): number
  record(intent: StudioOpenIntent, verifiedFolderIdentity?: string): void
  read(query: StudioOpenIntentQuery): StudioOpenIntent | null
  current(workspaceId: string, docPath: string): StudioOpenIntent | null
  retire(workspaceId: string, docPath: string, navToken: string): void
  clear(): void
}

function normalizeStudioWorkspaceId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : ''
}

function normalizeStudioDocumentKey(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : ''
}

function normalizeStudioManagedDocPath(raw: unknown): string {
  return normalizeManagedStudioDocPath(raw)
}

function studioIntentKey(workspaceId: string, docPath: string): string {
  return `${workspaceId}\u0000${docPath.toLowerCase()}`
}

interface StudioWorkspaceEntry {
  id: string
  path: string
  kind?: 'folder' | 'worktree'
  name?: string
  branch?: string | null
  hostId?: string | null
}

interface StudioWorkspaceList {
  workspaces?: StudioWorkspaceEntry[]
  truncated?: boolean
}

function findWorkspaceMatches(
  workspaces: StudioWorkspaceEntry[],
  id: string,
  truncated: boolean | undefined
): StudioWorkspaceEntry[] {
  const entries = workspaces.filter((workspace) => workspace && typeof workspace.id === 'string')
  const exact = entries.filter((workspace) => workspace.id === id)
  if (exact.length || truncated || !folderWorkspaceIdentity(id)) return exact
  return entries.filter((workspace) => workspace.kind === 'folder' && workspaceIdsMatch(workspace.id, id))
}

/**
 * Bounded, worker-local pending Studio open intents (never persisted, never carries SQL/secrets).
 * The newest sequence per workspace + managed doc path wins even when opens resolve out of order.
 */
export function createStudioOpenIntentStore(): StudioOpenIntentStore {
  const intents = new Map<string, StudioOpenIntent>()
  const recordedAt = new Map<string, number>()
  const verifiedFolderIdentities = new Map<string, string>()
  let sequence = 0

  const prune = (now = Date.now()): void => {
    for (const [key, at] of recordedAt.entries()) {
      if (now - at >= STUDIO_OPEN_INTENT_TTL_MS) {
        recordedAt.delete(key)
        intents.delete(key)
        verifiedFolderIdentities.delete(key)
      }
    }
    while (intents.size > MAX_STUDIO_OPEN_INTENTS) {
      const oldestKey = intents.keys().next().value
      if (oldestKey === undefined) break
      intents.delete(oldestKey)
      recordedAt.delete(oldestKey)
      verifiedFolderIdentities.delete(oldestKey)
    }
  }

  return {
    nextSequence(): number {
      sequence += 1
      return sequence
    },
    record(intent: StudioOpenIntent, verifiedFolderIdentity?: string): void {
      const key = studioIntentKey(intent.workspaceId, intent.docPath)
      const existing = intents.get(key)
      if (existing && existing.sequence > intent.sequence) return
      intents.delete(key)
      intents.set(key, intent)
      recordedAt.set(key, Date.now())
      if (verifiedFolderIdentity) verifiedFolderIdentities.set(key, verifiedFolderIdentity)
      else verifiedFolderIdentities.delete(key)
      prune()
    },
    read(query: StudioOpenIntentQuery): StudioOpenIntent | null {
      prune()
      const workspaceId = normalizeStudioWorkspaceId(query?.workspaceId)
      const documentKey = normalizeStudioDocumentKey(query?.documentKey)
      if (!workspaceId || !isValidStudioDocumentUuid(documentKey)) return null
      const normalizedDocPath = query?.docPath ? normalizeStudioManagedDocPath(query.docPath) : ''
      if (query?.docPath && !normalizedDocPath) return null
      if (normalizedDocPath) {
        const direct = intents.get(studioIntentKey(workspaceId, normalizedDocPath))
        if (direct) return direct.documentKey === documentKey ? direct : null
      } else {
        for (const candidate of intents.values()) {
          if (candidate.workspaceId === workspaceId && candidate.documentKey === documentKey) {
            return candidate
          }
        }
      }
      const identity = folderWorkspaceIdentity(workspaceId)
      if (!identity) return null
      const matches = Array.from(intents.entries()).filter(
        ([, candidate]) =>
          folderWorkspaceIdentity(candidate.workspaceId) === identity &&
          candidate.documentKey === documentKey &&
          (!normalizedDocPath || candidate.docPath.toLowerCase() === normalizedDocPath.toLowerCase())
      )
      if (matches.length !== 1) return null
      const [key, candidate] = matches[0]
      return verifiedFolderIdentities.get(key) === identity ? candidate : null
    },
    current(workspaceId: string, docPath: string): StudioOpenIntent | null {
      prune()
      return intents.get(studioIntentKey(workspaceId, docPath)) ?? null
    },
    retire(workspaceId: string, docPath: string, navToken: string): void {
      const key = studioIntentKey(workspaceId, docPath)
      const existing = intents.get(key)
      if (!existing || existing.navToken !== navToken) return
      intents.delete(key)
      recordedAt.delete(key)
      verifiedFolderIdentities.delete(key)
    },
    clear(): void {
      intents.clear()
      recordedAt.clear()
      verifiedFolderIdentities.clear()
    },
  }
}

function isEditorPanelContext(ctx: PanelRequestContext | undefined): boolean {
  return ctx?.panel?.surface === 'editor'
}

export function readStudioOpenIntentForPanel(
  store: StudioOpenIntentStore,
  query: StudioOpenIntentQuery,
  ctx: PanelRequestContext | undefined
): StudioOpenIntent | null {
  if (!isEditorPanelContext(ctx)) return null
  return store.read(query)
}

export async function isStudioOpenIntentAliasCurrent(
  orca: OrcaWorkerApi,
  query: StudioOpenIntentQuery,
  intent: StudioOpenIntent
): Promise<boolean> {
  const id = normalizeStudioWorkspaceId(query.workspaceId)
  if (id === intent.workspaceId) return true
  try {
    const result = await orca.host.call('workspace.list') as StudioWorkspaceList | null
    if (!Array.isArray(result?.workspaces) || result.truncated) return false
    const matches = findWorkspaceMatches(result.workspaces, id, result.truncated)
    return matches.length === 1 && matches[0].id === intent.workspaceId &&
      matches[0].kind === 'folder' && isLocalWorkspaceHost(matches[0].hostId)
  } catch {
    return false
  }
}

export async function claimStudioOpenIntentForPanel(
  store: StudioOpenIntentStore,
  query: StudioOpenIntentQuery & { navToken?: unknown },
  ctx: PanelRequestContext | undefined,
  consumeNavToken: (navToken: string) => Promise<{ consumed: boolean; alreadyConsumed: boolean }>,
  orca?: OrcaWorkerApi
): Promise<{ intent: StudioOpenIntent | null; consumed: boolean; alreadyConsumed: boolean }> {
  if (!isEditorPanelContext(ctx)) {
    return { intent: null, consumed: false, alreadyConsumed: false }
  }
  const intent = store.read(query)
  if (!intent || (orca && !(await isStudioOpenIntentAliasCurrent(orca, query, intent)))) {
    return { intent: null, consumed: false, alreadyConsumed: false }
  }
  const providedToken = normalizeStudioDocumentKey(query?.navToken)
  if (providedToken && providedToken !== intent.navToken) {
    return { intent: null, consumed: false, alreadyConsumed: true }
  }
  const current = store.current(intent.workspaceId, intent.docPath)
  if (!current || current.navToken !== intent.navToken || current.sequence !== intent.sequence) {
    return { intent: null, consumed: false, alreadyConsumed: true }
  }
  const result = await consumeNavToken(intent.navToken)
  if (!result.consumed) {
    return { intent: null, consumed: false, alreadyConsumed: true }
  }
  const latest = store.current(intent.workspaceId, intent.docPath)
  if (!latest || latest.navToken !== intent.navToken || latest.sequence !== intent.sequence) {
    return { intent: null, consumed: false, alreadyConsumed: true }
  }
  return { intent, consumed: true, alreadyConsumed: false }
}

export interface WorkspaceStudioDocEntry {
  docPath: string
  documentKey: string
  updatedAt: number
}

type WorkspaceStudioDocMap = Record<string, Record<string, WorkspaceStudioDocEntry>>

const workspaceStudioDocMapQueue = createSerializedQueue()

function sanitizeWorkspaceStudioDocMap(raw: unknown): WorkspaceStudioDocMap {
  const out: WorkspaceStudioDocMap = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  let wsCount = 0
  for (const [wsId, rawConns] of Object.entries(raw as Record<string, unknown>)) {
    if (wsCount >= MAX_WORKSPACE_STUDIO_DOC_WORKSPACES) break
    const cleanWs = wsId.trim()
    if (!cleanWs || isUnsafeObjectKey(cleanWs)) continue
    if (!rawConns || typeof rawConns !== 'object' || Array.isArray(rawConns)) continue
    const perWs: Record<string, WorkspaceStudioDocEntry> = {}
    let connCount = 0
    for (const [connId, rawEntry] of Object.entries(rawConns as Record<string, unknown>)) {
      if (connCount >= MAX_WORKSPACE_STUDIO_DOC_PER_WS) break
      const cleanConn = connId.trim()
      if (!cleanConn || isUnsafeObjectKey(cleanConn)) continue
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue
      const rec = rawEntry as Record<string, unknown>
      const docPath = normalizeStudioManagedDocPath(rec.docPath)
      const documentKey = typeof rec.documentKey === 'string' && isValidStudioDocumentUuid(rec.documentKey)
        ? rec.documentKey.trim()
        : ''
      if (!docPath || !documentKey) continue
      const updatedAt =
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt >= 0
          ? rec.updatedAt
          : 0
      perWs[cleanConn] = { docPath, documentKey, updatedAt }
      connCount += 1
    }
    if (connCount > 0) {
      out[cleanWs] = perWs
      wsCount += 1
    }
  }
  return out
}

export function isLegacyStudioDocPath(docPath: string | undefined | null): boolean {
  if (!docPath) return false
  return normalizeStudioManagedDocPath(docPath).toLowerCase() === STUDIO_DOCUMENT_REL_PATH
}

/**
 * Authoritatively resolves the workspace-relative `.datanoa/<name>.datanoa` path for a live Studio
 * document UUID (`studioId`), first from the persisted workspace doc map and then by safely
 * scanning `.datanoa/*.datanoa` headers on disk. Required because Orca's sandboxed `orca/frame`
 * `EditorSession` API does not expose the opened file path to custom editor iframes.
 */
export async function resolveWorkspaceManagedDocPathByKey(
  orca: Pick<OrcaWorkerApi, 'storage' | 'host'>,
  workspaceId: string,
  documentKey: string
): Promise<string> {
  const cleanWs = workspaceId.trim()
  const cleanKey = documentKey.trim()
  if (!cleanWs || !isValidStudioDocumentUuid(cleanKey)) return ''

  const docMap = await readWorkspaceStudioDocMap(orca)
  const exactWsEntries = docMap[cleanWs]
  if (exactWsEntries) {
    for (const entry of Object.values(exactWsEntries)) {
      if (entry.documentKey === cleanKey) {
        const normalized = normalizeStudioManagedDocPath(entry.docPath)
        if (normalized) return normalized
      }
    }
  }
  for (const [wsKey, perWs] of Object.entries(docMap)) {
    if (wsKey === cleanWs || !workspaceIdsMatch(wsKey, cleanWs)) continue
    for (const entry of Object.values(perWs)) {
      if (entry.documentKey === cleanKey) {
        const normalized = normalizeStudioManagedDocPath(entry.docPath)
        if (normalized) return normalized
      }
    }
  }

  try {
    const listResult = (await orca.host.call('workspace.list')) as StudioWorkspaceList | null
    const workspaces = Array.isArray(listResult?.workspaces) ? listResult.workspaces : []
    const ws = workspaces.find(
      (w) => w && w.path && isLocalWorkspaceHost(w.hostId) && workspaceIdsMatch(w.id, cleanWs)
    )
    if (!ws?.path) return ''
    const workspaceReal = await fs.promises.realpath(ws.path).catch(() => '')
    if (!workspaceReal) return ''
    const studioDir = path.join(workspaceReal, '.datanoa')
    const dirStat = await fs.promises.lstat(studioDir).catch(() => null)
    if (!dirStat || dirStat.isSymbolicLink() || !dirStat.isDirectory()) return ''
    const studioDirReal = await fs.promises.realpath(studioDir).catch(() => '')
    if (!studioDirReal || !isContainedInRoot(workspaceReal, studioDirReal)) return ''
    const entries = await fs.promises.readdir(studioDirReal, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue
      if (!entry.name.toLowerCase().endsWith('.datanoa')) continue
      const relPath = normalizeStudioManagedDocPath(`.datanoa/${entry.name}`)
      if (!relPath) continue
      const fullPath = path.join(studioDirReal, entry.name)
      const st = await fs.promises.lstat(fullPath).catch(() => null)
      if (!st || st.isSymbolicLink() || !st.isFile()) continue
      const info = await readManagedDocHeaderInfo(fullPath, st)
      if (info.documentKey === cleanKey) {
        return relPath
      }
    }
  } catch {
    // Best-effort disk fallback
  }
  return ''
}

export async function readWorkspaceStudioDocMap(
  orca: Pick<OrcaWorkerApi, 'storage'>
): Promise<WorkspaceStudioDocMap> {
  try {
    const raw = await orca.storage.get(WORKSPACE_STUDIO_DOCS_STORAGE_KEY)
    return sanitizeWorkspaceStudioDocMap(raw)
  } catch {
    return {}
  }
}

async function upsertWorkspaceStudioDocEntry(
  orca: Pick<OrcaWorkerApi, 'storage'>,
  workspaceId: string,
  connectionId: string,
  entry: WorkspaceStudioDocEntry
): Promise<void> {
  const cleanWs = workspaceId.trim()
  const cleanConn = connectionId.trim()
  const cleanDocPath = normalizeStudioManagedDocPath(entry.docPath)
  if (!cleanWs || !cleanConn || !cleanDocPath || !isValidStudioDocumentUuid(entry.documentKey)) return
  if (isUnsafeObjectKey(cleanWs) || isUnsafeObjectKey(cleanConn)) return
  await workspaceStudioDocMapQueue.run(async () => {
    const map = await readWorkspaceStudioDocMap(orca)
    const perWs = map[cleanWs] ? { ...map[cleanWs] } : {}
    perWs[cleanConn] = {
      docPath: cleanDocPath,
      documentKey: entry.documentKey.trim(),
      updatedAt: entry.updatedAt || Date.now(),
    }
    map[cleanWs] = perWs
    try {
      await orca.storage.set(WORKSPACE_STUDIO_DOCS_STORAGE_KEY, map as unknown as JsonValue)
    } catch {
      // Ignore storage persistence errors
    }
  })
}

async function readManagedDocHeaderInfo(
  targetPath: string,
  expectedIdentity?: { dev: number; ino: number }
): Promise<{ documentKey: string | null; connectionId: string | null }> {
  let handle: Awaited<ReturnType<typeof fs.promises.open>> | null = null
  try {
    const lstatBefore = await fs.promises.lstat(targetPath)
    if (lstatBefore.isSymbolicLink() || !lstatBefore.isFile()) {
      return { documentKey: null, connectionId: null }
    }
    if (
      expectedIdentity &&
      (lstatBefore.dev !== expectedIdentity.dev || lstatBefore.ino !== expectedIdentity.ino)
    ) {
      return { documentKey: null, connectionId: null }
    }
    const openFlags =
      typeof fs.constants.O_NOFOLLOW === 'number'
        ? fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW
        : 'r'
    handle = await fs.promises.open(targetPath, openFlags)
    const before = await handle.stat()
    if (!before.isFile()) {
      return { documentKey: null, connectionId: null }
    }
    if (before.dev !== lstatBefore.dev || before.ino !== lstatBefore.ino) {
      return { documentKey: null, connectionId: null }
    }
    const buffer = Buffer.alloc(STUDIO_DOCUMENT_HEADER_READ_BYTES)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    const after = await handle.stat()
    if (after.dev !== before.dev || after.ino !== before.ino) {
      return { documentKey: null, connectionId: null }
    }
    const slice = buffer.subarray(0, bytesRead)
    return {
      documentKey: extractDatanoaDocumentKey(slice),
      connectionId: extractDatanoaHeaderValue(slice, 'connectionId'),
    }
  } catch {
    return { documentKey: null, connectionId: null }
  } finally {
    await handle?.close().catch(() => {})
  }
}

async function scanManagedStudioDirOwners(
  studioDirReal: string
): Promise<{ ownersByLowerRelPath: Map<string, string>; existingLowerNames: Set<string> }> {
  const ownersByLowerRelPath = new Map<string, string>()
  const existingLowerNames = new Set<string>()
  try {
    const entries = await fs.promises.readdir(studioDirReal, { withFileTypes: true })
    for (const entry of entries) {
      existingLowerNames.add(entry.name.toLowerCase())
      if (entry.isSymbolicLink() || !entry.isFile()) continue
      if (!entry.name.toLowerCase().endsWith('.datanoa')) continue
      const relPath = normalizeStudioManagedDocPath(`.datanoa/${entry.name}`)
      if (!relPath) continue
      const fullPath = path.join(studioDirReal, entry.name)
      const st = await fs.promises.lstat(fullPath).catch(() => null)
      if (!st || st.isSymbolicLink() || !st.isFile()) continue
      const info = await readManagedDocHeaderInfo(fullPath, st)
      if (info.connectionId) {
        ownersByLowerRelPath.set(relPath.toLowerCase(), info.connectionId)
      }
    }
  } catch {
    // Best-effort directory ownership scan
  }
  return { ownersByLowerRelPath, existingLowerNames }
}

function isContainedInRoot(rootReal: string, candidateReal: string): boolean {
  const rel = path.relative(rootReal, candidateReal)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

async function safeUnlinkOwnedManagedDoc(
  workspacePath: string,
  relPath: string,
  expectedConnectionId: string
): Promise<boolean> {
  const cleanRel = normalizeStudioManagedDocPath(relPath)
  if (!cleanRel || !expectedConnectionId) return false
  try {
    const workspaceReal = await fs.promises.realpath(workspacePath)
    const studioDir = path.join(workspaceReal, '.datanoa')
    const studioDirStat = await fs.promises.lstat(studioDir)
    if (studioDirStat.isSymbolicLink() || !studioDirStat.isDirectory()) return false
    const studioDirReal = await fs.promises.realpath(studioDir)
    if (!isContainedInRoot(workspaceReal, studioDirReal)) return false
    const dirIdentity = await fs.promises.lstat(studioDirReal)
    const fileName = cleanRel.slice('.datanoa/'.length)
    const fullPath = path.join(studioDirReal, fileName)
    const fileStat = await fs.promises.lstat(fullPath)
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) return false
    const realFile = await fs.promises.realpath(fullPath)
    if (!isContainedInRoot(studioDirReal, realFile)) return false
    const info = await readManagedDocHeaderInfo(fullPath, fileStat)
    if (info.connectionId !== expectedConnectionId) return false
    // Re-verify directory identity & target file inode immediately before unlink to narrow TOCTOU
    const dirCheck = await fs.promises.lstat(studioDirReal)
    if (dirCheck.isSymbolicLink() || !dirCheck.isDirectory() || dirCheck.dev !== dirIdentity.dev || dirCheck.ino !== dirIdentity.ino) {
      return false
    }
    const fileCheck = await fs.promises.lstat(fullPath)
    if (fileCheck.isSymbolicLink() || !fileCheck.isFile() || fileCheck.dev !== fileStat.dev || fileCheck.ino !== fileStat.ino) {
      return false
    }
    await fs.promises.unlink(fullPath)
    return true
  } catch {
    return false
  }
}

export async function openStudioDocumentInOrca(
  orca: OrcaWorkerApi,
  options?: {
    connectionId?: string
    table?: string
    schema?: string
    sql?: string
    viewMode?: StudioViewMode
    action?: 'import'
    workspaceId?: string
  },
  sessionManager?: SessionManager,
  intentStore?: StudioOpenIntentStore,
  tabRegistry?: StudioTabRegistry
): Promise<{
  ok: boolean
  path?: string
  message?: string
  navToken?: string
  documentKey?: string | null
  deduplicated?: boolean
  dedupeReason?: 'same-connection' | 'same-target'
  resolvedConnectionId?: string
  resolvedConnectionName?: string
  tabTitle?: string
  code?: 'workspace_required' | 'workspace_not_found' | 'workspace_ambiguous' | 'document_create_unavailable'
}> {
  const intentSequence = intentStore ? intentStore.nextSequence() : 0
  try {
    if (!orca.host || typeof orca.host.call !== 'function') {
      return {
        ok: false,
        code: 'workspace_required',
        message: 'Open a local workspace folder in Orca to launch Full Studio.',
      }
    }

    const requestedWorkspaceId =
      typeof options?.workspaceId === 'string' ? options.workspaceId.trim() : ''
    interface WorkspaceReadContext {
      workspaceId?: unknown
      workspaceListId?: unknown
      displayName?: unknown
      branch?: unknown
    }
    let ctx: WorkspaceReadContext | null = null
    if (!requestedWorkspaceId) {
      try {
        const rawCtx = await orca.host.call('workspace.readContext')
        ctx = rawCtx && typeof rawCtx === 'object' ? (rawCtx as WorkspaceReadContext) : null
      } catch {
        ctx = null
      }
    }

    const listResult = (await orca.host.call('workspace.list')) as StudioWorkspaceList | null
    const workspaces = Array.isArray(listResult?.workspaces)
      ? listResult.workspaces.filter((workspace) => workspace && typeof workspace.id === 'string')
      : []
    const localWorkspaces = workspaces.filter(
      (w) =>
        Boolean(w) &&
        typeof w.path === 'string' &&
        w.path.trim().length > 0 &&
        isLocalWorkspaceHost(w.hostId)
    )
    if (localWorkspaces.length === 0) {
      return {
        ok: false,
        code: 'workspace_required',
        message: 'Open a local workspace folder in Orca to launch Full Studio.',
      }
    }

    let target: (typeof localWorkspaces)[number] | undefined
    const contextWorkspaceId =
      normalizeStudioWorkspaceId(ctx?.workspaceListId) || normalizeStudioWorkspaceId(ctx?.workspaceId)
    const targetWorkspaceId = requestedWorkspaceId || contextWorkspaceId
    if (targetWorkspaceId) {
      const matches = findWorkspaceMatches(workspaces, targetWorkspaceId, listResult?.truncated)
      if (matches.length > 1) {
        return {
          ok: false,
          code: 'workspace_ambiguous',
          message: 'Multiple workspaces match the requested workspace ID.',
        }
      }
      if (!matches.length || !localWorkspaces.includes(matches[0])) {
        return {
          ok: false,
          code: 'workspace_not_found',
          message: 'The requested workspace is not an open local workspace. Open that workspace folder in Orca and retry.',
        }
      }
      target = matches[0]
    } else if (listResult?.truncated) {
      return {
        ok: false,
        code: 'workspace_required',
        message: 'Select a workspace explicitly to launch Full Studio.',
      }
    } else {
      const ctxName = ctx && typeof ctx.displayName === 'string' ? ctx.displayName.trim() : ''
      const ctxBranch = ctx && typeof ctx.branch === 'string' ? ctx.branch : ''
      const matches = ctxName
        ? localWorkspaces.filter((w) => w.name === ctxName && (!ctxBranch || w.branch === ctxBranch))
        : localWorkspaces
      if (matches.length === 0 || matches.length > 1) {
        return {
          ok: false,
          code: !ctxName ? 'workspace_required' : matches.length ? 'workspace_ambiguous' : 'workspace_not_found',
          message: 'Select a local workspace explicitly to launch Full Studio.',
        }
      }
      target = matches[0]
    }

    const assertContainedRegularOrMissing = async (
      rootReal: string,
      targetPath: string,
      label: string
    ): Promise<fs.Stats | null> => {
      let st: fs.Stats
      try {
        st = await fs.promises.lstat(targetPath)
      } catch (err: unknown) {
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
        if (code === 'ENOENT') return null
        throw err
      }
      if (st.isSymbolicLink()) {
        throw createHostError('not_permitted', `${label} must not be a symbolic link`)
      }
      if (!st.isFile()) {
        throw createHostError('not_permitted', `${label} must be a regular file`)
      }
      const realTarget = await fs.promises.realpath(targetPath)
      if (!isContainedInRoot(rootReal, realTarget)) {
        throw createHostError('not_permitted', `${label} escapes the workspace directory`)
      }
      return st
    }

    const assertStudioDirIdentity = async (
      dirReal: string,
      identity: fs.Stats
    ): Promise<void> => {
      const current = await fs.promises.lstat(dirReal)
      if (current.isSymbolicLink() || !current.isDirectory()) {
        throw createHostError('not_permitted', '.datanoa must be a regular directory')
      }
      if (current.dev !== identity.dev || current.ino !== identity.ino) {
        throw createHostError('conflict', '.datanoa changed while opening Studio')
      }
      const realCurrent = await fs.promises.realpath(dirReal)
      if (normalizePathForCompare(realCurrent) !== normalizePathForCompare(dirReal)) {
        throw createHostError('not_permitted', '.datanoa escapes the workspace root')
      }
    }

    const publishStudioDocumentExclusive = async (
      dirReal: string,
      identity: fs.Stats,
      targetPath: string,
      fileContent: string,
      docLabel = STUDIO_DOCUMENT_REL_PATH
    ): Promise<{ created: boolean }> => {
      await assertStudioDirIdentity(dirReal, identity)
      const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}`
      const tempFile = await fs.promises.open(tmpPath, 'wx', 0o600)
      let tmpStat: fs.Stats | null = null
      try {
        tmpStat = await tempFile.stat()
        await tempFile.writeFile(fileContent, 'utf8')
        await tempFile.close()
        await assertStudioDirIdentity(dirReal, identity)
        const alreadyPresent = await assertContainedRegularOrMissing(
          dirReal,
          targetPath,
          docLabel
        )
        if (alreadyPresent) return { created: false }
        try {
          await fs.promises.link(tmpPath, targetPath)
          return { created: true }
        } catch (err: unknown) {
          const code = readFsErrorCode(err)
          if (code === 'EEXIST') {
            const raced = await assertContainedRegularOrMissing(
              dirReal,
              targetPath,
              docLabel
            )
            if (raced) return { created: false }
            throw err
          }
          if (!HARD_LINK_UNSUPPORTED_CODES.has(code)) throw err
          throw createHostError(
            'unavailable',
            'This filesystem does not support exclusive Studio document creation (hard links).'
          )
        }
      } finally {
        await tempFile.close().catch(() => {})
        try {
          if (tmpStat) {
            const current = await fs.promises.lstat(tmpPath)
            if (current.dev === tmpStat.dev && current.ino === tmpStat.ino) {
              await fs.promises.unlink(tmpPath)
            }
          }
        } catch {
          // Best-effort temp cleanup
        }
      }
    }

    const readStudioDocumentKey = async (
      targetPath: string,
      expectedIdentity?: { dev: number; ino: number }
    ): Promise<string | null> => {
      const info = await readManagedDocHeaderInfo(targetPath, expectedIdentity)
      return info.documentKey
    }

    const workspaceReal = await fs.promises.realpath(target.path)
    const studioDir = path.join(workspaceReal, '.datanoa')
    let studioDirStat: fs.Stats | null = null
    try {
      studioDirStat = await fs.promises.lstat(studioDir)
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
      if (code !== 'ENOENT') throw err
    }
    if (studioDirStat) {
      if (studioDirStat.isSymbolicLink() || !studioDirStat.isDirectory()) {
        throw createHostError(
          'not_permitted',
          'Refusing to open Studio because .datanoa is a symbolic link or not a directory'
        )
      }
    } else {
      await fs.promises.mkdir(studioDir, { recursive: true })
      const createdStat = await fs.promises.lstat(studioDir)
      if (createdStat.isSymbolicLink() || !createdStat.isDirectory()) {
        throw createHostError(
          'not_permitted',
          'Refusing to open Studio because .datanoa is a symbolic link or not a directory'
        )
      }
    }
    const studioDirReal = await fs.promises.realpath(studioDir)
    if (!isContainedInRoot(workspaceReal, studioDirReal)) {
      throw createHostError('not_permitted', '.datanoa directory escapes the workspace root')
    }
    const studioDirIdentity = await fs.promises.lstat(studioDirReal)

    const gitignorePath = path.join(studioDirReal, '.gitignore')
    const existingGitignore = await assertContainedRegularOrMissing(
      studioDirReal,
      gitignorePath,
      '.datanoa/.gitignore'
    )
    if (!existingGitignore) {
      await fs.promises.writeFile(gitignorePath, '*\n', { encoding: 'utf8', flag: 'wx' }).catch((err: unknown) => {
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
        if (code !== 'EEXIST') throw err
      })
    }

    const fileNameFallback = STUDIO_DOCUMENT_FILE_NAME

    let resolvedConnectionId =
      typeof options?.connectionId === 'string' && options.connectionId.trim().length > 0
        ? options.connectionId.trim()
        : ''

    if (!resolvedConnectionId && sessionManager) {
      const savedList = (await sessionManager.getStoredConnections()).filter(
        (c) => c && typeof c.id === 'string' && c.id.length > 0 && !c.id.startsWith('ws_')
      )
      const storedActiveId = await orca.storage.get(ACTIVE_CONNECTION_STORAGE_KEY)
      if (
        typeof storedActiveId === 'string' &&
        storedActiveId.trim().length > 0 &&
        savedList.some((c) => c.id === storedActiveId)
      ) {
        resolvedConnectionId = storedActiveId
      } else if (savedList[0]?.id) {
        resolvedConnectionId = savedList[0].id
      }
    }

    const profile =
      resolvedConnectionId && sessionManager
        ? await sessionManager.findProfile(resolvedConnectionId)
        : null

    let resolvedSchema =
      typeof options?.schema === 'string' && options.schema.trim().length > 0
        ? options.schema.trim()
        : undefined
    if (!resolvedSchema && resolvedConnectionId && !options?.table) {
      const persistedSchemas = await readPersistedSelectedSchemas(orca)
      const remembered = persistedSchemas[resolvedConnectionId]?.schema
      if (typeof remembered === 'string' && remembered.trim().length > 0) {
        resolvedSchema = remembered.trim()
      }
    }

    const validViewMode = normalizeStudioViewMode(options?.viewMode)
    const studioAction = options?.action === 'import' ? 'import' : undefined
    const navToken = randomUUID()
    const folderIdentity = target.kind === 'folder' ? folderWorkspaceIdentity(target.id) : ''
    const hasUniqueFolderIdentity = Boolean(
      folderIdentity &&
        !listResult?.truncated &&
        workspaces.filter((workspace) => workspaceIdsMatch(workspace.id, target.id)).length === 1
    )

    const profileWantsNamedTab = Boolean(
      profile &&
        resolvedConnectionId &&
        sanitizeConnectionTabBaseName(profile.name, profile.id).toLowerCase() !== 'studio'
    )
    const staleTabsToSupersede: Array<{
      connectionId: string
      docPath: string
      documentKey: string
    }> = []

    const verifyManagedDocExistsOnDisk = async (relCandidate: string): Promise<boolean> => {
      const safeRel = normalizeStudioManagedDocPath(relCandidate)
      if (!safeRel) return false
      const candName = safeRel.slice('.datanoa/'.length)
      const candFull = path.join(studioDirReal, candName)
      try {
        const st = await assertContainedRegularOrMissing(studioDirReal, candFull, safeRel)
        return Boolean(st)
      } catch {
        return false
      }
    }

    // Deduplication Check 1: same connectionId already open in a live Studio tab of this workspace.
    if (tabRegistry && resolvedConnectionId) {
      const existingLive = tabRegistry.findLiveTabByConnection(target.id, resolvedConnectionId)
      const safeLivePath = existingLive ? normalizeStudioManagedDocPath(existingLive.docPath) : ''
      if (existingLive && safeLivePath) {
        const liveFileExists = await verifyManagedDocExistsOnDisk(safeLivePath)
        if (!liveFileExists) {
          // Never call editor.open on a deleted/missing file (prevents Orca ENOENT tab error).
          tabRegistry.unregisterByPanel(existingLive.panelId)
        } else {
          const isStaleLegacy = profileWantsNamedTab && isLegacyStudioDocPath(safeLivePath)
          const isStalePreRename = Boolean(
            profile && !isLegacyStudioDocPath(safeLivePath) && !doesManagedDocPathMatchProfile(safeLivePath, profile)
          )
          if (isStaleLegacy || isStalePreRename) {
            staleTabsToSupersede.push({
              connectionId: existingLive.connectionId,
              docPath: safeLivePath,
              documentKey: existingLive.documentKey,
            })
          } else {
            const dedupedIntent: StudioOpenIntent = {
              connectionId: existingLive.connectionId,
              table: options?.table || null,
              schema: resolvedSchema || null,
              ...(validViewMode ? { viewMode: validViewMode } : {}),
              ...(studioAction ? { action: studioAction } : {}),
              navToken,
              workspaceId: target.id,
              docPath: safeLivePath,
              documentKey: existingLive.documentKey,
              sequence: intentSequence,
            }
            try {
              await orca.host.call('workspace.open', { workspaceId: target.id })
            } catch {
              // Ignore if workspace is already focused
            }
            await orca.host.call('editor.open', {
              workspaceId: target.id,
              path: safeLivePath,
            })
            if (intentStore) {
              intentStore.record(dedupedIntent, hasUniqueFolderIdentity ? folderIdentity : undefined)
            }
            const currentIntent = intentStore ? intentStore.current(target.id, safeLivePath) : null
            if (!intentStore || (currentIntent && currentIntent.navToken === navToken)) {
              try {
                orca.panels?.post?.('studio.opened', dedupedIntent)
              } catch {
                // Optional event bus
              }
            }
            return {
              ok: true,
              path: safeLivePath,
              navToken,
              documentKey: existingLive.documentKey,
              deduplicated: true,
              dedupeReason: 'same-connection',
              resolvedConnectionId: existingLive.connectionId,
              resolvedConnectionName: profile?.name,
              tabTitle: path.basename(safeLivePath),
            }
          }
        }
      }
    }

    // Deduplication Check 2: a different profile pointing to the EXACT same physical DB is already open in this workspace.
    if (tabRegistry && profile) {
      const physicalTargetKey = computePhysicalTargetKey(profile)
      if (physicalTargetKey) {
        const existingSameTarget = tabRegistry.findLiveTabByPhysicalTarget(target.id, physicalTargetKey)
        const safeTargetPath = existingSameTarget
          ? normalizeStudioManagedDocPath(existingSameTarget.docPath)
          : ''
        if (existingSameTarget && safeTargetPath) {
          const targetFileExists = await verifyManagedDocExistsOnDisk(safeTargetPath)
          if (!targetFileExists) {
            tabRegistry.unregisterByPanel(existingSameTarget.panelId)
          } else if (profileWantsNamedTab && isLegacyStudioDocPath(safeTargetPath)) {
            if (!staleTabsToSupersede.some((t) => t.documentKey === existingSameTarget.documentKey)) {
              staleTabsToSupersede.push({
                connectionId: existingSameTarget.connectionId,
                docPath: safeTargetPath,
                documentKey: existingSameTarget.documentKey,
              })
            }
          } else {
            const existingProfile = sessionManager
              ? await sessionManager.findProfile(existingSameTarget.connectionId)
              : null
            const existingName = existingProfile?.name || existingSameTarget.connectionId
            try {
              await orca.host.call('workspace.open', { workspaceId: target.id })
            } catch {
              // Ignore if workspace is already focused
            }
            await orca.host.call('editor.open', {
              workspaceId: target.id,
              path: safeTargetPath,
            })
            return {
              ok: true,
              path: safeTargetPath,
              navToken,
              documentKey: existingSameTarget.documentKey,
              deduplicated: true,
              dedupeReason: 'same-target',
              resolvedConnectionId: existingSameTarget.connectionId,
              resolvedConnectionName: existingName,
              tabTitle: path.basename(safeTargetPath),
              message: `Focused existing tab "${existingName}" connected to the same database.`,
            }
          }
        }
      }
    }

    const studioId = randomUUID()
    const sanitizeHeaderVal = (raw: string): string => raw.replace(/[\r\n\0]+/g, ' ').trim()

    // Resolve managed document path FIRST so the exact `.datanoa/<Connection Name>.datanoa`
    // path can also be embedded into the document header for sandboxed Orca custom editor frames
    // (where `EditorSession` exposes file text but not the file path).
    let relPath = STUDIO_DOCUMENT_REL_PATH
    let fileName = fileNameFallback
    if (profile && resolvedConnectionId) {
      const wsDocMap = await readWorkspaceStudioDocMap(orca)
      const perWsDocs = wsDocMap[target.id] ?? {}
      const { ownersByLowerRelPath: diskOwners, existingLowerNames } =
        await scanManagedStudioDirOwners(studioDirReal)
      const mappedOwners = new Map<string, string>()
      for (const [cid, entry] of Object.entries(perWsDocs)) {
        mappedOwners.set(entry.docPath.toLowerCase(), cid)
      }
      const isOwnedByAnotherConnection = (candidateRelPath: string): boolean => {
        const lower = candidateRelPath.toLowerCase()
        const diskOwner = diskOwners.get(lower)
        if (diskOwner && diskOwner !== resolvedConnectionId) return true
        const mappedOwner = mappedOwners.get(lower)
        if (mappedOwner && mappedOwner !== resolvedConnectionId) return true
        // Also avoid clobbering an unrelated existing `.datanoa/<file>.datanoa` that has no connectionId header
        if (!diskOwner && !mappedOwner) {
          const candidateName = candidateRelPath.slice('.datanoa/'.length).toLowerCase()
          if (existingLowerNames.has(candidateName)) {
            return true
          }
        }
        return false
      }

      const desiredRelPath = resolveUniqueManagedDocRelPath(profile, isOwnedByAnotherConnection)
      const existingMapped = perWsDocs[resolvedConnectionId]
      const mappedMatchesName = Boolean(
        existingMapped && doesManagedDocPathMatchProfile(existingMapped.docPath, profile)
      )

      if (mappedMatchesName && existingMapped) {
        const mappedName = existingMapped.docPath.slice('.datanoa/'.length)
        const mappedFull = path.join(studioDirReal, mappedName)
        const mappedStat = await assertContainedRegularOrMissing(
          studioDirReal,
          mappedFull,
          existingMapped.docPath
        )
        if (mappedStat) {
          const mappedHeader = await readManagedDocHeaderInfo(mappedFull, mappedStat)
          if (!mappedHeader.connectionId || mappedHeader.connectionId === resolvedConnectionId) {
            relPath = existingMapped.docPath
            fileName = mappedName
          } else {
            relPath = desiredRelPath
            fileName = desiredRelPath.slice('.datanoa/'.length)
          }
        } else {
          relPath = desiredRelPath
          fileName = desiredRelPath.slice('.datanoa/'.length)
        }
      } else {
        // Never unlink the previously mapped file here: Orca may still have that tab open in its
        // tab bar (no tabs.close API in Host API 1.10). Unlinking on open causes ENOENT in Orca;
        // superseded files are cleaned up safely when the old tab closes or the connection is deleted.
        relPath = desiredRelPath
        fileName = desiredRelPath.slice('.datanoa/'.length)
      }
    }

    const safeConnHeader = sanitizeHeaderVal(resolvedConnectionId)
    const safeDocPathHeader = sanitizeHeaderVal(relPath)
    const safeTableHeader = options?.table ? sanitizeHeaderVal(options.table) : ''
    const safeSchemaHeader = resolvedSchema ? sanitizeHeaderVal(resolvedSchema) : ''
    const headerLines = [
      `-- datanoa: connectionId=${safeConnHeader}`,
      `-- datanoa: studioId=${studioId}`,
      safeDocPathHeader ? `-- datanoa: docPath=${safeDocPathHeader}` : '',
      safeTableHeader ? `-- datanoa: table=${safeTableHeader}` : '',
      safeSchemaHeader ? `-- datanoa: schema=${safeSchemaHeader}` : '',
      validViewMode ? `-- datanoa: viewMode=${sanitizeHeaderVal(validViewMode)}` : '',
      studioAction ? `-- datanoa: action=${sanitizeHeaderVal(studioAction)}` : '',
      navToken ? `-- datanoa: navToken=${sanitizeHeaderVal(navToken)}` : '',
    ].filter(Boolean)

    const dialect = profile?.driver ?? 'postgres'
    const quotedTable = options?.table ? quoteIdentForDialect(options.table, dialect) : ''
    const qualifiedTable =
      quotedTable &&
      resolvedSchema &&
      !((dialect === 'sqlite' || dialect === 'libsql' || dialect === 'd1') && resolvedSchema === 'main') &&
      resolvedSchema !== 'public'
        ? `${quoteIdentForDialect(resolvedSchema, dialect)}.${quotedTable}`
        : quotedTable

    const defaultSql =
      options?.sql ||
      (dialect === 'redis'
        ? 'SCAN 0 MATCH * COUNT 50'
        : dialect === 'mongodb'
          ? options?.table
            ? `db.getCollection(${JSON.stringify(options.table)}).find({}).limit(100);`
            : 'db.stats();'
          : dialect === 'mssql'
            ? qualifiedTable
              ? `SELECT TOP 100 * FROM ${qualifiedTable};`
              : '-- Datanoa SQL Studio\nSELECT 1;\n'
            : dialect === 'oracle'
              ? qualifiedTable
                ? `SELECT * FROM ${qualifiedTable} FETCH FIRST 100 ROWS ONLY;`
                : '-- Datanoa SQL Studio\nSELECT 1 FROM DUAL;\n'
              : qualifiedTable
                ? `SELECT * FROM ${qualifiedTable} LIMIT 100;`
                : '-- Datanoa SQL Studio\nSELECT 1;\n')

    const content = `${headerLines.join('\n')}\n${defaultSql}\n`

    const fullFilePath = path.join(studioDirReal, fileName)
    const existingDocument = await assertContainedRegularOrMissing(
      studioDirReal,
      fullFilePath,
      relPath
    )
    let documentKey: string | null = null
    if (existingDocument) {
      const existingInfo = await readManagedDocHeaderInfo(fullFilePath, existingDocument)
      if (
        profile &&
        resolvedConnectionId &&
        existingInfo.connectionId &&
        existingInfo.connectionId !== resolvedConnectionId
      ) {
        throw createHostError(
          'conflict',
          `Refusing to open ${relPath} because it is owned by another connection.`
        )
      }
      documentKey = existingInfo.documentKey
    } else {
      documentKey = studioId
      const published = await publishStudioDocumentExclusive(
        studioDirReal,
        studioDirIdentity,
        fullFilePath,
        content,
        relPath
      )
      if (!published.created) {
        const racedDocument = await assertContainedRegularOrMissing(
          studioDirReal,
          fullFilePath,
          relPath
        )
        documentKey = racedDocument
          ? await readStudioDocumentKey(fullFilePath, racedDocument)
          : null
      }
    }

    const intent: StudioOpenIntent = {
      connectionId: resolvedConnectionId || null,
      table: options?.table || null,
      schema: resolvedSchema || null,
      ...(validViewMode ? { viewMode: validViewMode } : {}),
      ...(studioAction ? { action: studioAction } : {}),
      navToken,
      workspaceId: target.id,
      docPath: relPath,
      documentKey,
      sequence: intentSequence,
    }

    try {
      await orca.host.call('workspace.open', { workspaceId: target.id })
    } catch {
      // Ignore if workspace is already open/focused
    }
    try {
      await orca.host.call('editor.open', {
        workspaceId: target.id,
        path: relPath,
      })
    } catch (err) {
      throw err
    }

    if (tabRegistry && documentKey) {
      // Clear any previous superseded mark if this exact file is intentionally reopened
      // (e.g. connection renamed `redis` -> `av` -> back to `redis`).
      tabRegistry.clearSupersededRecord(documentKey)
    }

    if (tabRegistry && staleTabsToSupersede.length > 0 && !isLegacyStudioDocPath(relPath)) {
      const nextDisplayName = profile?.name || resolvedConnectionId
      for (const staleTab of staleTabsToSupersede) {
        if (staleTab.docPath.toLowerCase() === relPath.toLowerCase()) continue
        tabRegistry.markTabsSuperseded(
          target.id,
          staleTab.connectionId,
          staleTab.docPath,
          relPath,
          nextDisplayName
        )
        try {
          orca.panels?.post?.('studio.tabSuperseded', {
            workspaceId: target.id,
            connectionId: staleTab.connectionId,
            oldDocPath: staleTab.docPath,
            oldDocumentKey: staleTab.documentKey,
            newDocPath: relPath,
            newConnectionName: nextDisplayName,
          })
        } catch {
          // Optional event bus
        }
      }
    }

    if (profile && resolvedConnectionId && documentKey && isValidStudioDocumentUuid(documentKey)) {
      await upsertWorkspaceStudioDocEntry(orca, target.id, resolvedConnectionId, {
        docPath: relPath,
        documentKey,
        updatedAt: Date.now(),
      })
    }

    if (intentStore) intentStore.record(intent, hasUniqueFolderIdentity ? folderIdentity : undefined)

    const currentIntent = intentStore ? intentStore.current(target.id, relPath) : null
    if (!intentStore || (currentIntent && currentIntent.navToken === navToken)) {
      try {
        orca.panels?.post?.('studio.opened', intent)
      } catch {
        // Optional event broadcast in minimal/test hosts
      }
    }
    return {
      ok: true,
      path: relPath,
      navToken,
      documentKey,
      resolvedConnectionId: resolvedConnectionId || undefined,
      resolvedConnectionName: profile?.name,
      tabTitle: path.basename(relPath),
    }
  } catch (err: unknown) {
    const msg = scrubCredentialsInText(err instanceof Error ? err.message : String(err))
    orca.log?.(`[Worker] studio.open failed: ${msg}`)
    if (readFsErrorCode(err) === 'unavailable') {
      return { ok: false, code: 'document_create_unavailable', message: msg }
    }
    return { ok: false, message: msg }
  }
}

export async function cleanupSupersededDocIfUnused(
  orca: Pick<OrcaWorkerApi, 'host'>,
  tabRegistry: StudioTabRegistry,
  record: { workspaceId: string; connectionId: string; oldDocPath: string; newDocPath: string }
): Promise<void> {
  if (!record.oldDocPath || isLegacyStudioDocPath(record.oldDocPath)) return
  if (record.oldDocPath.toLowerCase() === record.newDocPath.toLowerCase()) return
  if (tabRegistry.hasLiveTabAtPath(record.workspaceId, record.oldDocPath)) return
  try {
    const listResult = (await orca.host.call('workspace.list')) as StudioWorkspaceList | null
    const workspaces = Array.isArray(listResult?.workspaces) ? listResult.workspaces : []
    const ws = workspaces.find(
      (w) => w && w.path && isLocalWorkspaceHost(w.hostId) && workspaceIdsMatch(w.id, record.workspaceId)
    )
    if (!ws?.path) return
    await safeUnlinkOwnedManagedDoc(ws.path, record.oldDocPath, record.connectionId)
  } catch {
    // Best-effort cleanup on superseded tab close
  }
}

export async function migrateConnectionStudioDocsOnRename(
  orca: OrcaWorkerApi,
  sessionManager: SessionManager,
  tabRegistry: StudioTabRegistry,
  intentStore: StudioOpenIntentStore | undefined,
  prevProfile: ConnectionProfile,
  nextProfile: ConnectionProfile
): Promise<void> {
  if (!prevProfile?.id || !nextProfile?.id || prevProfile.id !== nextProfile.id) return
  const prevBase = sanitizeConnectionTabBaseName(prevProfile.name, prevProfile.id)
  const nextBase = sanitizeConnectionTabBaseName(nextProfile.name, nextProfile.id)
  const nextTargetKey = computePhysicalTargetKey(nextProfile)
  tabRegistry.updateConnectionPhysicalTarget(nextProfile.id, nextTargetKey)
  if (prevBase === nextBase) return

  const wsMap = await readWorkspaceStudioDocMap(orca)
  const liveTabs = tabRegistry.findLiveTabsByConnectionAcrossWorkspaces(nextProfile.id)

  let workspaces: StudioWorkspaceEntry[] = []
  try {
    const listResult = (await orca.host.call('workspace.list')) as StudioWorkspaceList | null
    if (Array.isArray(listResult?.workspaces)) {
      workspaces = listResult.workspaces
    }
  } catch {
    return
  }

  // Deduplicate affected workspaces by canonical workspace entry from `workspace.list`
  // so folder/UUID aliases never split a single workspace into two conflicting branches.
  const affectedWorkspaces = new Map<
    string,
    { ws: StudioWorkspaceEntry; liveTab?: { docPath: string; workspaceId: string }; mapKeys: string[]; mapDocPath?: string }
  >()
  const ensureBucket = (ws: StudioWorkspaceEntry) => {
    let bucket = affectedWorkspaces.get(ws.id)
    if (!bucket) {
      bucket = { ws, mapKeys: [] }
      affectedWorkspaces.set(ws.id, bucket)
    }
    return bucket
  }

  for (const tab of liveTabs) {
    const ws = workspaces.find(
      (w) => w && w.path && isLocalWorkspaceHost(w.hostId) && workspaceIdsMatch(w.id, tab.workspaceId)
    )
    if (!ws) continue
    const bucket = ensureBucket(ws)
    bucket.liveTab = { docPath: tab.docPath, workspaceId: tab.workspaceId }
  }
  for (const [mapWsId, perWs] of Object.entries(wsMap)) {
    const entry = perWs[nextProfile.id]
    if (!entry) continue
    const ws = workspaces.find(
      (w) => w && w.path && isLocalWorkspaceHost(w.hostId) && workspaceIdsMatch(w.id, mapWsId)
    )
    if (!ws) continue
    const bucket = ensureBucket(ws)
    bucket.mapKeys.push(mapWsId)
    if (!bucket.mapDocPath) bucket.mapDocPath = entry.docPath
  }
  if (affectedWorkspaces.size === 0) return

  for (const { ws, liveTab, mapKeys, mapDocPath } of affectedWorkspaces.values()) {
    const oldDocPath = liveTab?.docPath || mapDocPath || ''
    if (!oldDocPath) continue

    if (liveTab) {
      // Mark old live tab superseded first so openStudioDocumentInOrca creates & opens the new-named file
      // while leaving oldDocPath intact on disk until the user closes the old tab (prevents Orca ENOENT).
      const provisionalNewPath = `.datanoa/${nextBase}.datanoa`
      const supersededTabs = tabRegistry.markTabsSuperseded(
        ws.id,
        nextProfile.id,
        oldDocPath,
        provisionalNewPath,
        nextProfile.name
      )
      const opened = await openStudioDocumentInOrca(
        orca,
        { connectionId: nextProfile.id, workspaceId: ws.id },
        sessionManager,
        intentStore,
        tabRegistry
      )
      if (!opened.ok || !opened.path) {
        tabRegistry.restoreSupersededTabs(supersededTabs)
        continue
      }
      tabRegistry.updateSupersededNewPath(supersededTabs, opened.path)
      if (opened.path.toLowerCase() !== oldDocPath.toLowerCase()) {
        try {
          orca.panels?.post?.('studio.tabSuperseded', {
            workspaceId: ws.id,
            connectionId: nextProfile.id,
            oldDocPath,
            ...(supersededTabs[0]?.documentKey ? { oldDocumentKey: supersededTabs[0].documentKey } : {}),
            newDocPath: opened.path,
            newConnectionName: nextProfile.name,
          })
        } catch {
          // Optional event bus
        }
      }
    } else if (mapKeys.length > 0) {
      // Clear stale docMap mapping so the next open creates the newly-named file; do not unlink
      // oldDocPath eagerly in case Orca still holds an unmounted/restored tab for it (zero ENOENT).
      await workspaceStudioDocMapQueue.run(async () => {
        const latest = await readWorkspaceStudioDocMap(orca)
        let changed = false
        for (const mapWsId of mapKeys) {
          if (latest[mapWsId]?.[nextProfile.id]) {
            delete latest[mapWsId][nextProfile.id]
            if (Object.keys(latest[mapWsId]).length === 0) {
              delete latest[mapWsId]
            }
            changed = true
          }
        }
        if (changed) {
          await orca.storage.set(WORKSPACE_STUDIO_DOCS_STORAGE_KEY, latest as unknown as JsonValue).catch(() => {})
        }
      })
    }
  }
}

export async function cleanupConnectionStudioDocsOnDelete(
  orca: OrcaWorkerApi,
  tabRegistry: StudioTabRegistry,
  deletedConnectionId: string,
  deletedConnectionName?: string
): Promise<void> {
  if (!deletedConnectionId) return
  const liveTabs = tabRegistry.markConnectionDeleted(deletedConnectionId)
  const wsMap = await readWorkspaceStudioDocMap(orca)

  const docsToClean = new Map<string, Set<string>>()
  for (const tab of liveTabs) {
    if (!docsToClean.has(tab.workspaceId)) docsToClean.set(tab.workspaceId, new Set())
    docsToClean.get(tab.workspaceId)?.add(tab.docPath)
  }
  for (const [wsId, perWs] of Object.entries(wsMap)) {
    const entry = perWs[deletedConnectionId]
    if (entry?.docPath) {
      if (!docsToClean.has(wsId)) docsToClean.set(wsId, new Set())
      docsToClean.get(wsId)?.add(entry.docPath)
    }
  }

  if (docsToClean.size > 0) {
    try {
      const listResult = (await orca.host.call('workspace.list')) as StudioWorkspaceList | null
      const workspaces = Array.isArray(listResult?.workspaces) ? listResult.workspaces : []
      for (const [wsId, paths] of docsToClean.entries()) {
        const ws = workspaces.find((w) => w && workspaceIdsMatch(w.id, wsId))
        if (!ws || !ws.path || !isLocalWorkspaceHost(ws.hostId)) continue
        for (const relPath of paths) {
          await safeUnlinkOwnedManagedDoc(ws.path, relPath, deletedConnectionId)
        }
      }
    } catch {
      // Ignore host list failures on delete cleanup
    }
  }

  await workspaceStudioDocMapQueue.run(async () => {
    const latest = await readWorkspaceStudioDocMap(orca)
    let changed = false
    for (const [wsId, perWs] of Object.entries(latest)) {
      if (perWs[deletedConnectionId]) {
        delete perWs[deletedConnectionId]
        if (Object.keys(perWs).length === 0) {
          delete latest[wsId]
        }
        changed = true
      }
    }
    if (changed) {
      await orca.storage.set(WORKSPACE_STUDIO_DOCS_STORAGE_KEY, latest as unknown as JsonValue).catch(() => {})
    }
  })

  try {
    orca.panels?.post?.('studio.connectionDeleted', {
      connectionId: deletedConnectionId,
      ...(deletedConnectionName ? { connectionName: deletedConnectionName } : {}),
    })
  } catch {
    // Optional event bus
  }
}

export const STUDIO_CONSUMED_NAV_TOKENS_STORAGE_KEY = 'datanoa.consumedNavTokens'
const MAX_CONSUMED_NAV_TOKENS = 200

/**
 * Tracks one-shot Studio deep-link `navToken` consumption with bounded LRU storage persistence
 * so closing/reopening `.datanoa/studio.datanoa` across sessions or restarts never re-triggers stale links.
 */
export function createStudioNavTokenConsumer(
  orca: Pick<OrcaWorkerApi, 'storage'> & Partial<Pick<OrcaWorkerApi, 'host'>>
): (navToken: string) => Promise<{ consumed: boolean; alreadyConsumed: boolean }> {
  const seen = new Set<string>()
  let loaded = false
  let queue: Promise<void> = Promise.resolve()

  const ensureLoaded = async (): Promise<boolean> => {
    if (loaded) return true
    const isLiveDesktopHost =
      'host' in orca && Boolean(orca.host && typeof orca.host.call === 'function')
    try {
      let raw = await orca.storage.get(STUDIO_CONSUMED_NAV_TOKENS_STORAGE_KEY)
      if ((!Array.isArray(raw) || raw.length === 0) && isLiveDesktopHost) {
        const backup = await readHostConfigBackup()
        if (Array.isArray(backup?.consumedNavTokens) && backup.consumedNavTokens.length > 0) {
          raw = backup.consumedNavTokens as JsonValue
        }
      }
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (typeof item === 'string' && item.trim().length > 0) {
            seen.add(item.trim())
          }
        }
        while (seen.size > MAX_CONSUMED_NAV_TOKENS) {
          const oldest = seen.values().next().value
          if (oldest === undefined) break
          seen.delete(oldest)
        }
      }
      loaded = true
      return true
    } catch {
      if (isLiveDesktopHost) {
        const backup = await readHostConfigBackup()
        if (Array.isArray(backup?.consumedNavTokens)) {
          for (const item of backup.consumedNavTokens) {
            if (typeof item === 'string' && item.trim().length > 0) {
              seen.add(item.trim())
            }
          }
          loaded = true
          return true
        }
      }
      return false
    }
  }

  return async (navToken: string): Promise<{ consumed: boolean; alreadyConsumed: boolean }> => {
    const clean = typeof navToken === 'string' ? navToken.trim() : ''
    if (!clean) {
      return { consumed: false, alreadyConsumed: true }
    }
    let result = { consumed: false, alreadyConsumed: true }
    const run = queue.then(async () => {
      const isLoaded = await ensureLoaded()
      if (!isLoaded) {
        result = { consumed: false, alreadyConsumed: false }
        return
      }
      if (seen.has(clean)) {
        result = { consumed: false, alreadyConsumed: true }
        return
      }
      const nextTokens = Array.from(seen)
      nextTokens.push(clean)
      while (nextTokens.length > MAX_CONSUMED_NAV_TOKENS) {
        nextTokens.shift()
      }
      await orca.storage.set(STUDIO_CONSUMED_NAV_TOKENS_STORAGE_KEY, nextTokens)
      if ('host' in orca && orca.host && typeof orca.host.call === 'function') {
        void writeHostConfigBackupPatch({ consumedNavTokens: nextTokens })
      }
      seen.add(clean)
      while (seen.size > MAX_CONSUMED_NAV_TOKENS) {
        const oldest = seen.values().next().value
        if (oldest === undefined) break
        seen.delete(oldest)
      }
      result = { consumed: true, alreadyConsumed: false }
    })
    queue = run.catch(() => {})
    await run
    return result
  }
}

export interface QueryRuntimeTracker {
  readonly activeQuerySessions: Map<string, IDatabaseSession>
  markQueryPreCancelled(queryId: string): void
  consumePreCancelledQuery(queryId: string): boolean
  clear(): void
}

export function createQueryRuntimeTracker(): QueryRuntimeTracker {
  const activeQuerySessions = new Map<string, IDatabaseSession>()
  const preCancelledQueryIds = new Map<string, number>()

  const prunePreCancelledQueries = (now: number): void => {
    for (const [id, expiresAt] of preCancelledQueryIds.entries()) {
      if (expiresAt <= now) {
        preCancelledQueryIds.delete(id)
      }
    }
  }

  return {
    activeQuerySessions,
    markQueryPreCancelled(queryId: string): void {
      const now = Date.now()
      prunePreCancelledQueries(now)
      preCancelledQueryIds.set(queryId, now + PRE_CANCELLED_QUERY_TTL_MS)
    },
    consumePreCancelledQuery(queryId: string): boolean {
      const now = Date.now()
      const expiresAt = preCancelledQueryIds.get(queryId)
      if (expiresAt === undefined) {
        return false
      }
      preCancelledQueryIds.delete(queryId)
      return expiresAt > now
    },
    clear(): void {
      activeQuerySessions.clear()
      preCancelledQueryIds.clear()
    },
  }
}

export async function readClampedTimeoutSeconds(orca: OrcaWorkerApi): Promise<number> {
  const settingTimeout = Number(await orca.settings.get('queryTimeoutSeconds'))
  return Number.isFinite(settingTimeout) && settingTimeout > 0
    ? Math.max(1, Math.min(110, Math.floor(settingTimeout)))
    : 30
}

const CANCEL_SETTLE_GRACE_MS = 5_000

async function awaitCancelSettlement(
  session: IDatabaseSession,
  queryId: string,
  queryPromise: Promise<QueryResult>,
  graceMs = CANCEL_SETTLE_GRACE_MS
): Promise<void> {
  const cancelCall = Promise.resolve()
    .then(() => session.cancelQuery(queryId))
    .catch(() => {})
  const settledQuery = queryPromise.then(
    () => undefined,
    () => undefined
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.all([cancelCall, settledQuery]),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, graceMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function executeSessionQuery(
  tracker: QueryRuntimeTracker,
  session: IDatabaseSession,
  queryId: string,
  sql: string,
  maxRows: number,
  timeoutSeconds: number,
  signal: AbortSignal,
  cancelGraceMs = CANCEL_SETTLE_GRACE_MS
): Promise<QueryResult> {
  if (signal.aborted || tracker.consumePreCancelledQuery(queryId)) {
    throw createHostError('cancelled', 'Query execution was cancelled')
  }
  tracker.activeQuerySessions.set(queryId, session)

  const queryPromise = session.runQuery(queryId, sql, maxRows, Math.max(100, Math.round(timeoutSeconds * 1000)))
  queryPromise.catch(() => {})

  let abortCleanup: (() => void) | undefined
  const abortPromise = new Promise<QueryResult>((_, reject) => {
    const onAbort = () => {
      void awaitCancelSettlement(session, queryId, queryPromise, cancelGraceMs).finally(() => {
        reject(createHostError('cancelled', 'Query execution was cancelled'))
      })
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    abortCleanup = () => signal.removeEventListener('abort', onAbort)
  })
  abortPromise.catch(() => {})

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<QueryResult>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      void awaitCancelSettlement(session, queryId, queryPromise, cancelGraceMs).finally(() => {
        reject(createHostError('timeout', `Query timed out after ${timeoutSeconds}s`))
      })
    }, timeoutSeconds * 1000)
  })
  timeoutPromise.catch(() => {})

  try {
    return await Promise.race([queryPromise, abortPromise, timeoutPromise])
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle)
    }
    if (typeof abortCleanup === 'function') {
      abortCleanup()
    }
    tracker.activeQuerySessions.delete(queryId)
  }
}

export const SELECTED_SCHEMA_BY_CONN_STORAGE_KEY = 'datanoa.selectedSchemaByConn'
const MAX_PERSISTED_SCHEMA_SELECTIONS = 500

export interface PersistedSchemaSelectionEntry {
  schema: string
  updatedAt: number
}

export interface HostConfigBackupPayload {
  updatedAt?: number
  connections?: ConnectionProfile[]
  folderOrder?: string[]
  byodConfigs?: PersistedLocalDriverConfig[]
  savedQueries?: SavedQueryEntry[]
  panelViewState?: Record<string, unknown>
  studioViewState?: Record<string, unknown>
  tableDisplayState?: Record<string, TableDisplayStateEntry>
  erLayoutState?: Record<string, ErLayoutStateEntry>
  selectedSchemaByConn?: Record<string, PersistedSchemaSelectionEntry>
  consumedNavTokens?: string[]
}

const inMemoryUiSessionSnapshots = new Map<
  string,
  {
    viewState: Record<string, unknown> | null
    dataCache: Record<string, unknown> | null
    updatedAt: number
  }
>()
let inMemorySelectedSchemaByConn: Record<string, PersistedSchemaSelectionEntry> | null = null
const selectedSchemaStoreQueue = createSerializedQueue()

function normalizeUiSessionScopeKey(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 128 || isUnsafeObjectKey(trimmed)) return ''
  return trimmed
}

function uiSessionSnapshotMemKey(surface: 'panel' | 'studio', scopeKey?: string): string {
  const cleanScope = surface === 'studio' ? normalizeUiSessionScopeKey(scopeKey) : ''
  return cleanScope ? `studio:${cleanScope}` : surface
}

function pruneScopedStudioSnapshotsInMemory(): void {
  const scopedKeys = Array.from(inMemoryUiSessionSnapshots.keys()).filter((k) => k.startsWith('studio:'))
  while (scopedKeys.length > MAX_SCOPED_STUDIO_VIEW_STATES) {
    const oldestKey = scopedKeys.shift()
    if (!oldestKey) break
    inMemoryUiSessionSnapshots.delete(oldestKey)
  }
}

export function clearInMemoryUiSessionSnapshots(): void {
  inMemoryUiSessionSnapshots.clear()
  inMemorySelectedSchemaByConn = null
}

export function sanitizePersistedSchemaSelections(
  raw: unknown
): Record<string, PersistedSchemaSelectionEntry> {
  const out: Record<string, PersistedSchemaSelectionEntry> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  let count = 0
  for (const [k, v] of Object.entries(raw)) {
    const cleanConn = typeof k === 'string' ? k.trim() : ''
    if (!cleanConn || isUnsafeObjectKey(cleanConn)) continue
    if (typeof v === 'string') {
      const cleanSchema = v.trim()
      if (cleanSchema.length > 0) {
        out[cleanConn] = { schema: cleanSchema, updatedAt: 0 }
        if (++count >= MAX_PERSISTED_SCHEMA_SELECTIONS) break
      }
      continue
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const rec = v as { schema?: unknown; updatedAt?: unknown }
      const cleanSchema = typeof rec.schema === 'string' ? rec.schema.trim() : ''
      if (!cleanSchema) continue
      const updatedAt =
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt >= 0
          ? rec.updatedAt
          : 0
      out[cleanConn] = { schema: cleanSchema, updatedAt }
      if (++count >= MAX_PERSISTED_SCHEMA_SELECTIONS) break
    }
  }
  return out
}

export async function readPersistedSelectedSchemas(
  orca: Pick<OrcaWorkerApi, 'storage'> & Partial<Pick<OrcaWorkerApi, 'host'>>
): Promise<Record<string, PersistedSchemaSelectionEntry>> {
  if (inMemorySelectedSchemaByConn) {
    const copy: Record<string, PersistedSchemaSelectionEntry> = {}
    for (const [cid, entry] of Object.entries(inMemorySelectedSchemaByConn)) {
      if (isUnsafeObjectKey(cid)) continue
      copy[cid] = { ...entry }
    }
    return copy
  }
  let loaded: Record<string, PersistedSchemaSelectionEntry> = {}
  try {
    const raw = await orca.storage.get(SELECTED_SCHEMA_BY_CONN_STORAGE_KEY)
    loaded = sanitizePersistedSchemaSelections(raw)
  } catch {
    // Ignore storage read failure
  }
  const isLiveDesktopHost =
    'host' in orca && Boolean(orca.host && typeof orca.host.call === 'function')
  if (Object.keys(loaded).length === 0 && isLiveDesktopHost) {
    const backup = await readHostConfigBackup()
    if (backup?.selectedSchemaByConn) {
      loaded = sanitizePersistedSchemaSelections(backup.selectedSchemaByConn)
    }
  }
  inMemorySelectedSchemaByConn = loaded
  const copy: Record<string, PersistedSchemaSelectionEntry> = {}
  for (const [cid, entry] of Object.entries(loaded)) {
    copy[cid] = { ...entry }
  }
  return copy
}

function stripConnectionSchemaFromViewStateObj(
  view: Record<string, unknown>,
  cleanConn: string
): { mutated: boolean; nextView: Record<string, unknown> } {
  const nextView: Record<string, unknown> = { ...view }
  let mutated = false
  if (
    nextView.selectedSchemaByConn &&
    typeof nextView.selectedSchemaByConn === 'object' &&
    !Array.isArray(nextView.selectedSchemaByConn)
  ) {
    const map = { ...(nextView.selectedSchemaByConn as Record<string, unknown>) }
    if (cleanConn in map) {
      delete map[cleanConn]
      nextView.selectedSchemaByConn = map
      mutated = true
    }
  }
  if (
    nextView.selectedSchemaUpdatedAtByConn &&
    typeof nextView.selectedSchemaUpdatedAtByConn === 'object' &&
    !Array.isArray(nextView.selectedSchemaUpdatedAtByConn)
  ) {
    const tsMap = { ...(nextView.selectedSchemaUpdatedAtByConn as Record<string, unknown>) }
    if (cleanConn in tsMap) {
      delete tsMap[cleanConn]
      nextView.selectedSchemaUpdatedAtByConn = tsMap
      mutated = true
    }
  }
  if (nextView.activeConnectionId === cleanConn) {
    if ('selectedSchema' in nextView) {
      delete nextView.selectedSchema
      mutated = true
    }
    if ('activeSchema' in nextView) {
      delete nextView.activeSchema
      mutated = true
    }
    if ('activeTable' in nextView) {
      delete nextView.activeTable
      mutated = true
    }
  }
  return { mutated, nextView }
}

async function mergePersistedSelectedSchemas(
  orca: Pick<OrcaWorkerApi, 'storage'> & Partial<Pick<OrcaWorkerApi, 'host'>>,
  viewState: Record<string, unknown>
): Promise<void> {
  const rawMap =
    viewState.selectedSchemaByConn &&
    typeof viewState.selectedSchemaByConn === 'object' &&
    !Array.isArray(viewState.selectedSchemaByConn)
      ? (viewState.selectedSchemaByConn as Record<string, unknown>)
      : null
  const rawTsMap =
    viewState.selectedSchemaUpdatedAtByConn &&
    typeof viewState.selectedSchemaUpdatedAtByConn === 'object' &&
    !Array.isArray(viewState.selectedSchemaUpdatedAtByConn)
      ? (viewState.selectedSchemaUpdatedAtByConn as Record<string, unknown>)
      : null
  const fallbackConn =
    typeof viewState.activeConnectionId === 'string' ? viewState.activeConnectionId.trim() : ''
  const fallbackSchema =
    typeof viewState.selectedSchema === 'string'
      ? viewState.selectedSchema.trim()
      : typeof viewState.activeSchema === 'string'
        ? viewState.activeSchema.trim()
        : ''
  const viewUpdatedAt =
    typeof viewState.updatedAt === 'number' &&
    Number.isFinite(viewState.updatedAt) &&
    viewState.updatedAt >= 0
      ? viewState.updatedAt
      : 0

  const candidates: Array<{ connId: string; schema: string; updatedAt: number }> = []
  if (rawMap) {
    for (const [k, v] of Object.entries(rawMap)) {
      const cleanConn = typeof k === 'string' ? k.trim() : ''
      const cleanSchema = typeof v === 'string' ? v.trim() : ''
      if (!cleanConn || !cleanSchema) continue
      const rawEntryTs = rawTsMap ? rawTsMap[cleanConn] : undefined
      const entryTs = rawTsMap
        ? typeof rawEntryTs === 'number' && Number.isFinite(rawEntryTs) && rawEntryTs >= 0
          ? rawEntryTs
          : 0
        : viewUpdatedAt
      candidates.push({ connId: cleanConn, schema: cleanSchema, updatedAt: entryTs })
    }
  } else if (fallbackConn && fallbackSchema) {
    candidates.push({ connId: fallbackConn, schema: fallbackSchema, updatedAt: viewUpdatedAt })
  }
  if (candidates.length === 0) return

  await selectedSchemaStoreQueue.run(async () => {
    const current = await readPersistedSelectedSchemas(orca)
    let changed = false
    for (const { connId, schema, updatedAt } of candidates) {
      const existing = current[connId]
      if (!existing || updatedAt > existing.updatedAt) {
        current[connId] = { schema, updatedAt }
        changed = true
      }
    }
    if (!changed) return
    const bounded = sanitizePersistedSchemaSelections(current)
    inMemorySelectedSchemaByConn = bounded
    try {
      await orca.storage.set(SELECTED_SCHEMA_BY_CONN_STORAGE_KEY, bounded as unknown as JsonValue)
    } catch {
      // Ignore storage write failure
    }
    const isLiveDesktopHost =
      'host' in orca && Boolean(orca.host && typeof orca.host.call === 'function')
    if (isLiveDesktopHost) {
      void writeHostConfigBackupPatch({ selectedSchemaByConn: bounded })
    }
  })
}

export async function clearPersistedSelectedSchema(
  orca: Pick<OrcaWorkerApi, 'storage'> & Partial<Pick<OrcaWorkerApi, 'host'>>,
  connectionId: string
): Promise<void> {
  // Exact id match (validated non-blank, never trimmed) so `' c1 '` cannot clear `'c1'` schema state.
  const cleanConn = typeof connectionId === 'string' && connectionId.trim() ? connectionId : ''
  if (!cleanConn) return
  const isLiveDesktopHost =
    'host' in orca && Boolean(orca.host && typeof orca.host.call === 'function')
  await selectedSchemaStoreQueue.run(async () => {
    const current = await readPersistedSelectedSchemas(orca)
    if (cleanConn in current) {
      delete current[cleanConn]
      inMemorySelectedSchemaByConn = current
      try {
        await orca.storage.set(SELECTED_SCHEMA_BY_CONN_STORAGE_KEY, current as unknown as JsonValue)
      } catch {
        // Ignore storage write failure
      }
      if (isLiveDesktopHost) {
        void writeHostConfigBackupPatch({ selectedSchemaByConn: current })
      }
    }

    const backupPatch: Partial<HostConfigBackupPayload> = {}
    for (const surface of ['panel', 'studio'] as const) {
      const mem = inMemoryUiSessionSnapshots.get(surface)
      if (mem?.viewState && typeof mem.viewState === 'object') {
        const cleanedMem = stripConnectionSchemaFromViewStateObj(mem.viewState, cleanConn)
        if (cleanedMem.mutated) {
          inMemoryUiSessionSnapshots.set(surface, {
            ...mem,
            viewState: cleanedMem.nextView,
          })
        }
      }
      const storageKey =
        surface === 'panel' ? 'datanoa.panelViewState' : 'datanoa.studioViewState'
      try {
        const stored = await orca.storage.get(storageKey)
        if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
          const cleanedStored = stripConnectionSchemaFromViewStateObj(
            stored as Record<string, unknown>,
            cleanConn
          )
          if (cleanedStored.mutated) {
            await orca.storage.set(storageKey, cleanedStored.nextView as JsonValue)
            if (surface === 'panel') backupPatch.panelViewState = cleanedStored.nextView
            else backupPatch.studioViewState = cleanedStored.nextView
          }
        }
      } catch {
        // Ignore storage update error
      }
    }
    // Also prune connection-scoped Studio view state from worker RAM and persistent storage.
    inMemoryUiSessionSnapshots.delete(`studio:${cleanConn}`)
    try {
      const rawScoped = await orca.storage.get(SCOPED_STUDIO_VIEW_STATES_STORAGE_KEY)
      if (rawScoped && typeof rawScoped === 'object' && !Array.isArray(rawScoped)) {
        const scopedMap = { ...(rawScoped as Record<string, unknown>) }
        if (cleanConn in scopedMap) {
          delete scopedMap[cleanConn]
          await orca.storage.set(
            SCOPED_STUDIO_VIEW_STATES_STORAGE_KEY,
            scopedMap as unknown as JsonValue
          )
        }
      }
    } catch {
      // Ignore storage update error
    }
    if (isLiveDesktopHost && (backupPatch.panelViewState || backupPatch.studioViewState)) {
      void writeHostConfigBackupPatch(backupPatch)
    }
  })
}

function regexScrubUrlText(input: string): string {
  return scrubSensitiveText(input, { stripOpaqueFragment: true })
}

function scrubConnectionName(rawName: unknown): string {
  return scrubConnectionNameForStorage(rawName)
}

export function scrubCredentialsInText(raw: string): string {
  if (!raw) return ''
  return regexScrubUrlText(raw)
}

function extractWorkerErrorTlsContext(err: unknown): {
  rawCode?: unknown
  tlsCode?: string
  causeMessage?: string
} {
  if (!err || typeof err !== 'object') return {}
  const rec = err as { code?: unknown; cause?: unknown }
  const directCode = typeof rec.code === 'string' && rec.code.trim().length > 0 ? rec.code.trim() : undefined
  if (rec.cause && typeof rec.cause === 'object') {
    const causeRec = rec.cause as { code?: unknown; message?: unknown }
    const causeCode =
      typeof causeRec.code === 'string' && causeRec.code.trim().length > 0
        ? causeRec.code.trim()
        : undefined
    const causeMessage = typeof causeRec.message === 'string' ? causeRec.message : undefined
    return {
      rawCode: rec.code,
      tlsCode: directCode || causeCode,
      causeMessage,
    }
  }
  return { rawCode: rec.code, tlsCode: directCode }
}

export function formatActionableWorkerErrorMessage(rawMessage: string, err?: unknown): string {
  const scrubbed = scrubCredentialsInText(rawMessage)
  const ctx = extractWorkerErrorTlsContext(err)
  const direct = appendActionableTlsErrorHint(scrubbed, ctx.tlsCode)
  if (direct !== scrubbed || !ctx.causeMessage) {
    return direct
  }
  const causeCheck = appendActionableTlsErrorHint(ctx.causeMessage, ctx.tlsCode)
  if (causeCheck !== ctx.causeMessage && !scrubbed.includes(ACTIONABLE_TLS_CERT_ERROR_HINT)) {
    return `${scrubbed.trimEnd()} — ${ACTIONABLE_TLS_CERT_ERROR_HINT}`
  }
  return scrubbed
}

function isSshHostKeyVerificationError(err: Error): boolean {
  const code = (err as Error & { code?: unknown }).code
  return err.name === 'SshHostKeyVerificationError' || code === 'SSH_HOST_KEY_VERIFICATION_FAILED'
}

const TLS_FAILURE_KINDS: ReadonlySet<string> = new Set([
  'ServerRequiresTls',
  'ServerRefusedTls',
  'ServerRequiresStrict',
  'ServerRefusedStrict',
  'UnknownIssuer',
  'NameMismatch',
  'Expired',
  'NotYetValid',
  'Revoked',
  'HandshakeRejected',
  'CaFileInvalid',
  'ClientIdentityInvalid',
  'Other',
])

const TLS_REMEDY_ACTIONS: ReadonlySet<string> = new Set([
  'ChangeEncryption',
  'ChooseCaCert',
  'SetServerName',
])

const TLS_SSL_MODES: ReadonlySet<string> = new Set([
  'auto',
  'disable',
  'require',
  'verify-ca',
  'verify-full',
  'strict',
])

export function sanitizeTlsFailure(raw: unknown): TlsFailure | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined
  }
  const rec = raw as Record<string, unknown>
  if (typeof rec.kind !== 'string' || !TLS_FAILURE_KINDS.has(rec.kind)) {
    return undefined
  }
  const scrubField = (value: unknown, maxLen: number): string | undefined => {
    if (typeof value !== 'string') return undefined
    const cleaned = scrubCredentialsInText(stripControlChars(value)).trim()
    return cleaned.length > 0 ? cleaned.slice(0, maxLen) : undefined
  }
  const summary = scrubField(rec.summary, 400)
  if (!summary) {
    return undefined
  }
  const detail = scrubField(rec.detail, 1000)
  const remedy =
    typeof rec.remedy === 'string' && TLS_REMEDY_ACTIONS.has(rec.remedy)
      ? (rec.remedy as TlsRemedyAction)
      : undefined
  const suggestedSslMode =
    typeof rec.suggestedSslMode === 'string' && TLS_SSL_MODES.has(rec.suggestedSslMode)
      ? (rec.suggestedSslMode as SslMode)
      : undefined
  const suggestedServerName = scrubField(rec.suggestedServerName, 255)
  const certificateSubject = scrubField(rec.certificateSubject, 400)
  const certificateIssuer = scrubField(rec.certificateIssuer, 400)
  const validFrom = scrubField(rec.validFrom, 128)
  const validTo = scrubField(rec.validTo, 128)
  const fingerprintSha256 = scrubField(rec.fingerprintSha256, 128)
  const certificateSan = Array.isArray(rec.certificateSan)
    ? rec.certificateSan
        .slice(0, 32)
        .map((item) => scrubField(item, 255))
        .filter((item): item is string => Boolean(item))
    : undefined

  return {
    kind: rec.kind as TlsFailureKind,
    summary,
    canRetryWithFix: Boolean(rec.canRetryWithFix),
    ...(detail !== undefined ? { detail } : {}),
    ...(remedy !== undefined ? { remedy } : {}),
    ...(suggestedSslMode !== undefined ? { suggestedSslMode } : {}),
    ...(suggestedServerName !== undefined ? { suggestedServerName } : {}),
    ...(certificateSubject !== undefined ? { certificateSubject } : {}),
    ...(certificateIssuer !== undefined ? { certificateIssuer } : {}),
    ...(certificateSan && certificateSan.length > 0 ? { certificateSan } : {}),
    ...(validFrom !== undefined ? { validFrom } : {}),
    ...(validTo !== undefined ? { validTo } : {}),
    ...(fingerprintSha256 !== undefined ? { fingerprintSha256 } : {}),
  }
}

export function scrubAndEnhanceWorkerError(err: unknown): unknown {
  if (err instanceof Error) {
    const rawMsg = err.message
    const nextMsg = formatActionableWorkerErrorMessage(rawMsg, err)
    if (isSshHostKeyVerificationError(err)) {
      if (nextMsg !== rawMsg) {
        try {
          err.message = nextMsg
        } catch {
          const clone = Object.create(Object.getPrototypeOf(err)) as Error & Record<string, unknown>
          Object.assign(clone, err)
          clone.message = nextMsg
          clone.name = err.name
          return clone
        }
      }
      return err
    }
    if (nextMsg === rawMsg) {
      return err
    }
    const sanitized = new Error(nextMsg)
    sanitized.name = err.name
    const rec = err as Error & {
      code?: unknown
      errno?: unknown
      sqlState?: unknown
      syscall?: unknown
      address?: unknown
      port?: unknown
      severity?: unknown
      position?: unknown
      tlsFailure?: unknown
      sshChallenge?: unknown
    }
    const sanitizedRec = sanitized as Error & {
      code?: unknown
      errno?: unknown
      sqlState?: unknown
      syscall?: unknown
      address?: unknown
      port?: unknown
      severity?: unknown
      position?: unknown
      tlsFailure?: unknown
      sshChallenge?: unknown
    }
    if (rec.code !== undefined) sanitizedRec.code = rec.code
    if (typeof rec.errno === 'number' && Number.isFinite(rec.errno)) sanitizedRec.errno = rec.errno
    if (typeof rec.sqlState === 'string' && rec.sqlState.trim()) sanitizedRec.sqlState = rec.sqlState
    if (typeof rec.syscall === 'string' && rec.syscall.trim()) sanitizedRec.syscall = rec.syscall
    if (typeof rec.address === 'string' && rec.address.trim()) sanitizedRec.address = rec.address
    if (typeof rec.port === 'number' && Number.isFinite(rec.port)) sanitizedRec.port = rec.port
    if (typeof rec.severity === 'string' && rec.severity.trim()) sanitizedRec.severity = rec.severity
    if (typeof rec.position === 'string' || typeof rec.position === 'number') {
      sanitizedRec.position = rec.position
    }
    const safeTlsFailure = sanitizeTlsFailure(rec.tlsFailure)
    if (safeTlsFailure !== undefined) {
      sanitizedRec.tlsFailure = safeTlsFailure
    }
    if (rec.sshChallenge !== undefined) {
      sanitizedRec.sshChallenge = sanitizeJsonPayload(rec.sshChallenge)
    }
    return copyFailedStatementMeta(err, sanitized)
  }
  if (err !== null && typeof err === 'object' && 'message' in err) {
    const obj = err as Record<string, unknown>
    return {
      ...obj,
      message: formatActionableWorkerErrorMessage(String(obj.message ?? ''), err),
    }
  }
  return formatActionableWorkerErrorMessage(String(err))
}

function scrubLibsqlUrlDraft(raw: unknown): string {
  return scrubLibsqlUrl(raw, scrubSensitiveUrlDraft)
}

function scrubSensitiveUrlDraft(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const preScrubbed = regexScrubUrlText(trimmed)
  const urlScrubbed = scrubUrlCredentials(preScrubbed)
  if (urlScrubbed !== undefined) {
    let cleaned = urlScrubbed
    try {
      const parsed = new URL(cleaned)
      let mutated = false
      for (const key of Array.from(parsed.searchParams.keys())) {
        if (isSensitiveUriParamKey(key)) {
          parsed.searchParams.delete(key)
          mutated = true
        }
      }
      if (parsed.hash.length > 1) {
        const cleanedHash = parsed.hash
          .slice(1)
          .split('&')
          .filter((pair) => {
            const eqIdx = pair.indexOf('=')
            if (eqIdx <= 0) return true
            const key = pair.slice(0, eqIdx)
            if (isSensitiveUriParamKey(key)) {
              mutated = true
              return false
            }
            return true
          })
          .join('&')
        if (mutated) {
          parsed.hash = cleanedHash ? `#${cleanedHash}` : ''
        }
      }
      if (mutated) cleaned = parsed.toString()
    } catch {
      cleaned = regexScrubUrlText(cleaned)
    }
    return cleaned
  }
  return preScrubbed
}

function hasSensitiveDraftOrFilterSql(value: string): boolean {
  try {
    if (detectRecognizableSqlCredential(value) !== null) {
      return true
    }
  } catch {
    // Ignore credential detector error
  }
  return containsSensitiveSqlText(value)
}

function scrubConsoleTabsObject(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw
  }
  const ct = { ...(raw as Record<string, unknown>) }
  if (Array.isArray(ct.tabs)) {
    ct.tabs = ct.tabs.map((tab) => {
      if (!tab || typeof tab !== 'object' || Array.isArray(tab)) return tab
      const rec = { ...(tab as Record<string, unknown>) }
      if (typeof rec.sql === 'string' && rec.sql.trim().length > 0) {
        if (hasSensitiveDraftOrFilterSql(rec.sql)) {
          rec.sql = ''
        }
      }
      delete rec.pageData
      delete rec.lastSqlResult
      delete rec.rows
      delete rec.resultSets
      delete rec.rawText
      delete rec.explainPlan
      if (rec.executionError !== undefined && rec.executionError !== null) {
        rec.executionError = scrubExecutionErrorForStorage(rec.executionError)
      }
      if (rec.error !== undefined && rec.error !== null) {
        rec.error = scrubExecutionErrorForStorage(rec.error)
      }
      if (rec.errorMessage !== undefined && rec.errorMessage !== null) {
        rec.errorMessage = scrubExecutionErrorForStorage(rec.errorMessage)
      }
      return rec
    })
  }
  return ct
}

function scrubSshJumpHostDraftArray(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw
  const out: Record<string, unknown>[] = []
  for (const hop of raw) {
    if (!hop || typeof hop !== 'object' || Array.isArray(hop)) continue
    const rec = hop as Record<string, unknown>
    const safeHop: Record<string, unknown> = {}
    if (typeof rec.hopId === 'string') safeHop.hopId = rec.hopId
    if (typeof rec.host === 'string') safeHop.host = rec.host
    if (typeof rec.port === 'number' && Number.isFinite(rec.port)) safeHop.port = rec.port
    if (typeof rec.user === 'string') safeHop.user = rec.user
    if (rec.authMethod === 'agent' || rec.authMethod === 'key' || rec.authMethod === 'password') {
      safeHop.authMethod = rec.authMethod
    }
    if (typeof rec.privateKeyPath === 'string') safeHop.privateKeyPath = rec.privateKeyPath
    if (typeof rec.hasPassphrase === 'boolean') safeHop.hasPassphrase = rec.hasPassphrase
    if (typeof rec.hasPassword === 'boolean') safeHop.hasPassword = rec.hasPassword
    out.push(safeHop)
  }
  return out
}

function scrubExecutionErrorForStorage(value: unknown): unknown {
  return scrubErrorValueForStorage(value)
}

function stripSecretsFromViewState(
  viewState: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...viewState }
  delete out.sshJumpHopSecrets
  delete out.pageData
  delete out.lastSqlResult
  delete out.rows
  delete out.resultSets
  delete out.rawText
  delete out.explainPlan
  if ('executionError' in out && out.executionError !== undefined) {
    out.executionError = scrubExecutionErrorForStorage(out.executionError)
  }
  if (Array.isArray(out.sshJumpHosts)) {
    out.sshJumpHosts = scrubSshJumpHostDraftArray(out.sshJumpHosts)
  }
  if (typeof out.sqlDraft === 'string' && out.sqlDraft.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.sqlDraft)) {
      out.sqlDraft = ''
    }
  }
  if (out.consoleTabs && typeof out.consoleTabs === 'object' && !Array.isArray(out.consoleTabs)) {
    out.consoleTabs = scrubConsoleTabsObject(out.consoleTabs)
  }
  if (
    out.consoleTabsState &&
    typeof out.consoleTabsState === 'object' &&
    !Array.isArray(out.consoleTabsState)
  ) {
    out.consoleTabsState = scrubConsoleTabsObject(out.consoleTabsState)
  }
  if (typeof out.whereClause === 'string' && out.whereClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.whereClause)) {
      out.whereClause = ''
    }
  }
  if (typeof out.activeWhereClause === 'string' && out.activeWhereClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.activeWhereClause)) {
      out.activeWhereClause = ''
    }
  }
  if (typeof out.orderByClause === 'string' && out.orderByClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.orderByClause)) {
      out.orderByClause = ''
    }
  }
  if (typeof out.activeOrderByClause === 'string' && out.activeOrderByClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.activeOrderByClause)) {
      out.activeOrderByClause = ''
    }
  }
  if (out.formDraft && typeof out.formDraft === 'object' && !Array.isArray(out.formDraft)) {
    const draft = { ...(out.formDraft as Record<string, unknown>) }
    delete draft.uri
    delete draft.password
    delete draft.authToken
    delete draft.sshPassword
    delete draft.sshPassphrase
    delete draft.sslKeyPassphrase
    delete draft.sshJumpHopSecrets
    if (Array.isArray(draft.sshJumpHosts)) {
      draft.sshJumpHosts = scrubSshJumpHostDraftArray(draft.sshJumpHosts)
    }
    if (typeof draft.name === 'string') {
      draft.name = scrubConnectionNameForStorage(draft.name)
    }
    if (typeof draft.url === 'string') {
      draft.url = scrubSensitiveUrlDraft(draft.url)
    }
    if (typeof draft.options === 'string') {
      draft.options = scrubSensitiveUrlDraft(draft.options)
    }
    if (typeof draft.libsqlUrl === 'string') {
      draft.libsqlUrl = scrubLibsqlUrlDraft(draft.libsqlUrl)
    }
    if (typeof draft.clickhouseUrl === 'string') {
      draft.clickhouseUrl = scrubSensitiveUrlDraft(draft.clickhouseUrl)
    }
    out.formDraft = draft
  }
  return sanitizeJsonPayload(out)
}

function sanitizeUiDataCache(cache: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...cache }
  delete out.pageData
  delete out.lastSqlResult
  delete out.rows
  delete out.resultSets
  delete out.rawText
  delete out.explainPlan
  if ('executionError' in out && out.executionError !== undefined) {
    out.executionError = scrubExecutionErrorForStorage(out.executionError)
  }
  if (typeof out.whereClause === 'string' && out.whereClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.whereClause)) {
      out.whereClause = ''
    }
  }
  if (typeof out.activeWhereClause === 'string' && out.activeWhereClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.activeWhereClause)) {
      out.activeWhereClause = ''
    }
  }
  if (typeof out.orderByClause === 'string' && out.orderByClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.orderByClause)) {
      out.orderByClause = ''
    }
  }
  if (typeof out.activeOrderByClause === 'string' && out.activeOrderByClause.trim().length > 0) {
    if (hasSensitiveDraftOrFilterSql(out.activeOrderByClause)) {
      out.activeOrderByClause = ''
    }
  }
  return out
}

function pruneConnectionFromUiDataCache(
  cache: Record<string, unknown>,
  cleanConn: string
): Record<string, unknown> | null {
  if (cache.activeConnectionId === cleanConn) {
    return null
  }
  const out: Record<string, unknown> = { ...cache }
  const encodedConn = encodeURIComponent(cleanConn)
  // Legacy (non-v2) keys are `${conn}:${part}...` with a FIXED number of trailing parts, so the
  // boundary is exact: deleting `'a'` never matches `'a:b:public'` or `'a:b:public:orders'`.
  const isLegacyConnKeyWithParts = (key: string, trailingParts: number): boolean =>
    key.startsWith(`${cleanConn}:`) &&
    key.slice(cleanConn.length + 1).split(':').length === trailingParts
  const isTableConnKey = (key: string): boolean => {
    if (key.startsWith('v2:')) {
      const parts = key.slice(3).split(':')
      if (parts.length === 3) {
        try {
          return decodeURIComponent(parts[0]) === cleanConn
        } catch {
          return false
        }
      }
      return parts.length === 2 && cleanConn === 'v2'
    }
    return key === cleanConn || isLegacyConnKeyWithParts(key, 2)
  }
  const isConnSchemaKey = (key: string): boolean => {
    if (key === cleanConn) return true
    const sepIdx = key.indexOf(':')
    if (sepIdx < 0) return false
    const prefix = key.slice(0, sepIdx)
    if (prefix.includes('%')) {
      // Percent-encoded connection prefix (owned by the DECODED id, not a literal `%` id).
      if (prefix === encodedConn) return true
      try {
        return decodeURIComponent(prefix) === cleanConn
      } catch {
        // Malformed percent sequence: the prefix can only be a literal `%`-containing connection id.
        return prefix === cleanConn
      }
    }
    return isLegacyConnKeyWithParts(key, 1)
  }
  const isDirectConnKey = (key: string): boolean => key === cleanConn
  const pruneMapWith = (mapKey: string, matcher: (key: string) => boolean): void => {
    const mapVal = out[mapKey]
    if (mapVal && typeof mapVal === 'object' && !Array.isArray(mapVal)) {
      const nextMap: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(mapVal as Record<string, unknown>)) {
        if (!matcher(k)) nextMap[k] = v
      }
      out[mapKey] = nextMap
    }
  }
  for (const mapKey of ['tableDetails', 'tableDetailsErrors']) {
    pruneMapWith(mapKey, isTableConnKey)
  }
  for (const mapKey of ['schemaObjectsByConnSchema', 'schemaObjectsByKey']) {
    pruneMapWith(mapKey, isConnSchemaKey)
  }
  for (const mapKey of [
    'schemaObjects',
    'schemasByConn',
    'availableSchemasByConn',
    'defaultSchemaByConn',
    'schemaObjectsByConn',
    'selectedSchemaByConn',
  ]) {
    pruneMapWith(mapKey, isDirectConnKey)
  }
  if (Array.isArray(out.connections)) {
    out.connections = out.connections.filter(
      (c) => !c || typeof c !== 'object' || (c as Record<string, unknown>).id !== cleanConn
    )
  }
  return out
}

const uiSessionSnapshotQueues: Record<'panel' | 'studio', ReturnType<typeof createSerializedQueue>> = {
  panel: createSerializedQueue(),
  studio: createSerializedQueue(),
}

export async function clearUiDataCacheForConnection(connectionId: string): Promise<void> {
  // Exact id match (validated non-blank, never trimmed) so `' c1 '` cannot prune `'c1'` caches.
  const cleanConn = typeof connectionId === 'string' && connectionId.trim() ? connectionId : ''
  if (!cleanConn) return
  for (const surface of ['panel', 'studio'] as const) {
    await uiSessionSnapshotQueues[surface].run(async () => {
      const targetKeys =
        surface === 'panel'
          ? ['panel']
          : Array.from(inMemoryUiSessionSnapshots.keys()).filter(
              (key) => key === 'studio' || key.startsWith('studio:')
            )
      for (const key of targetKeys) {
        const prev = inMemoryUiSessionSnapshots.get(key)
        if (!prev?.dataCache || typeof prev.dataCache !== 'object') continue
        const nextDataCache = pruneConnectionFromUiDataCache(prev.dataCache, cleanConn)
        inMemoryUiSessionSnapshots.set(key, {
          ...prev,
          dataCache: nextDataCache,
          updatedAt: Date.now(),
        })
      }
    })
  }
}

export async function saveUiSessionSnapshot(
  orca: OrcaWorkerApi,
  surface: 'panel' | 'studio',
  input: {
    scopeKey?: string
    viewState?: Record<string, unknown> | null
    dataCache?: Record<string, unknown> | null
  }
): Promise<{ ok: true; updatedAt: number }> {
  const cleanScope = surface === 'studio' ? normalizeUiSessionScopeKey(input?.scopeKey) : ''
  const memKey = uiSessionSnapshotMemKey(surface, cleanScope)
  return await uiSessionSnapshotQueues[surface].run(async () => {
    const prev = inMemoryUiSessionSnapshots.get(memKey) ?? {
      viewState: null,
      dataCache: null,
      updatedAt: 0,
    }
    const nextViewState =
      input.viewState && typeof input.viewState === 'object' && !Array.isArray(input.viewState)
        ? stripSecretsFromViewState(input.viewState)
        : prev.viewState
    let nextDataCache = prev.dataCache
    if (input.dataCache === null) {
      nextDataCache = null
    } else if (
      input.dataCache &&
      typeof input.dataCache === 'object' &&
      !Array.isArray(input.dataCache)
    ) {
      const mergedRaw: Record<string, unknown> = { ...(prev.dataCache || {}), ...input.dataCache }
      for (const replaceKey of [
        'schemaObjectsByConnSchema',
        'schemaObjectsByKey',
        'schemasByConn',
        'availableSchemasByConn',
        'defaultSchemaByConn',
      ] as const) {
        if (!Object.prototype.hasOwnProperty.call(input.dataCache, replaceKey)) {
          delete mergedRaw[replaceKey]
        }
      }
      const mergedCache = sanitizeUiDataCache(mergedRaw)
      const bounded = fitResponseWithinOrcaIpcLimit({ dataCache: mergedCache }) as {
        dataCache?: Record<string, unknown> | null
      }
      nextDataCache = bounded.dataCache ?? null
    }
    const updatedAt = Date.now()
    inMemoryUiSessionSnapshots.delete(memKey)
    inMemoryUiSessionSnapshots.set(memKey, {
      viewState: nextViewState,
      dataCache: nextDataCache,
      updatedAt,
    })
    if (cleanScope) {
      pruneScopedStudioSnapshotsInMemory()
    }

    if (nextViewState) {
      await mergePersistedSelectedSchemas(orca, nextViewState)
      if (cleanScope) {
        try {
          const rawMap = await orca.storage.get(SCOPED_STUDIO_VIEW_STATES_STORAGE_KEY)
          const map: Record<string, Record<string, unknown>> =
            rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)
              ? { ...(rawMap as Record<string, Record<string, unknown>>) }
              : {}
          delete map[cleanScope]
          map[cleanScope] = { ...nextViewState, updatedAt }
          const keys = Object.keys(map)
          while (keys.length > MAX_SCOPED_STUDIO_VIEW_STATES) {
            const oldest = keys.shift()
            if (oldest) delete map[oldest]
          }
          await orca.storage.set(SCOPED_STUDIO_VIEW_STATES_STORAGE_KEY, map as unknown as JsonValue)
        } catch {
          // Ignore storage write failure
        }
      } else {
        const storageKey =
          surface === 'panel' ? 'datanoa.panelViewState' : 'datanoa.studioViewState'
        try {
          await orca.storage.set(storageKey, nextViewState as JsonValue)
        } catch {
          // Ignore storage write failure
        }
        const isLiveDesktopHost = Boolean(orca.host && typeof orca.host.call === 'function')
        if (isLiveDesktopHost) {
          void writeHostConfigBackupPatch(
            surface === 'panel'
              ? { panelViewState: nextViewState }
              : { studioViewState: nextViewState }
          )
        }
      }
    }
    return { ok: true, updatedAt }
  })
}

function reconcileViewStateWithPersistedSchemas(
  baseView: Record<string, unknown> | null,
  sharedMap: Record<string, PersistedSchemaSelectionEntry>
): Record<string, unknown> | null {
  if (Object.keys(sharedMap).length === 0) {
    return baseView
  }
  const nextView: Record<string, unknown> = baseView ? { ...baseView } : {}
  const rawMap =
    nextView.selectedSchemaByConn &&
    typeof nextView.selectedSchemaByConn === 'object' &&
    !Array.isArray(nextView.selectedSchemaByConn)
      ? (nextView.selectedSchemaByConn as Record<string, unknown>)
      : {}
  const mergedSchemas: Record<string, string> = {}
  for (const [k, v] of Object.entries(rawMap)) {
    const cleanKey = typeof k === 'string' ? k.trim() : ''
    if (cleanKey && !isUnsafeObjectKey(cleanKey) && typeof v === 'string' && v.trim()) {
      mergedSchemas[cleanKey] = v.trim()
    }
  }
  const hasTsMap =
    nextView.selectedSchemaUpdatedAtByConn !== undefined &&
    nextView.selectedSchemaUpdatedAtByConn !== null &&
    typeof nextView.selectedSchemaUpdatedAtByConn === 'object' &&
    !Array.isArray(nextView.selectedSchemaUpdatedAtByConn)
  const rawTsMap = hasTsMap
    ? (nextView.selectedSchemaUpdatedAtByConn as Record<string, unknown>)
    : {}
  const mergedTs: Record<string, number> = {}
  const viewBaseTs =
    typeof nextView.updatedAt === 'number' &&
    Number.isFinite(nextView.updatedAt) &&
    nextView.updatedAt >= 0
      ? nextView.updatedAt
      : 0
  for (const cid of Object.keys(mergedSchemas)) {
    if (isUnsafeObjectKey(cid)) continue
    const ts = hasTsMap ? rawTsMap[cid] : viewBaseTs
    mergedTs[cid] = typeof ts === 'number' && Number.isFinite(ts) && ts >= 0 ? ts : 0
  }

  const activeConn =
    typeof nextView.activeConnectionId === 'string' ? nextView.activeConnectionId.trim() : ''
  let maxAppliedTs = viewBaseTs
  let upgraded = false
  for (const [cid, entry] of Object.entries(sharedMap)) {
    if (isUnsafeObjectKey(cid)) continue
    const existingTs = Object.prototype.hasOwnProperty.call(mergedSchemas, cid)
      ? (mergedTs[cid] ?? 0)
      : -1
    if (!Object.prototype.hasOwnProperty.call(mergedSchemas, cid) || entry.updatedAt > existingTs) {
      const prevSchema = mergedSchemas[cid]
      mergedSchemas[cid] = entry.schema
      mergedTs[cid] = entry.updatedAt
      if (entry.updatedAt > maxAppliedTs) maxAppliedTs = entry.updatedAt
      upgraded = true
      if (activeConn && cid === activeConn && prevSchema !== entry.schema) {
        nextView.selectedSchema = entry.schema
        nextView.activeSchema = entry.schema
        nextView.activeTable = null
      }
    }
  }
  nextView.selectedSchemaByConn = mergedSchemas
  nextView.selectedSchemaUpdatedAtByConn = mergedTs
  if (upgraded || !('updatedAt' in nextView)) {
    nextView.updatedAt = maxAppliedTs
  }
  return nextView
}

export async function getUiSessionSnapshot(
  orca: OrcaWorkerApi,
  surface: 'panel' | 'studio',
  scopeKey?: string
): Promise<{
  viewState: Record<string, unknown> | null
  dataCache: Record<string, unknown> | null
  updatedAt: number
}> {
  const cleanScope = surface === 'studio' ? normalizeUiSessionScopeKey(scopeKey) : ''
  const memKey = uiSessionSnapshotMemKey(surface, cleanScope)
  const mem = inMemoryUiSessionSnapshots.get(memKey)
  let baseView: Record<string, unknown> | null = mem?.viewState
    ? stripSecretsFromViewState(mem.viewState)
    : null
  if (!mem || (!mem.viewState && !mem.dataCache)) {
    if (cleanScope) {
      try {
        const rawMap = await orca.storage.get(SCOPED_STUDIO_VIEW_STATES_STORAGE_KEY)
        if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
          const entry = (rawMap as Record<string, unknown>)[cleanScope]
          if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            baseView = stripSecretsFromViewState(entry as Record<string, unknown>)
          }
        }
      } catch {
        // Ignore storage read failure
      }
      if (!baseView) {
        // Safe migration fallback: reuse legacy singleton studioViewState ONLY if it belonged to this exact connection.
        try {
          const legacy = await orca.storage.get('datanoa.studioViewState')
          if (
            legacy &&
            typeof legacy === 'object' &&
            !Array.isArray(legacy) &&
            (legacy as Record<string, unknown>).activeConnectionId === cleanScope
          ) {
            baseView = stripSecretsFromViewState(legacy as Record<string, unknown>)
          }
        } catch {
          // Ignore legacy fallback failure
        }
      }
    } else {
      const storageKey =
        surface === 'panel' ? 'datanoa.panelViewState' : 'datanoa.studioViewState'
      try {
        const raw = await orca.storage.get(storageKey)
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          baseView = stripSecretsFromViewState(raw as Record<string, unknown>)
        }
      } catch {
        // Ignore storage read failure
      }
      const isLiveDesktopHost = Boolean(orca.host && typeof orca.host.call === 'function')
      if (!baseView && isLiveDesktopHost) {
        const backup = await readHostConfigBackup()
        const fromBackup =
          surface === 'panel' ? backup?.panelViewState : backup?.studioViewState
        if (fromBackup && typeof fromBackup === 'object' && !Array.isArray(fromBackup)) {
          baseView = stripSecretsFromViewState(fromBackup)
        }
      }
    }
  }

  const sharedMap = await readPersistedSelectedSchemas(orca)
  const reconciledView = reconcileViewStateWithPersistedSchemas(baseView, sharedMap)
  const viewTs =
    reconciledView &&
    typeof reconciledView.updatedAt === 'number' &&
    Number.isFinite(reconciledView.updatedAt) &&
    reconciledView.updatedAt >= 0
      ? reconciledView.updatedAt
      : 0
  const cleanDataCache = mem?.dataCache ? sanitizeUiDataCache(mem.dataCache) : null
  const snapshot = {
    viewState: reconciledView,
    dataCache: cleanDataCache,
    updatedAt: Math.max(mem?.updatedAt ?? 0, viewTs),
  }
  if (reconciledView) {
    inMemoryUiSessionSnapshots.set(memKey, snapshot)
    if (cleanScope) pruneScopedStudioSnapshotsInMemory()
  }
  return snapshot
}

function getHostBackupFilePath(): string {
  return path.join(os.homedir(), '.datanoa', 'workspace-backup.json')
}

const MAX_HOST_BACKUP_BYTES = 2 * 1024 * 1024 // 2 MiB
const MAX_LEGACY_HOST_BACKUP_RESCUE_BYTES = MAX_HOST_BACKUP_BYTES * 4

function normalizeHostBackupPayload(parsed: unknown): HostConfigBackupPayload | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const payload: HostConfigBackupPayload = { ...(parsed as HostConfigBackupPayload) }
  if ('folderOrder' in payload) {
    if (Array.isArray(payload.folderOrder)) {
      payload.folderOrder = normalizeFolderOrder(payload.folderOrder)
    } else {
      delete payload.folderOrder
    }
  }
  if ('tableDisplayState' in payload) {
    if (
      !payload.tableDisplayState ||
      typeof payload.tableDisplayState !== 'object' ||
      Array.isArray(payload.tableDisplayState)
    ) {
      delete payload.tableDisplayState
    }
  }
  if ('erLayoutState' in payload) {
    if (
      !payload.erLayoutState ||
      typeof payload.erLayoutState !== 'object' ||
      Array.isArray(payload.erLayoutState)
    ) {
      delete payload.erLayoutState
    }
  }
  if ('selectedSchemaByConn' in payload) {
    if (
      payload.selectedSchemaByConn &&
      typeof payload.selectedSchemaByConn === 'object' &&
      !Array.isArray(payload.selectedSchemaByConn)
    ) {
      payload.selectedSchemaByConn = sanitizePersistedSchemaSelections(payload.selectedSchemaByConn)
    } else {
      delete payload.selectedSchemaByConn
    }
  }
  if ('consumedNavTokens' in payload) {
    if (Array.isArray(payload.consumedNavTokens)) {
      payload.consumedNavTokens = payload.consumedNavTokens
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .slice(-MAX_CONSUMED_NAV_TOKENS)
    } else {
      delete payload.consumedNavTokens
    }
  }
  return payload
}

function fitHostBackupJsonWithinLimit(
  merged: HostConfigBackupPayload,
  maxBytes: number
): string | null {
  const candidate: HostConfigBackupPayload = { ...merged }
  let serialized = JSON.stringify(candidate)
  if (Buffer.byteLength(serialized, 'utf8') <= maxBytes) {
    return serialized
  }

  // Shed low-priority UI caches first while preserving connections & folderOrder
  const lowPriorityKeys: ReadonlyArray<keyof HostConfigBackupPayload> = [
    'panelViewState',
    'studioViewState',
    'consumedNavTokens',
    'tableDisplayState',
    'erLayoutState',
    'selectedSchemaByConn',
  ]
  for (const key of lowPriorityKeys) {
    if (key in candidate) {
      delete candidate[key]
      serialized = JSON.stringify(candidate)
      if (Buffer.byteLength(serialized, 'utf8') <= maxBytes) {
        return serialized
      }
    }
  }

  // Next shed oldest saved queries (newest first) via binary search
  if (Array.isArray(candidate.savedQueries) && candidate.savedQueries.length > 0) {
    const newestFirst = [...candidate.savedQueries].sort(
      (a, b) => (Number(b?.updatedAt) || 0) - (Number(a?.updatedAt) || 0)
    )
    let lo = 0
    let hi = newestFirst.length
    let bestSerialized: string | null = null
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      const nextCand: HostConfigBackupPayload =
        mid > 0 ? { ...candidate, savedQueries: newestFirst.slice(0, mid) } : { ...candidate }
      if (mid === 0) delete nextCand.savedQueries
      const s = JSON.stringify(nextCand)
      if (Buffer.byteLength(s, 'utf8') <= maxBytes) {
        bestSerialized = s
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    if (bestSerialized !== null) {
      return bestSerialized
    }
    delete candidate.savedQueries
    serialized = JSON.stringify(candidate)
    if (Buffer.byteLength(serialized, 'utf8') <= maxBytes) {
      return serialized
    }
  }

  return null
}

export async function readHostConfigBackup(): Promise<HostConfigBackupPayload | null> {
  try {
    const filePath = getHostBackupFilePath()
    const stat = await fs.promises.lstat(filePath)
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_HOST_BACKUP_BYTES) {
      return null
    }
    const raw = await fs.promises.readFile(filePath, 'utf8')
    if (Buffer.byteLength(raw, 'utf8') > MAX_HOST_BACKUP_BYTES) {
      return null
    }
    const parsed = JSON.parse(raw) as unknown
    return normalizeHostBackupPayload(parsed)
  } catch {
    return null
  }
}

const hostBackupQueue = createSerializedQueue()
let hostBackupTmpSeq = 0

export async function flushHostConfigBackupWrites(): Promise<void> {
  await hostBackupQueue.waitIdle()
}

export function writeHostConfigBackupPatch(
  patch: Partial<HostConfigBackupPayload>
): Promise<void> {
  return hostBackupQueue.run(async () => {
    try {
      const filePath = getHostBackupFilePath()
      const dir = path.dirname(filePath)
      let dirExists = false
      try {
        const dirStat = await fs.promises.lstat(dir)
        if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
          return
        }
        dirExists = true
      } catch (err: unknown) {
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
        if (code !== 'ENOENT') return
      }
      if (!dirExists) {
        await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 })
        const dirStatAfter = await fs.promises.lstat(dir)
        if (dirStatAfter.isSymbolicLink() || !dirStatAfter.isDirectory()) {
          return
        }
      }
      let existingTargetStat: fs.Stats | null = null
      try {
        const targetStat = await fs.promises.lstat(filePath)
        if (targetStat.isSymbolicLink() || !targetStat.isFile()) {
          return
        }
        existingTargetStat = targetStat
      } catch (err: unknown) {
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
        if (code !== 'ENOENT') return
      }
      let existing: HostConfigBackupPayload = {}
      if (existingTargetStat) {
        if (existingTargetStat.size <= MAX_HOST_BACKUP_BYTES) {
          const loaded = await readHostConfigBackup()
          if (loaded) {
            existing = loaded
          } else if (existingTargetStat.size > 0) {
            // Do not silently wipe an unreadable existing backup with an empty base
            return
          }
        } else if (existingTargetStat.size <= MAX_LEGACY_HOST_BACKUP_RESCUE_BYTES) {
          // Rescue an oversized legacy pretty-printed backup so we compact & shed instead of wiping
          try {
            const raw = await fs.promises.readFile(filePath, 'utf8')
            const rescued = normalizeHostBackupPayload(JSON.parse(raw) as unknown)
            if (!rescued) return
            existing = rescued
          } catch {
            return
          }
        } else {
          // Oversized existing backup beyond safe rescue cap: never overwrite with {}
          return
        }
      }
      const sanitizedPatch: Partial<HostConfigBackupPayload> =
        patch.folderOrder !== undefined
          ? { ...patch, folderOrder: normalizeFolderOrder(patch.folderOrder) }
          : patch
      const merged: HostConfigBackupPayload = sanitizeJsonPayload({
        ...existing,
        ...sanitizedPatch,
        updatedAt: Date.now(),
      })
      const serialized = fitHostBackupJsonWithinLimit(merged, MAX_HOST_BACKUP_BYTES)
      if (serialized === null) {
        // Never overwrite an existing backup if even core payload exceeds the 2 MiB cap
        return
      }
      const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${++hostBackupTmpSeq}`
      await fs.promises.writeFile(tmpPath, serialized, {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      })
      let renamed = false
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          try {
            const latestTargetStat = await fs.promises.lstat(filePath)
            if (latestTargetStat.isSymbolicLink() || !latestTargetStat.isFile()) {
              break
            }
          } catch (err: unknown) {
            const code =
              err && typeof err === 'object' && 'code' in err
                ? String((err as { code?: unknown }).code)
                : ''
            if (code !== 'ENOENT') break
          }
          await fs.promises.rename(tmpPath, filePath)
          renamed = true
          break
        } catch {
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 40 * (attempt + 1)))
          }
        }
      }
      if (!renamed) {
        await fs.promises.unlink(tmpPath).catch(() => {})
      }
    } catch {
      // Best-effort backup; never block primary storage
    }
  })
}

export function getDefaultByodDriverDirs(): {
  baseDir: string
  platform: string
  paths: Record<string, string>
  templates: Record<string, string>
} {
  const baseDir = path.join(os.homedir(), '.datanoa', 'drivers')
  return {
    baseDir,
    platform: process.platform,
    paths: {
      duckdb: path.join(baseDir, 'duckdb'),
      snowflake: path.join(baseDir, 'snowflake'),
      bigquery: path.join(baseDir, 'bigquery'),
      cassandra: path.join(baseDir, 'cassandra'),
      elasticsearch: path.join(baseDir, 'elasticsearch'),
      neo4j: path.join(baseDir, 'neo4j'),
      custom: path.join(baseDir, 'custom'),
    },
    templates: {
      duckdb: getCanonicalByodStarterCode('duckdb'),
      snowflake: getCanonicalByodStarterCode('snowflake'),
      bigquery: getCanonicalByodStarterCode('bigquery'),
      cassandra: getCanonicalByodStarterCode('cassandra'),
      elasticsearch: getCanonicalByodStarterCode('elasticsearch'),
      neo4j: getCanonicalByodStarterCode('neo4j'),
      custom: getCanonicalByodStarterCode('custom'),
    },
  }
}

export interface WorkspaceScopeInfo {
  id: string
  name: string
  branch?: string
  path?: string
  projectFolder: string
  label: string
  isCurrent: boolean
}

export function deriveWorkspaceProjectFolder(wsPath?: string, fallbackName?: string): string {
  const raw = typeof wsPath === 'string' ? wsPath.trim() : ''
  if (raw) {
    const parts = raw.split(/[\\/]+/).filter(Boolean)
    const wsIdx = parts.findIndex((p) => p.toLowerCase() === 'workspaces')
    if (wsIdx >= 0 && wsIdx + 2 < parts.length) {
      return parts[wsIdx + 1]
    }
    if (parts.length > 0) {
      return parts[parts.length - 1]
    }
  }
  return (typeof fallbackName === 'string' && fallbackName.trim()) || 'General'
}

export async function listWorkspaceScopesForUi(orca: OrcaWorkerApi): Promise<{
  currentScopeId: string
  currentScopeLabel: string
  contextWorkspaceId?: string
  currentScopeAlias?: string
  currentScopeVerified?: true
  workspaces: WorkspaceScopeInfo[]
}> {
  const workspaces: WorkspaceScopeInfo[] = []
  let currentScopeId = ''
  let currentScopeLabel = ''

  if (!orca.host || typeof orca.host.call !== 'function') {
    return { currentScopeId, currentScopeLabel, workspaces }
  }

  let ctxId = ''
  let contextWorkspaceId = ''
  let currentScopeAlias: string | undefined
  let currentScopeVerified: true | undefined
  let ctxName = ''
  let ctxBranch = ''
  try {
    const ctx = (await orca.host.call('workspace.readContext')) as {
      workspaceId?: string
      workspaceListId?: string
      displayName?: string
      branch?: string | null
    } | null
    contextWorkspaceId = normalizeStudioWorkspaceId(ctx?.workspaceId)
    ctxId = normalizeStudioWorkspaceId(ctx?.workspaceListId) || contextWorkspaceId
    if (typeof ctx?.displayName === 'string') ctxName = ctx.displayName.trim()
    if (typeof ctx?.branch === 'string' && ctx.branch.trim()) ctxBranch = ctx.branch.trim()
  } catch {
    // Ignore readContext failure
  }

  try {
    const listResult = (await orca.host.call('workspace.list')) as StudioWorkspaceList | null
    const rawList = Array.isArray(listResult?.workspaces)
      ? listResult.workspaces.filter((workspace) => workspace && typeof workspace.id === 'string')
      : []
    const canonicalMatches = ctxId ? findWorkspaceMatches(rawList, ctxId, listResult?.truncated) : []
    const matches = canonicalMatches.length === 0 && contextWorkspaceId && contextWorkspaceId !== ctxId
      ? rawList.filter((workspace) => workspace.id === contextWorkspaceId)
      : canonicalMatches
    if (matches.length === 1) {
      const matched = matches[0]
      ctxId = matched.id.trim()
      if (typeof matched.path === 'string' && matched.path.trim() && isLocalWorkspaceHost(matched.hostId)) {
        currentScopeVerified = true
      }
      if (currentScopeVerified && !listResult?.truncated) {
        const folderId = matched.kind === 'folder' ? folderWorkspaceIdentity(ctxId) : ''
        const alias = contextWorkspaceId && contextWorkspaceId !== ctxId
          ? contextWorkspaceId
          : folderId && (/^folder:/i.test(ctxId) ? folderId : `folder:${folderId}`)
        if (alias && !rawList.some((workspace) => workspace !== matched && workspaceIdsMatch(workspace.id, alias))) {
          currentScopeAlias = alias
        }
      }
    }
    for (const w of rawList) {
      if (!w || typeof w.id !== 'string' || !w.id.trim()) continue
      const id = w.id.trim()
      const folderBase =
        typeof w.path === 'string' && w.path.trim() ? path.basename(w.path.trim()) : ''
      const name = (typeof w.name === 'string' && w.name.trim()) || folderBase || id
      const branch =
        typeof w.branch === 'string' && w.branch.trim() ? w.branch.trim() : undefined
      const isCurrent =
        (Boolean(ctxId) && id === ctxId) ||
        (!ctxId && Boolean(ctxName) && name === ctxName && (!ctxBranch || branch === ctxBranch))
      const projectFolder = deriveWorkspaceProjectFolder(w.path, name)
      const label = `${name}${branch ? ` (${branch})` : ''}${w.path ? ` — ${w.path}` : ''}`
      workspaces.push({
        id,
        name,
        branch,
        path: w.path,
        projectFolder,
        label,
        isCurrent,
      })
    }
  } catch {
    // Ignore workspace.list failure
  }

  if (ctxId) {
    currentScopeId = ctxId
    const exactMatch = workspaces.find((w) => w.id === ctxId)
    if (exactMatch) {
      exactMatch.isCurrent = true
      currentScopeLabel = `${exactMatch.name}${exactMatch.branch ? ` (${exactMatch.branch})` : ''}`
    } else {
      const readableName =
        ctxName ||
        ctxId.replace(/^folder:[0-9a-f-]+$/i, 'Current Workspace')
      const readableBranch = ctxBranch || undefined
      currentScopeLabel = `${readableName}${readableBranch ? ` (${readableBranch})` : ''}`
      const projectFolder = deriveWorkspaceProjectFolder(undefined, readableName)
      workspaces.unshift({
        id: ctxId,
        name: readableName,
        branch: readableBranch,
        projectFolder,
        label: currentScopeLabel,
        isCurrent: true,
      })
    }
  } else {
    const firstCurrent = workspaces.find((w) => w.isCurrent) || workspaces[0]
    if (firstCurrent) {
      currentScopeId = firstCurrent.id
      currentScopeLabel = `${firstCurrent.name}${firstCurrent.branch ? ` (${firstCurrent.branch})` : ''}`
    }
  }

  return {
    currentScopeId, currentScopeLabel, workspaces,
    ...(contextWorkspaceId ? { contextWorkspaceId } : {}),
    ...(currentScopeAlias ? { currentScopeAlias } : {}),
    ...(currentScopeVerified ? { currentScopeVerified } : {}),
  }
}

const MAX_PICKER_ENTRIES = 500
const WIN_DRIVE_CACHE_TTL_MS = 30_000
const WIN_DRIVE_PROBE_TIMEOUT_MS = 150

let cachedWinDrives: string[] | null = null
let cachedWinDrivesAt = 0

async function resolvePickerInitialDir(
  rawInitial?: string,
  fallbackDirs?: readonly string[]
): Promise<string> {
  const candidates: string[] = []
  const trimmed = typeof rawInitial === 'string' ? rawInitial.trim() : ''
  if (trimmed) candidates.push(trimmed)
  if (fallbackDirs) {
    for (const dir of fallbackDirs) {
      if (typeof dir === 'string' && dir.trim()) candidates.push(dir.trim())
    }
  }
  const home = os.homedir()
  if (home) candidates.push(home)

  for (const candidate of candidates) {
    try {
      const resolved = path.resolve(candidate)
      const st = await fs.promises.stat(resolved)
      return st.isDirectory() ? resolved : path.dirname(resolved)
    } catch {
      try {
        const parent = path.dirname(path.resolve(candidate))
        const parentStat = await fs.promises.stat(parent)
        if (parentStat.isDirectory()) return parent
      } catch {
        // Continue to next fallback
      }
    }
  }
  return path.resolve('.')
}

async function probeWinDriveWithTimeout(drive: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      fs.promises.access(drive).then(
        () => drive,
        () => null
      ),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WIN_DRIVE_PROBE_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function listWindowsDrivesCached(): Promise<string[]> {
  const now = Date.now()
  if (cachedWinDrives && now - cachedWinDrivesAt < WIN_DRIVE_CACHE_TTL_MS) {
    return cachedWinDrives
  }
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
  const checks = await Promise.all(letters.map((l) => probeWinDriveWithTimeout(`${l}:\\`)))
  cachedWinDrives = checks.filter((d): d is string => d !== null)
  cachedWinDrivesAt = now
  return cachedWinDrives
}

async function listAvailablePickerRoots(workspaceDirs?: readonly string[]): Promise<string[]> {
  const seen = new Set<string>()
  const roots: string[] = []
  const pushUnique = (dir: string): void => {
    const norm = normalizePathForCompare(dir)
    if (!norm || seen.has(norm)) return
    seen.add(norm)
    roots.push(dir)
  }

  if (workspaceDirs) {
    for (const ws of workspaceDirs) {
      if (typeof ws === 'string' && ws.trim()) pushUnique(path.resolve(ws.trim()))
    }
  }
  const home = os.homedir()
  if (home) pushUnique(path.resolve(home))

  if (process.platform === 'win32') {
    for (const drive of await listWindowsDrivesCached()) {
      pushUnique(drive)
    }
  } else {
    pushUnique('/')
  }
  return roots
}

type PickerDirEntry = { name: string; path: string; kind: 'dir' | 'file'; size?: number }

async function classifyPickerDirent(
  currentDir: string,
  entry: fs.Dirent,
  mode: 'file' | 'folder',
  extSet: ReadonlySet<string> | null
): Promise<PickerDirEntry | null> {
  const fullPath = path.join(currentDir, entry.name)
  let isDir = entry.isDirectory()
  let isFile = entry.isFile()
  if (entry.isSymbolicLink()) {
    try {
      const st = await fs.promises.stat(fullPath)
      isDir = st.isDirectory()
      isFile = st.isFile()
    } catch {
      return null
    }
  }
  if (isDir) return { name: entry.name, path: fullPath, kind: 'dir' }
  if (mode === 'folder' || !isFile) return null
  if (extSet && !extSet.has(path.extname(entry.name).toLowerCase())) return null
  return { name: entry.name, path: fullPath, kind: 'file' }
}

export async function listDirectoryForPicker(
  options?: { dir?: string; mode?: 'file' | 'folder'; extensions?: string[]; strictDir?: boolean },
  workspaceDirs?: readonly string[]
): Promise<{
  ok: boolean
  currentDir: string
  parentDir: string | null
  roots: string[]
  entries: PickerDirEntry[]
  truncated?: boolean
  error?: string
}> {
  const mode = options?.mode === 'folder' ? 'folder' : 'file'
  const rawDir = typeof options?.dir === 'string' ? options.dir.trim() : ''
  const strictDir = Boolean(options?.strictDir && rawDir)
  const extSet =
    Array.isArray(options?.extensions) && options.extensions.length > 0
      ? new Set(
          options.extensions
            .filter((ext): ext is string => typeof ext === 'string')
            .map((ext) => ext.trim().toLowerCase())
            .filter(Boolean)
            .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`))
        )
      : null

  const roots = await listAvailablePickerRoots(workspaceDirs)
  let currentDir: string
  if (strictDir) {
    currentDir = path.resolve(rawDir)
    try {
      const st = await fs.promises.stat(currentDir)
      if (!st.isDirectory()) {
        return {
          ok: false,
          currentDir: '',
          parentDir: null,
          roots,
          entries: [],
          error: `Not a directory: ${currentDir}`,
        }
      }
    } catch {
      return {
        ok: false,
        currentDir: '',
        parentDir: null,
        roots,
        entries: [],
        error: `Directory not found: ${currentDir}`,
      }
    }
  } else {
    currentDir = await resolvePickerInitialDir(rawDir, workspaceDirs)
  }

  const rawParent = path.dirname(currentDir)
  const parentDir =
    normalizePathForCompare(rawParent) !== normalizePathForCompare(currentDir) ? rawParent : null

  try {
    const dirents = await fs.promises.readdir(currentDir, { withFileTypes: true })
    dirents.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

    const dirs: PickerDirEntry[] = []
    const files: PickerDirEntry[] = []
    let truncated = false
    for (const entry of dirents) {
      const classified = await classifyPickerDirent(currentDir, entry, mode, extSet)
      if (!classified) continue
      if (classified.kind === 'dir') {
        if (dirs.length < MAX_PICKER_ENTRIES) dirs.push(classified)
        else truncated = true
      } else if (dirs.length + files.length < MAX_PICKER_ENTRIES) {
        files.push(classified)
      } else {
        truncated = true
      }
    }

    const combined = [...dirs, ...files].slice(0, MAX_PICKER_ENTRIES)
    if (dirs.length + files.length > MAX_PICKER_ENTRIES) truncated = true

    // Populate file sizes only for the bounded visible slice
    await Promise.all(
      combined.map(async (item) => {
        if (item.kind !== 'file') return
        try {
          item.size = (await fs.promises.stat(item.path)).size
        } catch {
          // Optional metadata
        }
      })
    )

    return { ok: true, currentDir, parentDir, roots, entries: combined, truncated }
  } catch (err) {
    return {
      ok: false,
      currentDir,
      parentDir,
      roots,
      entries: [],
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

const ALLOWED_BYOD_NPM_PACKAGES: Readonly<Record<string, string>> = {
  duckdb: '@duckdb/node-api',
  snowflake: 'snowflake-sdk',
  bigquery: '@google-cloud/bigquery',
  cassandra: 'cassandra-driver',
  elasticsearch: '@elastic/elasticsearch',
  neo4j: 'neo4j-driver',
}

export { getCanonicalByodStarterCode }

const BYOD_SETUP_DRIVER_ID_RE = /^[a-z][a-z0-9_-]{1,63}$/

function assertValidByodSetupDriverId(driverId: string): string {
  const id = typeof driverId === 'string' ? driverId.trim().toLowerCase() : ''
  if (!BYOD_SETUP_DRIVER_ID_RE.test(id)) {
    throw createHostError(
      'invalid_params',
      'Driver ID must start with a letter and contain only letters, digits, "-" or "_" (2-64 chars)'
    )
  }
  if ((SUPPORTED_DRIVERS as readonly string[]).includes(id)) {
    throw createHostError(
      'invalid_params',
      `"${id}" is a built-in engine and cannot be scaffolded as a local BYOD driver`
    )
  }
  return id
}

export async function ensureByodDirectoryScaffolded(
  driverId: string,
  localPath: string,
  overwriteEntry = false
): Promise<{
  dirPath: string
  entryPath: string
  canonicalSha256: string
  wroteCanonicalEntry: boolean
}> {
  const id = assertValidByodSetupDriverId(driverId)
  const rawDir = typeof localPath === 'string' ? localPath.trim() : ''
  if (!rawDir || CONTROL_CHARS_RE.test(rawDir)) {
    throw createHostError('invalid_params', 'Target folder path is required and must not contain control characters')
  }
  const isExplicitFile = /[/\\][^/\\]+\.(?:mjs|cjs|js)$/i.test(rawDir)
  const dirPath = isExplicitFile ? path.dirname(path.resolve(rawDir)) : path.resolve(rawDir)
  if (isBlockedScanRoot(dirPath)) {
    throw createHostError('not_permitted', `Refusing to scaffold BYOD driver directly in system/home root: ${dirPath}`)
  }
  let preDirStat: fs.Stats | null = null
  try {
    preDirStat = await fs.promises.lstat(dirPath)
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
    if (code !== 'ENOENT') throw err
  }
  if (preDirStat) {
    if (preDirStat.isSymbolicLink() || !preDirStat.isDirectory()) {
      throw createHostError(
        'not_permitted',
        `Refusing to scaffold BYOD driver into symbolic link or non-directory: ${dirPath}`
      )
    }
  } else {
    await fs.promises.mkdir(dirPath, { recursive: true })
    const createdDirStat = await fs.promises.lstat(dirPath)
    if (createdDirStat.isSymbolicLink() || !createdDirStat.isDirectory()) {
      throw createHostError(
        'not_permitted',
        `Refusing to scaffold BYOD driver into symbolic link or non-directory: ${dirPath}`
      )
    }
  }
  const realDirPath = await fs.promises.realpath(dirPath)
  const assertSafeScaffoldTarget = async (targetPath: string, label: string): Promise<fs.Stats | null> => {
    let st: fs.Stats
    try {
      st = await fs.promises.lstat(targetPath)
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
      if (code === 'ENOENT') return null
      throw err
    }
    if (st.isSymbolicLink()) {
      throw createHostError('not_permitted', `BYOD scaffold ${label} must not be a symbolic link`)
    }
    if (!st.isFile()) {
      throw createHostError('not_permitted', `BYOD scaffold ${label} must be a regular file`)
    }
    const realTarget = await fs.promises.realpath(targetPath)
    const rel = path.relative(realDirPath, realTarget)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw createHostError('not_permitted', `BYOD scaffold ${label} escapes driver directory`)
    }
    return st
  }
  const writeScaffoldFileAtomic = async (
    targetPath: string,
    fileContent: string,
    label: string
  ): Promise<void> => {
    await assertSafeScaffoldTarget(targetPath, label)
    const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}`
    await fs.promises.writeFile(tmpPath, fileContent, { encoding: 'utf8', flag: 'wx' })
    try {
      await assertSafeScaffoldTarget(targetPath, label)
      await fs.promises.rename(tmpPath, targetPath)
    } catch (err) {
      await fs.promises.unlink(tmpPath).catch(() => {})
      throw err
    }
  }

  const entryPath = isExplicitFile ? path.resolve(rawDir) : path.join(dirPath, 'index.mjs')
  const mainFileName = path.basename(entryPath)
  const pkgJsonPath = path.join(dirPath, 'package.json')
  const existingPkgStat = await assertSafeScaffoldTarget(pkgJsonPath, 'package.json')
  let pkgObj: Record<string, unknown> = {
    name: `datanoa-byod-${id}`,
    version: '1.0.0',
    private: true,
    type: 'module',
    main: mainFileName,
  }
  if (existingPkgStat) {
    try {
      const existingRaw = await fs.promises.readFile(pkgJsonPath, 'utf8')
      const existing = JSON.parse(existingRaw) as unknown
      if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
        const sanitizedExisting = { ...(existing as Record<string, unknown>) }
        delete sanitizedExisting.exports
        delete sanitizedExisting.scripts
        pkgObj = {
          ...sanitizedExisting,
          type: 'module',
          main: mainFileName,
        }
      }
    } catch {
      // Unreadable package.json — write fresh module manifest
    }
  }
  await writeScaffoldFileAtomic(pkgJsonPath, JSON.stringify(pkgObj, null, 2) + '\n', 'package.json')

  const codeToWrite = getCanonicalByodStarterCode(id)
  const canonicalSha256 = createHash('sha256').update(codeToWrite, 'utf8').digest('hex')

  const existingEntryStat = await assertSafeScaffoldTarget(entryPath, mainFileName)
  const entryExists = existingEntryStat !== null
  let wroteCanonicalEntry = false
  if (!entryExists || overwriteEntry) {
    await writeScaffoldFileAtomic(entryPath, codeToWrite, mainFileName)
    wroteCanonicalEntry = true
  } else {
    try {
      const existingBytes = await fs.promises.readFile(entryPath)
      const existingHash = createHash('sha256').update(existingBytes).digest('hex')
      wroteCanonicalEntry = existingHash === canonicalSha256
    } catch {
      wroteCanonicalEntry = false
    }
  }

  return { dirPath, entryPath, canonicalSha256, wroteCanonicalEntry }
}

export async function scaffoldLocalDriverDirectory(input: {
  driverId: string
  localPath: string
}): Promise<{
  dirPath: string
  entryPath: string
  installPackage?: string
  canonicalSha256: string
  wroteCanonicalEntry: boolean
}> {
  const id = assertValidByodSetupDriverId(input.driverId)
  const { dirPath, entryPath, canonicalSha256, wroteCanonicalEntry } =
    await ensureByodDirectoryScaffolded(id, input.localPath, false)

  return {
    dirPath,
    entryPath,
    installPackage: ALLOWED_BYOD_NPM_PACKAGES[id],
    canonicalSha256,
    wroteCanonicalEntry,
  }
}

export const COMPACTED_CELL_SUFFIX_RE = /… \[\+\d+ chars\]$/

export function assertNoCompactedPreviewOverwrite(value: unknown, columnName?: string): void {
  if (typeof value === 'string' && COMPACTED_CELL_SUFFIX_RE.test(value)) {
    const colLabel = columnName ? ` for column "${columnName}"` : ''
    throw createHostError(
      'invalid_params',
      `Refusing to save truncated display preview ("… [+N chars]")${colLabel} back to database. Replace the cell with the full value or update via SQL console.`
    )
  }
}

export const MAX_ORCA_IPC_RESPONSE_BYTES = 950_000

function truncateUtf8String(text: string, maxBytes: number): string {
  const buf = Buffer.from(text, 'utf8')
  if (buf.byteLength <= maxBytes) return text
  let end = Math.max(0, maxBytes)
  // Step back over UTF-8 continuation bytes (10xxxxxx)
  while (end > 0 && (buf[end] & 0xc0) === 0x80) {
    end -= 1
  }
  // If end landed on a multi-byte lead byte whose sequence overflows maxBytes, drop it too
  if (end > 0) {
    let lead = end - 1
    while (lead > 0 && (buf[lead] & 0xc0) === 0x80) {
      lead -= 1
    }
    const leadByte = buf[lead]
    const seqLen =
      leadByte < 0x80
        ? 1
        : (leadByte & 0xe0) === 0xc0
          ? 2
          : (leadByte & 0xf0) === 0xe0
            ? 3
            : (leadByte & 0xf8) === 0xf0
              ? 4
              : 1
    if (lead + seqLen > end) {
      end = lead
    }
  }
  return buf.subarray(0, end).toString('utf8')
}

function sliceUtf16Safe(text: string, maxChars: number): string {
  if (maxChars <= 0) return ''
  if (text.length <= maxChars) return text
  let cut = maxChars
  // Never split a UTF-16 surrogate pair (high surrogate 0xD800..0xDBFF at cut - 1)
  const code = text.charCodeAt(cut - 1)
  if (code >= 0xd800 && code <= 0xdbff) {
    cut -= 1
  }
  return text.slice(0, cut)
}

export function compactCellValue(value: unknown, maxChars: number): { value: unknown; changed: boolean } {
  if (typeof value === 'string') {
    if (value.length > maxChars) {
      const prefix = sliceUtf16Safe(value, maxChars)
      return {
        value: `${prefix}… [+${value.length - prefix.length} chars]`,
        changed: true,
      }
    }
    return { value, changed: false }
  }
  if (value !== null && typeof value === 'object') {
    try {
      const json = JSON.stringify(value)
      if (json && json.length > maxChars) {
        const prefix = sliceUtf16Safe(json, maxChars)
        return {
          value: `${prefix}… [+${json.length - prefix.length} chars]`,
          changed: true,
        }
      }
    } catch {
      // Keep original value if non-serializable
    }
  }
  return { value, changed: false }
}

function findMaxCompactableCellChars(
  rows: unknown[],
  exemptNames?: ReadonlySet<string>,
  exemptIndices?: ReadonlySet<number>
): number {
  let maxChars = 0
  for (const row of rows) {
    if (Array.isArray(row)) {
      for (let idx = 0; idx < row.length; idx++) {
        if (exemptIndices?.has(idx)) continue
        const cell = row[idx]
        if (typeof cell === 'string') {
          if (cell.length > maxChars) maxChars = cell.length
        } else if (cell !== null && typeof cell === 'object') {
          return Number.POSITIVE_INFINITY
        }
      }
    } else if (row && typeof row === 'object') {
      for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
        if (exemptNames?.has(k)) continue
        if (typeof v === 'string') {
          if (v.length > maxChars) maxChars = v.length
        } else if (v !== null && typeof v === 'object') {
          return Number.POSITIVE_INFINITY
        }
      }
    }
  }
  return maxChars
}

function compactRowsStrings(
  rows: unknown[],
  maxChars: number,
  exemptNames?: ReadonlySet<string>,
  exemptIndices?: ReadonlySet<number>
): { rows: unknown[]; anyChanged: boolean } {
  let anyChanged = false
  const out = rows.map((row) => {
    if (Array.isArray(row)) {
      let changed = false
      const nextRow = row.map((cell, idx) => {
        if (exemptIndices?.has(idx)) return cell
        const compacted = compactCellValue(cell, maxChars)
        if (compacted.changed) {
          changed = true
          anyChanged = true
        }
        return compacted.value
      })
      return changed ? nextRow : row
    }
    if (row && typeof row === 'object') {
      const rec = row as Record<string, unknown>
      let changed = false
      const nextObj: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(rec)) {
        if (exemptNames?.has(k)) {
          nextObj[k] = v
          continue
        }
        const compacted = compactCellValue(v, maxChars)
        if (compacted.changed) {
          changed = true
          anyChanged = true
        }
        nextObj[k] = compacted.value
      }
      return changed ? nextObj : row
    }
    return row
  })
  return { rows: out, anyChanged }
}

function resolvePrimaryKeyExemptions(rec: Record<string, unknown>): {
  exemptNames?: ReadonlySet<string>
  exemptIndices?: ReadonlySet<number>
} {
  if (!Array.isArray(rec.primaryKey) || rec.primaryKey.length === 0) return {}
  const names = new Set<string>()
  for (const pk of rec.primaryKey) {
    if (typeof pk === 'string' && pk.length > 0) names.add(pk)
  }
  if (names.size === 0) return {}
  let indices: Set<number> | undefined
  if (Array.isArray(rec.columns)) {
    indices = new Set<number>()
    rec.columns.forEach((col, idx) => {
      const colName =
        typeof col === 'string'
          ? col
          : col && typeof col === 'object' && typeof (col as { name?: unknown }).name === 'string'
            ? (col as { name: string }).name
            : ''
      if (colName && names.has(colName)) indices?.add(idx)
    })
  }
  return { exemptNames: names, exemptIndices: indices }
}

export function measureJsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8')
}

function shrinkDdlFieldToFit(rec: Record<string, unknown>, maxBytes: number): boolean {
  if (typeof rec.ddl !== 'string' || rec.ddl.length === 0) return false
  const suffix = '\n-- [Truncated to fit 1 MiB Orca IPC response limit]\n'
  const origDdl = rec.ddl
  let targetBytes = Math.min(Buffer.byteLength(origDdl, 'utf8'), Math.max(1024, maxBytes - 130_000))
  for (let i = 0; i < 8 && targetBytes > 0; i++) {
    rec.ddl = `${truncateUtf8String(origDdl, targetBytes)}${suffix}`
    const curBytes = measureJsonBytes(rec)
    if (curBytes <= maxBytes) return true
    const ratio = maxBytes / curBytes
    targetBytes = Math.max(0, Math.floor(targetBytes * ratio * 0.85))
  }
  rec.ddl = '-- [DDL truncated to fit 1 MiB Orca IPC response limit]\n'
  return measureJsonBytes(rec) <= maxBytes
}

function clampViewStateToFit(rec: Record<string, unknown>, maxBytes: number): void {
  if (!rec.viewState || typeof rec.viewState !== 'object' || Array.isArray(rec.viewState)) return
  const vs = { ...(rec.viewState as Record<string, unknown>) }
  if (typeof vs.sqlDraft === 'string' && vs.sqlDraft.length > 8000) {
    vs.sqlDraft = sliceUtf16Safe(vs.sqlDraft, 8000)
  }
  if (vs.consoleTabs && typeof vs.consoleTabs === 'object' && !Array.isArray(vs.consoleTabs)) {
    const ct = { ...(vs.consoleTabs as Record<string, unknown>) }
    if (Array.isArray(ct.tabs)) {
      ct.tabs = ct.tabs.slice(0, 8).map((tab) => {
        if (!tab || typeof tab !== 'object' || Array.isArray(tab)) return tab
        const tRec = { ...(tab as Record<string, unknown>) }
        if (typeof tRec.sql === 'string' && tRec.sql.length > 4000) {
          tRec.sql = sliceUtf16Safe(tRec.sql, 4000)
        }
        return tRec
      })
    }
    vs.consoleTabs = ct
  }
  rec.viewState = vs
  if (measureJsonBytes(rec) > maxBytes) {
    delete vs.sqlDraft
    delete vs.consoleTabs
    delete vs.columnConfigByTable
    rec.viewState = vs
  }
  if (measureJsonBytes(rec) > maxBytes) {
    rec.viewState = null
  }
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function safeDecodeUriComponent(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

export function normalizeMigratedTableDisplayKey(rawKey: string): string {
  const raw = rawKey == null ? '' : String(rawKey)
  if (!raw) return raw
  if (raw.startsWith('v2:')) {
    const parts = raw.slice(3).split(':')
    if (parts.length === 3) {
      return buildInjectiveTableDisplayKey(
        safeDecodeUriComponent(parts[0]),
        safeDecodeUriComponent(parts[1]),
        safeDecodeUriComponent(parts[2])
      )
    }
  }
  const firstColon = raw.indexOf(':')
  if (firstColon < 0) return raw
  const secondColon = raw.indexOf(':', firstColon + 1)
  if (secondColon < 0) return raw
  return buildInjectiveTableDisplayKey(
    raw.slice(0, firstColon),
    raw.slice(firstColon + 1, secondColon),
    raw.slice(secondColon + 1)
  )
}

export function belongsToConnectionKey(key: string, connectionId: string): boolean {
  if (!key || !connectionId) return false
  if (key.startsWith('v2:')) {
    const parts = key.slice(3).split(':')
    if (parts.length === 3) {
      const rawConn = parts[0]
      if (rawConn === encodeURIComponent(connectionId)) return true
      try {
        return decodeURIComponent(rawConn) === connectionId
      } catch {
        // Ignore malformed percent-encoding
        return false
      }
    }
    return parts.length === 2 && connectionId === 'v2'
  }
  if (key === connectionId) return true
  if (!key.startsWith(`${connectionId}:`)) return false
  // Legacy non-v2 table keys have exact 3-part `${conn}:${schema}:${table}` shape (2 trailing segments),
  // so deleting `'a'` never collides with `'a:b:public:orders'`.
  return key.slice(connectionId.length + 1).split(':').length === 2
}

const DEFAULT_LATEST_WINS_DEBOUNCE_MS = 120

/**
 * Coalescing async persistence writer ensuring only the latest snapshot wins and
 * burst resize/reorder writes settle cleanly before shutdown (`flush()`).
 */
export class LatestWinsWriter {
  private readonly debounceMs: number
  private readonly persistFn: () => Promise<void>
  private readonly canPersist?: () => boolean
  private timer: ReturnType<typeof setTimeout> | null = null
  private dirty = false
  private inFlight: Promise<void> | null = null
  private disposed = false

  constructor(
    persistFn: () => Promise<void>,
    debounceMs = DEFAULT_LATEST_WINS_DEBOUNCE_MS,
    canPersist?: () => boolean
  ) {
    this.persistFn = persistFn
    this.debounceMs = Math.max(0, debounceMs)
    this.canPersist = canPersist
  }

  schedule(): void {
    if (this.disposed) return
    this.dirty = true
    if (this.timer !== null) {
      clearTimeout(this.timer)
    }
    this.timer = setTimeout(() => {
      this.timer = null
      void this.drain()
    }, this.debounceMs)
    if (typeof this.timer.unref === 'function') {
      this.timer.unref()
    }
  }

  pauseTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private async drain(): Promise<void> {
    if (this.inFlight) {
      await this.inFlight
      if (this.dirty && !this.disposed && (!this.canPersist || this.canPersist())) {
        return await this.drain()
      }
      return
    }
    while (this.dirty && !this.disposed) {
      if (this.canPersist && !this.canPersist()) {
        break
      }
      this.dirty = false
      const run = this.persistFn().catch(() => {})
      this.inFlight = run
      try {
        await run
      } finally {
        this.inFlight = null
      }
    }
  }

  async flush(): Promise<void> {
    this.pauseTimer()
    await this.drain()
  }

  dispose(): void {
    this.disposed = true
    this.dirty = false
    this.pauseTimer()
  }
}

function pruneExplainNodeToDepth(
  node: unknown,
  maxDepth: number,
  maxChildren: number,
  stripDetails: boolean,
  depth = 0
): Record<string, unknown> | null {
  if (!isPlainRecord(node)) return null
  const out: Record<string, unknown> = { ...node }
  if (stripDetails) {
    delete out.details
  }
  const rawChildren = Array.isArray(out.children) ? out.children : []
  if (depth >= maxDepth) {
    out.children = []
    return out
  }
  // Prioritize nodes carrying critical/high severity or warnings before truncation
  const prioritized = rawChildren
    .filter(isPlainRecord)
    .sort((a, b) => {
      const aHot =
        a.severity === 'critical' ||
        a.severity === 'high' ||
        (Array.isArray(a.warnings) && a.warnings.length > 0)
      const bHot =
        b.severity === 'critical' ||
        b.severity === 'high' ||
        (Array.isArray(b.warnings) && b.warnings.length > 0)
      return aHot === bHot ? 0 : aHot ? -1 : 1
    })
    .slice(0, maxChildren)
    .map((child) => pruneExplainNodeToDepth(child, maxDepth, maxChildren, stripDetails, depth + 1))
    .filter((child): child is Record<string, unknown> => child !== null)
  out.children = prioritized
  return out
}

function compactExplainPlanInRecord(
  container: Record<string, unknown>,
  maxBytes: number
): boolean {
  if (!isPlainRecord(container.explainPlan)) return false
  let plan: Record<string, unknown> = { ...container.explainPlan }
  if (typeof plan.rawText === 'string' && plan.rawText.length > 4096) {
    plan.rawText = `${sliceUtf16Safe(plan.rawText, 4096)}\n-- [Truncated]`
    plan.truncated = true
  }
  container.explainPlan = plan
  if (measureJsonBytes(container) <= maxBytes) return true

  delete plan.rawText
  plan.truncated = true
  container.explainPlan = plan
  if (measureJsonBytes(container) <= maxBytes) return true

  const steps: Array<{ maxDepth: number; maxChildren: number; stripDetails: boolean }> = [
    { maxDepth: 12, maxChildren: 16, stripDetails: true },
    { maxDepth: 6, maxChildren: 8, stripDetails: true },
    { maxDepth: 3, maxChildren: 4, stripDetails: true },
    { maxDepth: 1, maxChildren: 2, stripDetails: true },
  ]
  for (const step of steps) {
    if (plan.root) {
      plan = {
        ...plan,
        root: pruneExplainNodeToDepth(
          plan.root,
          step.maxDepth,
          step.maxChildren,
          step.stripDetails
        ),
        truncated: true,
      }
      container.explainPlan = plan
      if (measureJsonBytes(container) <= maxBytes) return true
    }
  }

  plan = { ...plan, root: null, missingIndexes: undefined, truncated: true }
  container.explainPlan = plan
  return measureJsonBytes(container) <= maxBytes
}

function compactSchemaErGraphToFit(rec: Record<string, unknown>, maxBytes: number): boolean {
  if (!Array.isArray(rec.nodes) || !Array.isArray(rec.edges)) return false
  const origNodes = rec.nodes.filter(isPlainRecord)
  const origEdges = rec.edges.filter(isPlainRecord)
  if (typeof rec.totalTableCount !== 'number') {
    rec.totalTableCount = origNodes.length
  }

  // Pass 1: drop uniqueColumnSets and trim non-PK/non-FK columns from nodes
  rec.nodes = origNodes.map((node) => {
    const cols = Array.isArray(node.columns) ? node.columns.filter(isPlainRecord) : []
    const keyCols = cols.filter((c) => Boolean(c.isPrimaryKey) || Boolean(c.isForeignKey))
    const keptCols = (keyCols.length > 0 ? keyCols : cols.slice(0, 8)).slice(0, 16)
    const nextNode: Record<string, unknown> = {
      ...node,
      columns: keptCols,
    }
    delete nextNode.uniqueColumnSets
    return nextNode
  })
  rec.truncated = true
  if (measureJsonBytes(rec) <= maxBytes) return true

  // Pass 2: trim nodes proportionally and drop edges whose endpoints were pruned
  let keptNodes = rec.nodes as Record<string, unknown>[]
  while (keptNodes.length > 0 && measureJsonBytes(rec) > maxBytes) {
    const curBytes = measureJsonBytes(rec)
    const ratio = maxBytes / curBytes
    const nextLen = Math.max(
      0,
      Math.min(keptNodes.length - 1, Math.floor(keptNodes.length * ratio * 0.85))
    )
    keptNodes = keptNodes.slice(0, nextLen)
    const keptIds = new Set(
      keptNodes.map((n) => (typeof n.id === 'string' ? n.id : '')).filter(Boolean)
    )
    rec.nodes = keptNodes
    rec.edges = origEdges.filter(
      (e) =>
        typeof e.fromNodeId === 'string' &&
        typeof e.toNodeId === 'string' &&
        keptIds.has(e.fromNodeId) &&
        keptIds.has(e.toNodeId)
    )
    rec.truncated = true
  }
  return measureJsonBytes(rec) <= maxBytes
}

/**
 * Guarantees every worker RPC response stays safely below Orca's hard 1 MiB (1,048,576-byte)
 * IPC response limit so wide tables (e.g. chrome_profile with large JSON/cookie columns),
 * large DDL exports, top-level arrays, ER graphs, EXPLAIN plans, or session snapshots never fail
 * with "<method> answered with more than 1 MiB".
 */
function compactValueGeneric(val: unknown, maxStrChars: number, maxArrItems: number): unknown {
  if (typeof val === 'string') {
    return val.length > maxStrChars ? `${sliceUtf16Safe(val, maxStrChars)}...` : val
  }
  if (Array.isArray(val)) {
    return val.slice(0, maxArrItems).map((item) => compactValueGeneric(item, maxStrChars, maxArrItems))
  }
  if (isPlainRecord(val)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val)) {
      out[k] = compactValueGeneric(v, maxStrChars, maxArrItems)
    }
    return out
  }
  return val
}

function finalizeRecordWithinIpcLimit<T>(rec: Record<string, unknown>, maxBytes: number): T {
  if (measureJsonBytes(rec) <= maxBytes) {
    return rec as T
  }
  const tiers: Array<[number, number]> = [
    [4096, 64],
    [1024, 16],
    [256, 4],
    [64, 0],
  ]
  let current: Record<string, unknown> = { ...rec }
  for (const [maxStr, maxArr] of tiers) {
    current = compactValueGeneric(current, maxStr, maxArr) as Record<string, unknown>
    current.truncated = true
    if (measureJsonBytes(current) <= maxBytes) {
      return current as T
    }
  }
  // Drop largest keys iteratively until under maxBytes
  const keysBySize = Object.keys(current).sort(
    (a, b) => measureJsonBytes(current[b]) - measureJsonBytes(current[a])
  )
  for (const key of keysBySize) {
    if (key === 'truncated') continue
    delete current[key]
    if (measureJsonBytes(current) <= maxBytes) {
      return current as T
    }
  }
  const envelope = {
    ok: false,
    truncated: true,
    error: {
      code: 'IPC_PAYLOAD_TOO_LARGE',
      message: 'Response exceeded maximum IPC payload limit.',
    },
  }
  if (measureJsonBytes(envelope) <= maxBytes) {
    return envelope as unknown as T
  }
  const minimal = { truncated: true }
  if (measureJsonBytes(minimal) <= maxBytes) {
    return minimal as unknown as T
  }
  return {} as T
}

export function fitResponseWithinOrcaIpcLimit<T>(
  payload: T,
  maxBytes = MAX_ORCA_IPC_RESPONSE_BYTES
): T {
  let serialized: string
  try {
    serialized = JSON.stringify(payload)
  } catch {
    return payload
  }
  if (!serialized || Buffer.byteLength(serialized, 'utf8') <= maxBytes) {
    return payload
  }
  if (typeof payload === 'string') {
    const budget = Math.max(0, maxBytes - 16)
    let end = Math.min(payload.length, budget)
    let sliced = sliceUtf16Safe(payload, end)
    while (sliced.length > 0 && measureJsonBytes(sliced) > maxBytes) {
      end = Math.floor(end * 0.8)
      sliced = sliceUtf16Safe(payload, end)
    }
    return sliced as unknown as T
  }
  if (!payload || typeof payload !== 'object') {
    return payload
  }

  // 0. Top-level array response (e.g. schema.listObjects / connections.list)
  if (Array.isArray(payload)) {
    let items = compactRowsStrings(payload, 512).rows
    for (;;) {
      const curBytes = measureJsonBytes(items)
      if (items.length === 0 || curBytes <= maxBytes) break
      const ratio = maxBytes / curBytes
      const nextLen = Math.max(0, Math.min(items.length - 1, Math.floor(items.length * ratio * 0.9)))
      items = items.slice(0, nextLen)
    }
    return items as unknown as T
  }

  const rec = { ...(payload as Record<string, unknown>) }

  // 1. Nested session snapshot dataCache & viewState (ui.getSessionSnapshot)
  if ('dataCache' in rec || 'viewState' in rec) {
    if (rec.dataCache && typeof rec.dataCache === 'object' && !Array.isArray(rec.dataCache)) {
      const dc = { ...(rec.dataCache as Record<string, unknown>) }
      if (dc.pageData && typeof dc.pageData === 'object') {
        dc.pageData = fitResponseWithinOrcaIpcLimit(dc.pageData, maxBytes)
      }
      if (dc.lastSqlResult && typeof dc.lastSqlResult === 'object') {
        dc.lastSqlResult = fitResponseWithinOrcaIpcLimit(dc.lastSqlResult, maxBytes)
      }
      rec.dataCache = dc
      if (measureJsonBytes(rec) <= maxBytes) {
        return rec as T
      }
      delete dc.pageData
      delete dc.lastSqlResult
      rec.dataCache = dc
      if (measureJsonBytes(rec) <= maxBytes) {
        return rec as T
      }
      rec.dataCache = null
      if (measureJsonBytes(rec) <= maxBytes) {
        return rec as T
      }
    }
    clampViewStateToFit(rec, maxBytes)
    if (measureJsonBytes(rec) <= maxBytes) {
      return rec as T
    }
  }

  // 2. Large DDL string response (schema.exportSchemaDdl / schema.generateDdl / schema.tableDetails)
  if (typeof rec.ddl === 'string' && rec.ddl.length > 0) {
    if (shrinkDdlFieldToFit(rec, maxBytes)) {
      return rec as T
    }
  }

  // 2.5. List wrapper `{ entries: [...] }` (queries.saved.list / query.history.list)
  if (Array.isArray(rec.entries)) {
    let entries = compactRowsStrings(rec.entries as unknown[], 4096).rows
    rec.entries = entries
    if (measureJsonBytes(rec) <= maxBytes) {
      return rec as T
    }
    entries = compactRowsStrings(rec.entries as unknown[], 1024).rows
    rec.entries = entries
    for (;;) {
      const curBytes = measureJsonBytes(rec)
      if (entries.length === 0 || curBytes <= maxBytes) break
      const ratio = maxBytes / curBytes
      const nextLen = Math.max(0, Math.min(entries.length - 1, Math.floor(entries.length * ratio * 0.88)))
      entries = entries.slice(0, nextLen)
      rec.entries = entries
    }
    if (measureJsonBytes(rec) <= maxBytes) {
      return rec as T
    }
  }

  // 2.6. Catalog wrapper `{ data: [...] }` (schema.listObjectsCatalog)
  if (Array.isArray(rec.data)) {
    const pass1 = compactRowsStrings(rec.data as unknown[], 1024)
    rec.data = pass1.rows
    if (pass1.anyChanged) rec.truncated = true
    if (measureJsonBytes(rec) <= maxBytes) {
      return rec as T
    }
    const pass2 = compactRowsStrings(rec.data as unknown[], 512)
    let items = pass2.rows
    rec.data = items
    if (pass2.anyChanged) rec.truncated = true
    for (;;) {
      const curBytes = measureJsonBytes(rec)
      if (items.length === 0 || curBytes <= maxBytes) break
      const ratio = maxBytes / curBytes
      const nextLen = Math.max(0, Math.min(items.length - 1, Math.floor(items.length * ratio * 0.88)))
      items = items.slice(0, nextLen)
      rec.data = items
      rec.truncated = true
    }
    if (measureJsonBytes(rec) <= maxBytes) {
      return rec as T
    }
  }

  // 2.7. Schema ER graph (schema.erGraph)
  if (Array.isArray(rec.nodes) && Array.isArray(rec.edges)) {
    if (compactSchemaErGraphToFit(rec, maxBytes)) {
      return rec as T
    }
  }

  // 2.8. Compact standalone explainPlan when response has no tabular rows/resultSets
  if (!Array.isArray(rec.rows) && !Array.isArray(rec.resultSets) && isPlainRecord(rec.explainPlan)) {
    if (compactExplainPlanInRecord(rec, maxBytes)) {
      return rec as T
    }
  }

  // 3. Tabular rows & multi-resultSets response (data.fetchPage / query.run)
  if (Array.isArray(rec.rows) || Array.isArray(rec.resultSets)) {
    const origRows = Array.isArray(rec.rows) ? (rec.rows as unknown[]) : null
    const origResultSets = Array.isArray(rec.resultSets)
      ? (rec.resultSets as Array<Record<string, unknown>>)
      : null
    const { exemptNames, exemptIndices } = resolvePrimaryKeyExemptions(rec)
    let maxCompactableChars = origRows
      ? findMaxCompactableCellChars(origRows, exemptNames, exemptIndices)
      : 0
    if (origResultSets && maxCompactableChars !== Number.POSITIVE_INFINITY) {
      for (const rs of origResultSets) {
        if (rs && typeof rs === 'object' && Array.isArray(rs.rows)) {
          const rsExempt = resolvePrimaryKeyExemptions(rs)
          const rsMax = findMaxCompactableCellChars(
            rs.rows as unknown[],
            rsExempt.exemptNames,
            rsExempt.exemptIndices
          )
          if (rsMax > maxCompactableChars) maxCompactableChars = rsMax
          if (maxCompactableChars === Number.POSITIVE_INFINITY) break
        }
      }
    }

    const charTiers = [8192, 4096, 2048, 1024, 512, 256, 128, 64, 32]
    let knownBytes: number | null = null

    for (const maxChars of charTiers) {
      if (maxChars >= maxCompactableChars) continue
      let compactedAny = false
      if (origRows) {
        const res = compactRowsStrings(origRows, maxChars, exemptNames, exemptIndices)
        rec.rows = res.rows
        if (res.anyChanged) compactedAny = true
      }
      if (origResultSets) {
        rec.resultSets = origResultSets.map((rs) => {
          if (rs && typeof rs === 'object' && Array.isArray(rs.rows)) {
            const rsExempt = resolvePrimaryKeyExemptions(rs)
            const res = compactRowsStrings(
              rs.rows as unknown[],
              maxChars,
              rsExempt.exemptNames,
              rsExempt.exemptIndices
            )
            if (res.anyChanged) {
              compactedAny = true
              return { ...rs, rows: res.rows, truncated: true }
            }
            return { ...rs, rows: res.rows }
          }
          return rs
        })
      }
      if (!compactedAny) continue
      rec.truncated = true
      knownBytes = measureJsonBytes(rec)
      if (knownBytes <= maxBytes) {
        return rec as T
      }
    }

    // 4. Clamp row counts across rec.rows and rec.resultSets until safely <= maxBytes
    let compactedRows = Array.isArray(rec.rows) ? (rec.rows as unknown[]) : []
    let compactedResultSets = Array.isArray(rec.resultSets)
      ? (rec.resultSets as Array<Record<string, unknown>>)
      : null

    const totalNestedRows = (): number => {
      if (!compactedResultSets) return 0
      return compactedResultSets.reduce(
        (sum, rs) => sum + (rs && typeof rs === 'object' && Array.isArray(rs.rows) ? rs.rows.length : 0),
        0
      )
    }

    let curBytes = knownBytes ?? measureJsonBytes(rec)
    while (compactedRows.length > 0 || totalNestedRows() > 0) {
      if (curBytes <= maxBytes) break
      const ratio = maxBytes / curBytes

      if (compactedRows.length > 1) {
        const nextLen = Math.max(
          1,
          Math.min(compactedRows.length - 1, Math.floor(compactedRows.length * ratio * 0.88))
        )
        compactedRows = compactedRows.slice(0, nextLen)
        rec.rows = compactedRows
        rec.truncated = true
        if (typeof rec.rowCount === 'number') rec.rowCount = compactedRows.length
      } else if (compactedRows.length === 1) {
        compactedRows = []
        rec.rows = []
        rec.truncated = true
        if (typeof rec.rowCount === 'number') rec.rowCount = 0
      }

      if (compactedResultSets) {
        let shrunkAny = false
        compactedResultSets = compactedResultSets.map((rs) => {
          if (!rs || typeof rs !== 'object' || !Array.isArray(rs.rows) || rs.rows.length === 0) {
            return rs
          }
          shrunkAny = true
          const curLen = rs.rows.length
          const nextRsLen =
            curLen <= 1
              ? 0
              : Math.max(1, Math.min(curLen - 1, Math.floor(curLen * ratio * 0.85)))
          return {
            ...rs,
            rows: rs.rows.slice(0, nextRsLen),
            rowCount: nextRsLen,
            truncated: true,
          }
        })
        rec.resultSets = compactedResultSets
        rec.truncated = true
        curBytes = measureJsonBytes(rec)
        if (!shrunkAny && curBytes > maxBytes) {
          compactedResultSets = []
          rec.resultSets = []
          curBytes = measureJsonBytes(rec)
          break
        }
        continue
      }
      curBytes = measureJsonBytes(rec)
    }
    if (curBytes <= maxBytes) {
      return rec as T
    }
    if (Array.isArray(rec.resultSets)) {
      rec.resultSets = (rec.resultSets as Array<Record<string, unknown>>).map((rs) => {
        if (!isPlainRecord(rs) || !isPlainRecord(rs.explainPlan)) return rs
        const copy = { ...rs }
        compactExplainPlanInRecord(copy, maxBytes)
        return copy
      })
      curBytes = measureJsonBytes(rec)
    }
    if (curBytes > maxBytes && isPlainRecord(rec.explainPlan)) {
      compactExplainPlanInRecord(rec, maxBytes)
      curBytes = measureJsonBytes(rec)
    }
    if (curBytes <= maxBytes) {
      return rec as T
    }
  }

  return finalizeRecordWithinIpcLimit<T>(rec, maxBytes)
}
