import { Binary, ObjectId, type Db, type Document } from '../../../vendor/mongodb.js'
import { DatabaseDriverError, type IDatabaseSession } from '../../drivers/common/driver'
import { scrubDriverErrorText } from '../../drivers/common/sql-credentials'
import { MongoSession } from '../../drivers/mongodb/driver'
import { RedisSession, type RespSocketClient } from '../../drivers/redis/driver'
import type { ConnectionProfile } from '../../protocol'
import { mcpCatalogPage, mcpJsonValue } from './result'
import type { McpDatabaseOperation } from './tools'

type Engine = 'mongodb' | 'redis'
type Mode = 'read' | 'write'
type MongoId = string | number | Readonly<{ $oid: string }>
type MongoRead =
  | { action: 'find'; collection: string; filter: Document; fields?: readonly string[]; limit: number }
  | { action: 'countDocuments'; collection: string; filter: Document }
  | { action: 'aggregate'; collection: string; pipeline: readonly Document[]; limit: number }
type MongoWrite =
  | { action: 'insertOne'; collection: string; document: Document }
  | { action: 'updateOne'; collection: string; id: MongoId; fields: Document }
  | { action: 'deleteOne'; collection: string; id: MongoId }
type RedisAction =
  | 'GET' | 'MGET' | 'TYPE' | 'TTL' | 'EXISTS' | 'HGET' | 'HGETALL' | 'LRANGE' | 'LLEN'
  | 'SMEMBERS' | 'ZRANGE' | 'SCAN' | 'SET' | 'DEL' | 'HSET' | 'EXPIRE'

export type McpNoSqlOperation = Readonly<
  | ({ engine: 'mongodb'; mode: 'read' } & MongoRead)
  | ({ engine: 'mongodb'; mode: 'write' } & MongoWrite)
  | { engine: 'redis'; mode: Mode; action: RedisAction; command: readonly string[] }
>

export type McpNoSqlRequest = Exclude<McpDatabaseOperation, { kind: 'readSql' | 'writeSql' | 'explain' }>
type CatalogRequest = Exclude<McpNoSqlRequest, { kind: 'nosql' }>

interface Lease {
  assertCurrent(): void
  consumeForDispatch(): void
}

export class McpNoSqlError extends Error {
  constructor(readonly code: string, message = code) {
    super(message)
    this.name = 'McpNoSqlError'
  }
}

const CONTROL = /[\u0000-\u001f\u007f]/u
const MONGO_FIELD = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/
const UNSAFE_FIELDS = new Set(['constructor', 'prototype', '__proto__', '$out', '$merge', '$where', '$accumulator',
  '$function', '$changeStream', '$changeStreamSplitLargeEvent'])
const SAFE_AGGREGATE_STAGES = new Set([
  '$match', '$project', '$addFields', '$set', '$unset', '$group', '$sort', '$limit', '$skip', '$count',
  '$unwind', '$bucket', '$bucketAuto', '$facet', '$sortByCount', '$replaceRoot', '$replaceWith', '$redact',
  '$sample', '$lookup', '$graphLookup', '$unionWith', '$densify', '$fill', '$setWindowFields', '$geoNear',
  '$documents',
])
const MAX_VALUE_BYTES = 4096
const MAX_REQUEST_BYTES = 16 * 1024
const MAX_RESULT_BYTES = 512 * 1024
const MAX_DB_TIME = 5000
const MAX_PAGE = 50
const validatedOps = new WeakSet<McpNoSqlOperation>()

function invalid(message = 'Invalid structured database operation'): never {
  throw new McpNoSqlError('invalid_arguments', message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function strictRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isRecord(value) || Object.keys(value).some((key) => !keys.includes(key))) return invalid()
  return value
}

function boundedText(value: unknown, maxBytes: number): value is string {
  return typeof value === 'string' && value.length > 0 && Buffer.byteLength(value) <= maxBytes && !CONTROL.test(value)
}

