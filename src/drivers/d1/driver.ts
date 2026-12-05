// src/drivers/d1/driver.ts
// Cloudflare D1 pure-TS HTTP driver (native fetch, zero vendor bytes).
// Reuses the SQLite schema/SQL helpers because D1 is SQLite-compatible.

import * as https from 'node:https'
import type * as tls from 'node:tls'
import type {
  ApplyChangesParams,
  ApplyChangesResult,
  ConnectionProfile,
  FetchPageParams,
  IDatabaseDriver,
  IDatabaseSession,
  PreviewChangesResult,
  QueryResult,
  QueryResultSet,
  SchemaErGraph,
  SchemaObject,
  SchemaObjectKind,
  TableBrowseResult,
  TableDetails,
  TransactionState,
  UpdateCellParams,
  UpdateCellResult,
} from '../common/driver'
import {
  assembleSqliteErColumnsAndForeignKeys,
  assembleSqliteUniqueSets,
  buildSchemaErGraphFromCatalogRows,
  type RawErTableRow,
  type RawErUniqueSetRow,
} from '../common/schema-er-graph'
import {
  DatabaseDriverError,
  attachFailedStatementMeta,
  buildCombinedAbortSignal,
  createUnsupportedTransactionError,
  createUnsupportedTransactionState,
  attachDriverTestRawError,
  formatHttpRateLimitMessage,
  runDriverConnectionTest,
  sanitizeHttpRetryAfter,
} from '../common/driver'
import { validateD1EndpointUrl } from '../common/connection-uri'
import type { DriverTlsOptions } from '../common/tls-and-tunnel'
import { resolveEffectiveTlsOptions } from '../common/tls-and-tunnel'
import { scrubDriverErrorText } from '../common/sql-credentials'
import { parseJsonPreservingBigInts } from '../../shared-grid-paste.js'
import {
  assembleTableBrowseResult,
  buildBatchStatements,
  buildSelectByPrimaryKeySql,
  buildSelectPageSql,
  buildUpdateSql,
  quoteQualifiedTable,
} from '../common/update-builder'
import {
  TableDetailsCache,
  collectAndAssembleSchemaDdl,
  introspectSqliteObjectDdl,
  introspectSqliteObjects,
  introspectSqliteTableDetails,
} from '../common/schema'
import {
  compactSql,
  containsDdlStatement,
  isMutatingStatement,
  quoteIdentForDialect,
  reconstructTableDdl,
  splitSqlStatements,
} from '../common/sql-tools'

const D1_HTTP_TIMEOUT_MS = 30_000
const MAX_D1_RESPONSE_BYTES = 32 * 1024 * 1024
const MCP_D1_HTTP_TIMEOUT_MS = 10_000
const MAX_MCP_D1_RESPONSE_BYTES = 1024 * 1024

function createD1ResponseTooLargeError(maxBytes: number): DatabaseDriverError {
  return new DatabaseDriverError(
    `Cloudflare D1 response exceeded maximum size of ${maxBytes} bytes`,
    'D1_RESPONSE_TOO_LARGE',
    'd1'
  )
}

async function readBoundedD1ResponseText(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel?.().catch(() => {})
    throw createD1ResponseTooLargeError(maxBytes)
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text()
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw createD1ResponseTooLargeError(maxBytes)
    }
    return text
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel().catch(() => {})
          throw createD1ResponseTooLargeError(maxBytes)
        }
        chunks.push(value)
      }
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks, total).toString('utf8')
}

function sendD1HttpsRequest(
  url: URL,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body: string | undefined,
  tlsOptions: tls.ConnectionOptions,
  signal: AbortSignal,
  maxBytes: number,
  onDispatch?: () => void
): Promise<{ text: string; ok: boolean; status: number; retryAfter?: string }> {
  return new Promise((resolve, reject) => {
    let settled = false
    let dispatched = false
    let onConfirmed4xx: (() => void) | null = null
    const fail = (err: unknown) => {
      if (settled) return
      settled = true
      reject(err)
    }
    const req = https.request(
      url,
      { ...tlsOptions, method, headers, agent: false, signal },
      (res) => {
        markDispatched()
        if (settled) return
        const status = res.statusCode ?? 0
        const confirmedClientRejection = status >= 400 && status < 500 && status !== 408
        const resolveConfirmedClientError = (rawText = '') => {
          if (settled) return
          settled = true
          res.destroy()
          req.destroy()
          resolve({
            text: rawText,
            ok: false,
            status,
            retryAfter: sanitizeHttpRetryAfter(res.headers['retry-after']),
          })
        }
        const stop = (err: DatabaseDriverError) => {
          fail(err)
          res.destroy()
          req.destroy()
        }
        const chunks: Buffer[] = []
        let total = 0
        if (confirmedClientRejection) {
          onConfirmed4xx = () => {
            resolveConfirmedClientError(Buffer.concat(chunks, total).toString('utf8'))
          }
        }
        res.on('error', (err) => {
          if (onConfirmed4xx) onConfirmed4xx()
          else fail(err)
        })
        if (status >= 300 && status < 400) {
          stop(
            new DatabaseDriverError(
              `Cloudflare D1 HTTP redirect (HTTP ${status}) was blocked to protect credentials`,
              'D1_ERROR',
              'd1'
            )
          )
          return
        }
        const rawLength = res.headers['content-length']
        const declaredLength = typeof rawLength === 'string' ? Number(rawLength) : NaN
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
          if (onConfirmed4xx) {
            resolveConfirmedClientError('')
            return
          }
          stop(createD1ResponseTooLargeError(maxBytes))
          return
        }
        res.on('data', (chunk: Buffer | string) => {
          if (settled) return
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8')
          total += buf.byteLength
          if (total > maxBytes) {
            if (onConfirmed4xx) {
              const room = Math.max(0, maxBytes - (total - buf.byteLength))
              const prefix = room > 0 ? Buffer.concat([...chunks, buf.subarray(0, room)]).toString('utf8') : Buffer.concat(chunks).toString('utf8')
              resolveConfirmedClientError(prefix)
              return
            }
            stop(createD1ResponseTooLargeError(maxBytes))
            return
          }
          chunks.push(buf)
        })
        res.on('close', () => {
          if (!settled && !res.complete) {
            if (onConfirmed4xx) onConfirmed4xx()
            else fail(new Error('Cloudflare D1 HTTPS response closed prematurely'))
          }
        })
        res.on('end', () => {
          if (settled) return
          settled = true
          resolve({
            text: Buffer.concat(chunks, total).toString('utf8'),
            ok: status >= 200 && status < 300,
            status,
            retryAfter: sanitizeHttpRetryAfter(res.headers['retry-after']),
          })
        })
      }
    )
    const markDispatched = () => {
      if (dispatched || settled) return
      dispatched = true
      try {
        onDispatch?.()
      } catch (err) {
        fail(err)
        req.destroy()
      }
    }
    if (typeof req.on === 'function') {
      req.on('socket', (socket: NodeJS.EventEmitter) => {
        if (typeof socket?.once === 'function') {
          socket.once(url.protocol === 'https:' ? 'secureConnect' : 'connect', markDispatched)
        }
      })
      req.on('error', (err) => {
        if (onConfirmed4xx) onConfirmed4xx()
        else fail(err)
      })
    }
    if (method === 'GET') req.end()
    else req.end(body ?? '')
  })
}

interface D1HttpResponse {
  rawText: string
  responseOk: boolean
  responseStatus: number
  retryAfter?: string
}

interface D1HttpOptions {
  timeoutMs?: number
  maxBytes?: number
  forceNodeHttps?: boolean
  onDispatch?: () => void
}

async function sendD1HttpRequest(
  url: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body: string | undefined,
  signal?: AbortSignal,
  options?: D1HttpOptions & { tlsOptions?: tls.ConnectionOptions }
): Promise<D1HttpResponse> {
  const { timeoutMs, maxBytes = MAX_D1_RESPONSE_BYTES, tlsOptions, forceNodeHttps } = options ?? {}
  const effectiveTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : D1_HTTP_TIMEOUT_MS
  const combinedSignal = buildCombinedAbortSignal(effectiveTimeoutMs, signal)
  try {
    if (tlsOptions !== undefined || forceNodeHttps) {
      const endpoint = new URL(url)
      if (endpoint.protocol !== 'https:') {
        throw new DatabaseDriverError(
          'Refusing to send Cloudflare D1 request over plaintext HTTP when TLS options are explicitly configured.',
          'TLS_REQUIRED',
          'd1'
        )
      }
      const res = await sendD1HttpsRequest(
        endpoint, method, headers, body, tlsOptions ?? { rejectUnauthorized: true }, combinedSignal, maxBytes, options?.onDispatch
      )
      return {
        rawText: res.text, responseOk: res.ok, responseStatus: res.status, retryAfter: res.retryAfter,
      }
    }
    options?.onDispatch?.()
    const response = await fetch(url, { method, headers, body, signal: combinedSignal, redirect: 'error' })
    const retryAfter = sanitizeHttpRetryAfter(response.headers?.get?.('retry-after'))
    if (response.status >= 400 && response.status < 500 && response.status !== 408) {
      let rawText = ''
      try {
        rawText = await readBoundedD1ResponseText(response, maxBytes)
      } catch {
        await response.body?.cancel?.().catch(() => {})
      }
      return {
        rawText,
        responseOk: false,
        responseStatus: response.status,
        retryAfter,
      }
    }
    return {
      rawText: await readBoundedD1ResponseText(response, maxBytes),
      responseOk: response.ok,
      responseStatus: response.status,
      retryAfter,
    }
  } catch (err: unknown) {
    if (err instanceof DatabaseDriverError) throw err
    if (signal?.aborted) {
      throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'd1', err)
    }
    const errName = isRecord(err) ? err.name : undefined
    if (errName === 'TimeoutError' || errName === 'AbortError') {
      throw new DatabaseDriverError(
        `Cloudflare D1 HTTP request timed out after ${effectiveTimeoutMs}ms`,
        'TIMEOUT',
        'd1',
        err
      )
    }
    throw new DatabaseDriverError(
      scrubDriverErrorText(err instanceof Error ? err.message : '') || 'Cloudflare D1 HTTP request failed',
      'CONNECTION_FAILED',
      'd1',
      err
    )
  }
}

