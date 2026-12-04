import { existsSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { Worker } from 'node:worker_threads'
import { scrubDriverErrorText } from '../../drivers/common/sql-credentials'
import type { ConnectionProfile } from '../../protocol'
import { gateReadSql, gateWriteSql } from './statement-gate'
import type { McpDatabaseOperation } from './tools'
import { McpToolError } from './transport'

type McpSqliteRequest = Exclude<McpDatabaseOperation, { kind: 'nosql' }>

type McpSqliteErrorCode =
  | 'unsupported_engine'
  | 'invalid_target'
  | 'execution_failed'
  | 'cancelled'
  | 'commit_outcome_unknown'

export class McpSqliteError extends Error {
  constructor(readonly code: McpSqliteErrorCode, message = code === 'execution_failed' ? 'SQLite execution failed' : code) {
    super(message)
    this.name = 'McpSqliteError'
  }
}

export interface McpSqliteThreadInput {
  filePath: string
  request: McpSqliteRequest
  sql?: string
  writable: boolean
  flags: Int32Array
  cancelledFlag: number
  commitStartedFlag: number
  offset: number
  limit: number
}

export type McpSqliteThreadMessage =
  | { phase: 'ready' }
  | { phase: 'staged' }
  | { phase: 'complete'; result: unknown }
  | { phase: 'error'; code: McpSqliteErrorCode; message?: string }

interface McpSqliteLease {
  assertCurrent(): void
  consumeForDispatch(): void
}

const CANCELLED_FLAG = 1
const COMMIT_STARTED_FLAG = 2

function sqliteFilePath(profile: ConnectionProfile): string | undefined {
  const filePath = profile.filePath
  if (
    profile.driver !== 'sqlite' ||
    profile.sshEnabled || profile.workspaceScope || profile.options?.trim() ||
    !filePath ||
    !isAbsolute(filePath) ||
    /^[\\/]{2}/.test(filePath) ||
    filePath.includes('\0')
  ) return undefined
  if (process.platform === 'win32' && !/^[A-Za-z]:[\\/][^:]*$/.test(filePath)) return undefined
  return filePath
}

const sqliteRuntimeSupportCache = new WeakMap<object, boolean>()

function supportsMcpSqliteRuntime(): boolean {
  try {
    const sqliteMod = process.getBuiltinModule('node:sqlite') as {
      DatabaseSync?: {
        new (
          location: string,
          options?: { limits?: { attach?: number } },
        ): {
          enableDefensive?: (active: boolean) => void
          location?: (dbName?: string) => string | null
          limits?: { attach?: number }
          prepare?: (sql: string) => { sourceSQL?: string }
          close?: () => void
        }
        prototype?: {
          setAuthorizer?: unknown
          enableDefensive?: unknown
          location?: unknown
        }
      }
    } | undefined
    const DatabaseSync = sqliteMod?.DatabaseSync
    if (!DatabaseSync) return false
    const cached = sqliteRuntimeSupportCache.get(DatabaseSync)
    if (cached !== undefined) return cached
    if (
      typeof DatabaseSync.prototype?.setAuthorizer !== 'function' ||
      typeof DatabaseSync.prototype?.enableDefensive !== 'function' ||
      typeof DatabaseSync.prototype?.location !== 'function'
    ) {
      sqliteRuntimeSupportCache.set(DatabaseSync, false)
      return false
    }
    const probe = new DatabaseSync(':memory:', { limits: { attach: 0 } })
    try {
      const supported =
        Boolean(probe.limits) &&
        probe.limits?.attach === 0 &&
        probe.prepare?.('SELECT 1')?.sourceSQL === 'SELECT 1'
      sqliteRuntimeSupportCache.set(DatabaseSync, supported)
      return supported
    } finally {
      probe.close?.()
    }
  } catch {
    return false
  }
}

export function canUseMcpSqlite(profile: ConnectionProfile): boolean {
  if (!sqliteFilePath(profile)) return false
  return supportsMcpSqliteRuntime()
}

function validatePackageEntry(): URL {
  const tsFile = new URL('./sqlite-thread.ts', import.meta.url)
  return existsSync(tsFile) ? tsFile : new URL('./sqlite-thread.js', import.meta.url)
}

function runSqliteThread(
  worker: Worker,
  input: McpSqliteThreadInput,
  lease: McpSqliteLease,
  signal: AbortSignal,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const { flags } = input
    let phase: 'waiting' | 'running' | 'committing' | 'finished' = 'waiting'
    let outcome: McpSqliteThreadMessage & { phase: 'complete' | 'error' } | undefined
    let stopReason: 'cancelled' | 'execution_failed' | undefined

    const stop = (reason: 'cancelled' | 'execution_failed') => {
      if (stopReason || phase === 'finished') return
      stopReason = reason
      Atomics.or(flags, 0, CANCELLED_FLAG)
      void worker.terminate().catch(() => {})
    }

    const abort = () => stop('cancelled')

    const onMessage = (message: McpSqliteThreadMessage) => {
      if (stopReason || phase === 'finished') return
      if (message.phase === 'complete' || message.phase === 'error') {
        outcome = message
        return
      }

      try {
        lease.assertCurrent()
        signal.throwIfAborted()
        if (message.phase === 'ready' && phase === 'waiting') {
          lease.consumeForDispatch()
          signal.throwIfAborted()
          phase = 'running'
          worker.postMessage('run')
          return
        }
        if (message.phase === 'staged' && phase === 'running' && input.writable) {
          phase = 'committing'
          worker.postMessage('commit')
          return
        }
      } catch {
        abort()
        return
      }
      stop('execution_failed')
    }

    worker.on('message', onMessage)
    worker.once('error', () => stop('execution_failed'))
    worker.once('exit', () => {
      const flagsAtExit = Atomics.load(flags, 0)
      phase = 'finished'
      signal.removeEventListener('abort', abort)
      if (outcome?.phase === 'complete') resolve(outcome.result)
      else if (outcome?.phase === 'error') reject(new McpSqliteError(outcome.code, outcome.message))
      else if (flagsAtExit & COMMIT_STARTED_FLAG) reject(new McpSqliteError('commit_outcome_unknown'))
      else reject(new McpSqliteError(stopReason ?? 'execution_failed'))
    })

    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
  })
}

