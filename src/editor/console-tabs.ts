// src/editor/console-tabs.ts
// Pure state manager for Phase 2: Multi-Tab SQL Console
// Zero-DOM, zero-dependency, manages independent SQL docs, cursors, and multi-result sets

import type { AiExplainAnalysisResult, AiFixQueryResult, ColumnInfo, QueryResult } from '../protocol.js'
import { t } from '../shared-i18n.js'
import type { GridRuntimeSnapshot } from './grid.js'

export interface SqlFixTargetRange {
  from: number
  to: number
  originalSlice: string
  statementIndex?: number
  totalStatements?: number
  preserveOtherStatements?: boolean
}

export interface ResultBannerState {
  kind: 'success' | 'error'
  title: string
  detail: string
  dismissed: boolean
  showBackToTable?: boolean
  errorText?: string
  isExplain?: boolean
  failedSql?: string
  fixTargetRange?: SqlFixTargetRange | null
  source?: 'schema' | 'query' | 'table' | 'connection' | 'tls'
  connectionId?: string | null
  tlsRemedy?: boolean
}

export interface EditableSqlTargetMeta {
  table: string
  schema?: string
  primaryKey: string[]
  columns: ColumnInfo[]
  originTabId?: string
  originResultSetIndex?: number
  originConnectionId?: string
  originDriver?: string
  originSchema?: string
  originTable?: string
}

export interface ResultSetTabRuntimeState {
  resultSetIndex: number
  baseStatementSql: string
  statementSql: string
  banner: ResultBannerState | null
  whereClause: string
  orderByClause: string
  searchMode: 'filter' | 'find'
  clientSearchText: string
  gridSnapshot: GridRuntimeSnapshot | null
  editableSqlTarget: EditableSqlTargetMeta | null
  activeEditableStmtSql: string
  currentCanEdit: boolean
  gridSubbarTitle: string
  gridPageInfo: string
  emptyMessage: string
  explainTargetRange?: SqlFixTargetRange | null
  explainAnalysis?: AiExplainAnalysisResult | null
  explainAnalysisError?: string | null
  explainAnalysisCollapsed?: boolean
  aiFixResult?: AiFixQueryResult | null
  aiFixError?: string | null
}

export interface SqlConsoleTabState {
  id: string
  title: string
  sql: string
  cursorOffset?: number
  lastResult?: QueryResult | null
  lastResultMode?: 'query' | 'explain'
  activeResultSetIndex: number
  executedSql?: string
  executedConnectionId?: string
  resultStates?: Record<number, ResultSetTabRuntimeState>
  lastAccessedAt?: number
}

export interface PersistedConsoleTabsState {
  activeTabId: string
  tabs: Array<{ id: string; title: string; sql: string }>
}

const MAX_PERSISTED_TABS = 20
const MAX_PERSISTED_SQL_LENGTH = 50_000
const MAX_INACTIVE_RESULT_CACHE_BYTES = 24_000_000

function estimateRowSampleBytes(rows: ReadonlyArray<unknown>): number {
  const len = rows.length
  if (len === 0) return 0
  const sampleCount = Math.min(len, 16)
  let sampleBytes = 0
  for (let i = 0; i < sampleCount; i++) {
    try {
      sampleBytes += JSON.stringify(rows[i])?.length ?? 64
    } catch {
      sampleBytes += 128
    }
  }
  return Math.ceil((sampleBytes / sampleCount) * len * 2)
}

function estimateTabResultCacheBytes(tab: SqlConsoleTabState): number {
  let bytes = 0
  if (tab.lastResult) {
    if (Array.isArray(tab.lastResult.resultSets) && tab.lastResult.resultSets.length > 0) {
      for (const rs of tab.lastResult.resultSets) {
        if (Array.isArray(rs.rows)) bytes += estimateRowSampleBytes(rs.rows)
      }
    } else if (Array.isArray(tab.lastResult.rows)) {
      bytes += estimateRowSampleBytes(tab.lastResult.rows)
    }
  }
  if (tab.resultStates) {
    for (const st of Object.values(tab.resultStates)) {
      if (st?.gridSnapshot?.model?.rows) {
        bytes += estimateRowSampleBytes(st.gridSnapshot.model.rows)
      }
    }
  }
  return bytes
}

