import { boundSqliteSelect, type IDatabaseSession, type McpDriverSqlResult } from '../../drivers/common/driver'
import { scrubDriverErrorText } from '../../drivers/common/sql-credentials'
import { ClickHouseSession } from '../../drivers/clickhouse/driver'
import { D1Session, isD1DatabaseUuid } from '../../drivers/d1/driver'
import { LibsqlSession } from '../../drivers/libsql/driver'
import { MssqlSession } from '../../drivers/mssql/driver'
import { MysqlSession } from '../../drivers/mysql/driver'
import { OracleSession } from '../../drivers/oracle/driver'
import { PostgresSession } from '../../drivers/postgres/driver'
import type { ConnectionProfile } from '../../protocol'
import type { McpAccessLease } from './access'
import { formatMcpSqlResult, mcpCatalogPage, mcpJsonValue } from './result'
import { gateReadSql, gateWriteSql, type McpSqlDialect } from './statement-gate'
import type { McpDatabaseOperation } from './tools'
import { McpToolError } from './transport'

type SqlRequest = Exclude<McpDatabaseOperation, { kind: 'nosql' }>
type StatementRequest = Extract<SqlRequest, { kind: 'readSql' | 'writeSql' | 'explain' }>
type CatalogRequest = Extract<SqlRequest, { kind: 'schemas' | 'objects' | 'describe' | 'ddl' }>
type NetworkDialect = Exclude<McpSqlDialect, 'sqlite'>

const DATABASE_QUERIES = {
  postgres: 'SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn ORDER BY datname',
  cockroachdb: 'SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn ORDER BY datname',
  mysql: 'SHOW DATABASES',
  mariadb: 'SHOW DATABASES',
  mssql: 'SELECT name FROM sys.databases WHERE state = 0 ORDER BY name',
  oracle: 'SELECT name FROM v$pdbs ORDER BY name',
  clickhouse: 'SELECT name FROM system.databases ORDER BY name',
  d1: '',
  libsql: '',
}

function isNetworkDialect(driver: string): driver is NetworkDialect {
  return Object.hasOwn(DATABASE_QUERIES, driver)
}

function verifiedHttps(profile: ConnectionProfile): boolean {
  return profile.ssl !== false && profile.sslRejectUnauthorized !== false &&
    profile.sslMode !== 'disable' && profile.sslMode !== 'require' && profile.sslMode !== 'verify-ca' && !profile.tlsServername
}

function d1Locator(profile: ConnectionProfile): boolean {
  if (!profile.hasAuthToken || !verifiedHttps(profile) || profile.sslCertPath || profile.sslKeyPath ||
    profile.hasSslKeyPassphrase) return false
  const identifier = /^[A-Za-z0-9_-]{1,128}$/
  if (!profile.url) return identifier.test(profile.d1AccountId ?? '') && isD1DatabaseUuid(profile.d1DatabaseId ?? '')
  try {
    const url = new URL(profile.url)
    const local = url.hostname === '127.0.0.1' && Boolean(profile.sslCaPath?.trim())
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      (!local && (url.hostname !== 'api.cloudflare.com' || url.port))) return false
    const match = /^\/client\/v4\/accounts\/([A-Za-z0-9_-]{1,128})\/d1\/database\/([A-Za-z0-9_-]{1,128})(\/query)?$/.exec(url.pathname)
    return Boolean(match && (!local || match[3]) &&
      isD1DatabaseUuid(match[2]) &&
      (!profile.d1AccountId || profile.d1AccountId === match[1]) &&
      (!profile.d1DatabaseId || profile.d1DatabaseId === match[2]))
  } catch {
    return false
  }
}

