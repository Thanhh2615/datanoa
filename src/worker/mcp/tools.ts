import { randomUUID } from 'node:crypto'
import type { ConnectionProfile, SchemaObjectKind } from '../../protocol'
import { buildBrowseTableQuery, buildCountRowsQuery, type McpBrowseOrder } from './browse-builder'
import { McpNoSqlError, validateMcpNoSql, type McpNoSqlOperation } from './nosql-executor'
import { gateReadSql, gateWriteSql, type McpSqlDialect } from './statement-gate'
import { McpToolError, type McpTool } from './transport'

type CatalogPage = (
  | { kind: 'schemas'; offset: number; limit: number }
  | { kind: 'objects'; schema: string; types?: SchemaObjectKind[]; offset: number; limit: number }
  | { kind: 'describe'; schema: string; table: string; objectType?: SchemaObjectKind; offset: number; limit: number }
) & { database?: string }

export type McpDatabaseOperation =
  | CatalogPage
  | { kind: 'databases' }
  | { kind: 'ddl'; database?: string; schema?: string; name: string; objectType?: SchemaObjectKind }
  | { kind: 'explain'; database?: string; sql: string; analyze: boolean }
  | { kind: 'readSql'; database?: string; sql: string; maxRows: number; timeoutMs?: number }
  | { kind: 'writeSql'; database?: string; sql: string; timeoutMs?: number }
  | { kind: 'nosql'; operation: McpNoSqlOperation }

interface ToolOperation {
  operation: McpDatabaseOperation
  preview: string
  mode: 'read' | 'write'
  destructive?: boolean
}

const CURSOR_LIMIT = 128
const CURSOR_TTL_MS = 300_000
const PAGE_DEFAULT = 20
const PAGE_MAX = 50
const MAX_METADATA_LENGTH = 256
const MAX_SQL_BYTES = 100 * 1024
const MAX_TIMEOUT_MS = 60_000
const BROWSE_MAX_ROWS = 1000
const ID = /^[A-Za-z0-9_-]{1,128}$/
const METADATA_NAME = /^[^\u0000-\u001f\u007f]{1,256}$/u
const OBJECT_TYPES = ['table', 'view', 'materialized_view', 'function', 'procedure', 'trigger', 'sequence', 'type'] as const

const cursorProperties = {
  limit: { type: 'integer', minimum: 1, maximum: PAGE_MAX, default: PAGE_DEFAULT },
  cursor: { type: 'string', maxLength: 36 },
}
const connectionProperties = { connectionId: { type: 'string', maxLength: 128 } }
const identifierProperty = { type: 'string', maxLength: MAX_METADATA_LENGTH }
const databaseProperties = { ...connectionProperties, database: identifierProperty }
const schemaProperties = { ...databaseProperties, schema: identifierProperty }
const objectTypeProperty = { type: 'string', enum: OBJECT_TYPES }
const objectProperties = { ...schemaProperties, name: identifierProperty, objectType: objectTypeProperty }
const sqlProperties = { ...databaseProperties, sql: { type: 'string', maxLength: MAX_SQL_BYTES } }
const timeoutMsProperty = { type: 'integer', minimum: 1, maximum: MAX_TIMEOUT_MS }
const tableProperties = {
  ...schemaProperties, table: identifierProperty, where: { type: 'string', maxLength: MAX_SQL_BYTES },
}
const orderByProperty = {
  anyOf: [
    { type: 'string', maxLength: MAX_SQL_BYTES },
    { type: 'array', maxItems: PAGE_MAX, items: {
      type: 'object', required: ['column'], additionalProperties: false,
      properties: { column: identifierProperty, direction: { type: 'string', enum: ['ASC', 'DESC'] } },
    } },
  ],
}

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[], readOnly = true): McpTool {
  return {
    name, description,
    inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, idempotentHint: readOnly },
  }
}

const redisKey = { type: 'string', minLength: 1, maxLength: 512, pattern: '^[^\\u0000-\\u001f\\u007f]+$',
  description: '1 to 512 UTF-8 bytes.' }
const mongoName = { type: 'string', minLength: 1, maxLength: 256, pattern: '^(?!system\\.)[^$\\u0000-\\u001f\\u007f]+$' }
const mongoField = { type: 'string', pattern: '^[A-Za-z_][A-Za-z0-9_.-]{0,127}$' }
const redisField = { ...redisKey, maxLength: 128, description: '1 to 128 UTF-8 bytes.' }
const valueText = { type: 'string', maxLength: 4096 }
const mongoId = { anyOf: [{ type: 'integer' }, { type: 'string', minLength: 1, maxLength: 256 },
  { type: 'object', required: ['$oid'], additionalProperties: false,
    properties: { $oid: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } } }] }
