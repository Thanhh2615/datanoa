import * as dns from 'node:dns'
import * as net from 'node:net'
import * as tls from 'node:tls'
import type { Pool, PoolConfig, PoolClient } from '../../../vendor/pg.js'
import { parseExplainPlan } from '../../shared-explain-plan.js'
import { hasPostgresControlChars, validateReadOnlyProfileOptions } from '../../shared-sql-safety.js'
import {
  isCloudDatabaseHost,
  isSupabaseDirectHost,
  isSupabaseHost,
} from '../common/connection-uri'
import type {
  ApplyChangesParams,
  ApplyChangesResult,
  ConnectionProfile,
  CopyImportOpenOptions,
  CopyImportStreamHandle,
  ExplainResult,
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
  buildSchemaErGraphFromCatalogRows,
  type RawErColumnRow,
  type RawErForeignKeyRow,
  type RawErTableRow,
  type RawErUniqueSetRow,
} from '../common/schema-er-graph'
import {
  PostgresCopyInStream,
  buildPostgresCopyFromStdinSql,
  type PgCopyQueryableClient,
} from './copy-in-stream'
import {
  DatabaseDriverError,
  attachDriverTestRawError,
  attachFailedStatementMeta,
  copyFailedStatementMeta,
  runDriverConnectionTest,
} from '../common/driver'
import type { DriverTlsOptions } from '../common/tls-and-tunnel'
import {
  appendActionableTlsErrorHint,
  buildDefaultTlsOptions,
  resolveEffectiveTlsOptions,
} from '../common/tls-and-tunnel'
import {
  assembleTableBrowseResult,
  buildBatchStatements,
  buildSelectPageSql,
  buildUpdateSql,
} from '../common/update-builder'
import {
  TableDetailsCache,
  collectAndAssembleSchemaDdl,
  introspectPostgresObjectDdl,
  introspectPostgresObjects,
  introspectPostgresSchemaDependencies,
  introspectPostgresSchemas,
  introspectPostgresTableDetails,
  toSqlBool,
} from '../common/schema'
import type { SchemaDependencyEdge } from '../common/schema'
import {
  containsDdlStatement,
  reconstructTableDdl,
  splitSqlStatements,
} from '../common/sql-tools'
import {
  SQL_STANDALONE_ROLLBACK_RE,
  compactSql,
  hasExplainAnalyzeOption,
  isExplainTargetMutating,
  isMutatingStatement,
  stripLeadingSqlComments,
} from '../common/sql-lexer'

type PgVendorModule = typeof import('../../../vendor/pg.js')
let pgVendorPromise: Promise<PgVendorModule> | null = null
let pgTypeParsersRegistered = false

async function loadPgVendor(): Promise<PgVendorModule> {
  if (!pgVendorPromise) {
    pgVendorPromise = import('../../../vendor/pg.js')
      .then((mod) => {
        // Preserve DATE/TIME/TIMESTAMP/INTERVAL as canonical text without JS Date TZ distortion or microsecond truncation
        if (!pgTypeParsersRegistered && mod.types && typeof mod.types.setTypeParser === 'function') {
          pgTypeParsersRegistered = true
          const preserveText = (val: string): string => val
          for (const oid of [1082, 1083, 1266, 1114, 1184, 1186]) {
            mod.types.setTypeParser(oid, preserveText)
          }
        }
        return mod
      })
      .catch((err: unknown) => {
        pgVendorPromise = null
        throw err
      })
  }
  return pgVendorPromise
}

const PG_OID_TYPE_NAMES: Readonly<Record<number, string>> = {
  16: 'bool',
  17: 'bytea',
  20: 'int8',
  21: 'int2',
  23: 'int4',
  25: 'text',
  26: 'oid',
  114: 'json',
  142: 'xml',
  700: 'float4',
  701: 'float8',
  790: 'money',
  869: 'inet',
  1000: '_bool',
  1005: '_int2',
  1007: '_int4',
  1009: '_text',
  1016: '_int8',
  1042: 'bpchar',
  1043: 'varchar',
  1082: 'date',
  1083: 'time',
  1114: 'timestamp',
  1184: 'timestamptz',
  1186: 'interval',
  1266: 'timetz',
  1560: 'bit',
  1562: 'varbit',
  1700: 'numeric',
  2950: 'uuid',
  3802: 'jsonb',
  3904: 'int4range',
  3910: 'tstzrange',
  3912: 'daterange',
}

interface PgLease {
  readonly client: PoolClient
  readonly pid: number
  released: boolean
  release(destroy?: boolean): void
}

interface ActivePgQuery {
  lease: PgLease
  startTime: number
  cancelled: boolean
}

interface ActiveBatch {
  lease: PgLease
  commitSent: boolean
}

interface PgRawResult {
  command?: string
  fields?: Array<{ name: string; dataTypeID: number; tableID?: number }>
  rows?: Array<unknown[] | Record<string, unknown>>
  rowCount?: number | null
}

function attachPoolErrorHandler(pool: Pool): void {
  const emitter = pool as unknown as {
    on?: (event: string, listener: (err: Error) => void) => void
    listenerCount?: (event: string) => number
  }
  if (
    typeof emitter.on === 'function' &&
    (typeof emitter.listenerCount !== 'function' || emitter.listenerCount('error') === 0)
  ) {
    emitter.on('error', () => {
      // Prevent unhandled idle-client pool 'error' events from crashing the worker process
    })
  }
}

function isPgSqlStateError(err: unknown): boolean {
  const code = extractErrorCode(err)
  return /^[0-9A-Z]{5}$/.test(code)
}

function attachClientErrorGuard(client: PoolClient): {
  hasError: () => boolean
  cleanup: () => void
} {
  let errored = false
  const onError = (): void => {
    errored = true
  }
  const emitter = client as unknown as {
    on?: (event: string, listener: (...args: unknown[]) => void) => void
    removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
    off?: (event: string, listener: (...args: unknown[]) => void) => void
  }
  if (typeof emitter.on === 'function') {
    emitter.on('error', onError)
  }
  return {
    hasError: () => errored,
    cleanup: () => {
      if (typeof emitter.removeListener === 'function') {
        emitter.removeListener('error', onError)
      } else if (typeof emitter.off === 'function') {
        emitter.off('error', onError)
      }
    },
  }
}

function destroyPgClientStream(client: PoolClient): void {
  const stream = (
    client as unknown as { connection?: { stream?: { destroyed?: boolean; destroy?: () => void } } }
  )?.connection?.stream
  if (stream && !stream.destroyed && typeof stream.destroy === 'function') {
    stream.destroy()
  }
}

function createPgLease(client: PoolClient): PgLease {
  // Capture the release callback of THIS borrow; pg-pool reassigns client.release on
  // every acquire, so reading the mutable property later could release a later borrow.
  const releaseOnce = client.release.bind(client)
  const pid = (client as unknown as { processID?: number }).processID ?? 0
  const lease: PgLease = {
    client,
    pid,
    released: false,
    release(destroy = false) {
      if (lease.released) return
      lease.released = true
      try {
        if (destroy) {
          destroyPgClientStream(client)
        }
        releaseOnce(destroy)
      } catch {
        // Ignore release failures on already-ended clients
      }
    },
  }
  return lease
}

function parsePgQueryResult(
  res: PgRawResult,
  maxRows: number
):
  | { isSelect: true; result: Omit<QueryResult, 'executionTimeMs'> }
  | { isSelect: false; affectedRows: number } {
  const fields = Array.isArray(res.fields) ? res.fields : []
  if (fields.length === 0) {
    return {
      isSelect: false,
      affectedRows: res.rowCount ?? 0,
    }
  }

  const columns = fields.map((f) => ({
    name: f.name,
    type: PG_OID_TYPE_NAMES[f.dataTypeID] ?? String(f.dataTypeID),
  }))

  const rawRows = res.rows || []
  const limit = maxRows > 0 ? maxRows : rawRows.length
  const truncated = rawRows.length > limit
  const slicedRows = rawRows.slice(0, limit)

  // Positional row array mapping (supports native rowMode: 'array' AND object rows from mocks)
  const rows: unknown[][] = slicedRows.map((r) =>
    Array.isArray(r) ? r : columns.map((c) => r[c.name])
  )

  return {
    isSelect: true,
    result: {
      columns,
      rows,
      rowCount: rows.length,
      truncated,
      isSelect: true,
    },
  }
}

export type PostgresEngineType = 'postgres' | 'cockroachdb'

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && 'message' in err) {
    const val = Reflect.get(err, 'message')
    return typeof val === 'string' ? val : String(val ?? '')
  }
  return ''
}

function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const val = Reflect.get(err, 'code')
    return typeof val === 'string' ? val : String(val ?? '')
  }
  return ''
}

const POSTGRES_CATALOG_FALLBACK_CODES = new Set(['42501', '42P01', '42703'])

function isPostgresCatalogUnavailableError(err: unknown): boolean {
  return POSTGRES_CATALOG_FALLBACK_CODES.has(extractErrorCode(err))
}

/**
 * Formats PostgreSQL / SCRAM driver errors into clear, actionable guidance.
 */
export function formatPostgresError(
  err: unknown,
  driverType: PostgresEngineType,
  profile?: ConnectionProfile
): string {
  const rawMsg = extractErrorMessage(err)

  if (/SASL:\s*SCRAM-SERVER-FIRST-MESSAGE:\s*client password must be a/i.test(rawMsg)) {
    const hostLabel = profile?.host ? ` for ${profile.host}` : ''
    const supabaseHint =
      profile?.host && isSupabaseHost(profile.host)
        ? ' On Supabase, this is your Project Database Password (under Project Settings -> Database), not your Supabase dashboard login password.'
        : ''
    return `Database Password is required for ${driverType === 'cockroachdb' ? 'CockroachDB' : 'PostgreSQL'} SCRAM authentication${hostLabel}. Replace placeholders like [YOUR-PASSWORD] or [YOUR-DATABASE-PASSWORD] and enter your Database Password.${supabaseHint}`
  }

  const base =
    rawMsg ||
    `Failed to connect to ${driverType === 'cockroachdb' ? 'CockroachDB' : 'PostgreSQL'}`
  return appendActionableTlsErrorHint(base, extractErrorCode(err))
}

export function normalizePostgresOperationError(
  err: unknown,
  driverType: PostgresEngineType,
  profile: ConnectionProfile
): unknown {
  const rawMsg = extractErrorMessage(err)
  if (!rawMsg) return err
  const code = extractErrorCode(err)
  const formatted = appendActionableTlsErrorHint(
    formatPostgresError(err, driverType, profile),
    code
  )
  if (formatted === rawMsg) return err
  const wrapped = new DatabaseDriverError(formatted, code || 'CONNECTION_ERROR', driverType, err)
  if (err && typeof err === 'object') {
    for (const key of ['position', 'detail', 'hint', 'severity', 'schema', 'table', 'column', 'constraint'] as const) {
      const val = Reflect.get(err, key)
      if (val !== undefined) {
        Reflect.set(wrapped, key, val)
      }
    }
  }
  return copyFailedStatementMeta(err, wrapped)
}