function libsqlLocator(profile: ConnectionProfile): boolean {
  const protocol = profile.ssl === false || profile.sslMode === 'disable' ? 'http://' : 'https://'
  const host = profile.host ? profile.host + (profile.port ? ':' + profile.port : '') : undefined
  const locator = profile.url?.trim() || host
  if (!locator || profile.sslRejectUnauthorized === false) return false
  try {
    const value = locator.replace(/^libsql:\/\//i, protocol)
    const url = new URL(value.includes('://') ? value : protocol + value)
    if (url.username || url.password || url.search || url.hash || !['/', '/v2/pipeline'].includes(url.pathname)) return false
    if (url.hostname === '127.0.0.1') return url.protocol === 'http:' || url.protocol === 'https:'
    return url.protocol === 'https:' && !url.port && /^[a-z0-9-]+(?:\.[a-z0-9-]+)?\.turso\.io$/i.test(url.hostname) &&
      Boolean(profile.hasAuthToken) && verifiedHttps(profile) && !profile.sslCaPath &&
      !profile.sslCertPath && !profile.sslKeyPath && !profile.hasSslKeyPassphrase
  } catch {
    return false
  }
}

export function canUseMcpSqlProfile(profile: ConnectionProfile): boolean {
  if (!isNetworkDialect(profile.driver) || profile.sshEnabled || profile.workspaceScope || profile.options?.trim()) return false
  if (profile.driver === 'd1') return d1Locator(profile)
  if (profile.driver === 'libsql') return libsqlLocator(profile)
  const validPort = profile.port === undefined || Number.isSafeInteger(profile.port) && profile.port >= 1 && profile.port <= 65_535
  return validPort && Boolean(profile.database.trim() || profile.driver === 'clickhouse') &&
    (profile.host === undefined || Boolean(profile.host.trim()))
}

function crossDatabase(dialect: NetworkDialect): boolean {
  return dialect === 'mysql' || dialect === 'mariadb' || dialect === 'clickhouse' || dialect === 'mssql'
}

function statementRequest(request: SqlRequest): request is StatementRequest {
  return request.kind === 'readSql' || request.kind === 'writeSql' || request.kind === 'explain'
}

function checkedStatement(dialect: NetworkDialect, request: StatementRequest) {
  const checked = request.kind === 'writeSql' ? gateWriteSql(request.sql, dialect) : gateReadSql(request.sql, dialect)
  if (!checked.ok) throw new McpToolError(checked.code, checked.reason)
  if (request.kind === 'explain' && 'statementKind' in checked && checked.statementKind === 'EXPLAIN') {
    throw new McpToolError('INVALID_SQL', 'Provide the SQL statement to explain')
  }
  return checked.sql
}

export function validateMcpSqlRequest(profile: ConnectionProfile, request: SqlRequest) {
  const dialect = profile.driver
  if (!isNetworkDialect(dialect)) throw new McpToolError('unsupported_engine')
  if (request.kind === 'writeSql' && profile.readOnly) throw new McpToolError('write_unsupported')
  if ('database' in request && request.database !== undefined) {
    if (!request.database.trim() || /[\x00-\x1f\x7f]/.test(request.database)) throw new McpToolError('INVALID_PARAMS')
    const allowedSingleDb =
      dialect === 'd1'
        ? [profile.database, profile.d1DatabaseId, ...(profile.database || profile.d1DatabaseId ? [] : ['default'])].filter(Boolean)
        : dialect === 'libsql'
          ? [profile.database.trim() || 'main']
          : [profile.database]
    if (!crossDatabase(dialect) && !allowedSingleDb.includes(request.database)) {
      throw new McpToolError('INVALID_PARAMS', 'Select the connection database for this adapter')
    }
  }
  if ('limit' in request && (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 50 ||
    !Number.isSafeInteger(request.offset) || request.offset < 0)) throw new McpToolError('INVALID_PARAMS')
  if (request.kind === 'readSql' && (!Number.isSafeInteger(request.maxRows) || request.maxRows < 1 || request.maxRows > 1000)) {
    throw new McpToolError('INVALID_PARAMS', 'Invalid SQL row limit')
  }
  if ('timeoutMs' in request && request.timeoutMs !== undefined &&
    (!Number.isSafeInteger(request.timeoutMs) || request.timeoutMs < 1 || request.timeoutMs > 60_000)) {
    throw new McpToolError('INVALID_PARAMS', 'Invalid SQL timeout')
  }
  if (dialect === 'clickhouse' && (('database' in request && request.database?.includes('\\')) ||
    ('schema' in request && request.schema?.includes('\\')) ||
    (request.kind === 'ddl' && request.name.includes('\\')) ||
    (request.kind === 'describe' && request.table.includes('\\')))) {
    throw new McpToolError('INVALID_PARAMS', 'Unsupported ClickHouse identifier quoting')
  }
  return statementRequest(request) ? checkedStatement(dialect, request) : undefined
}

function readD1Rows(rows: Record<string, unknown>[]): McpDriverSqlResult {
  const columns = Object.keys(rows[0] ?? {})
  return { columns, rows: rows.map((row) => columns.map((key) => row[key])) }
}

async function runStatement(
  session: IDatabaseSession, sql: string, write: boolean, maxRows: number,
  signal: AbortSignal, assertCurrent: () => void, onDispatch: () => void,
  database?: string, timeoutMs = 5000, allowPlainTextExplain = false,
): Promise<McpDriverSqlResult> {
  const rowLimit = write ? undefined : maxRows + 1
  assertCurrent()
  if (session instanceof PostgresSession) {
    return session.withMcpClient(signal, async (client) => {
      assertCurrent()
      await client.query(write ? 'BEGIN' : 'BEGIN TRANSACTION READ ONLY')
      try {
        await client.query('SET LOCAL statement_timeout = ' + timeoutMs)
        onDispatch()
        const result = await session.executeMcpStatement(client, sql, rowLimit)
        if (write) {
          assertCurrent()
          await client.query('COMMIT')
        }
        return result
      } finally {
        if (!signal.aborted) await client.query('ROLLBACK').catch(() => {})
      }
    })
  }
  if (session instanceof MysqlSession) {
    return session.withMcpConnection(signal, assertCurrent, (connection) =>
      connection.statement(sql, rowLimit, onDispatch), { readOnly: !write, database, timeoutMs })
  }
  if (session instanceof MssqlSession) {
    return session.withMcpTransaction(signal, assertCurrent, (execute) =>
      execute(sql, undefined, onDispatch), { readOnly: !write, maxRows: rowLimit, database, timeoutMs })
  }
  if (session instanceof OracleSession) {
    return session.withMcpTransaction(signal, assertCurrent, (execute) => {
      onDispatch()
      return execute(sql, undefined, rowLimit, !write)
    }, { readOnly: !write, timeoutMs })
  }
  if (session instanceof ClickHouseSession) {
    return session.executeMcpSql(sql, maxRows, signal, assertCurrent,
      { mode: write ? 'write' : 'read', database, timeoutMs, allowPlainTextExplain, onDispatch })
  }
  if (session instanceof LibsqlSession) {
    return session.executeMcpSql(sql, signal, assertCurrent,
      { mode: write ? 'write' : 'read', maxRows, timeoutMs, onDispatch })
  }
  if (session instanceof D1Session) {
    const result = await session.executeMcpQuery(write ? sql : boundSqliteSelect(sql, maxRows + 1), [], signal, assertCurrent,
      write ? { mutation: true, timeoutMs, onDispatch } : { timeoutMs, onDispatch })
    return { ...readD1Rows(result.rows), affectedRows: result.changes }
  }
  throw new McpToolError('unsupported_engine')
}

function sqlLiteral(value: string): string {
  return "'" + value.replaceAll("'", "''") + "'"
}

async function sqliteCatalog(
  request: CatalogRequest, run: (sql: string) => Promise<McpDriverSqlResult>,
) {
  if ('schema' in request && request.schema !== undefined && request.schema.toLowerCase() !== 'main') {
    throw new McpToolError('INVALID_PARAMS', 'Select the main schema for this adapter')
  }
  if (request.kind === 'schemas') return mcpCatalogPage([{ name: 'main' }], request.offset, request.limit)
  if (request.kind === 'ddl') {
    const result = await run('SELECT sql FROM sqlite_schema WHERE name = ' + sqlLiteral(request.name) +
      ' COLLATE NOCASE AND type = ' + sqlLiteral(request.objectType ?? 'table') + ' LIMIT 1')
    const ddl = result.rows[0]?.[0]
    if (typeof ddl !== 'string') throw new McpToolError('NOT_FOUND', 'No definition found for this object')
    return { ddl: scrubDriverErrorText(ddl) }
  }
  if (request.kind === 'objects') {
    const types = (request.types ?? ['table', 'view', 'trigger']).map(sqlLiteral)
    if (!types.length) return { items: [], hasMore: false }
    const rows = await run("SELECT name, type FROM sqlite_schema WHERE type IN (" +
      types.join(', ') + ") AND substr(lower(name), 1, 7) <> 'sqlite_' ORDER BY name LIMIT " +
      (request.limit + 1) + ' OFFSET ' + request.offset)
    return mcpCatalogPage(rows.rows.map(([name, kind]) => ({ name, kind })), 0, request.limit)
  }
  if (request.objectType !== undefined && request.objectType !== 'table' && request.objectType !== 'view') {
    throw new McpToolError('UNSUPPORTED_TOOL', 'This object does not expose column metadata')
  }
  const rows = await run('SELECT name, type, "notnull", pk FROM pragma_table_xinfo(' + sqlLiteral(request.table) +
    ', \'main\') WHERE hidden <> 1 ORDER BY cid LIMIT ' + (request.limit + 1) + ' OFFSET ' + request.offset)
  return mcpCatalogPage(rows.rows.map(([name, type, notnull, pk]) => ({
    name, type: typeof type === 'string' ? type : '', nullable: notnull === 0, primaryKeyPosition: pk,
  })), 0, request.limit)
}

async function raceCatalogWithSignal<T>(
  task: Promise<T>,
  signal: AbortSignal,
  session: IDatabaseSession,
): Promise<T> {
  signal.throwIfAborted()
  let onAbort: (() => void) | undefined
  const abortRace = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      void session.cancelQuery?.('mcp_catalog').catch(() => {})
      reject(signal.reason ?? new Error('MCP catalog operation aborted'))
    }
    if (signal.aborted) {
      onAbort()
    } else {
      signal.addEventListener('abort', onAbort, { once: true })
    }
  })
  task.catch(() => {})
  try {
    const result = await Promise.race([task, abortRace])
    signal.throwIfAborted()
    return result
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort)
  }
}