const mongoRecord = { type: 'object', maxProperties: 64 }
const redisExpiry = { type: 'integer', minimum: 1, maximum: 2_147_483_647 }
const redisRangeIndex = { type: 'integer', minimum: -1_000_000, maximum: 1_000_000 }
const redisCursor = { anyOf: [{ type: 'string', pattern: '^\\d{1,20}$' },
  { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }] }

function noSqlAction(action: string, properties: Record<string, unknown>, required: string[]) {
  return { type: 'object', properties: { action: { const: action }, ...properties },
    required: ['action', ...required], additionalProperties: false }
}

const readNoSqlActions = [
  noSqlAction('find', { collection: mongoName, filter: mongoRecord, limit: cursorProperties.limit,
    fields: { type: 'array', minItems: 1, maxItems: 20, items: mongoField } }, ['collection']),
  noSqlAction('countDocuments', { collection: mongoName, filter: mongoRecord }, ['collection']),
  noSqlAction('aggregate', { collection: mongoName, limit: cursorProperties.limit,
    pipeline: { type: 'array', maxItems: 20, items: { type: 'object', minProperties: 1, maxProperties: 1 },
      description: 'Read-only aggregation stages. Output stages and server-side JavaScript are unavailable.' },
  }, ['collection', 'pipeline']),
  ...['GET', 'TYPE', 'TTL', 'EXISTS', 'HGETALL', 'LLEN', 'SMEMBERS'].map((action) =>
    noSqlAction(action, { key: redisKey }, ['key'])),
  ...['LRANGE', 'ZRANGE'].map((action) => noSqlAction(action,
    { key: redisKey, start: redisRangeIndex, stop: redisRangeIndex }, ['key', 'start', 'stop'])),
  noSqlAction('SCAN', { cursor: redisCursor, match: redisKey,
    count: { type: 'integer', minimum: 1, maximum: 100, default: 20 } }, []),
  noSqlAction('MGET', { keys: { type: 'array', minItems: 1, maxItems: 20, items: redisKey } }, ['keys']),
  noSqlAction('HGET', { key: redisKey, field: redisField }, ['key', 'field']),
]

const writeNoSqlActions = [
  noSqlAction('insertOne', { collection: mongoName, document: mongoRecord }, ['collection', 'document']),
  noSqlAction('updateOne', { collection: mongoName, id: mongoId, fields: mongoRecord }, ['collection', 'id', 'fields']),
  noSqlAction('deleteOne', { collection: mongoName, id: mongoId }, ['collection', 'id']),
  noSqlAction('SET', { key: redisKey, value: valueText, ttlSeconds: redisExpiry }, ['key', 'value']),
  noSqlAction('EXPIRE', { key: redisKey, seconds: redisExpiry }, ['key', 'seconds']),
  noSqlAction('HSET', { key: redisKey, field: redisField, value: valueText }, ['key', 'field', 'value']),
  noSqlAction('DEL', { key: redisKey }, ['key']),
]