const D1_UNSUPPORTED_TX_REASON =
  'Cloudflare D1 HTTP API executes stateless requests without interactive multi-statement transactions'
const D1_DEFAULT_API_ORIGIN = 'https://api.cloudflare.com/client/v4'
const D1_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/
const D1_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const D1_DATABASE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/
const D1_QUERY_ENDPOINT_RE = /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([^/]+)\/d1\/database\/([^/]+)\/query$/
const D1_MAX_PARAMS_PER_STATEMENT = 100
const D1_MAX_SQL_BYTES = 100 * 1024
const D1_SAFE_SQL_BYTES = 90_000
const D1_SAFE_BATCH_PAYLOAD_BYTES = 512 * 1024
const D1_GUARD_SENTINEL = 'datanoa_optimistic_conflict'
const D1_GUARD_SQL = `SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('{}','${D1_GUARD_SENTINEL}') END AS guard_ok`

interface D1QueryResultPayload {
  success?: boolean
  results?: Record<string, unknown>[]
  meta?: { changes?: number }
}

interface ActiveD1Query {
  controller: AbortController
  cancelled: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function protocolError(message: string): DatabaseDriverError {
  return new DatabaseDriverError(message, 'D1_ERROR', 'd1')
}

function errorMessages(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    throw protocolError('Cloudflare D1 returned a malformed errors payload')
  }
  const messages: string[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    if (typeof item.message === 'string' && item.message.length > 0) messages.push(item.message)
  }
  return messages
}

function parseD1Envelope(rawText: string): {
  success?: boolean
  errors: string[]
  result?: unknown
  resultInfo?: unknown
} {
  let parsed: unknown
  try {
    parsed = parseJsonPreservingBigInts(rawText)
  } catch {
    throw protocolError('Cloudflare D1 returned an unreadable JSON payload')
  }
  if (!isRecord(parsed)) {
    throw protocolError('Cloudflare D1 returned a non-object JSON payload')
  }
  if (parsed.success !== undefined && typeof parsed.success !== 'boolean') {
    throw protocolError('Cloudflare D1 returned a non-boolean success flag')
  }
  return {
    success: parsed.success,
    errors: errorMessages(parsed.errors),
    result: parsed.result,
    resultInfo: parsed.result_info,
  }
}

interface D1ErrorEnvelope {
  errors: string[]
  codes: number[]
}

function parseD1ErrorEnvelopeSafe(rawText: string): D1ErrorEnvelope | null {
  let parsed: unknown
  try {
    parsed = parseJsonPreservingBigInts(rawText)
  } catch {
    return null
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.errors)) return null
  const codes: number[] = []
  for (const item of parsed.errors) {
    if (isRecord(item) && typeof item.code === 'number' && Number.isInteger(item.code)) {
      codes.push(item.code)
    }
  }
  return { errors: errorMessages(parsed.errors), codes }
}

function formatD1HttpErrorMessage(
  status: number,
  detail: string,
  rawText: string,
  retryAfter?: string,
  databaseRef?: string,
  allowRawFallback = true
): string {
  if (status === 401 || status === 403) {
    return 'Cloudflare D1 authentication failed. Check your API token and Account ID.'
  }
  if (status === 404) {
    return databaseRef
      ? `Cloudflare D1 database "${databaseRef}" not found in account. Check your Account ID and database name or UUID.`
      : 'Cloudflare D1 database not found. Check your Account ID and database name or UUID.'
  }
  if (status === 429) {
    return formatHttpRateLimitMessage('Cloudflare D1', retryAfter)
  }
  const rawFallback = allowRawFallback ? scrubDriverErrorText(rawText.trim().slice(0, 400)) : ''
  return detail || rawFallback || `Cloudflare D1 HTTP error ${status}`
}

function validateD1StatementPayload(
  value: unknown,
  requireResultsArray = false
): D1QueryResultPayload {
  if (!isRecord(value)) {
    throw protocolError('Cloudflare D1 returned a malformed statement result')
  }
  if (value.success !== undefined) {
    if (typeof value.success !== 'boolean') {
      throw protocolError('Cloudflare D1 returned a non-boolean statement success flag')
    }
    if (value.success === false) {
      throw protocolError('Cloudflare D1 reported a failed statement')
    }
  }
  if (value.meta !== undefined) {
    if (!isRecord(value.meta)) {
      throw protocolError('Cloudflare D1 returned a malformed statement metadata payload')
    }
    if ('changes' in value.meta && value.meta.changes !== undefined) {
      const changes = value.meta.changes
      if (
        typeof changes !== 'number' ||
        !Number.isFinite(changes) ||
        !Number.isInteger(changes) ||
        changes < 0
      ) {
        throw protocolError('Cloudflare D1 returned an invalid statement change count')
      }
    }
  }
  if (value.results !== undefined) {
    if (!Array.isArray(value.results) || value.results.some((row) => !isRecord(row))) {
      throw protocolError('Cloudflare D1 returned a malformed statement results payload')
    }
  } else if (requireResultsArray) {
    throw protocolError('Cloudflare D1 returned a malformed statement results payload')
  }
  return value as D1QueryResultPayload
}

function validateMutationResultPayload(value: unknown): D1QueryResultPayload {
  return validateD1StatementPayload(value, false)
}

function isGuardConflictDetail(detail: string, sentinel: string): boolean {
  if (!detail.includes(`'${sentinel}'`)) return false
  return /bad\s+json\s+path|json\s+path\s+error/i.test(detail)
}

function normalizeD1Param(value: unknown): unknown {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'bigint') {
    const num = Number(value)
    return Number.isSafeInteger(num) ? num : value.toString()
  }
  if (typeof value === 'string') return value
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString()
  }
  if (value instanceof ArrayBuffer) {
    return Buffer.from(value).toString('base64')
  }
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64')
  }
  if (typeof value === 'object') {
    return JSON.stringify(value, (_key, nested) =>
      typeof nested === 'bigint' ? nested.toString() : nested
    )
  }
  return String(value)
}

function columnTypeFor(value: unknown): string {
  if (value === null || value === undefined) return 'TEXT'
  if (typeof value === 'number') return Number.isInteger(value) ? 'INTEGER' : 'REAL'
  if (typeof value === 'boolean') return 'INTEGER'
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) return 'BLOB'
  return 'TEXT'
}

/** Builds stable column metadata from D1's object-shaped result rows. */
function columnsFromRows(rows: Record<string, unknown>[]): { name: string; type: string }[] {
  const first = rows[0]
  if (!first) return []
  return Object.keys(first).map((name) => ({ name, type: columnTypeFor(first[name]) }))
}

export interface D1DatabaseInfo {
  uuid: string
  name: string
  version?: string
  createdAt?: string
  fileSize?: number
  numTables?: number
}

interface D1CatalogOptions {
  signal?: AbortSignal
  timeoutMs?: number
  tlsOptions?: tls.ConnectionOptions
  apiOrigin?: string
}

export function isD1DatabaseUuid(value: string): boolean {
  return D1_UUID_RE.test(value)
}

function parseD1DatabaseInfo(value: unknown): D1DatabaseInfo {
  if (
    !isRecord(value) ||
    typeof value.uuid !== 'string' ||
    !isD1DatabaseUuid(value.uuid) ||
    typeof value.name !== 'string' ||
    !D1_DATABASE_NAME_RE.test(value.name)
  ) {
    throw protocolError('Cloudflare D1 returned a malformed database record')
  }
  return {
    uuid: value.uuid,
    name: value.name,
    ...(typeof value.version === 'string' ? { version: value.version } : {}),
    ...(typeof value.created_at === 'string' ? { createdAt: value.created_at } : {}),
    ...(typeof value.file_size === 'number' && Number.isFinite(value.file_size) ? { fileSize: value.file_size } : {}),
    ...(typeof value.num_tables === 'number' && Number.isFinite(value.num_tables) ? { numTables: value.num_tables } : {}),
  }
}

function buildD1CatalogUrl(origin: string, accountId: string, databaseRef?: string): string {
  const catalog = `${origin}/accounts/${encodeURIComponent(accountId)}/d1/database`
  return databaseRef === undefined ? catalog : `${catalog}/${encodeURIComponent(databaseRef)}`
}

function getD1EndpointDatabaseRef(endpoint: string): string | undefined {
  const databaseRef = D1_QUERY_ENDPOINT_RE.exec(endpoint)?.[2]
  return databaseRef && D1_ID_RE.test(databaseRef) ? databaseRef : undefined
}

