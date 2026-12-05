import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import { sanitizeJsonPayload } from '../protocol'
import { DATANOA_APP_VERSION } from '../shared-constants'
import { DriverManager } from '../drivers/driver-manager'
import { CopyImportRegistry } from './copy-import-registry'
import { ErLayoutStateStore } from './er-layout-state-store'
import { PageChunkStore } from './page-chunk-store'
import { createLocalMcpController } from './mcp/controller'
import { createMcpDatabaseExecutor } from './mcp/database'
import { registerAiHandlers, type AiHandlersController } from './rpc-ai'
import { registerConnectionHandlers, type ConnectionHandlersController } from './rpc-connections'
import { registerDataAndSchemaHandlers } from './rpc-data-schema'
import { registerQueryAndTxHandlers } from './rpc-query-tx'
import { SchemaCatalog } from './schema-catalog'
import { SessionManager } from './session-manager'
import { SshHostKeyChallengeStore } from './ssh-host-key-challenge-store'
import { StudioTabRegistry } from './studio-tab-registry'
import { TableDisplayStateStore } from './table-display-state-store'
import { TxOwnershipController } from './tx-ownership'
import {
  computePhysicalTargetKey,
  doesManagedDocPathMatchProfile,
  normalizeManagedStudioDocPath,
} from './connection-identity'
import { createLoggedOrcaApi, registerLogHandlers, WorkerLogBuffer } from './worker-logs'
import {
  claimStudioOpenIntentForPanel,
  cleanupSupersededDocIfUnused,
  clearInMemoryUiSessionSnapshots,
  clearUiDataCacheForConnection,
  createQueryRuntimeTracker,
  createStudioNavTokenConsumer,
  createStudioOpenIntentStore,
  fitResponseWithinOrcaIpcLimit,
  flushHostConfigBackupWrites,
  isLegacyStudioDocPath,
  isStudioOpenIntentAliasCurrent,
  normalizeOrcaWorkerError,
  openStudioDocumentInOrca,
  readStudioOpenIntentForPanel,
  resolveWorkspaceManagedDocPathByKey,
  type WorkerRegisterHandler,
} from './worker-utils'

export {
  detectWorkspaceEnvConnections,
  discoverWorkspaceSqliteFiles,
  isBlockedScanRoot,
  resolveSqliteFilePath,
  scanDirectoryForSqliteFiles,
} from './discovery'
export { SessionManager } from './session-manager'

interface WorkerSshManagerHandle {
  dispose: () => void
}

let currentSshManager: WorkerSshManagerHandle | null = null
let currentSessionManager: SessionManager | null = null
let currentSchemaCatalog: SchemaCatalog | null = null
let currentCopyImportRegistry: CopyImportRegistry | null = null
let currentTableDisplayStateStore: TableDisplayStateStore | null = null
let currentErLayoutStateStore: ErLayoutStateStore | null = null
let currentPageChunkStore: PageChunkStore | null = null
let currentAiController: AiHandlersController | null = null
let currentTxOwnership: TxOwnershipController | null = null
let currentConnController: ConnectionHandlersController | null = null
let currentMcpController: ReturnType<typeof createLocalMcpController> | null = null
let currentLogBuffer: WorkerLogBuffer | null = null
let prevTeardownPromise: Promise<void> = Promise.resolve()
let activationGeneration = 0
const queryTracker = createQueryRuntimeTracker()
const studioOpenIntents = createStudioOpenIntentStore()
const studioTabRegistry = new StudioTabRegistry()

function captureAndResetWorkerHandles() {
  const prev = {
    aiController: currentAiController,
    connController: currentConnController,
    mcpController: currentMcpController,
    txOwnership: currentTxOwnership,
    copyImportRegistry: currentCopyImportRegistry,
    schemaCatalog: currentSchemaCatalog,
    tableDisplayStateStore: currentTableDisplayStateStore,
    erLayoutStateStore: currentErLayoutStateStore,
    pageChunkStore: currentPageChunkStore,
    sessionManager: currentSessionManager,
    sshManager: currentSshManager,
    logBuffer: currentLogBuffer,
  }
  currentAiController = null
  currentConnController = null
  currentMcpController = null
  currentTxOwnership = null
  currentCopyImportRegistry = null
  currentSchemaCatalog = null
  currentTableDisplayStateStore = null
  currentErLayoutStateStore = null
  currentPageChunkStore = null
  currentSessionManager = null
  currentSshManager = null
  currentLogBuffer = null
  prev.tableDisplayStateStore?.beginTeardown()
  prev.erLayoutStateStore?.beginTeardown()
  prev.mcpController?.beginTeardown()
  return prev
}

