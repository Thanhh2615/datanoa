import { DatabaseDriverError } from '../../drivers/common/driver'
import type { ConnectionProfile } from '../../protocol'
import type { SessionManager } from '../session-manager'
import { McpAccessError } from './access'
import type { McpDatabaseExecutor } from './controller'
import { canUseMcpNoSql, executeMcpNoSql, McpNoSqlError } from './nosql-executor'
import { canUseMcpSqlProfile, executeMcpSqlDatabase, validateMcpSqlRequest } from './sql-executor'
import { canUseMcpSqlite, executeMcpSqlite, McpSqliteError } from './sqlite-executor'
import { McpToolError } from './transport'

function supports(profile: ConnectionProfile): boolean {
  return canUseMcpSqlite(profile) || canUseMcpSqlProfile(profile) || canUseMcpNoSql(profile)
}

export function createMcpDatabaseExecutor(sessions: Pick<SessionManager, 'openMcpSession'>): McpDatabaseExecutor {
  return {
    supports,
    canWrite: (profile) => !profile.readOnly && supports(profile),
    async execute(profile, request, lease, signal) {
      const executionSignal = 'timeoutMs' in request && request.timeoutMs !== undefined &&
        Number.isSafeInteger(request.timeoutMs) && request.timeoutMs >= 1 && request.timeoutMs <= 60_000
        ? AbortSignal.any([signal, AbortSignal.timeout(request.timeoutMs)]) : signal
      try {
        lease.assertCurrent()
        executionSignal.throwIfAborted()
        const write = request.kind === 'writeSql' || (request.kind === 'nosql' && request.operation.mode === 'write')
        if (write && (profile.readOnly || !supports(profile))) throw new McpToolError('write_unsupported')
        if (profile.driver === 'sqlite') return await executeMcpSqlite(profile, request, lease, executionSignal)

        const noSql = canUseMcpNoSql(profile)
        if (noSql) {
          if (request.kind === 'readSql' || request.kind === 'writeSql' || request.kind === 'explain') {
            throw new McpToolError('unsupported_engine')
          }
        } else {
          if (!canUseMcpSqlProfile(profile) || request.kind === 'nosql') throw new McpToolError('unsupported_engine')
          validateMcpSqlRequest(profile, request)
        }
        const session = await sessions.openMcpSession(profile, lease.assertCurrent, executionSignal)
        try {
          lease.assertCurrent()
          executionSignal.throwIfAborted()
          if (noSql && request.kind !== 'readSql' && request.kind !== 'writeSql' && request.kind !== 'explain') {
            return await executeMcpNoSql(session, profile, request, lease, executionSignal)
          }
          if (request.kind === 'nosql') throw new McpToolError('unsupported_engine')
          return await executeMcpSqlDatabase(session, profile, request, lease, executionSignal)
        } finally {
          await session.close().catch(() => {})
        }
      } catch (error) {
        if (error instanceof McpAccessError || error instanceof McpToolError || error instanceof DatabaseDriverError) throw error
        if (error instanceof McpSqliteError || error instanceof McpNoSqlError) {
          throw new McpToolError(error.code, error.message)
        }
        if (executionSignal.aborted) throw new McpToolError('aborted')
        throw new McpToolError('execution_failed', error instanceof Error ? error.message : 'Database operation failed')
      }
    },
  }
}
