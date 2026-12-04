import { lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { constants, DatabaseSync, type StatementSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { parentPort, workerData } from 'node:worker_threads'
import type { McpSqliteThreadInput, McpSqliteThreadMessage } from './sqlite-executor'

const MAX_SQLITE_ROW_BYTES = 256 * 1024
const MAX_RESPONSE_BYTES = 512 * 1024
const MAX_CELL_BYTES = 64 * 1024
const SQLITE_LOCK_WAIT_MS = 250

function truncateUtf8Bytes(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text
  const buf = Buffer.from(text, 'utf8')
  let end = Math.min(maxBytes, buf.byteLength)
  while (end > 0 && (buf[end] & 0xc0) === 0x80) {
    end -= 1
  }
  return buf.subarray(0, end).toString('utf8')
}

class SqliteTargetError extends Error {}
class SqliteCancelledError extends Error {}

const MAIN_TABLES = "schema = 'main' AND type IN ('table', 'view', 'virtual') AND substr(lower(name), 1, 7) <> 'sqlite_' AND length(CAST(name AS BLOB)) <= 256"

function targetTable(db: DatabaseSync, table: string): string {
  const row = db.prepare(
    "SELECT name FROM pragma_table_list() WHERE " + MAIN_TABLES + " AND name = ? COLLATE NOCASE LIMIT 1"
  ).get(table)
  if (typeof row?.name !== 'string') throw new SqliteTargetError()
  return row.name
}

function safeCell(cell: unknown, state?: { truncated: boolean }): string | number | null {
  if (typeof cell === 'bigint') {
    const number = Number(cell)
    return Number.isSafeInteger(number) ? number : cell.toString()
  }
  if (cell instanceof Uint8Array) {
    if (cell.byteLength > MAX_CELL_BYTES && state) state.truncated = true
    return '\\x' + Buffer.from(cell.subarray(0, MAX_CELL_BYTES)).toString('hex')
  }
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null
  if (typeof cell === 'string') {
    const clipped = truncateUtf8Bytes(cell, MAX_CELL_BYTES)
    if (clipped.length < cell.length && state) state.truncated = true
    return clipped
  }
  return null
}

function buildPage<T>(items: T[], limit: number): { items: T[]; hasMore: boolean } {
  return items.length > limit ? { items: items.slice(0, limit), hasMore: true } : { items, hasMore: false }
}

function listMainTables(db: DatabaseSync, offset: number, limit: number, types?: readonly string[]) {
  const tables = !types || types.includes('table')
  const views = !types || types.includes('view')
  const triggers = !types || types.includes('trigger')
  const rows = db.prepare(
    "SELECT name, type FROM pragma_table_list() WHERE " + MAIN_TABLES +
    " AND ((type <> 'view' AND ?) OR (type = 'view' AND ?))" +
    " UNION ALL SELECT name, type FROM sqlite_schema WHERE type = 'trigger' AND ? ORDER BY name LIMIT ? OFFSET ?"
  ).all(Number(tables), Number(views), Number(triggers), limit + 1, offset)
  const items = rows.flatMap(({ name, type }) => typeof name === 'string'
    ? [{ name, schema: 'main', kind: type === 'virtual' ? 'table' : type }] : [])
  return buildPage(items, limit)
}

function describeTable(db: DatabaseSync, table: string, offset: number, limit: number) {
  const name = targetTable(db, table)
  // A rowid alias has no separate PK index. Legacy indexed PRIMARY KEY columns can hold NULL.
  const hasPrimaryKeyIndex = db.prepare(
    "SELECT 1 FROM pragma_index_list(?, ?) WHERE origin = 'pk' LIMIT 1"
  ).get(name, 'main') !== undefined
  const rows = db.prepare(
    'SELECT name, substr(type, 1, 128) AS type, "notnull", pk FROM pragma_table_xinfo(?, ?) ' +
    'WHERE hidden <> 1 AND length(CAST(name AS BLOB)) <= 256 ORDER BY cid LIMIT ? OFFSET ?'
  ).all(name, 'main', limit + 1, offset)
  const items = rows.flatMap((row) => {
    if (typeof row.name !== 'string') return []
    const primaryKeyPosition = Number(row.pk)
    const type = typeof row.type === 'string' ? row.type : ''
    const rowidAlias = !hasPrimaryKeyIndex && primaryKeyPosition === 1 && type.toUpperCase() === 'INTEGER'
    return [{
      name: row.name,
      type,
      nullable: row.notnull === 0 && !rowidAlias,
      primaryKeyPosition,
    }]
  })
  return buildPage(items, limit)
}

function openSavedFile(filePath: string, writable: boolean): DatabaseSync {
  const absolute = resolve(filePath)
  const real = realpathSync.native(absolute)
  const equivalent = process.platform === 'win32' ? real.toLowerCase() === absolute.toLowerCase() : real === absolute
  if (!equivalent || !lstatSync(absolute).isFile()) throw new SqliteTargetError()

  const url = pathToFileURL(real)
  if (url.hostname) throw new SqliteTargetError()
  url.searchParams.set('mode', writable ? 'rw' : 'ro')
  const db = new DatabaseSync(url.href, {
    readOnly: !writable,
    defensive: true,
    allowExtension: false,
    enableDoubleQuotedStringLiterals: false,
    enableForeignKeyConstraints: true,
    timeout: SQLITE_LOCK_WAIT_MS,
    limits: {
      attach: 0,
      length: MAX_SQLITE_ROW_BYTES,
      sqlLength: 100 * 1024,
      column: 100,
      exprDepth: 50,
      vdbeOp: 20000,
      variableNumber: 80,
    },
  })
  try {
    db.enableDefensive(true)
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA temp_store = MEMORY')
    if (!writable) db.exec('PRAGMA query_only = ON')
    const statement = db.prepare('SELECT 1')
    const actual = db.location('main')
    const locationMatches = process.platform === 'win32' ? actual?.toLowerCase() === real.toLowerCase() : actual === real
    if (!locationMatches || !db.limits || db.limits.attach !== 0 || statement.sourceSQL !== 'SELECT 1') {
      throw new SqliteTargetError()
    }
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

function readRows(statement: StatementSync, limit: number) {
  statement.setReadBigInts(true)
  statement.setReturnArrays(true)
  const columns = statement.columns().map((column) => column.name)
  const rows: (string | number | null)[][] = []
  let bytes = Buffer.byteLength(JSON.stringify(columns), 'utf8')
  let truncated = false
  const cellState = { truncated: false }
  for (const rawRow of statement.iterate()) {
    if (rows.length >= limit) {
      truncated = true
      break
    }
    if (!Array.isArray(rawRow)) throw new SqliteTargetError()
    const row = rawRow.map((cell) => safeCell(cell, cellState))
    bytes += Buffer.byteLength(JSON.stringify(row), 'utf8') + 1
    if (bytes > MAX_RESPONSE_BYTES) {
      truncated = true
      break
    }
    rows.push(row)
  }
  return { columns, rows, rowCount: rows.length, truncated: truncated || cellState.truncated }
}

function enterPhase(input: McpSqliteThreadInput, phaseFlag: number): boolean {
  const flags = Atomics.load(input.flags, 0)
  return (flags & input.cancelledFlag) === 0 &&
    Atomics.compareExchange(input.flags, 0, flags, flags | phaseFlag) === flags
}

const SAFE_PRAGMAS = new Set(['table_info', 'table_xinfo', 'table_list', 'index_list', 'index_info',
  'index_xinfo', 'foreign_key_list', 'database_list', 'collation_list'])
const BLOCKED_FUNCTIONS = new Set(['load_extension', 'fts3_tokenizer', 'edit', 'readfile', 'writefile'])
const READ_ACTIONS = new Set<number>([constants.SQLITE_SELECT, constants.SQLITE_READ, constants.SQLITE_RECURSIVE])
const WRITE_ACTIONS = new Set<number>([
  constants.SQLITE_INSERT, constants.SQLITE_UPDATE, constants.SQLITE_DELETE,
  constants.SQLITE_CREATE_TABLE, constants.SQLITE_CREATE_VIEW, constants.SQLITE_CREATE_INDEX,
  constants.SQLITE_DROP_TABLE, constants.SQLITE_DROP_VIEW, constants.SQLITE_DROP_INDEX, constants.SQLITE_ALTER_TABLE,
  constants.SQLITE_CREATE_TRIGGER, constants.SQLITE_DROP_TRIGGER,
])

function safeSqlStatement(db: DatabaseSync, input: McpSqliteThreadInput) {
  if (!input.sql) throw new SqliteTargetError('Missing SQLite statement')
  db.setAuthorizer((action, name, argument, schema) => {
    if (action === constants.SQLITE_FUNCTION) {
      return BLOCKED_FUNCTIONS.has(argument?.toLowerCase() ?? '') ? constants.SQLITE_DENY : constants.SQLITE_OK
    }
    if (action === constants.SQLITE_PRAGMA) {
      return SAFE_PRAGMAS.has(name?.toLowerCase() ?? '') && (schema === null || schema === 'main')
        ? constants.SQLITE_OK : constants.SQLITE_DENY
    }
    if (READ_ACTIONS.has(action) || input.writable && WRITE_ACTIONS.has(action) &&
      (schema === null || schema === 'main')) return constants.SQLITE_OK
    return constants.SQLITE_DENY
  })
  try {
    const statement = db.prepare(input.sql)
    if (statement.sourceSQL.trim() !== input.sql.trim()) throw new SqliteTargetError('Only one SQLite statement is allowed')
    if ((Atomics.load(input.flags, 0) & input.cancelledFlag) !== 0) throw new SqliteCancelledError()
    if (!input.writable) return readRows(statement, input.limit)
    if (!statement.columns().length) return { affectedRows: Number(statement.run().changes) }
    const { columns, rows, truncated } = readRows(statement, input.limit)
    const affectedRows = Number(db.prepare('SELECT changes() AS count').get()?.count ?? 0)
    return { affectedRows, ...(rows.length ? { columns, rows, truncated } : {}) }
  } finally {
    db.setAuthorizer(null)
  }
}

function executeRequest(db: DatabaseSync, input: McpSqliteThreadInput): unknown {
  const request = input.request
  switch (request.kind) {
    case 'databases': return { databases: ['main'] }
    case 'schemas': return { items: input.offset === 0 ? [{ name: 'main' }] : [], hasMore: false }
    case 'objects': return listMainTables(db, input.offset, input.limit, request.types)
    case 'describe': return describeTable(db, request.table, input.offset, input.limit)
    case 'ddl': {
      const row = db.prepare('SELECT sql FROM sqlite_schema WHERE name = ? COLLATE NOCASE AND type = ? LIMIT 1')
        .get(request.name, request.objectType ?? 'table')
      if (typeof row?.sql !== 'string') throw new SqliteTargetError('No definition found for this object')
      return { ddl: row.sql }
    }
    case 'readSql':
    case 'writeSql':
    case 'explain': return safeSqlStatement(db, input)
  }
}

function main(input: McpSqliteThreadInput): void {
  const port = parentPort
  if (!port) return
  const db = openSavedFile(input.filePath, input.writable)
  let phase: 'ready' | 'staged' | 'closed' = 'ready'
  let result: unknown

  const finish = (message: McpSqliteThreadMessage) => {
    phase = 'closed'
    try {
      db.close()
      port.postMessage(message)
    } finally {
      port.close()
    }
  }

  const run = () => {
    if (Atomics.load(input.flags, 0) & input.cancelledFlag) {
      finish({ phase: 'error', code: 'cancelled' })
      return
    }
    db.exec(input.writable ? 'BEGIN IMMEDIATE' : 'BEGIN')
    result = executeRequest(db, input)
    if (input.writable) {
      phase = 'staged'
      port.postMessage({ phase: 'staged' })
      return
    }
    db.exec('ROLLBACK')
    finish({ phase: 'complete', result })
  }

  const commit = () => {
    if (!enterPhase(input, input.commitStartedFlag)) {
      db.exec('ROLLBACK')
      finish({ phase: 'error', code: 'cancelled' })
      return
    }
    db.exec('COMMIT')
    finish({ phase: 'complete', result })
  }

  port.on('message', (action: unknown) => {
    try {
      if (action === 'run' && phase === 'ready') run()
      else if (action === 'commit' && phase === 'staged') commit()
    } catch (error) {
      const committedPossibly = (Atomics.load(input.flags, 0) & input.commitStartedFlag) !== 0
      const activeTransaction = db.isTransaction
      if (activeTransaction) db.exec('ROLLBACK')
      finish({
        phase: 'error',
        code: committedPossibly && !activeTransaction ? 'commit_outcome_unknown'
          : error instanceof SqliteCancelledError ? 'cancelled'
          : error instanceof SqliteTargetError ? 'invalid_target' : 'execution_failed',
        message: error instanceof Error ? error.message : undefined,
      })
    }
  })
  port.postMessage({ phase: 'ready' })
}

try {
  main(workerData)
} catch (error) {
  parentPort?.postMessage({
    phase: 'error',
    code: error instanceof SqliteCancelledError ? 'cancelled'
          : error instanceof SqliteTargetError ? 'invalid_target' : 'execution_failed',
    message: error instanceof Error ? error.message : undefined,
  })
  parentPort?.close()
}
