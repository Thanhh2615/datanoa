import type { Disposable, OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import { DatabaseDriverError } from '../../drivers/common/driver'
import { scrubDriverErrorText } from '../../drivers/common/sql-credentials'
import { SAVED_CONNECTIONS_STORAGE_KEY, type ConnectionProfile } from '../../protocol'
import { isMcpSupportedEngineId, type McpUnsupportedReasonCode } from '../../shared-mcp-catalog.js'
import type { SessionManager } from '../session-manager'
import type { WorkerRegisterHandler } from '../worker-utils'
import { createMcpGrant, McpAccess, McpAccessError, type McpAccessLease, type McpClientGrant } from './access'
import { McpToolError, startMcpTransport } from './transport'
import {
  McpCursorPages, buildDatabaseOperation, buildMcpToolDefinitions, getRecord, isMcpIdentifier,
  pageLimit, serializeCatalogPage, validateToolArguments, type McpDatabaseOperation,
} from './tools'

export type { McpDatabaseOperation } from './tools'

const SETTINGS_KEY = 'datanoa.local-mcp-v1'
const STATUS_ID = 'local-mcp'
const PANEL_ID = 'datanoa-panel'
const STUDIO_ID = 'datanoa-studio'
const DEFAULT_PORT = 38337
const MAX_CLIENTS = 32
const MAX_SHARED_PROFILES = 256

type AccessMode = 'blocked' | 'readOnly' | 'readWrite'
type ServerStatus = 'off' | 'listening' | 'error'
type Listener = Awaited<ReturnType<typeof startMcpTransport>>

interface McpSettings {
  enabled: boolean
  port: number
  autoApproveWrites: boolean
  policies: { profileId: string; access: AccessMode }[]
  clients: McpClientGrant[]
}

export interface McpDatabaseExecutor {
  supports(profile: ConnectionProfile): boolean
  canWrite(profile: ConnectionProfile): boolean
  execute(profile: ConnectionProfile, operation: McpDatabaseOperation, lease: McpAccessLease, signal: AbortSignal): Promise<unknown>
}

interface ControllerOptions {
  orca: OrcaWorkerApi
  registerHandler?: WorkerRegisterHandler
  sessions: Pick<SessionManager, 'getStoredConnections' | 'findProfile' | 'getMcpProfileRevision'>
  executor?: McpDatabaseExecutor
  beforeLoad?: Promise<void>
  startTransport?: typeof startMcpTransport
}

interface ProfileStamp {
  name: string
  signature: string
  generation: number
  revision: number
}

class PanelRpcError extends Error {
  constructor(readonly code: 'invalid_params' | 'not_permitted' | 'action_failed') {
    super('Local MCP request could not be completed')
  }
}

function inputRecord(input: unknown, keys: readonly string[]): Record<string, unknown> {
  const value = getRecord(input)
  if (!value || Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    throw new PanelRpcError('invalid_params')
  }
  return value
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1024 && value <= 65535
}

function isAccess(value: unknown): value is AccessMode {
  return value === 'blocked' || value === 'readOnly' || value === 'readWrite'
}

function parseProfileIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_SHARED_PROFILES || !value.every(isMcpIdentifier) ||
      new Set(value).size !== value.length) throw new PanelRpcError('invalid_params')
  return value
}