export function buildMcpToolDefinitions(): readonly McpTool[] {
  return [
    tool('list_connections', 'List database connections shared with this client.', cursorProperties, []),
    tool('list_databases', 'List available databases.', connectionProperties, ['connectionId']),
    tool('list_schemas', 'List schemas in a shared database.', { ...databaseProperties, ...cursorProperties }, ['connectionId']),
    tool('list_objects', 'List database objects in a schema.', {
      ...schemaProperties, ...cursorProperties, types: { type: 'array', maxItems: OBJECT_TYPES.length, items: objectTypeProperty },
    }, ['connectionId']),
    tool('describe_object', 'Read the column metadata of a database object.', {
      ...objectProperties, ...cursorProperties,
    }, ['connectionId', 'name']),
    tool('get_table_ddl', 'Read the definition of a database object.', objectProperties, ['connectionId', 'name']),
    tool('browse_table', 'Read one page of rows from a shared table. Row order across offset pages is not guaranteed stable unless orderBy includes unique columns.', {
      ...tableProperties, columns: { type: 'array', maxItems: PAGE_MAX, items: identifierProperty }, orderBy: orderByProperty,
      limit: { type: 'integer', minimum: 1, maximum: BROWSE_MAX_ROWS, default: 100 },
      offset: { type: 'integer', minimum: 0 },
    }, ['connectionId', 'table']),
    tool('count_rows', 'Count rows in a shared table.', tableProperties, ['connectionId', 'table']),
    tool('explain_query', 'Inspect the plan for one read-only SQL statement.', {
      ...sqlProperties, analyze: { type: 'boolean', default: false },
    }, ['connectionId', 'sql']),
    tool('read_sql', 'Run one read-only SQL statement.', {
      ...sqlProperties, maxRows: cursorProperties.limit, timeoutMs: timeoutMsProperty,
    }, ['connectionId', 'sql']),
    tool('write_sql', 'Execute one SQL mutation. Requires interactive approval in Datanoa by default unless the user explicitly enabled Auto-approve write operations.', {
      ...sqlProperties, timeoutMs: timeoutMsProperty,
    }, ['connectionId', 'sql'], false),
    tool('read_nosql', 'Read scoped MongoDB documents or Redis keys using one structured operation.', {
      ...connectionProperties, operation: { type: 'object', oneOf: readNoSqlActions },
    }, ['connectionId', 'operation']),
    tool('write_nosql', 'Execute one structured MongoDB or Redis mutation. Requires interactive approval in Datanoa by default unless the user explicitly enabled Auto-approve write operations.', {
      ...connectionProperties, operation: { type: 'object', oneOf: writeNoSqlActions },
    }, ['connectionId', 'operation'], false),
  ]
}

const toolDefinitions = buildMcpToolDefinitions()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function getRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

export function isMcpIdentifier(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value)
}

function isMetadataName(value: unknown): value is string {
  return typeof value === 'string' && METADATA_NAME.test(value) && value.trim() !== ''
}

export function pageLimit(value: unknown): number {
  if (value === undefined) return PAGE_DEFAULT
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > PAGE_MAX) throw new McpToolError('invalid_arguments')
  return value
}

export function validateToolArguments(name: string, args: Record<string, unknown>): void {
  const schema = toolDefinitions.find((candidate) => candidate.name === name)?.inputSchema
  const keys = schema ? getRecord(schema.properties) : null
  if (!keys || Object.keys(args).some((key) => !Object.hasOwn(keys, key))) {
    throw new McpToolError('INVALID_PARAMS')
  }
}

function buildNoSqlOperation(
  profile: ConnectionProfile, mode: 'read' | 'write', input: unknown,
): ToolOperation {
  if (profile.driver !== 'mongodb' && profile.driver !== 'redis') throw new McpToolError('unsupported_engine')
  try {
    const operation = validateMcpNoSql(profile.driver, mode, input)
    const destructive = mode === 'write' && (operation.action === 'deleteOne' || operation.action === 'DEL')
    return { operation: { kind: 'nosql', operation }, preview: JSON.stringify(operation), mode, destructive }
  } catch (error) {
    if (error instanceof McpNoSqlError) throw new McpToolError(error.code, error.message)
    throw error
  }
}

function metadataName(value: unknown): string {
  if (!isMetadataName(value)) throw new McpToolError('INVALID_PARAMS', 'A valid object identifier is required')
  return value
}

function optionalName(value: unknown): string | undefined {
  return value === undefined ? undefined : metadataName(value)
}

function isObjectType(value: unknown): value is SchemaObjectKind {
  return OBJECT_TYPES.some((type) => type === value)
}

function optionalList<T>(value: unknown, max: number, matches: (candidate: unknown) => candidate is T): T[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > max || !value.every(matches)) throw new McpToolError('INVALID_PARAMS', 'Invalid list values')
  return value
}

function optionalNumber(value: unknown, min: number, max: number, allowString = false): number | undefined {
  if (value === undefined) return undefined
  const numeric = typeof value === 'string' && allowString && value.trim() ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isSafeInteger(numeric) || numeric < min || numeric > max) {
    throw new McpToolError('INVALID_PARAMS', 'Numeric argument is outside the supported range')
  }
  return numeric
}

function optionalSql(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_SQL_BYTES) throw new McpToolError('INVALID_PARAMS', 'Invalid SQL text')
  return value
}