function createPostgresHappyEyeballsSocket(): net.Socket {
  const socket = new net.Socket()
  const baseConnect = (): ((...callArgs: unknown[]) => net.Socket) =>
    net.Socket.prototype.connect as unknown as (...callArgs: unknown[]) => net.Socket
  socket.connect = ((...args: unknown[]): net.Socket => {
    if (typeof args[0] === 'number' && typeof args[1] === 'string') {
      const port = args[0]
      const host = args[1]
      const cb = typeof args[2] === 'function' ? (args[2] as () => void) : undefined
      const connectOpts: net.TcpSocketConnectOpts = {
        port,
        host,
        autoSelectFamily: true,
        autoSelectFamilyAttemptTimeout: 250,
      }
      return Reflect.apply(baseConnect(), socket, cb ? [connectOpts, cb] : [connectOpts])
    }
    if (args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      const opts = args[0] as net.SocketConnectOpts
      if ('port' in opts && typeof opts.port === 'number') {
        const merged: net.TcpSocketConnectOpts = {
          ...opts,
          autoSelectFamily: opts.autoSelectFamily ?? true,
          autoSelectFamilyAttemptTimeout: opts.autoSelectFamilyAttemptTimeout ?? 250,
        }
        const cb = typeof args[1] === 'function' ? (args[1] as () => void) : undefined
        return Reflect.apply(baseConnect(), socket, cb ? [merged, cb] : [merged])
      }
    }
    return Reflect.apply(baseConnect(), socket, args)
  }) as net.Socket['connect']
  return socket
}

function parsePgArrayField(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? '')).filter((s) => s.length > 0)
  }
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return []
  const inner = trimmed.slice(1, -1).trim()
  if (!inner) return []
  const out: string[] = []
  let i = 0
  while (i < inner.length) {
    if (inner[i] === '"') {
      i += 1
      let val = ''
      while (i < inner.length) {
        if (inner[i] === '\\' && i + 1 < inner.length) {
          val += inner[i + 1]
          i += 2
          continue
        }
        if (inner[i] === '"') {
          i += 1
          break
        }
        val += inner[i]
        i += 1
      }
      out.push(val)
      if (inner[i] === ',') i += 1
    } else {
      const comma = inner.indexOf(',', i)
      const token = (comma < 0 ? inner.slice(i) : inner.slice(i, comma)).trim()
      if (token && token !== 'NULL') out.push(token)
      if (comma < 0) break
      i = comma + 1
    }
  }
  return out
}

function mapPgConstraintAction(raw: unknown): string | undefined {
  const code = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  switch (code) {
    case 'c':
      return 'CASCADE'
    case 'n':
      return 'SET NULL'
    case 'd':
      return 'SET DEFAULT'
    case 'r':
      return 'RESTRICT'
    case 'a':
      return 'NO ACTION'
    default:
      return undefined
  }
}

export class PostgresSession implements IDatabaseSession {
  readonly driverType: PostgresEngineType
  readonly profile: ConnectionProfile
  private pool: Pool
  private readonly baseConfig?: PoolConfig
  private activeConfig?: PoolConfig
  private poolerFallbackAttempted = false
  private poolerFallbackPromise: Promise<Pool> | null = null
  private readonly activeQueries = new Map<string, ActivePgQuery>()
  private readonly preCancelledQueries = new Set<string>()
  private readonly activeBatches = new Map<PgLease, ActiveBatch>()
  private readonly tableDetailsCache = new TableDetailsCache()
  private readonly oidTableCache = new Map<number, { schema: string; table: string }>()
  private isClosed = false
  private txLease: PgLease | null = null
  private activeCopyOpening = false
  private activeCopyLease: PgLease | null = null
  private activeCopyAbort: ((reason?: string) => Promise<void>) | null = null
  private txClientBroken = false
  private txAborted = false
  private txClientErrorHandler: ((...args: unknown[]) => void) | null = null
  private txOpChain: Promise<void> = Promise.resolve()
  private readonly closeWaiters = new Set<() => void>()
  private autoCommit = true
  private statementCount = 0
  private txStartedAt: number | undefined

  constructor(pool: Pool, profile: ConnectionProfile, baseConfig?: PoolConfig) {
    this.pool = pool
    this.profile = profile
    this.baseConfig = baseConfig
    this.activeConfig = baseConfig
    this.driverType = profile.driver === 'cockroachdb' ? 'cockroachdb' : 'postgres'
    attachPoolErrorHandler(pool)
  }

  isAlive(): boolean {
    return !this.isClosed
  }

  clearSchemaCache(): void {
    this.tableDetailsCache.clear()
    this.oidTableCache.clear()
  }

  private assertNoCopyInProgress(): void {
    if (this.activeCopyOpening || this.activeCopyLease !== null) {
      throw new DatabaseDriverError(
        'Cannot run session operation while a COPY import stream is active.',
        'COPY_IN_PROGRESS',
        this.driverType
      )
    }
  }

  private get txClient(): PoolClient | null {
    return this.txLease ? this.txLease.client : null
  }