function parseSettings(input: unknown): McpSettings {
  if (input === null || input === undefined) {
    return { enabled: false, port: DEFAULT_PORT, autoApproveWrites: false, policies: [], clients: [] }
  }
  const raw = getRecord(input)
  if (!raw) throw new PanelRpcError('invalid_params')
  const hasAutoApprove = Object.hasOwn(raw, 'autoApproveWrites')
  const expectedKeys = hasAutoApprove
    ? ['enabled', 'port', 'policies', 'clients', 'autoApproveWrites']
    : ['enabled', 'port', 'policies', 'clients']
  const { enabled, port, policies, clients, autoApproveWrites } = inputRecord(input, expectedKeys)
  if (typeof enabled !== 'boolean' || !isPort(port) || !Array.isArray(policies) || policies.length > MAX_SHARED_PROFILES ||
      !Array.isArray(clients) || clients.length > MAX_CLIENTS ||
      (hasAutoApprove && typeof autoApproveWrites !== 'boolean')) {
    throw new PanelRpcError('invalid_params')
  }
  const checkedPolicies = policies.map((row: unknown) => {
    const { profileId, access } = inputRecord(row, ['profileId', 'access'])
    if (!isMcpIdentifier(profileId) || !isAccess(access)) throw new PanelRpcError('invalid_params')
    return { profileId, access }
  })
  if (new Set(checkedPolicies.map(({ profileId }) => profileId)).size !== checkedPolicies.length) throw new PanelRpcError('invalid_params')
  const checkedClients = clients.map((row: unknown) => {
    const { id, label, digest, profileIds } = inputRecord(row, ['id', 'label', 'digest', 'profileIds'])
    if (!isMcpIdentifier(id) || typeof label !== 'string' || typeof digest !== 'string') throw new PanelRpcError('invalid_params')
    return { id, label, digest, profileIds: parseProfileIds(profileIds) }
  })
  return {
    enabled,
    port,
    autoApproveWrites: typeof autoApproveWrites === 'boolean' ? autoApproveWrites : false,
    policies: checkedPolicies,
    clients: checkedClients,
  }
}

function isSavedProfile(profile: ConnectionProfile): boolean {
  return isMcpIdentifier(profile?.id) && !profile.id.startsWith('ws_') &&
    typeof profile.name === 'string' && profile.name.length > 0 && profile.name.length <= 256
}

function isSavedGlobalProfile(profile: ConnectionProfile): boolean {
  return isSavedProfile(profile) && !profile.workspaceScope
}

function validatePanel(context: PanelRequestContext): void {
  if (context.signal.aborted || !context.panel.id) throw new PanelRpcError('not_permitted')
  const isSidePanel = context.panel.surface === 'panel' && context.panel.contributionId === PANEL_ID
  const isStudio = context.panel.surface === 'editor' && context.panel.contributionId === STUDIO_ID
  if (!isSidePanel && !isStudio) throw new PanelRpcError('not_permitted')
}

function readRowCount(output: unknown): number {
  const rows = getRecord(output)?.rows
  const row: unknown = Array.isArray(rows) ? rows[0] : undefined
  const value: unknown = Array.isArray(row) ? row[0] : getRecord(row)?.row_count
  const count = typeof value === 'number' || typeof value === 'bigint' ||
    (typeof value === 'string' && /^\d+$/.test(value)) ? Number(value) : NaN
  if (!Number.isSafeInteger(count) || count < 0) throw new McpToolError('invalid_adapter_result')
  return count
}

class LocalMcpController {
  private config = parseSettings(null)
  private status: ServerStatus = 'off'
  private listener: Listener | null = null
  private disposed = false
  private transitions = 0
  private profileRevision = 0
  private storageRevision = 0
  private readonly stamps = new Map<string, ProfileStamp>()
  private readonly cursors = new McpCursorPages()
  private readonly disposables: Disposable[] = []
  private access = this.createAccess()
  private tail: Promise<void>
  private closing: Promise<void> = Promise.resolve()

  constructor(private readonly options: ControllerOptions) {
    this.tail = Promise.resolve(options.beforeLoad).then(() => this.load()).catch(() => this.setStatus('error'))
    this.registerPanelHandlers()
    const subscription = options.orca.storage.onDidChange?.(({ key }) => {
      if (key !== SAVED_CONNECTIONS_STORAGE_KEY && key !== 'connections') return
      this.storageRevision += 1
      this.invalidateProfiles()
    })
    if (subscription) this.disposables.push(subscription)
  }

  private createAccess(): McpAccess {
    return new McpAccess({
      onPending: (id) => this.options.orca.panels.post('mcp.approval.requested', { id }),
      onClosed: (id) => this.options.orca.panels.post('mcp.approval.closed', { id }),
      isCurrentProfile: (id, revision) => {
        const stamp = this.stamps.get(id)
        return this.isServing() && stamp?.revision === revision && stamp.generation === this.options.sessions.getMcpProfileRevision(id)
      },
    })
  }

