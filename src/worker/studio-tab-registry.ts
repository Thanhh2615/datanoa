// src/worker/studio-tab-registry.ts
// Tracks live Datanoa Studio editor tabs per workspace in worker memory to enforce strict
// single-tab-per-connection and single-tab-per-physical-DB deduplication across Orca Host API 1.10.

import { workspaceIdsMatch } from '../shared-workspace-id'

export interface RegisteredStudioTab {
  panelId: string
  workspaceId: string
  docPath: string
  documentKey: string
  connectionId: string
  physicalTargetKey: string
  isManagedDoc: boolean
  lastSeenAt: number
}

export interface SupersededTabRecord {
  panelId?: string
  workspaceId: string
  connectionId: string
  oldDocPath: string
  newDocPath: string
  newConnectionName: string
  at: number
}

// 5 minutes stays comfortably above Electron/Chromium background-tab timer throttling (>= 60s)
// while explicit tab close still unregisters immediately via `studio.unregisterTab`.
const DEFAULT_STUDIO_TAB_TTL_MS = 5 * 60_000
const MAX_SUPERSEDED_RECORDS = 100
const MAX_DELETED_CONNECTION_RECORDS = 200
const DELETED_CONNECTION_TTL_MS = 10 * 60_000

export class StudioTabRegistry {
  private readonly tabsByPanel = new Map<string, RegisteredStudioTab>()
  private readonly supersededByDocKey = new Map<string, SupersededTabRecord>()
  private readonly deletedConnections = new Map<string, number>()
  private readonly ttlMs: number

  constructor(ttlMs = DEFAULT_STUDIO_TAB_TTL_MS) {
    this.ttlMs = Math.max(5_000, Math.trunc(ttlMs))
  }

  private pruneExpired(now = Date.now()): void {
    for (const [panelId, tab] of this.tabsByPanel.entries()) {
      if (now - tab.lastSeenAt > this.ttlMs) {
        this.tabsByPanel.delete(panelId)
      }
    }
    while (this.supersededByDocKey.size > MAX_SUPERSEDED_RECORDS) {
      const oldest = this.supersededByDocKey.keys().next().value
      if (oldest === undefined) break
      this.supersededByDocKey.delete(oldest)
    }
    for (const [connId, deletedAt] of this.deletedConnections.entries()) {
      if (now - deletedAt > DELETED_CONNECTION_TTL_MS) {
        this.deletedConnections.delete(connId)
      }
    }
    while (this.deletedConnections.size > MAX_DELETED_CONNECTION_RECORDS) {
      const oldest = this.deletedConnections.keys().next().value
      if (oldest === undefined) break
      this.deletedConnections.delete(oldest)
    }
  }

  touchPanel(panelId: string | undefined, now = Date.now()): void {
    if (!panelId) return
    const existing = this.tabsByPanel.get(panelId)
    if (existing) {
      existing.lastSeenAt = now
    }
  }

  register(tab: Omit<RegisteredStudioTab, 'lastSeenAt'>, now = Date.now()): void {
    this.pruneExpired(now)
    this.deletedConnections.delete(tab.connectionId)
    this.tabsByPanel.set(tab.panelId, {
      ...tab,
      lastSeenAt: now,
    })
  }

  unregisterByPanel(panelId: string | undefined): void {
    if (!panelId) return
    this.tabsByPanel.delete(panelId)
  }

  getTabByPanel(panelId: string | undefined, now = Date.now()): RegisteredStudioTab | null {
    this.pruneExpired(now)
    if (!panelId) return null
    return this.tabsByPanel.get(panelId) ?? null
  }

  hasLiveTabAtPath(workspaceId: string, docPath: string, now = Date.now()): boolean {
    this.pruneExpired(now)
    if (!workspaceId || !docPath) return false
    const targetLower = docPath.toLowerCase()
    for (const tab of this.tabsByPanel.values()) {
      if (
        workspaceIdsMatch(tab.workspaceId, workspaceId) &&
        tab.docPath.toLowerCase() === targetLower
      ) {
        return true
      }
    }
    return false
  }

  findLiveTabByConnection(
    workspaceId: string,
    connectionId: string,
    excludePanelId?: string,
    now = Date.now()
  ): RegisteredStudioTab | null {
    this.pruneExpired(now)
    if (!workspaceId || !connectionId) return null
    for (const tab of this.tabsByPanel.values()) {
      if (excludePanelId && tab.panelId === excludePanelId) continue
      if (workspaceIdsMatch(tab.workspaceId, workspaceId) && tab.connectionId === connectionId) {
        return tab
      }
    }
    return null
  }

  findLiveTabByPhysicalTarget(
    workspaceId: string,
    physicalTargetKey: string,
    excludePanelId?: string,
    now = Date.now()
  ): RegisteredStudioTab | null {
    this.pruneExpired(now)
    if (!workspaceId || !physicalTargetKey) return null
    for (const tab of this.tabsByPanel.values()) {
      if (excludePanelId && tab.panelId === excludePanelId) continue
      if (
        workspaceIdsMatch(tab.workspaceId, workspaceId) &&
        tab.physicalTargetKey === physicalTargetKey
      ) {
        return tab
      }
    }
    return null
  }

