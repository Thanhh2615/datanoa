import * as https from 'node:https'
import * as net from 'node:net'
import type * as tls from 'node:tls'
import { validateLibsqlEndpointUrl } from '../common/connection-uri'
import type { DriverTlsOptions } from '../common/tls-and-tunnel'
import { resolveEffectiveTlsOptions } from '../common/tls-and-tunnel'
import { scrubDriverErrorText } from '../common/sql-credentials'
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
  runDriverConnectionTest,
} from '../common/driver'
import {
  assembleTableBrowseResult,
  buildBatchStatements,
  buildSelectByPrimaryKeySql,
  buildSelectPageSql,
  buildUpdateSql,
} from '../common/update-builder'
import {
  TableDetailsCache,
  collectAndAssembleSchemaDdl,
  introspectSqliteObjectDdl,
  introspectSqliteObjects,
  introspectSqliteSchemas,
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
import { stripLeadingSqlComments } from '../common/sql-lexer'

const LIBSQL_HTTP_TIMEOUT_MS = 30_000
const MAX_LIBSQL_RESPONSE_BYTES = 32 * 1024 * 1024

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  const clHeader = response.headers?.get?.('content-length')
  if (clHeader) {
    const declared = Number(clHeader)
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel?.().catch(() => {})
      throw new DatabaseDriverError(
        `LibSQL HTTP response (${declared} bytes) exceeded the ${maxBytes}-byte safety limit.`,
        'RESPONSE_TOO_LARGE',
        'libsql'
      )
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let totalBytes = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          totalBytes += value.byteLength
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {})
            throw new DatabaseDriverError(
              `LibSQL HTTP response exceeded the ${maxBytes}-byte safety limit.`,
              'RESPONSE_TOO_LARGE',
              'libsql'
            )
          }
          chunks.push(value)
        }
      }
    } finally {
      reader.releaseLock()
    }
    const decoder = new TextDecoder('utf-8')
    let text = ''
    for (const chunk of chunks) {
      text += decoder.decode(chunk, { stream: true })
    }
    text += decoder.decode()
    return text
  }

  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new DatabaseDriverError(
      `LibSQL HTTP response exceeded the ${maxBytes}-byte safety limit.`,
      'RESPONSE_TOO_LARGE',
      'libsql'
    )
  }
  return text
}
const LIBSQL_UNSUPPORTED_TX_REASON =
  'LibSQL does not support interactive multi-statement transactions'

type HranaValue =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string }
  | { type: 'blob'; base64: string }

interface HranaExecuteStmt {
  sql: string
  args?: HranaValue[]
}

type HranaBatchCondition =
  | { type: 'ok'; step: number }
  | { type: 'error'; step: number }
  | { type: 'not'; cond: HranaBatchCondition }
  | { type: 'and'; conds: HranaBatchCondition[] }
  | { type: 'or'; conds: HranaBatchCondition[] }

interface HranaBatchStep {
  condition?: HranaBatchCondition
  stmt: HranaExecuteStmt
}

type HranaRequestItem =
  | { type: 'execute'; stmt: HranaExecuteStmt }
  | { type: 'batch'; batch: { steps: HranaBatchStep[] } }
  | { type: 'close' }

interface HranaExecuteResult {
  cols?: Array<{ name: string; decltype?: string | null }>
  rows?: HranaValue[][]
  affected_row_count?: number
  last_insert_rowid?: string | null
}

interface HranaErrorObj {
  message?: string
  code?: string
}

interface HranaBatchResult {
  step_results?: Array<HranaExecuteResult | null>
  step_errors?: Array<HranaErrorObj | null>
}

interface HranaPipelineResponseItem {
  type: 'ok' | 'error'
  response?: {
    type?: string
    result?: HranaExecuteResult & HranaBatchResult
  }
  error?: HranaErrorObj
}

interface HranaPipelineRawResponse {
  baton?: string | null
  base_url?: string | null
  results?: HranaPipelineResponseItem[]
}

const HRANA_CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/

function isIpLiteralHostname(hostname: string): boolean {
  const clean = hostname.trim().replace(/^\[|\]$/g, '')
  if (!clean) return false
  if (net.isIP(clean) !== 0) return true
  return /^\d+(?:\.\d+){3}$/.test(clean)
}

function formatHranaErrorMessage(message: string | undefined, fallback: string): string {
  const msg = scrubLibsqlErrorText((message || '').trim())
  if (msg.includes('__datanoa_fk_violation__')) {
    return 'FOREIGN KEY constraint failed'
  }
  return msg || fallback
}

function scrubLibsqlErrorText(input: string): string {
  return scrubDriverErrorText(input)
}