function validateD1CatalogOrigin(accountId: string, apiToken: string, apiOrigin?: string): string {
  if (!D1_ID_RE.test(accountId) || !apiToken.trim()) {
    throw new DatabaseDriverError('Cloudflare D1 requires a valid Account ID and API token', 'invalid_params', 'd1')
  }
  if (apiOrigin === undefined) return D1_DEFAULT_API_ORIGIN
  const validated = validateD1EndpointUrl(apiOrigin, { hasAuthToken: true })
  if (!validated.ok) throw new DatabaseDriverError(validated.error, 'INVALID_ENDPOINT', 'd1')
  if (/[?#]/.test(validated.url)) {
    throw new DatabaseDriverError(
      'Cloudflare D1 catalog URL must not include a query or fragment',
      'INVALID_ENDPOINT',
      'd1'
    )
  }
  return validated.url.replace(/\/+$/, '')
}

function sendD1CatalogRequest(url: string, apiToken: string, options?: D1CatalogOptions): Promise<D1HttpResponse> {
  return sendD1HttpRequest(
    url, 'GET', { Authorization: `Bearer ${apiToken.trim()}` }, undefined, options?.signal, options
  )
}

function parseD1CatalogEnvelope(response: D1HttpResponse, databaseRef?: string): ReturnType<typeof parseD1Envelope> {
  const { rawText, responseOk, responseStatus, retryAfter } = response
  if (!responseOk) {
    const detail = scrubDriverErrorText(parseD1ErrorEnvelopeSafe(rawText)?.errors.join('; ') ?? '')
    throw protocolError(formatD1HttpErrorMessage(responseStatus, detail, rawText, retryAfter, databaseRef))
  }
  const envelope = parseD1Envelope(rawText)
  if (envelope.success !== true) {
    throw protocolError(scrubDriverErrorText(envelope.errors.join('; ')) || 'Cloudflare D1 catalog request failed')
  }
  return envelope
}

export async function getD1DatabaseDetails(
  accountId: string,
  nameOrId: string,
  apiToken: string,
  options?: D1CatalogOptions
): Promise<D1DatabaseInfo | null> {
  const origin = validateD1CatalogOrigin(accountId, apiToken, options?.apiOrigin)
  if (!isD1DatabaseUuid(nameOrId) && !D1_DATABASE_NAME_RE.test(nameOrId)) {
    throw new DatabaseDriverError('Cloudflare D1 requires a valid database name or UUID', 'invalid_params', 'd1')
  }
  const url = buildD1CatalogUrl(origin, accountId, nameOrId)
  const response = await sendD1CatalogRequest(url, apiToken, options)
  if (response.responseStatus === 404) return null
  return parseD1DatabaseInfo(parseD1CatalogEnvelope(response, nameOrId).result)
}

export async function listD1Databases(
  accountId: string,
  apiToken: string,
  options?: D1CatalogOptions
): Promise<D1DatabaseInfo[]> {
  const origin = validateD1CatalogOrigin(accountId, apiToken, options?.apiOrigin)
  const catalog = buildD1CatalogUrl(origin, accountId)
  const seen = new Set<string>()
  const databases: D1DatabaseInfo[] = []
  for (let page = 1; page <= 10; page++) {
    const response = await sendD1CatalogRequest(`${catalog}?page=${page}&per_page=100`, apiToken, options)
    const { result, resultInfo } = parseD1CatalogEnvelope(response)
    if (!Array.isArray(result)) throw protocolError('Cloudflare D1 returned a malformed database list')
    if (result.length === 0) break
    for (const item of result) {
      const info = parseD1DatabaseInfo(item)
      const uuid = info.uuid.toLowerCase()
      if (seen.has(uuid)) continue
      seen.add(uuid)
      databases.push(info)
    }
    const { total_count, per_page } = isRecord(resultInfo) ? resultInfo : {}
    if (typeof total_count === 'number' && seen.size >= total_count) break
    if (result.length < (typeof per_page === 'number' ? per_page : 100)) break
  }
  return databases
}

function resolveD1Endpoint(profile: ConnectionProfile, authToken?: string): string {
  const custom = (profile.url || '').trim()
  if (custom) {
    const validated = validateD1EndpointUrl(custom, {
      hasAuthToken: Boolean(authToken && authToken.trim().length > 0),
    })
    if (!validated.ok) {
      throw new DatabaseDriverError(validated.error, 'INVALID_ENDPOINT', 'd1')
    }
    const parsedCustom = new URL(validated.url)
    if (
      /^\/client\/v4\/accounts\/[a-zA-Z0-9_-]{1,128}\/d1\/database\/[a-zA-Z0-9_-]{1,128}\/?$/i.test(
        parsedCustom.pathname
      )
    ) {
      parsedCustom.pathname = `${parsedCustom.pathname.replace(/\/+$/, '')}/query`
      return parsedCustom.toString()
    }
    return validated.url
  }
  const accountId = (profile.d1AccountId || '').trim()
  const databaseId = (profile.d1DatabaseId || '').trim()
  if (!accountId || !databaseId) {
    throw new DatabaseDriverError(
      'Cloudflare D1 requires an Account ID and Database ID',
      'invalid_params',
      'd1'
    )
  }
  if (!D1_ID_RE.test(accountId) || !D1_ID_RE.test(databaseId)) {
    throw new DatabaseDriverError(
      'Cloudflare D1 Account ID and Database ID may only contain letters, digits, "-" and "_"',
      'invalid_params',
      'd1'
    )
  }
  return `${D1_DEFAULT_API_ORIGIN}/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`
}

export class D1Session implements IDatabaseSession {
  readonly driverType = 'd1' as const
  readonly profile: ConnectionProfile
  private readonly initialEndpoint: string
  private activeEndpoint: string
  private resolvedDatabaseUuid?: string
  private resolvedDatabaseName?: string
  private readonly authToken?: string
  private readonly tlsOptions?: tls.ConnectionOptions
  private readonly tlsDisabled: boolean
  private readonly activeQueries = new Map<string, ActiveD1Query>()
  private readonly tableDetailsCache = new TableDetailsCache()
  private isClosed = false

  constructor(
    profile: ConnectionProfile,
    authToken?: string,
    tlsOverride?: false | tls.ConnectionOptions
  ) {
    this.profile = profile
    this.authToken = authToken
    this.tlsDisabled = tlsOverride === false
    this.tlsOptions = tlsOverride === false ? undefined : tlsOverride
    this.initialEndpoint = resolveD1Endpoint(profile, authToken)
    this.activeEndpoint = this.initialEndpoint
  }

  get endpoint(): string {
    return this.activeEndpoint
  }

  get resolvedDbName(): string | undefined {
    return this.resolvedDatabaseName
  }

  isAlive(): boolean {
    return !this.isClosed
  }

  clearSchemaCache(): void {
    this.tableDetailsCache.clear()
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.authToken && this.authToken.trim().length > 0) {
      headers['Authorization'] = `Bearer ${this.authToken.trim()}`
    }
    return headers
  }

  private requestD1Http(
    url: string,
    method: 'GET' | 'POST',
    bodyText: string | undefined,
    signal?: AbortSignal,
    timeoutOrOptions?: number | D1HttpOptions
  ): Promise<D1HttpResponse> {
    const options = typeof timeoutOrOptions === 'number'
      ? { timeoutMs: timeoutOrOptions }
      : timeoutOrOptions
    return sendD1HttpRequest(url, method, this.buildHeaders(), bodyText, signal, {
      ...options,
      tlsOptions: this.tlsOptions,
    })
  }

  private postD1Json(
    bodyText: string,
    signal?: AbortSignal,
    timeoutOrOptions?: number | D1HttpOptions
  ): Promise<D1HttpResponse> {
    return this.requestD1Http(this.activeEndpoint, 'POST', bodyText, signal, timeoutOrOptions)
  }

  private shouldTryLazyNameResolution(status: number, errInfo: D1ErrorEnvelope | null) {
    if (this.resolvedDatabaseUuid) return undefined
    const match = D1_QUERY_ENDPOINT_RE.exec(this.activeEndpoint)
    if (!match) return undefined
    const [, accountId, databaseRef] = match
    if (
      !D1_ID_RE.test(accountId) ||
      isD1DatabaseUuid(databaseRef) ||
      !D1_DATABASE_NAME_RE.test(databaseRef)
    ) return undefined
    if (
      status === 404 ||
      (status === 400 && (errInfo?.codes.includes(7404) || errInfo?.codes.includes(7003) ||
        /uuid|not\s+found|database/i.test(errInfo?.errors.join(' ') ?? '')))
    ) {
      return { accountId, databaseRef }
    }
    return undefined
  }

  private async handleD1QueryHttpError(
    response: D1HttpResponse,
    allowNameResolution: boolean,
    signal?: AbortSignal,
    timeoutMs?: number,
    conflictSentinel?: string
  ): Promise<void> {
    const { rawText, responseStatus, retryAfter } = response
    const errInfo = parseD1ErrorEnvelopeSafe(rawText)
    const detail = scrubDriverErrorText(errInfo?.errors.join('; ') ?? '')
    if (
      detail.includes('__datanoa_fk_violation__') ||
      (conflictSentinel && isGuardConflictDetail(detail, conflictSentinel))
    ) {
      throw this.toBatchError(detail, conflictSentinel)
    }
    const target = allowNameResolution && this.shouldTryLazyNameResolution(responseStatus, errInfo)
    if (target) {
      const url = buildD1CatalogUrl(D1_DEFAULT_API_ORIGIN, target.accountId, target.databaseRef)
      const catalogResponse = await this.requestD1Http(url, 'GET', undefined, signal, timeoutMs)
      const info = parseD1DatabaseInfo(parseD1CatalogEnvelope(catalogResponse, target.databaseRef).result)
      if (!this.resolvedDatabaseUuid) {
        this.resolvedDatabaseUuid = info.uuid
        this.resolvedDatabaseName = info.name
        this.activeEndpoint = `${buildD1CatalogUrl(D1_DEFAULT_API_ORIGIN, target.accountId, info.uuid)}/query`
      }
      return
    }
    const databaseRef = this.resolvedDatabaseName ?? getD1EndpointDatabaseRef(this.activeEndpoint)
    throw protocolError(formatD1HttpErrorMessage(responseStatus, detail, rawText, retryAfter, databaseRef))
  }

  /**
   * Executes one single-statement parameterized query for Local MCP over verified HTTPS.
   * Never uses batching or `/raw`, blocks HTTP redirects, and checks `assertCurrent` around I/O.
   */
  async executeMcpQuery(
    sql: string,
    params: unknown[],
    signal: AbortSignal,
    assertCurrent: () => void,
    options?: { mutation?: boolean; timeoutMs?: number; onDispatch?: () => void }
  ): Promise<{ rows: Record<string, unknown>[]; changes?: number }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'd1')
    }
    const mutation = options?.mutation === true
    if (mutation && this.profile.readOnly) {
      throw new DatabaseDriverError('Connection is read-only', 'READ_ONLY', 'd1')
    }
    if (
      this.tlsDisabled ||
      this.tlsOptions?.rejectUnauthorized === false ||
      this.profile.sslRejectUnauthorized === false ||
      this.profile.ssl === false ||
      this.profile.sslMode === 'disable' ||
      this.profile.sslMode === 'require' ||
      this.profile.sslMode === 'verify-ca'
    ) {
      throw new DatabaseDriverError(
        'Cloudflare D1 MCP queries require verified HTTPS TLS',
        'TLS_REQUIRED',
        'd1'
      )
    }
    if (!this.authToken || this.authToken.trim().length === 0) {
      throw new DatabaseDriverError('Cloudflare D1 MCP queries require an API token', 'D1_ERROR', 'd1')
    }
    const parsedEndpoint = new URL(this.initialEndpoint)
    if (
      parsedEndpoint.protocol !== 'https:' ||
      parsedEndpoint.username ||
      parsedEndpoint.password ||
      parsedEndpoint.search ||
      parsedEndpoint.hash ||
      parsedEndpoint.pathname.toLowerCase().endsWith('/raw') ||
      !parsedEndpoint.pathname.toLowerCase().endsWith('/query')
    ) {
      throw new DatabaseDriverError('Unsupported Cloudflare D1 MCP endpoint', 'INVALID_ENDPOINT', 'd1')
    }
    if (params.length > D1_MAX_PARAMS_PER_STATEMENT) {
      throw new DatabaseDriverError(
        `Cloudflare D1 allows at most ${D1_MAX_PARAMS_PER_STATEMENT} bound parameters per statement`,
        'D1_ERROR',
        'd1'
      )
    }
    if (Buffer.byteLength(sql, 'utf8') > D1_MAX_SQL_BYTES) {
      throw new DatabaseDriverError(
        `Cloudflare D1 allows at most ${D1_MAX_SQL_BYTES} bytes per SQL statement`,
        'D1_ERROR',
        'd1'
      )
    }
    if (signal.aborted) {
      throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'd1')
    }
    assertCurrent()

    const boundedTimeoutMs =
      typeof options?.timeoutMs === 'number' &&
      Number.isSafeInteger(options.timeoutMs) &&
      options.timeoutMs >= 1 &&
      options.timeoutMs <= 60_000
        ? options.timeoutMs
        : MCP_D1_HTTP_TIMEOUT_MS

    let dispatched = false
    let httpResponse: D1HttpResponse
    try {
      httpResponse = await this.requestD1Http(
        this.initialEndpoint,
        'POST',
        JSON.stringify({ sql, params: params.map(normalizeD1Param) }),
        signal,
        {
          timeoutMs: boundedTimeoutMs,
          maxBytes: MAX_MCP_D1_RESPONSE_BYTES,
          forceNodeHttps: true,
          onDispatch: () => {
            options?.onDispatch?.()
            dispatched = true
          },
        }
      )
    } catch (err: unknown) {
      if (
        mutation &&
        dispatched &&
        err instanceof DatabaseDriverError &&
        (err.code === 'TIMEOUT' ||
          err.code === 'CONNECTION_FAILED' ||
          err.code === 'cancelled' ||
          err.code === 'D1_RESPONSE_TOO_LARGE')
      ) {
        throw new DatabaseDriverError(
          'Cloudflare D1 write outcome is unknown after dispatch',
          'commit_outcome_unknown',
          'd1',
          err
        )
      }
      throw err
    }

    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'd1')
    }
    const { rawText, responseOk, responseStatus, retryAfter } = httpResponse
    const clientRejection = !responseOk && responseStatus >= 400 && responseStatus < 500 && responseStatus !== 408
    if (clientRejection) {
      const detail = scrubDriverErrorText(parseD1ErrorEnvelopeSafe(rawText)?.errors.join('; ') ?? '')
      const databaseRef = getD1EndpointDatabaseRef(this.initialEndpoint)
      const message = responseStatus === 404
        ? (databaseRef && !isD1DatabaseUuid(databaseRef)
          ? `Cloudflare D1 database "${databaseRef}" not found on the pinned MCP query endpoint. Configure the D1 database UUID instead of a database name for Local MCP.`
          : databaseRef
            ? `Cloudflare D1 database "${databaseRef}" not found in account. Check your Account ID and database UUID.`
            : 'Cloudflare D1 database not found. Check your Account ID and database UUID.')
        : formatD1HttpErrorMessage(
          responseStatus,
          detail,
          rawText,
          retryAfter,
          databaseRef,
          false
        )
      throw new DatabaseDriverError(
        message,
        'D1_CLIENT_ERROR',
        'd1'
      )
    }
    if (signal.aborted) {
      if (mutation && dispatched) {
        throw new DatabaseDriverError(
          'Cloudflare D1 write outcome is unknown after dispatch',
          'commit_outcome_unknown',
          'd1'
        )
      }
      throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'd1')
    }
    assertCurrent()

    if (!responseOk) {
      const detail = scrubDriverErrorText(parseD1ErrorEnvelopeSafe(rawText)?.errors.join('; ') ?? '')
      const errorCode = mutation && dispatched ? 'commit_outcome_unknown' : 'D1_SERVER_ERROR'
      throw new DatabaseDriverError(
        formatD1HttpErrorMessage(
          responseStatus,
          detail,
          rawText,
          retryAfter,
          getD1EndpointDatabaseRef(this.initialEndpoint),
          false
        ),
        errorCode,
        'd1'
      )
    }
    try {
      const envelope = parseD1Envelope(rawText)
      const detail = scrubDriverErrorText(envelope.errors.join('; '))
      if (envelope.success === false) {
        throw new DatabaseDriverError(detail || 'Cloudflare D1 query failed', 'D1_CLIENT_ERROR', 'd1')
      }
      if (envelope.success !== true) {
        throw protocolError(detail || 'Cloudflare D1 query failed')
      }
      if (!Array.isArray(envelope.result) || envelope.result.length !== 1) {
        throw protocolError('Cloudflare D1 returned an unexpected number of query results')
      }
      const firstResult = envelope.result[0]
      if (isRecord(firstResult) && firstResult.success === false) {
        throw new DatabaseDriverError(detail || 'Cloudflare D1 reported a failed statement', 'D1_CLIENT_ERROR', 'd1')
      }
      const statement = validateD1StatementPayload(firstResult, !mutation)
      if (mutation) {
        const changes = statement.meta?.changes ?? 0
        if (typeof changes !== 'number' || !Number.isSafeInteger(changes) || changes < 0) {
          throw protocolError('Cloudflare D1 returned an invalid statement change count')
        }
        return {
          rows: statement.results ?? [],
          changes,
        }
      }
      const rows = statement.results ?? []
      return {
        rows,
        ...(statement.meta?.changes !== undefined ? { changes: statement.meta.changes } : {}),
      }
    } catch (err: unknown) {
      if (mutation && err instanceof DatabaseDriverError && err.code === 'D1_ERROR') {
        throw new DatabaseDriverError(
          'Cloudflare D1 write outcome is unknown after dispatch',
          'commit_outcome_unknown',
          'd1',
          err
        )
      }
      throw err
    }
  }

  private async execute(
    sql: string,
    params: unknown[] = [],
    signal?: AbortSignal,
    options?: { mutation?: boolean; timeoutMs?: number },
    allowNameResolution = true
  ): Promise<D1QueryResultPayload> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'd1')
    }

    const response = await this.postD1Json(
      JSON.stringify({ sql, params: params.map(normalizeD1Param) }),
      signal,
      options?.timeoutMs
    )

    if (!response.responseOk) {
      await this.handleD1QueryHttpError(response, allowNameResolution, signal, options?.timeoutMs)
      return this.execute(sql, params, signal, options, false)
    }

    const envelope = parseD1Envelope(response.rawText)
    const detail = scrubDriverErrorText(envelope.errors.join('; '))
    if (detail.includes('__datanoa_fk_violation__')) {
      throw new DatabaseDriverError('FOREIGN KEY constraint failed', 'D1_ERROR', 'd1')
    }
    if (envelope.success === false) {
      throw new DatabaseDriverError(detail || 'Cloudflare D1 query failed', 'D1_ERROR', 'd1')
    }
    if (options?.mutation) {
      if (!Array.isArray(envelope.result)) {
        throw protocolError('Cloudflare D1 returned a malformed mutation result')
      }
      if (envelope.result.length !== 1) {
        throw protocolError('Cloudflare D1 returned an unexpected number of mutation results')
      }
      return validateMutationResultPayload(envelope.result[0])
    }
    const first = Array.isArray(envelope.result) ? envelope.result[0] : undefined
    return isRecord(first) ? (first as D1QueryResultPayload) : {}
  }

  private readonly queryExecutor = async (
    sql: string,
    params?: unknown[]
  ): Promise<Record<string, unknown>[]> => {
    const res = await this.execute(sql, params || [])
    return res.results || []
  }

  async test(): Promise<{ ok: boolean; message?: string }> {
    if (this.isClosed) return { ok: false, message: 'Session is closed' }
    try {
      await this.execute('SELECT 1;')
      return { ok: true, message: 'Cloudflare D1 connection valid' }
    } catch (err: unknown) {
      return attachDriverTestRawError(
        {
          ok: false,
          message:
            scrubDriverErrorText(err instanceof Error ? err.message : '') ||
            'Failed to connect to Cloudflare D1',
        },
        err
      )
    }
  }

  async close(): Promise<void> {
    this.tableDetailsCache.clear()
    if (this.isClosed) return
    this.isClosed = true
    for (const active of this.activeQueries.values()) {
      active.cancelled = true
      active.controller.abort()
    }
    this.activeQueries.clear()
  }

  async listObjects(schema?: string): Promise<SchemaObject[]> {
    return introspectSqliteObjects(this.queryExecutor, (schema || 'main').trim() || 'main')
  }

  async listSchemas(): Promise<{ schemas: string[]; defaultSchema: string }> {
    return { schemas: ['main'], defaultSchema: 'main' }
  }

  async getObjectDdl(name: string, kind: SchemaObjectKind, schema?: string): Promise<string> {
    if (kind === 'table' || kind === 'view') return this.getDdl(name, schema)
    return introspectSqliteObjectDdl(this.queryExecutor, name, kind, schema || 'main')
  }

  async exportSchemaDdl(schema?: string): Promise<{ ddl: string; objectCount: number }> {
    const targetSchema = (schema || 'main').trim() || 'main'
    const objects = await this.listObjects(targetSchema)
    return collectAndAssembleSchemaDdl({
      dialect: 'd1',
      schemaName: targetSchema,
      objects,
      getObjectDdl: (object) =>
        object.kind === 'table' || object.kind === 'view'
          ? this.fetchTableOrViewDdl(object.name, targetSchema, false)
          : this.getObjectDdl(object.name, object.kind, targetSchema),
    })
  }

  async getTableDetails(table: string, schema?: string): Promise<TableDetails> {
    const targetSchema = schema || 'main'
    const cached = this.tableDetailsCache.get(targetSchema, 'main', table)
    if (cached) return cached
    const details = await introspectSqliteTableDetails(this.queryExecutor, table, targetSchema)
    this.tableDetailsCache.set(targetSchema, 'main', table, details)
    return details
  }

  async introspectErGraph(schema?: string): Promise<SchemaErGraph> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'd1')
    }
    const targetSchema = (schema || 'main').trim() || 'main'
    const masterRows = await this.queryExecutor(`
      SELECT name, type AS kind, sql
      FROM sqlite_master
      WHERE type IN ('table', 'view')
        AND name NOT LIKE 'sqlite!_%' ESCAPE '!'
        AND UPPER(COALESCE(sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
      ORDER BY name ASC;
    `)

    const tableSqlByName = new Map<string, string>()
    const tables: RawErTableRow[] = []
    for (const r of masterRows) {
      if (typeof r.name !== 'string' || r.name.length === 0) continue
      tables.push({
        schema: targetSchema,
        name: String(r.name),
        kind: r.kind === 'view' ? 'view' : 'table',
      })
      if (typeof r.sql === 'string') {
        tableSqlByName.set(String(r.name), r.sql)
      }
    }

    if (tables.length === 0) {
      return buildSchemaErGraphFromCatalogRows({
        connectionId: this.profile.id,
        schema: targetSchema,
        completeness: 'full',
        tables: [],
        columns: [],
        foreignKeys: [],
      })
    }

    let rawColRows: Record<string, unknown>[] = []
    let rawFkRows: Record<string, unknown>[] = []
    let rawUniqRows: Record<string, unknown>[] = []

    const collectD1UniqueFallback = async (): Promise<void> => {
      const idxListItems: Array<{ tableName: string; sql: string }> = []
      for (const tbl of tables) {
        if (tbl.kind === 'view') continue
        const quoted = `"${tbl.name.replace(/"/g, '""')}"`
        idxListItems.push({ tableName: tbl.name, sql: `PRAGMA index_list(${quoted});` })
      }
      if (idxListItems.length === 0) return

      const candidateIndexes: Array<{ tableName: string; indexName: string; isPartial: number; sql: string }> = []
      let listViaBatch = false
      try {
        const D1_BATCH_CHUNK = 40
        for (let offset = 0; offset < idxListItems.length; offset += D1_BATCH_CHUNK) {
          const slice = idxListItems.slice(offset, offset + D1_BATCH_CHUNK)
          const payloads = await this.executeBatch(slice.map((item) => ({ sql: item.sql, params: [] })))
          for (let i = 0; i < slice.length; i++) {
            const rows = payloads[i]?.results || []
            for (const il of rows) {
              if (Number(il.unique ?? 0) !== 1 || Number(il.partial ?? 0) !== 0) continue
              const idxName = typeof il.name === 'string' ? il.name : ''
              if (!idxName) continue
              const escapedIdx = `"${idxName.replace(/"/g, '""')}"`
              candidateIndexes.push({
                tableName: slice[i].tableName,
                indexName: idxName,
                isPartial: Number(il.partial ?? 0),
                sql: `PRAGMA index_info(${escapedIdx});`,
              })
            }
          }
        }
        listViaBatch = true
      } catch {
        listViaBatch = false
      }

      if (listViaBatch) {
        if (candidateIndexes.length === 0) return
        try {
          const D1_BATCH_CHUNK = 40
          for (let offset = 0; offset < candidateIndexes.length; offset += D1_BATCH_CHUNK) {
            const slice = candidateIndexes.slice(offset, offset + D1_BATCH_CHUNK)
            const payloads = await this.executeBatch(slice.map((item) => ({ sql: item.sql, params: [] })))
            for (let i = 0; i < slice.length; i++) {
              const meta = slice[i]
              const infoRows = payloads[i]?.results || []
              for (const ii of infoRows) {
                rawUniqRows.push({
                  table_name: meta.tableName,
                  index_name: meta.indexName,
                  is_partial: meta.isPartial,
                  seqno: ii.seqno,
                  cid: ii.cid,
                  col_name: ii.name,
                })
              }
            }
          }
          return
        } catch {
          rawUniqRows = []
        }
      }

      for (const tbl of tables) {
        if (tbl.kind === 'view') continue
        try {
          const quoted = `"${tbl.name.replace(/"/g, '""')}"`
          const idxList = await this.queryExecutor(`PRAGMA index_list(${quoted});`)
          for (const il of idxList) {
            if (Number(il.unique ?? 0) !== 1 || Number(il.partial ?? 0) !== 0) continue
            const idxName = typeof il.name === 'string' ? il.name : ''
            if (!idxName) continue
            const escapedIdx = `"${idxName.replace(/"/g, '""')}"`
            const infoRows = await this.queryExecutor(`PRAGMA index_info(${escapedIdx});`)
            for (const ii of infoRows) {
              rawUniqRows.push({
                table_name: tbl.name,
                index_name: idxName,
                is_partial: il.partial ?? 0,
                seqno: ii.seqno,
                cid: ii.cid,
                col_name: ii.name,
              })
            }
          }
        } catch {
          // Best-effort unique index fallback per table
        }
      }
    }

    try {
      rawColRows = await this.queryExecutor(`
        SELECT m.name AS table_name,
               p.name AS col_name,
               p.type AS col_type,
               p."notnull" AS col_notnull,
               p.pk AS col_pk,
               p.hidden AS col_hidden
        FROM sqlite_master m
        JOIN pragma_table_xinfo(m.name) p
        WHERE m.type IN ('table', 'view')
          AND m.name NOT LIKE 'sqlite!_%' ESCAPE '!'
          AND UPPER(COALESCE(m.sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
        ORDER BY m.name ASC, p.cid ASC;
      `)
      rawFkRows = await this.queryExecutor(`
        SELECT m.name AS table_name,
               f.id AS fk_id,
               f.seq AS seq,
               f."table" AS to_table,
               f."from" AS from_col,
               f."to" AS to_col,
               f.on_delete AS on_delete,
               f.on_update AS on_update
        FROM sqlite_master m
        JOIN pragma_foreign_key_list(m.name) f
        WHERE m.type = 'table'
          AND m.name NOT LIKE 'sqlite!_%' ESCAPE '!'
          AND UPPER(COALESCE(m.sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
        ORDER BY m.name ASC, f.id ASC, f.seq ASC;
      `)
      try {
        rawUniqRows = await this.queryExecutor(`
          SELECT m.name AS table_name,
                 il.name AS index_name,
                 il.partial AS is_partial,
                 ii.seqno AS seqno,
                 ii.cid AS cid,
                 ii.name AS col_name
          FROM sqlite_master m
          JOIN pragma_index_list(m.name) il
          JOIN pragma_index_info(il.name) ii
          WHERE m.type = 'table'
            AND m.name NOT LIKE 'sqlite!_%' ESCAPE '!'
            AND UPPER(COALESCE(m.sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
            AND il."unique" = 1
          ORDER BY m.name ASC, il.name ASC, ii.seqno ASC;
        `)
      } catch {
        await collectD1UniqueFallback()
      }
    } catch {
      const batchItems: Array<{ tableName: string; kind: 'col' | 'fk' | 'idx'; sql: string }> = []
      for (const tbl of tables) {
        const quoted = `"${tbl.name.replace(/"/g, '""')}"`
        batchItems.push({
          tableName: tbl.name,
          kind: 'col',
          sql: `PRAGMA table_xinfo(${quoted});`,
        })
        if (tbl.kind !== 'view') {
          batchItems.push({
            tableName: tbl.name,
            kind: 'fk',
            sql: `PRAGMA foreign_key_list(${quoted});`,
          })
          batchItems.push({
            tableName: tbl.name,
            kind: 'idx',
            sql: `PRAGMA index_list(${quoted});`,
          })
        }
      }

      const candidateIndexes: Array<{ tableName: string; indexName: string; isPartial: number; sql: string }> = []
      let batchSucceeded = false
      try {
        const D1_BATCH_CHUNK = 40
        for (let offset = 0; offset < batchItems.length; offset += D1_BATCH_CHUNK) {
          const slice = batchItems.slice(offset, offset + D1_BATCH_CHUNK)
          const payloads = await this.executeBatch(
            slice.map((item) => ({ sql: item.sql, params: [] }))
          )
          for (let i = 0; i < slice.length; i++) {
            const meta = slice[i]
            const rows = payloads[i]?.results || []
            if (meta.kind === 'col') {
              for (const r of rows) {
                rawColRows.push({
                  table_name: meta.tableName,
                  col_name: r.name,
                  col_type: r.type,
                  col_notnull: r.notnull,
                  col_pk: r.pk,
                  col_hidden: r.hidden,
                })
              }
            } else if (meta.kind === 'fk') {
              for (const r of rows) {
                rawFkRows.push({
                  table_name: meta.tableName,
                  fk_id: r.id,
                  seq: r.seq,
                  to_table: r.table,
                  from_col: r.from,
                  to_col: r.to,
                  on_delete: r.on_delete,
                  on_update: r.on_update,
                })
              }
            } else {
              for (const il of rows) {
                if (Number(il.unique ?? 0) !== 1 || Number(il.partial ?? 0) !== 0) continue
                const idxName = typeof il.name === 'string' ? il.name : ''
                if (!idxName) continue
                const escapedIdx = `"${idxName.replace(/"/g, '""')}"`
                candidateIndexes.push({
                  tableName: meta.tableName,
                  indexName: idxName,
                  isPartial: Number(il.partial ?? 0),
                  sql: `PRAGMA index_info(${escapedIdx});`,
                })
              }
            }
          }
        }
        for (let offset = 0; offset < candidateIndexes.length; offset += D1_BATCH_CHUNK) {
          const slice = candidateIndexes.slice(offset, offset + D1_BATCH_CHUNK)
          const payloads = await this.executeBatch(slice.map((item) => ({ sql: item.sql, params: [] })))
          for (let i = 0; i < slice.length; i++) {
            const meta = slice[i]
            const infoRows = payloads[i]?.results || []
            for (const ii of infoRows) {
              rawUniqRows.push({
                table_name: meta.tableName,
                index_name: meta.indexName,
                is_partial: meta.isPartial,
                seqno: ii.seqno,
                cid: ii.cid,
                col_name: ii.name,
              })
            }
          }
        }
        batchSucceeded = true
      } catch {
        batchSucceeded = false
      }

      if (!batchSucceeded) {
        rawColRows = []
        rawFkRows = []
        rawUniqRows = []
        for (const tbl of tables) {
          const quoted = `"${tbl.name.replace(/"/g, '""')}"`
          try {
            const rows = await this.queryExecutor(`PRAGMA table_xinfo(${quoted});`)
            for (const r of rows) {
              rawColRows.push({
                table_name: tbl.name,
                col_name: r.name,
                col_type: r.type,
                col_notnull: r.notnull,
                col_pk: r.pk,
                col_hidden: r.hidden,
              })
            }
          } catch {
            try {
              const fallbackRows = await this.queryExecutor(`PRAGMA table_info(${quoted});`)
              for (const r of fallbackRows) {
                rawColRows.push({
                  table_name: tbl.name,
                  col_name: r.name,
                  col_type: r.type,
                  col_notnull: r.notnull,
                  col_pk: r.pk,
                  col_hidden: 0,
                })
              }
            } catch {
              // Skip broken views or restricted D1 pragmas cleanly
            }
          }

          if (tbl.kind !== 'view') {
            try {
              const fkRows = await this.queryExecutor(`PRAGMA foreign_key_list(${quoted});`)
              for (const r of fkRows) {
                rawFkRows.push({
                  table_name: tbl.name,
                  fk_id: r.id,
                  seq: r.seq,
                  to_table: r.table,
                  from_col: r.from,
                  to_col: r.to,
                  on_delete: r.on_delete,
                  on_update: r.on_update,
                })
              }
            } catch {
              // Skip per-table foreign_key_list failure cleanly
            }
            try {
              const idxList = await this.queryExecutor(`PRAGMA index_list(${quoted});`)
              for (const il of idxList) {
                if (Number(il.unique ?? 0) !== 1 || Number(il.partial ?? 0) !== 0) continue
                const idxName = typeof il.name === 'string' ? il.name : ''
                if (!idxName) continue
                const escapedIdx = `"${idxName.replace(/"/g, '""')}"`
                const infoRows = await this.queryExecutor(`PRAGMA index_info(${escapedIdx});`)
                for (const ii of infoRows) {
                  rawUniqRows.push({
                    table_name: tbl.name,
                    index_name: idxName,
                    is_partial: il.partial ?? 0,
                    seqno: ii.seqno,
                    cid: ii.cid,
                    col_name: ii.name,
                  })
                }
              }
            } catch {
              // Best-effort unique index fallback per table
            }
          }
        }
      }
    }

    const uniqueSets: RawErUniqueSetRow[] = assembleSqliteUniqueSets(targetSchema, rawUniqRows)
    const { columns, foreignKeys } = assembleSqliteErColumnsAndForeignKeys({
      schema: targetSchema,
      tables,
      tableSqlByName,
      rawColRows,
      rawFkRows,
    })

    return buildSchemaErGraphFromCatalogRows({
      connectionId: this.profile.id,
      schema: targetSchema,
      completeness: 'full',
      tables,
      columns,
      uniqueSets,
      foreignKeys,
    })
  }

  async fetchPage(params: FetchPageParams): Promise<TableBrowseResult> {
    const details = await this.getTableDetails(params.table, params.schema)
    const built = buildSelectPageSql({
      driver: 'd1',
      table: params.table,
      schema: params.schema,
      page: params.page,
      pageSize: params.pageSize,
      sortColumn: params.sortColumn,
      sortDirection: params.sortDirection,
      primaryKey: details.primaryKey,
      whereClause: params.whereClause,
      orderByClause: params.orderByClause,
    })
    const [countRows, dataRows] = await Promise.all([
      this.queryExecutor(built.countSql),
      this.queryExecutor(built.sql, built.params),
    ])
    return assembleTableBrowseResult({
      tableDetails: details,
      rows: dataRows,
      countRow: countRows[0] || { total: 0 },
      page: params.page,
      pageSize: params.pageSize,
    })
  }

  async updateCell(params: UpdateCellParams): Promise<UpdateCellResult> {
    if (this.profile.readOnly) {
      throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', 'd1')
    }
    const originalColumnType = this.tableDetailsCache.findColumnType(
      params.schema,
      'main',
      params.table,
      params.column,
      params.columnType
    )
    const built = buildUpdateSql({
      driver: 'd1',
      table: params.table,
      schema: params.schema,
      column: params.column,
      newValue: params.newValue,
      primaryKeys: params.primaryKeys,
      originalValue: params.originalValue,
      originalColumnType,
    })
    const res = await this.execute(built.sql, built.params)
    const affectedRows = Number(res.meta?.changes ?? 0)
    if (affectedRows === 0) {
      throw new DatabaseDriverError(
        'Record was modified or deleted by another session (optimistic lock conflict)',
        'conflict',
        'd1'
      )
    }
    const reloadQuery = buildSelectByPrimaryKeySql({
      driver: 'd1',
      table: params.table,
      schema: params.schema,
      primaryKeys: params.primaryKeys,
      editedColumn: params.column,
      newValue: params.newValue,
    })
    let updatedRecord: Record<string, unknown> | undefined
    if (reloadQuery) {
      const rows = await this.queryExecutor(reloadQuery.sql, reloadQuery.params)
      updatedRecord = rows[0]
    }
    return { ok: true, affectedRows, updatedRecord }
  }

  async previewChanges(params: ApplyChangesParams): Promise<PreviewChangesResult> {
    const batch = buildBatchStatements({
      driver: 'd1',
      table: params.table,
      schema: params.schema,
      inserts: params.inserts,
      updates: params.updates,
      deletes: params.deletes,
      columnTypes: this.tableDetailsCache.resolveColumnTypes(
        params.schema,
        'main',
        params.table,
        params.columnTypes
      ),
    })
    return { statements: batch.previewStatements }
  }

  private async executeBatch(
    queries: Array<{ sql: string; params: unknown[] }>,
    signal?: AbortSignal,
    options?: { conflictSentinel?: string; timeoutMs?: number },
    allowNameResolution = true
  ): Promise<D1QueryResultPayload[]> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'd1')
    }
    if (queries.length === 0) return []
    for (const query of queries) {
      if (query.params.length > D1_MAX_PARAMS_PER_STATEMENT) {
        throw new DatabaseDriverError(
          `Cloudflare D1 allows at most ${D1_MAX_PARAMS_PER_STATEMENT} bound parameters per statement; this statement needs ${query.params.length}`,
          'D1_ERROR',
          'd1'
        )
      }
      if (Buffer.byteLength(query.sql, 'utf8') > D1_MAX_SQL_BYTES) {
        throw new DatabaseDriverError(
          `Cloudflare D1 allows at most ${D1_MAX_SQL_BYTES} bytes per SQL statement`,
          'D1_ERROR',
          'd1'
        )
      }
    }
    if (queries.length === 1) {
      return [
        await this.execute(
          queries[0].sql, queries[0].params, signal,
          { mutation: true, timeoutMs: options?.timeoutMs },
          allowNameResolution
        ),
      ]
    }

    const response = await this.postD1Json(
      JSON.stringify({
        batch: queries.map((q) => ({ sql: q.sql, params: q.params.map(normalizeD1Param) })),
      }),
      signal,
      options?.timeoutMs
    )

    if (!response.responseOk) {
      await this.handleD1QueryHttpError(
        response, allowNameResolution, signal, options?.timeoutMs, options?.conflictSentinel
      )
      return this.executeBatch(queries, signal, options, false)
    }
    const envelope = parseD1Envelope(response.rawText)
    const detail = scrubDriverErrorText(envelope.errors.join('; '))
    if (envelope.success === false) {
      throw this.toBatchError(
        detail || 'Cloudflare D1 rejected the batch query',
        options?.conflictSentinel
      )
    }
    if (!Array.isArray(envelope.result)) {
      throw protocolError('Cloudflare D1 returned a malformed batch result')
    }
    return envelope.result.map((item) => validateMutationResultPayload(item))
  }

  private toBatchError(detail: string, conflictSentinel?: string): DatabaseDriverError {
    if (detail.includes('__datanoa_fk_violation__')) {
      return new DatabaseDriverError('FOREIGN KEY constraint failed', 'D1_ERROR', 'd1')
    }
    if (conflictSentinel && isGuardConflictDetail(detail, conflictSentinel)) {
      return new DatabaseDriverError(
        'Record was modified or deleted by another session (optimistic lock conflict)',
        'conflict',
        'd1'
      )
    }
    return new DatabaseDriverError(detail, 'D1_ERROR', 'd1')
  }

  async applyChanges(params: ApplyChangesParams): Promise<ApplyChangesResult> {
    if (this.profile.readOnly) {
      throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', 'd1')
    }
    const batch = buildBatchStatements({
      driver: 'd1',
      table: params.table,
      schema: params.schema,
      inserts: params.inserts,
      updates: params.updates,
      deletes: params.deletes,
      columnTypes: this.tableDetailsCache.resolveColumnTypes(
        params.schema,
        'main',
        params.table,
        params.columnTypes
      ),
    })
    if (batch.all.length === 0) {
      return { ok: true, inserted: 0, updated: 0, deleted: 0, statements: [] }
    }

    const qTable = quoteQualifiedTable(params.table, params.schema, 'd1')
    const insertStatements: Array<{ sql: string; params: unknown[]; rowCount: number }> = []
    const rawInserts = params.inserts || []
    let insertCursor = 0
    while (insertCursor < rawInserts.length) {
      const firstRow = rawInserts[insertCursor]
      const cols = Object.entries(firstRow || {})
        .filter(([, val]) => val !== undefined)
        .map(([col]) => col)
      if (cols.length === 0) {
        insertStatements.push({ sql: `INSERT INTO ${qTable} DEFAULT VALUES;`, params: [], rowCount: 1 })
        insertCursor += 1
        continue
      }
      const colSig = cols.join('\0')
      const maxRowsPerStmt = Math.max(1, Math.floor(D1_MAX_PARAMS_PER_STATEMENT / cols.length))
      const quotedCols = cols.map((c) => quoteIdentForDialect(c, 'd1')).join(', ')
      const rowPlaceholder = `(${cols.map(() => '?').join(', ')})`
      const prefixBytes = Buffer.byteLength(`INSERT INTO ${qTable} (${quotedCols}) VALUES ;`, 'utf8')
      const perRowSqlBytes = Buffer.byteLength(rowPlaceholder, 'utf8') + 2
      const estimateRowParamBytes = (row: Record<string, unknown>): number => {
        let total = 0
        for (const col of cols) {
          const serialized = JSON.stringify(normalizeD1Param(row[col]))
          total += serialized ? Buffer.byteLength(serialized, 'utf8') + 1 : 4
        }
        return total
      }

      const chunkRows: Record<string, unknown>[] = [firstRow]
      let runningSqlBytes = prefixBytes + perRowSqlBytes
      let runningPayloadBytes = estimateRowParamBytes(firstRow)
      let nextIdx = insertCursor + 1
      while (nextIdx < rawInserts.length && chunkRows.length < maxRowsPerStmt) {
        const candidate = rawInserts[nextIdx]
        const candidateCols = Object.entries(candidate || {})
          .filter(([, val]) => val !== undefined)
          .map(([col]) => col)
        if (candidateCols.join('\0') !== colSig) break
        const candidateParamBytes = estimateRowParamBytes(candidate)
        if (
          runningSqlBytes + perRowSqlBytes > D1_SAFE_SQL_BYTES ||
          runningPayloadBytes + candidateParamBytes > D1_SAFE_BATCH_PAYLOAD_BYTES
        ) {
          break
        }
        chunkRows.push(candidate)
        runningSqlBytes += perRowSqlBytes
        runningPayloadBytes += candidateParamBytes
        nextIdx += 1
      }
      const valuesSql = chunkRows.map(() => rowPlaceholder).join(', ')
      const boundParams: unknown[] = []
      for (const row of chunkRows) {
        for (const col of cols) boundParams.push(row[col])
      }
      insertStatements.push({
        sql: `INSERT INTO ${qTable} (${quotedCols}) VALUES ${valuesSql};`,
        params: boundParams,
        rowCount: chunkRows.length,
      })
      insertCursor = nextIdx
    }

    const planned: Array<{
      kind: 'delete' | 'update' | 'insert'
      sql: string
      params: unknown[]
      expectedRows: number
    }> = [
      ...batch.deletes.map((s) => ({ kind: 'delete' as const, sql: s.sql, params: s.params, expectedRows: 1 })),
      ...batch.updates.map((s) => ({ kind: 'update' as const, sql: s.sql, params: s.params, expectedRows: 1 })),
      ...insertStatements.map((s) => ({
        kind: 'insert' as const,
        sql: s.sql,
        params: s.params,
        expectedRows: s.rowCount,
      })),
    ]

    const queries: Array<{ sql: string; params: unknown[] }> = []
    const layout: Array<{
      kind: 'delete' | 'update' | 'insert'
      queryIndex: number
      guardIndex?: number
      expectedRows: number
    }> = []
    for (const item of planned) {
      const queryIndex = queries.length
      queries.push({ sql: item.sql, params: item.params })
      let guardIndex: number | undefined
      if (item.kind === 'delete' || item.kind === 'update') {
        guardIndex = queries.length
        queries.push({ sql: D1_GUARD_SQL, params: [] })
      }
      layout.push({ kind: item.kind, queryIndex, guardIndex, expectedRows: item.expectedRows })
    }

    const guarded = layout.some((item) => item.guardIndex !== undefined)
    const payloads = await this.executeBatch(
      queries,
      undefined,
      guarded ? { conflictSentinel: D1_GUARD_SENTINEL } : undefined
    )

    if (payloads.length !== queries.length) {
      throw new DatabaseDriverError(
        'Cloudflare D1 returned an unexpected number of batch results',
        'D1_ERROR',
        'd1'
      )
    }
    for (const payload of payloads) {
      if (payload && payload.success === false) {
        throw new DatabaseDriverError(
          'Cloudflare D1 reported a failed statement inside the batch',
          'D1_ERROR',
          'd1'
        )
      }
    }

    let deleted = 0
    let updated = 0
    let inserted = 0
    for (const item of layout) {
      if (item.kind === 'insert') {
        const changes = payloads[item.queryIndex]?.meta?.changes
        inserted += typeof changes === 'number' ? changes : item.expectedRows
        continue
      }
      const guardIndex = item.guardIndex
      if (typeof guardIndex !== 'number') {
        throw new DatabaseDriverError(
          'Cloudflare D1 did not confirm the optimistic lock guard for a guarded statement',
          'D1_ERROR',
          'd1'
        )
      }
      const guardRows = payloads[guardIndex]?.results
      const guardRow = Array.isArray(guardRows) && guardRows.length === 1 ? guardRows[0] : undefined
      if (!isRecord(guardRow) || guardRow.guard_ok !== 1) {
        throw new DatabaseDriverError(
          'Cloudflare D1 did not confirm the optimistic lock guard for a guarded statement',
          'D1_ERROR',
          'd1'
        )
      }
      if (item.kind === 'delete') deleted += 1
      else updated += 1
    }

    return { ok: true, inserted, updated, deleted, statements: batch.previewStatements }
  }

  async getDdl(table: string, schema?: string): Promise<string> {
    return this.fetchTableOrViewDdl(table, schema, true)
  }

  private async fetchTableOrViewDdl(
    table: string,
    schema: string | undefined,
    includeTriggers: boolean
  ): Promise<string> {
    const targetSchema = schema?.trim()
    const masterTable =
      targetSchema && targetSchema.toLowerCase() !== 'main'
        ? `${quoteIdentForDialect(targetSchema, 'd1')}.sqlite_master`
        : 'sqlite_master'
    const attachedTypes = includeTriggers ? "'index', 'trigger'" : "'index'"
    const rows = await this.queryExecutor(
      `
        SELECT type, sql
        FROM ${masterTable}
        WHERE ((type IN ('table', 'view') AND name = ?) OR (type IN (${attachedTypes}) AND tbl_name = ?))
          AND sql IS NOT NULL
        ORDER BY CASE WHEN type IN ('table', 'view') THEN 0 WHEN type = 'index' THEN 1 ELSE 2 END, name ASC;
      `,
      [table, table]
    )
    const defs = rows
      .map((r) => (typeof r.sql === 'string' ? r.sql.trim() : ''))
      .filter((s) => s.length > 0)
    if (defs.length > 0) {
      return defs.map((s) => (s.endsWith(';') ? s : `${s};`)).join('\n\n')
    }
    const details = await this.getTableDetails(table, schema)
    return reconstructTableDdl(details, 'd1')
  }

  async runQuery(
    queryId: string,
    sql: string,
    maxRows = 1000,
    timeoutMs?: number
  ): Promise<QueryResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'd1')
    }
    const trimmed = sql.trim()
    if (!trimmed) {
      throw new DatabaseDriverError('SQL statement cannot be empty', 'invalid_params', 'd1')
    }
    const controller = new AbortController()
    const active: ActiveD1Query = { controller, cancelled: false }
    this.activeQueries.set(queryId, active)
    const start = performance.now()
    try {
      const statements = splitSqlStatements(trimmed, 'd1').map((s) => s.text)
      if (
        this.profile.readOnly &&
        (isMutatingStatement(trimmed, 'd1') || statements.some((s) => isMutatingStatement(s, 'd1')))
      ) {
        throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', 'd1')
      }
      const sets: QueryResultSet[] = []
      let lastSelect: Omit<QueryResult, 'executionTimeMs'> | null = null
      let totalAffected = 0

      let payloads: D1QueryResultPayload[]
      if (statements.length > 1) {
        payloads = await this.executeBatch(
          statements.map((stmtSql) => ({ sql: stmtSql, params: [] })),
          controller.signal,
          { timeoutMs }
        )
      } else if (statements.length === 1) {
        try {
          payloads = [await this.execute(statements[0], [], controller.signal, { timeoutMs })]
        } catch (singleErr: unknown) {
          if (
            !active.cancelled &&
            !(
              singleErr instanceof DatabaseDriverError &&
              (singleErr.code === 'cancelled' ||
                singleErr.code === 'SESSION_CLOSED' ||
                singleErr.code === 'TIMEOUT')
            )
          ) {
            throw attachFailedStatementMeta(singleErr, 0, 1)
          }
          throw singleErr
        }
      } else {
        payloads = []
      }

      if (payloads.length !== statements.length) {
        throw protocolError('Cloudflare D1 returned an unexpected number of batch results')
      }

      for (let index = 0; index < statements.length; index++) {
        const statement = statements[index]
        const res = payloads[index] || {}
        const rows = res.results || []
        const columns = columnsFromRows(rows)
        const affected = Number(res.meta?.changes ?? 0)
        const stripped = statement.replace(/^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, '').trim()
        if (
          statements.length > 1 &&
          rows.length > 0 &&
          /^PRAGMA\s+(?:[A-Za-z_][A-Za-z0-9_]*\s*\.\s*)?foreign_key_check(?:\s*\(|\s*;|\s*$)/i.test(
            stripped
          )
        ) {
          throw attachFailedStatementMeta(
            new DatabaseDriverError('FOREIGN KEY constraint failed', 'D1_ERROR', 'd1'),
            index,
            statements.length
          )
        }
        const isPragmaWrite =
          /^PRAGMA\s+(?:[A-Za-z_][A-Za-z0-9_]*\s*\.\s*)?[A-Za-z_][A-Za-z0-9_]*\s*=/i.test(stripped)
        const isSelect =
          columns.length > 0 ||
          (/^PRAGMA\b/i.test(stripped) && !isPragmaWrite && !isMutatingStatement(statement, 'd1')) ||
          ((/^WITH\b/i.test(stripped) || /^(?:SELECT|EXPLAIN)\b/i.test(stripped)) &&
            !isMutatingStatement(statement, 'd1'))

        if (isSelect) {
          const limited = maxRows > 0 ? rows.slice(0, maxRows) : rows
          const result = {
            columns,
            rows: limited.map((row) => columns.map((col) => row[col.name] ?? null)),
            rowCount: limited.length,
            truncated: rows.length > limited.length,
            isSelect: true,
          }
          lastSelect = result
          sets.push({
            index,
            sqlPreview: compactSql(statement),
            columns,
            rows: result.rows,
            rowCount: result.rowCount,
            truncated: result.truncated,
            isSelect: true,
          })
        } else {
          totalAffected += affected
          sets.push({
            index,
            sqlPreview: compactSql(statement),
            columns: [{ name: 'affected_rows', type: 'INTEGER' }],
            rows: [[affected]],
            rowCount: 1,
            affectedRows: affected,
            truncated: false,
            isSelect: false,
          })
        }
      }

      const executionTimeMs = Math.round(performance.now() - start)
      if (lastSelect) {
        return {
          ...lastSelect,
          affectedRows: totalAffected,
          ...(sets.length > 1 ? { resultSets: sets } : {}),
          executionTimeMs,
        }
      }
      return {
        columns: [],
        rows: [],
        rowCount: 0,
        affectedRows: totalAffected,
        executionTimeMs,
        truncated: false,
        isSelect: false,
        ...(sets.length > 1 ? { resultSets: sets } : {}),
      }
    } catch (err) {
      if (active.cancelled && !(err instanceof DatabaseDriverError && err.code === 'cancelled')) {
        throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'd1', err)
      }
      throw err
    } finally {
      if (containsDdlStatement(sql, 'd1')) this.tableDetailsCache.clear()
      if (this.activeQueries.get(queryId) === active) this.activeQueries.delete(queryId)
    }
  }

  async cancelQuery(queryId: string): Promise<{ ok: boolean }> {
    const active = this.activeQueries.get(queryId)
    if (!active) return { ok: true }
    active.cancelled = true
    active.controller.abort()
    return { ok: true }
  }

  getTransactionState(): TransactionState {
    return createUnsupportedTransactionState(D1_UNSUPPORTED_TX_REASON)
  }

  async beginTransaction(): Promise<TransactionState> {
    throw createUnsupportedTransactionError('d1', D1_UNSUPPORTED_TX_REASON)
  }

  async commitTransaction(): Promise<TransactionState> {
    throw createUnsupportedTransactionError('d1', D1_UNSUPPORTED_TX_REASON)
  }

  async rollbackTransaction(): Promise<TransactionState> {
    throw createUnsupportedTransactionError('d1', D1_UNSUPPORTED_TX_REASON)
  }

  async setAutoCommit(enabled: boolean): Promise<TransactionState> {
    if (!enabled) throw createUnsupportedTransactionError('d1', D1_UNSUPPORTED_TX_REASON)
    return this.getTransactionState()
  }
}

export class D1Driver implements IDatabaseDriver {
  readonly type = 'd1' as const

  async createSession(
    profile: ConnectionProfile,
    authToken?: string,
    extraSecrets?: DriverTlsOptions
  ): Promise<IDatabaseSession> {
    const tlsOverride = await resolveEffectiveTlsOptions(
      profile,
      extraSecrets,
      extraSecrets?.tlsServername
    )
    return new D1Session(profile, authToken, tlsOverride)
  }

  async testConnection(
    profile: ConnectionProfile,
    authToken?: string,
    extraSecrets?: DriverTlsOptions
  ): Promise<{ ok: boolean; message?: string }> {
    return runDriverConnectionTest(
      () => this.createSession(profile, authToken, extraSecrets),
      (err) =>
        scrubDriverErrorText(err instanceof Error ? err.message : '') ||
        'Cloudflare D1 connection failed'
    )
  }
}