function mongoName(value: unknown): string {
  if (!boundedText(value, 256) || value.includes('$') || value.toLowerCase().startsWith('system.')) {
    return invalid('Invalid MongoDB collection name')
  }
  return value
}

function mongoField(value: unknown): value is string {
  return typeof value === 'string' && MONGO_FIELD.test(value) &&
    value.split('.').every((part) => part.length > 0 && !UNSAFE_FIELDS.has(part))
}

function mongoJson(value: unknown, operators: boolean, depth = 0): unknown {
  if (depth > 16) return invalid('MongoDB JSON exceeds the nesting limit')
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value))) return value
  if (typeof value === 'string' && Buffer.byteLength(value) <= MAX_VALUE_BYTES) return value
  if (Array.isArray(value) && value.length <= 100) return Object.freeze(value.map((item: unknown) => mongoJson(item, operators, depth + 1)))
  if (!isRecord(value) || Object.keys(value).length > 64) return invalid('Invalid MongoDB JSON document')
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (!boundedText(key, 128) || UNSAFE_FIELDS.has(key) || (!operators && key.startsWith('$'))) {
      return invalid('MongoDB output stages and server-side JavaScript are unavailable')
    }
    return [key, mongoJson(item, operators, depth + 1)]
  })))
}

function mongoDocument(value: unknown, operators: boolean): Document {
  const normalized = mongoJson(value, operators)
  if (!isRecord(normalized) || Buffer.byteLength(JSON.stringify(normalized)) > MAX_REQUEST_BYTES) return invalid()
  return normalized
}

function mongoId(value: unknown): MongoId {
  if (typeof value === 'number' && Number.isSafeInteger(value) || boundedText(value, 256)) return value
  if (isRecord(value) && Object.keys(value).length === 1 && typeof value.$oid === 'string' && /^[a-f\d]{24}$/i.test(value.$oid)) {
    return Object.freeze({ $oid: value.$oid })
  }
  return invalid('Invalid MongoDB document id')
}

function boundedInt(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return invalid()
  return value
}

function validateMongoPipeline(rawPipeline: unknown, depth = 0): readonly Document[] {
  if (depth > 8 || !Array.isArray(rawPipeline) || rawPipeline.length > 20) return invalid()
  return Object.freeze(rawPipeline.map((stage: unknown) => {
    const doc = mongoDocument(stage, true)
    const keys = Object.keys(doc)
    if (keys.length !== 1 || !keys[0].startsWith('$')) return invalid('Each MongoDB aggregation stage requires one operator')
    const stageName = keys[0]
    if (!SAFE_AGGREGATE_STAGES.has(stageName)) {
      return invalid('MongoDB aggregation stage is outside the MCP read allowlist')
    }
    const spec = doc[stageName]
    if (stageName === '$lookup') {
      if (!isRecord(spec)) return invalid('Invalid $lookup stage')
      if ('from' in spec && spec.from !== undefined) mongoName(spec.from)
      if ('pipeline' in spec && spec.pipeline !== undefined) validateMongoPipeline(spec.pipeline, depth + 1)
    } else if (stageName === '$graphLookup') {
      if (!isRecord(spec)) return invalid('Invalid $graphLookup stage')
      mongoName(spec.from)
    } else if (stageName === '$unionWith') {
      if (typeof spec === 'string') {
        mongoName(spec)
      } else if (isRecord(spec)) {
        mongoName(spec.coll)
        if ('pipeline' in spec && spec.pipeline !== undefined) validateMongoPipeline(spec.pipeline, depth + 1)
      } else {
        return invalid('Invalid $unionWith stage')
      }
    } else if (stageName === '$facet') {
      if (!isRecord(spec)) return invalid('Invalid $facet stage')
      for (const subPipeline of Object.values(spec)) {
        validateMongoPipeline(subPipeline, depth + 1)
      }
    }
    return doc
  }))
}