function resolveLibsqlPipelineUrl(profile: ConnectionProfile, authToken?: string): string {
  const wantsPlaintext = profile.ssl === false || profile.sslMode === 'disable'
  let raw = (profile.url || '').trim()
  if (!raw && profile.host) {
    const proto = wantsPlaintext ? 'http' : 'https'
    const isDefaultPort =
      !profile.port ||
      (proto === 'https' && profile.port === 443) ||
      (proto === 'http' && profile.port === 80)
    raw = isDefaultPort
      ? `${proto}://${profile.host}`
      : `${proto}://${profile.host}:${profile.port}`
  }
  if (!raw) {
    throw new DatabaseDriverError('Missing LibSQL URL or host', 'invalid_params', 'libsql')
  }

  const preferredProto = wantsPlaintext ? 'http' : 'https'
  if (/^libsql:\/\//i.test(raw)) {
    raw = raw.replace(/^libsql:\/\//i, `${preferredProto}://`)
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    raw = `${preferredProto}://${raw}`
  }

  const validated = validateLibsqlEndpointUrl(raw, {
    hasAuthToken: Boolean((authToken && authToken.trim().length > 0) || profile.hasAuthToken),
  })
  if (!validated.ok) {
    throw new DatabaseDriverError(validated.error, 'INVALID_ENDPOINT', 'libsql')
  }

  let parsed: URL
  try {
    parsed = new URL(validated.url)
  } catch (err) {
    throw new DatabaseDriverError(
      'Invalid LibSQL endpoint URL',
      'INVALID_ENDPOINT',
      'libsql',
      err
    )
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '')
  const pipelinePath = cleanPath.endsWith('/v2/pipeline')
    ? cleanPath
    : `${cleanPath}/v2/pipeline`
  return `${parsed.origin}${pipelinePath}`
}

function encodeHranaValue(val: unknown): HranaValue {
  if (val === null || val === undefined) return { type: 'null' }
  if (typeof val === 'boolean') return { type: 'integer', value: val ? '1' : '0' }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { type: 'null' }
    return Number.isInteger(val)
      ? { type: 'integer', value: String(val) }
      : { type: 'float', value: val }
  }
  if (typeof val === 'bigint') return { type: 'integer', value: val.toString() }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime())
      ? { type: 'null' }
      : { type: 'text', value: val.toISOString() }
  }
  if (val instanceof ArrayBuffer) {
    return { type: 'blob', base64: Buffer.from(val).toString('base64') }
  }
  if (ArrayBuffer.isView(val)) {
    return {
      type: 'blob',
      base64: Buffer.from(val.buffer, val.byteOffset, val.byteLength).toString('base64'),
    }
  }
  if (typeof val === 'object') {
    return { type: 'text', value: JSON.stringify(val) }
  }
  return { type: 'text', value: String(val) }
}

function decodeHranaValue(cell: unknown): unknown {
  if (cell === null || cell === undefined) return null
  if (typeof cell !== 'object') return cell
  const typed = cell as { type?: string; value?: unknown; base64?: string }
  switch (typed.type) {
    case 'null':
      return null
    case 'integer': {
      const n = Number(typed.value)
      return Number.isSafeInteger(n) ? n : String(typed.value ?? '0')
    }
    case 'float':
      return Number(typed.value)
    case 'text':
      return String(typed.value ?? '')
    case 'blob':
      return typeof typed.base64 === 'string'
        ? new Uint8Array(Buffer.from(typed.base64, 'base64'))
        : null
    default:
      return typed.value ?? null
  }
}

function hranaRowsToRecords(result: HranaExecuteResult): Record<string, unknown>[] {
  const cols = result.cols || []
  const rows = result.rows || []
  return rows.map((rowArr) => {
    const obj: Record<string, unknown> = {}
    for (let i = 0; i < cols.length; i++) {
      obj[cols[i].name] = decodeHranaValue(rowArr[i])
    }
    return obj
  })
}

function parseHranaStatementResult(
  res: HranaExecuteResult,
  stmtSql: string,
  maxRows: number
):
  | { isSelect: true; result: Omit<QueryResult, 'executionTimeMs'> }
  | { isSelect: false; affectedRows: number } {
  const cols = (res.cols || []).map((c) => ({
    name: c.name,
    type: c.decltype || 'TEXT',
  }))

  const stripped = stmtSql.replace(/^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, '').trim()
  let isSelect = cols.length > 0
  if (!isSelect) {
    if (/^PRAGMA\b/i.test(stripped)) {
      isSelect = !stripped.includes('=') && !isMutatingStatement(stmtSql, 'libsql')
    } else if (/^WITH\b/i.test(stripped)) {
      isSelect = !isMutatingStatement(stmtSql, 'libsql')
    } else {
      isSelect = /^(?:SELECT|EXPLAIN)\b/i.test(stripped)
    }
  }
  if (!isSelect) {
    return {
      isSelect: false,
      affectedRows: Number(res.affected_row_count ?? 0),
    }
  }

  const rawRows = (res.rows || []).map((rowArr) => rowArr.map(decodeHranaValue))
  const limit = maxRows > 0 ? maxRows : rawRows.length
  const truncated = rawRows.length > limit
  const rows = rawRows.slice(0, limit)

  return {
    isSelect: true,
    result: {
      columns: cols,
      rows,
      rowCount: rows.length,
      truncated,
      isSelect: true,
    },
  }
}

interface ActiveLibsqlQuery {
  controller: AbortController
  cancelled: boolean
}

function sendLibsqlHttpsPost(
  url: URL,
  headers: Record<string, string>,
  body: string,
  tlsOptions: tls.ConnectionOptions,
  signal: AbortSignal,
  maxBytes: number
): Promise<{ text: string; ok: boolean; status: number }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: 'POST', headers, ...tlsOptions, agent: false, signal },
      (res) => {
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400) {
          res.destroy()
          reject(
            new DatabaseDriverError(
              `LibSQL HTTP redirect (HTTP ${status}) was blocked to protect credentials`,
              'LIBSQL_ERROR',
              'libsql'
            )
          )
          return
        }
        const chunks: Buffer[] = []
        let total = 0
        let aborted = false
        res.on('data', (chunk: Buffer | string) => {
          if (aborted) return
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8')
          total += buf.byteLength
          if (total > maxBytes) {
            aborted = true
            res.destroy()
            req.destroy()
            reject(
              new DatabaseDriverError(
                `LibSQL HTTP response exceeded maximum size of ${maxBytes} bytes`,
                'LIBSQL_RESPONSE_TOO_LARGE',
                'libsql'
              )
            )
            return
          }
          chunks.push(buf)
        })
        res.on('error', (err) => {
          if (!aborted) reject(err)
        })
        res.on('end', () => {
          if (aborted) return
          resolve({
            text: Buffer.concat(chunks, total).toString('utf8'),
            ok: status >= 200 && status < 300,
            status,
          })
        })
      }
    )
    req.on('error', reject)
    req.end(body)
  })
}

export class LibsqlSession implements IDatabaseSession {
  readonly driverType = 'libsql' as const
  readonly profile: ConnectionProfile
  readonly pipelineUrl: string
  private readonly authToken?: string
  private readonly tlsOptions?: tls.ConnectionOptions
  private readonly activeQueries = new Map<string, ActiveLibsqlQuery>()
  private readonly tableDetailsCache = new TableDetailsCache()
  private isClosed = false