  private isServing(): boolean {
    return !this.disposed && this.transitions === 0 && this.status === 'listening'
  }

  private setStatus(status: ServerStatus): void {
    this.status = status
    this.options.orca.host?.call('statusBar.update', { id: STATUS_ID, visible: status === 'listening' }).catch(() => {})
  }

  private invalidateProfiles(): void {
    for (const id of this.stamps.keys()) this.access.invalidateProfile(id)
    this.stamps.clear()
    this.cursors.clear()
  }

  private async load(): Promise<void> {
    if (this.disposed) return
    const next = parseSettings(await this.options.orca.storage.get(SETTINGS_KEY))
    if (this.disposed) return
    this.access.replaceGrants(next.clients)
    this.config = next
    await this.syncListener()
  }

  private async syncListener(): Promise<void> {
    if (this.listener && (!this.config.enabled || this.listener.port !== this.config.port)) {
      const listener = this.listener
      this.listener = null
      this.setStatus('off')
      await listener.close()
      this.options.orca.log?.(`[MCP] Local MCP server stopped (port ${listener.port})`)
    }
    if (this.disposed || !this.config.enabled) {
      this.setStatus('off')
      return
    }
    if (this.listener) return
    try {
      const listener = await (this.options.startTransport ?? startMcpTransport)({
        port: this.config.port,
        authenticate: (token) => this.isServing() ? this.access.authenticateRequest(token) : null,
        tools: buildMcpToolDefinitions(),
        callTool: this.callTool.bind(this),
      })
      if (this.disposed) {
        await listener.close()
        return
      }
      this.listener = listener
      this.setStatus('listening')
      this.options.orca.log?.(`[MCP] Local MCP server listening on 127.0.0.1:${listener.port}`)
    } catch (err: unknown) {
      const msg = scrubDriverErrorText(err instanceof Error ? err.message : String(err))
      this.options.orca.log?.(`[MCP] Local MCP server failed to listen on port ${this.config.port}: ${msg}`)
      this.setStatus('error')
    }
  }

  private async install(settings: McpSettings): Promise<void> {
    const previous = this.config
    this.invalidateProfiles()
    this.access.replaceGrants(settings.clients)
    this.config = settings
    try {
      await this.options.orca.storage.set(SETTINGS_KEY, {
        enabled: settings.enabled,
        port: settings.port,
        autoApproveWrites: settings.autoApproveWrites === true,
        policies: settings.policies.map((policy) => ({ ...policy })),
        clients: settings.clients.map((client) => ({ ...client, profileIds: [...client.profileIds] })),
      })
    } catch {
      this.access.replaceGrants(previous.clients)
      this.config = { ...previous, enabled: false }
      await this.syncListener()
      this.setStatus('error')
      throw new PanelRpcError('action_failed')
    }
    await this.syncListener()
  }

  private mutate<T>(context: PanelRequestContext, action: () => Promise<T>): Promise<T> {
    this.transitions += 1
    const run = this.tail.then(() => {
      validatePanel(context)
      if (this.disposed) throw new PanelRpcError('not_permitted')
      return action()
    }).finally(() => { this.transitions -= 1 })
    this.tail = run.then(() => {}, () => {})
    return run
  }

  private getAccess(profile: ConnectionProfile): AccessMode {
    const access = this.config.policies.find((policy) => policy.profileId === profile.id)?.access ?? 'readOnly'
    return access === 'readWrite' && profile.readOnly ? 'readOnly' : access
  }

  private supports(profile: ConnectionProfile): boolean {
    return !profile.sshEnabled && !profile.workspaceScope && this.options.executor?.supports(profile) === true
  }

  private getUnsupportedReasonCode(profile: ConnectionProfile): McpUnsupportedReasonCode {
    if (!isMcpSupportedEngineId(profile.driver)) return 'engine'
    if (profile.workspaceScope) return 'workspace_scope'
    if (profile.sshEnabled) return 'ssh'
    if (typeof profile.options === 'string' && profile.options.trim().length > 0) return 'options'
    return 'config'
  }