function parseMongo(mode: Mode, input: Record<string, unknown>): McpNoSqlOperation {
  const { action } = input
  const collection = mongoName(input.collection)
  if (mode === 'read') {
    if (action === 'aggregate') {
      strictRecord(input, ['action', 'collection', 'pipeline', 'limit'])
      const pipeline = validateMongoPipeline(input.pipeline)
      if (Buffer.byteLength(JSON.stringify(pipeline)) > MAX_REQUEST_BYTES) return invalid()
      return { engine: 'mongodb', mode, action, collection, pipeline,
        limit: input.limit === undefined ? 20 : boundedInt(input.limit, 1, MAX_PAGE) }
    }
    if (action !== 'find' && action !== 'countDocuments') return invalid()
    strictRecord(input, action === 'find' ? ['collection', 'action', 'filter', 'fields', 'limit'] : ['collection', 'action', 'filter'])
    const filter = mongoDocument(input.filter ?? {}, true)
    if (action === 'countDocuments') return { engine: 'mongodb', mode, action, collection, filter }
    const { fields } = input
    if (fields !== undefined && (!Array.isArray(fields) || fields.length < 1 || fields.length > 20 || !fields.every(mongoField))) return invalid()
    return { engine: 'mongodb', mode, action, collection, filter, fields: fields && Object.freeze([...fields]),
      limit: input.limit === undefined ? 20 : boundedInt(input.limit, 1, MAX_PAGE) }
  }
  if (action === 'insertOne') {
    strictRecord(input, ['collection', 'action', 'document'])
    return { engine: 'mongodb', mode, action, collection, document: mongoDocument(input.document, false) }
  }
  if (action === 'updateOne') {
    strictRecord(input, ['collection', 'action', 'id', 'fields'])
    const fields = mongoDocument(input.fields, false)
    const keys = Object.keys(fields)
    if (!keys.length || keys.some((key) => !mongoField(key) || key === '_id' || key.startsWith('_id.'))) return invalid()
    return { engine: 'mongodb', mode, action, collection, id: mongoId(input.id), fields }
  }
  if (action === 'deleteOne') {
    strictRecord(input, ['collection', 'action', 'id'])
    return { engine: 'mongodb', mode, action, collection, id: mongoId(input.id) }
  }
  return invalid()
}

function redisKey(value: unknown): string {
  if (boundedText(value, 512)) return value
  return invalid('Redis keys must contain 1 to 512 UTF-8 bytes without control characters')
}

function redisField(value: unknown): string {
  if (boundedText(value, 128)) return value
  return invalid()
}

function redisValue(value: unknown): string {
  if (typeof value === 'string' && Buffer.byteLength(value) <= MAX_VALUE_BYTES) return value
  return invalid()
}

function scanArgs(input: Record<string, unknown>): [RedisAction, ...string[]] {
  strictRecord(input, ['action', 'cursor', 'match', 'count'])
  const cursor = typeof input.cursor === 'number' ? String(boundedInt(input.cursor, 0, Number.MAX_SAFE_INTEGER)) : input.cursor ?? '0'
  if (typeof cursor !== 'string' || !/^\d{1,20}$/.test(cursor)) return invalid()
  const count = input.count === undefined ? 20 : boundedInt(input.count, 1, 100)
  return ['SCAN', cursor, ...(input.match === undefined ? [] : ['MATCH', redisKey(input.match)]), 'COUNT', String(count)]
}