async function catalog(session: IDatabaseSession, profile: ConnectionProfile, request: CatalogRequest) {
  const singleSchema = profile.driver === 'mysql' || profile.driver === 'mariadb' || profile.driver === 'clickhouse'
  const rawSchema = singleSchema ? request.database ?? ('schema' in request ? request.schema : undefined) ?? profile.database
    : 'schema' in request ? request.schema : undefined
  const trimmedSchema = rawSchema?.trim()
  const schema = profile.driver === 'clickhouse' && !trimmedSchema ? 'default' : trimmedSchema
  const fallbackDatabase = profile.database.trim() || (profile.driver === 'clickhouse' ? 'default' : '')
  if (request.kind === 'schemas') {
    const names = singleSchema && schema ? [schema] :
      session.listSchemas ? (await session.listSchemas()).schemas : [fallbackDatabase].filter(Boolean)
    return mcpCatalogPage(names.map((name) => ({ name })), request.offset, request.limit)
  }
  if (request.kind === 'objects') {
    const items = await session.listObjects(schema)
    const types = request.types
    return mcpCatalogPage(types ? items.filter(({ kind }) => types.includes(kind)) : items, request.offset, request.limit)
  }
  if (request.kind === 'describe') {
    if (request.objectType !== undefined && !['table', 'view', 'materialized_view'].includes(request.objectType)) {
      throw new McpToolError('UNSUPPORTED_TOOL', 'This object does not expose column metadata')
    }
    const details = await session.getTableDetails(request.table, schema)
    return mcpCatalogPage(details.columns.map(({ name, type, nullable, isPrimaryKey }) =>
      ({ name, type, nullable, primaryKey: isPrimaryKey })), request.offset, request.limit)
  }
  if (!session.getObjectDdl && request.objectType !== undefined && request.objectType !== 'table') {
    throw new McpToolError('UNSUPPORTED_TOOL', 'This adapter does not provide DDL for this object type')
  }
  const ddl = session.getObjectDdl
    ? await session.getObjectDdl(request.name, request.objectType ?? 'table', schema)
    : await session.getDdl(request.name, schema)
  return { ddl: scrubDriverErrorText(ddl) }
}