function sqliteStatement(request: McpSqliteRequest): string | undefined {
  if (request.kind !== 'readSql' && request.kind !== 'writeSql' && request.kind !== 'explain') return undefined
  if (request.kind === 'writeSql') {
    const checked = gateWriteSql(request.sql, 'sqlite')
    if (!checked.ok) throw new McpToolError(checked.code, checked.reason)
    return checked.sql
  }
  const checked = gateReadSql(request.sql, 'sqlite')
  if (!checked.ok) throw new McpToolError(checked.code, checked.reason)
  if (request.kind !== 'explain') return checked.sql
  if (request.analyze) {
    throw new McpToolError('UNSUPPORTED_TOOL', 'SQLite does not support EXPLAIN ANALYZE')
  }
  if (checked.statementKind === 'EXPLAIN') {
    throw new McpToolError('INVALID_SQL', 'Provide a statement for SQLite EXPLAIN QUERY PLAN')
  }
  return 'EXPLAIN QUERY PLAN\n' + checked.sql
}

export async function executeMcpSqlite(
  profile: ConnectionProfile,
  request: McpDatabaseOperation,
  lease: McpSqliteLease,
  signal: AbortSignal,
): Promise<unknown> {
  const filePath = sqliteFilePath(profile)
  if (!filePath || !canUseMcpSqlite(profile)) throw new McpSqliteError('unsupported_engine')
  if (request.kind === 'nosql') throw new McpSqliteError('unsupported_engine')
  const writable = request.kind === 'writeSql'
  if (writable && profile.readOnly) throw new McpToolError('write_unsupported')
  if ('schema' in request && request.schema !== undefined && request.schema.toLowerCase() !== 'main' ||
    'database' in request && request.database !== undefined && request.database !== 'main' &&
      request.database !== profile.database) {
    throw new McpToolError('INVALID_PARAMS', 'Select the main SQLite database')
  }
  signal.throwIfAborted()
  lease.assertCurrent()

  const offset = 'offset' in request ? request.offset : 0
  const limit = 'limit' in request ? request.limit : request.kind === 'readSql' ? request.maxRows : 100
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) ||
    limit < 1 || limit > ('limit' in request ? 50 : 1000)) {
    throw new McpToolError('INVALID_PARAMS', 'Invalid SQLite row limit')
  }
  const sql = sqliteStatement(request)
  const input: McpSqliteThreadInput = {
    filePath,
    request,
    sql,
    writable,
    flags: new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)),
    cancelledFlag: CANCELLED_FLAG,
    commitStartedFlag: COMMIT_STARTED_FLAG,
    offset,
    limit,
  }
  const worker = new Worker(validatePackageEntry(), { workerData: input })
  const result = await runSqliteThread(worker, input, lease, signal)
  if (request.kind === 'ddl' && result !== null && typeof result === 'object' &&
    'ddl' in result && typeof result.ddl === 'string') return { ddl: scrubDriverErrorText(result.ddl) }
  return result
}