function redisArgs(mode: Mode, input: Record<string, unknown>): [RedisAction, ...string[]] {
  const action = input.action
  if (mode === 'read' && action === 'SCAN') return scanArgs(input)
  if (mode === 'read' && action === 'MGET') {
    strictRecord(input, ['action', 'keys'])
    if (!Array.isArray(input.keys) || input.keys.length < 1 || input.keys.length > 20) return invalid()
    return [action, ...input.keys.map(redisKey)]
  }
  if (mode === 'read' && (action === 'GET' || action === 'TYPE' || action === 'TTL' || action === 'EXISTS' ||
    action === 'HGETALL' || action === 'LLEN' || action === 'SMEMBERS') || mode === 'write' && action === 'DEL') {
    strictRecord(input, ['action', 'key'])
    return [action, redisKey(input.key)]
  }
  if (mode === 'read' && action === 'HGET') {
    strictRecord(input, ['action', 'key', 'field'])
    return [action, redisKey(input.key), redisField(input.field)]
  }
  if (mode === 'read' && (action === 'LRANGE' || action === 'ZRANGE')) {
    strictRecord(input, ['action', 'key', 'start', 'stop'])
    const start = boundedInt(input.start, -1_000_000, 1_000_000)
    const stop = boundedInt(input.stop, -1_000_000, 1_000_000)
    return [action, redisKey(input.key), String(start), String(stop)]
  }
  if (mode === 'write' && action === 'SET') {
    strictRecord(input, ['action', 'key', 'value', 'ttlSeconds'])
    return [action, redisKey(input.key), redisValue(input.value),
      ...(input.ttlSeconds === undefined ? [] : ['EX', String(boundedInt(input.ttlSeconds, 1, 2_147_483_647))])]
  }
  if (mode === 'write' && action === 'HSET') {
    strictRecord(input, ['action', 'key', 'field', 'value'])
    return [action, redisKey(input.key), redisField(input.field), redisValue(input.value)]
  }
  if (mode === 'write' && action === 'EXPIRE') {
    strictRecord(input, ['action', 'key', 'seconds'])
    return [action, redisKey(input.key), String(boundedInt(input.seconds, 1, 2_147_483_647))]
  }
  return invalid('Redis command is outside the MCP allowlist')
}

export function validateMcpNoSql(engine: Engine, mode: Mode, input: unknown): McpNoSqlOperation {
  if (!isRecord(input) || mode !== 'read' && mode !== 'write') return invalid()
  const operation = engine === 'mongodb' ? Object.freeze(parseMongo(mode, input)) : (() => {
    const command = redisArgs(mode, input)
    return Object.freeze({ engine, mode, action: command[0], command: Object.freeze(command) })
  })()
  validatedOps.add(operation)
  return operation
}

function redisIndex(profile: ConnectionProfile): number {
  return profile.redisDb ?? (profile.database.trim() ? Number(profile.database) : 0)
}

export function canUseMcpNoSql(profile: ConnectionProfile): boolean {
  if (profile.workspaceScope || profile.sshEnabled || profile.options?.trim()) return false
  const url = profile.url?.trim()
  if (profile.driver === 'mongodb') {
    return boundedText(profile.database, 63) && Boolean(profile.database.trim()) &&
      (!url || /^mongodb(?:\+srv)?:\/\/[^/\s]+/i.test(url))
  }
  if (profile.driver !== 'redis') return false
  const index = redisIndex(profile)
  if (!Number.isSafeInteger(index) || index < 0 || index > 15) return false
  try {
    const endpoint = url ? new URL(url) : undefined
    if (endpoint && !['redis:', 'rediss:'].includes(endpoint.protocol)) return false
    const host = profile.host || endpoint?.hostname || 'localhost'
    const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host.toLowerCase())
    const user = profile.user?.trim()
    return Boolean(profile.hasPassword || (local && (!user || user === 'default')))
  } catch {
    return false
  }
}

function requireCurrent(lease: Lease, signal: AbortSignal): void {
  signal.throwIfAborted()
  lease.assertCurrent()
}

function checkCatalogScope(request: CatalogRequest, database: string, schema: string): void {
  if ('database' in request && request.database !== undefined && request.database !== database ||
    'schema' in request && request.schema !== undefined && request.schema !== schema) {
    throw new McpNoSqlError('invalid_target', 'Select the connection database for this adapter')
  }
  if ('limit' in request) {
    boundedInt(request.limit, 1, MAX_PAGE)
    boundedInt(request.offset, 0, 10_000)
  }
}