  constructor(
    profile: ConnectionProfile,
    authToken?: string,
    tlsOverride?: false | tls.ConnectionOptions
  ) {
    this.profile = profile
    this.authToken = authToken
    this.tlsOptions = tlsOverride === false ? undefined : tlsOverride
    this.pipelineUrl = resolveLibsqlPipelineUrl(profile, authToken)
  }

  isAlive(): boolean {
    return !this.isClosed
  }

  clearSchemaCache(): void {
    this.tableDetailsCache.clear()
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (this.authToken && this.authToken.trim().length > 0) {
      headers['Authorization'] = `Bearer ${this.authToken.trim()}`
    }
    return headers
  }

  resolveTargetUrl(baseUrl?: string | null): string {
    if (!baseUrl) return this.pipelineUrl
    const raw = baseUrl.trim()
    if (!raw) return this.pipelineUrl
    if (HRANA_CONTROL_CHARS_RE.test(raw)) {
      throw new DatabaseDriverError(
        'LibSQL Hrana base_url must not contain control characters',
        'INVALID_ENDPOINT',
        'libsql'
      )
    }

    let initial: URL
    let next: URL
    try {
      initial = new URL(this.pipelineUrl)
      next = new URL(raw)
    } catch (err) {
      throw new DatabaseDriverError(
        'Invalid LibSQL Hrana base_url',
        'INVALID_ENDPOINT',
        'libsql',
        err
      )
    }

    if (next.protocol !== 'https:' && next.protocol !== 'http:') {
      throw new DatabaseDriverError(
        `Unsupported LibSQL Hrana base_url scheme "${next.protocol}"`,
        'INVALID_ENDPOINT',
        'libsql'
      )
    }
    if (initial.protocol === 'https:' && next.protocol !== 'https:') {
      throw new DatabaseDriverError(
        'LibSQL Hrana base_url cannot downgrade from HTTPS to HTTP',
        'INVALID_ENDPOINT',
        'libsql'
      )
    }
    if (next.username || next.password || next.search || next.hash || raw.includes('?') || raw.includes('#')) {
      throw new DatabaseDriverError(
        'LibSQL Hrana base_url must not include userinfo, query parameters, or hash fragments',
        'INVALID_ENDPOINT',
        'libsql'
      )
    }

    const sameOrigin = next.origin === initial.origin
    if (!sameOrigin) {
      const initialHost = initial.hostname.toLowerCase()
      const nextHost = next.hostname.toLowerCase()
      const isTursoManagedHost =
        initialHost.endsWith('.turso.io') && initialHost.length > '.turso.io'.length
      const suffix = `.${initialHost}`
      const replicaPrefix = nextHost.endsWith(suffix)
        ? nextHost.slice(0, -suffix.length)
        : ''
      const isSingleLabelReplica =
        replicaPrefix.length > 0 &&
        !replicaPrefix.includes('.') &&
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(replicaPrefix)
      const isTrustedTursoReplica =
        isTursoManagedHost &&
        initial.protocol === 'https:' &&
        next.protocol === 'https:' &&
        initial.port === '' &&
        next.port === '' &&
        !isIpLiteralHostname(initialHost) &&
        !isIpLiteralHostname(nextHost) &&
        isSingleLabelReplica
      if (!isTrustedTursoReplica) {
        throw new DatabaseDriverError(
          'Untrusted LibSQL Hrana base_url origin',
          'INVALID_ENDPOINT',
          'libsql'
        )
      }
    }

    const cleanPath = next.pathname.replace(/\/+$/, '')
    const pipelinePath = cleanPath.endsWith('/v2/pipeline')
      ? cleanPath
      : `${cleanPath}/v2/pipeline`
    return `${next.origin}${pipelinePath}`
  }