  findLiveTabsByConnectionAcrossWorkspaces(
    connectionId: string,
    now = Date.now()
  ): RegisteredStudioTab[] {
    this.pruneExpired(now)
    if (!connectionId) return []
    const out: RegisteredStudioTab[] = []
    for (const tab of this.tabsByPanel.values()) {
      if (tab.connectionId === connectionId) {
        out.push(tab)
      }
    }
    return out
  }

  updateConnectionPhysicalTarget(connectionId: string, physicalTargetKey: string): void {
    if (!connectionId) return
    for (const tab of this.tabsByPanel.values()) {
      if (tab.connectionId === connectionId) {
        tab.physicalTargetKey = physicalTargetKey
      }
    }
  }

  markTabsSuperseded(
    workspaceId: string,
    connectionId: string,
    oldDocPath: string,
    newDocPath: string,
    newConnectionName: string,
    now = Date.now()
  ): RegisteredStudioTab[] {
    this.pruneExpired(now)
    const affected: RegisteredStudioTab[] = []
    for (const [panelId, tab] of this.tabsByPanel.entries()) {
      if (
        workspaceIdsMatch(tab.workspaceId, workspaceId) &&
        tab.connectionId === connectionId &&
        tab.docPath.toLowerCase() === oldDocPath.toLowerCase()
      ) {
        affected.push(tab)
        this.supersededByDocKey.set(tab.documentKey, {
          panelId,
          workspaceId,
          connectionId,
          oldDocPath,
          newDocPath,
          newConnectionName,
          at: now,
        })
        this.tabsByPanel.delete(panelId)
      }
    }
    return affected
  }

  getSupersededRecord(documentKey: string | undefined): SupersededTabRecord | null {
    if (!documentKey) return null
    return this.supersededByDocKey.get(documentKey) ?? null
  }

  clearSupersededRecord(documentKey: string | undefined): void {
    if (!documentKey) return
    this.supersededByDocKey.delete(documentKey)
  }

  consumeSupersededForPanel(
    panelId: string | undefined,
    documentKey?: string
  ): SupersededTabRecord | null {
    if (!panelId) return null
    if (documentKey) {
      const direct = this.supersededByDocKey.get(documentKey)
      if (direct && direct.panelId === panelId) {
        this.supersededByDocKey.delete(documentKey)
        return direct
      }
    }
    for (const [key, rec] of this.supersededByDocKey.entries()) {
      if (rec.panelId === panelId) {
        this.supersededByDocKey.delete(key)
        return rec
      }
    }
    return null
  }

  updateSupersededNewPath(
    affectedTabs: readonly RegisteredStudioTab[],
    finalNewDocPath: string
  ): void {
    for (const tab of affectedTabs) {
      const existing = this.supersededByDocKey.get(tab.documentKey)
      if (existing) {
        existing.newDocPath = finalNewDocPath
      }
    }
  }

  restoreSupersededTabs(affectedTabs: readonly RegisteredStudioTab[], now = Date.now()): void {
    for (const tab of affectedTabs) {
      this.supersededByDocKey.delete(tab.documentKey)
      this.tabsByPanel.set(tab.panelId, { ...tab, lastSeenAt: now })
    }
  }

  markConnectionDeleted(connectionId: string, now = Date.now()): RegisteredStudioTab[] {
    if (!connectionId) return []
    this.pruneExpired(now)
    this.deletedConnections.delete(connectionId)
    this.deletedConnections.set(connectionId, now)
    while (this.deletedConnections.size > MAX_DELETED_CONNECTION_RECORDS) {
      const oldest = this.deletedConnections.keys().next().value
      if (oldest === undefined) break
      this.deletedConnections.delete(oldest)
    }
    const affected: RegisteredStudioTab[] = []
    for (const [panelId, tab] of this.tabsByPanel.entries()) {
      if (tab.connectionId === connectionId) {
        affected.push(tab)
        this.tabsByPanel.delete(panelId)
      }
    }
    return affected
  }

  isConnectionDeleted(connectionId: string | undefined, now = Date.now()): boolean {
    if (!connectionId) return false
    const deletedAt = this.deletedConnections.get(connectionId)
    if (deletedAt === undefined) return false
    if (now - deletedAt > DELETED_CONNECTION_TTL_MS) {
      this.deletedConnections.delete(connectionId)
      return false
    }
    return true
  }

  listLiveTabs(now = Date.now()): RegisteredStudioTab[] {
    this.pruneExpired(now)
    return Array.from(this.tabsByPanel.values())
  }

  clear(): void {
    this.tabsByPanel.clear()
    this.supersededByDocKey.clear()
    this.deletedConnections.clear()
  }
}