function mongoResult(value: unknown, state?: { truncated: boolean }): unknown {
  if (value instanceof ObjectId) return value.toHexString()
  if (value instanceof Binary) return mcpJsonValue(value.buffer.subarray(0, value.length()), undefined, state)
  if (Array.isArray(value)) return value.map((item) => mongoResult(item, state))
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, cell]) => [key, mongoResult(cell, state)]))
  }
  if (value && typeof value === 'object' && '_bsontype' in value &&
    (value._bsontype === 'Long' || value._bsontype === 'Decimal128')) return String(value)
  return mcpJsonValue(value, undefined, state)
}

async function mongoRows(cursor: AsyncIterable<Document> & { close(): Promise<void> }, limit: number) {
  const rows: unknown[] = []
  const state = { truncated: false }
  let bytes = 0
  try {
    for await (const raw of cursor) {
      if (rows.length === limit) return { rows, truncated: true }
      const row = mongoResult(raw, state)
      bytes += Buffer.byteLength(JSON.stringify(row)) + 1
      if (bytes > MAX_RESULT_BYTES) return { rows, truncated: true }
      rows.push(row)
    }
    return { rows, truncated: state.truncated }
  } finally {
    await cursor.close().catch(() => {})
  }
}

async function raceWithSignalAndTimeout<T>(
  task: Promise<T>,
  signal: AbortSignal,
  timeoutMs: number,
  onAbort?: () => void,
): Promise<T> {
  signal.throwIfAborted()
  let timer: ReturnType<typeof setTimeout> | undefined
  let onSignalAbort: (() => void) | undefined
  const guard = new Promise<never>((_resolve, reject) => {
    onSignalAbort = () => {
      onAbort?.()
      reject(signal.reason ?? new Error('Aborted'))
    }
    signal.addEventListener('abort', onSignalAbort, { once: true })
    timer = setTimeout(() => {
      onAbort?.()
      reject(new McpNoSqlError('timed_out', 'MongoDB catalog request timed out'))
    }, timeoutMs)
  })
  // Prevent late unhandled rejections if the race settled via abort/timeout first.
  task.catch(() => {})
  try {
    return await Promise.race([task, guard])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    if (onSignalAbort) signal.removeEventListener('abort', onSignalAbort)
  }
}

async function mongoCatalog(session: MongoSession, db: Db, request: CatalogRequest, signal: AbortSignal) {
  if (request.kind === 'databases') {
    try {
      const result = await raceWithSignalAndTimeout(
        db.admin().listDatabases({ nameOnly: true, authorizedDatabases: true }),
        signal,
        MAX_DB_TIME,
      )
      return { databases: result.databases.map(({ name }) => name) }
    } catch (err) {
      signal.throwIfAborted()
      if (err instanceof McpNoSqlError && err.code === 'timed_out') throw err
      return { databases: [db.databaseName] }
    }
  }
  if (request.kind === 'schemas') return mcpCatalogPage([{ name: db.databaseName }], request.offset, request.limit)
  if (request.kind === 'ddl') {
    const name = mongoName(request.name)
    const rawDdl = await raceWithSignalAndTimeout(
      session.getObjectDdl(name, request.objectType ?? 'table', db.databaseName),
      signal,
      MAX_DB_TIME,
      () => { void session.cancelQuery?.('mcp_mongo_ddl').catch(() => {}) },
    )
    return { ddl: scrubDriverErrorText(rawDdl) }
  }
  if (request.kind === 'describe') {
    const sample = await db.collection(mongoName(request.table)).findOne({}, { signal, maxTimeMS: MAX_DB_TIME })
    const items = Object.entries(sample ?? {}).map(([name, value]) => ({
      name, type: value === null ? 'null' : Array.isArray(value) ? 'array' :
        value instanceof ObjectId ? 'ObjectId' : typeof value, nullable: true, primaryKey: name === '_id',
    }))
    return mcpCatalogPage(items, request.offset, request.limit)
  }
  const cursor = db.listCollections({}, {
    nameOnly: true, authorizedCollections: true, batchSize: 20, maxTimeMS: MAX_DB_TIME, signal,
  })
  const items: { name: string; kind: 'table' | 'view' }[] = []
  let offset = request.offset
  try {
    for await (const entry of cursor) {
      if (!boundedText(entry.name, 256) || entry.name.startsWith('system.')) continue
      const kind = entry.type === 'view' ? 'view' : 'table'
      if (request.types && !request.types.includes(kind)) continue
      if (offset > 0) { offset--; continue }
      items.push({ name: entry.name, kind })
      if (items.length > request.limit) break
    }
    return mcpCatalogPage(items, 0, request.limit)
  } finally {
    await cursor.close().catch(() => {})
  }
}