async function disposeCapturedHandles(
  prev: ReturnType<typeof captureAndResetWorkerHandles>
): Promise<void> {
  prev.aiController?.dispose()
  prev.connController?.clearDetectedCandidates()
  prev.txOwnership?.clearAll()
  await prev.mcpController?.dispose()
  await prev.copyImportRegistry?.dispose()
  prev.schemaCatalog?.dispose()
  await prev.tableDisplayStateStore?.flush()
  prev.tableDisplayStateStore?.dispose()
  await prev.erLayoutStateStore?.flush()
  prev.erLayoutStateStore?.dispose()
  prev.pageChunkStore?.clear()
  await prev.sessionManager?.closeAll()
  prev.sshManager?.dispose()
  await flushHostConfigBackupWrites()
  prev.logBuffer?.dispose()
}

export default function activate(rawOrca: OrcaWorkerApi): void {
  const myGeneration = ++activationGeneration
  const prevHandles = captureAndResetWorkerHandles()
  const hasPrev = Object.values(prevHandles).some(Boolean)
  if (hasPrev) {
    prevTeardownPromise = prevTeardownPromise
      .then(() => disposeCapturedHandles(prevHandles))
      .catch(() => {})
  }
  const waitForPrevTeardown = prevTeardownPromise
  const isActivationCurrent = () => activationGeneration === myGeneration

  const logBuffer = new WorkerLogBuffer()
  currentLogBuffer = logBuffer
  const orca = createLoggedOrcaApi(rawOrca, logBuffer)
  orca.log(`[Worker] Datanoa worker activated (v${DATANOA_APP_VERSION})`)

  // Acyclic DAG creation:
  // sshManager/challengeStore -> sessionManager -> schemaCatalog & copyImportRegistry;
  // tableDisplayStateStore & erLayoutStateStore -> rpc handlers
  const challengeStore = new SshHostKeyChallengeStore()
  const sshManager: WorkerSshManagerHandle = {
    dispose: () => {
      challengeStore.dispose()
    },
  }
  currentSshManager = sshManager

  let schemaCatalogRef: SchemaCatalog | null = null
  let copyImportRef: CopyImportRegistry | null = null
  let pageChunkStoreRef: PageChunkStore | null = null

  const sessionManager = new SessionManager(orca, {
    challengeStore,
    onSessionClosed: async (connectionId) => {
      await copyImportRef?.abortByConnection(connectionId, 'Session closed')
      schemaCatalogRef?.onSessionClosed(connectionId)
      pageChunkStoreRef?.releaseByConnection(connectionId)
      await clearUiDataCacheForConnection(connectionId)
    },
  })
  currentSessionManager = sessionManager

  const driverManager = new DriverManager(orca.storage, (message) => orca.log(message))
  sessionManager.setDriverManager(driverManager)

  // Wrap orca.panels.handle so every returned value is guaranteed to be strict JSON
  // (no undefined keys, no null-prototype objects from node:sqlite, no BigInt/Uint8Array)
  const rawHandle = orca.panels.handle.bind(orca.panels)
  const registerHandler = ((
    name: Parameters<typeof orca.panels.handle>[0],
    handler: (input: never, ctx: PanelRequestContext) => unknown
  ) => {
    return rawHandle(name as never, async (input: unknown, ctx: PanelRequestContext) => {
      if (ctx?.panel?.surface === 'editor' && ctx.panel.id) {
        studioTabRegistry.touchPanel(ctx.panel.id)
      }
      try {
        const res = await handler(input as never, ctx)
        return fitResponseWithinOrcaIpcLimit(sanitizeJsonPayload(res)) as never
      } catch (err: unknown) {
        throw normalizeOrcaWorkerError(err)
      }
    })
  }) as WorkerRegisterHandler

  currentMcpController = createLocalMcpController({
    orca,
    registerHandler,
    sessions: sessionManager,
    executor: createMcpDatabaseExecutor(sessionManager),
    beforeLoad: waitForPrevTeardown,
  })

  const schemaCatalog = new SchemaCatalog({ sessionManager })
  schemaCatalogRef = schemaCatalog
  currentSchemaCatalog = schemaCatalog

  const copyImportRegistry = new CopyImportRegistry()
  copyImportRef = copyImportRegistry
  currentCopyImportRegistry = copyImportRegistry

  const tableDisplayStateStore = new TableDisplayStateStore({
    orca,
    beforeLoad: () => waitForPrevTeardown,
    isActive: isActivationCurrent,
  })
  currentTableDisplayStateStore = tableDisplayStateStore

  const erLayoutStateStore = new ErLayoutStateStore({
    orca,
    beforeLoad: () => waitForPrevTeardown,
    isActive: isActivationCurrent,
  })
  currentErLayoutStateStore = erLayoutStateStore

  const pageChunkStore = new PageChunkStore()
  pageChunkStoreRef = pageChunkStore
  currentPageChunkStore = pageChunkStore

  const txOwnership = new TxOwnershipController()
  currentTxOwnership = txOwnership

  const aiController = registerAiHandlers({
    orca,
    registerHandler,
    sessionManager,
    schemaCache: schemaCatalog,
  })
  currentAiController = aiController

  currentConnController = registerConnectionHandlers({
    orca,
    registerHandler,
    sessionManager,
    driverManager,
    schemaCache: schemaCatalog,
    challengeStore,
    tableDisplayStateStore,
    erLayoutStateStore,
    studioTabRegistry,
    studioOpenIntents,
  })
  registerDataAndSchemaHandlers({
    orca,
    registerHandler,
    sessionManager,
    schemaCache: schemaCatalog,
    txOwnership,
    copyImportRegistry,
    tableDisplayStateStore,
    erLayoutStateStore,
    pageChunkStore,
  })
  registerQueryAndTxHandlers({
    orca,
    registerHandler,
    sessionManager,
    tracker: queryTracker,
    schemaCache: schemaCatalog,
    txOwnership,
    copyImportRegistry,
    onHistoryChanged: aiController.invalidateHistoryCache,
  })

  const consumeStudioNavToken = createStudioNavTokenConsumer(orca)
  registerLogHandlers(registerHandler, logBuffer)
  registerHandler('studio.open', async (input) => {
    return await openStudioDocumentInOrca(
      orca,
      input,
      sessionManager,
      studioOpenIntents,
      studioTabRegistry
    )
  })
  registerHandler('studio.registerTab', async (input, ctx) => {
    if (ctx?.panel?.surface !== 'editor' || !ctx.panel.id) {
      return { ok: true as const, status: 'active' as const }
    }
    const workspaceId = typeof input?.workspaceId === 'string' ? input.workspaceId.trim() : ''
    const rawDocPath = typeof input?.docPath === 'string' ? input.docPath.trim() : ''
    const documentKey = typeof input?.documentKey === 'string' ? input.documentKey.trim() : ''
    const connectionId = typeof input?.connectionId === 'string' ? input.connectionId.trim() : ''
    const isManagedDoc = Boolean(input?.isManagedDoc)

    if (documentKey) {
      const superseded = studioTabRegistry.getSupersededRecord(documentKey)
      if (superseded) {
        return {
          ok: true as const,
          status: 'superseded' as const,
          activeDocPath: superseded.newDocPath,
          activeConnectionId: superseded.connectionId,
          activeConnectionName: superseded.newConnectionName,
          reason: 'renamed' as const,
        }
      }
    }

    // Authoritatively resolve the real `.datanoa/<name>.datanoa` path from storage/disk by
    // unique `documentKey` first, because Orca's sandboxed `orca/frame` API does not expose file
    // paths to custom editor iframes. Only fall back to client-supplied path when unknown on disk.
    const authoritativeDocPath =
      workspaceId && documentKey
        ? await resolveWorkspaceManagedDocPathByKey(orca, workspaceId, documentKey)
        : ''
    const docPath = authoritativeDocPath || normalizeManagedStudioDocPath(rawDocPath)

    if (!workspaceId || !connectionId || !isManagedDoc || !docPath) {
      return { ok: true as const, status: 'active' as const }
    }

    const profile = await sessionManager.findProfile(connectionId)
    if (!profile || studioTabRegistry.isConnectionDeleted(connectionId)) {
      studioTabRegistry.unregisterByPanel(ctx.panel.id)
      return {
        ok: true as const,
        status: 'deleted' as const,
        reason: 'deleted' as const,
      }
    }

    const incomingIsNamedTab = !isLegacyStudioDocPath(docPath)

    // Reject stale pre-rename tabs (e.g. `.datanoa/redis.datanoa` after connection renamed to `av`)
    // so they never hijack StudioTabRegistry or get refocused from Side Panel.
    if (incomingIsNamedTab && !doesManagedDocPathMatchProfile(docPath, profile)) {
      studioTabRegistry.unregisterByPanel(ctx.panel.id)
      const existingCurrent = studioTabRegistry.findLiveTabByConnection(
        workspaceId,
        connectionId,
        ctx.panel.id
      )
      return {
        ok: true as const,
        status: 'superseded' as const,
        activeDocPath: existingCurrent?.docPath || undefined,
        activeConnectionId: connectionId,
        activeConnectionName: profile.name,
        reason: 'renamed' as const,
      }
    }

    // Perform duplicate checks + registration synchronously in one JS turn (zero await between
    // check and register) so concurrent studio.registerTab calls cannot race and both become active.
    const existingSameConn = studioTabRegistry.findLiveTabByConnection(
      workspaceId,
      connectionId,
      ctx.panel.id
    )
    if (existingSameConn) {
      const safeExistingPath = normalizeManagedStudioDocPath(existingSameConn.docPath)
      if (incomingIsNamedTab && isLegacyStudioDocPath(safeExistingPath)) {
        studioTabRegistry.markTabsSuperseded(
          workspaceId,
          existingSameConn.connectionId,
          safeExistingPath,
          docPath,
          profile.name
        )
        try {
          orca.panels?.post?.('studio.tabSuperseded', {
            workspaceId,
            connectionId: existingSameConn.connectionId,
            oldDocPath: safeExistingPath,
            oldDocumentKey: existingSameConn.documentKey,
            newDocPath: docPath,
            newConnectionName: profile.name,
          })
        } catch {
          // Optional event bus
        }
      } else {
        if (safeExistingPath) {
          try {
            await orca.host.call('editor.open', {
              workspaceId,
              path: safeExistingPath,
            })
          } catch {
            // Best-effort focus original tab
          }
        }
        return {
          ok: true as const,
          status: 'duplicate' as const,
          activeDocPath: safeExistingPath || undefined,
          activeConnectionId: existingSameConn.connectionId,
          activeConnectionName: profile.name,
          reason: 'same-connection' as const,
        }
      }
    }

    const physicalTargetKey = computePhysicalTargetKey(profile)
    const existingSameTarget = physicalTargetKey
      ? studioTabRegistry.findLiveTabByPhysicalTarget(
          workspaceId,
          physicalTargetKey,
          ctx.panel.id
        )
      : null
    if (existingSameTarget) {
      const safeTargetPath = normalizeManagedStudioDocPath(existingSameTarget.docPath)
      if (incomingIsNamedTab && isLegacyStudioDocPath(safeTargetPath)) {
        studioTabRegistry.markTabsSuperseded(
          workspaceId,
          existingSameTarget.connectionId,
          safeTargetPath,
          docPath,
          profile.name
        )
        try {
          orca.panels?.post?.('studio.tabSuperseded', {
            workspaceId,
            connectionId: existingSameTarget.connectionId,
            oldDocPath: safeTargetPath,
            oldDocumentKey: existingSameTarget.documentKey,
            newDocPath: docPath,
            newConnectionName: profile.name,
          })
        } catch {
          // Optional event bus
        }
      } else {
        const existingProfile = await sessionManager.findProfile(existingSameTarget.connectionId)
        if (safeTargetPath) {
          try {
            await orca.host.call('editor.open', {
              workspaceId,
              path: safeTargetPath,
            })
          } catch {
            // Best-effort focus original tab
          }
        }
        return {
          ok: true as const,
          status: 'duplicate' as const,
          activeDocPath: safeTargetPath || undefined,
          activeConnectionId: existingSameTarget.connectionId,
          activeConnectionName: existingProfile?.name || existingSameTarget.connectionId,
          reason: 'same-target' as const,
        }
      }
    }

    studioTabRegistry.register({
      panelId: ctx.panel.id,
      workspaceId,
      docPath,
      documentKey: documentKey || ctx.panel.id,
      connectionId,
      physicalTargetKey,
      isManagedDoc,
    })
    return {
      ok: true as const,
      status: 'active' as const,
      activeDocPath: docPath,
      activeConnectionId: connectionId,
      activeConnectionName: profile.name,
    }
  })
  registerHandler('studio.heartbeatTab', async (input, ctx) => {
    if (ctx?.panel?.surface !== 'editor' || !ctx.panel.id) {
      return { ok: true, status: 'active' as const }
    }
    const documentKey = typeof input?.documentKey === 'string' ? input.documentKey.trim() : ''
    const connectionId = typeof input?.connectionId === 'string' ? input.connectionId.trim() : ''
    if (documentKey) {
      const superseded = studioTabRegistry.getSupersededRecord(documentKey)
      if (superseded) {
        return {
          ok: true,
          status: 'superseded' as const,
          activeDocPath: superseded.newDocPath,
          activeConnectionName: superseded.newConnectionName,
        }
      }
    }
    if (connectionId && studioTabRegistry.isConnectionDeleted(connectionId)) {
      studioTabRegistry.unregisterByPanel(ctx.panel.id)
      return { ok: true, status: 'deleted' as const }
    }
    const liveTab = studioTabRegistry.getTabByPanel(ctx.panel.id)
    if (liveTab && connectionId) {
      const profile = await sessionManager.findProfile(connectionId)
      if (!profile) {
        studioTabRegistry.unregisterByPanel(ctx.panel.id)
        return { ok: true, status: 'deleted' as const }
      }
      if (!isLegacyStudioDocPath(liveTab.docPath) && !doesManagedDocPathMatchProfile(liveTab.docPath, profile)) {
        studioTabRegistry.unregisterByPanel(ctx.panel.id)
        return {
          ok: true,
          status: 'superseded' as const,
          activeConnectionName: profile.name,
        }
      }
    }
    studioTabRegistry.touchPanel(ctx.panel.id)
    return { ok: true, status: 'active' as const }
  })
  registerHandler('studio.unregisterTab', async (input, ctx) => {
    if (ctx?.panel?.surface === 'editor' && ctx.panel.id) {
      const prevTab = studioTabRegistry.getTabByPanel(ctx.panel.id)
      studioTabRegistry.unregisterByPanel(ctx.panel.id)
      const docKey =
        prevTab?.documentKey ||
        (typeof input?.documentKey === 'string' ? input.documentKey.trim() : '')
      const superseded = studioTabRegistry.consumeSupersededForPanel(ctx.panel.id, docKey || undefined)
      if (superseded) {
        await cleanupSupersededDocIfUnused(orca, studioTabRegistry, superseded)
      }
    }
    return { ok: true as const }
  })
  registerHandler('studio.readOpenIntent', async (input, ctx) => {
    const query = input ?? {}
    const intent = readStudioOpenIntentForPanel(studioOpenIntents, query, ctx)
    if (!intent || !(await isStudioOpenIntentAliasCurrent(orca, query, intent))) return null
    return studioOpenIntents.read(query) === intent ? intent : null
  })
  registerHandler('studio.claimOpenIntent', async (input, ctx) => {
    return await claimStudioOpenIntentForPanel(
      studioOpenIntents,
      input ?? {},
      ctx,
      consumeStudioNavToken,
      orca
    )
  })
  registerHandler('studio.navToken.consume', async (input) => {
    return await consumeStudioNavToken(input?.navToken ?? '')
  })

  orca.commands.register('datanoa.openSqliteFile', async () => {
    orca.log('Datanoa: openSqliteFile command invoked')
    await openStudioDocumentInOrca(orca, undefined, sessionManager, studioOpenIntents, studioTabRegistry)
  })

  orca.commands.register('datanoa.newQuery', async () => {
    orca.log('Datanoa: newQuery command invoked')
    await openStudioDocumentInOrca(orca, undefined, sessionManager, studioOpenIntents, studioTabRegistry)
  })
}

export async function deactivate(): Promise<void> {
  activationGeneration += 1
  const prevHandles = captureAndResetWorkerHandles()
  queryTracker.clear()
  studioOpenIntents.clear()
  studioTabRegistry.clear()
  clearInMemoryUiSessionSnapshots()
  prevTeardownPromise = prevTeardownPromise
    .then(() => disposeCapturedHandles(prevHandles))
    .catch(() => {})
  await prevTeardownPromise
}