function browseOrder(value: unknown): string | McpBrowseOrder[] | undefined {
  if (value === undefined || typeof value === 'string') return optionalSql(value)
  if (!Array.isArray(value) || value.length > PAGE_MAX) throw new McpToolError('INVALID_PARAMS', 'Invalid sort columns')
  return value.map((candidate: unknown) => {
    const entry = getRecord(candidate)
    if (!entry || Object.keys(entry).some((key) => key !== 'column' && key !== 'direction')) throw new McpToolError('INVALID_PARAMS', 'Invalid sort column')
    const { column, direction } = entry
    if (direction !== undefined && direction !== 'ASC' && direction !== 'DESC') throw new McpToolError('INVALID_PARAMS', 'Invalid sort direction')
    return { column: metadataName(column), direction }
  })
}

function getSqlDialect(driver: ConnectionProfile['driver']): McpSqlDialect {
  switch (driver) {
    case 'postgres': case 'cockroachdb': case 'mysql': case 'mariadb': case 'mssql':
    case 'oracle': case 'clickhouse': case 'sqlite': case 'libsql': case 'd1': return driver
    default: throw new McpToolError('unsupported_engine')
  }
}

function defaultSchema(profile: ConnectionProfile, database?: string): string {
  switch (profile.driver) {
    case 'postgres': case 'cockroachdb': return 'public'
    case 'mssql': return 'dbo'
    case 'oracle': return profile.user?.toUpperCase() ?? ''
    case 'sqlite': case 'libsql': case 'd1': return 'main'
    case 'clickhouse': return (database ?? profile.database ?? '').trim() || 'default'
    case 'redis': {
      const rawDb =
        profile.redisDb ??
        (typeof profile.database === 'string' && profile.database.trim()
          ? Number(profile.database.trim())
          : 0)
      const safeDb = Number.isInteger(rawDb) && rawDb >= 0 && rawDb <= 15 ? rawDb : 0
      return 'db' + safeDb
    }
    default: return database ?? profile.database
  }
}

function buildSqlOperation(
  profile: ConnectionProfile, name: string, args: Record<string, unknown>, database?: string,
): ToolOperation {
  const dialect = getSqlDialect(profile.driver)
  const sql = optionalSql(args.sql)
  if (sql === undefined) throw new McpToolError('INVALID_PARAMS', 'SQL text is required')
  if (name === 'write_sql') {
    const checked = gateWriteSql(sql, dialect)
    if (!checked.ok) throw new McpToolError(checked.code, checked.reason)
    const preview = database && database !== profile.database
      ? '-- database: ' + database + '\n' + checked.sql
      : checked.sql
    return {
      operation: { kind: 'writeSql', database, sql: checked.sql, timeoutMs: optionalNumber(args.timeoutMs, 1, MAX_TIMEOUT_MS) },
      preview, mode: 'write', destructive: checked.isDestructive,
    }
  }
  const checked = gateReadSql(sql, dialect)
  if (!checked.ok) throw new McpToolError(checked.code, checked.reason)
  if (name === 'explain_query') {
    if (args.analyze !== undefined && typeof args.analyze !== 'boolean') throw new McpToolError('INVALID_PARAMS', 'Analyze must be a boolean')
    if (checked.statementKind === 'EXPLAIN') throw new McpToolError('INVALID_SQL', 'Provide the SQL statement to explain')
    return { operation: { kind: 'explain', database, sql: checked.sql, analyze: args.analyze === true }, preview: checked.sql, mode: 'read' }
  }
  const maxRows = optionalNumber(args.maxRows, 1, PAGE_MAX) ?? PAGE_DEFAULT
  const timeoutMs = optionalNumber(args.timeoutMs, 1, MAX_TIMEOUT_MS)
  return { operation: { kind: 'readSql', database, sql: checked.sql, maxRows, timeoutMs }, preview: name, mode: 'read' }
}

function buildTableOperation(
  profile: ConnectionProfile, name: string, args: Record<string, unknown>, database?: string, schema?: string,
): ToolOperation {
  const params = { dialect: getSqlDialect(profile.driver), database, schema, table: metadataName(args.table), where: optionalSql(args.where) }
  const maxRows = name === 'count_rows' ? 1 : optionalNumber(args.limit, 1, BROWSE_MAX_ROWS, true) ?? 100
  const sql = name === 'count_rows' ? buildCountRowsQuery(params) : buildBrowseTableQuery({
    ...params, limit: maxRows, offset: optionalNumber(args.offset, 0, Number.MAX_SAFE_INTEGER, true),
    columns: optionalList(args.columns, PAGE_MAX, isMetadataName), orderBy: browseOrder(args.orderBy),
  })
  return { operation: { kind: 'readSql', sql, database, maxRows }, preview: name, mode: 'read' }
}