async function runMongo(session: MongoSession, profile: ConnectionProfile, request: McpNoSqlRequest, lease: Lease, signal: AbortSignal) {
  const db = session.getMcpDatabase(profile.database)
  if (request.kind !== 'nosql') {
    checkCatalogScope(request, profile.database, db.databaseName)
    if (request.kind === 'ddl') mongoName(request.name)
    if (request.kind === 'describe') mongoName(request.table)
  }
  requireCurrent(lease, signal)
  lease.consumeForDispatch()
  if (request.kind !== 'nosql') return mongoCatalog(session, db, request, signal)
  const operation = request.operation
  if (operation.engine !== 'mongodb') return invalid()
  const collection = db.collection<Document & { _id?: ObjectId | string | number }>(operation.collection)
  const readOptions = { signal, maxTimeMS: MAX_DB_TIME }
  if (operation.mode === 'read') {
    if (operation.action === 'countDocuments') {
      return { count: await collection.countDocuments(operation.filter, readOptions), truncated: false }
    }
    if (operation.action === 'aggregate') {
      const cursor = collection.aggregate([...operation.pipeline, { $limit: operation.limit + 1 }], {
        ...readOptions, allowDiskUse: false, batchSize: 2,
      })
      return mongoRows(cursor, operation.limit)
    }
    const fields = operation.fields
    const projection = fields ? Object.fromEntries(fields.map((field) => [field, 1])) : undefined
    return mongoRows(collection.find(operation.filter, {
      ...readOptions, projection, limit: operation.limit + 1, batchSize: 2,
    }), operation.limit)
  }

  const writeOptions = { writeConcern: { w: 1, wtimeoutMS: MAX_DB_TIME } }
  if (operation.action === 'insertOne') {
    const result = await collection.insertOne({ ...operation.document }, writeOptions)
    if (result.acknowledged) return { affectedRows: 1 }
  } else {
    const id = typeof operation.id === 'object' ? new ObjectId(operation.id.$oid) : operation.id
    const filter = { _id: { $eq: id } }
    if (operation.action === 'updateOne') {
      const result = await collection.updateOne(filter, { $set: operation.fields }, writeOptions)
      if (result.acknowledged) return { affectedRows: result.modifiedCount }
    } else {
      const result = await collection.deleteOne(filter, writeOptions)
      if (result.acknowledged) return { affectedRows: result.deletedCount }
    }
  }
  throw new McpNoSqlError('commit_outcome_unknown', 'MongoDB did not acknowledge the write')
}