  private async sendHranaPipeline(
    requests: HranaRequestItem[],
    options?: {
      baton?: string | null
      baseUrl?: string | null
      signal?: AbortSignal
      timeoutMs?: number
    }
  ): Promise<{
    baton: string | null
    baseUrl: string | null
    results: HranaPipelineResponseItem[]
  }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }

    const targetUrl = this.resolveTargetUrl(options?.baseUrl)
    const payload: Record<string, unknown> = { requests }
    if (options?.baton) {
      payload.baton = options.baton
    }

    const effectiveTimeoutMs =
      typeof options?.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : LIBSQL_HTTP_TIMEOUT_MS
    const combinedSignal = buildCombinedAbortSignal(effectiveTimeoutMs, options?.signal)
    const headers = this.buildHeaders()
    const bodyText = JSON.stringify(payload)
    let rawText: string
    let responseOk: boolean
    let responseStatus: number
    let fetchedResponse: Response | null = null
    try {
      const parsedTarget = new URL(targetUrl)
      if (this.tlsOptions !== undefined) {
        if (parsedTarget.protocol !== 'https:') {
          throw new DatabaseDriverError(
            'Refusing to send LibSQL request over plaintext HTTP when TLS options are explicitly configured.',
            'TLS_REQUIRED',
            'libsql'
          )
        }
        const res = await sendLibsqlHttpsPost(
          parsedTarget,
          headers,
          bodyText,
          this.tlsOptions,
          combinedSignal,
          MAX_LIBSQL_RESPONSE_BYTES
        )
        rawText = res.text
        responseOk = res.ok
        responseStatus = res.status
      } else {
        fetchedResponse = await fetch(targetUrl, {
          method: 'POST',
          headers,
          body: bodyText,
          redirect: 'error',
          signal: combinedSignal,
        })
        responseOk = fetchedResponse.ok
        responseStatus = fetchedResponse.status
        rawText = ''
      }
    } catch (err: unknown) {
      if (err instanceof DatabaseDriverError) throw err
      const errName = (err as { name?: string })?.name
      if (options?.signal?.aborted) {
        throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'libsql', err)
      }
      if (errName === 'TimeoutError' || errName === 'AbortError') {
        throw new DatabaseDriverError(
          `LibSQL HTTP request timed out after ${effectiveTimeoutMs}ms`,
          'TIMEOUT',
          'libsql',
          err
        )
      }
      throw new DatabaseDriverError(
        err instanceof Error
          ? scrubLibsqlErrorText(err.message) || 'LibSQL HTTP request failed'
          : 'LibSQL HTTP request failed',
        'CONNECTION_FAILED',
        'libsql',
        err
      )
    }

    if (fetchedResponse) {
      try {
        rawText = await readBoundedResponseText(fetchedResponse, MAX_LIBSQL_RESPONSE_BYTES)
      } catch (err: unknown) {
        if (err instanceof DatabaseDriverError) throw err
        if (options?.signal?.aborted) {
          throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'libsql', err)
        }
        throw new DatabaseDriverError(
          `Invalid LibSQL Hrana response: ${scrubLibsqlErrorText(err instanceof Error ? err.message : String(err))}`,
          'LIBSQL_PARSE_ERROR',
          'libsql',
          err
        )
      }
    }

    if (!responseOk) {
      throw new DatabaseDriverError(
        scrubLibsqlErrorText(rawText.trim()) || `LibSQL HTTP error ${responseStatus}`,
        'LIBSQL_ERROR',
        'libsql'
      )
    }

    let parsed: HranaPipelineRawResponse
    try {
      parsed = JSON.parse(rawText) as HranaPipelineRawResponse
    } catch (err) {
      throw new DatabaseDriverError(
        `Invalid LibSQL Hrana response: ${scrubLibsqlErrorText(err instanceof Error ? err.message : String(err))}`,
        'LIBSQL_PARSE_ERROR',
        'libsql',
        err
      )
    }

    const nextBaseUrl =
      typeof parsed.base_url === 'string' && parsed.base_url.trim().length > 0
        ? parsed.base_url.trim()
        : options?.baseUrl ?? null
    if (nextBaseUrl) {
      this.resolveTargetUrl(nextBaseUrl)
    }

    return {
      baton: typeof parsed.baton === 'string' && parsed.baton.length > 0 ? parsed.baton : null,
      baseUrl: nextBaseUrl,
      results: Array.isArray(parsed.results) ? parsed.results : [],
    }
  }

  private async executePipeline(
    stmts: HranaExecuteStmt[],
    signal?: AbortSignal,
    timeoutMs?: number
  ): Promise<HranaExecuteResult[]> {
    const requests: HranaRequestItem[] = [
      ...stmts.map((stmt) => ({ type: 'execute' as const, stmt })),
      { type: 'close' as const },
    ]
    const { results } = await this.sendHranaPipeline(requests, { signal, timeoutMs })

    const out: HranaExecuteResult[] = []
    for (let i = 0; i < stmts.length; i++) {
      const item = results[i]
      if (!item) {
        throw new DatabaseDriverError('Missing Hrana pipeline result', 'LIBSQL_ERROR', 'libsql')
      }
      if (item.type === 'error') {
        throw new DatabaseDriverError(
          formatHranaErrorMessage(item.error?.message, 'LibSQL statement execution failed'),
          item.error?.code || 'LIBSQL_ERROR',
          'libsql'
        )
      }
      out.push(item.response?.result || {})
    }
    return out
  }

  private async executeSingle(
    sql: string,
    params: unknown[] = [],
    signal?: AbortSignal,
    timeoutMs?: number
  ): Promise<HranaExecuteResult> {
    const [result] = await this.executePipeline(
      [{ sql, args: params.map(encodeHranaValue) }],
      signal,
      timeoutMs
    )
    return result
  }

  private readonly queryExecutor = async (
    sql: string,
    params?: unknown[]
  ): Promise<Record<string, unknown>[]> => {
    const res = await this.executeSingle(sql, params || [])
    return hranaRowsToRecords(res)
  }

  async test(): Promise<{ ok: boolean; message?: string }> {
    if (this.isClosed) {
      return { ok: false, message: 'Session is closed' }
    }
    try {
      await this.executeSingle('SELECT 1;')
      return { ok: true, message: 'LibSQL connection valid' }
    } catch (err: unknown) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to connect to LibSQL',
      }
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
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    return introspectSqliteObjects(this.queryExecutor, schema || 'main')
  }

  async listSchemas(): Promise<{ schemas: string[]; defaultSchema: string }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    return introspectSqliteSchemas(this.queryExecutor)
  }

  async getObjectDdl(name: string, kind: SchemaObjectKind, schema?: string): Promise<string> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    if (kind === 'table' || kind === 'view') {
      return this.getDdl(name, schema)
    }
    return introspectSqliteObjectDdl(this.queryExecutor, name, kind, schema || 'main')
  }

  async exportSchemaDdl(schema?: string): Promise<{ ddl: string; objectCount: number }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const targetSchema = (schema || 'main').trim() || 'main'
    const objects = await this.listObjects(targetSchema)
    return collectAndAssembleSchemaDdl({
      dialect: 'libsql',
      schemaName: targetSchema,
      objects,
      getObjectDdl: (object) =>
        object.kind === 'table' || object.kind === 'view'
          ? this.fetchTableOrViewDdl(object.name, targetSchema, false)
          : this.getObjectDdl(object.name, object.kind, targetSchema),
    })
  }

  async getTableDetails(table: string, schema?: string): Promise<TableDetails> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const targetSchema = schema || 'main'
    const cached = this.tableDetailsCache.get(targetSchema, 'main', table)
    if (cached) {
      return cached
    }
    const details = await introspectSqliteTableDetails(this.queryExecutor, table, targetSchema)
    this.tableDetailsCache.set(targetSchema, 'main', table, details)
    return details
  }

  async introspectErGraph(schema?: string): Promise<SchemaErGraph> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const targetSchema = (schema || 'main').trim() || 'main'
    const prefix =
      targetSchema.toLowerCase() === 'main' ? '' : `${quoteIdentForDialect(targetSchema, 'libsql')}.`
    const masterRows = await this.queryExecutor(`
      SELECT name, type AS kind, sql
      FROM ${prefix}sqlite_master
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
    let partial = false
    const pragmaSchemaArg =
      targetSchema.toLowerCase() === 'main' ? '' : `, '${targetSchema.replace(/'/g, "''")}'`

    const collectLibsqlUniqueViaPragma = async (): Promise<void> => {
      const idxListRequests: Array<{ tableName: string; stmt: HranaExecuteStmt }> = []
      for (const tbl of tables) {
        if (tbl.kind === 'view') continue
        const quoted = `"${tbl.name.replace(/"/g, '""')}"`
        idxListRequests.push({
          tableName: tbl.name,
          stmt: { sql: `PRAGMA ${prefix}index_list(${quoted});`, args: [] },
        })
      }
      if (idxListRequests.length === 0) return

      const candidateIndexes: Array<{
        tableName: string
        indexName: string
        isPartial: number
        stmt: HranaExecuteStmt
      }> = []
      const { results: idxResults } = await this.sendHranaPipeline([
        ...idxListRequests.map((r) => ({ type: 'execute' as const, stmt: r.stmt })),
        { type: 'close' as const },
      ])
      for (let i = 0; i < idxListRequests.length; i++) {
        const item = idxResults[i]
        if (!item || item.type !== 'ok') continue
        const idxList = hranaRowsToRecords(item.response?.result || {})
        for (const il of idxList) {
          if (Number(il.unique ?? 0) !== 1 || Number(il.partial ?? 0) !== 0) continue
          const idxName = typeof il.name === 'string' ? il.name : ''
          if (!idxName) continue
          const escapedIdx = `"${idxName.replace(/"/g, '""')}"`
          candidateIndexes.push({
            tableName: idxListRequests[i].tableName,
            indexName: idxName,
            isPartial: Number(il.partial ?? 0),
            stmt: { sql: `PRAGMA ${prefix}index_info(${escapedIdx});`, args: [] },
          })
        }
      }
      if (candidateIndexes.length === 0) return

      const { results: infoResults } = await this.sendHranaPipeline([
        ...candidateIndexes.map((c) => ({ type: 'execute' as const, stmt: c.stmt })),
        { type: 'close' as const },
      ])
      for (let i = 0; i < candidateIndexes.length; i++) {
        const item = infoResults[i]
        if (!item || item.type !== 'ok') continue
        const meta = candidateIndexes[i]
        const infoRows = hranaRowsToRecords(item.response?.result || {})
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

    try {
      const [colRes, fkRes] = await this.executePipeline([
        {
          sql: `
            SELECT m.name AS table_name,
                   p.name AS col_name,
                   p.type AS col_type,
                   p."notnull" AS col_notnull,
                   p.pk AS col_pk,
                   p.hidden AS col_hidden
            FROM ${prefix}sqlite_master m
            JOIN pragma_table_xinfo(m.name${pragmaSchemaArg}) p
            WHERE m.type IN ('table', 'view')
              AND m.name NOT LIKE 'sqlite!_%' ESCAPE '!'
              AND UPPER(COALESCE(m.sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
            ORDER BY m.name ASC, p.cid ASC;
          `,
          args: [],
        },
        {
          sql: `
            SELECT m.name AS table_name,
                   f.id AS fk_id,
                   f.seq AS seq,
                   f."table" AS to_table,
                   f."from" AS from_col,
                   f."to" AS to_col,
                   f.on_delete AS on_delete,
                   f.on_update AS on_update
            FROM ${prefix}sqlite_master m
            JOIN pragma_foreign_key_list(m.name${pragmaSchemaArg}) f
            WHERE m.type = 'table'
              AND m.name NOT LIKE 'sqlite!_%' ESCAPE '!'
              AND UPPER(COALESCE(m.sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
            ORDER BY m.name ASC, f.id ASC, f.seq ASC;
          `,
          args: [],
        },
      ])
      rawColRows = hranaRowsToRecords(colRes)
      rawFkRows = hranaRowsToRecords(fkRes)
      try {
        const [uniqRes] = await this.executePipeline([
          {
            sql: `
              SELECT m.name AS table_name,
                     il.name AS index_name,
                     il.partial AS is_partial,
                     ii.seqno AS seqno,
                     ii.cid AS cid,
                     ii.name AS col_name
              FROM ${prefix}sqlite_master m
              JOIN pragma_index_list(m.name${pragmaSchemaArg}) il
              JOIN pragma_index_info(il.name${pragmaSchemaArg}) ii
              WHERE m.type = 'table'
                AND m.name NOT LIKE 'sqlite!_%' ESCAPE '!'
                AND UPPER(COALESCE(m.sql, '')) NOT LIKE 'CREATE VIRTUAL TABLE%'
                AND il."unique" = 1
              ORDER BY m.name ASC, il.name ASC, ii.seqno ASC;
            `,
            args: [],
          },
        ])
        rawUniqRows = hranaRowsToRecords(uniqRes)
      } catch {
        try {
          await collectLibsqlUniqueViaPragma()
        } catch {
          rawUniqRows = []
        }
      }
    } catch {
      const batchRequests: Array<{
        tableName: string
        kind: 'col' | 'fk' | 'idx'
        stmt: HranaExecuteStmt
      }> = []
      for (const tbl of tables) {
        const quoted = `"${tbl.name.replace(/"/g, '""')}"`
        batchRequests.push({
          tableName: tbl.name,
          kind: 'col',
          stmt: { sql: `PRAGMA ${prefix}table_xinfo(${quoted});`, args: [] },
        })
        if (tbl.kind !== 'view') {
          batchRequests.push({
            tableName: tbl.name,
            kind: 'fk',
            stmt: { sql: `PRAGMA ${prefix}foreign_key_list(${quoted});`, args: [] },
          })
          batchRequests.push({
            tableName: tbl.name,
            kind: 'idx',
            stmt: { sql: `PRAGMA ${prefix}index_list(${quoted});`, args: [] },
          })
        }
      }

      const candidateIndexes: Array<{
        tableName: string
        indexName: string
        isPartial: number
        stmt: HranaExecuteStmt
      }> = []
      try {
        const { results } = await this.sendHranaPipeline([
          ...batchRequests.map((b) => ({ type: 'execute' as const, stmt: b.stmt })),
          { type: 'close' as const },
        ])
        for (let i = 0; i < batchRequests.length; i++) {
          const item = results[i]
          if (!item || item.type !== 'ok') {
            partial = true
            continue
          }
          const recs = hranaRowsToRecords(item.response?.result || {})
          const meta = batchRequests[i]
          if (meta.kind === 'col') {
            for (const r of recs) {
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
            for (const r of recs) {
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
            for (const il of recs) {
              if (Number(il.unique ?? 0) !== 1 || Number(il.partial ?? 0) !== 0) continue
              const idxName = typeof il.name === 'string' ? il.name : ''
              if (!idxName) continue
              const escapedIdx = `"${idxName.replace(/"/g, '""')}"`
              candidateIndexes.push({
                tableName: meta.tableName,
                indexName: idxName,
                isPartial: Number(il.partial ?? 0),
                stmt: { sql: `PRAGMA ${prefix}index_info(${escapedIdx});`, args: [] },
              })
            }
          }
        }
        if (candidateIndexes.length > 0) {
          const { results: infoResults } = await this.sendHranaPipeline([
            ...candidateIndexes.map((c) => ({ type: 'execute' as const, stmt: c.stmt })),
            { type: 'close' as const },
          ])
          for (let i = 0; i < candidateIndexes.length; i++) {
            const item = infoResults[i]
            if (!item || item.type !== 'ok') continue
            const meta = candidateIndexes[i]
            const infoRows = hranaRowsToRecords(item.response?.result || {})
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
      } catch {
        // Return partial graph cleanly if remote pipeline fallback fails
        partial = true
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
      completeness: partial ? 'lite' : 'full',
      tables,
      columns,
      uniqueSets,
      foreignKeys,
    })
  }

  async fetchPage(params: FetchPageParams): Promise<TableBrowseResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const details = await this.getTableDetails(params.table, params.schema)
    const { sql, countSql, params: queryParams } = buildSelectPageSql({
      driver: 'libsql',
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

    const [countRes, dataRes] = await this.executePipeline([
      { sql: countSql, args: [] },
      { sql, args: queryParams.map(encodeHranaValue) },
    ])

    const countRows = hranaRowsToRecords(countRes)
    const dataRows = hranaRowsToRecords(dataRes)

    return assembleTableBrowseResult({
      tableDetails: details,
      rows: dataRows,
      countRow: countRows[0] || { total: 0 },
      page: params.page,
      pageSize: params.pageSize,
    })
  }

  async updateCell(params: UpdateCellParams): Promise<UpdateCellResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    if (this.profile.readOnly) {
      throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', 'libsql')
    }
    const targetSchema = params.schema || 'main'
    const originalColumnType = this.tableDetailsCache.findColumnType(
      targetSchema,
      'main',
      params.table,
      params.column,
      params.columnType
    )
    const { sql, params: updateParams } = buildUpdateSql({
      driver: 'libsql',
      table: params.table,
      schema: params.schema,
      column: params.column,
      newValue: params.newValue,
      primaryKeys: params.primaryKeys,
      originalValue: params.originalValue,
      originalColumnType,
    })

    const res = await this.executeSingle(sql, updateParams)
    const affectedRows = Number(res.affected_row_count ?? 0)
    if (affectedRows === 0) {
      throw new DatabaseDriverError(
        'Record was modified or deleted by another session (optimistic lock conflict)',
        'conflict',
        'libsql'
      )
    }

    const reloadQuery = buildSelectByPrimaryKeySql({
      driver: 'libsql',
      table: params.table,
      schema: params.schema,
      primaryKeys: params.primaryKeys,
      editedColumn: params.column,
      newValue: params.newValue,
    })

    let updatedRecord: Record<string, unknown> | undefined
    if (reloadQuery) {
      const sel = await this.executeSingle(reloadQuery.sql, reloadQuery.params)
      updatedRecord = hranaRowsToRecords(sel)[0]
    }

    return {
      ok: true,
      affectedRows,
      updatedRecord,
    }
  }

  async previewChanges(params: ApplyChangesParams): Promise<PreviewChangesResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const batch = buildBatchStatements({
      driver: 'libsql',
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

  async applyChanges(params: ApplyChangesParams): Promise<ApplyChangesResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    if (this.profile.readOnly) {
      throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', 'libsql')
    }
    const batch = buildBatchStatements({
      driver: 'libsql',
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

    // Round-trip 1: Open stateful Hrana v2 baton stream with BEGIN IMMEDIATE + DML statements (NO COMMIT yet!)
    const round1Requests: HranaRequestItem[] = [
      { type: 'execute', stmt: { sql: 'BEGIN IMMEDIATE;' } },
      ...batch.all.map((s) => ({
        type: 'execute' as const,
        stmt: {
          sql: s.sql,
          args: s.params.map(encodeHranaValue),
        },
      })),
    ]

    const round1 = await this.sendHranaPipeline(round1Requests)
    const rollbackAndClose = async (): Promise<void> => {
      await this.sendHranaPipeline(
        [
          { type: 'execute', stmt: { sql: 'ROLLBACK;' } },
          { type: 'close' },
        ],
        { baton: round1.baton, baseUrl: round1.baseUrl }
      ).catch(() => {})
    }

    // Verify BEGIN IMMEDIATE succeeded
    const beginItem = round1.results[0]
    if (!beginItem || beginItem.type === 'error') {
      if (round1.baton) {
        await this.sendHranaPipeline([{ type: 'close' }], {
          baton: round1.baton,
          baseUrl: round1.baseUrl,
        }).catch(() => {})
      }
      throw new DatabaseDriverError(
        formatHranaErrorMessage(beginItem?.error?.message, 'Failed to begin LibSQL transaction'),
        beginItem?.error?.code || 'LIBSQL_ERROR',
        'libsql'
      )
    }

    // Verify every DML statement succeeded BEFORE checking counts or committing
    const dmlResults: HranaExecuteResult[] = []
    for (let i = 0; i < batch.all.length; i++) {
      const item = round1.results[i + 1]
      if (!item) {
        await rollbackAndClose()
        throw new DatabaseDriverError('Missing Hrana pipeline DML result', 'LIBSQL_ERROR', 'libsql')
      }
      if (item.type === 'error') {
        await rollbackAndClose()
        throw new DatabaseDriverError(
          formatHranaErrorMessage(item.error?.message, 'LibSQL statement execution failed'),
          item.error?.code || 'LIBSQL_ERROR',
          'libsql'
        )
      }
      dmlResults.push(item.response?.result || {})
    }

    // Verify optimistic concurrency lock (affected_row_count === 1 for every DELETE and UPDATE) BEFORE COMMIT!
    let offset = 0
    let deleted = 0
    for (let i = 0; i < batch.deletes.length; i++) {
      const count = Number(dmlResults[offset++]?.affected_row_count ?? 0)
      if (count !== 1) {
        await rollbackAndClose()
        throw new DatabaseDriverError(
          count > 1
            ? `Optimistic delete matched ${count} rows instead of 1`
            : 'Record was modified or deleted by another session (optimistic lock conflict)',
          'conflict',
          'libsql'
        )
      }
      deleted += count
    }

    let updated = 0
    for (let i = 0; i < batch.updates.length; i++) {
      const count = Number(dmlResults[offset++]?.affected_row_count ?? 0)
      if (count !== 1) {
        await rollbackAndClose()
        throw new DatabaseDriverError(
          count > 1
            ? `Optimistic update matched ${count} rows instead of 1`
            : 'Record was modified or deleted by another session (optimistic lock conflict)',
          'conflict',
          'libsql'
        )
      }
      updated += count
    }

    let inserted = 0
    for (let i = 0; i < batch.inserts.length; i++) {
      inserted += Number(dmlResults[offset++]?.affected_row_count ?? 1)
    }

    // Round-trip 2: All checks passed -> COMMIT and close the Hrana baton stream
    const commitRes = await this.sendHranaPipeline(
      [
        { type: 'execute', stmt: { sql: 'COMMIT;' } },
        { type: 'close' },
      ],
      { baton: round1.baton, baseUrl: round1.baseUrl }
    )
    const commitItem = commitRes.results[0]
    if (!commitItem || commitItem.type === 'error') {
      throw new DatabaseDriverError(
        formatHranaErrorMessage(commitItem?.error?.message, 'Failed to commit LibSQL transaction'),
        commitItem?.error?.code || 'LIBSQL_ERROR',
        'libsql'
      )
    }

    return {
      ok: true,
      inserted,
      updated,
      deleted,
      statements: batch.previewStatements,
    }
  }

  async getDdl(table: string, schema?: string): Promise<string> {
    return this.fetchTableOrViewDdl(table, schema, true)
  }

  private async fetchTableOrViewDdl(
    table: string,
    schema: string | undefined,
    includeTriggers: boolean
  ): Promise<string> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const targetSchema = schema?.trim()
    const masterTable =
      targetSchema && targetSchema.toLowerCase() !== 'main'
        ? `${quoteIdentForDialect(targetSchema, 'libsql')}.sqlite_master`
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

    const hasMainDef = rows.some(
      (r) =>
        (r.type === 'table' || r.type === 'view') &&
        typeof r.sql === 'string' &&
        r.sql.trim().length > 0
    )
    if (hasMainDef) {
      return rows
        .map((r) => String(r.sql || '').trim())
        .filter((s) => s.length > 0)
        .map((s) => (s.endsWith(';') ? s : `${s};`))
        .join('\n\n')
    }

    const details = await this.getTableDetails(table, schema)
    return reconstructTableDdl(details, 'libsql')
  }

  async runQuery(
    queryId: string,
    sql: string,
    maxRows = 1000,
    timeoutMs?: number
  ): Promise<QueryResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const trimmed = sql.trim()
    if (!trimmed) {
      throw new DatabaseDriverError('SQL statement cannot be empty', 'invalid_params', 'libsql')
    }

    const controller = new AbortController()
    const active: ActiveLibsqlQuery = { controller, cancelled: false }
    this.activeQueries.set(queryId, active)

    const start = performance.now()
    try {
      const stmts = splitSqlStatements(trimmed, 'libsql').map((s) => s.text)
      if (
        this.profile.readOnly &&
        (isMutatingStatement(trimmed, 'libsql') || stmts.some((s) => isMutatingStatement(s, 'libsql')))
      ) {
        throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', 'libsql')
      }
      let totalAffectedRows = 0
      let lastSelect: Omit<QueryResult, 'executionTimeMs'> | null = null
      const collectedSets: QueryResultSet[] = []
      const pushAffectedSet = (index: number, stmtSql: string, affected: number): void => {
        collectedSets.push({
          index,
          sqlPreview: compactSql(stmtSql),
          columns: [{ name: 'affected_rows', type: 'INTEGER' }],
          rows: [[affected]],
          rowCount: 1,
          affectedRows: affected,
          truncated: false,
          isSelect: false,
        })
      }

      if (stmts.length <= 1) {
        let res: HranaExecuteResult
        try {
          res = await this.executeSingle(trimmed, [], controller.signal, timeoutMs)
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
        const parsed = parseHranaStatementResult(res, trimmed, maxRows)
        if (parsed.isSelect) {
          lastSelect = parsed.result
          collectedSets.push({
            index: 0,
            sqlPreview: compactSql(trimmed),
            columns: parsed.result.columns,
            rows: parsed.result.rows,
            rowCount: parsed.result.rowCount,
            truncated: parsed.result.truncated,
            isSelect: true,
          })
        } else {
          totalAffectedRows = parsed.affectedRows
          pushAffectedSet(0, trimmed, parsed.affectedRows)
        }
      } else {
        // Use Hrana v2 conditional batch so any mid-script failure halts subsequent steps
        // (preventing failed 12-step table rebuilds from executing DROP TABLE)
        const steps: HranaBatchStep[] = stmts.map((stmtSql, idx) => ({
          ...(idx > 0 ? { condition: { type: 'ok' as const, step: idx - 1 } } : {}),
          stmt: { sql: stmtSql, args: [] },
        }))
        const beginIdx = stmts.findIndex((s) => /^\s*BEGIN\b/i.test(stripLeadingSqlComments(s, 'libsql')))
        if (beginIdx >= 0) {
          let commitIdx = -1
          for (let i = stmts.length - 1; i > beginIdx; i--) {
            if (/^\s*(?:COMMIT|END)\b/i.test(stripLeadingSqlComments(stmts[i], 'libsql'))) {
              commitIdx = i
              break
            }
          }
          const guardStep = commitIdx > beginIdx ? commitIdx : stmts.length - 1
          steps.push({
            condition: {
              type: 'and',
              conds: [
                { type: 'ok', step: beginIdx },
                { type: 'not', cond: { type: 'ok', step: guardStep } },
              ],
            },
            stmt: { sql: 'ROLLBACK;' },
          })
        }

        const { results } = await this.sendHranaPipeline(
          [
            { type: 'batch', batch: { steps } },
            { type: 'close' },
          ],
          { signal: controller.signal, timeoutMs }
        )
        const batchItem = results[0]
        if (!batchItem) {
          throw new DatabaseDriverError('Missing Hrana batch result', 'LIBSQL_ERROR', 'libsql')
        }
        if (batchItem.type === 'error') {
          throw new DatabaseDriverError(
            formatHranaErrorMessage(batchItem.error?.message, 'LibSQL batch execution failed'),
            batchItem.error?.code || 'LIBSQL_ERROR',
            'libsql'
          )
        }
        const batchResult = batchItem.response?.result
        const stepErrors = batchResult?.step_errors || []
        for (let i = 0; i < stmts.length; i++) {
          const stepErr = stepErrors[i]
          if (stepErr) {
            throw attachFailedStatementMeta(
              new DatabaseDriverError(
                formatHranaErrorMessage(stepErr.message, 'LibSQL statement execution failed'),
                stepErr.code || 'LIBSQL_ERROR',
                'libsql'
              ),
              i,
              stmts.length
            )
          }
        }
        const stepResults = batchResult?.step_results || []
        for (let i = 0; i < stmts.length; i++) {
          const stepRes = stepResults[i]
          if (!stepRes) continue
          const parsed = parseHranaStatementResult(stepRes, stmts[i], maxRows)
          if (parsed.isSelect) {
            lastSelect = parsed.result
            collectedSets.push({
              index: i,
              sqlPreview: compactSql(stmts[i]),
              columns: parsed.result.columns,
              rows: parsed.result.rows,
              rowCount: parsed.result.rowCount,
              truncated: parsed.result.truncated,
              isSelect: true,
            })
          } else {
            totalAffectedRows += parsed.affectedRows
            pushAffectedSet(i, stmts[i], parsed.affectedRows)
          }
        }
      }

      const executionTimeMs = Math.round(performance.now() - start)
      return lastSelect
        ? {
            ...lastSelect,
            affectedRows: totalAffectedRows,
            ...(collectedSets.length > 1 ? { resultSets: collectedSets } : {}),
            executionTimeMs,
          }
        : {
            columns: [],
            rows: [],
            rowCount: 0,
            affectedRows: totalAffectedRows,
            executionTimeMs,
            truncated: false,
            isSelect: false,
            ...(collectedSets.length > 1 ? { resultSets: collectedSets } : {}),
          }
    } catch (err) {
      if (active.cancelled && !(err instanceof DatabaseDriverError && err.code === 'cancelled')) {
        throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', 'libsql', err)
      }
      throw err
    } finally {
      if (containsDdlStatement(sql, 'libsql')) {
        this.tableDetailsCache.clear()
      }
      this.activeQueries.delete(queryId)
    }
  }

  async cancelQuery(queryId: string): Promise<{ ok: boolean }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', 'libsql')
    }
    const active = this.activeQueries.get(queryId)
    if (!active) {
      return { ok: true }
    }
    active.cancelled = true
    active.controller.abort()
    return { ok: true }
  }

  getTransactionState(): TransactionState {
    return createUnsupportedTransactionState(LIBSQL_UNSUPPORTED_TX_REASON)
  }

  async beginTransaction(): Promise<TransactionState> {
    throw createUnsupportedTransactionError('libsql', LIBSQL_UNSUPPORTED_TX_REASON)
  }

  async commitTransaction(): Promise<TransactionState> {
    throw createUnsupportedTransactionError('libsql', LIBSQL_UNSUPPORTED_TX_REASON)
  }

  async rollbackTransaction(): Promise<TransactionState> {
    throw createUnsupportedTransactionError('libsql', LIBSQL_UNSUPPORTED_TX_REASON)
  }

  async setAutoCommit(enabled: boolean): Promise<TransactionState> {
    if (!enabled) {
      throw createUnsupportedTransactionError('libsql', LIBSQL_UNSUPPORTED_TX_REASON)
    }
    return this.getTransactionState()
  }
}

export class LibsqlDriver implements IDatabaseDriver {
  readonly type = 'libsql' as const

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
    return new LibsqlSession(profile, authToken, tlsOverride)
  }

  async testConnection(
    profile: ConnectionProfile,
    authToken?: string,
    extraSecrets?: DriverTlsOptions
  ): Promise<{ ok: boolean; message?: string }> {
    return runDriverConnectionTest(
      () => this.createSession(profile, authToken, extraSecrets),
      (err) => (err instanceof Error ? err.message : 'LibSQL connection failed')
    )
  }
}