export function buildDatabaseOperation(
  profile: ConnectionProfile, name: string, args: Record<string, unknown>, offset: number, limit: number,
): ToolOperation {
  if (name === 'read_nosql' || name === 'write_nosql') {
    return buildNoSqlOperation(profile, name === 'read_nosql' ? 'read' : 'write', args.operation)
  }
  if (name === 'list_databases') return { operation: { kind: 'databases' }, preview: name, mode: 'read' }
  const database = optionalName(args.database)
  const schema = optionalName(args.schema)
  if (name === 'read_sql' || name === 'write_sql' || name === 'explain_query') {
    return buildSqlOperation(profile, name, args, database)
  }
  if (name === 'browse_table' || name === 'count_rows') {
    return buildTableOperation(profile, name, args, database, schema)
  }
  const read = { preview: name, mode: 'read' } as const
  if (name === 'list_schemas') return { ...read, operation: { kind: 'schemas', database, offset, limit } }
  if (name === 'list_objects') {
    const types = optionalList(args.types, OBJECT_TYPES.length, isObjectType)
    return { ...read, operation: { kind: 'objects', database, schema: schema ?? defaultSchema(profile, database), types, offset, limit } }
  }
  if (name !== 'describe_object' && name !== 'get_table_ddl') throw new McpToolError('INVALID_PARAMS')
  const objectName = metadataName(args.name)
  const { objectType } = args
  if (objectType !== undefined && !isObjectType(objectType)) throw new McpToolError('INVALID_PARAMS', 'Invalid object type')
  if (name === 'get_table_ddl') {
    return { ...read, operation: { kind: 'ddl', database, schema, name: objectName, objectType } }
  }
  return {
    ...read, operation: { kind: 'describe', database, schema: schema ?? defaultSchema(profile, database), table: objectName, objectType, offset, limit },
  }
}

interface CursorPage {
  subject: string
  scope: string
  offset: number
  expiresAt: number
}

export class McpCursorPages {
  private readonly pages = new Map<string, CursorPage>()

  offset(cursor: unknown, subject: string, scope: string): number {
    if (cursor === undefined) return 0
    const page = typeof cursor === 'string' && cursor.length === 36 ? this.pages.get(cursor) : undefined
    if (!page || page.subject !== subject || page.scope !== scope || page.expiresAt <= performance.now()) {
      throw new McpToolError('invalid_cursor')
    }
    return page.offset
  }

  next(subject: string, scope: string, offset: number): string {
    const now = performance.now()
    for (const [id, entry] of this.pages) if (entry.expiresAt <= now) this.pages.delete(id)
    const first = this.pages.keys().next().value
    if (first && this.pages.size >= CURSOR_LIMIT) this.pages.delete(first)
    const cursor = randomUUID()
    this.pages.set(cursor, { subject, scope, offset, expiresAt: now + CURSOR_TTL_MS })
    return cursor
  }

  clear(): void {
    this.pages.clear()
  }
}

export function serializeCatalogPage(operation: CatalogPage, value: unknown) {
  const page = getRecord(value)
  if (!page || !Array.isArray(page.items) || typeof page.hasMore !== 'boolean' || page.items.length > operation.limit ||
      (page.hasMore && page.items.length === 0)) throw new McpToolError('invalid_adapter_result')
  const items = page.items.map((candidate: unknown) => {
    const entry = getRecord(candidate)
    if (!entry || !isMetadataName(entry.name)) throw new McpToolError('invalid_adapter_result')
    if (operation.kind === 'schemas') return { name: entry.name }
    if (operation.kind === 'objects') {
      if (!isMetadataName(entry.kind)) throw new McpToolError('invalid_adapter_result')
      return { name: entry.name, kind: entry.kind }
    }
    if (entry.type !== '' && !isMetadataName(entry.type)) throw new McpToolError('invalid_adapter_result')
    const hasKeyPosition = typeof entry.primaryKeyPosition === 'number' &&
      Number.isSafeInteger(entry.primaryKeyPosition) && entry.primaryKeyPosition > 0
    return { name: entry.name, type: entry.type, nullable: entry.nullable === true, primaryKey: entry.primaryKey === true || hasKeyPosition }
  })
  return { items, hasMore: page.hasMore }
}