async function redisCatalog(
  client: RespSocketClient,
  request: Exclude<CatalogRequest, { kind: 'databases' | 'schemas' | 'ddl' }>,
  signal: AbortSignal,
) {
  if (request.kind === 'objects') {
    if (request.types && !request.types.includes('table')) return { items: [], hasMore: false }
    const MAX_SCAN_STEPS = 50
    const targetCount = request.offset + request.limit + 1
    const seen = new Set<string>()
    let cursor = '0'
    for (let step = 0; step < MAX_SCAN_STEPS; step++) {
      signal.throwIfAborted()
      const result: unknown = await client.sendCommand(['SCAN', cursor, 'COUNT', '100'])
      if (!Array.isArray(result) || result.length < 2 || typeof result[0] !== 'string' || !Array.isArray(result[1])) {
        throw new McpNoSqlError('invalid_adapter_result', 'Redis returned an invalid SCAN result')
      }
      for (const key of result[1]) {
        if (boundedText(key, 512) && key.length <= 256) {
          seen.add(key)
          if (seen.size >= targetCount) break
        }
      }
      cursor = result[0]
      if (cursor === '0' || seen.size >= targetCount) break
    }
    const items = [...seen].map((name) => ({ name, kind: 'table' }))
    return mcpCatalogPage(items, request.offset, request.limit)
  }
  const key = redisKey(request.table)
  const type: unknown = await client.sendCommand(['TYPE', key])
  const ttl: unknown = await client.sendCommand(['TTL', key])
  const sizeCommands = new Map([
    ['string', 'STRLEN'], ['hash', 'HLEN'], ['list', 'LLEN'], ['set', 'SCARD'], ['zset', 'ZCARD'], ['stream', 'XLEN'],
  ])
  const sizeCommand = typeof type === 'string' ? sizeCommands.get(type) : undefined
  const size = sizeCommand ? await client.sendCommand([sizeCommand, key]) : 0
  return mcpCatalogPage([
    { name: 'type', type: String(type), nullable: false },
    { name: 'ttlSeconds', type: String(ttl), nullable: false },
    { name: 'size', type: String(size), nullable: false },
  ], request.offset, request.limit)
}

async function runRedis(session: RedisSession, profile: ConnectionProfile, request: McpNoSqlRequest, lease: Lease, signal: AbortSignal) {
  const database = String(redisIndex(profile))
  const schema = 'db' + database
  if (request.kind !== 'nosql') checkCatalogScope(request, database, schema)
  if (request.kind === 'ddl') throw new McpNoSqlError('UNSUPPORTED_TOOL', 'Redis does not provide object DDL')
  if (request.kind === 'databases' || request.kind === 'schemas') {
    lease.consumeForDispatch()
    return request.kind === 'databases' ? { databases: [database] } :
      mcpCatalogPage([{ name: schema }], request.offset, request.limit)
  }
  return session.withMcpClient(signal, async (client) => {
    requireCurrent(lease, signal)
    lease.consumeForDispatch()
    if (request.kind !== 'nosql') return redisCatalog(client, request, signal)
    const operation = request.operation
    if (operation.engine !== 'redis') return invalid()
    const value: unknown = await client.sendCommand([...operation.command])
    if (operation.mode === 'read') {
      const state = { truncated: false }
      const formatted = mcpJsonValue(value, undefined, state)
      return state.truncated ? { value: formatted, truncated: true } : { value: formatted }
    }
    if (value === 'OK') return { affectedRows: 1 }
    if (value === 0 || value === 1) return { affectedRows: value }
    throw new McpNoSqlError('commit_outcome_unknown', 'Redis did not report a valid write result')
  })
}

export async function executeMcpNoSql(
  session: IDatabaseSession, profile: ConnectionProfile, request: McpNoSqlRequest, lease: Lease, signal: AbortSignal,
): Promise<unknown> {
  if (!canUseMcpNoSql(profile) || session.driverType !== profile.driver || session.profile.id !== profile.id ||
    session.profile.database !== profile.database || session.profile.user !== profile.user || session.profile.redisDb !== profile.redisDb) {
    throw new McpNoSqlError('unsupported_profile', 'The session does not match this NoSQL profile')
  }
  if (request.kind === 'nosql') {
    if (request.operation.mode === 'write' && profile.readOnly) throw new McpNoSqlError('write_unsupported', 'Connection is read-only')
    if (!validatedOps.has(request.operation) || request.operation.engine !== profile.driver) return invalid()
  }
  requireCurrent(lease, signal)
  if (session instanceof MongoSession) return runMongo(session, profile, request, lease, signal)
  if (session instanceof RedisSession) return runRedis(session, profile, request, lease, signal)
  throw new DatabaseDriverError('NoSQL session is unavailable', 'INVALID_STATE', profile.driver)
}