function explainStatement(dialect: NetworkDialect, sql: string, analyze: boolean): string {
  if (analyze) {
    if (dialect === 'postgres' || dialect === 'cockroachdb' || dialect === 'mysql') return 'EXPLAIN ANALYZE\n' + sql
    if (dialect === 'mariadb') return 'ANALYZE FORMAT=JSON\n' + sql
    throw new McpToolError('UNSUPPORTED_TOOL', 'This adapter does not support EXPLAIN ANALYZE')
  }
  return (dialect === 'libsql' || dialect === 'd1' ? 'EXPLAIN QUERY PLAN\n' : 'EXPLAIN\n') + sql
}

export async function executeMcpSqlDatabase(
  session: IDatabaseSession, profile: ConnectionProfile, request: SqlRequest, lease: McpAccessLease, signal: AbortSignal,
) {
  const dialect = profile.driver
  if (!isNetworkDialect(dialect) || session.driverType !== dialect) throw new McpToolError('unsupported_engine')
  const sql = validateMcpSqlRequest(profile, request)
  const assertCurrent = () => {
    signal.throwIfAborted()
    lease.assertCurrent()
  }
  const database = 'database' in request ? request.database : undefined
  const markDispatched = (write: boolean) => {
    assertCurrent()
    if (write || !lease.isDispatched()) lease.consumeForDispatch()
  }
  const run = (text: string, maxRows = 1000) =>
    runStatement(session, text, false, maxRows, signal, assertCurrent, () => markDispatched(false), database)
  assertCurrent()
  if (request.kind === 'databases') {
    if (dialect === 'libsql') {
      markDispatched(false)
      return { databases: [profile.database.trim() || 'main'] }
    }
    if (dialect === 'd1') {
      markDispatched(false)
      return { databases: [profile.d1DatabaseId || profile.database || 'default'] }
    }
    const names = async (query: string) => (await run(query)).rows.slice(0, 1000)
      .flatMap(([name]) => typeof name === 'string' && name ? [name] : [])
    if (dialect !== 'oracle') return { databases: await names(DATABASE_QUERIES[dialect]) }
    const pdbs = await names(DATABASE_QUERIES.oracle).catch(() => { assertCurrent(); return [] })
    if (pdbs.length) return { databases: pdbs }
    const current = await names("SELECT SYS_CONTEXT('USERENV', 'CON_NAME') AS name FROM dual")
      .catch(() => { assertCurrent(); return [] })
    return { databases: current.length ? current : [profile.database] }
  }

  if (request.kind === 'schemas' || request.kind === 'objects' || request.kind === 'describe' || request.kind === 'ddl') {
    // D1 editor catalog methods can resolve database names using a separate GET.
    if (dialect === 'd1' || dialect === 'libsql') return sqliteCatalog(request, (query) => run(query, 51))
    if (session instanceof MssqlSession && database && database !== profile.database) {
      return session.withMcpTransaction(signal, assertCurrent, () => {
        markDispatched(false)
        return raceCatalogWithSignal(catalog(session, profile, request), signal, session)
      }, { readOnly: true, database, catalog: true })
    }
    if (session instanceof ClickHouseSession) {
      return session.withMcpCatalogRead(signal, () => {
        markDispatched(false)
        return raceCatalogWithSignal(catalog(session, profile, request), signal, session)
      })
    }
    markDispatched(false)
    return raceCatalogWithSignal(catalog(session, profile, request), signal, session)
  }
  if (sql === undefined) throw new McpToolError('INVALID_SQL')
  const explainTimeout = 'timeoutMs' in request && typeof request.timeoutMs === 'number' ? request.timeoutMs : 5000
  if (request.kind === 'explain') {
    const text = explainStatement(dialect, sql, request.analyze)
    if (session instanceof MssqlSession) {
      const plan = await session.withMcpTransaction(signal, assertCurrent, (execute) =>
        execute(sql, undefined, () => markDispatched(false)),
        { readOnly: true, database, explain: true, timeoutMs: explainTimeout })
      return formatMcpSqlResult(plan, 100)
    }
    if (session instanceof OracleSession) {
      const plan = await session.executeMcpExplain(sql, signal, assertCurrent, explainTimeout, () => markDispatched(false))
      return mcpJsonValue(plan)
    }
    const planResult = await runStatement(
      session, text, false, 100, signal, assertCurrent, () => markDispatched(false), database, explainTimeout, dialect === 'clickhouse'
    )
    return formatMcpSqlResult(planResult, 100)
  }
  if (request.kind === 'readSql') {
    const result = await runStatement(
      session, sql, false, request.maxRows, signal, assertCurrent, () => markDispatched(false), database, request.timeoutMs
    )
    return formatMcpSqlResult(result, request.maxRows)
  }
  const result = await runStatement(
    session, sql, true, 100, signal, assertCurrent, () => markDispatched(true), database, request.timeoutMs
  )
  const affectedRows = result.affectedRows
  if (affectedRows === undefined || !Number.isSafeInteger(affectedRows) || affectedRows < 0) {
    throw new McpToolError('commit_outcome_unknown', 'The database did not report a valid affected row count')
  }
  const { columns, rows, truncated } = formatMcpSqlResult(result, 100)
  return { affectedRows, ...(rows.length ? { columns, rows, truncated } : {}) }
}