  private runExclusiveTxOp<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.txOpChain
    let release: (() => void) | undefined
    this.txOpChain = new Promise<void>((resolve) => {
      release = resolve
    })
    return prev.then(fn).finally(() => {
      if (release) release()
    })
  }

  async withMcpClient<T>(signal: AbortSignal, run: (client: PoolClient) => Promise<T>): Promise<T> {
    signal.throwIfAborted()
    const lease = await this.connectLease(this.pool)
    const guard = attachClientErrorGuard(lease.client)
    const abort = () => destroyPgClientStream(lease.client)
    signal.addEventListener('abort', abort, { once: true })
    try {
      signal.throwIfAborted()
      return await run(lease.client)
    } finally {
      signal.removeEventListener('abort', abort)
      guard.cleanup()
      // MCP's scoped client must not be reused after a potentially ambiguous transaction.
      lease.release(true)
    }
  }

  async executeMcpStatement(client: PoolClient, sql: string, maxRows?: number) {
    if (maxRows === undefined) {
      const query = { text: sql, rowMode: 'array', queryMode: 'extended' } as const
      const result = await client.query<unknown[]>(query)
      return { columns: result.fields.map((field) => field.name), rows: result.rows, affectedRows: result.rowCount ?? 0 }
    }
    const { Cursor } = await loadPgVendor()
    const cursor = client.query(new Cursor<unknown[]>(sql, [], { rowMode: 'array' }))
    const result = await new Promise<{ columns: string[]; rows: unknown[][] }>((resolve, reject) => {
      cursor.read(maxRows, (error, rows, result) => {
        if (error) reject(error)
        else resolve({ columns: result?.fields?.map((field) => field.name) ?? [], rows: rows ?? [] })
      })
    })
    // A failed cursor has already synchronized with the server or lost its socket.
    await cursor.close().catch(() => {})
    return result
  }

  private acquireLease(): Promise<PgLease> {
    return this.withPoolFallback((pool) => this.connectLease(pool))
  }

  private connectLease(pool: Pool): Promise<PgLease> {
    if (this.isClosed) {
      return Promise.reject(
        new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      )
    }
    let abandoned = false
    const raw = pool.connect()
    return new Promise<PgLease>((resolve, reject) => {
      const onClose = (): void => {
        abandoned = true
        reject(new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType))
      }
      this.closeWaiters.add(onClose)
      raw.then(
        (client) => {
          this.closeWaiters.delete(onClose)
          const lease = createPgLease(client)
          if (abandoned || this.isClosed) {
            // Client arrived after close: hand it straight back to the ending pool
            lease.release(true)
            return
          }
          resolve(lease)
        },
        (err) => {
          this.closeWaiters.delete(onClose)
          reject(err)
        }
      )
    })
  }

  private detachTxClientErrorHandler(): void {
    const client = this.txClient
    const handler = this.txClientErrorHandler
    this.txClientErrorHandler = null
    if (!client || !handler) return
    const emitter = client as unknown as {
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void
      off?: (event: string, listener: (...args: unknown[]) => void) => void
    }
    try {
      if (typeof emitter.removeListener === 'function') {
        emitter.removeListener('error', handler)
      } else if (typeof emitter.off === 'function') {
        emitter.off('error', handler)
      }
    } catch {
      // Ignore listener cleanup failures
    }
  }

  private pinTxClient(lease: PgLease): void {
    this.detachTxClientErrorHandler()
    this.txLease = lease
    this.txClientBroken = false
    this.txAborted = false
    const client = lease.client
    const handler = (..._args: unknown[]): void => {
      this.txClientBroken = true
    }
    const emitter = client as unknown as {
      on?: (event: string, listener: (...args: unknown[]) => void) => void
    }
    if (typeof emitter.on === 'function') {
      emitter.on('error', handler)
      this.txClientErrorHandler = handler
    }
  }

  private clearPinnedTxClient(): void {
    this.detachTxClientErrorHandler()
    this.txLease = null
    this.txClientBroken = false
    this.txAborted = false
    this.statementCount = 0
    this.txStartedAt = undefined
  }

  private discardBrokenPinnedClient(): void {
    const lease = this.txLease
    if (lease === null || !this.txClientBroken) return
    this.clearPinnedTxClient()
    lease.release(true)
  }

  private isSupabaseDirectNetworkFailure(err: unknown): boolean {
    if (this.poolerFallbackAttempted || !this.baseConfig?.host) {
      return false
    }
    if (!isSupabaseDirectHost(this.baseConfig.host)) {
      return false
    }
    const code = extractErrorCode(err)
    const msg = extractErrorMessage(err)
    return (
      /^(?:ENOTFOUND|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN)$/i.test(code) ||
      /\b(?:getaddrinfo|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|connect ECONNREFUSED)\b/i.test(
        msg
      )
    )
  }

  private async activateSupabasePoolerFallback(): Promise<Pool> {
    if (this.poolerFallbackPromise) {
      return this.poolerFallbackPromise
    }
    this.poolerFallbackAttempted = true
    this.poolerFallbackPromise = (async () => {
      const host = (this.baseConfig?.host || '').trim()
      const poolerConfig = await resolveSupabasePoolerConfig(
        host,
        this.baseConfig ?? {},
        this.profile.sslMode
      )
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      const { Pool } = await loadPgVendor()
      const nextPool = new Pool(poolerConfig)
      attachPoolErrorHandler(nextPool)
      if (this.isClosed) {
        void nextPool.end().catch(() => {})
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      const prevPool = this.pool
      this.pool = nextPool
      this.activeConfig = poolerConfig
      void prevPool.end().catch(() => {})
      return nextPool
    })()
    return this.poolerFallbackPromise
  }

  private async withPoolFallback<T>(operation: (pool: Pool) => Promise<T>): Promise<T> {
    try {
      return await operation(this.pool)
    } catch (err) {
      if (!this.isClosed && this.isSupabaseDirectNetworkFailure(err)) {
        try {
          const fallbackPool = await this.activateSupabasePoolerFallback()
          return await operation(fallbackPool)
        } catch (fallbackErr) {
          throw normalizePostgresOperationError(fallbackErr, this.driverType, this.profile)
        }
      }
      throw normalizePostgresOperationError(err, this.driverType, this.profile)
    }
  }

  private readonly queryExecutor = async (
    sql: string,
    params?: unknown[]
  ): Promise<Record<string, unknown>[]> => {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const res = await this.withPoolFallback((pool) => pool.query(sql, params))
    return res.rows
  }

  private async sendCancelBackend(pid: number): Promise<boolean> {
    if (!Number.isInteger(pid) || pid <= 0) {
      return false
    }
    if (this.activeConfig) {
      const { Client } = await loadPgVendor()
      const cancelClient = new Client({
        host: this.activeConfig.host,
        port: this.activeConfig.port,
        database: this.activeConfig.database,
        user: this.activeConfig.user,
        password: this.activeConfig.password,
        ssl: this.activeConfig.ssl,
        options: this.activeConfig.options,
        connectionTimeoutMillis: 5000,
      })
      cancelClient.on('error', () => {
        // Ignore transient cancel-client errors
      })
      try {
        await cancelClient.connect()
        await cancelClient.query('SELECT pg_cancel_backend($1);', [pid])
        return true
      } catch {
        return false
      } finally {
        await cancelClient.end().catch(() => {})
      }
    }
    try {
      await this.pool.query('SELECT pg_cancel_backend($1);', [pid])
      return true
    } catch {
      return false
    }
  }

  async test(): Promise<{ ok: boolean; message?: string }> {
    if (this.isClosed) {
      return { ok: false, message: 'Session is closed' }
    }
    try {
      const lease = await this.acquireLease()
      if (this.isClosed) {
        lease.release(true)
        return { ok: false, message: 'Session is closed' }
      }
      const client = lease.client
      const errorGuard = attachClientErrorGuard(client)
      let failed = false
      try {
        await client.query('SELECT 1 AS ok;')
        return {
          ok: true,
          message:
            this.driverType === 'cockroachdb'
              ? 'CockroachDB connection valid'
              : 'PostgreSQL connection valid',
        }
      } catch (err) {
        failed = true
        throw err
      } finally {
        errorGuard.cleanup()
        lease.release(failed || errorGuard.hasError())
      }
    } catch (err: unknown) {
      return attachDriverTestRawError(
        {
          ok: false,
          message: formatPostgresError(err, this.driverType, this.profile),
        },
        err
      )
    }
  }

  async close(): Promise<void> {
    this.tableDetailsCache.clear()
    this.oidTableCache.clear()
    if (this.isClosed) return
    this.isClosed = true

    if (this.activeCopyAbort) {
      const abortFn = this.activeCopyAbort
      this.activeCopyAbort = null
      await abortFn('Session is closing').catch(() => {})
    }
    if (this.activeCopyLease !== null) {
      const copyLease = this.activeCopyLease
      this.activeCopyLease = null
      if (copyLease !== this.txLease) {
        copyLease.release(true)
      }
    }

    // Wake checkout waiters promptly; pg-pool otherwise holds them until its timeout
    const waiters = Array.from(this.closeWaiters)
    this.closeWaiters.clear()
    for (const reject of waiters) {
      try {
        reject()
      } catch {
        // Ignore waiter rejection failures
      }
    }

    // Cancel/destroy active queries FIRST so pool.end() never hangs behind them
    const activeEntries = Array.from(this.activeQueries.values())
    this.activeQueries.clear()
    const hadActiveQuery = activeEntries.length > 0
    for (const active of activeEntries) {
      active.cancelled = true
      if (active.lease.pid > 0 && this.activeConfig) {
        void this.sendCancelBackend(active.lease.pid).catch(() => {})
      }
      active.lease.release(true)
    }

    // Abort batches still before COMMIT so a lock-blocked statement cannot outlive close.
    // A batch whose COMMIT already reached the provider keeps its real result; close waits.
    for (const batch of this.activeBatches.values()) {
      if (!batch.commitSent) {
        batch.lease.release(true)
      }
    }

    const lease = this.txLease
    if (lease !== null) {
      const txBatch = this.activeBatches.get(lease)
      const shouldDestroy =
        hadActiveQuery || this.txClientBroken || (txBatch !== undefined && !txBatch.commitSent)
      this.clearPinnedTxClient()
      if (!shouldDestroy) {
        try {
          await lease.client.query('ROLLBACK')
        } catch {
          // Ignore rollback error on close
        }
      }
      lease.release(true)
    }

    await this.pool.end().catch(() => {})
  }

  async listObjects(schema?: string): Promise<SchemaObject[]> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    return introspectPostgresObjects(this.queryExecutor, schema || 'public')
  }

  async listSchemas(): Promise<{ schemas: string[]; defaultSchema: string }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    return introspectPostgresSchemas(this.queryExecutor)
  }

  async getObjectDdl(name: string, kind: SchemaObjectKind, schema?: string): Promise<string> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    return this.introspectObjectDdl(name, kind, schema || 'public')
  }

  private async introspectObjectDdl(
    name: string,
    kind: SchemaObjectKind,
    targetSchema: string,
    sourceDatabase?: string
  ): Promise<string> {
    if (kind === 'table') {
      return this.getDdl(name, targetSchema)
    }
    return introspectPostgresObjectDdl(
      this.queryExecutor,
      name,
      kind,
      targetSchema,
      sourceDatabase === undefined ? undefined : { sourceDatabase }
    )
  }

  private async readCurrentDatabaseName(): Promise<string> {
    const rows = await this.queryExecutor('SELECT current_database() AS db;')
    const value = rows[0]?.db
    if (typeof value !== 'string' || value.length === 0) {
      throw new DatabaseDriverError(
        'Could not read current database name for CockroachDB schema export',
        'CATALOG_ERROR',
        this.driverType
      )
    }
    return value
  }

  async exportSchemaDdl(schema?: string): Promise<{ ddl: string; objectCount: number }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const targetSchema = schema || 'public'
    const objects = await this.listObjects(targetSchema)
    const needsPortableViews =
      this.driverType === 'cockroachdb' &&
      objects.some((object) => object.kind === 'view' || object.kind === 'materialized_view')
    const sourceDatabase = needsPortableViews ? await this.readCurrentDatabaseName() : undefined
    let dependencies: SchemaDependencyEdge[] | undefined
    if (this.driverType === 'postgres') {
      // Ordering hint only: a restricted/missing catalog falls back to the
      // previous kind-grouped ordering instead of failing the export.
      try {
        dependencies = await introspectPostgresSchemaDependencies(
          this.queryExecutor,
          targetSchema
        )
      } catch (err: unknown) {
        if (!isPostgresCatalogUnavailableError(err)) throw err
        dependencies = undefined
      }
    }
    return collectAndAssembleSchemaDdl({
      dialect: this.driverType,
      schemaName: targetSchema,
      objects,
      getObjectDdl: (object) =>
        this.introspectObjectDdl(object.name, object.kind, targetSchema, sourceDatabase),
      dependencies,
    })
  }

  async getTableDetails(table: string, schema?: string): Promise<TableDetails> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const targetSchema = schema || 'public'
    const cached = this.tableDetailsCache.get(targetSchema, 'public', table)
    if (cached) {
      return cached
    }
    const details = await introspectPostgresTableDetails(this.queryExecutor, table, targetSchema)
    this.tableDetailsCache.set(targetSchema, 'public', table, details)
    return details
  }

  async introspectErGraph(schema?: string): Promise<SchemaErGraph> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const targetSchema = (schema || 'public').trim() || 'public'

    const tablesSql = `
      SELECT n.nspname AS schema_name,
             c.relname AS table_name,
             CASE WHEN c.relkind IN ('v', 'm') THEN 'view' ELSE 'table' END AS kind
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      ORDER BY c.relname ASC;
    `
    const columnsSql = `
      SELECT n.nspname AS schema_name,
             c.relname AS table_name,
             a.attnum AS attnum,
             a.attname AS column_name,
             pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
             NOT a.attnotnull AS nullable
      FROM pg_catalog.pg_attribute a
      JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND a.attnum > 0
        AND NOT a.attisdropped
      ORDER BY c.relname ASC, a.attnum ASC;
    `
    const constraintsSql = `
      SELECT con.conname AS constraint_name,
             con.contype AS contype,
             n_from.nspname AS from_schema,
             c_from.relname AS from_table,
             ARRAY(
               SELECT a.attname
               FROM unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
               ORDER BY k.ord
             ) AS from_columns,
             n_to.nspname AS to_schema,
             c_to.relname AS to_table,
             ARRAY(
               SELECT a.attname
               FROM unnest(con.confkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_catalog.pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum
               ORDER BY k.ord
             ) AS to_columns,
             con.confdeltype AS confdeltype,
             con.confupdtype AS confupdtype
      FROM pg_catalog.pg_constraint con
      JOIN pg_catalog.pg_class c_from ON c_from.oid = con.conrelid
      JOIN pg_catalog.pg_namespace n_from ON n_from.oid = c_from.relnamespace
      LEFT JOIN pg_catalog.pg_class c_to ON c_to.oid = con.confrelid
      LEFT JOIN pg_catalog.pg_namespace n_to ON n_to.oid = c_to.relnamespace
      WHERE n_from.nspname = $1
        AND con.contype IN ('p', 'f', 'u')
      UNION ALL
      SELECT ic.relname AS constraint_name,
             'u' AS contype,
             n_from.nspname AS from_schema,
             c_from.relname AS from_table,
             ARRAY(
               SELECT a.attname
               FROM unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_catalog.pg_attribute a ON a.attrelid = ix.indrelid AND a.attnum = k.attnum
               WHERE k.attnum > 0
                 AND k.ord <= ix.indnkeyatts
               ORDER BY k.ord
             ) AS from_columns,
             NULL AS to_schema,
             NULL AS to_table,
             ARRAY[]::text[] AS to_columns,
             NULL AS confdeltype,
             NULL AS confupdtype
      FROM pg_catalog.pg_index ix
      JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid
      JOIN pg_catalog.pg_class c_from ON c_from.oid = ix.indrelid
      JOIN pg_catalog.pg_namespace n_from ON n_from.oid = c_from.relnamespace
      WHERE n_from.nspname = $1
        AND ix.indisunique = true
        AND ix.indisprimary = false
        AND ix.indnkeyatts > 0
        AND ix.indpred IS NULL
        AND ix.indexprs IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_constraint con2
          WHERE con2.conindid = ix.indexrelid
            AND con2.conrelid = ix.indrelid
            AND con2.contype IN ('p', 'u')
        )
      ORDER BY constraint_name ASC;
    `

    const [tableRows, colRows, conRows] = await Promise.all([
      this.queryExecutor(tablesSql, [targetSchema]),
      this.queryExecutor(columnsSql, [targetSchema]),
      this.queryExecutor(constraintsSql, [targetSchema]),
    ])

    const pkColKeys = new Set<string>()
    const uniqueSets: RawErUniqueSetRow[] = []
    const foreignKeys: RawErForeignKeyRow[] = []

    for (const row of conRows) {
      const contype = typeof row.contype === 'string' ? row.contype.trim().toLowerCase() : ''
      const fromSchema = String(row.from_schema || targetSchema)
      const fromTable = String(row.from_table || '')
      const fromCols = parsePgArrayField(row.from_columns)
      if (!fromTable) continue

      if (contype === 'p') {
        for (const colName of fromCols) {
          pkColKeys.add(`${fromSchema}.${fromTable}.${colName}`)
        }
      } else if (contype === 'u' && fromCols.length > 0) {
        uniqueSets.push({
          schema: fromSchema,
          table: fromTable,
          indexName: typeof row.constraint_name === 'string' ? row.constraint_name : undefined,
          columns: fromCols,
        })
      } else if (contype === 'f') {
        const toSchema = String(row.to_schema || fromSchema)
        const toTable = String(row.to_table || '')
        const toCols = parsePgArrayField(row.to_columns)
        if (!toTable) continue
        const onDelete = mapPgConstraintAction(row.confdeltype)
        const onUpdate = mapPgConstraintAction(row.confupdtype)
        const pairCount = Math.min(fromCols.length, toCols.length)
        for (let i = 0; i < pairCount; i++) {
          foreignKeys.push({
            constraintName:
              typeof row.constraint_name === 'string' ? row.constraint_name : undefined,
            fromSchema,
            fromTable,
            fromColumn: fromCols[i],
            toSchema,
            toTable,
            toColumn: toCols[i],
            ordinalPosition: i,
            ...(onDelete ? { onDelete } : {}),
            ...(onUpdate ? { onUpdate } : {}),
          })
        }
      }
    }

    const tables: RawErTableRow[] = tableRows
      .filter((r) => typeof r.table_name === 'string' && r.table_name.length > 0)
      .map((r) => ({
        schema: String(r.schema_name || targetSchema),
        name: String(r.table_name),
        kind: r.kind === 'view' ? 'view' : 'table',
      }))

    const columns: RawErColumnRow[] = colRows
      .filter((r) => typeof r.table_name === 'string' && typeof r.column_name === 'string')
      .map((r) => {
        const colSchema = String(r.schema_name || targetSchema)
        const colTable = String(r.table_name)
        const colName = String(r.column_name)
        return {
          schema: colSchema,
          table: colTable,
          name: colName,
          type: String(r.data_type || ''),
          nullable: toSqlBool(r.nullable),
          isPrimaryKey: pkColKeys.has(`${colSchema}.${colTable}.${colName}`),
          ordinalPosition: typeof r.attnum === 'number' ? r.attnum : Number(r.attnum ?? 0),
        }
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

  async runExplain(sql: string, signal?: AbortSignal): Promise<ExplainResult | null> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    this.assertNoCopyInProgress()
    if (signal?.aborted) {
      throw new DatabaseDriverError('Explain execution was cancelled', 'cancelled', this.driverType)
    }

    const trimmed = sql.trim()
    if (!trimmed) {
      throw new DatabaseDriverError('SQL statement cannot be empty', 'invalid_params', this.driverType)
    }

    const normalized = stripLeadingSqlComments(trimmed, this.driverType).trim()
    const alreadyExplain = /^EXPLAIN\b/i.test(normalized)
    const sqlBody = trimmed.replace(/;+\s*$/, '')
    const guardTarget = alreadyExplain ? sqlBody : `EXPLAIN ${sqlBody}`

    if (
      hasExplainAnalyzeOption(guardTarget, this.driverType) &&
      isExplainTargetMutating(guardTarget, this.driverType)
    ) {
      throw new DatabaseDriverError(
        'EXPLAIN ANALYZE is not permitted for mutating statements in Explain mode.',
        'not_permitted',
        this.driverType
      )
    }
    if (this.profile.readOnly && isMutatingStatement(guardTarget, this.driverType)) {
      throw new DatabaseDriverError(
        'Connection is Read-Only. Uncheck Read-Only in connection settings to modify data.',
        'read_only',
        this.driverType
      )
    }

    const start = performance.now()

    const executeRaw = async (
      explainSql: string,
      useSavepointIfTx: boolean
    ): Promise<PgRawResult> => {
      const execWithLease = async (client: PoolClient): Promise<PgRawResult> => {
        let abortListener: (() => void) | null = null
        const pid = (client as unknown as { processID?: number }).processID ?? 0
        if (signal) {
          abortListener = () => {
            if (pid > 0) {
              void this.sendCancelBackend(pid).catch(() => {})
            }
          }
          if (signal.aborted) {
            throw new DatabaseDriverError('Explain execution was cancelled', 'cancelled', this.driverType)
          }
          signal.addEventListener('abort', abortListener, { once: true })
        }
        try {
          if (useSavepointIfTx) {
            await client.query('SAVEPOINT datanoa_explain;')
            try {
              const res = (await client.query({
                text: explainSql,
                rowMode: 'array',
              })) as unknown as PgRawResult
              await client.query('RELEASE SAVEPOINT datanoa_explain;')
              return res
            } catch (err) {
              if (!this.txClientBroken) {
                await client.query('ROLLBACK TO SAVEPOINT datanoa_explain;').catch(() => {})
                await client.query('RELEASE SAVEPOINT datanoa_explain;').catch(() => {})
              }
              throw err
            }
          }
          return (await client.query({
            text: explainSql,
            rowMode: 'array',
          })) as unknown as PgRawResult
        } finally {
          if (signal && abortListener) {
            signal.removeEventListener('abort', abortListener)
          }
        }
      }

      if (this.txLease !== null) {
        return await this.runExclusiveTxOp(async () => {
          if (this.isClosed) {
            throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
          }
          this.discardBrokenPinnedClient()
          const pinned = this.txLease
          if (pinned !== null) {
            return await execWithLease(pinned.client)
          }
          const lease = await this.acquireLease()
          try {
            return await execWithLease(lease.client)
          } finally {
            lease.release(false)
          }
        })
      }

      const lease = await this.acquireLease()
      const guard = attachClientErrorGuard(lease.client)
      let failed = false
      try {
        return await execWithLease(lease.client)
      } catch (err) {
        failed = true
        throw err
      } finally {
        guard.cleanup()
        lease.release(failed || guard.hasError())
      }
    }

    let rawRes: PgRawResult
    let usedJsonFormat = false
    if (alreadyExplain) {
      rawRes = await executeRaw(trimmed, this.txLease !== null)
    } else {
      const jsonSql = `EXPLAIN (FORMAT JSON) ${sqlBody}`
      try {
        rawRes = await executeRaw(jsonSql, this.txLease !== null)
        usedJsonFormat = true
      } catch (jsonErr: unknown) {
        if (signal?.aborted || (jsonErr instanceof DatabaseDriverError && jsonErr.code === 'cancelled')) {
          throw jsonErr
        }
        const fallbackSql = `EXPLAIN ${sqlBody}`
        rawRes = await executeRaw(fallbackSql, this.txLease !== null)
      }
    }

    const executionTimeMs = Math.round(performance.now() - start)
    const parsed = parsePgQueryResult(rawRes, 1000)
    const columns = parsed.isSelect ? parsed.result.columns : [{ name: 'QUERY PLAN', type: 'text' }]
    let rows: unknown[][] = parsed.isSelect ? parsed.result.rows : []
    if (rows.length === 0 && Array.isArray(rawRes.rows) && rawRes.rows.length > 0) {
      rows = rawRes.rows.map((r) =>
        Array.isArray(r) ? r : columns.map((c) => (r as Record<string, unknown>)[c.name] ?? Object.values(r)[0])
      )
    }
    const firstCell = rows[0]?.[0]
    let rawText: string
    let parseInput: unknown
    if (usedJsonFormat && firstCell !== undefined && firstCell !== null) {
      rawText = typeof firstCell === 'string' ? firstCell : JSON.stringify(firstCell)
      parseInput = firstCell
    } else {
      rawText = rows
        .map((r) => {
          const cell = r[0]
          return typeof cell === 'string' ? cell : cell !== undefined && cell !== null ? JSON.stringify(cell) : ''
        })
        .join('\n')
      parseInput = rawText
    }

    const explainPlan = parseExplainPlan(parseInput, { dialect: this.driverType })
    return {
      columns,
      rows,
      rawText,
      formatHint: explainPlan.format,
      executionTimeMs,
      explainPlan,
    }
  }

  async openCopyImport(opts: CopyImportOpenOptions): Promise<CopyImportStreamHandle> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    if (this.profile.readOnly) {
      throw new DatabaseDriverError('Connection is configured as read-only', 'READ_ONLY', this.driverType)
    }
    this.assertNoCopyInProgress()
    // Validate table/schema/column COPY SQL before reserving activeCopyOpening or borrowing a lease/TX
    buildPostgresCopyFromStdinSql(opts)
    this.activeCopyOpening = true

    if (this.driverType === 'cockroachdb') {
      this.activeCopyOpening = false
      return {
        supported: false,
        fallbackReason: 'CockroachDB does not support PostgreSQL COPY FROM STDIN streaming',
        writeRows: async () => {
          throw new DatabaseDriverError(
            'CockroachDB does not support PostgreSQL COPY FROM STDIN streaming',
            'NOT_SUPPORTED',
            this.driverType
          )
        },
        commit: async () => {
          throw new DatabaseDriverError(
            'CockroachDB does not support PostgreSQL COPY FROM STDIN streaming',
            'NOT_SUPPORTED',
            this.driverType
          )
        },
        abort: async () => {},
      }
    }

    const usePinnedTx = !this.autoCommit || this.txLease !== null
    let lease: PgLease
    let copyErrorGuard: ReturnType<typeof attachClientErrorGuard> | null = null

    try {
      if (usePinnedTx) {
        lease = await this.runExclusiveTxOp(async () => {
          if (this.isClosed) {
            throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
          }
          this.discardBrokenPinnedClient()
          if (!this.autoCommit && this.txClient === null) {
            await this.beginTransactionLocked()
          }
          const pinned = this.txLease
          if (!pinned) {
            throw new DatabaseDriverError('Pinned transaction client unavailable for COPY', 'NO_ACTIVE_TX', this.driverType)
          }
          await pinned.client.query('SAVEPOINT datanoa_copy_import;')
          if (this.isClosed) {
            await pinned.client.query('ROLLBACK TO SAVEPOINT datanoa_copy_import;').catch(() => {})
            await pinned.client.query('RELEASE SAVEPOINT datanoa_copy_import;').catch(() => {})
            throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
          }
          return pinned
        })
      } else {
        lease = await this.acquireLease()
        copyErrorGuard = attachClientErrorGuard(lease.client)
        if (this.isClosed) {
          copyErrorGuard.cleanup()
          copyErrorGuard = null
          lease.release(true)
          throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
        }
        try {
          await lease.client.query('BEGIN;')
        } catch (err) {
          copyErrorGuard.cleanup()
          copyErrorGuard = null
          lease.release(true)
          throw normalizePostgresOperationError(err, this.driverType, this.profile)
        }
        if (this.isClosed) {
          await lease.client.query('ROLLBACK;').catch(() => {})
          copyErrorGuard.cleanup()
          copyErrorGuard = null
          lease.release(true)
          throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
        }
      }
    } catch (err) {
      this.activeCopyOpening = false
      throw err
    }

    this.activeCopyLease = lease
    this.activeCopyOpening = false

    type CopyTerminalState = 'active' | 'committing' | 'aborted' | 'committed'
    let copyTerminalState: CopyTerminalState = 'active'
    let commitInFlight = false
    let commitSettlementPromise: Promise<void> | null = null
    let cleanupPromise: Promise<void> | null = null
    let leaseReleased = false

    const releaseLeaseOnce = (destroy: boolean): void => {
      if (leaseReleased) return
      leaseReleased = true
      lease.release(destroy)
    }

    const releaseCopyLease = (): void => {
      if (this.activeCopyLease === lease) {
        this.activeCopyLease = null
      }
      this.activeCopyAbort = null
      if (copyErrorGuard) {
        copyErrorGuard.cleanup()
        copyErrorGuard = null
      }
    }

    let copyStream: PostgresCopyInStream | null = null
    const cleanupOnAbortOrError = async (reason?: string): Promise<void> => {
      if (copyTerminalState === 'committed') {
        return
      }
      if (copyTerminalState === 'committing' && commitSettlementPromise) {
        await commitSettlementPromise
        return
      }
      if (cleanupPromise) {
        return cleanupPromise
      }
      copyTerminalState = 'aborted'
      cleanupPromise = (async () => {
        try {
          if (copyStream) {
            await copyStream.abortWithCleanup(reason, {
              onReadyForQueryTimeout: () => {
                if (usePinnedTx) {
                  this.txClientBroken = true
                }
              },
            })
          }
          if (usePinnedTx) {
            if (this.txClientBroken) {
              this.clearPinnedTxClient()
              releaseLeaseOnce(true)
            } else {
              try {
                await lease.client.query('ROLLBACK TO SAVEPOINT datanoa_copy_import;')
                await lease.client.query('RELEASE SAVEPOINT datanoa_copy_import;')
              } catch {
                this.txClientBroken = true
                this.clearPinnedTxClient()
                releaseLeaseOnce(true)
              }
            }
          } else {
            let shouldDestroy = Boolean(copyErrorGuard?.hasError()) || this.txClientBroken
            if (!shouldDestroy) {
              try {
                await lease.client.query('ROLLBACK;')
              } catch {
                shouldDestroy = true
              }
              if (copyErrorGuard?.hasError() || this.txClientBroken) {
                shouldDestroy = true
              }
            }
            releaseLeaseOnce(shouldDestroy)
          }
        } finally {
          releaseCopyLease()
        }
      })()
      return cleanupPromise
    }

    this.activeCopyAbort = cleanupOnAbortOrError

    try {
      if (this.isClosed) {
        await cleanupOnAbortOrError('Session is closing').catch(() => {})
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }

      copyStream = new PostgresCopyInStream(lease.client as unknown as PgCopyQueryableClient, {
        table: opts.table,
        schema: opts.schema,
        columns: opts.columns,
        signal: opts.signal,
        onIdleTimeout: async () => {
          await cleanupOnAbortOrError('COPY stream idle timeout exceeded (>30s)')
        },
      })

      await copyStream.open()
      if (this.isClosed) {
        await cleanupOnAbortOrError('Session is closing').catch(() => {})
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
    } catch (err: unknown) {
      await cleanupOnAbortOrError(this.isClosed ? 'Session is closing' : 'COPY open rejected').catch(() => {})
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      if (extractErrorCode(err) === '0A000') {
        const msg = extractErrorMessage(err) || 'COPY FROM STDIN is not supported by this server'
        return {
          supported: false,
          fallbackReason: msg,
          writeRows: async () => {
            throw new DatabaseDriverError(msg, 'NOT_SUPPORTED', this.driverType)
          },
          commit: async () => {
            throw new DatabaseDriverError(msg, 'NOT_SUPPORTED', this.driverType)
          },
          abort: async () => {},
        }
      }
      throw normalizePostgresOperationError(err, this.driverType, this.profile)
    }

    const activeStream = copyStream
    return {
      supported: true,
      writeRows: async (rows) => {
        try {
          return await activeStream.writeRows(rows)
        } catch (err: unknown) {
          await cleanupOnAbortOrError(extractErrorMessage(err) || 'COPY write failed').catch(() => {})
          throw err
        }
      },
      commit: async () => {
        if (copyTerminalState === 'aborted') {
          if (cleanupPromise) {
            await cleanupPromise.catch(() => {})
          }
          throw new DatabaseDriverError('COPY import was already aborted', 'cancelled', this.driverType)
        }
        if (copyTerminalState !== 'active' || commitInFlight) {
          throw new DatabaseDriverError('COPY stream is not open for commit', 'INVALID_STATE', this.driverType)
        }
        commitInFlight = true
        try {
          const result = await activeStream.commit()
          if (copyTerminalState !== 'active') {
            if (cleanupPromise) {
              await cleanupPromise.catch(() => {})
            }
            throw new DatabaseDriverError('COPY import was already aborted', 'cancelled', this.driverType)
          }
          if (!usePinnedTx && (copyErrorGuard?.hasError() || this.txClientBroken)) {
            throw new DatabaseDriverError(
              'PostgreSQL connection failed during COPY import',
              'CONNECTION_ERROR',
              this.driverType
            )
          }

          copyTerminalState = 'committing'
          let commitErr: unknown = null
          let hasCommitErr = false
          commitSettlementPromise = (async () => {
            try {
              if (usePinnedTx) {
                if (this.txClientBroken) {
                  throw new DatabaseDriverError(
                    'PostgreSQL transaction connection failed during COPY import',
                    'CONNECTION_ERROR',
                    this.driverType
                  )
                }
                await lease.client.query('RELEASE SAVEPOINT datanoa_copy_import;')
                this.statementCount += 1
                if (this.txClientBroken) {
                  this.clearPinnedTxClient()
                  releaseLeaseOnce(true)
                }
                copyTerminalState = 'committed'
                releaseCopyLease()
              } else {
                await lease.client.query('COMMIT;')
                const shouldDestroy = Boolean(copyErrorGuard?.hasError()) || this.txClientBroken
                copyTerminalState = 'committed'
                releaseLeaseOnce(shouldDestroy)
                releaseCopyLease()
                if (shouldDestroy) {
                  throw new DatabaseDriverError(
                    'PostgreSQL connection reset during COPY commit',
                    'CONNECTION_ERROR',
                    this.driverType
                  )
                }
              }
            } catch (err: unknown) {
              commitErr = err
              hasCommitErr = true
              if (copyTerminalState !== 'committed') {
                copyTerminalState = 'active'
                await cleanupOnAbortOrError(extractErrorMessage(err) || 'COPY commit failed').catch(() => {})
              }
            }
          })()
          await commitSettlementPromise
          if (hasCommitErr) {
            throw commitErr
          }
          return result
        } catch (err: unknown) {
          if (copyTerminalState === 'active') {
            await cleanupOnAbortOrError(extractErrorMessage(err) || 'COPY commit failed').catch(() => {})
          } else if (cleanupPromise) {
            await cleanupPromise.catch(() => {})
          }
          throw err
        } finally {
          commitInFlight = false
        }
      },
      abort: async (reason?: string) => {
        await cleanupOnAbortOrError(reason)
      },
    }
  }

  async fetchPage(params: FetchPageParams): Promise<TableBrowseResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    this.assertNoCopyInProgress()
    const schema = params.schema || 'public'

    if (!params.bypassTransaction && (!this.autoCommit || this.txLease !== null)) {
      return this.runExclusiveTxOp(async () => {
        if (this.isClosed) {
          throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
        }
        this.discardBrokenPinnedClient()
        if (!this.autoCommit && this.txClient === null) {
          await this.beginTransactionLocked()
        }
        const lease = this.txLease ?? (await this.acquireLease())
        const isPinned = this.txLease === lease
        const client = lease.client
        const errorGuard = isPinned ? null : attachClientErrorGuard(client)
        let failed = false
        try {
          let details = this.tableDetailsCache.get(schema, 'public', params.table)
          if (!details) {
            const txExecutor = async (qSql: string, qParams?: unknown[]) => {
              const res = (await client.query(qSql, qParams)) as unknown as PgRawResult
              return Array.isArray(res?.rows) ? (res.rows as Record<string, unknown>[]) : []
            }
            details = await introspectPostgresTableDetails(txExecutor, params.table, schema)
            this.tableDetailsCache.set(schema, 'public', params.table, details)
          }

          const { sql, countSql, params: queryParams } = buildSelectPageSql({
            driver: this.driverType,
            table: params.table,
            schema,
            page: params.page,
            pageSize: params.pageSize,
            sortColumn: params.sortColumn,
            sortDirection: params.sortDirection,
            primaryKey: details.primaryKey,
            whereClause: params.whereClause,
            orderByClause: params.orderByClause,
          })

          const countQuery: { text: string; values: unknown[]; queryMode: 'extended' } = {
            text: countSql,
            values: [],
            queryMode: 'extended',
          }
          const countRes = await client.query(countQuery)
          const dataRes = await client.query(sql, queryParams)

          return assembleTableBrowseResult({
            tableDetails: details,
            rows: dataRes.rows,
            countRow: countRes.rows[0] || { total: 0 },
            page: params.page,
            pageSize: params.pageSize,
          })
        } catch (err) {
          failed = true
          if (isPinned && errorGuard === null && !this.txClientBroken && isPgSqlStateError(err)) {
            this.txAborted = true
          }
          throw err
        } finally {
          if (errorGuard) {
            errorGuard.cleanup()
            lease.release(failed || errorGuard.hasError())
          }
        }
      })
    }

    const details = await this.getTableDetails(params.table, schema)

    const { sql, countSql, params: queryParams } = buildSelectPageSql({
      driver: this.driverType,
      table: params.table,
      schema,
      page: params.page,
      pageSize: params.pageSize,
      sortColumn: params.sortColumn,
      sortDirection: params.sortDirection,
      primaryKey: details.primaryKey,
      whereClause: params.whereClause,
      orderByClause: params.orderByClause,
    })

    // Force Extended Query Protocol (Parse/Bind/Execute) so countSql cannot execute multi-statement Simple Queries
    const countQuery: { text: string; values: unknown[]; queryMode: 'extended' } = {
      text: countSql,
      values: [],
      queryMode: 'extended',
    }
    const [countRes, dataRes] = await this.withPoolFallback((pool) =>
      Promise.all([pool.query(countQuery), pool.query(sql, queryParams)])
    )

    return assembleTableBrowseResult({
      tableDetails: details,
      rows: dataRes.rows,
      countRow: countRes.rows[0] || { total: 0 },
      page: params.page,
      pageSize: params.pageSize,
    })
  }

  async updateCell(params: UpdateCellParams): Promise<UpdateCellResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    this.assertNoCopyInProgress()
    const schema = params.schema || 'public'
    const originalColumnType = this.tableDetailsCache.findColumnType(
      schema,
      'public',
      params.table,
      params.column,
      params.columnType
    )
    const { sql, params: updateParams } = buildUpdateSql({
      driver: this.driverType,
      table: params.table,
      schema,
      column: params.column,
      newValue: params.newValue,
      primaryKeys: params.primaryKeys,
      originalValue: params.originalValue,
      originalColumnType,
    })

    const pinnedResult = await this.runExclusiveTxOp(async (): Promise<UpdateCellResult | null> => {
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      this.discardBrokenPinnedClient()
      if (!this.autoCommit && this.txClient === null) {
        await this.beginTransactionLocked()
      }
      if (this.txLease === null) {
        return null
      }
      const client = this.txLease.client
      let savepointCreated = false
      let res: { rowCount?: number | null; rows: Record<string, unknown>[] }
      try {
        await client.query('SAVEPOINT datanoa_update_cell;')
        savepointCreated = true
        res = (await client.query(`${sql} RETURNING *;`, updateParams)) as {
          rowCount?: number | null
          rows: Record<string, unknown>[]
        }
        const affectedRows = res.rowCount ?? 0
        if (affectedRows === 0) {
          throw new DatabaseDriverError(
            'Record was modified or deleted by another session (optimistic lock conflict)',
            'conflict',
            this.driverType
          )
        }
        await client.query('RELEASE SAVEPOINT datanoa_update_cell;')
        this.statementCount++
        return {
          ok: true,
          affectedRows,
          updatedRecord: res.rows[0],
        }
      } catch (err) {
        if (savepointCreated && !this.txClientBroken && this.txLease !== null) {
          try {
            await client.query('ROLLBACK TO SAVEPOINT datanoa_update_cell;')
            await client.query('RELEASE SAVEPOINT datanoa_update_cell;')
          } catch (rbErr) {
            if (!this.txClientBroken && isPgSqlStateError(rbErr)) {
              this.txAborted = true
            }
          }
        } else if (!this.txClientBroken && isPgSqlStateError(err)) {
          this.txAborted = true
        }
        throw err
      }
    })
    if (pinnedResult !== null) {
      return pinnedResult
    }

    const res = await this.withPoolFallback((pool) =>
      pool.query(`${sql} RETURNING *;`, updateParams)
    )
    const affectedRows = res.rowCount ?? 0

    if (affectedRows === 0) {
      throw new DatabaseDriverError(
        'Record was modified or deleted by another session (optimistic lock conflict)',
        'conflict',
        this.driverType
      )
    }

    return {
      ok: true,
      affectedRows,
      updatedRecord: res.rows[0],
    }
  }

  async previewChanges(params: ApplyChangesParams): Promise<PreviewChangesResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const schema = params.schema || 'public'
    const batch = buildBatchStatements({
      driver: this.driverType,
      table: params.table,
      schema,
      inserts: params.inserts,
      updates: params.updates,
      deletes: params.deletes,
      columnTypes: this.tableDetailsCache.resolveColumnTypes(
        schema,
        'public',
        params.table,
        params.columnTypes
      ),
    })
    return { statements: batch.previewStatements }
  }

  private async resolveSourceTableFromFields(
    client: PoolClient,
    fields: PgRawResult['fields']
  ): Promise<{ schema: string; table: string } | undefined> {
    if (!Array.isArray(fields) || fields.length === 0) return undefined
    const uniqueOids = new Set<number>()
    for (const f of fields) {
      if (typeof f.tableID === 'number' && Number.isInteger(f.tableID) && f.tableID > 0) {
        uniqueOids.add(f.tableID)
      }
    }
    if (uniqueOids.size !== 1) return undefined
    const [oid] = Array.from(uniqueOids)
    const cached = this.oidTableCache.get(oid)
    if (cached) return cached

    const sql =
      'SELECT n.nspname AS schema_name, c.relname AS table_name FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = $1'
    try {
      const txStatus = (client as unknown as { _txStatus?: string | null })._txStatus
      if (this.txAborted || txStatus === 'E') {
        // Aborted transaction: skip enrichment rather than borrow a nested connection
        return undefined
      }
      // Resolve on the current client so a busy pool cannot deadlock on enrichment
      const res = (await client.query(sql, [oid])) as unknown as PgRawResult
      const row = Array.isArray(res?.rows) ? res.rows[0] : undefined
      if (row && !Array.isArray(row)) {
        const schema = typeof row.schema_name === 'string' ? row.schema_name : ''
        const table = typeof row.table_name === 'string' ? row.table_name : ''
        if (schema && table) {
          const resolved = { schema, table }
          if (this.oidTableCache.size >= 512) {
            const oldestOid = this.oidTableCache.keys().next().value
            if (oldestOid !== undefined) {
              this.oidTableCache.delete(oldestOid)
            }
          }
          this.oidTableCache.set(oid, resolved)
          return resolved
        }
      }
    } catch {
      // Non-fatal catalog lookup failure; fall back to conservative read-only handling
    }
    return undefined
  }

  async applyChanges(params: ApplyChangesParams): Promise<ApplyChangesResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    this.assertNoCopyInProgress()
    const schema = params.schema || 'public'
    const batch = buildBatchStatements({
      driver: this.driverType,
      table: params.table,
      schema,
      inserts: params.inserts,
      updates: params.updates,
      deletes: params.deletes,
      columnTypes: this.tableDetailsCache.resolveColumnTypes(
        schema,
        'public',
        params.table,
        params.columnTypes
      ),
    })
    if (batch.all.length === 0) {
      return { ok: true, inserted: 0, updated: 0, deleted: 0, statements: [] }
    }

    const pinnedResult = await this.runExclusiveTxOp(async (): Promise<ApplyChangesResult | null> => {
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      this.discardBrokenPinnedClient()
      if (!this.autoCommit && this.txClient === null) {
        await this.beginTransactionLocked()
      }
      if (this.txClient === null) {
        return null
      }
      const lease = this.txLease
      if (lease === null) {
        return null
      }
      const client = lease.client
      const batchEntry: ActiveBatch = { lease, commitSent: false }
      this.activeBatches.set(lease, batchEntry)
      try {
        await client.query('SAVEPOINT datanoa_apply_changes')
        let deleted = 0
        for (const stmt of batch.deletes) {
          const res = await client.query(stmt.sql, stmt.params)
          const count = res.rowCount ?? 0
          if (count === 0) {
            throw new DatabaseDriverError(
              'Record was modified or deleted by another session (optimistic lock conflict)',
              'conflict',
              this.driverType
            )
          }
          deleted += count
        }

        let updated = 0
        for (const stmt of batch.updates) {
          const res = await client.query(stmt.sql, stmt.params)
          const count = res.rowCount ?? 0
          if (count === 0) {
            throw new DatabaseDriverError(
              'Record was modified or deleted by another session (optimistic lock conflict)',
              'conflict',
              this.driverType
            )
          }
          updated += count
        }

        let inserted = 0
        for (const stmt of batch.chunkedInserts) {
          const res = await client.query(stmt.sql, stmt.params)
          inserted += res.rowCount ?? stmt.rowCount
        }

        await client.query('RELEASE SAVEPOINT datanoa_apply_changes')
        this.statementCount += batch.deletes.length + batch.updates.length + batch.chunkedInserts.length
        return {
          ok: true,
          inserted,
          updated,
          deleted,
          statements: batch.previewStatements,
        }
      } catch (err) {
        if (!lease.released && !this.isClosed) {
          try {
            await client.query('ROLLBACK TO SAVEPOINT datanoa_apply_changes')
            await client.query('RELEASE SAVEPOINT datanoa_apply_changes')
          } catch (rbErr) {
            if (!this.txClientBroken && isPgSqlStateError(rbErr)) {
              this.txAborted = true
            }
          }
        } else if (!this.txClientBroken && isPgSqlStateError(err)) {
          this.txAborted = true
        }
        throw err
      } finally {
        this.activeBatches.delete(lease)
      }
    })
    if (pinnedResult !== null) {
      return pinnedResult
    }

    const lease = await this.acquireLease()
    if (this.isClosed) {
      lease.release(true)
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const client = lease.client
    const errorGuard = attachClientErrorGuard(client)
    const batchEntry: ActiveBatch = { lease, commitSent: false }
    this.activeBatches.set(lease, batchEntry)
    let shouldDestroyClient = false
    try {
      await client.query('BEGIN')
      let deleted = 0
      for (const stmt of batch.deletes) {
        if (this.isClosed) {
          throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
        }
        const res = await client.query(stmt.sql, stmt.params)
        const count = res.rowCount ?? 0
        if (count === 0) {
          throw new DatabaseDriverError(
            'Record was modified or deleted by another session (optimistic lock conflict)',
            'conflict',
            this.driverType
          )
        }
        deleted += count
      }

      let updated = 0
      for (const stmt of batch.updates) {
        if (this.isClosed) {
          throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
        }
        const res = await client.query(stmt.sql, stmt.params)
        const count = res.rowCount ?? 0
        if (count === 0) {
          throw new DatabaseDriverError(
            'Record was modified or deleted by another session (optimistic lock conflict)',
            'conflict',
            this.driverType
          )
        }
        updated += count
      }

      let inserted = 0
      for (const stmt of batch.chunkedInserts) {
        if (this.isClosed) {
          throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
        }
        const res = await client.query(stmt.sql, stmt.params)
        inserted += res.rowCount ?? stmt.rowCount
      }

      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      // Mark COMMIT as dispatched in the same synchronous turn as the query so a
      // later close keeps the provider result instead of aborting a committed batch.
      batchEntry.commitSent = true
      await client.query('COMMIT')
      return {
        ok: true,
        inserted,
        updated,
        deleted,
        statements: batch.previewStatements,
      }
    } catch (err) {
      if (batchEntry.commitSent) {
        // COMMIT already reached the provider: keep its real outcome, never infer rollback
      } else if (lease.released || this.isClosed) {
        shouldDestroyClient = true
      } else {
        try {
          await client.query('ROLLBACK')
        } catch {
          shouldDestroyClient = true
        }
      }
      throw err
    } finally {
      this.activeBatches.delete(lease)
      errorGuard.cleanup()
      lease.release(shouldDestroyClient || errorGuard.hasError())
    }
  }

  async getDdl(table: string, schema?: string): Promise<string> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const targetSchema = schema || 'public'
    const details = await this.getTableDetails(table, targetSchema)
    return reconstructTableDdl(details, this.driverType)
  }

  async runQuery(queryId: string, sql: string, maxRows = 1000): Promise<QueryResult> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    this.assertNoCopyInProgress()

    const stmts = splitSqlStatements(sql, this.driverType).map((s) => s.text)
    const execList = stmts.length <= 1 ? [sql] : stmts
    const startsManualTx = execList.some((s) =>
      /^(?:BEGIN|START\s+TRANSACTION)\b/i.test(stripLeadingSqlComments(s.trim(), this.driverType).trim())
    )
    const needsTxLock = !this.autoCommit || this.txClient !== null || startsManualTx

    const executeRun = async (): Promise<QueryResult> => {
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      if (this.preCancelledQueries.delete(queryId)) {
        throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', this.driverType)
      }
      if (this.txClient !== null && this.txClientBroken) {
        this.discardBrokenPinnedClient()
      }
      if (!this.autoCommit && this.txClient === null) {
        await this.beginTransactionLocked()
      }

      const isPinned = this.txLease !== null
      const lease = this.txLease ?? (await this.acquireLease())
      const client = lease.client
      if (this.isClosed) {
        lease.release(true)
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      if (this.preCancelledQueries.delete(queryId)) {
        if (!isPinned) {
          lease.release(false)
        }
        throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', this.driverType)
      }
      const errorGuard = attachClientErrorGuard(client)
      const startTime = performance.now()

      const activeEntry: ActivePgQuery = {
        lease,
        startTime,
        cancelled: false,
      }
      this.activeQueries.set(queryId, activeEntry)

      let shouldDestroyClient = false
      let currentExecIndex = -1
      try {
        let totalAffectedRows = 0
        let lastSelect: Omit<QueryResult, 'executionTimeMs'> | null = null
        const collectedSets: QueryResultSet[] = []

        for (let execIndex = 0; execIndex < execList.length; execIndex++) {
          const stmtSql = execList[execIndex]
          if (activeEntry.cancelled || this.isClosed) {
            shouldDestroyClient = true
            throw new DatabaseDriverError('Query execution was cancelled', 'cancelled', this.driverType)
          }
          currentExecIndex = execIndex
          const trimmedStmt = stmtSql.trim()
          const stmtStart = performance.now()
          const normalizedStmt = stripLeadingSqlComments(trimmedStmt, this.driverType).trim()
          const isStandaloneBegin = /^(?:BEGIN|START\s+TRANSACTION)\b/i.test(normalizedStmt)
          if (isStandaloneBegin && this.txClient === null) {
            this.pinTxClient(lease)
          }

          const canUseCursor =
            maxRows > 0 &&
            execList.length === 1 &&
            /^(?:SELECT|WITH|VALUES|TABLE|SHOW|EXPLAIN)\b/i.test(normalizedStmt) &&
            typeof (client as unknown as { connection?: unknown }).connection === 'object'
          let res: PgRawResult
          if (canUseCursor) {
            const { Cursor } = await loadPgVendor()
            const cursor = client.query(
              new Cursor(stmtSql, [], { rowMode: 'array' })
            ) as unknown as {
              read: (
                count: number,
                cb: (
                  err: Error | null,
                  rows: Array<unknown[] | Record<string, unknown>>,
                  result?: PgRawResult
                ) => void
              ) => void
              close: (cb?: (err?: Error | null) => void) => void
            }
            try {
              res = await new Promise<PgRawResult>((resolve, reject) => {
                cursor.read(maxRows + 1, (err, rows, rawResult) => {
                  if (err) {
                    reject(err)
                    return
                  }
                  resolve({
                    command: rawResult?.command ?? 'SELECT',
                    fields: rawResult?.fields ?? [],
                    rows: rows ?? [],
                    rowCount: rows?.length ?? 0,
                  })
                })
              })
            } finally {
              await new Promise<void>((resolve) => {
                try {
                  cursor.close(() => resolve())
                } catch {
                  resolve()
                }
              })
            }
          } else {
            res = (await client.query({
              text: stmtSql,
              rowMode: 'array',
            })) as unknown as PgRawResult
          }
          if (this.isClosed && this.txClient !== client) {
            shouldDestroyClient = true
            throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
          }

          const isCommit =
            /^(?:COMMIT|END(?:\s+(?:TRANSACTION|WORK))?)\b/i.test(normalizedStmt) ||
            /^PREPARE\s+TRANSACTION\b/i.test(normalizedStmt)
          const isRollback =
            SQL_STANDALONE_ROLLBACK_RE.test(normalizedStmt) ||
            /^ABORT(?:\s+(?:WORK|TRANSACTION))?\b/i.test(normalizedStmt)
          const isAndChain = /\bAND\s+CHAIN\b/i.test(normalizedStmt)
          const txStatus = (client as unknown as { _txStatus?: string | null })._txStatus
          const commandTag = typeof res?.command === 'string' ? res.command.toUpperCase() : ''

          const parsed = parsePgQueryResult(res, maxRows)
          const stmtDurationMs = Math.round(performance.now() - stmtStart)
          if (parsed.isSelect) {
            const sourceTable = await this.resolveSourceTableFromFields(client, res.fields)
            const enrichedResult: Omit<QueryResult, 'executionTimeMs'> = sourceTable
              ? { ...parsed.result, sourceTable }
              : parsed.result
            lastSelect = enrichedResult
            collectedSets.push({
              index: execIndex,
              sqlPreview: compactSql(trimmedStmt),
              sql: trimmedStmt,
              executionTimeMs: stmtDurationMs,
              columns: enrichedResult.columns,
              rows: enrichedResult.rows,
              rowCount: enrichedResult.rowCount,
              truncated: enrichedResult.truncated,
              isSelect: true,
              ...(sourceTable ? { sourceTable } : {}),
            })
          } else if (execList.length === 1) {
            totalAffectedRows = parsed.affectedRows
            collectedSets.push({
              index: execIndex,
              sqlPreview: compactSql(trimmedStmt),
              sql: trimmedStmt,
              executionTimeMs: stmtDurationMs,
              columns: [{ name: 'affected_rows', type: 'INTEGER' }],
              rows: [[parsed.affectedRows]],
              rowCount: 1,
              affectedRows: parsed.affectedRows,
              truncated: false,
              isSelect: false,
            })
          } else {
            totalAffectedRows += parsed.affectedRows
            collectedSets.push({
              index: execIndex,
              sqlPreview: compactSql(trimmedStmt),
              sql: trimmedStmt,
              executionTimeMs: stmtDurationMs,
              columns: [{ name: 'affected_rows', type: 'INTEGER' }],
              rows: [[parsed.affectedRows]],
              rowCount: 1,
              affectedRows: parsed.affectedRows,
              truncated: false,
              isSelect: false,
            })
          }

          if (this.txClient === client) {
            if (!isStandaloneBegin) {
              this.statementCount++
            }
            if (/^ROLLBACK\s+(?:(?:WORK|TRANSACTION)\s+)?TO\s+(?:SAVEPOINT\s+)?/i.test(normalizedStmt)) {
              this.txAborted = false
            }
            if (isCommit || isRollback || (!isStandaloneBegin && txStatus === 'I')) {
              const staysInTx = isAndChain || txStatus === 'T' || txStatus === 'E'
              if (staysInTx) {
                this.statementCount = 0
                this.txStartedAt = Date.now()
                this.txAborted = txStatus === 'E'
              } else {
                // Defer release until execList completes so trailing statements still run safely
                this.clearPinnedTxClient()
              }
            }
          }

          if (isCommit && !isRollback && commandTag === 'ROLLBACK') {
            throw new DatabaseDriverError(
              'Transaction was in an aborted state due to an earlier error and was rolled back by PostgreSQL instead of committed.',
              'TX_ABORTED_ROLLBACK',
              this.driverType
            )
          }
        }

        const executionTimeMs = Math.round(performance.now() - startTime)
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
        if (this.txClient === client && (errorGuard.hasError() || this.txClientBroken)) {
          shouldDestroyClient = true
          this.clearPinnedTxClient()
        } else if (
          this.txClient === client &&
          !this.txClientBroken &&
          !activeEntry.cancelled &&
          isPgSqlStateError(err)
        ) {
          this.txAborted = true
        } else if (!isPinned) {
          shouldDestroyClient = true
        }
        if (
          currentExecIndex >= 0 &&
          !activeEntry.cancelled &&
          !this.isClosed &&
          (err instanceof Error || execList.length > 1) &&
          !(err instanceof DatabaseDriverError && (err.code === 'cancelled' || err.code === 'SESSION_CLOSED'))
        ) {
          throw attachFailedStatementMeta(err, currentExecIndex, execList.length)
        }
        throw err
      } finally {
        if (containsDdlStatement(sql, this.driverType)) {
          this.tableDetailsCache.clear()
          this.oidTableCache.clear()
        }
        this.activeQueries.delete(queryId)

        const currentlyPinned = this.txClient === client
        if (currentlyPinned) {
          errorGuard.cleanup()
          if (shouldDestroyClient || activeEntry.cancelled || errorGuard.hasError() || this.txClientBroken) {
            this.clearPinnedTxClient()
            lease.release(true)
          }
        } else {
          // Always detach the error listener, even when close already released the lease
          errorGuard.cleanup()
          if (!lease.released) {
            // Guard against leaking IDLE IN TRANSACTION clients back to the pool
            const txStatus = (client as unknown as { _txStatus?: string | null })._txStatus
            if (
              !shouldDestroyClient &&
              !activeEntry.cancelled &&
              !errorGuard.hasError() &&
              (txStatus === 'T' || txStatus === 'E')
            ) {
              try {
                await client.query('ROLLBACK')
              } catch {
                shouldDestroyClient = true
              }
            }

            lease.release(shouldDestroyClient || activeEntry.cancelled || errorGuard.hasError())
          }
        }
      }
    }

    return needsTxLock ? this.runExclusiveTxOp(executeRun) : executeRun()
  }

  async cancelQuery(queryId: string): Promise<{ ok: boolean }> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    const active = this.activeQueries.get(queryId)
    if (!active) {
      if (this.preCancelledQueries.size >= 500) {
        const oldest = this.preCancelledQueries.values().next().value
        if (typeof oldest === 'string') {
          this.preCancelledQueries.delete(oldest)
        }
      }
      this.preCancelledQueries.add(queryId)
      return { ok: true }
    }

    active.cancelled = true
    const ok = await this.sendCancelBackend(active.lease.pid)
    return { ok }
  }

  getTransactionState(): TransactionState {
    const txStatus = (this.txClient as unknown as { _txStatus?: string | null } | null)?._txStatus
    const aborted = this.txClient !== null && (this.txAborted || txStatus === 'E')
    return {
      active: this.txClient !== null,
      autoCommit: this.autoCommit,
      statementCount: this.statementCount,
      startedAt: this.txStartedAt,
      supported: true,
      ...(aborted ? { aborted: true } : {}),
    }
  }

  async setAutoCommit(enabled: boolean): Promise<TransactionState> {
    this.assertNoCopyInProgress()
    return this.runExclusiveTxOp(async () => {
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      this.discardBrokenPinnedClient()
      if (enabled) {
        if (this.txClient !== null) {
          throw new DatabaseDriverError(
            'Commit or rollback the active transaction before switching to Auto-Commit',
            'TX_ACTIVE',
            this.driverType
          )
        }
        this.autoCommit = true
      } else {
        this.autoCommit = false
      }
      return this.getTransactionState()
    })
  }

  private async beginTransactionLocked(): Promise<TransactionState> {
    if (this.isClosed) {
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    this.discardBrokenPinnedClient()
    if (this.txClient !== null) {
      throw new DatabaseDriverError('Transaction is already active', 'TX_ALREADY_ACTIVE', this.driverType)
    }
    const lease = await this.acquireLease()
    if (this.isClosed) {
      lease.release(true)
      throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
    }
    try {
      await lease.client.query('BEGIN')
      if (this.isClosed) {
        lease.release(true)
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      this.pinTxClient(lease)
      this.statementCount = 0
      this.txStartedAt = Date.now()
      return this.getTransactionState()
    } catch (err) {
      lease.release(true)
      throw err
    }
  }

  async beginTransaction(): Promise<TransactionState> {
    this.assertNoCopyInProgress()
    return this.runExclusiveTxOp(() => this.beginTransactionLocked())
  }

  async commitTransaction(): Promise<TransactionState> {
    this.assertNoCopyInProgress()
    return this.runExclusiveTxOp(async () => {
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      const lease = this.txLease
      if (lease === null) {
        throw new DatabaseDriverError('Cannot commit: no active transaction', 'NO_ACTIVE_TX', this.driverType)
      }
      const client = lease.client
      const broken = this.txClientBroken
      this.clearPinnedTxClient()
      try {
        if (broken) {
          lease.release(true)
          throw new DatabaseDriverError(
            'Transaction connection was lost before commit; changes were rolled back.',
            'TX_CONNECTION_LOST',
            this.driverType
          )
        }
        const res = (await client.query('COMMIT')) as unknown as PgRawResult
        lease.release(false)
        if (typeof res?.command === 'string' && res.command.toUpperCase() === 'ROLLBACK') {
          throw new DatabaseDriverError(
            'Transaction was in an aborted state due to an earlier error and was rolled back by PostgreSQL instead of committed.',
            'TX_ABORTED_ROLLBACK',
            this.driverType
          )
        }
        return this.getTransactionState()
      } catch (err) {
        lease.release(true)
        throw err
      }
    })
  }

  async rollbackTransaction(): Promise<TransactionState> {
    this.assertNoCopyInProgress()
    return this.runExclusiveTxOp(async () => {
      if (this.isClosed) {
        throw new DatabaseDriverError('Session is closed', 'SESSION_CLOSED', this.driverType)
      }
      const lease = this.txLease
      if (lease === null) {
        throw new DatabaseDriverError('Cannot rollback: no active transaction', 'NO_ACTIVE_TX', this.driverType)
      }
      const client = lease.client
      const broken = this.txClientBroken
      this.clearPinnedTxClient()
      try {
        if (!broken) {
          await client.query('ROLLBACK')
        }
        lease.release(broken)
        return this.getTransactionState()
      } catch (err) {
        lease.release(true)
        throw err
      }
    })
  }
}

const AWS_IPV6_PREFIX_TO_REGION: ReadonlyArray<{ prefix: string; region: string }> = [
  { prefix: '2406:da18:', region: 'ap-southeast-1' },
  { prefix: '2406:da1c:', region: 'ap-northeast-1' },
  { prefix: '2406:da14:', region: 'ap-northeast-2' },
  { prefix: '2406:da1a:', region: 'ap-south-1' },
  { prefix: '2406:da12:', region: 'ap-southeast-2' },
  { prefix: '2600:1f18:', region: 'us-east-1' },
  { prefix: '2600:1f16:', region: 'us-east-2' },
  { prefix: '2600:1f14:', region: 'us-west-2' },
  { prefix: '2600:1f1c:', region: 'us-west-1' },
  { prefix: '2600:1f1d:', region: 'ca-central-1' },
  { prefix: '2600:1f1e:', region: 'sa-east-1' },
  { prefix: '2a05:d018:', region: 'eu-west-1' },
  { prefix: '2a05:d014:', region: 'eu-central-1' },
  { prefix: '2a05:d01c:', region: 'eu-west-2' },
  { prefix: '2a05:d012:', region: 'eu-west-3' },
  { prefix: '2a05:d016:', region: 'eu-north-1' },
  { prefix: '2a05:d01a:', region: 'eu-south-1' },
]

export function mapSupabaseIpv6ToRegion(ipv6Address: string): string {
  const lower = (ipv6Address || '').trim().toLowerCase()
  for (const item of AWS_IPV6_PREFIX_TO_REGION) {
    if (lower.startsWith(item.prefix)) {
      return item.region
    }
  }
  return 'ap-southeast-1'
}

function buildSupabasePoolerSslConfig(
  baseSsl: PoolConfig['ssl'],
  poolerHost: string,
  sslMode?: ConnectionProfile['sslMode']
): PoolConfig['ssl'] {
  if (!baseSsl || typeof baseSsl !== 'object') {
    return baseSsl
  }
  const cloned = { ...baseSsl, servername: poolerHost }
  if (sslMode === 'verify-ca') {
    cloned.checkServerIdentity = () => undefined
  } else if (cloned.rejectUnauthorized !== false) {
    cloned.checkServerIdentity = (_hostname: string, cert: tls.PeerCertificate) =>
      tls.checkServerIdentity(poolerHost, cert)
  } else {
    delete cloned.checkServerIdentity
  }
  return cloned
}

export async function resolveSupabasePoolerConfig(
  host: string,
  baseConfig: PoolConfig,
  sslMode?: ConnectionProfile['sslMode']
): Promise<PoolConfig> {
  const match = /^db\.([a-z0-9-]+)\.supabase\.co$/i.exec(host.trim())
  if (!match || !match[1]) {
    return baseConfig
  }
  const projectRef = match[1].toLowerCase()

  let region = 'ap-southeast-1'
  try {
    const ipv6List = await dns.promises.resolve6(host)
    if (Array.isArray(ipv6List) && ipv6List.length > 0 && ipv6List[0]) {
      region = mapSupabaseIpv6ToRegion(ipv6List[0])
    }
  } catch {
    // Keep default ap-southeast-1 fallback
  }

  const rawUser = baseConfig.user || 'postgres'
  const poolerUser = rawUser.includes('.') ? rawUser : `${rawUser}.${projectRef}`
  const candidateHosts = [
    `aws-0-${region}.pooler.supabase.com`,
    `aws-1-${region}.pooler.supabase.com`,
  ]

  const { Pool } = await loadPgVendor()
  for (const poolerHost of candidateHosts) {
    const candidateConfig: PoolConfig = {
      ...baseConfig,
      host: poolerHost,
      port: 5432,
      user: poolerUser,
      ssl: buildSupabasePoolerSslConfig(baseConfig.ssl, poolerHost, sslMode),
      connectionTimeoutMillis: 6000,
    }
    const probePool = new Pool(candidateConfig)
    attachPoolErrorHandler(probePool)
    try {
      const client = await probePool.connect()
      const errorGuard = attachClientErrorGuard(client)
      errorGuard.cleanup()
      client.release()
      await probePool.end().catch(() => {})
      return {
        ...candidateConfig,
        connectionTimeoutMillis: 10000,
      }
    } catch (err: unknown) {
      await probePool.end().catch(() => {})
      const pgCode = extractErrorCode(err)
      const msg = extractErrorMessage(err)
      // XX000 ("Tenant or user not found") or network/timeout errors mean we should probe the next pooler shard
      const isShardMissOrNetworkError =
        pgCode === 'XX000' ||
        /tenant.*not found/i.test(msg) ||
        /^(?:ENOTFOUND|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN)$/i.test(pgCode) ||
        /\b(?:timeout|ETIMEDOUT|ENOTFOUND|ECONNREFUSED)\b/i.test(msg)
      if (isShardMissOrNetworkError) {
        continue
      }
      // 28P01 (password auth failed) or 3D000 (database does not exist) means THIS pooler shard owns the project
      return {
        ...candidateConfig,
        connectionTimeoutMillis: 10000,
      }
    }
  }

  return {
    ...baseConfig,
    host: candidateHosts[0],
    port: 5432,
    user: poolerUser,
    ssl: buildSupabasePoolerSslConfig(baseConfig.ssl, candidateHosts[0], sslMode),
  }
}

export class PostgresDriver implements IDatabaseDriver {
  readonly type: PostgresEngineType

  constructor(type: PostgresEngineType = 'postgres') {
    this.type = type
  }

  async createSession(
    profile: ConnectionProfile,
    password?: string,
    extraSecrets?: DriverTlsOptions
  ): Promise<IDatabaseSession> {
    const effectiveDriver: PostgresEngineType =
      profile.driver === 'cockroachdb' ? 'cockroachdb' : this.type
    const isCockroach = effectiveDriver === 'cockroachdb'
    const host = (profile.host || 'localhost').trim()
    const tlsOverride = await resolveEffectiveTlsOptions(
      profile,
      extraSecrets,
      extraSecrets?.tlsServername
    )
    let sslConfig: PoolConfig['ssl']
    if (tlsOverride === false) {
      // Explicit sslMode: 'disable' — never fall back to auto-SSL
      sslConfig = undefined
    } else if (tlsOverride) {
      sslConfig = tlsOverride
    } else {
      const useSsl =
        profile.ssl !== undefined
          ? Boolean(profile.ssl)
          : isCockroach || isCloudDatabaseHost(extraSecrets?.tlsServername || host)
      sslConfig = useSsl ? buildDefaultTlsOptions(extraSecrets?.tlsServername) : undefined
    }

    const roValidation = validateReadOnlyProfileOptions({ ...profile, driver: effectiveDriver })
    if (!roValidation.ok) {
      throw new DatabaseDriverError(roValidation.message, 'READ_ONLY_CONFLICT', effectiveDriver)
    }

    if (
      hasPostgresControlChars(profile.options) ||
      hasPostgresControlChars(profile.user) ||
      hasPostgresControlChars(profile.database)
    ) {
      throw new DatabaseDriverError(
        'PostgreSQL connection options, user, and database must not contain NUL or control characters.',
        'INVALID_CONNECTION_PARAMS',
        effectiveDriver
      )
    }

    const rawOptions =
      typeof profile.options === 'string' && profile.options.trim().length > 0
        ? profile.options.trim()
        : undefined
    const effectiveOptions = profile.readOnly
      ? `${rawOptions ? `${rawOptions} ` : ''}-c default_transaction_read_only=on`
      : rawOptions

    const baseConfig: PoolConfig = {
      host,
      port: profile.port || (isCockroach ? 26257 : 5432),
      database: profile.database || (isCockroach ? 'defaultdb' : 'postgres'),
      user: profile.user,
      password,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: sslConfig,
      stream: createPostgresHappyEyeballsSocket,
      ...(effectiveOptions ? { options: effectiveOptions } : {}),
    }

    const { Pool } = await loadPgVendor()
    const pool = new Pool(baseConfig)
    attachPoolErrorHandler(pool)
    return new PostgresSession(pool, { ...profile, driver: effectiveDriver }, baseConfig)
  }

  async testConnection(
    profile: ConnectionProfile,
    password?: string,
    extraSecrets?: DriverTlsOptions
  ): Promise<{ ok: boolean; message?: string }> {
    return runDriverConnectionTest(
      () => this.createSession(profile, password, extraSecrets),
      (err) => formatPostgresError(err, this.type, profile)
    )
  }
}