function generateTabId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export class ConsoleTabsManager {
  private tabs: SqlConsoleTabState[] = []
  private activeTabId: string

  constructor(initial?: PersistedConsoleTabsState | string) {
    if (typeof initial === 'string') {
      const firstTab: SqlConsoleTabState = {
        id: generateTabId(),
        title: t('studio.tabs.defaultTitle', { n: 1 }),
        sql: initial,
        activeResultSetIndex: 0,
      }
      this.tabs = [firstTab]
      this.activeTabId = firstTab.id
    } else if (initial && Array.isArray(initial.tabs) && initial.tabs.length > 0) {
      this.tabs = initial.tabs.slice(0, MAX_PERSISTED_TABS).map((tab, idx) => ({
        id: tab.id || generateTabId(),
        title: tab.title?.trim() || t('studio.tabs.defaultTitle', { n: idx + 1 }),
        sql: typeof tab.sql === 'string' ? tab.sql.slice(0, MAX_PERSISTED_SQL_LENGTH) : '',
        activeResultSetIndex: 0,
      }))
      const exists = this.tabs.some((tab) => tab.id === initial.activeTabId)
      this.activeTabId = exists ? initial.activeTabId : this.tabs[0].id
    } else {
      const defaultTab: SqlConsoleTabState = {
        id: generateTabId(),
        title: t('studio.tabs.defaultTitle', { n: 1 }),
        sql: '',
        activeResultSetIndex: 0,
      }
      this.tabs = [defaultTab]
      this.activeTabId = defaultTab.id
    }
  }

  getTabs(): SqlConsoleTabState[] {
    return [...this.tabs]
  }

  getActiveTabId(): string {
    return this.activeTabId
  }

  getActiveTab(): SqlConsoleTabState {
    const tab = this.tabs.find((t) => t.id === this.activeTabId)
    if (tab) {
      return tab
    }
    // Fallback safety guard
    return this.tabs[0]
  }

  /**
   * Generates next default title `Console N` that does not collide with existing titles.
   */
  private generateNextDefaultTitle(): string {
    const existingTitles = new Set(this.tabs.map((tab) => tab.title.toLowerCase()))
    let counter = 1
    while (existingTitles.has(t('studio.tabs.defaultTitle', { n: counter }).toLowerCase())) {
      counter++
    }
    return t('studio.tabs.defaultTitle', { n: counter })
  }

  /**
   * Adds a new tab with optional initial SQL and title.
   * Auto-activates the newly added tab.
   */
  addTab(initialSql = '', title?: string): SqlConsoleTabState {
    const finalTitle = title?.trim() || this.generateNextDefaultTitle()
    const newTab: SqlConsoleTabState = {
      id: generateTabId(),
      title: finalTitle,
      sql: initialSql,
      activeResultSetIndex: 0,
    }
    this.tabs.push(newTab)
    this.activeTabId = newTab.id
    return newTab
  }

  private accessClock = 1

  private touchTab(tab: SqlConsoleTabState): void {
    tab.lastAccessedAt = ++this.accessClock
  }

  /**
   * Evicts heavy cached grid snapshots/results on least-recently-used inactive tabs
   * whenever inactive memory exceeds the LRU byte budget.
   */
  public evictInactiveResultsIfNeeded(budgetBytes = MAX_INACTIVE_RESULT_CACHE_BYTES): void {
    const inactive = this.tabs
      .filter((t) => t.id !== this.activeTabId)
      .map((t) => ({ tab: t, bytes: estimateTabResultCacheBytes(t) }))
      .filter((x) => x.bytes > 0)
    let total = inactive.reduce((acc, x) => acc + x.bytes, 0)
    if (total <= budgetBytes) return
    inactive.sort((a, b) => (a.tab.lastAccessedAt ?? 0) - (b.tab.lastAccessedAt ?? 0))
    for (const item of inactive) {
      if (total <= budgetBytes) break
      if (item.tab.resultStates) {
        for (const st of Object.values(item.tab.resultStates)) {
          if (st && st.gridSnapshot) {
            st.gridSnapshot = null
          }
        }
      }
      const afterSnapBytes = estimateTabResultCacheBytes(item.tab)
      total -= item.bytes - afterSnapBytes
      if (total > budgetBytes && item.tab.lastResult) {
        item.tab.lastResult = null
        item.tab.resultStates = {}
        total -= afterSnapBytes
      }
    }
  }

  /**
   * Switches active tab to the specified ID.
   */
  switchTab(tabId: string): boolean {
    const target = this.tabs.find((t) => t.id === tabId)
    if (!target) {
      return false
    }
    this.activeTabId = tabId
    this.touchTab(target)
    this.evictInactiveResultsIfNeeded()
    return true
  }

  /**
   * Closes the tab with the specified ID.
   * If closing the last remaining tab, resets it to empty `Console 1` instead of leaving 0 tabs.
   */
  closeTab(tabId: string): boolean {
    const targetIdx = this.tabs.findIndex((t) => t.id === tabId)
    if (targetIdx === -1) {
      return false
    }

    if (this.tabs.length === 1) {
      // Reset only remaining tab instead of removing it
      const onlyTab = this.tabs[0]
      onlyTab.title = t('studio.tabs.defaultTitle', { n: 1 })
      onlyTab.sql = ''
      onlyTab.cursorOffset = 0
      onlyTab.lastResult = null
      onlyTab.lastResultMode = undefined
      onlyTab.activeResultSetIndex = 0
      onlyTab.executedSql = ''
      onlyTab.executedConnectionId = undefined
      onlyTab.resultStates = {}
      return true
    }

    const wasActive = this.activeTabId === tabId
    this.tabs.splice(targetIdx, 1)

    if (wasActive) {
      // Pick adjacent tab
      const nextIdx = Math.min(targetIdx, this.tabs.length - 1)
      this.activeTabId = this.tabs[nextIdx].id
    }

    return true
  }

  /**
   * Renames a tab with validation (rejects empty or whitespace-only names).
   */
  renameTab(tabId: string, newTitle: string): boolean {
    const trimmed = newTitle.trim()
    if (!trimmed) {
      return false
    }
    const tab = this.tabs.find((t) => t.id === tabId)
    if (!tab) {
      return false
    }
    tab.title = trimmed
    return true
  }

  /**
   * Updates SQL text and optional cursor offset for the active tab.
   */
  updateActiveSql(sql: string, cursorOffset?: number): void {
    const tab = this.getActiveTab()
    tab.sql = sql
    if (cursorOffset !== undefined) {
      tab.cursorOffset = cursorOffset
    }
  }

  /**
   * Caches query execution result and active result set index on the active tab.
   */
  setActiveResult(
    result: QueryResult | null,
    activeResultSetIndex = 0,
    executedSql?: string,
    executedConnectionId?: string,
    mode: 'query' | 'explain' = 'query'
  ): void {
    const tab = this.getActiveTab()
    if (tab.lastResult !== result) {
      tab.resultStates = {}
    }
    tab.lastResult = result
    tab.activeResultSetIndex = Math.max(0, activeResultSetIndex)
    if (executedSql !== undefined) tab.executedSql = executedSql
    if (result === null) {
      tab.lastResultMode = undefined
      tab.executedConnectionId = undefined
      tab.resultStates = {}
    } else {
      tab.lastResultMode = mode
      if (executedConnectionId !== undefined) {
        tab.executedConnectionId = executedConnectionId
      }
    }
    this.touchTab(tab)
    this.evictInactiveResultsIfNeeded()
  }

  /**
   * Caches a query result on a specific tab without changing the active tab.
   * Returns false if the tab does not exist.
   */
  setResultForTab(
    tabId: string,
    result: QueryResult | null,
    activeResultSetIndex = 0,
    executedSql?: string,
    executedConnectionId?: string,
    resultStates?: Record<number, ResultSetTabRuntimeState>,
    mode: 'query' | 'explain' = 'query'
  ): boolean {
    const tab = this.tabs.find((t) => t.id === tabId)
    if (!tab) {
      return false
    }
    tab.lastResult = result
    tab.activeResultSetIndex = Math.max(0, activeResultSetIndex)
    if (executedSql !== undefined) tab.executedSql = executedSql
    if (result === null) {
      tab.lastResultMode = undefined
      tab.executedConnectionId = undefined
      tab.resultStates = {}
    } else {
      tab.lastResultMode = mode
      if (executedConnectionId !== undefined) {
        tab.executedConnectionId = executedConnectionId
      }
      tab.resultStates = resultStates ? { ...resultStates } : {}
    }
    this.touchTab(tab)
    this.evictInactiveResultsIfNeeded()
    return true
  }

  getResultTabState(resultIndex: number, tabId?: string): ResultSetTabRuntimeState | undefined {
    const tab = tabId ? this.tabs.find((t) => t.id === tabId) : this.getActiveTab()
    return tab?.resultStates?.[resultIndex]
  }

  setResultTabState(
    resultIndex: number,
    state: ResultSetTabRuntimeState,
    tabId?: string
  ): void {
    const tab = tabId ? this.tabs.find((t) => t.id === tabId) : this.getActiveTab()
    if (!tab) return
    if (!tab.resultStates) {
      tab.resultStates = {}
    }
    tab.resultStates[resultIndex] = state
  }

  setResultStatesForTab(
    tabId: string,
    states: Record<number, ResultSetTabRuntimeState>
  ): void {
    const tab = this.tabs.find((t) => t.id === tabId)
    if (!tab) return
    tab.resultStates = { ...states }
  }

  /**
   * Switches the active result-set tab index on the active console tab.
   */
  setActiveResultSetIndex(index: number): void {
    const tab = this.getActiveTab()
    tab.activeResultSetIndex = Math.max(0, index)
  }

  /**
   * Serializes console tabs for storage persistence (bounded at 20 tabs, caps SQL length).
   */
  toPersistedState(): PersistedConsoleTabsState {
    let selectedTabs = this.tabs.slice(0, MAX_PERSISTED_TABS)
    if (!selectedTabs.some((t) => t.id === this.activeTabId)) {
      const active = this.tabs.find((t) => t.id === this.activeTabId)
      if (active) {
        selectedTabs = [...selectedTabs.slice(0, MAX_PERSISTED_TABS - 1), active]
      }
    }
    return {
      activeTabId: this.activeTabId,
      tabs: selectedTabs.map((t) => ({
        id: t.id,
        title: t.title,
        sql: t.sql.slice(0, MAX_PERSISTED_SQL_LENGTH),
      })),
    }
  }
}