  private profileRows(profiles: readonly ConnectionProfile[]) {
    return profiles.filter(isSavedProfile).map((profile) => {
      const folder = typeof profile.folder === 'string' ? profile.folder.trim() : ''
      const supported = this.supports(profile)
      return {
        id: profile.id, name: profile.name, driver: profile.driver,
        ...(folder ? { folder } : {}),
        access: this.getAccess(profile),
        supported, writable: supported && this.options.executor?.canWrite(profile) === true,
        ...(!supported ? { unsupportedReasonCode: this.getUnsupportedReasonCode(profile) } : {}),
      }
    })
  }

  private registerPanelHandlers(): void {
    const handle = this.options.registerHandler ?? this.options.orca.panels.handle.bind(this.options.orca.panels)
    const register = (name: string, handler: (input: unknown, context: PanelRequestContext) => unknown) => {
      this.disposables.push(handle(name, (input, context) => {
        validatePanel(context)
        if (this.disposed) throw new PanelRpcError('not_permitted')
        return handler(input, context)
      }))
    }
    register('mcp.settings.get', async (input, context) => {
      inputRecord(input, [])
      await this.tail
      const profiles = await this.options.sessions.getStoredConnections()
      validatePanel(context)
      if (this.disposed) throw new PanelRpcError('not_permitted')
      return {
        enabled: this.config.enabled, port: this.config.port, autoApproveWrites: this.config.autoApproveWrites,
        status: this.status,
        endpoint: this.listener ? `http://127.0.0.1:${this.listener.port}/mcp` : null,
        profiles: this.profileRows(profiles),
        clients: this.config.clients.map(({ id, label, profileIds }) => ({ id, label, profileIds })),
      }
    })
    register('mcp.settings.save', (input, context) => {
      const raw = getRecord(input)
      if (!raw) throw new PanelRpcError('invalid_params')
      const hasAutoApprove = Object.hasOwn(raw, 'autoApproveWrites')
      const expectedKeys = hasAutoApprove ? ['enabled', 'port', 'autoApproveWrites'] : ['enabled', 'port']
      const { enabled, port, autoApproveWrites } = inputRecord(input, expectedKeys)
      if (typeof enabled !== 'boolean' || !isPort(port) || (hasAutoApprove && typeof autoApproveWrites !== 'boolean')) {
        throw new PanelRpcError('invalid_params')
      }
      return this.mutate(context, async () => {
        await this.install({
          ...this.config,
          enabled,
          port,
          autoApproveWrites: typeof autoApproveWrites === 'boolean' ? autoApproveWrites : this.config.autoApproveWrites,
        })
        return { ok: this.status !== 'error', status: this.status }
      })
    })
    register('mcp.profile.set', (input, context) => {
      const { profileId, access } = inputRecord(input, ['profileId', 'access'])
      if (!isMcpIdentifier(profileId) || !isAccess(access)) throw new PanelRpcError('invalid_params')
      return this.mutate(context, async () => {
        const profile = await this.options.sessions.findProfile(profileId)
        validatePanel(context)
        if (!profile || !isSavedGlobalProfile(profile)) throw new PanelRpcError('invalid_params')
        const policies = this.config.policies.filter((policy) => policy.profileId !== profileId)
        if (access !== 'readOnly') policies.push({ profileId, access })
        if (policies.length > MAX_SHARED_PROFILES) throw new PanelRpcError('invalid_params')
        await this.install({ ...this.config, policies })
        return { ok: true }
      })
    })
    register('mcp.client.create', (input, context) => {
      const { label, profileIds: value } = inputRecord(input, ['label', 'profileIds'])
      const profileIds = parseProfileIds(value)
      if (typeof label !== 'string' || !profileIds.length) throw new PanelRpcError('invalid_params')
      return this.mutate(context, async () => {
        const profiles = this.profileRows(await this.options.sessions.getStoredConnections())
        validatePanel(context)
        if (this.config.clients.length >= MAX_CLIENTS ||
            !profileIds.every((id) => profiles.some((profile) => profile.id === id && profile.supported && profile.access !== 'blocked'))) {
          throw new PanelRpcError('invalid_params')
        }
        let created: ReturnType<typeof createMcpGrant>
        try {
          created = createMcpGrant(label, profileIds)
        } catch (err) {
          if (err instanceof McpAccessError && err.code === 'invalid_grants') {
            throw new PanelRpcError('invalid_params')
          }
          throw err
        }
        await this.install({ ...this.config, clients: [...this.config.clients, created.grant] })
        return { token: created.token }
      })
    })
    register('mcp.client.revoke', (input, context) => {
      const { clientId } = inputRecord(input, ['clientId'])
      if (!isMcpIdentifier(clientId)) throw new PanelRpcError('invalid_params')
      return this.mutate(context, async () => {
        await this.install({ ...this.config, clients: this.config.clients.filter((client) => client.id !== clientId) })
        return { ok: true }
      })
    })
    register('mcp.approval.claim', (input, context) => {
      const { id } = inputRecord(input, ['id'])
      if (!isMcpIdentifier(id)) throw new PanelRpcError('invalid_params')
      const value = this.access.claim(id, context.panel.id)
      if (!value) return null
      return {
        id: value.id, clientLabel: value.clientLabel, profileId: value.profileId,
        profileName: this.stamps.get(value.profileId)?.name ?? value.profileId,
        mode: value.mode, preview: value.preview,
      }
    })
    register('mcp.approval.resolve', (input, context) => {
      const { id, approved } = inputRecord(input, ['id', 'approved'])
      if (!isMcpIdentifier(id) || typeof approved !== 'boolean') throw new PanelRpcError('invalid_params')
      return { ok: this.access.resolve(id, context.panel.id, approved) }
    })
  }

  private assertAuthenticated(subject: string, signal: AbortSignal): string {
    if (signal.aborted) throw new McpToolError('aborted')
    const clientId = this.isServing() ? this.access.resolveAuthenticatedRequest(subject) : null
    if (!clientId) throw new McpToolError('forbidden')
    return clientId
  }

  private async getProfile(subject: string, id: string, signal: AbortSignal, write = false) {
    const generation = this.options.sessions.getMcpProfileRevision(id)
    const storageRevision = this.storageRevision
    const profile = await this.options.sessions.findProfile(id)
    const clientId = this.assertAuthenticated(subject, signal)
    if (generation !== this.options.sessions.getMcpProfileRevision(id) || storageRevision !== this.storageRevision) {
      throw new McpToolError('stale_authorization')
    }
    if (!profile || !isSavedGlobalProfile(profile) || !this.supports(profile) || !this.access.hasGrant(clientId, id)) {
      throw new McpToolError('forbidden')
    }
    const access = this.getAccess(profile)
    if (write && (profile.readOnly || access !== 'readWrite')) throw new McpToolError('ACCESS_DENIED')
    if (access === 'blocked') throw new McpToolError('forbidden')
    const signature = JSON.stringify(profile)
    const existing = this.stamps.get(id)
    if (existing?.signature === signature && existing.generation === generation) return { profile, access, revision: existing.revision }
    this.access.invalidateProfile(id)
    const revision = ++this.profileRevision
    this.stamps.set(id, { name: profile.name, signature, generation, revision })
    return { profile, access, revision }
  }

  private async listConnections(subject: string, args: Record<string, unknown>, signal: AbortSignal) {
    const profiles = await this.options.sessions.getStoredConnections()
    const clientId = this.assertAuthenticated(subject, signal)
    const candidates = this.profileRows(profiles).filter(({ id, supported, access }) =>
      supported && access !== 'blocked' && this.access.hasGrant(clientId, id))
    const rows = candidates.map(({ id, name, driver, access, writable }) => {
      const noSql = driver === 'mongodb' || driver === 'redis'
      const capabilities = ['catalog', noSql ? 'read_nosql' : 'read_sql']
      const effectiveAccess = access === 'readWrite' && !writable ? 'readOnly' : access
      if (effectiveAccess === 'readWrite') capabilities.push(noSql ? 'write_nosql' : 'write_sql')
      return { id, name, driver, access: effectiveAccess, capabilities }
    })
    const limit = pageLimit(args.limit)
    const scope = JSON.stringify(['list_connections', limit, rows])
    const offset = this.cursors.offset(args.cursor, subject, scope)
    const items = rows.slice(offset, offset + limit)
    return { items, nextCursor: offset + items.length < rows.length ? this.cursors.next(subject, scope, offset + items.length) : null }
  }

  private async callTool(
    subject: string, name: string, args: Record<string, unknown>, signal: AbortSignal, markDispatched?: () => void,
  ): Promise<unknown> {
    const clientId = this.assertAuthenticated(subject, signal)
    validateToolArguments(name, args)
    if (name === 'list_connections') return this.listConnections(subject, args, signal)
    const id = args.connectionId
    const executor = this.options.executor
    if (!isMcpIdentifier(id)) throw new McpToolError('invalid_arguments')
    if (!executor || !this.access.hasGrant(clientId, id)) throw new McpToolError('forbidden')
    const write = name === 'write_sql' || name === 'write_nosql'
    const { profile, access, revision } = await this.getProfile(subject, id, signal, write)
    if (write && !executor.canWrite(profile)) throw new McpToolError('write_unsupported')
    const limit = pageLimit(name === 'browse_table' ? undefined : args.limit)
    const scope = JSON.stringify([name, id, revision, limit, args.database, args.schema, args.name, args.objectType, args.types])
    const offset = this.cursors.offset(args.cursor, subject, scope)
    const { operation, mode, preview, destructive } = buildDatabaseOperation(profile, name, args, offset, limit)
    try {
      const lease = await this.access.authorize({
        clientId, authenticatedSubject: subject, profileId: id, revision, access, profileReadOnly: !!profile.readOnly,
        mode, preview, destructive, autoApproveWrites: this.config.autoApproveWrites === true, signal,
      })
      const trackedLease: McpAccessLease = {
        assertCurrent: () => lease.assertCurrent(),
        consumeForDispatch: () => {
          lease.consumeForDispatch()
          markDispatched?.()
        },
        isDispatched: () => lease.isDispatched(),
      }
      const current = await this.getProfile(subject, id, signal, write)
      trackedLease.assertCurrent()
      const output = await executor.execute(current.profile, operation, trackedLease, signal)
      if (mode === 'read') trackedLease.assertCurrent()
      if (name === 'count_rows') return { rowCount: readRowCount(output), table: args.table }
      if (operation.kind !== 'schemas' && operation.kind !== 'objects' && operation.kind !== 'describe') return output
      const { items, hasMore } = serializeCatalogPage(operation, output)
      const types = operation.kind === 'objects' ? operation.types : undefined
      const filtered = types ? items.filter((item) => 'kind' in item && types.some((type) => type === item.kind)) : items
      return { items: filtered, nextCursor: hasMore ? this.cursors.next(subject, scope, offset + items.length) : null }
    } catch (error) {
      if (error instanceof McpAccessError) throw new McpToolError(error.code)
      if (error instanceof DatabaseDriverError) {
        const scrubbed = scrubDriverErrorText(error.message)
        const htmlLike = /<\/?(?:html|head|body|title|pre|div|h1|script|style|!doctype)\b/i.test(scrubbed)
        throw new McpToolError(
          error.code,
          htmlLike ? 'Database endpoint returned an unreadable HTTP error response' : scrubbed
        )
      }
      throw error
    }
  }

  beginTeardown(): void {
    if (this.disposed) return
    this.disposed = true
    this.invalidateProfiles()
    this.access.dispose()
    for (const disposable of this.disposables.splice(0)) disposable.dispose()
    const listener = this.listener
    this.listener = null
    if (listener) {
      this.options.orca.log?.('[MCP] Local MCP server stopped')
    }
    this.closing = listener?.close().catch(() => {}) ?? Promise.resolve()
    this.setStatus('off')
  }

  async dispose(): Promise<void> {
    this.beginTeardown()
    await Promise.all([this.closing, this.tail])
  }
}

export function createLocalMcpController(options: ControllerOptions) {
  return new LocalMcpController(options)
}
