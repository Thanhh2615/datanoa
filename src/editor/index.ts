// src/editor/index.ts
// Datanoa Studio Editor: Full-Screen Datanoa Studio Custom Editor for .sql and .datanoa files
// Theme variables bound from Orca host: var(--orca-background), var(--orca-foreground), var(--orca-primary), var(--orca-border)

import {
  buildAlterTableSql,
  buildQuickFilterPredicate,
  buildTableMigrationSql,
  containsDdlStatement,
  countTableStructureChanges,
  createInitialTableDraft,
  formatSql,
  normalizeSqlDefaultExpression,
  quoteIdentForDialect,
  requiresSqliteTableRebuild,
  sanitizeFilterClause,
  validateTableStructureDraft,
  type AlterTableAction,
  type DraftColumnItem,
  type DraftForeignKeyItem,
  type DraftIndexItem,
  type ReferentialAction,
  type TableMigrationPlan,
  type TableStructureDraft,
} from '../drivers/common/sql-tools.js'
import {
  SqlConsoleController,
  type SqlDialectType,
  type EditorTypography,
  type SqlExecutionRange,
  extractExecutableSql,
  extractCaretStatementSql,
  computeSmartSqlCompletions,
} from './console.js'
import type { SelectionSummary } from './grid-selection.js'
import {
  VirtualDataGrid,
  formatGridModel,
  formatCellValue,
  calculateVisibleWindow,
  checkCellEditGate,
  coerceCellInputValue,
  copyTextToClipboard,
  getCellValue,
  setCellValue,
  cloneRowData,
  isNativeDomElement,
  type SelectedCellInfo,
} from './grid.js'
import { copyTextToClipboardAsync } from './grid-formatters.js'
import { setGridRailButtonLabel } from './grid-icons.js'
import {
  areTableDisplayStateEntriesEquivalent,
  buildInjectiveTableDisplayKey as buildStudioTableKey,
  canUseLegacyTableDisplayKeyFallback as canUseLegacyStudioTableKeyFallback,
  normalizeTableDisplayKey as normalizeStudioTableKey,
  normalizeTableDisplayStateEntry,
  rebaseTableDisplayStateEntry,
  tableDisplayKeyMatchesConnection as studioTableKeyMatchesConnection,
} from '../shared-table-display.js'
import {
  createPanelRpcScheduler,
  createSessionSnapshotCoalescer,
  inferDefaultRpcPriority,
  isPanelRateLimitError,
  isUnsupportedRpcMethodError,
  readCoalescedOrcaSettings,
} from '../shared-rpc-scheduler.js'
import { getLocale, onLocaleChange, setLocale, t, tp } from '../shared-i18n.js'
import { localizeConnectionCredentialError } from '../shared-connection-credential.js'
import {
  closeActiveSharedLanguagePicker,
  formatUiLanguageButtonTitle,
  isSharedLanguagePickerOpen,
  normalizeUiLanguageSetting,
  openSharedLanguagePicker,
  type UiLanguageSetting,
} from '../shared-language-picker.js'
import {
  isActiveSqlStatementSensitive,
  type CmInlineAiRequestErrorContext,
} from '../shared-cm-inline-ai.js'
import {
  SchemaInspectorView,
  formatDdlForDisplay,
  COMMON_COLUMN_TYPES,
  REFERENTIAL_ACTIONS,
  DDL_KEYWORDS,
  DDL_TYPES,
  DDL_TOKEN_REGEX,
  appendFormattedDdl,
  escapeHtml,
  normalizeTableDetailsForDraft,
} from './schema-inspector.js'
import { EDITOR_STYLE as THEME_EDITOR_STYLE } from './theme.js'
import {
  DB_LOGO_COLORS,
  STUDIO_ENGINES,
  CONNECTION_ENGINES,
  CONNECTION_ENV_TAGS,
  getStudioEngineMeta,
  getConnectionEngineMeta,
  isKnownConnectionDriver,
  createSvgElement,
  createDbLogoSvg,
  setButtonLoading,
  formatAggregateNumber,
  formatRelativeTimestamp,
  downloadTextFile,
  extractPredicateColumnName,
  isEditableShortcutTarget,
  parseClientQuickFilterPredicate,
  fuzzyMatchScore,
  extractQueriedTableName,
  copyTextFallback,
  enhanceStudioCollapsibleSelect,
  groupConnectionsForSelector,
  syncStudioSelectTooltip,
  bindStudioSelectTooltipsInRoot,
  isStudioCollapsibleDropdownOpen,
  closeActiveStudioCollapsibleDropdown,
  type StudioEngineMeta,
  type ConnectionEngineMeta,
} from './db-icons.js'
import {
  openStudioConnectionModal,
  maskUriSecret,
  maskConnectionUriSecret,
  compactFilePath,
  type StudioConnectionModalContext,
  type ConnectionSubmission,
  type ParseUriResponse,
  type DiscoveredSqliteFile,
  type DiscoveredEnvConnection,
  type WorkspaceDetectResponse,
} from './connection-modal.js'
import { openStudioDriverManagerModal } from './driver-manager-modal.js'
import {
  openStudioCreateTableModal,
  openCreateTableModal,
  openStudioDangerTableModal,
  openDangerTableModal,
  openStudioCommandPalette,
  openCommandPalette,
  openStudioShortcutsModal,
  openShortcutsModal,
  openStudioFeedbackModal,
  openFeedbackModal,
  openStudioImportModal,
  openImportDataModal,
  sanitizeDiagnosticErrorText,
  buildStudioDiagnosticSummary,
  type StudioImportDataModalContext,
} from './studio-modals.js'
import {
  decodeImportBytes,
  detectImportFormat,
  detectImportDelimiter,
  parseDelimitedImportText,
  parseImportText,
  parseImportBytes,
  autoMapImportColumns,
  validateImportMapping,
  coerceImportCellValue,
  buildMappedImportRecords,
  buildImportPreviewSql,
} from './data-import.js'
import {
  ConsoleTabsManager,
  type SqlConsoleTabState,
  type PersistedConsoleTabsState,
  type ResultBannerState,
  type ResultSetTabRuntimeState,
  type EditableSqlTargetMeta,
  type SqlFixTargetRange,
} from './console-tabs.js'
import {
  compactSqlPreview,
  getEffectiveResultSets,
  getDefaultResultSetIndex,
  buildResultSetQueryResult,
  buildBannerForResultSet,
  buildInitialResultTabStates,
  refreshResultStatesLocale,
  buildCombinedExplainResult,
  shouldShowQueryBannerForMode,
  isGridVisibleMode,
  formatGridStatusMetrics,
} from './result-set-controller.js'
import { ErDiagramView } from './er-diagram-view.js'
import {
  extractSqlParameters,
  coerceBindParamValue,
  bindSqlParameters,
  type DetectedSqlParam,
  type BindParamInput,
  type BindParamValueType,
} from './sql-params.js'
import {
  openStudioBindParamsModal,
  type StudioBindParamsModalContext,
} from './bind-params-modal.js'
import {
  createRememberedBindParamsStore,
  type RememberedBindParamsStore,
} from '../shared-bind-params-modal.js'
import {
  analyzeDangerousSql,
  analyzeReadOnlyAdvisorySql,
  type DangerousSqlFinding,
  type DangerousSqlKind,
} from './sql-safety.js'
import {
  containsSensitiveSqlText,
  isSqlReadOnlyHardBlocked,
} from '../shared-sql-safety.js'
import {
  buildDialectCountQuery,
  remapSqlTargetRange,
  resolveSqlReplacementSpan,
  splitExplainTargetStatements,
} from '../shared-sql-core.js'
import { BYOD_DRIVERS, getDriverCapabilities } from '../shared-driver-capabilities.js'
import {
  normalizeShortcutSettings,
  parseShortcutBinding,
  type EditorKeymapSettings,
  type VimModeSnapshot,
} from '../shared-cm-keymap.js'
import {
  openSharedSshHostKeyModal,
  closeByChallengeId,
} from '../shared-ssh-hostkey-modal.js'
import { resolveExecutionErrorFixTarget } from '../shared-sql-diagnostics.js'
import {
  openStudioDangerSqlModal,
  type StudioDangerSqlModalContext,
} from './danger-sql-modal.js'
import {
  openStudioSavedQueriesModal,
  openSavedQueriesModal,
  type StudioSavedQueriesModalContext,
} from './saved-queries-modal.js'
import {
  analyzeEditableSelectQuery,
  type EditableSelectAnalysis,
} from './select-editability.js'
import {
  buildColumnHeaderPredicate,
  injectSqlColumnFilter,
  type ColumnHeaderFilterOp,
} from './sql-column-filter.js'
import { TransactionToolbarController } from './transaction-toolbar.js'
import { ValueInspectorController } from './value-inspector.js'
import { QueryHistoryDrawerController } from './query-history-drawer.js'
import {
  STUDIO_VIEW_STATE_STORAGE_KEY,
  parseDatanoaDocument,
  extractDatanoaDocumentKey,
  composeDatanoaDocument,
  upsertDatanoaMetadataHeader,
  removeDatanoaMetadataHeader,
  sanitizeNumberRecord,
  sanitizeStringRecord,
  sanitizeStringArrayRecord,
  readLocalStudioViewState,
  writeStudioViewStateSnapshot,
  readLocalStudioWarmCache,
  writeLocalStudioWarmCache,
  syncInitialThemeFromHost as detectInitialThemeFromHost,
  isValidStudioViewMode,
  stripDatanoaViewModeHeader,
  type DocumentSessionLike,
  type TableColumnConfig,
  type StudioPersistedViewState,
  type StudioWarmCacheSnapshot,
} from './document-meta.js'
import {
  populateExportDropdownOptions,
  executeStudioExportAction,
} from './studio-export.js'
import { createExplorerLayoutIconSvg, createStudioDomTree } from './studio-dom.js'
import { workspaceIdsMatch } from '../shared-workspace-id.js'
import {
  isTabularObjectKind,
  buildSqlTemplateForObject,
  createSidebarContextMenu,
  renderStudioSidebarSkeleton,
  renderStudioTopbarObjects,
  renderStudioTopbarObjectsPopover,
  renderStudioSidebarList,
  renderStudioSidebarRowCount,
} from './studio-sidebar.js'
import { mountStudioColumnsPopover } from './studio-columns-popover.js'
import { isMutatingStatement, splitSqlStatements } from '../drivers/common/sql-lexer.js'
export { analyzeEditableSelectQuery, type EditableSelectAnalysis }
import {
  ACTIVE_CONNECTION_STORAGE_KEY,
  SAVED_CONNECTIONS_STORAGE_KEY,
  SAVED_FOLDER_ORDER_STORAGE_KEY,
  BACKGROUND_COUNT_DRIVERS,
  sanitizeJsonPayload,
  type AiExplainAnalysisResult,
  type AiFixQueryResult,
  type AiMetricKind,
  type AiRole,
  type AiRoleStatus,
  type AiStatusSnapshot,
  type PluginLogsSnapshot,
  type PluginLogsUpdatedEvent,
  type ColumnInfo,
  type ConnectionProfile,
  type DatabaseDriverType,
  type PluginRequests,
  type QueryResult,
  type QueryResultSet,
  type SshHostKeyDecision,
  type StudioOpenIntent,
  type StudioViewMode,
  type TableBrowseChunkMeta,
  type TableBrowseChunkResult,
  type TableBrowseResult,
  type TableDetails,
  type TableDisplayStateEntry,
  type SchemaCatalogObjectsResult,
  type SchemaObject,
  type SchemaObjectKind,
} from '../protocol.js'
import type { CollapsibleSelectBadge } from '../shared-collapsible-select.js'
import {
  UNGROUPED_FOLDER_ORDER_KEY,
  getConnectionFolderOrderKeys,
  normalizeFolderOrder,
  reconcileFolderOrder,
  reorderConnectionsWithinFolder,
} from '../shared-connection-order.js'
import {
  openSharedAiConfigModal,
  renderAiStatusButtonContent,
  renderSharedAiFixPanel,
  renderSharedExplainAiPanel,
  resolveExplainAiPhase,
  saveOrcaSettingsPatch,
  type ExplainAiPanelState,
} from '../shared-ai-ui.js'
import {
  createLogsBadgeController,
  openSharedPluginLogsModal,
  type LogsBadgeController,
} from '../shared-logs-ui.js'
import {
  openSharedMcpApprovalModal,
  openSharedMcpSettingsModal,
  type McpApprovalClaim,
  type McpSettingsSnapshot,
  type SharedMcpApprovalHandle,
} from '../shared-mcp-ui.js'
import { DEFAULT_RPC_TIMEOUT_MS } from '../shared-constants.js'

function extractFailedStatementMetaFromError(err: unknown): {
  failedStatementIndex: number | null
  statementCount: number | null
} {
  if (!err || typeof err !== 'object') {
    return { failedStatementIndex: null, statementCount: null }
  }
  const rawIdx =
    'failedStatementIndex' in err
      ? (err as { failedStatementIndex?: unknown }).failedStatementIndex
      : undefined
  const rawCount =
    'statementCount' in err ? (err as { statementCount?: unknown }).statementCount : undefined
  const failedStatementIndex =
    typeof rawIdx === 'number' && Number.isInteger(rawIdx) && rawIdx >= 0 ? rawIdx : null
  const statementCount =
    typeof rawCount === 'number' && Number.isInteger(rawCount) && rawCount > 0 ? rawCount : null
  return { failedStatementIndex, statementCount }
}

const BASE_EDITOR_TOKENS = `
  :root {
    --bg: var(--orca-background, #000000);
    --text: var(--orca-foreground, #e6e6e6);
    --surface: color-mix(in srgb, var(--text) 2%, var(--bg));
    --border: var(--orca-border, color-mix(in srgb, var(--text) 12%, var(--bg)));
    --muted: var(--orca-muted-foreground, color-mix(in srgb, var(--text) 68%, var(--bg)));
    --accent: var(--orca-accent, color-mix(in srgb, var(--text) 7%, var(--bg)));
    --accent-ring: var(--orca-ring, var(--orca-primary, #e6e6e6));
  }
  .datanoa-editor-root { display: flex; flex-direction: column; height: 100%; width: 100%; }
  .datanoa-toolbar { display: flex; align-items: center; }
  .datanoa-sql-area { overflow: auto; }
  .datanoa-grid-area { overflow: hidden; }
  .datanoa-status-bar { display: flex; justify-content: space-between; }
`

export const EDITOR_STYLE = `${BASE_EDITOR_TOKENS}\n${THEME_EDITOR_STYLE}`

export {
  SqlConsoleController,
  VirtualDataGrid,
  SchemaInspectorView,
  formatDdlForDisplay,
  COMMON_COLUMN_TYPES,
  REFERENTIAL_ACTIONS,
  DDL_KEYWORDS,
  DDL_TYPES,
  DDL_TOKEN_REGEX,
  appendFormattedDdl,
  escapeHtml,
  normalizeTableDetailsForDraft,
  extractExecutableSql,
  extractCaretStatementSql,
  computeSmartSqlCompletions,
  copyTextToClipboard,
  formatGridModel,
  formatCellValue,
  calculateVisibleWindow,
  checkCellEditGate,
  coerceCellInputValue,
  getCellValue,
  setCellValue,
  cloneRowData,
  isNativeDomElement,
  DB_LOGO_COLORS,
  STUDIO_ENGINES,
  CONNECTION_ENGINES,
  CONNECTION_ENV_TAGS,
  getStudioEngineMeta,
  getConnectionEngineMeta,
  isKnownConnectionDriver,
  createSvgElement,
  createDbLogoSvg,
  setButtonLoading,
  formatAggregateNumber,
  formatRelativeTimestamp,
  downloadTextFile,
  extractPredicateColumnName,
  isEditableShortcutTarget,
  parseClientQuickFilterPredicate,
  fuzzyMatchScore,
  extractQueriedTableName,
  copyTextFallback,
  openStudioConnectionModal,
  maskUriSecret,
  maskConnectionUriSecret,
  compactFilePath,
  openStudioCreateTableModal,
  openCreateTableModal,
  openStudioDangerTableModal,
  openDangerTableModal,
  openStudioCommandPalette,
  openCommandPalette,
  openStudioShortcutsModal,
  openShortcutsModal,
  openStudioFeedbackModal,
  openFeedbackModal,
  openStudioImportModal,
  openImportDataModal,
  decodeImportBytes,
  detectImportFormat,
  detectImportDelimiter,
  parseDelimitedImportText,
  parseImportText,
  parseImportBytes,
  autoMapImportColumns,
  validateImportMapping,
  coerceImportCellValue,
  buildMappedImportRecords,
  buildImportPreviewSql,
  sanitizeDiagnosticErrorText,
  buildStudioDiagnosticSummary,
  buildAlterTableSql,
  buildTableMigrationSql,
  createInitialTableDraft,
  countTableStructureChanges,
  normalizeSqlDefaultExpression,
  validateTableStructureDraft,
  type StudioEngineMeta,
  type ConnectionEngineMeta,
  type StudioConnectionModalContext,
  type StudioImportDataModalContext,
  type ConnectionSubmission,
  type ParseUriResponse,
  type DiscoveredSqliteFile,
  type DiscoveredEnvConnection,
  type WorkspaceDetectResponse,
  type TableMigrationPlan,
  type TableStructureDraft,
  type DraftColumnItem,
  type DraftIndexItem,
  type DraftForeignKeyItem,
  type ReferentialAction,
  ConsoleTabsManager,
  type SqlConsoleTabState,
  type PersistedConsoleTabsState,
  extractSqlParameters,
  coerceBindParamValue,
  bindSqlParameters,
  type DetectedSqlParam,
  type BindParamInput,
  type BindParamValueType,
  openStudioBindParamsModal,
  type StudioBindParamsModalContext,
  analyzeDangerousSql,
  type DangerousSqlFinding,
  type DangerousSqlKind,
  openStudioDangerSqlModal,
  type StudioDangerSqlModalContext,
  openStudioSavedQueriesModal,
  openSavedQueriesModal,
  type StudioSavedQueriesModalContext,
}

function buildLegacyStudioTableKey(
  connectionId: string,
  schema: string | undefined,
  table: string
): string {
  return `${connectionId || ''}:${schema || ''}:${table || ''}`
}

function clearStoredActiveConnectionId(
  scheduleHost?: (
    method: string,
    fn: () => Promise<unknown> | unknown,
    opts?: { priority?: 'bypass' | 'foreground' | 'background' }
  ) => Promise<unknown>
): void {
  if (typeof window === 'undefined') return
  try {
    const storageApi = window.orca?.storage
    const run = (method: string, fn: () => unknown) =>
      scheduleHost
        ? scheduleHost(method, () => Promise.resolve(fn()), { priority: 'background' })
        : Promise.resolve(fn())
    if (typeof storageApi?.delete === 'function') {
      void run('host:storage.delete', () => storageApi.delete(ACTIVE_CONNECTION_STORAGE_KEY)).catch(
        () => {}
      )
    } else if (typeof storageApi?.set === 'function') {
      void run('host:storage.set', () => storageApi.set(ACTIVE_CONNECTION_STORAGE_KEY, null)).catch(
        () => {}
      )
    }
  } catch {
    // Ignore storage write errors
  }
}

function extractDatanoaDocumentAction(docText: string): 'import' | null {
  const lines = docText.split('\n')
  for (const line of lines) {
    const rawLine = line.replace(/\r$/, '')
    const match = /^--\s*datanoa:\s*(.+)$/i.exec(rawLine)
    if (!match) break
    const kv = /^([A-Za-z0-9_]+)=(.*)$/.exec(match[1].trim())
    if (kv && kv[1].toLowerCase() === 'action' && kv[2].trim().toLowerCase() === 'import') {
      return 'import'
    }
  }
  return null
}

function stripDatanoaActionHeader(metadataLines: readonly string[]): string[] {
  return metadataLines.filter((line) => !/^--\s*datanoa:\s*action=/i.test(line))
}

const CONSUMED_NAV_TOKENS_STORAGE_KEY = 'datanoa.consumedNavTokens'
const MAX_CONSUMED_NAV_TOKENS = 200

function extractDatanoaDocumentNavToken(docText: string): string | null {
  const lines = docText.split('\n')
  for (const line of lines) {
    const rawLine = line.replace(/\r$/, '')
    const match = /^--\s*datanoa:\s*(.+)$/i.exec(rawLine)
    if (!match) break
    const kv = /^([A-Za-z0-9_]+)=(.*)$/.exec(match[1].trim())
    if (kv && kv[1].toLowerCase() === 'navtoken') {
      const tok = kv[2].trim()
      return tok || null
    }
  }
  return null
}

function stripDatanoaNavTokenHeader(metadataLines: readonly string[]): string[] {
  return metadataLines.filter((line) => !/^--\s*datanoa:\s*navToken=/i.test(line))
}

function readStoredConsumedNavTokens(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(CONSUMED_NAV_TOKENS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)
  } catch {
    return []
  }
}

function hasStoredConsumedNavToken(token: string): boolean {
  return readStoredConsumedNavTokens().includes(token)
}

function markStoredConsumedNavToken(localSet: Set<string>, token: string): void {
  localSet.add(token)
  if (localSet.size > MAX_CONSUMED_NAV_TOKENS) {
    const oldest = localSet.values().next().value
    if (oldest !== undefined) localSet.delete(oldest)
  }
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    const existing = readStoredConsumedNavTokens().filter((t) => t !== token)
    existing.push(token)
    const bounded =
      existing.length > MAX_CONSUMED_NAV_TOKENS
        ? existing.slice(existing.length - MAX_CONSUMED_NAV_TOKENS)
        : existing
    window.localStorage.setItem(CONSUMED_NAV_TOKENS_STORAGE_KEY, JSON.stringify(bounded))
  } catch {
    // Ignore storage quota/access errors
  }
}

function matchesKeyboardShortcut(e: KeyboardEvent, shortcut: string): boolean {
  const parsed = parseShortcutBinding(shortcut)
  if (!parsed.ok || !Array.isArray(parsed.mods) || typeof parsed.key !== 'string') return false
  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '')
  let wantCtrl = false
  let wantMeta = false
  let wantAlt = false
  let wantShift = false
  for (const mod of parsed.mods) {
    if (mod === 'Mod') {
      if (isMac) wantMeta = true
      else wantCtrl = true
    } else if (mod === 'Ctrl') wantCtrl = true
    else if (mod === 'Meta') wantMeta = true
    else if (mod === 'Alt') wantAlt = true
    else if (mod === 'Shift') wantShift = true
  }
  if (
    Boolean(e.ctrlKey) !== wantCtrl ||
    Boolean(e.metaKey) !== wantMeta ||
    Boolean(e.altKey) !== wantAlt ||
    Boolean(e.shiftKey) !== wantShift
  ) {
    return false
  }
  const eventKey = e.key === ' ' ? 'Space' : e.key
  return eventKey.toLowerCase() === parsed.key.toLowerCase()
}

export class DatanoaStudioEditor {
  private styleEl: HTMLStyleElement | null = null
  private rootEl: HTMLDivElement | null = null
  private refreshDomStaticLabels: (() => void) | null = null
  private appliedLocale = getLocale()
  private sidebarEl: HTMLElement | null = null
  private sqlConsole: SqlConsoleController | null = null
  private dataGrid: VirtualDataGrid | null = null
  private schemaInspector: SchemaInspectorView | null = null
  private erDiagramView: ErDiagramView | null = null

  private connLogoEl: HTMLSpanElement | null = null
  private connSelectEl: HTMLSelectElement | null = null
  private envPillEl: HTMLSpanElement | null = null
  private roBadgeEl: HTMLSpanElement | null = null
  private editConnBtn: HTMLButtonElement | null = null
  private cautionStripEl: HTMLDivElement | null = null
  private cautionStripTextEl: HTMLSpanElement | null = null
  private dismissedCautionKey: string | null = null
  private activeCautionKey: string | null = null
  private runBtn: HTMLButtonElement | null = null
  private runAllBtn: HTMLButtonElement | null = null
  private explainBtn: HTMLButtonElement | null = null
  private formatSqlBtn: HTMLButtonElement | null = null
  private cancelQueryBtn: HTMLButtonElement | null = null
  private historyBtn: HTMLButtonElement | null = null
  private readonly txToolbar: TransactionToolbarController
  private readonly valueInspector: ValueInspectorController
  private readonly queryHistoryDrawer: QueryHistoryDrawerController
  private refreshBtn: HTMLButtonElement | null = null
  private historyDrawerEl: HTMLDivElement | null = null
  private historySearchEl: HTMLInputElement | null = null
  private clearHistoryBtn: HTMLButtonElement | null = null
  private historyListEl: HTMLDivElement | null = null

  private sidebarListEl: HTMLDivElement | null = null
  private searchInputEl: HTMLInputElement | null = null
  private newTableBtn: HTMLButtonElement | null = null
  private topbarNewTableBtn: HTMLButtonElement | null = null
  private mainViewEl: HTMLDivElement | null = null
  private sqlToolbarEl: HTMLDivElement | null = null
  private sqlAreaEl: HTMLDivElement | null = null
  private consoleTabs = new ConsoleTabsManager()
  private consoleTabsBarEl: HTMLDivElement | null = null
  private resultSetsBarEl: HTMLDivElement | null = null
  private activeQueryResult: QueryResult | null = null
  private activeResultSetIndex = 0
  private activeResultBannerState: ResultBannerState | null = null
  private activeWorkerQueryId: string | null = null
  private readonly bindParamsMemoryStore: RememberedBindParamsStore = createRememberedBindParamsStore()
  private readonly explainMetaByResult = new WeakMap<
    QueryResult,
    {
      connectionId: string
      dialect: DatabaseDriverType
      activeSchema?: string
      colorTag?: ConnectionProfile['colorTag']
      aiPolicy?: ConnectionProfile['aiPolicy']
      rawPlanTexts: string[]
    }
  >()
  private splitResizerEl: HTMLDivElement | null = null
  private sidebarContextMenuEl: HTMLDivElement | null = null
  private gridSubbarEl: HTMLDivElement | null = null
  private gridActionBarEl: HTMLDivElement | null = null
  private gridToolbarEl: HTMLDivElement | null = null
  private gridSubbarTitleEl: HTMLSpanElement | null = null
  private gridPageInfoEl: HTMLSpanElement | null = null
  private prevBtn: HTMLButtonElement | null = null
  private nextBtn: HTMLButtonElement | null = null
  private pageSizeSelectEl: HTMLSelectElement | null = null
  private queryBannerEl: HTMLDivElement | null = null
  private queryBannerTitleEl: HTMLSpanElement | null = null
  private queryBannerDetailEl: HTMLDivElement | null = null
  private queryBannerCopyBtn: HTMLButtonElement | null = null
  private queryBannerReportBtn: HTMLButtonElement | null = null
  private queryBannerRetryBtn: HTMLButtonElement | null = null
  private queryBannerEditConnBtn: HTMLButtonElement | null = null
  private queryBannerBackBtn: HTMLButtonElement | null = null
  private queryBannerFixAiBtn: HTMLButtonElement | null = null
  private queryBannerRetryHandler: (() => void) | null = null
  private queryBannerEditConnHandler: (() => void) | null = null
  private queryBannerRetryLabel = ''
  private lastQueryErrorText = ''
  private whereInputEl: HTMLInputElement | null = null
  private orderByInputEl: HTMLInputElement | null = null
  private clientSearchEl: HTMLInputElement | null = null
  private searchMode: 'filter' | 'find' = 'filter'
  private searchModeBtn: HTMLButtonElement | null = null
  private findCountEl: HTMLSpanElement | null = null
  private findPrevBtn: HTMLButtonElement | null = null
  private findNextBtn: HTMLButtonElement | null = null

  private addRowBtn: HTMLButtonElement | null = null
  private delRowBtn: HTMLButtonElement | null = null
  private cloneRowBtn: HTMLButtonElement | null = null
  private inspectCellBtn: HTMLButtonElement | null = null
  private dmlPreviewBtn: HTMLButtonElement | null = null
  private submitBtn: HTMLButtonElement | null = null
  private revertBtn: HTMLButtonElement | null = null
  private transposeBtn: HTMLButtonElement | null = null
  private columnsBtn: HTMLButtonElement | null = null
  private importDataBtn: HTMLButtonElement | null = null
  private importModalOpenSeq = 0
  private exportSelectEl: HTMLSelectElement | null = null
  private gridRailToggleBtn: HTMLButtonElement | null = null
  private toggleGridPaneBtn: HTMLButtonElement | null = null
  private gridStageEl: HTMLDivElement | null = null
  private gridViewRailEl: HTMLDivElement | null = null
  private moveGridActionGroups: ((rail: boolean) => void) | null = null
  private gridPaneMainEl: HTMLDivElement | null = null
  private tableViewBtn: HTMLButtonElement | null = null
  private gridViewLayout: 'rail' | 'toolbar' = 'rail'
  private valueInspectorEl: HTMLElement | null = null
  private gridPaneCollapsed = false
  private valueInspectorWasVisibleBeforeCollapse = false
  private batchModeBtn: HTMLButtonElement | null = null
  private editTableBtn: HTMLButtonElement | null = null
  private isRestoringViewState = false
  private hasRestoredBootState = false
  private hasRestoredLocalViewState = false
  private hasRestoredSqlState = false
  private restoredViewStateUpdatedAt = 0
  private hasUserInteraction = false
  private restoredPageOnBoot: number | null = null
  private pendingScrollState: { sidebarTop?: number; gridTop?: number; gridLeft?: number } | null = null

  private dmlPreviewEl: HTMLDivElement | null = null
  private dmlApplyBtn: HTMLButtonElement | null = null
  private dmlPreviewPreEl: HTMLPreElement | null = null
  private lastPreviewDmlText = ''

  private statusStateEl: HTMLSpanElement | null = null
  private statusSelectionEl: HTMLButtonElement | null = null
  private statusMetricsEl: HTMLSpanElement | null = null
  private mcpBtn: HTMLButtonElement | null = null
  private mcpDotEl: HTMLSpanElement | null = null
  private activeMcpApproval: SharedMcpApprovalHandle | null = null
  private claimingMcpApprovalId: string | null = null
  private inFlightMcpClaimIds = new Set<string>()
  private closedMcpApprovalIds = new Set<string>()
  private langBtn: HTMLButtonElement | null = null
  private logsDotEl: HTMLSpanElement | null = null
  private logsBadgeController: LogsBadgeController | null = null
  private logsUpdateListeners = new Set<(ev: PluginLogsUpdatedEvent) => void>()
  private currentUiLanguageSetting: UiLanguageSetting = 'auto'
  private gridAreaEl: HTMLDivElement | null = null
  private aiFixEl: HTMLDivElement | null = null
  private explainAiEl: HTMLDivElement | null = null
  private inspectorAreaEl: HTMLDivElement | null = null
  private erAreaEl: HTMLDivElement | null = null
  private vimModePillEl: HTMLSpanElement | null = null
  private aiBtn: HTMLButtonElement | null = null
  private aiStatus: AiStatusSnapshot | null = null
  private aiFixAbort: AbortController | null = null
  private aiFixSeq = 0
  private pendingConfirmedInlineAi: {
    connectionId: string
    mode: 'complete' | 'edit'
    prefix: string
    suffix: string
  } | null = null
  private aiFixState: {
    phase: 'hidden' | 'idle' | 'loading' | 'ready' | 'error'
    pendingConfirm?: boolean
    result: AiFixQueryResult | null
    error: string | null
    failedSql: string
    errorMessage: string
    fixTargetRange: SqlFixTargetRange | null
    originTabId: string
    originResultSetIndex: number
    originConnectionId: string | null
    executedConnectionId?: string | null
    originLastResult: QueryResult | null
  } | null = null
  private explainAiAbort: AbortController | null = null
  private explainAiSeq = 0
  private explainAiLoadingTarget: {
    tabId: string
    resultSetIndex: number
    originLastResult: QueryResult
  } | null = null

  private tabButtons: Record<StudioViewMode, HTMLButtonElement> | null = null

  private connections: ConnectionProfile[] = []
  private folderOrder: string[] = []
  private reorderQueueChain: Promise<void> = Promise.resolve()
  private reorderSeq = 0
  private connReorderSeq = 0
  private folderReorderSeq = 0
  private pendingReorderCount = 0
  private expectedSelfChangedEvents = 0
  private consumedSelfChangedEvents = 0
  private refreshConnectionsAfterReorder = false
  private selfConnChangedDeadlines: number[] = []
  private selfConnMutationSuppressUntil = 0
  private schemaObjects: SchemaObject[] = []
  private filterQuery = ''
  private availableSchemas: string[] = []
  private selectedSchema: string | undefined = undefined
  private defaultSchema: string | undefined = undefined
  private selectedSchemaByConn: Record<string, string> = {}
  private selectedSchemaUpdatedAtByConn: Record<string, number> = {}
  private availableSchemasByConn: Record<string, string[]> = {}
  private defaultSchemaByConn: Record<string, string> = {}
  private schemaObjectsByConnSchema = new Map<string, SchemaObject[]>()
  private readonly exactSidebarCounts = new WeakMap<SchemaObject, number>()
  private readonly sidebarCountLabels = new Map<SchemaObject, HTMLSpanElement>()
  private sidebarCountSnapshot: SchemaObject[] | null = null
  private sidebarCountAbort: AbortController | null = null
  private schemaSelectEl: HTMLSelectElement | null = null
  private exportDdlBtn: HTMLButtonElement | null = null
  private collapsedSidebarGroups = new Set<SchemaObjectKind>()
  private collapsedTopbarGroups = new Set<SchemaObjectKind>()
  private isExportingSchemaDdl = false
  private activeConnectionId: string | null = null
  private activeTable: string | null = null
  private activeObjectKind: SchemaObjectKind | null = null
  private activeReadOnlyObject: SchemaObject | null = null
  private activeSchema: string | undefined = undefined
  private lastLoadedTableKey: string | null = null
  private loadedDataTableKey: string | null = null
  private readonly consumedNavTokens = new Set<string>()
  private readonly claimingNavTokens = new Set<string>()
  private activeWhereClause: string | undefined = undefined
  private activeOrderByClause: string | undefined = undefined

  private pendingDocConnectionId: string | null = null
  private pendingDocTable: string | null = null
  private pendingDocSchema: string | undefined = undefined
  private pendingDocAction: 'import' | null = null
  private pendingImportTarget: {
    connectionId?: string | null
    schema?: string
    table?: string
  } | null = null
  private storedActiveConnectionId: string | null = null
  private preservedMetadataLines: string[] = []
  private hasLoadedActiveConnection = false

  private currentPage = 1
  private totalRows = 0
  private currentColCount = 0
  private currentMetricsTruncated = false
  private currentPageRowCount = 0
  private pageSize = 100
  private activeViewMode: StudioViewMode = 'split'
  private customSqlPanePx: number | null = null
  private splitResizeListeners: {
    move: (e: MouseEvent) => void
    up: () => void
    blur: () => void
    keydown: (e: KeyboardEvent) => void
  } | null = null
  private splitResizeRafId: number | null = null
  private scrollRestoreRafId: number | null = null
  private isDestroyed = false
  private lastPageData: TableBrowseResult | null = null
  private activeChunkTransferId: string | null = null
  private pendingBootDataCache: StudioWarmCacheSnapshot | null = null
  private hasWarmBootHydrated = false
  private warmBootUpdatedAt = 0
  private introspectToken = 0
  private gridViewSeq = 0
  private tableLoadToken = 0
  private schemaLoadToken = 0
  private querySeq = 0
  private resultRefreshSeq = 0
  private connectionsSeq = 0
  private dmlPreviewSeq = 0
  private countRowsSeq = 0
  private cancelledQueryIds = new Set<string>()
  private clientSearchDebounceTimer: ReturnType<typeof setTimeout> | null = null
  private saveViewStateTimer: ReturnType<typeof setTimeout> | null = null
  private isIntrospectingSchema = false
  private schemaError: string | null = null
  private schemaStale = false
  private schemaStaleReason: string | undefined = undefined
  private schemaCachedAt: number | undefined = undefined
  private isTableLoading = false
  private isSubmittingChanges = false
  private isCancellingQuery = false
  private isRefreshingSchema = false
  private isPreviewingDml = false
  private isClearingHistory = false
  private schemaMap: Record<string, string[]> = {}
  private tableDetailsCache = new Map<string, TableDetails>()
  private inFlightTableDetails = new Map<string, Promise<TableDetails>>()
  private inFlightIntrospect = new Map<string, Promise<void>>()
  private readonly rpcScheduler = createPanelRpcScheduler({
    maxConcurrent: 4,
    initialMaxConcurrent: 2,
    bootYieldMicrotasks: 2,
    maxBackgroundConcurrent: 1,
  })
  private readonly snapshotCoalescer = createSessionSnapshotCoalescer((patch, meta) => {
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) return
    if (this.tabLifecycleBannerState) return
    const priority = meta?.sync ? 'bypass' : 'background'
    const scopeKey = this.getSessionScopeKey()
    return this.requestPlugin(
      'ui.saveSessionSnapshot',
      { surface: 'studio', ...(scopeKey ? { scopeKey } : {}), ...patch },
      { priority }
    ).catch(() => {})
  })
  private expandedSidebarObjects = new Set<string>()
  private sidebarDetailsErrors = new Map<string, string>()
  private columnConfigByTable: Record<string, TableColumnConfig> = {}
  private lastSelectionSummary: SelectionSummary | null = null
  private documentSession: DocumentSessionLike | null = null
  private pendingInitialDocDecision: {
    docText: string
    navToken: string | null
    claimedPromise: Promise<boolean>
    documentRevision: number
  } | null = null
  private stagedImportSeq = 0
  private activeImportModalKey: string | null = null
  private replaceSub: { dispose(): void } | null = null
  private disposables: Array<{ dispose(): void }> = []
  private activeTimerStops = new Set<() => void>()
  private suppressDocSync = false
  private suppressManagedNavDocSync = false
  private isShowingSqlResult = false
  private currentWorkspaceScope = ''
  private currentWorkspaceScopeAlias = ''
  private workspaceScopeRefreshSeq = 0
  private inFlightWorkspaceScopeAliasContext = ''
  private verifiedWorkspaceScopeAliasContext = ''
  private boundWorkspaceScope = ''
  private boundDocumentKey: string | null = null
  private boundConnectionId: string | null = null
  private boundDocPath: string | null = null
  private tabLifecycleBannerState: {
    kind: 'superseded' | 'deleted' | 'duplicate'
    message: string
    targetConnectionId?: string
    targetConnectionName?: string
  } | null = null
  private tabLifecycleBannerEl: HTMLElement | null = null
  private tabHeartbeatTimer: ReturnType<typeof setInterval> | null = null
  private tabVisibilityCleanup: (() => void) | null = null
  private lastRegisteredTabKey = ''
  private documentRevision = 0
  private documentIdentityRevision = 0
  private hasEditedDocumentSql = false
  private nextStudioIntentRequest = 0
  private lastAppliedStudioIntentRequest = 0
  private pendingIntentReadSeq = 0
  private pendingBootIntentPromise: Promise<boolean> | null = null
  private pendingModernOpenIntents = new Set<Promise<boolean>>()
  private appliedBootIntent = false
  private currentWorkspaceRoot = ''
  private workspaceContextPromise: Promise<void> | null = null
  private activeExecutedSql = ''
  private activeEditableStmtSql = ''
  private editableSqlTarget: EditableSqlTargetMeta | null = null
  private activeQueryId: string | null = null
  private currentCanEdit = false
  private sidebarCollapsed = false
  private sidebarToggleBtn: HTMLButtonElement | null = null
  private tableTopbarEl: HTMLDivElement | null = null
  private topbarSchemaWrapEl: HTMLDivElement | null = null
  private topbarSchemaSelectEl: HTMLSelectElement | null = null
  private topbarFilterInputEl: HTMLInputElement | null = null
  private topbarCountEl: HTMLSpanElement | null = null
  private topbarTrackEl: HTMLDivElement | null = null
  private topbarAllBtn: HTMLButtonElement | null = null
  private topbarPopoverEl: HTMLDivElement | null = null
  private topbarPopoverOutsideCleanup: (() => void) | null = null
  private colsPopoverEl: HTMLDivElement | null = null
  private colsPopoverOutsideCleanup: (() => void) | null = null
  private colsPopoverSync: (() => void) | null = null
  private colsPopoverApplyLocale: (() => void) | null = null
  private activeModalBackdrop: HTMLDivElement | null = null
  private activeModalKeyCleanup: (() => void) | null = null
  private activeModalDismiss: (() => void) | null = null
  private lastInspectorLoadedKey = ''
  private lastErLoadedKey = ''
  private suppressOneShotPersistViewMode = false
  private currentTableDisplayRevision = 0
  private currentTableDisplayKey = ''
  private tableDisplayReqGen = 0
  private tableDisplayRevisionByKey = new Map<string, number>()
  private tableDisplayPatchQueues = new Map<
    string,
    {
      inFlight: boolean
      dirty: boolean
      overwrittenByRemoteWhileInFlight: boolean
      inFlightSentNormalized: TableDisplayStateEntry | null
      latestLocalEntry: TableDisplayStateEntry | null
      hasPendingRemoteRebase: boolean
      pendingRemoteRebaseEntry: TableDisplayStateEntry | null
      pendingRemoteRebaseRev: number
      recentSelfRevisions: Set<number>
    }
  >()
  private currentKeymapSettings: EditorKeymapSettings = normalizeShortcutSettings()
  private explainViewModeByTab = new Map<string, 'visual' | 'raw' | 'ai'>()

  constructor() {
    this.txToolbar = new TransactionToolbarController({
      getActiveConnectionId: () => this.activeConnectionId,
      getActiveConnection: () => this.getActiveConnection(),
      isReadOnly: () => this.isActiveConnectionReadOnly(),
      isQueryRunning: () => this.activeQueryId !== null,
      isShowingSqlResult: () => this.isShowingSqlResult,
      getActiveTable: () => this.activeTable,
      getCurrentPage: () => this.currentPage,
      requestPlugin: (method, payload, options) => this.requestPlugin(method, payload, options),
      reloadTableData: (connId, table, page) => {
        void this.loadTableData(connId, table, page)
      },
      showErrorBanner: (title, detail) => {
        this.showQueryBanner('error', title, detail)
      },
      updateStatus: (stateText) => {
        this.updateStatus(stateText)
      },
    })
    this.valueInspector = new ValueInspectorController({
      getInspectButton: () => this.inspectCellBtn,
      getDataGrid: () => this.dataGrid,
      onOpenStateChange: () => {
        this.syncGridViewRailStates()
      },
      getActiveTarget: () => {
        const editable = this.resolveEditableTargetTable()
        return {
          connectionId: this.activeConnectionId,
          table: editable?.table ?? this.activeTable,
          schema: editable?.schema ?? this.activeSchema,
          page: this.currentPage,
          viewSeq: this.gridViewSeq,
          isShowingSqlResult: this.isShowingSqlResult,
        }
      },
      updateCell: (params) => this.handleUpdateCell(params),
      reloadTableData: (connId, table, page) => this.loadTableData(connId, table, page),
      updateStatus: (stateText) => this.updateStatus(stateText),
    })
    this.queryHistoryDrawer = new QueryHistoryDrawerController({
      getDrawerEl: () => this.historyDrawerEl,
      getListEl: () => this.historyListEl,
      getToggleBtn: () => this.historyBtn,
      setSqlText: (sql) => {
        this.sqlConsole?.setText(sql)
        this.sqlConsole?.focus()
      },
      insertSqlText: (sql) => {
        this.sqlConsole?.insertText(sql)
        this.sqlConsole?.focus()
      },
      requestPlugin: (method, payload, options) => this.requestPlugin(method, payload, options),
      updateStatus: (stateText) => this.updateStatus(stateText),
    })
    this.injectStyles()
    this.syncInitialThemeFromHost()
    this.buildDOM()
    this.restoreStudioViewStateFromLocal()
    this.bindEvents()
  }

  private createElapsedTimer(onTick: (elapsedText: string, elapsedMs: number) => void): () => void {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    let stopped = false
    const timerId = setInterval(() => {
      if (stopped) return
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      const elapsedMs = Math.max(0, now - startedAt)
      onTick(`${(elapsedMs / 1000).toFixed(1)}s`, elapsedMs)
    }, 100)
    const stop = () => {
      if (stopped) return
      stopped = true
      clearInterval(timerId)
      this.activeTimerStops.delete(stop)
    }
    this.activeTimerStops.add(stop)
    return stop
  }

  private stopAllTimers(): void {
    for (const stop of Array.from(this.activeTimerStops)) {
      stop()
    }
    this.activeTimerStops.clear()
  }

  private getSessionScopeKey(): string | undefined {
    if (typeof this.boundConnectionId === 'string' && this.boundConnectionId.trim()) {
      return this.boundConnectionId.trim()
    }
    return undefined
  }

  private readLocalStudioViewState(): StudioPersistedViewState | null {
    const scopeKey =
      typeof this.getSessionScopeKey === 'function' ? this.getSessionScopeKey() : undefined
    return readLocalStudioViewState(scopeKey)
  }

  private recordSelectedSchema(connectionId: string, schema: string, explicit: boolean): void {
    const cleanConn = connectionId.trim()
    const cleanSchema = schema.trim()
    if (!cleanConn || !cleanSchema) return
    this.selectedSchemaByConn[cleanConn] = cleanSchema
    if (explicit) {
      this.selectedSchemaUpdatedAtByConn[cleanConn] = Math.max(
        Date.now(),
        (this.selectedSchemaUpdatedAtByConn[cleanConn] || 0) + 1
      )
    } else if (!(cleanConn in this.selectedSchemaUpdatedAtByConn)) {
      this.selectedSchemaUpdatedAtByConn[cleanConn] = 0
    }
  }

  private reconcileSelectedSchemasFromSnapshot(
    saved: StudioPersistedViewState,
    forceOverwrite: boolean
  ): void {
    const savedSchemas = sanitizeStringRecord(saved.selectedSchemaByConn)
    const hasTsMap =
      saved.selectedSchemaUpdatedAtByConn !== undefined &&
      saved.selectedSchemaUpdatedAtByConn !== null &&
      typeof saved.selectedSchemaUpdatedAtByConn === 'object' &&
      !Array.isArray(saved.selectedSchemaUpdatedAtByConn)
    const savedTsMap = hasTsMap ? sanitizeNumberRecord(saved.selectedSchemaUpdatedAtByConn) : {}
    const fallbackTs =
      !hasTsMap &&
      typeof saved.updatedAt === 'number' &&
      Number.isFinite(saved.updatedAt) &&
      saved.updatedAt >= 0
        ? saved.updatedAt
        : 0
    const currentTargetConn = this.pendingDocConnectionId || this.activeConnectionId
    for (const [cid, schema] of Object.entries(savedSchemas)) {
      const savedTs = hasTsMap ? (savedTsMap[cid] ?? 0) : fallbackTs
      const currentTs = this.selectedSchemaUpdatedAtByConn[cid] ?? -1
      if (forceOverwrite || !this.selectedSchemaByConn[cid] || savedTs > currentTs) {
        this.selectedSchemaByConn[cid] = schema
        this.selectedSchemaUpdatedAtByConn[cid] = Math.max(0, savedTs)
        if (!this.hasUserInteraction && cid === currentTargetConn) {
          const currentResolved = (this.pendingDocSchema || this.selectedSchema || '').trim()
          if (currentResolved !== schema) {
            const hadDifferentSchema = currentResolved.length > 0
            this.selectedSchema = schema
            this.activeSchema = schema
            this.pendingDocSchema = schema
            if (hadDifferentSchema) {
              this.activeTable = null
              this.pendingDocTable = null
            }
            if (
              this.pendingBootDataCache?.activeConnectionId === cid &&
              (this.pendingBootDataCache.selectedSchema ||
                this.pendingBootDataCache.activeSchema ||
                '') !== schema
            ) {
              this.pendingBootDataCache = null
            }
            if (this.hasLoadedActiveConnection) {
              this.hasLoadedActiveConnection = false
            }
          }
        }
      }
    }
  }

  private applyRestoredStudioViewState(
    saved: StudioPersistedViewState | null,
    options?: { forceOverwritePending?: boolean }
  ): void {
    if (!saved || typeof saved !== 'object') return
    const forceOverwrite = Boolean(options?.forceOverwritePending)
    this.isRestoringViewState = true
    try {
      if (typeof saved.updatedAt === 'number' && Number.isFinite(saved.updatedAt)) {
        this.restoredViewStateUpdatedAt = Math.max(this.restoredViewStateUpdatedAt, saved.updatedAt)
      }
      if (
        saved.pageSize &&
        Number.isFinite(saved.pageSize) &&
        [100, 500, 1000, 5000, 10000].includes(Number(saved.pageSize))
      ) {
        this.pageSize = Number(saved.pageSize)
        if (this.pageSizeSelectEl) {
          this.pageSizeSelectEl.value = String(this.pageSize)
          syncStudioSelectTooltip(this.pageSizeSelectEl, t('studio.grid.rowsPerPageAria'))
        }
      }
      if (saved.customSqlPanePx && Number.isFinite(saved.customSqlPanePx) && saved.customSqlPanePx >= 80) {
        this.customSqlPanePx = Number(saved.customSqlPanePx)
      }
      if (typeof saved.filterQuery === 'string' && this.searchInputEl) {
        this.filterQuery = saved.filterQuery.toLowerCase()
        this.searchInputEl.value = saved.filterQuery
        if (this.topbarFilterInputEl) {
          this.topbarFilterInputEl.value = saved.filterQuery
        }
      }
      if (typeof saved.sidebarCollapsed === 'boolean') {
        this.setSidebarCollapsed(saved.sidebarCollapsed, false)
      }
      if (typeof saved.clientFilter === 'string' && this.clientSearchEl) {
        this.clientSearchEl.value = saved.clientFilter
        this.dataGrid?.setClientFilter(saved.clientFilter)
      }
      if (typeof saved.isTransposed === 'boolean' && this.dataGrid) {
        this.dataGrid.setTransposed(saved.isTransposed)
        this.transposeBtn?.classList.toggle('active', saved.isTransposed)
      }
      if (saved.gridViewLayout === 'rail' || saved.gridViewLayout === 'toolbar') {
        this.setGridViewLayout(saved.gridViewLayout, false)
      }
      this.syncGridViewRailStates()
      if ((forceOverwrite || !this.pendingDocConnectionId) && saved.activeConnectionId) {
        this.storedActiveConnectionId = saved.activeConnectionId
        this.pendingDocConnectionId = saved.activeConnectionId
      }
      if ((forceOverwrite || !this.pendingDocTable) && saved.activeTable) {
        this.pendingDocTable = saved.activeTable
        this.activeTable = saved.activeTable
      } else if (forceOverwrite && !saved.activeTable) {
        this.pendingDocTable = null
        this.activeTable = null
      }
      const restoredConnId =
        (typeof saved.activeConnectionId === 'string' && saved.activeConnectionId) ||
        this.pendingDocConnectionId ||
        this.activeConnectionId ||
        null
      const savedSchemasRec = sanitizeStringRecord(saved.selectedSchemaByConn)
      const restoredSchema =
        (typeof saved.selectedSchema === 'string' && saved.selectedSchema.trim()) ||
        (restoredConnId ? savedSchemasRec[restoredConnId] || this.selectedSchemaByConn[restoredConnId] : undefined) ||
        (typeof saved.activeSchema === 'string' && saved.activeSchema.trim()
          ? saved.activeSchema.trim()
          : undefined)
      if ((forceOverwrite || !this.pendingDocSchema) && restoredSchema) {
        this.pendingDocSchema = restoredSchema
        this.activeSchema = restoredSchema
        this.selectedSchema = restoredSchema
      }
      this.reconcileSelectedSchemasFromSnapshot(saved, forceOverwrite)
      if (restoredConnId && restoredSchema && !this.selectedSchemaByConn[restoredConnId]) {
        const snapshotTs =
          typeof saved.updatedAt === 'number' && Number.isFinite(saved.updatedAt) && saved.updatedAt >= 0
            ? saved.updatedAt
            : 0
        this.selectedSchemaByConn[restoredConnId] = restoredSchema
        this.selectedSchemaUpdatedAtByConn[restoredConnId] = snapshotTs
      }
      if (typeof saved.activeWhereClause === 'string' && saved.activeWhereClause.trim()) {
        this.activeWhereClause = saved.activeWhereClause
        if (this.whereInputEl) this.whereInputEl.value = saved.activeWhereClause
      }
      if (typeof saved.activeOrderByClause === 'string' && saved.activeOrderByClause.trim()) {
        this.activeOrderByClause = saved.activeOrderByClause
        if (this.orderByInputEl) this.orderByInputEl.value = saved.activeOrderByClause
      }
      if (saved.currentPage && Number.isFinite(saved.currentPage) && saved.currentPage >= 1) {
        this.currentPage = Math.floor(saved.currentPage)
        this.restoredPageOnBoot = this.currentPage
      }
      if (
        typeof saved.sqlDraft === 'string' &&
        saved.sqlDraft.trim().length > 0 &&
        !this.documentSession
      ) {
        this.hasRestoredSqlState = true
        this.suppressDocSync = true
        try {
          if (this.sqlConsole && this.sqlConsole.getText() !== saved.sqlDraft) {
            this.sqlConsole.setText(saved.sqlDraft)
          }
        } finally {
          this.suppressDocSync = false
        }
      }
      if (
        saved.consoleTabs &&
        Array.isArray(saved.consoleTabs.tabs) &&
        saved.consoleTabs.tabs.length > 0 &&
        !this.documentSession
      ) {
        this.hasRestoredSqlState = true
        this.consoleTabs = new ConsoleTabsManager(saved.consoleTabs)
        const savedTab = this.consoleTabs.getActiveTab()
        this.suppressDocSync = true
        try {
          if (this.sqlConsole && this.sqlConsole.getText() !== savedTab.sql) {
            this.sqlConsole.setText(savedTab.sql)
          }
        } finally {
          this.suppressDocSync = false
        }
      } else if (typeof saved.sqlDraft === 'string') {
        this.consoleTabs.updateActiveSql(saved.sqlDraft)
      }
      this.renderConsoleTabs()
      if (saved.columnConfigByTable && typeof saved.columnConfigByTable === 'object') {
        const nextMap: Record<string, TableColumnConfig> = {}
        for (const [k, v] of Object.entries(saved.columnConfigByTable)) {
          if (v && Array.isArray(v.hidden) && Array.isArray(v.pinned)) {
            nextMap[k] = {
              hidden: v.hidden.filter((x): x is string => typeof x === 'string'),
              pinned: v.pinned.filter((x): x is string => typeof x === 'string'),
            }
          }
        }
        this.columnConfigByTable = nextMap
      }
      if (
        saved.activeViewMode &&
        isValidStudioViewMode(saved.activeViewMode)
      ) {
        this.switchMode(saved.activeViewMode)
      } else if (this.customSqlPanePx !== null) {
        this.applyClampedSplitPaneHeight()
      }
      if (saved.scrollState && typeof saved.scrollState === 'object') {
        this.pendingScrollState = saved.scrollState
        const sc = saved.scrollState
        const restoreScroll = () => {
          this.scrollRestoreRafId = null
          if (this.isDestroyed) return
          if (this.sidebarListEl && typeof sc.sidebarTop === 'number' && sc.sidebarTop > 0) {
            this.sidebarListEl.scrollTop = sc.sidebarTop
          }
          const gridScrollEl = this.gridAreaEl?.querySelector('.datanoa-grid-container')
          if (gridScrollEl instanceof HTMLElement) {
            if (typeof sc.gridTop === 'number' && sc.gridTop > 0) gridScrollEl.scrollTop = sc.gridTop
            if (typeof sc.gridLeft === 'number' && sc.gridLeft > 0) gridScrollEl.scrollLeft = sc.gridLeft
          }
        }
        if (typeof requestAnimationFrame === 'function') {
          if (this.scrollRestoreRafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.scrollRestoreRafId)
          }
          this.scrollRestoreRafId = requestAnimationFrame(restoreScroll)
        } else {
          restoreScroll()
        }
      }
      if (this.customSqlPanePx !== null && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          this.applyClampedSplitPaneHeight()
          this.dataGrid?.handleViewportResize()
        })
      }
    } finally {
      this.isRestoringViewState = false
    }
  }

  private static readonly WARM_CACHE_FRESH_MS = 60_000

  private isWarmCacheFresh(updatedAt?: number): boolean {
    if (!updatedAt || !Number.isFinite(updatedAt)) return false
    return Date.now() - updatedAt < DatanoaStudioEditor.WARM_CACHE_FRESH_MS
  }

  private doesWarmPageCacheMatchCurrentQuery(cache: StudioWarmCacheSnapshot | null): boolean {
    if (!cache?.pageData) return false
    if (this.activeTable && cache.activeTable && cache.activeTable !== this.activeTable) return false
    if (
      this.activeSchema &&
      cache.activeSchema &&
      cache.activeSchema !== this.activeSchema
    ) {
      return false
    }
    if ((cache.whereClause || '') !== (this.activeWhereClause || '')) return false
    if ((cache.orderByClause || '') !== (this.activeOrderByClause || '')) return false
    if (cache.page && cache.page !== this.currentPage) return false
    if (cache.pageSize && cache.pageSize !== this.pageSize) return false
    return true
  }

  private applyBootCacheMetadata(cache: StudioWarmCacheSnapshot): void {
    if (cache.selectedSchemaByConn && typeof cache.selectedSchemaByConn === 'object') {
      for (const [cid, sch] of Object.entries(sanitizeStringRecord(cache.selectedSchemaByConn))) {
        if (!this.selectedSchemaByConn[cid]) {
          this.recordSelectedSchema(cid, sch, false)
        }
      }
    }
    if (cache.availableSchemasByConn && typeof cache.availableSchemasByConn === 'object') {
      for (const [cid, list] of Object.entries(sanitizeStringArrayRecord(cache.availableSchemasByConn))) {
        if (!this.availableSchemasByConn[cid]) {
          this.availableSchemasByConn[cid] = list
        }
      }
    }
    if (cache.defaultSchemaByConn && typeof cache.defaultSchemaByConn === 'object') {
      for (const [cid, sch] of Object.entries(sanitizeStringRecord(cache.defaultSchemaByConn))) {
        if (!this.defaultSchemaByConn[cid]) {
          this.defaultSchemaByConn[cid] = sch
        }
      }
    }
    if (cache.schemaObjectsByKey && typeof cache.schemaObjectsByKey === 'object') {
      for (const [k, objs] of Object.entries(cache.schemaObjectsByKey)) {
        if (Array.isArray(objs) && !this.schemaObjectsByConnSchema.has(k)) {
          this.schemaObjectsByConnSchema.set(k, objs)
        }
      }
    }
  }

  private hydrateCachedGridAndSchemaFromSnapshot(
    targetConnId: string,
    matchedConn: ConnectionProfile | undefined,
    cache: StudioWarmCacheSnapshot
  ): { hydratedGrid: boolean; isTruncatedWarmPage: boolean; schemaMatches: boolean } {
    this.applyBootCacheMetadata(cache)
    const targetSchema = (this.pendingDocSchema || this.selectedSchema || this.activeSchema || '').trim()
    const cacheSchema = (cache.selectedSchema || cache.activeSchema || '').trim()
    const schemaMatches = !targetSchema || !cacheSchema || targetSchema === cacheSchema

    if (schemaMatches) {
      if (Array.isArray(cache.availableSchemas)) {
        this.availableSchemas = cache.availableSchemas.filter(
          (s) => typeof s === 'string' && s.length > 0
        )
        if (this.availableSchemas.length > 0) {
          this.availableSchemasByConn[targetConnId] = this.availableSchemas.slice()
        }
      }
      if (typeof cache.defaultSchema === 'string' && cache.defaultSchema) {
        this.defaultSchema = cache.defaultSchema
        this.defaultSchemaByConn[targetConnId] = cache.defaultSchema
      }
      if (!this.selectedSchema && typeof cache.selectedSchema === 'string' && cache.selectedSchema) {
        this.selectedSchema = cache.selectedSchema
        this.selectedSchemaByConn[targetConnId] = cache.selectedSchema
      }
      if (Array.isArray(cache.schemaObjects)) {
        this.schemaObjects = cache.schemaObjects
        const schKey = this.makeConnSchemaKey(
          targetConnId,
          this.selectedSchema || cache.selectedSchema || this.defaultSchema
        )
        if (!this.schemaObjectsByConnSchema.has(schKey)) {
          this.schemaObjectsByConnSchema.set(schKey, cache.schemaObjects)
        }
      }
      if (cache.schemaMap && typeof cache.schemaMap === 'object') {
        this.schemaMap = cache.schemaMap
        this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable || undefined)
      }
      if (!this.activeTable && cache.activeTable) {
        this.activeTable = cache.activeTable
      }
      if (!this.activeSchema && cache.activeSchema) {
        this.activeSchema = cache.activeSchema
      }
      if (cache.activeObjectKind) {
        this.activeObjectKind = cache.activeObjectKind
      }
      if (cache.activeReadOnlyObject) {
        this.activeReadOnlyObject = cache.activeReadOnlyObject
      }
    } else {
      if (Array.isArray(this.availableSchemasByConn[targetConnId])) {
        this.availableSchemas = this.availableSchemasByConn[targetConnId].slice()
      }
      if (this.defaultSchemaByConn[targetConnId]) {
        this.defaultSchema = this.defaultSchemaByConn[targetConnId]
      }
      const cachedForTarget = this.schemaObjectsByConnSchema.get(
        this.makeConnSchemaKey(targetConnId, targetSchema)
      )
      if (cachedForTarget) {
        this.schemaObjects = cachedForTarget
      }
    }

    this.updateSchemaSwitcherDisplay()
    if (this.schemaObjects.length > 0 || (schemaMatches && Array.isArray(cache.schemaObjects))) {
      this.isIntrospectingSchema = false
      this.renderSidebarObjects()
    }

    let hydratedGrid = false
    let isTruncatedWarmPage = false
    if (schemaMatches && cache.isShowingSqlResult && cache.lastSqlResult) {
      this.isShowingSqlResult = true
      this.applyActiveQueryResult(cache.lastSqlResult)
      const cachedRes = cache.lastSqlResult
      const rowCount = cachedRes.rowCount ?? (cachedRes.rows ? cachedRes.rows.length : 0)
      this.currentPage = 1
      this.totalRows = rowCount
      this.currentColCount = cachedRes.isSelect ? (cachedRes.columns?.length ?? 0) : 0
      this.currentMetricsTruncated = Boolean(cachedRes.isSelect && cachedRes.truncated)
      this.currentPageRowCount = cachedRes.rows ? cachedRes.rows.length : 0
      if (this.gridSubbarTitleEl) {
        this.gridSubbarTitleEl.textContent = cachedRes.isSelect
          ? t('studio.result.sqlResultDefault')
          : t('studio.result.executedAffected', { count: cachedRes.affectedRows ?? 0 })
      }
      if (this.gridPageInfoEl) {
        const rowLabel = tp('studio.result.rowsCount', rowCount)
        this.gridPageInfoEl.textContent = cachedRes.truncated
          ? t('studio.result.labelTruncated', { rowLabel })
          : rowLabel
      }
      this.updateStatus(
        t('studio.status.ready'),
        formatGridStatusMetrics(
          cachedRes.isSelect ? rowCount : (cachedRes.affectedRows ?? 0),
          this.currentColCount,
          {
            truncated: this.currentMetricsTruncated,
            unit: cachedRes.isSelect ? 'row' : 'affected',
          }
        )
      )
      hydratedGrid = true
    } else if (schemaMatches && this.doesWarmPageCacheMatchCurrentQuery(cache) && cache.pageData) {
      const cachedPage = cache.pageData
      const readOnly = Boolean(matchedConn?.readOnly)
      if (!this.activeTable && cache.activeTable) {
        this.activeTable = cache.activeTable
        this.activeSchema = cache.activeSchema || undefined
      }
      this.lastPageData = cachedPage
      this.lastLoadedTableKey = buildStudioTableKey(
        targetConnId,
        this.activeSchema,
        this.activeTable || ''
      )
      this.loadedDataTableKey = this.lastLoadedTableKey
      this.currentPage = cachedPage.page || this.currentPage || 1
      this.totalRows = cachedPage.totalRows || 0
      this.currentColCount = cachedPage.columns.length
      this.currentMetricsTruncated = false
      this.currentPageRowCount = Array.isArray(cachedPage.rows) ? cachedPage.rows.length : 0
      const expectedPageRows = Math.min(
        Math.max(0, this.totalRows - (this.currentPage - 1) * this.pageSize),
        this.pageSize
      )
      isTruncatedWarmPage = this.currentPageRowCount < expectedPageRows
      const bootCaps = getDriverCapabilities(matchedConn?.driver || 'sqlite', { readOnly })
      this.currentCanEdit = Boolean(cachedPage.canEdit) && bootCaps.canEditGrid
      this.dataGrid?.setContextMeta(
        this.activeTable || '',
        matchedConn?.driver || 'sqlite',
        targetConnId,
        this.activeSchema || ''
      )
      const cachedKey = buildStudioTableKey(
        targetConnId,
        this.activeSchema,
        this.activeTable || ''
      )
      const legacyCachedKey = canUseLegacyStudioTableKeyFallback(
        targetConnId,
        this.activeSchema,
        this.activeTable || ''
      )
        ? buildLegacyStudioTableKey(targetConnId, this.activeSchema, this.activeTable || '')
        : null
      const savedColCfg =
        this.columnConfigByTable[cachedKey] ??
        (legacyCachedKey ? this.columnConfigByTable[legacyCachedKey] : undefined)
      if (savedColCfg) {
        this.dataGrid?.setColumnConfig({ ...savedColCfg })
      }
      this.dataGrid?.setData({ ...cachedPage, canEdit: this.currentCanEdit })
      const totalPages = Math.max(1, Math.ceil(this.totalRows / this.pageSize))
      if (this.gridSubbarTitleEl && this.activeTable) {
        this.gridSubbarTitleEl.textContent = readOnly
          ? t('studio.grid.tableReadOnlyBadge', { table: this.activeTable })
          : this.activeTable
      }
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent = t('studio.grid.pageCounter', {
          page: this.currentPage,
          totalPages,
          totalRows: this.totalRows,
        })
      }
      this.updateStatus(
        this.activeTable
          ? t('studio.status.readyTable', { table: this.activeTable })
          : t('studio.status.ready'),
        formatGridStatusMetrics(this.totalRows, this.currentColCount)
      )
      hydratedGrid = true
    } else if (
      schemaMatches &&
      Array.isArray(cache.schemaObjects) &&
      cache.schemaObjects.length === 0 &&
      !cache.activeTable &&
      !this.activeTable &&
      this.availableSchemas.length > 0
    ) {
      this.currentColCount = 0
      this.currentMetricsTruncated = false
      this.currentPageRowCount = 0
      const emptyMsg = this.selectedSchema
        ? t('studio.grid.noObjectsSchema', { schema: this.selectedSchema })
        : t('studio.grid.noObjectsConn')
      this.dataGrid?.setEmptyMessage(emptyMsg)
      this.dataGrid?.setData({
        columns: [],
        rows: [],
        totalRows: 0,
        page: 1,
        pageSize: this.pageSize,
        primaryKey: [],
        canEdit: false,
      })
      if (this.gridSubbarTitleEl) {
        this.gridSubbarTitleEl.textContent = t('studio.grid.selectTable')
      }
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent = t('studio.grid.pageOne')
      }
      this.updateStatus(t('studio.status.connectedNoTables'), t('studio.result.zeroRows'))
      hydratedGrid = true
    }

    this.updatePaginationButtons()
    this.updateExportDropdownOptions()
    this.consumePendingScrollState()

    return { hydratedGrid, isTruncatedWarmPage, schemaMatches }
  }

  private hydrateWarmCacheIntoDom(warm: StudioWarmCacheSnapshot): boolean {
    this.applyBootCacheMetadata(warm)
    const conns = Array.isArray(warm.connections) ? warm.connections : []
    const targetConnId =
      this.pendingDocConnectionId || this.activeConnectionId || warm.activeConnectionId || null
    if (!targetConnId || conns.length === 0) return false
    if (warm.activeConnectionId && warm.activeConnectionId !== targetConnId) return false
    const matchedConn = conns.find((c) => c.id === targetConnId)
    if (!matchedConn) return false

    this.connections = conns
    if (Array.isArray(warm.folderOrder)) {
      this.folderOrder = normalizeFolderOrder(warm.folderOrder)
    }
    const prevConnId = this.activeConnectionId
    this.activeConnectionId = targetConnId
    this.pendingBootDataCache = warm
    this.warmBootUpdatedAt = Number.isFinite(warm.updatedAt) ? warm.updatedAt : 0

    this.populateConnectionSelectDom(targetConnId)
    this.applyActiveConnectionPresentation(matchedConn)
    if (prevConnId !== targetConnId && this.isAiInlineReady()) {
      this.sqlConsole?.notifyAiAvailabilityChanged()
    }

    const { hydratedGrid, isTruncatedWarmPage, schemaMatches } =
      this.hydrateCachedGridAndSchemaFromSnapshot(targetConnId, matchedConn, warm)

    const hasValidCachedSchema =
      schemaMatches &&
      (this.schemaObjects.length > 0 ||
        (Array.isArray(warm.schemaObjects) &&
          warm.schemaObjects.length === 0 &&
          !warm.activeTable &&
          this.availableSchemas.length > 0))
    if (hydratedGrid && hasValidCachedSchema) {
      this.hasWarmBootHydrated = true
      if (this.isWarmCacheFresh(this.warmBootUpdatedAt) && !isTruncatedWarmPage) {
        this.hasLoadedActiveConnection = true
        this.pendingDocConnectionId = null
        this.pendingDocTable = null
        this.pendingDocSchema = undefined
        this.pendingBootDataCache = null
      }
      return true
    }
    return false
  }

  private tryHydratePendingBootCache(connectionId: string): {
    loaded: boolean
    hydratedGrid: boolean
  } {
    const cache =
      this.pendingBootDataCache && this.pendingBootDataCache.activeConnectionId === connectionId
        ? this.pendingBootDataCache
        : null
    if (!cache) return { loaded: false, hydratedGrid: false }
    const conn = this.connections.find((c) => c.id === connectionId)
    const { hydratedGrid, isTruncatedWarmPage, schemaMatches } =
      this.hydrateCachedGridAndSchemaFromSnapshot(connectionId, conn, cache)
    const hasValidCachedSchema =
      schemaMatches &&
      (this.schemaObjects.length > 0 ||
        (Array.isArray(cache.schemaObjects) &&
          cache.schemaObjects.length === 0 &&
          !cache.activeTable &&
          this.availableSchemas.length > 0))
    if (hydratedGrid && !isTruncatedWarmPage && hasValidCachedSchema && this.isWarmCacheFresh(cache.updatedAt)) {
      this.hasLoadedActiveConnection = true
      this.pendingDocConnectionId = null
      this.pendingDocTable = null
      this.pendingDocSchema = undefined
      this.pendingBootDataCache = null
      this.saveStudioDataCache()
      this.consumePendingImportAction()
      return { loaded: true, hydratedGrid: true }
    }
    return { loaded: false, hydratedGrid }
  }

  private restoreStudioViewStateFromLocal(): void {
    const scopeKey = this.getSessionScopeKey()
    const saved = this.readLocalStudioViewState()
    if (saved) {
      this.hasRestoredLocalViewState = true
      this.applyRestoredStudioViewState(saved)
    }
    const warm = readLocalStudioWarmCache(scopeKey)
    if (warm) {
      this.hydrateWarmCacheIntoDom(warm)
    }
  }

  private getSplitPaneBounds(): { min: number; max: number } {
    const measuredMain = this.mainViewEl?.getBoundingClientRect?.().height || 0
    const fallbackMain =
      typeof window !== 'undefined' ? Math.max(240, (window.innerHeight || 680) - 80) : 600
    const mainHeight = measuredMain > 0 ? measuredMain : fallbackMain
    const maxByRatio = Math.floor(mainHeight * 0.72)
    const maxByGridMin = Math.max(80, Math.floor(mainHeight - 140))
    const maxPx = Math.max(80, Math.min(maxByRatio, maxByGridMin))
    return { min: 80, max: maxPx }
  }

  private getClampedSqlPanePx(
    desiredPx: number,
    bounds?: { min: number; max: number }
  ): number {
    const resolved = bounds ?? this.getSplitPaneBounds()
    return Math.max(resolved.min, Math.min(resolved.max, Math.round(desiredPx)))
  }

  private syncSplitResizerAria(
    currentPx: number | null,
    bounds?: { min: number; max: number }
  ): void {
    if (!this.splitResizerEl) return
    const resolved = bounds ?? this.getSplitPaneBounds()
    this.splitResizerEl.setAttribute('aria-valuemin', String(resolved.min))
    this.splitResizerEl.setAttribute('aria-valuemax', String(resolved.max))
    if (currentPx !== null && Number.isFinite(currentPx)) {
      this.splitResizerEl.setAttribute('aria-valuenow', String(Math.round(currentPx)))
    } else {
      this.splitResizerEl.removeAttribute('aria-valuenow')
    }
  }

  private applyClampedSplitPaneHeight(): void {
    if (
      (this.activeViewMode !== 'split' && this.activeViewMode !== 'sql') ||
      !this.sqlAreaEl ||
      this.customSqlPanePx === null
    ) {
      return
    }
    const bounds = this.getSplitPaneBounds()
    const clamped = this.getClampedSqlPanePx(this.customSqlPanePx, bounds)
    this.sqlAreaEl.style.flex = `0 0 ${clamped}px`
    this.syncSplitResizerAria(clamped, bounds)
  }

  private utf8ByteLength(value: unknown): number {
    try {
      const json = JSON.stringify(value) || ''
      return typeof TextEncoder === 'function'
        ? new TextEncoder().encode(json).length
        : json.length * 2
    } catch {
      return Infinity
    }
  }

  private makeConnSchemaKey(connectionId: string, schema?: string): string {
    return `${encodeURIComponent(connectionId)}:${encodeURIComponent((schema || '').trim())}`
  }

  private serializeSchemaObjectsByKey(): Record<string, SchemaObject[]> | undefined {
    if (this.schemaObjectsByConnSchema.size === 0) return undefined
    const entries = Array.from(this.schemaObjectsByConnSchema.entries())
    const recent = entries.slice(Math.max(0, entries.length - 8))
    const out: Record<string, SchemaObject[]> = {}
    for (const [k, list] of recent) {
      if (Array.isArray(list)) {
        out[k] = list.slice(0, 250)
      }
    }
    return Object.keys(out).length > 0 ? out : undefined
  }

  private hasPersistedSessionTarget(): boolean {
    return Boolean(
      this.activeConnectionId ||
        this.pendingDocConnectionId ||
        this.storedActiveConnectionId ||
        this.selectedSchema ||
        this.pendingDocSchema ||
        Object.keys(this.selectedSchemaByConn).length > 0
    )
  }

  private isManagedStudioDocument(
    hasMetadataHeaders = this.preservedMetadataLines.length > 0 || Boolean(this.boundDocumentKey)
  ): boolean {
    const docPath = this.getLocalDocumentPathSync().toLowerCase()
    if (docPath.endsWith('.datanoa')) return true
    if (docPath.endsWith('.sql')) return false
    return !docPath && hasMetadataHeaders
  }

  private shouldSyncMetadataHeaders(): boolean {
    return this.preservedMetadataLines.length > 0 || this.isManagedStudioDocument(false)
  }

  private writeStudioViewStateNow(): void {
    if (this.isRestoringViewState || this.isDestroyed || typeof window === 'undefined') return
    if (
      !this.hasRestoredBootState &&
      !this.hasRestoredLocalViewState &&
      !this.hasUserInteraction &&
      !this.activeConnectionId &&
      !this.selectedSchema
    ) {
      return
    }
    const persistedMode: StudioViewMode =
      this.suppressOneShotPersistViewMode && this.activeViewMode === 'er'
        ? readLocalStudioViewState()?.activeViewMode || 'split'
        : this.activeViewMode
    const snapshot: StudioPersistedViewState = {
      updatedAt: Date.now(),
      activeViewMode: persistedMode,
      activeConnectionId: this.activeConnectionId,
      activeTable: this.activeTable,
      activeSchema: this.activeSchema,
      selectedSchema: this.selectedSchema,
      selectedSchemaByConn: sanitizeStringRecord(this.selectedSchemaByConn),
      selectedSchemaUpdatedAtByConn: sanitizeNumberRecord(this.selectedSchemaUpdatedAtByConn),
      currentPage: this.currentPage,
      pageSize: this.pageSize,
      activeWhereClause: this.activeWhereClause,
      activeOrderByClause: this.activeOrderByClause,
      clientFilter: this.clientSearchEl?.value || '',
      filterQuery: this.searchInputEl?.value || '',
      isTransposed: Boolean(this.dataGrid?.getTransposed()),
      gridViewLayout: this.gridViewLayout,
      sidebarCollapsed: this.sidebarCollapsed,
      customSqlPanePx: this.customSqlPanePx,
      sqlDraft: this.sqlConsole?.getText() || '',
      consoleTabs: this.consoleTabs.toPersistedState(),
      columnConfigByTable: this.columnConfigByTable,
      scrollState: (() => {
        const gridScrollEl = this.gridAreaEl?.querySelector('.datanoa-grid-container')
        return {
          sidebarTop: this.sidebarListEl ? Math.round(this.sidebarListEl.scrollTop) : 0,
          gridTop: gridScrollEl instanceof HTMLElement ? Math.round(gridScrollEl.scrollTop) : 0,
          gridLeft: gridScrollEl instanceof HTMLElement ? Math.round(gridScrollEl.scrollLeft) : 0,
        }
      })(),
    }
    if (this.tabLifecycleBannerState) return
    const scopeKey = this.getSessionScopeKey()
    writeStudioViewStateSnapshot(snapshot, scopeKey)
    const workerViewState: StudioPersistedViewState = { ...snapshot }
    if (this.utf8ByteLength(workerViewState) > 200_000) {
      delete workerViewState.consoleTabs
      delete workerViewState.columnConfigByTable
      if (typeof workerViewState.sqlDraft === 'string' && workerViewState.sqlDraft.length > 16_000) {
        workerViewState.sqlDraft = workerViewState.sqlDraft.slice(0, 16_000)
      }
    }
    try {
      this.snapshotCoalescer.enqueue({ viewState: workerViewState })
    } catch {
      // Ignore worker session save failure in minimal test contexts
    }
  }

  private consumePendingScrollState(): void {
    if (!this.pendingScrollState || this.isDestroyed) return
    const sc = this.pendingScrollState
    this.pendingScrollState = null
    const applyRestoredScroll = () => {
      this.scrollRestoreRafId = null
      if (this.isDestroyed) return
      if (this.sidebarListEl && typeof sc.sidebarTop === 'number' && sc.sidebarTop > 0) {
        this.sidebarListEl.scrollTop = sc.sidebarTop
      }
      if (typeof sc.gridLeft === 'number' && sc.gridLeft > 0) {
        this.dataGrid?.setScrollLeft(sc.gridLeft)
      }
      const gridScrollEl = this.gridAreaEl?.querySelector('.datanoa-grid-container')
      if (gridScrollEl instanceof HTMLElement) {
        if (typeof sc.gridTop === 'number' && sc.gridTop > 0) gridScrollEl.scrollTop = sc.gridTop
        if (typeof sc.gridLeft === 'number' && sc.gridLeft > 0) gridScrollEl.scrollLeft = sc.gridLeft
      }
    }
    if (typeof requestAnimationFrame === 'function') {
      if (this.scrollRestoreRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.scrollRestoreRafId)
      }
      this.scrollRestoreRafId = requestAnimationFrame(applyRestoredScroll)
    } else {
      applyRestoredScroll()
    }
  }

  private saveStudioDataCache(): void {
    if (this.isDestroyed || this.tabLifecycleBannerState || typeof window === 'undefined') return
    if (
      !this.hasRestoredBootState &&
      !this.hasRestoredLocalViewState &&
      !this.hasUserInteraction &&
      !this.activeConnectionId &&
      this.connections.length === 0
    ) {
      return
    }
    try {
      const cachedSchemaObjs = Array.isArray(this.schemaObjects)
        ? this.schemaObjects.slice(0, 400)
        : []
      const now = Date.now()
      const schemaObjectsByKey = this.serializeSchemaObjectsByKey()
      const cachePayload: StudioWarmCacheSnapshot = {
        updatedAt: now,
        connections: this.connections,
        folderOrder: normalizeFolderOrder(this.folderOrder),
        activeConnectionId: this.activeConnectionId || null,
        activeTable: this.activeTable || null,
        activeSchema: this.activeSchema || '',
        activeObjectKind: this.activeObjectKind || null,
        activeReadOnlyObject: this.activeReadOnlyObject || null,
        availableSchemas: this.availableSchemas.slice(0, 100),
        defaultSchema: this.defaultSchema || '',
        selectedSchema: this.selectedSchema || '',
        selectedSchemaByConn: sanitizeStringRecord(this.selectedSchemaByConn),
        availableSchemasByConn: sanitizeStringArrayRecord(this.availableSchemasByConn),
        defaultSchemaByConn: sanitizeStringRecord(this.defaultSchemaByConn),
        ...(schemaObjectsByKey && this.utf8ByteLength(schemaObjectsByKey) < 160_000
          ? { schemaObjectsByKey }
          : {}),
        isShowingSqlResult: this.isShowingSqlResult,
        whereClause: containsSensitiveSqlText(this.activeWhereClause || '')
          ? ''
          : this.activeWhereClause || '',
        orderByClause: containsSensitiveSqlText(this.activeOrderByClause || '')
          ? ''
          : this.activeOrderByClause || '',
        page: this.currentPage,
        pageSize: this.pageSize,
        schemaMap: this.utf8ByteLength(this.schemaMap) < 40_000 ? this.schemaMap : null,
        schemaObjects: this.utf8ByteLength(cachedSchemaObjs) < 120_000 ? cachedSchemaObjs : null,
        pageData: null,
        lastSqlResult: null,
      }
      writeLocalStudioWarmCache(cachePayload, this.getSessionScopeKey())

      const workerPayload: Record<string, unknown> = {
        ...cachePayload,
        pageData: null,
        lastSqlResult: null,
      }
      delete workerPayload.connections
      if (this.utf8ByteLength(workerPayload) > 450_000 && workerPayload.schemaObjectsByKey) {
        delete workerPayload.schemaObjectsByKey
      }
      this.snapshotCoalescer.enqueue({ dataCache: workerPayload })
    } catch {
      // Ignore worker dataCache persistence errors
    }
  }

  private saveStudioViewState(immediate = true): void {
    if (this.isRestoringViewState || this.isDestroyed || typeof window === 'undefined') return
    if (this.saveViewStateTimer !== null) {
      clearTimeout(this.saveViewStateTimer)
      this.saveViewStateTimer = null
    }
    if (immediate) {
      this.writeStudioViewStateNow()
      return
    }
    this.saveViewStateTimer = setTimeout(() => {
      this.saveViewStateTimer = null
      this.writeStudioViewStateNow()
    }, 300)
  }

  private flushStudioViewState(): void {
    if (this.saveViewStateTimer !== null) {
      clearTimeout(this.saveViewStateTimer)
      this.saveViewStateTimer = null
    }
    this.writeStudioViewStateNow()
    this.snapshotCoalescer.flushSync()
  }

  private cancelClientSearchDebounce(): void {
    if (this.clientSearchDebounceTimer !== null) {
      clearTimeout(this.clientSearchDebounceTimer)
      this.clientSearchDebounceTimer = null
    }
  }

  private static readonly LIFECYCLE_GUARDED_WRITE_RPCS: ReadonlySet<string> = new Set([
    'query.run',
    'query.explain',
    'data.applyChanges',
    'data.updateCell',
    'data.copyImport.open',
    'data.copyImport.write',
    'data.copyImport.commit',
    'tx.begin',
    'tx.commit',
    'schema.alterTable',
    'schema.createTable',
    'schema.dropTable',
    'schema.truncateTable',
  ])

  private scheduleHostCall<T>(
    method: string,
    fn: () => Promise<T> | T,
    options?: {
      timeoutMs?: number
      signal?: AbortSignal
      priority?: 'bypass' | 'foreground' | 'background'
      maxRetries?: number
    }
  ): Promise<T> {
    return this.rpcScheduler.schedule(() => Promise.resolve(fn()), {
      method,
      priority: options?.priority ?? inferDefaultRpcPriority(method),
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
      maxRetries: options?.maxRetries,
    })
  }

  public attachHostDocumentSession(): void {
    if (typeof window === 'undefined' || this.isDestroyed) return
    const docApi = (
      window as unknown as { orca?: { document?: { session: () => Promise<DocumentSessionLike> } } }
    ).orca?.document
    if (!docApi || typeof docApi.session !== 'function') return
    void this.scheduleHostCall('host:document.session', () => docApi.session(), {
      priority: 'foreground',
    })
      .then((session) => {
        if (!session) return
        if (this.isDestroyed) {
          session.dispose?.()
          return
        }
        this.attachDocumentSession(session)
      })
      .catch(() => {
        // Non-fatal if document session is unavailable
      })
  }

  private async requestPlugin<T = unknown>(
    name: string,
    input?: Record<string, unknown>,
    options?: {
      timeoutMs?: number
      signal?: AbortSignal
      priority?: 'bypass' | 'foreground' | 'background'
      maxRetries?: number
    }
  ): Promise<T> {
    if (
      this.tabLifecycleBannerState &&
      DatanoaStudioEditor.LIFECYCLE_GUARDED_WRITE_RPCS.has(name)
    ) {
      this.updateStatus(this.tabLifecycleBannerState.message)
      throw new Error(this.tabLifecycleBannerState.message)
    }
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) {
      throw new Error(t('studio.conn.orcaBridgeUnavailable'))
    }
    const reqFn = window.orca.plugin.request as unknown as (
      reqName: string,
      reqInput?: unknown,
      reqOptions?: { timeoutMs?: number; signal?: AbortSignal }
    ) => Promise<T>

    const reqOptions: { timeoutMs?: number; signal?: AbortSignal } = {}
    if (options?.timeoutMs !== undefined) reqOptions.timeoutMs = options.timeoutMs
    if (options?.signal !== undefined) reqOptions.signal = options.signal
    const hasReqOptions = reqOptions.timeoutMs !== undefined || reqOptions.signal !== undefined
    const cleanInput = input === undefined ? undefined : sanitizeJsonPayload(input)

    const tracksSelfConnEvent = name === 'connection.save' || name === 'connection.delete'
    const deadline = tracksSelfConnEvent ? Date.now() + 2000 : 0
    if (tracksSelfConnEvent) {
      this.selfConnChangedDeadlines.push(deadline)
      this.selfConnMutationSuppressUntil = Math.max(this.selfConnMutationSuppressUntil, deadline)
    }

    try {
      const result = await this.rpcScheduler.schedule(
        async () => {
          if (cleanInput === undefined && !hasReqOptions) {
            return await reqFn(name)
          }
          if (hasReqOptions) {
            return await reqFn(name, cleanInput, reqOptions)
          }
          return await reqFn(name, cleanInput)
        },
        {
          method: name,
          priority: options?.priority ?? inferDefaultRpcPriority(name),
          signal: options?.signal,
          timeoutMs: options?.timeoutMs,
          maxRetries: options?.maxRetries,
        }
      )
      if (tracksSelfConnEvent) {
        this.selfConnMutationSuppressUntil = Date.now() + 250
      }
      return result
    } catch (err) {
      if (tracksSelfConnEvent) {
        const idx = this.selfConnChangedDeadlines.indexOf(deadline)
        if (idx !== -1) this.selfConnChangedDeadlines.splice(idx, 1)
        if (this.selfConnChangedDeadlines.length === 0) {
          this.selfConnMutationSuppressUntil = 0
        }
      }
      throw err
    }
  }

  private injectStyles(): void {
    if (typeof document === 'undefined') return
    this.styleEl = document.createElement('style')
    this.styleEl.textContent = EDITOR_STYLE
    document.head.appendChild(this.styleEl)
  }

  private syncInitialThemeFromHost(): void {
    detectInitialThemeFromHost()
  }

  private applyHostTypography(typography?: Partial<EditorTypography> | null): void {
    if (!typography) return
    if (this.rootEl) {
      const mono = typography.cssFontFamily || typography.fontFamily
      if (mono) {
        this.rootEl.style.setProperty('--mono-font', mono)
      }
    }
    this.sqlConsole?.applyTypography({
      fontFamily: typography.fontFamily,
      cssFontFamily: typography.cssFontFamily,
      fontSize: typography.fontSize,
      lineHeight: typography.lineHeight,
      fontWeight: typography.fontWeight,
      fontLigatures: typography.fontLigatures,
    })
  }

  private buildDOM(): void {
    if (typeof document === 'undefined') return

    const valueInspectorEl = this.valueInspector.buildElement()
    this.valueInspectorEl = valueInspectorEl
    const dom = createStudioDomTree(
      this.pageSize,
      (parent) => this.buildTransactionToolbar(parent),
      valueInspectorEl
    )

    this.refreshDomStaticLabels = dom.refreshStaticLabels
    this.rootEl = dom.rootEl
    this.sidebarEl = dom.sidebarEl
    this.sidebarToggleBtn = dom.sidebarToggleBtn
    this.connLogoEl = dom.connLogoEl
    this.connSelectEl = dom.connSelectEl
    this.envPillEl = dom.envPillEl
    this.envPillEl.hidden = true
    this.envPillEl.style.display = 'none'
    this.roBadgeEl = dom.roBadgeEl
    this.roBadgeEl.hidden = true
    this.roBadgeEl.style.display = 'none'
    this.editConnBtn = dom.editConnBtn
    this.cautionStripEl = dom.cautionStripEl
    this.cautionStripTextEl = dom.cautionStripTextEl
    this.runBtn = dom.runBtn
    this.runAllBtn = dom.runAllBtn
    this.explainBtn = dom.explainBtn
    this.formatSqlBtn = dom.formatSqlBtn
    this.cancelQueryBtn = dom.cancelQueryBtn
    this.historyBtn = dom.historyBtn
    this.refreshBtn = dom.refreshBtn
    this.sqlToolbarEl = dom.sqlToolbarEl
    this.tabButtons = dom.tabButtons
    this.searchInputEl = dom.searchInputEl
    this.newTableBtn = dom.newTableBtn
    this.schemaSelectEl = dom.schemaSelectEl
    this.exportDdlBtn = dom.exportDdlBtn
    this.sidebarListEl = dom.sidebarListEl
    this.mainViewEl = dom.mainViewEl
    this.tableTopbarEl = dom.tableTopbarEl
    this.topbarSchemaWrapEl = dom.topbarSchemaWrapEl
    this.topbarSchemaSelectEl = dom.topbarSchemaSelectEl
    this.topbarFilterInputEl = dom.topbarFilterInputEl
    this.topbarCountEl = dom.topbarCountEl
    this.topbarTrackEl = dom.topbarTrackEl
    this.topbarAllBtn = dom.topbarAllBtn
    this.topbarNewTableBtn = dom.topbarNewTableBtn
    this.sqlAreaEl = dom.sqlAreaEl
    this.consoleTabsBarEl = dom.consoleTabsBarEl
    this.splitResizerEl = dom.splitResizerEl
    this.historyDrawerEl = dom.historyDrawerEl
    this.historySearchEl = dom.historySearchEl
    this.clearHistoryBtn = dom.clearHistoryBtn
    this.historyListEl = dom.historyListEl
    this.gridSubbarEl = dom.gridSubbarEl
    this.gridActionBarEl = dom.gridActionBarEl
    this.gridSubbarTitleEl = dom.gridSubbarTitleEl
    this.addRowBtn = dom.addRowBtn
    this.delRowBtn = dom.delRowBtn
    this.cloneRowBtn = dom.cloneRowBtn
    this.inspectCellBtn = dom.inspectCellBtn
    this.dmlPreviewBtn = dom.dmlPreviewBtn
    this.submitBtn = dom.submitBtn
    this.revertBtn = dom.revertBtn
    this.transposeBtn = dom.transposeBtn
    this.columnsBtn = dom.columnsBtn
    this.editTableBtn = dom.editTableBtn
    this.importDataBtn = dom.importDataBtn
    this.exportSelectEl = dom.exportSelectEl
    this.gridRailToggleBtn = dom.gridRailToggleBtn
    this.toggleGridPaneBtn = dom.toggleGridPaneBtn
    this.gridStageEl = dom.gridStageEl
    this.gridViewRailEl = dom.gridViewRailEl
    this.moveGridActionGroups = dom.moveGridActionGroups
    this.gridPaneMainEl = dom.gridPaneMainEl
    this.tableViewBtn = dom.tableViewBtn
    this.setGridViewLayout(this.gridViewLayout, false)
    this.syncGridPaneCollapseToggleUi()
    this.batchModeBtn = dom.batchModeBtn
    this.prevBtn = dom.prevBtn
    this.gridPageInfoEl = dom.gridPageInfoEl
    this.nextBtn = dom.nextBtn
    this.pageSizeSelectEl = dom.pageSizeSelectEl
    this.gridToolbarEl = dom.gridToolbarEl
    this.whereInputEl = dom.whereInputEl
    this.orderByInputEl = dom.orderByInputEl
    this.searchModeBtn = dom.searchModeBtn
    this.clientSearchEl = dom.clientSearchEl
    this.findCountEl = dom.findCountEl
    this.findPrevBtn = dom.findPrevBtn
    this.findNextBtn = dom.findNextBtn
    this.syncSearchModeUiOnly(this.searchMode)
    this.dmlPreviewEl = dom.dmlPreviewEl
    this.dmlApplyBtn = dom.dmlApplyBtn
    this.dmlPreviewPreEl = dom.dmlPreviewPreEl
    this.queryBannerEl = dom.queryBannerEl
    this.queryBannerTitleEl = dom.queryBannerTitleEl
    this.queryBannerDetailEl = dom.queryBannerDetailEl
    this.queryBannerRetryBtn = dom.queryBannerRetryBtn
    this.queryBannerEditConnBtn = dom.queryBannerEditConnBtn
    this.queryBannerBackBtn = dom.queryBannerBackBtn
    this.queryBannerFixAiBtn = dom.queryBannerFixAiBtn
    this.queryBannerCopyBtn = dom.queryBannerCopyBtn
    this.queryBannerReportBtn = dom.queryBannerReportBtn
    this.aiFixEl = dom.aiFixEl
    this.gridAreaEl = dom.gridAreaEl
    this.explainAiEl = dom.explainAiEl
    this.aiBtn = dom.aiBtn
    this.resultSetsBarEl = dom.resultSetsBarEl
    this.inspectorAreaEl = dom.inspectorAreaEl
    this.erAreaEl = dom.erAreaEl
    this.statusStateEl = dom.statusStateEl
    this.vimModePillEl = dom.vimModePillEl
    this.statusSelectionEl = dom.statusSelectionEl
    this.statusMetricsEl = dom.statusMetricsEl
    this.mcpBtn = dom.mcpBtn
    this.mcpDotEl = dom.mcpBtn.querySelector('.datanoa-mcp-dot')
    this.langBtn = dom.langBtn
    this.logsDotEl = dom.logsBtn.querySelector('.datanoa-logs-dot')
    this.logsBadgeController = createLogsBadgeController(() => this.logsDotEl)

    // Wire toolbar & header controls
    dom.sidebarToggleBtn.addEventListener('click', () => {
      this.setSidebarCollapsed(!this.sidebarCollapsed, true)
    })
    dom.connSelectEl.addEventListener('change', () => {
      this.hasUserInteraction = true
      const nextId = this.connSelectEl?.value || null
      if (
        this.isStrictConnectionBoundTab() &&
        this.boundConnectionId &&
        nextId &&
        nextId !== this.boundConnectionId
      ) {
        if (this.connSelectEl) {
          this.connSelectEl.value = this.boundConnectionId
          syncStudioSelectTooltip(this.connSelectEl, t('studio.conn.activeTitle'))
        }
        void this.openConnectionInSeparateStudioTab(nextId)
        return
      }
      this.pendingDocConnectionId = null
      this.pendingDocTable = null
      this.pendingDocSchema = undefined
      this.handleConnectionChanged(nextId)
      if (nextId) {
        if (this.shouldSyncMetadataHeaders()) {
          this.updateMetadataHeader('connectionId', nextId)
          if (this.selectedSchema) {
            this.updateMetadataHeader('schema', this.selectedSchema)
          } else {
            this.removeMetadataHeader('schema')
          }
          this.removeMetadataHeader('table')
        }
        this.saveStudioViewState(true)
      }
    })
    dom.addConnBtn.addEventListener('click', () => this.openConnectionModal())
    dom.editConnBtn.addEventListener('click', () => {
      const active = this.getActiveConnection()
      if (active) this.openConnectionModal(active)
    })
    dom.cautionStripCloseBtn.addEventListener('click', () => {
      if (this.activeCautionKey) {
        this.dismissedCautionKey = this.activeCautionKey
      }
      if (this.cautionStripEl) {
        this.cautionStripEl.style.display = 'none'
      }
    })
    dom.runBtn.addEventListener('click', () => {
      void this.executeSql(false)
    })
    dom.runAllBtn.addEventListener('click', () => {
      void this.executeSql(true)
    })
    dom.explainBtn.addEventListener('click', () => {
      void this.explainSql()
    })
    dom.formatSqlBtn.addEventListener('click', () => this.formatSqlInConsole())
    dom.cancelQueryBtn.addEventListener('click', () => {
      void this.cancelActiveQuery()
    })
    dom.historyBtn.addEventListener('click', () => {
      void this.toggleQueryHistory()
    })
    dom.savedQueriesBtn.addEventListener('click', () => this.openSavedQueriesModal())
    dom.findSqlBtn.addEventListener('click', () => this.sqlConsole?.openFindReplace())
    dom.aiBtn.addEventListener('click', () => {
      void this.openAiSettingsModal()
    })
    dom.refreshBtn.addEventListener('click', () => {
      void this.handleRefreshAction()
    })
    dom.tabButtons.split.addEventListener('click', () => this.switchMode('split'))
    dom.tabButtons.grid.addEventListener('click', () => this.switchMode('grid'))
    dom.tabButtons.sql.addEventListener('click', () => this.switchMode('sql'))
    dom.tabButtons.inspector.addEventListener('click', () => this.switchMode('inspector'))
    dom.tabButtons.er.addEventListener('click', () => this.switchMode('er'))

    // Wire sidebar & horizontal topbar controls
    dom.searchInputEl.addEventListener('input', () => {
      const rawVal = this.searchInputEl?.value || ''
      this.filterQuery = rawVal.toLowerCase()
      if (this.topbarFilterInputEl && this.topbarFilterInputEl.value !== rawVal) {
        this.topbarFilterInputEl.value = rawVal
      }
      this.renderSidebarObjects()
      this.saveStudioViewState(false)
    })
    dom.newTableBtn.addEventListener('click', () => this.openCreateTableModal())
    dom.schemaSelectEl.addEventListener('change', () => this.handleSchemaSelectionChanged('sidebar'))
    dom.topbarSchemaSelectEl.addEventListener('change', () =>
      this.handleSchemaSelectionChanged('topbar')
    )
    dom.exportDdlBtn.addEventListener('click', () => {
      void this.exportFullSchemaDdl()
    })
    dom.topbarFilterInputEl.addEventListener('input', () => {
      const rawVal = this.topbarFilterInputEl?.value || ''
      this.filterQuery = rawVal.toLowerCase()
      if (this.searchInputEl && this.searchInputEl.value !== rawVal) {
        this.searchInputEl.value = rawVal
      }
      this.renderSidebarObjects()
      this.saveStudioViewState(false)
    })
    dom.topbarPrevBtn.addEventListener('click', () => {
      if (this.topbarTrackEl) this.topbarTrackEl.scrollLeft -= 240
    })
    dom.topbarTrackEl.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        if (!this.topbarTrackEl) return
        const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
        if (!raw) return
        e.preventDefault()
        const step = e.deltaMode === 1 ? raw * 28 : e.deltaMode === 2 ? raw * 320 : raw * 1.1
        this.topbarTrackEl.scrollLeft += step
      },
      { passive: false }
    )
    dom.topbarNextBtn.addEventListener('click', () => {
      if (this.topbarTrackEl) this.topbarTrackEl.scrollLeft += 240
    })
    dom.topbarAllBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggleTopbarAllTablesPopover()
    })
    dom.topbarNewTableBtn.addEventListener('click', () => this.openCreateTableModal())

    // Wire split resizer & query history drawer
    dom.splitResizerEl.addEventListener('mousedown', (e) => this.startSplitResize(e))
    dom.splitResizerEl.addEventListener('dblclick', () => this.resetSplitPaneHeight())
    dom.splitResizerEl.addEventListener('keydown', (e) => this.handleSplitResizerKeyDown(e))
    dom.historySearchEl.addEventListener('input', () => {
      this.queryHistoryDrawer.setSearchQuery(this.historySearchEl?.value || '')
    })
    dom.clearHistoryBtn.addEventListener('click', () => {
      void this.clearQueryHistory()
    })
    dom.closeHistoryBtn.addEventListener('click', () => {
      this.queryHistoryDrawer.close()
      this.dataGrid?.handleViewportResize()
    })

    // Wire grid subbar & pagination
    dom.addRowBtn.addEventListener('click', () => this.dataGrid?.addBlankRow())
    dom.delRowBtn.addEventListener('click', () => this.dataGrid?.bulkMarkRowsDeleted())
    dom.cloneRowBtn.addEventListener('click', () => this.dataGrid?.bulkCloneSelectedRows())
    dom.inspectCellBtn.addEventListener('click', () => this.toggleValueInspector())
    dom.dmlPreviewBtn.addEventListener('click', () => {
      void this.previewStagedChanges()
    })
    dom.submitBtn.addEventListener('click', () => {
      void this.submitStagedChanges()
    })
    dom.revertBtn.addEventListener('click', () => {
      this.dataGrid?.revertAllChanges()
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      this.updateStatus(t('studio.dml.revertedStatus'))
    })
    dom.transposeBtn.addEventListener('click', () => {
      if (!this.dataGrid || !this.transposeBtn) return
      const next = !this.dataGrid.getTransposed()
      this.dataGrid.setTransposed(next)
      this.transposeBtn.classList.toggle('active', next)
      this.syncGridViewRailStates()
      this.saveStudioViewState()
    })
    dom.tableViewBtn.addEventListener('click', () => {
      if (!this.dataGrid) return
      if (this.dataGrid.getTransposed()) {
        this.dataGrid.setTransposed(false)
      }
      if (this.valueInspector.isOpen()) {
        this.closeValueInspector()
      }
      this.syncGridViewRailStates()
      this.saveStudioViewState()
    })
    dom.gridRailToggleBtn.addEventListener('click', () => {
      const nextLayout = this.gridViewLayout === 'rail' ? 'toolbar' : 'rail'
      this.setGridViewLayout(nextLayout, true)
    })
    dom.columnsBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggleColumnsPopover()
    })
    dom.editTableBtn.addEventListener('click', () => {
      if (this.activeObjectKind && !this.isTabularKind(this.activeObjectKind)) return
      this.switchMode('inspector')
    })
    dom.importDataBtn.addEventListener('click', () => {
      void this.openImportDataModal()
    })
    this.updateExportDropdownOptions()
    dom.exportSelectEl.addEventListener('change', () => {
      const val = this.exportSelectEl?.value || ''
      if (!val) return
      this.handleExportAction(val)
      if (this.exportSelectEl) {
        this.exportSelectEl.value = ''
        syncStudioSelectTooltip(this.exportSelectEl, t('studio.export.tooltipLabel'))
      }
    })
    dom.batchModeBtn.addEventListener('click', () => {
      if (!this.dataGrid || !this.batchModeBtn || this.batchModeBtn.disabled) return
      const next = !this.dataGrid.isBatchMode()
      this.dataGrid.setBatchMode(next)
      this.batchModeBtn.classList.toggle('active', next)
      this.batchModeBtn.textContent = next
        ? t('studio.tx.modeBatchStaged')
        : t('studio.tx.modeAutoBadge')
    })
    dom.prevBtn.addEventListener('click', () => {
      if (this.isShowingSqlResult || this.isTableLoading) return
      if (this.activeConnectionId && this.activeTable && this.currentPage > 1) {
        void this.loadTableData(this.activeConnectionId, this.activeTable, this.currentPage - 1)
      }
    })
    dom.nextBtn.addEventListener('click', () => {
      if (this.isShowingSqlResult || this.isTableLoading) return
      if (
        this.activeConnectionId &&
        this.activeTable &&
        this.currentPage * this.pageSize < this.totalRows
      ) {
        void this.loadTableData(this.activeConnectionId, this.activeTable, this.currentPage + 1)
      }
    })
    dom.pageSizeSelectEl.addEventListener('change', () => {
      const nextSize = Number(this.pageSizeSelectEl?.value)
      if (!Number.isFinite(nextSize) || nextSize < 1) return
      this.pageSize = nextSize
      this.currentPage = 1
      syncStudioSelectTooltip(this.pageSizeSelectEl, t('studio.grid.rowsPerPageAria'))
      if (!this.isShowingSqlResult && this.activeConnectionId && this.activeTable) {
        this.saveStudioViewState(false)
        void this.loadTableData(this.activeConnectionId, this.activeTable, 1)
      } else {
        this.saveStudioViewState()
      }
    })

    // Wire filter toolbar & find navigation
    dom.whereInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        void this.applyServerFilters()
      }
    })
    dom.orderByInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        void this.applyServerFilters()
      }
    })
    dom.filterBtn.addEventListener('click', () => {
      void this.applyServerFilters()
    })
    dom.clearFilterBtn.addEventListener('click', () => {
      void this.clearAllFilters()
    })
    dom.searchModeBtn.addEventListener('click', () => {
      this.setGridSearchMode(this.searchMode === 'filter' ? 'find' : 'filter')
    })
    dom.clientSearchEl.addEventListener('input', () => {
      this.cancelClientSearchDebounce()
      this.clientSearchDebounceTimer = setTimeout(() => {
        this.clientSearchDebounceTimer = null
        this.applyClientSearchOrFind()
      }, 150)
    })
    dom.clientSearchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if (this.searchMode === 'find') {
          e.preventDefault()
          if (this.clientSearchDebounceTimer !== null) {
            this.cancelClientSearchDebounce()
            this.applyClientSearchOrFind()
          } else {
            const state = this.dataGrid?.findNext(e.shiftKey ? -1 : 1)
            this.updateFindCounter(state)
          }
        } else if (this.clientSearchDebounceTimer !== null) {
          e.preventDefault()
          this.cancelClientSearchDebounce()
          this.applyClientSearchOrFind()
        }
      } else if (e.key === 'Escape') {
        this.cancelClientSearchDebounce()
        if (this.clientSearchEl && this.clientSearchEl.value) {
          this.clientSearchEl.value = ''
          this.applyClientSearchOrFind()
        }
      }
    })
    dom.findPrevBtn.addEventListener('click', () => {
      const state = this.dataGrid?.findNext(-1)
      this.updateFindCounter(state)
    })
    dom.findNextBtn.addEventListener('click', () => {
      const state = this.dataGrid?.findNext(1)
      this.updateFindCounter(state)
    })

    // Wire DML preview, query banner & status bar
    dom.dmlApplyBtn.addEventListener('click', () => {
      void this.submitStagedChanges()
    })
    dom.dmlCopyBtn.addEventListener('click', () => {
      const fullSql = this.lastPreviewDmlText || this.dmlPreviewPreEl?.textContent || ''
      if (fullSql) {
        void copyTextFallback(fullSql).then((copied) => {
          if (this.isDestroyed) return
          this.updateStatus(
            copied ? t('studio.dml.copiedSql') : t('studio.dml.copySqlFailed')
          )
        })
      }
    })
    dom.dmlCloseBtn.addEventListener('click', () => {
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      this.dataGrid?.handleViewportResize()
    })
    dom.queryBannerRetryBtn.addEventListener('click', () => {
      const fn = this.queryBannerRetryHandler
      if (fn) fn()
    })
    dom.queryBannerEditConnBtn.addEventListener('click', () => {
      const fn = this.queryBannerEditConnHandler
      if (fn) fn()
    })
    dom.queryBannerBackBtn.addEventListener('click', () => {
      if (this.activeConnectionId && this.activeTable) {
        void this.loadTableData(this.activeConnectionId, this.activeTable, 1)
      }
    })
    dom.queryBannerFixAiBtn.addEventListener('click', () => {
      void this.handleFixWithAiClick()
    })
    dom.queryBannerCopyBtn.addEventListener('click', () => {
      if (!this.lastQueryErrorText) return
      void copyTextFallback(this.lastQueryErrorText, this.queryBannerCopyBtn).then((copied) => {
        if (this.isDestroyed) return
        this.updateStatus(
          copied ? t('studio.query.copiedError') : t('studio.query.copyErrorFailed')
        )
      })
    })
    dom.queryBannerReportBtn.addEventListener('click', () => this.openFeedbackModal('bug'))
    dom.queryBannerCloseBtn.addEventListener('click', () => this.dismissActiveQueryBanner())
    dom.statusSelectionEl.addEventListener('click', () => {
      const text = this.statusSelectionEl?.textContent || ''
      if (text) {
        void copyTextFallback(text).then((copied) => {
          if (this.isDestroyed) return
          this.updateStatus(
            copied
              ? t('studio.status.selectionCopied')
              : t('studio.status.selectionCopyFailed')
          )
        })
      }
    })
    dom.toggleGridPaneBtn.addEventListener('click', () => {
      this.toggleGridPaneCollapsed()
    })
    dom.mcpBtn.addEventListener('click', () => {
      void this.openMcpSettingsModal()
    })
    dom.langBtn.addEventListener('click', () => this.openLanguagePicker(dom.langBtn))
    dom.shortcutsBtn.addEventListener('click', () => this.openShortcutsModal())
    dom.logsBtn.addEventListener('click', () => {
      void this.openLogsModal()
    })
    dom.feedbackBtn.addEventListener('click', () => this.openFeedbackModal())

    document.body.appendChild(this.rootEl)

    // Mount CodeMirror SQL Console
    this.sqlConsole = new SqlConsoleController({
      parent: this.sqlAreaEl,
      initialDoc: '-- Datanoa SQL Console\nSELECT 1;\n', // i18n-ignore: default SQL scratchpad
      dialect: 'sqlite',
      schema: this.schemaMap,
      aiInline: {
        isEnabled: () => this.isAiInlineReady() && Boolean(this.activeConnectionId),
        getConnectionId: () => this.activeConnectionId,
        requestCompletion: async ({
          prefix,
          suffix,
          signal,
          manual,
          mode,
        }: {
          prefix: string
          suffix: string
          offset: number
          signal: AbortSignal
          manual?: boolean
          mode?: 'auto' | 'complete' | 'edit'
        }) => {
          const conn = this.getActiveConnection()
          if (!conn) return null
          if (isActiveSqlStatementSensitive(prefix, suffix, conn.driver || 'sqlite', mode)) return null
          const reqMode: 'auto' | 'complete' | 'edit' =
            mode === 'edit' ? 'edit' : manual ? 'complete' : 'auto'
          const pending = this.pendingConfirmedInlineAi
          const isConfirmedManual = Boolean(
            manual &&
              (reqMode === 'edit' || reqMode === 'complete') &&
              pending &&
              pending.connectionId === conn.id &&
              pending.mode === reqMode &&
              pending.prefix === prefix &&
              pending.suffix === suffix
          )
          if (manual) {
            this.pendingConfirmedInlineAi = null
          }
          try {
            return await this.requestPlugin<{
              suggestion: string
              id: number
              replaceChars?: number
              edits?: Array<{ fromOffset: number; toOffset: number; insert: string }>
              mode?: 'complete' | 'edit'
            }>(
              'ai.complete',
              {
                connectionId: conn.id,
                dialect: conn.driver,
                prefix,
                suffix,
                ...(manual ? { manual: true } : {}),
                ...(mode && mode !== 'auto' ? { mode } : {}),
                ...(isConfirmedManual ? { confirmed: true } : {}),
                activeSchema: this.selectedSchema,
                activeTable: this.activeTable ?? undefined,
                schemaMap: this.schemaMap,
              },
              { signal, timeoutMs: 25_000 }
            )
          } catch (err) {
            if (!signal.aborted && !this.isDestroyed) {
              void this.hydrateAiStatus()
            }
            throw err
          }
        },
        onRequestError: (err: unknown, ctx?: CmInlineAiRequestErrorContext) => {
          if (this.isDestroyed) return
          const errMode: 'complete' | 'edit' = ctx?.mode === 'complete' ? 'complete' : 'edit'
          const msg =
            err instanceof Error
              ? err.message
              : String(
                  err ||
                    (errMode === 'complete'
                      ? t('studio.ai.completionFailed')
                      : t('studio.ai.inlineEditFailed'))
                )
          const targetConnId = ctx?.connectionId ?? this.activeConnectionId
          const conn = targetConnId ? this.connections.find((c) => c.id === targetConnId) : undefined
          const rawPolicy = conn?.aiPolicy
          const rawTag = String(conn?.colorTag || '').trim().toLowerCase()
          const effectivePolicy =
            rawPolicy === 'never' || rawPolicy === 'ask' || rawPolicy === 'allow'
              ? rawPolicy
              : rawTag === 'prod' || rawTag === 'production'
                ? 'ask'
                : 'allow'
          const isBlocked = /ai\.blocked/i.test(msg)
          const isNever =
            /\bpolicy:\s*never\b|disabled for this connection/i.test(msg) ||
            effectivePolicy === 'never'
          if (isBlocked && !isNever && targetConnId) {
            const bannerTitle =
              errMode === 'complete'
                ? t('studio.ai.confirmCompletion')
                : t('studio.ai.confirmEdit')
            const retryLabel =
              errMode === 'complete'
                ? t('studio.ai.retryCompletion')
                : t('studio.ai.retryEdit')
            const boundPrefix = typeof ctx?.prefix === 'string' ? ctx.prefix : ''
            const boundSuffix = typeof ctx?.suffix === 'string' ? ctx.suffix : ''
            this.showQueryBanner('error', bannerTitle, msg, {
              connectionId: targetConnId,
              retryLabel,
              onRetry: () => {
                this.hideQueryBanner()
                this.pendingConfirmedInlineAi = {
                  connectionId: targetConnId,
                  mode: errMode,
                  prefix: boundPrefix,
                  suffix: boundSuffix,
                }
                this.sqlConsole?.focus()
                const cmContent = this.sqlAreaEl?.querySelector('.cm-content')
                cmContent?.dispatchEvent(
                  new KeyboardEvent(
                    'keydown',
                    errMode === 'complete'
                      ? { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }
                      : {
                          key: '\\',
                          code: 'Backslash',
                          altKey: true,
                          bubbles: true,
                          cancelable: true,
                        }
                  )
                )
              },
            })
            return
          }
          if (isBlocked) {
            this.showQueryBanner(
              'error',
              errMode === 'complete'
                ? t('studio.ai.completionBlocked')
                : t('studio.ai.inlineEditBlocked'),
              msg,
              {
                connectionId: targetConnId ?? null,
              }
            )
            return
          }
          this.updateStatus(
            errMode === 'complete'
              ? t('studio.ai.completionFailedDetail', { message: msg })
              : t('studio.ai.inlineEditFailedDetail', { message: msg })
          )
        },
        onMetric: (id: number, kind: AiMetricKind) => {
          void this.requestPlugin('ai.metrics.event', { id, kind }).catch(() => {})
        },
      },
      onExecute: () => {
        void this.executeSql(false)
      },
      onExecuteAll: () => {
        void this.executeSql(true)
      },
      onFormatSql: () => {
        this.formatSqlInConsole()
      },
      keymapSettings: this.currentKeymapSettings,
      onVimModeChange: (snapshot) => {
        this.updateVimModePill(snapshot)
      },
      onChange: (doc) => {
        if (!this.suppressDocSync) {
          this.hasEditedDocumentSql = true
          this.consoleTabs.updateActiveSql(doc)
          this.documentSession?.change?.(this.composeSerializedDocument(doc))
          this.saveStudioViewState(false)
        }
      },
    })
    this.updateVimModePill(this.sqlConsole.getVimModeSnapshot())

    this.consoleTabs = new ConsoleTabsManager(this.sqlConsole.getText())
    this.renderConsoleTabs()

    // Mount Virtualized Data Grid
    this.dataGrid = new VirtualDataGrid({
      container: this.gridPaneMainEl ?? this.gridAreaEl,
      batchMode: true,
      onSort: (col, dir) => {
        void this.handleGridSort(col, dir)
      },
      onUpdateCell: (params) => {
        return this.handleUpdateCell(params)
      },
      onSelectCell: (info) => {
        this.handleCellSelectionChanged(info)
      },
      onSelectionChange: (summary) => {
        this.handleGridSelectionSummary(summary)
      },
      onInspectCell: (info) => {
        this.openValueInspector(info)
      },
      onQuickFilter: (predicateSql, mode) => {
        void this.handleQuickFilter(predicateSql, mode)
      },
      onColumnHeaderFilter: (column, value, op, mode) => {
        void this.handleColumnHeaderFilter(column, value, op, mode)
      },
      onNavigateForeignKey: (refTable, refColumn, value) => {
        void this.handleNavigateForeignKey(refTable, refColumn, value)
      },
      onColumnConfigChange: (config) => {
        this.handleColumnConfigChanged(config)
      },
      onTableDisplayStateChange: (entry) => {
        void this.handleTableDisplayStateChanged(entry)
      },
      onFindStateChange: (state) => {
        this.updateFindCounter(state)
      },
      onStageChange: (count) => {
        this.updateStagedActionButtons(count)
      },
      onNotify: (msg) => {
        this.updateStatus(msg)
      },
    })

    // Mount Schema Inspector
    this.schemaInspector = new SchemaInspectorView(this.inspectorAreaEl, {
      dialect: 'sqlite',
      isManualTxActive: () => this.txToolbar.hasActiveOrManualTx(),
      onInsertDdl: (ddl) => {
        this.sqlConsole?.insertText(ddl)
        if (this.activeViewMode !== 'split' && this.activeViewMode !== 'sql') {
          this.switchMode('split')
        }
        this.updateStatus(t('studio.ddl.insertedToast'))
      },
      onCopyDdl: (_ddl, copied) => {
        this.updateStatus(
          copied === false ? t('studio.ddl.copyFailedToast') : t('studio.ddl.copiedToast')
        )
      },
      onOpenDdlInConsole: (ddl) => {
        this.sqlConsole?.insertText(ddl)
        if (this.activeViewMode !== 'split' && this.activeViewMode !== 'sql') {
          this.switchMode('split')
        }
        this.updateStatus(t('studio.ddl.openedToast'))
      },
      onApplyMigration: (statements, draft) => {
        return this.handleApplyMigration(statements, draft)
      },
      onTruncateTable: () => {
        const activeObj = this.findActiveSchemaObject()
        if (activeObj && activeObj.kind === 'table') {
          this.openDangerTableModal('truncate', activeObj)
        }
      },
      onDropTable: () => {
        const activeObj = this.findActiveSchemaObject()
        if (activeObj) {
          this.openDangerTableModal('drop', activeObj)
        }
      },
    })

    // Mount ER Diagram View
    if (this.erAreaEl) {
      this.erDiagramView = new ErDiagramView({
        container: this.erAreaEl,
        requestPlugin: (method, payload, opts) => this.requestPlugin(method, payload, opts),
        onOpenTable: (schema, table) => {
          const matched =
            this.schemaObjects.find(
              (o) =>
                o.name === table &&
                (!schema || !o.schema || o.schema.toLowerCase() === schema.toLowerCase())
            ) ?? {
              name: table,
              schema: schema || this.activeSchema || '',
              kind: 'table' as const,
            }
          this.selectSidebarObject(matched, { skipErFocus: true })
          this.switchMode('split')
        },
        onUpdateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
      })
    }
  }

  private composeSerializedDocument(visibleSql: string): string {
    if (!this.boundDocumentKey || !this.getManagedStudioRouteIdentity()) {
      return composeDatanoaDocument(this.preservedMetadataLines, visibleSql)
    }
    const headers = [...this.preservedMetadataLines]
    const hasStudioId = headers.some((line) => /^--\s*datanoa:\s*studioId=/i.test(line))
    if (!hasStudioId) headers.push(`-- datanoa: studioId=${this.boundDocumentKey}`)
    return composeDatanoaDocument(headers, visibleSql)
  }

  private updateMetadataHeader(key: 'connectionId' | 'table' | 'schema', value: string, notifyDocument = true): void {
    upsertDatanoaMetadataHeader(this.preservedMetadataLines, key, value)
    if (notifyDocument && !this.suppressDocSync && !this.suppressManagedNavDocSync && this.sqlConsole) {
      this.documentSession?.change?.(this.composeSerializedDocument(this.sqlConsole.getText()))
    }
  }

  private removeMetadataHeader(key: 'connectionId' | 'table' | 'schema', notifyDocument = true): void {
    if (!removeDatanoaMetadataHeader(this.preservedMetadataLines, key)) return
    if (notifyDocument && !this.suppressDocSync && !this.suppressManagedNavDocSync && this.sqlConsole) {
      this.documentSession?.change?.(this.composeSerializedDocument(this.sqlConsole.getText()))
    }
  }

  private resetSplitPaneHeight(): void {
    if (!this.sqlAreaEl) return
    this.customSqlPanePx = null
    this.sqlAreaEl.style.flex = this.activeViewMode === 'sql' ? '0 0 55%' : '0 0 34%'
    this.syncSplitResizerAria(null)
    this.dataGrid?.handleViewportResize()
    this.saveStudioViewState(true)
  }

  private handleSplitResizerKeyDown(e: KeyboardEvent): void {
    if (!this.sqlAreaEl) return
    const bounds = this.getSplitPaneBounds()
    const measuredH = this.sqlAreaEl.getBoundingClientRect?.().height || 0
    const currentH =
      this.customSqlPanePx !== null
        ? this.getClampedSqlPanePx(this.customSqlPanePx, bounds)
        : measuredH > 0
          ? this.getClampedSqlPanePx(measuredH, bounds)
          : Math.round((bounds.min + bounds.max) / 2)
    let targetPx: number | null = null
    if (e.key === 'ArrowDown') targetPx = currentH + 24
    else if (e.key === 'ArrowUp') targetPx = currentH - 24
    else if (e.key === 'Home') targetPx = bounds.min
    else if (e.key === 'End') targetPx = bounds.max
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      this.resetSplitPaneHeight()
      return
    }
    if (targetPx === null) return
    e.preventDefault()
    const clamped = this.getClampedSqlPanePx(targetPx, bounds)
    this.customSqlPanePx = clamped
    this.sqlAreaEl.style.flex = `0 0 ${clamped}px`
    this.syncSplitResizerAria(clamped, bounds)
    this.dataGrid?.handleViewportResize()
    this.saveStudioViewState(true)
  }

  private cancelSplitResize(): void {
    if (this.splitResizeRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.splitResizeRafId)
      this.splitResizeRafId = null
    }
    if (this.splitResizeListeners && typeof window !== 'undefined') {
      window.removeEventListener('mousemove', this.splitResizeListeners.move)
      window.removeEventListener('mouseup', this.splitResizeListeners.up)
      window.removeEventListener('blur', this.splitResizeListeners.blur)
      window.removeEventListener('keydown', this.splitResizeListeners.keydown)
      this.splitResizeListeners = null
    }
    this.splitResizerEl?.classList.remove('resizing')
    this.mainViewEl?.classList.remove('datanoa-split-resizing')
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    this.dataGrid?.setViewportResizing(false)
  }

  private startSplitResize(e: MouseEvent): void {
    if (e.button !== undefined && e.button !== 0) return
    if (!this.sqlAreaEl || !this.mainViewEl || !this.splitResizerEl || typeof window === 'undefined') {
      return
    }
    e.preventDefault()
    this.cancelSplitResize()

    const startY = e.clientY
    const bounds = this.getSplitPaneBounds()
    const rawStartHeight = this.sqlAreaEl.getBoundingClientRect().height
    const startHeight =
      Number.isFinite(rawStartHeight) && rawStartHeight > 0
        ? rawStartHeight
        : (this.customSqlPanePx ?? bounds.min)
    let pendingPx = this.getClampedSqlPanePx(startHeight, bounds)
    let lastAppliedPx = -1
    let rafPending = false

    this.syncSplitResizerAria(pendingPx, bounds)
    this.splitResizerEl.classList.add('resizing')
    this.mainViewEl.classList.add('datanoa-split-resizing')
    this.dataGrid?.setViewportResizing(true)
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.cursor = 'row-resize'
      document.body.style.userSelect = 'none'
    }

    const applyPendingSplitHeight = () => {
      rafPending = false
      this.splitResizeRafId = null
      if (!this.sqlAreaEl || pendingPx === lastAppliedPx) return
      lastAppliedPx = pendingPx
      this.customSqlPanePx = pendingPx
      this.sqlAreaEl.style.flex = `0 0 ${pendingPx}px`
      this.splitResizerEl?.setAttribute('aria-valuenow', String(pendingPx))
      if (typeof ResizeObserver !== 'function') {
        this.dataGrid?.handleViewportResize()
      }
    }

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!this.sqlAreaEl) return
      if (moveEvent.isTrusted && moveEvent.buttons === 0) {
        finishSplitResize()
        return
      }
      const nextPx = this.getClampedSqlPanePx(startHeight + (moveEvent.clientY - startY), bounds)
      if (nextPx === pendingPx) return
      pendingPx = nextPx
      if (typeof requestAnimationFrame === 'function') {
        if (!rafPending) {
          rafPending = true
          const id = requestAnimationFrame(applyPendingSplitHeight)
          this.splitResizeRafId = rafPending ? id : null
        }
      } else {
        applyPendingSplitHeight()
      }
    }

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault()
        rafPending = false
        this.cancelSplitResize()
      }
    }

    const finishSplitResize = () => {
      rafPending = false
      if (this.splitResizeRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.splitResizeRafId)
        this.splitResizeRafId = null
      }
      if (pendingPx !== lastAppliedPx) {
        applyPendingSplitHeight()
      }
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', finishSplitResize)
      window.removeEventListener('blur', finishSplitResize)
      window.removeEventListener('keydown', onKeyDown)
      this.splitResizeListeners = null
      this.splitResizerEl?.classList.remove('resizing')
      this.mainViewEl?.classList.remove('datanoa-split-resizing')
      if (typeof document !== 'undefined' && document.body) {
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      this.dataGrid?.setViewportResizing(false)
      this.saveStudioViewState(true)
    }

    this.splitResizeListeners = {
      move: onMouseMove,
      up: finishSplitResize,
      blur: finishSplitResize,
      keydown: onKeyDown,
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', finishSplitResize)
    window.addEventListener('blur', finishSplitResize)
    window.addEventListener('keydown', onKeyDown)
  }

  private erKey(): string {
    return `${this.activeConnectionId || ''}:${this.selectedSchema || this.activeSchema || ''}`
  }

  /** Reloads ER Diagram when the ER tab is active and the connection/schema key changed. */
  private syncErDiagramIfActive(): void {
    if (this.activeViewMode !== 'er' || !this.activeConnectionId) return
    const targetErKey = this.erKey()
    if (this.lastErLoadedKey !== targetErKey) {
      this.lastErLoadedKey = targetErKey
      void this.erDiagramView?.load({
        connectionId: this.activeConnectionId,
        schema: this.selectedSchema || this.activeSchema,
      })
    }
  }

  private isGridPaneCollapsedInActiveMode(): boolean {
    return (this.activeViewMode === 'split' || this.activeViewMode === 'sql') && this.gridPaneCollapsed
  }

  private syncGridPaneCollapseToggleUi(): void {
    const btn = this.toggleGridPaneBtn
    if (!btn) return
    const showToggle = this.activeViewMode === 'split' || this.activeViewMode === 'sql'
    btn.style.display = showToggle ? 'inline-flex' : 'none'
    const collapsed = showToggle && this.gridPaneCollapsed
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    btn.classList.toggle('is-collapsed', collapsed)
    const label = collapsed
      ? t('studio.grid.expandPaneTitle')
      : t('studio.grid.collapsePaneTitle')
    btn.title = label
    btn.setAttribute('aria-label', label)
  }

  private getExpandedSqlPaneFlex(mode: StudioViewMode): string {
    if (this.customSqlPanePx !== null) {
      return `0 0 ${this.getClampedSqlPanePx(this.customSqlPanePx)}px`
    }
    return mode === 'sql' ? '0 0 55%' : '0 0 34%'
  }

  private expandGridPaneIfCollapsed(): void {
    if (this.isGridPaneCollapsedInActiveMode()) {
      this.toggleGridPaneCollapsed()
    }
  }

  private syncGridActionBarVisibility(): void {
    if (!this.gridActionBarEl) return
    this.gridActionBarEl.hidden =
      this.gridViewLayout !== 'toolbar' || this.isGridPaneCollapsedInActiveMode()
  }

  public toggleGridPaneCollapsed(): void {
    if (this.activeViewMode !== 'split' && this.activeViewMode !== 'sql') return
    if (!this.sqlAreaEl || !this.gridAreaEl) return

    this.gridPaneCollapsed = !this.gridPaneCollapsed
    this.syncGridPaneCollapseToggleUi()
    this.syncGridActionBarVisibility()

    if (this.gridPaneCollapsed) {
      this.cancelSplitResize()
      if (this.gridSubbarEl) this.gridSubbarEl.style.display = 'flex'
      if (this.splitResizerEl) this.splitResizerEl.style.display = 'none'
      if (this.gridToolbarEl) this.gridToolbarEl.style.display = 'none'
      this.gridAreaEl.style.display = 'none'
      if (this.resultSetsBarEl) this.resultSetsBarEl.style.display = 'none'
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      if (this.queryBannerEl) this.queryBannerEl.style.display = 'none'
      if (this.aiFixEl) this.aiFixEl.style.display = 'none'
      if (this.explainAiEl) this.explainAiEl.style.display = 'none'
      if (this.valueInspectorEl) {
        this.valueInspectorWasVisibleBeforeCollapse = this.valueInspectorEl.style.display !== 'none'
        this.valueInspectorEl.style.display = 'none'
      }
      this.sqlAreaEl.style.flex = '1 1 auto'
      return
    }

    this.sqlAreaEl.style.flex = this.getExpandedSqlPaneFlex(this.activeViewMode)
    if (this.splitResizerEl) this.splitResizerEl.style.display = 'block'
    if (this.gridToolbarEl) this.gridToolbarEl.style.display = 'flex'
    this.gridAreaEl.style.display = 'block'
    if (this.aiFixEl) this.aiFixEl.style.display = ''
    if (this.explainAiEl) this.explainAiEl.style.display = ''
    if (this.valueInspectorEl && this.valueInspectorWasVisibleBeforeCollapse) {
      this.valueInspectorEl.style.display = 'flex'
    }
    this.valueInspectorWasVisibleBeforeCollapse = false
    this.renderResultSetsBar()
    this.syncQueryBannerForViewMode()
    this.dataGrid?.handleViewportResize()
  }

  private switchMode(
    mode: StudioViewMode,
    options?: { persistViewState?: boolean }
  ): void {
    this.cancelSplitResize()
    if (this.activeViewMode === 'er' && mode !== 'er') {
      this.erDiagramView?.flushPendingLayoutSave(false)
    }
    if (this.activeViewMode === 'inspector' && mode !== 'inspector') {
      if (this.schemaInspector?.isMigrationInFlight()) {
        this.updateStatus(t('studio.status.waitSchemaMigrationSwitch'))
        return
      }
      this.schemaInspector?.closeConfirmModalIfIdle()
    }

    this.suppressOneShotPersistViewMode = options?.persistViewState === false && mode === 'er'
    this.activeViewMode = mode
    if (mode === 'grid') {
      this.gridPaneCollapsed = false
    }
    if (
      (mode === 'grid' || mode === 'inspector') &&
      this.isShowingSqlResult &&
      this.activeQueryResult === null &&
      this.activeConnectionId &&
      this.activeTable
    ) {
      this.isShowingSqlResult = false
      this.hideQueryBanner()
      void this.loadTableData(this.activeConnectionId, this.activeTable, this.currentPage)
    }
    if (this.tabButtons) {
      this.tabButtons.split.classList.toggle('active', mode === 'split')
      this.tabButtons.grid.classList.toggle('active', mode === 'grid')
      this.tabButtons.sql.classList.toggle('active', mode === 'sql')
      this.tabButtons.inspector.classList.toggle('active', mode === 'inspector')
      this.tabButtons.er.classList.toggle('active', mode === 'er')
    }

    if (!this.sqlAreaEl || !this.gridAreaEl || !this.inspectorAreaEl) return

    const showSqlChrome = mode === 'split' || mode === 'sql'
    const showGridChrome = isGridVisibleMode(mode)
    const collapsedGridPane = showSqlChrome && this.gridPaneCollapsed
    this.syncGridPaneCollapseToggleUi()

    if (this.sqlToolbarEl) {
      this.sqlToolbarEl.style.display = showSqlChrome ? 'flex' : 'none'
    }
    if (this.consoleTabsBarEl) {
      this.consoleTabsBarEl.style.display = showSqlChrome ? 'flex' : 'none'
    }
    this.renderResultSetsBar()
    if (!showSqlChrome && this.historyDrawerEl) {
      this.queryHistoryDrawer.close()
    }
    if (this.gridSubbarEl) {
      this.gridSubbarEl.style.display = showGridChrome ? 'flex' : 'none'
    }
    this.syncGridActionBarVisibility()
    if (this.gridToolbarEl) {
      this.gridToolbarEl.style.display = showGridChrome && !collapsedGridPane ? 'flex' : 'none'
    }
    if (this.splitResizerEl) {
      this.splitResizerEl.style.display = showSqlChrome && !collapsedGridPane ? 'block' : 'none'
    }

    if (mode === 'split') {
      this.sqlAreaEl.style.display = 'block'
      this.sqlAreaEl.style.flex = collapsedGridPane
        ? '1 1 auto'
        : this.getExpandedSqlPaneFlex('split')
      this.gridAreaEl.style.display = collapsedGridPane ? 'none' : 'block'
      this.inspectorAreaEl.style.display = 'none'
      if (this.erAreaEl) this.erAreaEl.style.display = 'none'
    } else if (mode === 'grid') {
      this.sqlAreaEl.style.display = 'none'
      this.gridAreaEl.style.display = 'block'
      this.inspectorAreaEl.style.display = 'none'
      if (this.erAreaEl) this.erAreaEl.style.display = 'none'
    } else if (mode === 'sql') {
      this.sqlAreaEl.style.display = 'block'
      this.sqlAreaEl.style.flex = collapsedGridPane
        ? '1 1 auto'
        : this.getExpandedSqlPaneFlex('sql')
      this.gridAreaEl.style.display = collapsedGridPane ? 'none' : 'block'
      this.inspectorAreaEl.style.display = 'none'
      if (this.erAreaEl) this.erAreaEl.style.display = 'none'
    } else if (mode === 'er') {
      this.sqlAreaEl.style.display = 'none'
      this.gridAreaEl.style.display = 'none'
      this.inspectorAreaEl.style.display = 'none'
      this.closeValueInspector()
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      if (this.erAreaEl) this.erAreaEl.style.display = 'flex'
      this.syncErDiagramIfActive()
    } else {
      this.sqlAreaEl.style.display = 'none'
      this.gridAreaEl.style.display = 'none'
      if (this.erAreaEl) this.erAreaEl.style.display = 'none'
      this.closeValueInspector()
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      this.inspectorAreaEl.style.display = 'flex'
      const targetKey = this.inspectorKey()
      if (this.lastInspectorLoadedKey !== targetKey) {
        if (this.activeObjectKind && !this.isTabularKind(this.activeObjectKind)) {
          if (this.activeReadOnlyObject) {
            this.lastInspectorLoadedKey = targetKey
            void this.loadReadOnlyObjectDdl(this.activeReadOnlyObject)
          }
        } else {
          void this.loadActiveTableSchema()
        }
      }
    }

    if (collapsedGridPane) {
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      if (this.aiFixEl) this.aiFixEl.style.display = 'none'
      if (this.explainAiEl) this.explainAiEl.style.display = 'none'
      if (this.valueInspectorEl) {
        if (this.valueInspectorEl.style.display !== 'none') {
          this.valueInspectorWasVisibleBeforeCollapse = true
        }
        this.valueInspectorEl.style.display = 'none'
      }
    } else {
      if (this.aiFixEl) this.aiFixEl.style.display = ''
      if (this.explainAiEl) this.explainAiEl.style.display = ''
      if (showGridChrome && this.valueInspectorEl && this.valueInspectorWasVisibleBeforeCollapse) {
        this.valueInspectorEl.style.display = 'flex'
        this.valueInspectorWasVisibleBeforeCollapse = false
      }
    }

    this.syncQueryBannerForViewMode()

    if (showGridChrome && !collapsedGridPane) {
      this.dataGrid?.handleViewportResize()
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          if (isGridVisibleMode(this.activeViewMode) && !this.isGridPaneCollapsedInActiveMode()) {
            this.dataGrid?.handleViewportResize()
          }
        })
      }
    }
    if (options?.persistViewState !== false) {
      this.saveStudioViewState(true)
    }
  }

  public setGridViewLayout(layout: 'rail' | 'toolbar', persist = true): void {
    this.gridViewLayout = layout === 'toolbar' ? 'toolbar' : 'rail'
    const isRail = this.gridViewLayout === 'rail'
    if (this.gridStageEl) {
      this.gridStageEl.dataset.gridViewLayout = this.gridViewLayout
    }
    if (this.gridViewRailEl) {
      this.gridViewRailEl.hidden = !isRail
    }
    const railButtons = [this.transposeBtn, this.inspectCellBtn, this.editTableBtn]
    if (isRail && this.gridViewRailEl) {
      for (const btn of railButtons) {
        btn?.classList.add('datanoa-grid-rail-btn')
      }
      const orderedRailNodes = [
        this.tableViewBtn,
        this.transposeBtn,
        this.inspectCellBtn,
        this.editTableBtn,
      ]
      for (const node of orderedRailNodes) {
        if (!node) continue
        this.gridViewRailEl.appendChild(node)
      }
    } else {
      for (const btn of railButtons) {
        btn?.classList.remove('datanoa-grid-rail-btn')
      }
    }
    this.moveGridActionGroups?.(isRail)
    this.syncGridActionBarVisibility()
    if (this.gridRailToggleBtn) {
      this.gridRailToggleBtn.classList.toggle('active', isRail)
      this.gridRailToggleBtn.setAttribute('aria-pressed', String(isRail))
      const toggleTitle = isRail
        ? t('studio.gridRail.switchToToolbarTitle')
        : t('studio.gridRail.switchToRailTitle')
      this.gridRailToggleBtn.title = toggleTitle
      this.gridRailToggleBtn.setAttribute('aria-label', toggleTitle)
    }
    this.syncGridViewRailStates()
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (!this.isDestroyed) this.dataGrid?.handleViewportResize()
      })
    } else {
      this.dataGrid?.handleViewportResize()
    }
    if (persist) {
      this.saveStudioViewState()
    }
  }

  private syncGridViewRailStates(): void {
    const hasGridContent = Boolean(
      this.activeTable || this.activeReadOnlyObject || this.isShowingSqlResult
    )
    const isTransposed = Boolean(this.dataGrid?.getTransposed())
    const isInspectorOpen = this.valueInspector.isOpen()
    const isTableView = hasGridContent && !isTransposed
    if (this.tableViewBtn) {
      this.tableViewBtn.disabled = !hasGridContent
      this.tableViewBtn.classList.toggle('active', isTableView)
      this.tableViewBtn.setAttribute('aria-pressed', String(isTableView))
    }
    if (this.transposeBtn) {
      this.transposeBtn.classList.toggle('active', isTransposed)
      this.transposeBtn.setAttribute('aria-pressed', String(isTransposed))
    }
    if (this.inspectCellBtn) {
      this.inspectCellBtn.classList.toggle('active', isInspectorOpen)
      this.inspectCellBtn.setAttribute('aria-pressed', String(isInspectorOpen))
    }
  }

  public setSidebarCollapsed(collapsed: boolean, persist = true): void {
    this.sidebarCollapsed = Boolean(collapsed)
    this.closeTopbarPopover()
    this.sidebarEl?.classList.toggle('collapsed', this.sidebarCollapsed)
    this.tableTopbarEl?.classList.toggle('visible', this.sidebarCollapsed)
    this.sidebarToggleBtn?.classList.toggle('active', this.sidebarCollapsed)
    if (this.sidebarToggleBtn) {
      this.sidebarToggleBtn.title = this.sidebarCollapsed
        ? t('studio.topbar.horizontalActiveTitle')
        : t('studio.topbar.sidebarActiveTitle')
      this.sidebarToggleBtn.setAttribute('aria-pressed', String(this.sidebarCollapsed))
      this.sidebarToggleBtn.textContent = ''
      this.sidebarToggleBtn.appendChild(createExplorerLayoutIconSvg(this.sidebarCollapsed))
    }
    if (this.sidebarCollapsed) {
      this.scrollActiveTopbarPillIntoView()
    }
    if (persist) {
      this.saveStudioViewState()
    }
  }

  private closeTopbarPopover(): void {
    if (this.topbarPopoverOutsideCleanup) {
      this.topbarPopoverOutsideCleanup()
      this.topbarPopoverOutsideCleanup = null
    }
    if (this.topbarPopoverEl) {
      this.topbarPopoverEl.remove()
      this.topbarPopoverEl = null
    }
    if (this.topbarAllBtn) {
      this.topbarAllBtn.classList.remove('active')
      this.topbarAllBtn.setAttribute('aria-expanded', 'false')
    }
  }

  private isObjectActive(
    name: string | undefined,
    schema: string | undefined,
    kind?: SchemaObjectKind
  ): boolean {
    if (!name) return false
    const curKind = this.activeObjectKind
    if (kind && curKind && kind !== curKind) return false
    const readonly = curKind !== null && !this.isTabularKind(curKind)
    const currentName = readonly ? this.activeReadOnlyObject?.name : this.activeTable
    if (!currentName || name !== currentName) return false
    const curSchema = this.activeSchema || ''
    const itemSchema = schema || ''
    if (curSchema || itemSchema) {
      return curSchema === itemSchema
    }
    return true
  }

  private inspectorKey(): string {
    const kind = this.activeObjectKind
    const name =
      kind && !this.isTabularKind(kind)
        ? this.activeReadOnlyObject?.name || ''
        : this.activeTable || ''
    return `${this.activeConnectionId || ''}:${this.activeSchema || ''}:${kind || ''}:${name}`
  }

  private toggleTopbarAllTablesPopover(): void {
    if (this.topbarPopoverEl) {
      this.closeTopbarPopover()
      return
    }
    if (!this.topbarAllBtn || typeof document === 'undefined' || !document.body) return

    const pop = document.createElement('div')
    pop.className = 'datanoa-topbar-popover'

    const { focusSearch } = renderStudioTopbarObjectsPopover({
      popoverEl: pop,
      objects: this.schemaObjects,
      driver: this.getActiveConnection()?.driver,
      initialFilterQuery: this.topbarFilterInputEl?.value || '',
      collapsedGroups: this.collapsedTopbarGroups,
      isObjectActive: (name, schema, kind) => this.isObjectActive(name, schema, kind),
      onSelectObject: (item) => {
        this.closeTopbarPopover()
        this.activateSidebarObject(item)
      },
      onOpenContextMenu: (x, y, item) => {
        this.closeTopbarPopover()
        this.openSidebarContextMenu(x, y, item)
      },
      onClose: () => {
        this.closeTopbarPopover()
        this.topbarAllBtn?.focus?.()
      },
    })

    document.body.appendChild(pop)
    this.topbarPopoverEl = pop
    this.topbarAllBtn.classList.add('active')
    this.topbarAllBtn.setAttribute('aria-expanded', 'true')

    if (typeof this.topbarAllBtn.getBoundingClientRect === 'function') {
      const rect = this.topbarAllBtn.getBoundingClientRect()
      const vw = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024
      const vh = typeof window !== 'undefined' ? window.innerHeight || 768 : 768
      const popWidth = Math.min(300, Math.max(220, vw - 16))
      pop.style.width = `${popWidth}px`
      const left = Math.max(8, Math.min(Math.round(rect.right - popWidth), vw - popWidth - 8))
      pop.style.left = `${left}px`

      const spaceBelow = vh - rect.bottom - 10
      const spaceAbove = rect.top - 10
      if (spaceBelow < 220 && spaceAbove > spaceBelow) {
        const maxH = Math.max(160, Math.min(380, spaceAbove))
        pop.style.maxHeight = `${maxH}px`
        pop.style.top = 'auto'
        pop.style.bottom = `${Math.max(8, Math.round(vh - rect.top + 4))}px`
      } else {
        const maxH = Math.max(160, Math.min(380, spaceBelow))
        pop.style.maxHeight = `${maxH}px`
        pop.style.bottom = 'auto'
        pop.style.top = `${Math.round(rect.bottom + 4)}px`
      }
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onDocDown = (ev: MouseEvent) => {
        const target = ev.target as Node | null
        if (target && (this.topbarAllBtn?.contains?.(target) || pop.contains?.(target))) return
        this.closeTopbarPopover()
      }
      window.addEventListener('mousedown', onDocDown, true)
      this.topbarPopoverOutsideCleanup = () => {
        window.removeEventListener('mousedown', onDocDown, true)
      }
    }

    focusSearch()
  }

  private scrollActiveTopbarPillIntoView(): void {
    if (!this.topbarTrackEl) return
    const activePill = this.topbarTrackEl.querySelector?.('.datanoa-topbar-pill.active') as
      | HTMLElement
      | null
    activePill?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  private updateSelectedTableHighlight(): void {
    if (this.sidebarListEl) {
      const items = this.sidebarListEl.querySelectorAll('.datanoa-sidebar-item')
      items.forEach((el) => {
        const htmlEl = el as HTMLElement
        const tbl = htmlEl.dataset?.tableName
        const sch = htmlEl.dataset?.tableSchema
        const kind = htmlEl.dataset?.objectKind as SchemaObjectKind | undefined
        const isActive = this.isObjectActive(tbl, sch, kind)
        el.classList.toggle('active', isActive)
        el.closest?.('.datanoa-sidebar-row')?.classList.toggle('active', isActive)
      })
    }
    if (this.topbarTrackEl) {
      const pills = this.topbarTrackEl.querySelectorAll('.datanoa-topbar-pill')
      pills.forEach((el) => {
        const htmlEl = el as HTMLElement
        const tbl = htmlEl.dataset?.tableName
        const sch = htmlEl.dataset?.tableSchema
        const kind = htmlEl.dataset?.objectKind as SchemaObjectKind | undefined
        el.classList.toggle('active', this.isObjectActive(tbl, sch, kind))
      })
      if (this.sidebarCollapsed) {
        this.scrollActiveTopbarPillIntoView()
      }
    }
  }

  private async claimNavToken(token: string): Promise<boolean> {
    if (!token) return true
    if (
      this.consumedNavTokens.has(token) ||
      this.claimingNavTokens.has(token) ||
      hasStoredConsumedNavToken(token)
    ) {
      this.consumedNavTokens.add(token)
      return false
    }
    this.claimingNavTokens.add(token)
    try {
      if (
        typeof window !== 'undefined' &&
        typeof window.orca?.plugin?.request === 'function'
      ) {
        try {
          const res = await this.requestPlugin<{
            consumed?: boolean
            alreadyConsumed?: boolean
          }>('studio.navToken.consume', { navToken: token })
          if (this.isDestroyed) return false
          if (res && typeof res.consumed === 'boolean') {
            markStoredConsumedNavToken(this.consumedNavTokens, token)
            return Boolean(res.consumed && !res.alreadyConsumed)
          }
        } catch {
          // Fall back to localStorage/in-memory tracking when mock/host lacks studio.navToken.consume
        }
      }
      if (this.isDestroyed) return false
      markStoredConsumedNavToken(this.consumedNavTokens, token)
      return true
    } finally {
      this.claimingNavTokens.delete(token)
    }
  }

  private applySameConnectionNavigation(
    connectionId: string,
    schema: string | undefined,
    table: string | undefined,
    notifyDocument = true
  ): void {
    this.pendingDocConnectionId = null
    this.pendingDocTable = null
    this.pendingDocSchema = undefined
    this.pendingBootDataCache = null
    if (schema && schema !== this.selectedSchema) {
      this.selectedSchema = schema
      this.activeSchema = schema
      this.recordSelectedSchema(connectionId, schema, true)
      this.activeTable = table || null
      this.activeObjectKind = null
      this.activeReadOnlyObject = null
      this.isShowingSqlResult = false
      this.activeQueryResult = null
      this.lastPageData = null
      this.activeWhereClause = undefined
      this.activeOrderByClause = undefined
      this.restoredPageOnBoot = 1
      this.currentPage = 1
      if (this.whereInputEl) this.whereInputEl.value = ''
      if (this.orderByInputEl) this.orderByInputEl.value = ''
      this.dataGrid?.clearSortIndicator()
      this.dataGrid?.clearClientColumnFilters()
      this.lastInspectorLoadedKey = ''
      this.lastErLoadedKey = ''
      this.updateSchemaSwitcherDisplay()
      if (this.shouldSyncMetadataHeaders()) {
        this.updateMetadataHeader('schema', schema, notifyDocument)
        if (table) {
          this.updateMetadataHeader('table', table, notifyDocument)
        } else {
          this.removeMetadataHeader('table', notifyDocument)
        }
      }
      const cachedObjs = this.schemaObjectsByConnSchema.get(
        this.makeConnSchemaKey(connectionId, schema)
      )
      if (cachedObjs) {
        this.schemaObjects = cachedObjs
        this.isIntrospectingSchema = false
        this.renderSidebarObjects()
      }
      this.saveStudioViewState(true)
      void this.introspectSchema(connectionId, false)
      this.syncErDiagramIfActive()
      return
    }
    if (
      table &&
      (table !== this.activeTable || (schema || '') !== (this.activeSchema || ''))
    ) {
      this.activeTable = table
      this.activeObjectKind = null
      this.activeReadOnlyObject = null
      this.activeSchema =
        schema ||
        this.schemaObjects.find((o) => o.name === table)?.schema ||
        undefined
      if (schema) {
        this.selectedSchema = schema
        this.recordSelectedSchema(connectionId, schema, true)
      }
      this.activeWhereClause = undefined
      this.activeOrderByClause = undefined
      this.restoredPageOnBoot = 1
      this.currentPage = 1
      if (this.whereInputEl) this.whereInputEl.value = ''
      if (this.orderByInputEl) this.orderByInputEl.value = ''
      this.dataGrid?.clearSortIndicator()
      this.dataGrid?.clearClientColumnFilters()
      this.lastInspectorLoadedKey = ''
      this.renderSidebarObjects()
      this.saveStudioViewState(true)
      void this.loadTableData(connectionId, this.activeTable, 1)
      if (this.activeViewMode === 'inspector') {
        void this.loadActiveTableSchema()
      }
    }
  }

  public applyDocumentMetadata(
    docText: string,
    options?: {
      resetCautionDismissal?: boolean
      skipOneShotNav?: boolean
      preClaimedNavToken?: string
      preserveSql?: boolean
      pendingOpenIntent?: Promise<boolean> | null
    }
  ): void {
    const parsed = parseDatanoaDocument(docText)
    const parsedAction = extractDatanoaDocumentAction(docText)
    const parsedNavToken = extractDatanoaDocumentNavToken(docText)
    this.preservedMetadataLines = stripDatanoaNavTokenHeader(
      stripDatanoaActionHeader(stripDatanoaViewModeHeader(parsed.metadataLines))
    )
    if (options?.resetCautionDismissal) {
      this.dismissedCautionKey = null
    }

    if (!options?.preserveSql) {
      this.suppressDocSync = true
      try {
        if (this.sqlConsole && this.sqlConsole.getText() !== parsed.cleanSql) {
          this.sqlConsole.setText(parsed.cleanSql)
        }
        this.consoleTabs.updateActiveSql(parsed.cleanSql)
      } finally {
        this.suppressDocSync = false
      }
    }

    const documentRevision = this.documentRevision
    const targetConnectionId = parsed.connectionId || this.activeConnectionId
    const applyOneShotNav = () => {
      if (this.isDestroyed || documentRevision !== this.documentRevision || options?.skipOneShotNav) return
      if (parsed.viewMode) {
        this.lastErLoadedKey = ''
        this.switchMode(parsed.viewMode, { persistViewState: false })
      }
      if (parsedAction === 'import') {
        this.pendingDocAction = 'import'
        this.pendingImportTarget = {
          connectionId: targetConnectionId,
          schema: parsed.schema,
          table: parsed.table,
        }
        if (
          this.hasLoadedActiveConnection &&
          (!targetConnectionId || this.activeConnectionId === targetConnectionId)
        ) {
          this.consumePendingImportAction()
        }
      }
    }
    const settleOneShotNav = async () => {
      if (options?.skipOneShotNav || (!parsed.viewMode && parsedAction !== 'import')) return
      if (options?.pendingOpenIntent && await options.pendingOpenIntent) return
      if (this.isDestroyed || documentRevision !== this.documentRevision) return
      if (parsedNavToken && options?.preClaimedNavToken !== parsedNavToken &&
          !(await this.claimNavToken(parsedNavToken))) return
      applyOneShotNav()
    }

    if (!options?.skipOneShotNav && !options?.pendingOpenIntent && !parsedNavToken && parsedAction === 'import') {
      this.pendingDocAction = 'import'
      this.pendingImportTarget = {
        connectionId: targetConnectionId,
        schema: parsed.schema,
        table: parsed.table,
      }
    }
    const isAlreadyLoadedSameConnection =
      Boolean(targetConnectionId) &&
      this.connections.length > 0 &&
      this.activeConnectionId === targetConnectionId &&
      this.hasLoadedActiveConnection

    if (isAlreadyLoadedSameConnection && targetConnectionId) {
      if (options?.resetCautionDismissal) {
        this.applyActiveConnectionPresentation(this.getActiveConnection())
      }
      if (
        parsed.table ||
        (parsed.schema && parsed.schema !== this.selectedSchema)
      ) {
        this.applySameConnectionNavigation(targetConnectionId, parsed.schema, parsed.table, false)
      }
      void settleOneShotNav()
      return
    }

    // If document metadata specifies a different connection/table/schema than the local view-state
    // restored on boot, reset restored WHERE/ORDER BY/page so Table A's filters never leak onto Table B.
    const prevConnId = this.pendingDocConnectionId || this.activeConnectionId
    const prevTable = this.pendingDocTable || this.activeTable
    const prevSchema = this.pendingDocSchema ?? this.activeSchema
    const connDiffers = Boolean(
      parsed.connectionId && prevConnId && parsed.connectionId !== prevConnId
    )
    const tableDiffers = Boolean(parsed.table && prevTable && parsed.table !== prevTable)
    const schemaDiffers = Boolean(
      parsed.schema !== undefined &&
        prevSchema !== undefined &&
        (parsed.schema || '') !== (prevSchema || '')
    )
    if (connDiffers || tableDiffers || schemaDiffers || Boolean(parsed.table && !prevTable)) {
      this.activeWhereClause = undefined
      this.activeOrderByClause = undefined
      this.restoredPageOnBoot = 1
      this.currentPage = 1
      if (this.whereInputEl) this.whereInputEl.value = ''
      if (this.orderByInputEl) this.orderByInputEl.value = ''
      this.dataGrid?.clearSortIndicator()
      this.dataGrid?.clearClientColumnFilters()
      if (connDiffers && !parsed.schema) {
        this.selectedSchema = undefined
        this.pendingDocSchema = undefined
        this.activeSchema = undefined
        this.availableSchemas = []
        this.defaultSchema = undefined
      } else if (parsed.table && !parsed.schema) {
        this.pendingDocSchema = undefined
        this.activeSchema = undefined
      }
    }

    if (parsed.connectionId) {
      this.pendingDocConnectionId = parsed.connectionId
    }
    if (parsed.table) {
      this.pendingDocTable = parsed.table
      this.activeTable = parsed.table
      this.activeObjectKind = null
      this.activeReadOnlyObject = null
    }
    if (parsed.schema) {
      this.pendingDocSchema = parsed.schema
      this.activeSchema = parsed.schema
      this.selectedSchema = parsed.schema
    }

    if (this.connections.length > 0 && targetConnectionId) {
      const conn = this.connections.find((c) => c.id === targetConnectionId)
      if (conn) {
        this.handleConnectionChanged(conn.id, true)
      }
    }
    void settleOneShotNav()
  }

  private workspacePathComparisonKey(path: string): string {
    return /^(?:[a-z]:(?:\/|$)|\/\/)/i.test(this.currentWorkspaceRoot) ? path.toLowerCase() : path
  }

  private normalizeStudioDocPath(raw: unknown): string {
    if (typeof raw !== 'string') return ''
    let norm = raw.trim().replace(/\\/g, '/')
    if (!norm) return ''
    const root = this.currentWorkspaceRoot
    const rootPrefix = root.endsWith('/') ? root : root + '/'
    if (root && this.workspacePathComparisonKey(norm).startsWith(this.workspacePathComparisonKey(rootPrefix))) {
      norm = norm.slice(rootPrefix.length)
    }
    return norm.replace(/^\.\//, '')
  }

  private getLocalWorkspaceIdSync(): string {
    const bound = this.boundWorkspaceScope.trim()
    if (bound) return bound
    if (typeof window !== 'undefined') {
      const orcaAny = window.orca as
        | { context?: { workspace?: { id?: unknown } } }
        | undefined
      const ctxWsId = orcaAny?.context?.workspace?.id
      if (typeof ctxWsId === 'string' && ctxWsId.trim()) {
        return ctxWsId.trim()
      }
    }
    return this.currentWorkspaceScope.trim()
  }

  private getLocalDocumentPathSync(): string {
    const sess = this.documentSession as
      | (DocumentSessionLike & { docPath?: unknown; relPath?: unknown; path?: unknown })
      | null
    const fromSession =
      this.normalizeStudioDocPath(sess?.docPath) ||
      this.normalizeStudioDocPath(sess?.relPath) ||
      this.normalizeStudioDocPath(sess?.path)
    if (fromSession) return fromSession
    if (typeof window !== 'undefined') {
      const orcaAny = window.orca as
        | {
            context?: {
              document?: { relPath?: unknown; path?: unknown }
            }
          }
        | undefined
      const fromContext =
        this.normalizeStudioDocPath(orcaAny?.context?.document?.relPath) ||
        this.normalizeStudioDocPath(orcaAny?.context?.document?.path)
      if (fromContext) return fromContext
    }
    return this.boundDocPath ? this.normalizeStudioDocPath(this.boundDocPath) : ''
  }

  private extractNormalizedManagedRelPath(docPath: string): string {
    const cleaned = this.normalizeStudioDocPath(docPath)
    if (!cleaned) return ''
    const key = this.workspacePathComparisonKey(cleaned)
    const lowerKey = key.toLowerCase()
    if (lowerKey.startsWith('.datanoa/') && lowerKey.endsWith('.datanoa')) {
      const rest = key.slice('.datanoa/'.length)
      if (rest.length > '.datanoa'.length && !rest.includes('/') && !rest.includes('..')) {
        return `.datanoa/${rest}`
      }
    }
    return ''
  }

  private isStrictConnectionBoundTab(): boolean {
    if (!this.boundConnectionId || !this.boundDocumentKey) return false
    const localRel = this.extractNormalizedManagedRelPath(this.getLocalDocumentPathSync())
    if (localRel && localRel.toLowerCase() === '.datanoa/studio.datanoa') {
      return false
    }
    return this.isManagedStudioDocument()
  }

  private isExactManagedStudioDocPath(docPath: string): boolean {
    return this.extractNormalizedManagedRelPath(docPath).length > 0
  }

  private needsStudioWorkspaceContext(): boolean {
    if (!this.getLocalWorkspaceIdSync()) return true
    const docPath = this.getLocalDocumentPathSync()
    return !this.currentWorkspaceRoot && /^(?:\/|[a-z]:\/)/i.test(docPath)
  }

  private shouldNotifyAutomaticMetadataChange(): boolean {
    if (this.boundDocumentKey) return false
    const docPath = this.getLocalDocumentPathSync()
    if (!this.currentWorkspaceRoot && /(?:^|\/)\.datanoa\/[^/]+\.datanoa$/i.test(docPath)) return false
    return !this.isExactManagedStudioDocPath(docPath)
  }

  private getManagedStudioRouteIdentity(): { docPath: string; documentKey: string | null } | null {
    const localDocPath = this.getLocalDocumentPathSync()
    const managedRelPath = this.extractNormalizedManagedRelPath(localDocPath)
    if (this.boundDocumentKey && (!localDocPath || Boolean(managedRelPath))) {
      return {
        docPath: managedRelPath || '',
        documentKey: this.boundDocumentKey,
      }
    }
    return null
  }

  private isStudioOpenedForCurrentContext(
    openedWorkspaceId: string,
    openedDocPath: string,
    openedDocumentKey: string | null = null,
    isModernIntent = false
  ): boolean {
    const localWorkspaceId = this.getLocalWorkspaceIdSync()
    if (openedWorkspaceId) {
      const matches = isModernIntent
        ? workspaceIdsMatch(openedWorkspaceId, localWorkspaceId)
        : openedWorkspaceId === localWorkspaceId
      if (!matches) {
        return false
      }
    }
    const localDocPath = this.getLocalDocumentPathSync()
    if (isModernIntent) {
      return Boolean(
        openedWorkspaceId &&
          openedDocumentKey &&
          openedDocumentKey === this.boundDocumentKey &&
          this.isExactManagedStudioDocPath(openedDocPath) &&
          (!localDocPath || this.isExactManagedStudioDocPath(localDocPath))
      )
    }
    if (localDocPath.toLowerCase().endsWith('.sql')) {
      return false
    }
    const docPathMatches = (targetPath: string, actualPath: string): boolean =>
      targetPath === actualPath ||
      ((actualPath.startsWith('/') || /^[a-zA-Z]:\//.test(actualPath)) &&
        !targetPath.startsWith('/') &&
        !/^[a-zA-Z]:\//.test(targetPath) &&
        actualPath.endsWith(`/${targetPath}`))

    if (openedDocumentKey) {
      if (this.boundDocumentKey) {
        return this.boundDocumentKey === openedDocumentKey
      }
      if (localDocPath) {
        return openedDocPath
          ? docPathMatches(openedDocPath, localDocPath)
          : this.isExactManagedStudioDocPath(localDocPath)
      }
      return false
    }
    if (openedDocPath) {
      if (localDocPath) {
        return docPathMatches(openedDocPath, localDocPath)
      }
      if (this.boundDocumentKey) {
        return true
      }
      // Ambiguous legacy document: neither relPath nor documentKey proves identity.
      if (openedWorkspaceId) {
        return false
      }
    }
    return true
  }

  private async claimStudioIntentToken(params: {
    workspaceId: string
    docPath: string
    documentKey: string | null
    navToken: string
    isModernIntent: boolean
  }): Promise<{ claimed: boolean; intent: StudioOpenIntent | null }> {
    const { workspaceId, docPath, documentKey, navToken, isModernIntent } = params
    if (!navToken) return { claimed: true, intent: null }
    if (
      this.consumedNavTokens.has(navToken) ||
      this.claimingNavTokens.has(navToken) ||
      hasStoredConsumedNavToken(navToken)
    ) {
      this.consumedNavTokens.add(navToken)
      return { claimed: false, intent: null }
    }
    if (isModernIntent) {
      if (!workspaceId || !documentKey) return { claimed: false, intent: null }
      this.claimingNavTokens.add(navToken)
      try {
        const res = await this.requestPlugin<{
          intent?: StudioOpenIntent | null
          consumed?: boolean
          alreadyConsumed?: boolean
        }>('studio.claimOpenIntent', {
          workspaceId,
          ...(documentKey ? { documentKey } : {}),
          ...(docPath ? { docPath } : {}),
          navToken,
        })
        if (this.isDestroyed) return { claimed: false, intent: null }
        if (res && typeof res.consumed === 'boolean') {
          if (res.consumed || res.alreadyConsumed) {
            markStoredConsumedNavToken(this.consumedNavTokens, navToken)
          }
          return {
            claimed: Boolean(res.consumed && !res.alreadyConsumed),
            intent: res.intent ?? null,
          }
        }
      } catch {
        return { claimed: false, intent: null }
      } finally {
        this.claimingNavTokens.delete(navToken)
      }
      return { claimed: false, intent: null }
    }
    const claimed = await this.claimNavToken(navToken)
    return { claimed, intent: null }
  }

  private async applyStudioOpenIntent(
    payload: Record<string, unknown> | null,
    source: 'boot' | 'event'
  ): Promise<boolean> {
    if (this.isDestroyed || !payload) return false
    const documentIdentityRevision = this.documentIdentityRevision
    const openedWorkspaceId =
      typeof payload.workspaceId === 'string' && payload.workspaceId.trim()
        ? payload.workspaceId.trim()
        : ''
    const openedDocPath = this.normalizeStudioDocPath(payload.docPath)
    const openedDocumentKey =
      typeof payload.documentKey === 'string' && payload.documentKey.trim()
        ? payload.documentKey.trim()
        : null
    const isModernIntent = typeof payload.sequence === 'number'

    if (
      openedWorkspaceId &&
      this.needsStudioWorkspaceContext() &&
      this.workspaceContextPromise
    ) {
      await this.workspaceContextPromise
      if (this.isDestroyed || documentIdentityRevision !== this.documentIdentityRevision) return false
    }
    if (
      !this.isStudioOpenedForCurrentContext(
        openedWorkspaceId,
        openedDocPath,
        openedDocumentKey,
        isModernIntent
      )
    ) {
      return false
    }
    const intentRequest = ++this.nextStudioIntentRequest

    const openedNavToken =
      typeof payload.navToken === 'string' && payload.navToken.trim()
        ? payload.navToken.trim()
        : null
    let effectivePayload: Record<string, unknown> = payload
    if (openedNavToken) {
      const claimRes = await this.claimStudioIntentToken({
        workspaceId: isModernIntent ? this.getLocalWorkspaceIdSync() : openedWorkspaceId,
        docPath: openedDocPath,
        documentKey: openedDocumentKey,
        navToken: openedNavToken,
        isModernIntent,
      })
      if (this.isDestroyed || !claimRes.claimed || documentIdentityRevision !== this.documentIdentityRevision ||
          intentRequest < this.lastAppliedStudioIntentRequest) return false
      if (claimRes.intent && typeof claimRes.intent === 'object') {
        effectivePayload = claimRes.intent as unknown as Record<string, unknown>
      }
      this.hasUserInteraction = true
    } else if (isModernIntent) {
      return false
    }
    this.lastAppliedStudioIntentRequest = intentRequest
    this.appliedBootIntent = true

    const openedConnId =
      typeof effectivePayload.connectionId === 'string' && effectivePayload.connectionId
        ? effectivePayload.connectionId
        : null
    const openedTable =
      typeof effectivePayload.table === 'string' && effectivePayload.table
        ? effectivePayload.table
        : undefined
    const openedSchema =
      typeof effectivePayload.schema === 'string' && effectivePayload.schema
        ? effectivePayload.schema
        : undefined
    const openedViewMode = effectivePayload.viewMode
    const openedAction =
      effectivePayload.action === 'import' || effectivePayload.openImport === true
        ? 'import'
        : null

    // Never dirty the managed Studio document merely to apply worker-driven navigation.
    this.suppressManagedNavDocSync = true
    try {
      const isSameActiveConn = !openedConnId || openedConnId === this.activeConnectionId
      if (isSameActiveConn) {
        this.dismissedCautionKey = null
        this.applyActiveConnectionPresentation(this.getActiveConnection())
      } else if (openedConnId) {
        this.pendingDocConnectionId = openedConnId
        this.pendingDocSchema = openedSchema
        this.pendingDocTable = openedTable || null
        if (openedSchema) {
          this.selectedSchema = openedSchema
          this.activeSchema = openedSchema
          this.recordSelectedSchema(openedConnId, openedSchema, true)
        }
      }
      if (isSameActiveConn) {
        if (this.hasLoadedActiveConnection && this.activeConnectionId) {
          if (openedSchema || openedTable) {
            this.applySameConnectionNavigation(
              this.activeConnectionId,
              openedSchema,
              openedTable
            )
          }
        } else {
          if (openedSchema) {
            this.selectedSchema = openedSchema
            this.activeSchema = openedSchema
            this.pendingDocSchema = openedSchema
            if (openedConnId || this.activeConnectionId) {
              this.recordSelectedSchema(
                openedConnId || this.activeConnectionId || '',
                openedSchema,
                true
              )
            }
          }
          if (openedTable) {
            this.activeTable = openedTable
            this.pendingDocTable = openedTable
          }
        }
      } else if (openedTable) {
        this.pendingDocTable = openedTable
      }
      const applyOpenedOneShot = () => {
        if (this.isDestroyed) return
        if (isValidStudioViewMode(openedViewMode)) {
          this.lastErLoadedKey = ''
          this.switchMode(openedViewMode, { persistViewState: false })
        }
        if (openedAction === 'import') {
          this.pendingDocAction = 'import'
          this.pendingImportTarget = {
            connectionId: openedConnId,
            schema: openedSchema,
            table: openedTable,
          }
          if (isSameActiveConn && this.hasLoadedActiveConnection) {
            this.consumePendingImportAction()
          } else if (
            openedConnId &&
            !isSameActiveConn &&
            this.connections.some((c) => c.id === openedConnId)
          ) {
            this.handleConnectionChanged(openedConnId, true)
          }
        }
      }
      applyOpenedOneShot()
    } finally {
      this.suppressManagedNavDocSync = false
    }
    if (source === 'event') {
      void this.refreshConnections()
    }
    return true
  }

  private async readPendingOpenIntentOnBoot(): Promise<boolean> {
    const readSeq = ++this.pendingIntentReadSeq
    if (this.isDestroyed) return false
    if (this.workspaceContextPromise) {
      await this.workspaceContextPromise
      if (this.isDestroyed || readSeq !== this.pendingIntentReadSeq) return false
    }
    const workspaceId = this.getLocalWorkspaceIdSync()
    const identity = this.getManagedStudioRouteIdentity()
    if (!workspaceId || !identity) return false
    if (
      typeof window === 'undefined' ||
      typeof window.orca?.plugin?.request !== 'function'
    ) {
      return false
    }
    let intent: StudioOpenIntent | null = null
    try {
      intent = await this.requestPlugin<StudioOpenIntent | null>('studio.readOpenIntent', {
        workspaceId,
        ...(identity.documentKey ? { documentKey: identity.documentKey } : {}),
        ...(identity.docPath ? { docPath: identity.docPath } : {}),
      })
    } catch {
      return false
    }
    if (this.isDestroyed || readSeq !== this.pendingIntentReadSeq || !intent) {
      return false
    }
    const applied = await this.applyStudioOpenIntent(
      intent as unknown as Record<string, unknown>,
      'boot'
    )
    if (applied) {
      this.appliedBootIntent = true
    }
    return applied
  }

  private resolveInitialDocDecision(
    docText: string,
    parsedNavToken: string | null,
    claimed: boolean,
    documentRevision = this.documentRevision
  ): void {
    if (this.isDestroyed || documentRevision !== this.documentRevision) return
    const preserveSql = this.hasRestoredSqlState || this.hasEditedDocumentSql
    const currentDoc = this.documentSession?.value
    if (typeof currentDoc === 'string') docText = currentDoc
    const shouldApplyInitialDoc =
      !this.appliedBootIntent &&
      (parsedNavToken ? claimed : claimed || !this.hasPersistedSessionTarget())
    if (shouldApplyInitialDoc) {
      if (parsedNavToken) {
        this.hasUserInteraction = true
      }
      this.applyDocumentMetadata(docText, {
        preserveSql,
        ...(parsedNavToken ? { preClaimedNavToken: parsedNavToken } : {}),
      })
      return
    }
    if (this.appliedBootIntent || this.hasPersistedSessionTarget()) {
      const parsed = parseDatanoaDocument(docText)
      const parsedAction = extractDatanoaDocumentAction(docText)
      this.preservedMetadataLines = stripDatanoaNavTokenHeader(
        stripDatanoaActionHeader(stripDatanoaViewModeHeader(parsed.metadataLines))
      )
      const targetConnId =
        this.boundConnectionId ||
        this.activeConnectionId ||
        this.pendingDocConnectionId ||
        this.storedActiveConnectionId
      if (targetConnId) {
        upsertDatanoaMetadataHeader(this.preservedMetadataLines, 'connectionId', targetConnId)
      }
      const targetSchema = this.selectedSchema || this.pendingDocSchema || this.activeSchema
      if (targetSchema) {
        upsertDatanoaMetadataHeader(this.preservedMetadataLines, 'schema', targetSchema)
      }
      const targetTable = this.activeTable || this.pendingDocTable
      if (targetTable) {
        upsertDatanoaMetadataHeader(this.preservedMetadataLines, 'table', targetTable)
      } else {
        removeDatanoaMetadataHeader(this.preservedMetadataLines, 'table')
      }
      if (!preserveSql && this.sqlConsole && !this.sqlConsole.getText() && parsed.cleanSql) {
        this.suppressDocSync = true
        try {
          this.sqlConsole.setText(parsed.cleanSql)
          this.consoleTabs.updateActiveSql(parsed.cleanSql)
        } finally {
          this.suppressDocSync = false
        }
      }
      if (!this.appliedBootIntent && !parsedNavToken && (parsed.viewMode || parsedAction === 'import')) {
        const oneShotKey = `legacy-oneshot:${parsed.connectionId || ''}:${parsed.viewMode || ''}:${parsedAction || ''}`
        const alreadyUsed =
          this.consumedNavTokens.has(oneShotKey) || hasStoredConsumedNavToken(oneShotKey)
        if (!alreadyUsed) {
          markStoredConsumedNavToken(this.consumedNavTokens, oneShotKey)
          if (parsed.viewMode) {
            this.lastErLoadedKey = ''
            this.switchMode(parsed.viewMode, { persistViewState: false })
          }
          if (parsedAction === 'import') {
            this.pendingDocAction = 'import'
            this.pendingImportTarget = {
              connectionId: targetConnId,
              schema: targetSchema,
              table: targetTable || undefined,
            }
            if (this.hasLoadedActiveConnection) {
              this.consumePendingImportAction()
            }
          }
        }
      }
      return
    }
    this.applyDocumentMetadata(docText, {
      preserveSql,
      skipOneShotNav: Boolean(parsedNavToken),
    })
  }

  private trackModernOpenIntent(request: Promise<boolean>): Promise<boolean> {
    const pending = request.catch(() => false)
    this.pendingModernOpenIntents.add(pending)
    void pending.then(() => this.pendingModernOpenIntents.delete(pending))
    return pending
  }

  private scheduleStudioIntentRead(): void {
    if (!this.boundDocumentKey) {
      this.pendingBootIntentPromise = null
      return
    }
    const pending = this.trackModernOpenIntent(this.readPendingOpenIntentOnBoot())
    this.pendingBootIntentPromise = pending
    void pending.then((applied) => {
      if (this.pendingBootIntentPromise === pending) this.pendingBootIntentPromise = null
      if (applied && !this.isDestroyed && this.hasRestoredBootState) {
        void this.refreshConnections()
      }
    })
  }

  private async openConnectionInSeparateStudioTab(connectionId: string): Promise<void> {
    if (!connectionId || this.isDestroyed) return
    if (typeof window === 'undefined' || typeof window.orca?.plugin?.request !== 'function') return
    try {
      const res = await this.requestPlugin<PluginRequests['studio.open']['output']>('studio.open', {
        connectionId,
        workspaceId: this.getLocalWorkspaceIdSync() || undefined,
      })
      if (this.isDestroyed) return
      if (!res?.ok) {
        this.updateStatus(res?.message || t('studio.status.openStudioFailed'))
        return
      }
      if (res.deduplicated && res.dedupeReason === 'same-target') {
        const targetName = res.resolvedConnectionName || res.tabTitle || connectionId
        this.updateStatus(
          t('studio.tab.duplicateTargetFocused', { name: targetName })
        )
      }
    } catch {
      // Ignore tab switch error
    }
  }

  private renderTabLifecycleBanner(): void {
    if (!this.rootEl) return
    if (!this.tabLifecycleBannerState) {
      this.tabLifecycleBannerEl?.remove()
      this.tabLifecycleBannerEl = null
      return
    }
    const state = this.tabLifecycleBannerState
    if (!this.tabLifecycleBannerEl) {
      const banner = document.createElement('div')
      banner.className = 'datanoa-tab-lifecycle-banner'
      banner.setAttribute('role', 'status')
      const headerEl = this.rootEl.querySelector('.datanoa-header')
      if (headerEl && headerEl.nextSibling) {
        this.rootEl.insertBefore(banner, headerEl.nextSibling)
      } else {
        this.rootEl.prepend(banner)
      }
      this.tabLifecycleBannerEl = banner
    }
    const banner = this.tabLifecycleBannerEl
    banner.dataset.kind = state.kind
    banner.textContent = ''
    const msgEl = document.createElement('span')
    msgEl.className = 'datanoa-tab-lifecycle-banner-msg'
    msgEl.textContent = state.message
    banner.appendChild(msgEl)
    if (state.targetConnectionId) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'datanoa-tab-lifecycle-banner-btn'
      btn.textContent = t('studio.tab.focusActiveTab')
      const targetId = state.targetConnectionId
      btn.addEventListener('click', () => {
        void this.openConnectionInSeparateStudioTab(targetId)
      })
      banner.appendChild(btn)
    }
  }

  private enterTabLifecycleBanner(state: {
    kind: 'superseded' | 'deleted' | 'duplicate'
    message: string
    targetConnectionId?: string
    targetConnectionName?: string
  }): void {
    this.tabLifecycleBannerState = state
    this.stopTabHeartbeat()
    // Keep superseded tabs' document cleanup deferred until the old Orca editor tab actually closes
    // (`pagehide` / `destroy()`), so the worker never unlinks `.datanoa/<old>.datanoa` while Orca
    // still holds the tab open (which would cause ENOENT).
    if (state.kind !== 'superseded') {
      this.unregisterLiveStudioTab()
    }
    this.renderTabLifecycleBanner()
    this.updateStatus(state.message)
  }

  private stopTabHeartbeat(): void {
    if (this.tabHeartbeatTimer !== null) {
      clearInterval(this.tabHeartbeatTimer)
      this.tabHeartbeatTimer = null
    }
    if (this.tabVisibilityCleanup) {
      this.tabVisibilityCleanup()
      this.tabVisibilityCleanup = null
    }
  }

  private sendTabHeartbeatNow(): void {
    if (this.isDestroyed || this.tabLifecycleBannerState) {
      this.stopTabHeartbeat()
      return
    }
    if (typeof window === 'undefined' || typeof window.orca?.plugin?.request !== 'function') return
    const workspaceId = this.getLocalWorkspaceIdSync()
    const documentKey = this.boundDocumentKey || ''
    const connectionId = this.boundConnectionId || ''
    if (!workspaceId || !documentKey || !connectionId) return
    void this.requestPlugin<PluginRequests['studio.heartbeatTab']['output']>(
      'studio.heartbeatTab',
      { workspaceId, documentKey, connectionId },
      { priority: 'background' }
    )
      .then((res) => {
        if (this.isDestroyed || !res) return
        if (res.status === 'superseded') {
          this.enterTabLifecycleBanner({
            kind: 'superseded',
            message: t('studio.tab.renamedNotice', {
              name: res.activeConnectionName || '',
            }),
            targetConnectionId: connectionId,
            targetConnectionName: res.activeConnectionName,
          })
        } else if (res.status === 'deleted') {
          this.enterTabLifecycleBanner({
            kind: 'deleted',
            message: t('studio.tab.deletedNotice'),
          })
        }
      })
      .catch(() => {})
  }

  private startTabHeartbeat(): void {
    this.stopTabHeartbeat()
    if (this.isDestroyed || this.tabLifecycleBannerState) return
    if (typeof window === 'undefined' || typeof window.orca?.plugin?.request !== 'function') return
    this.tabHeartbeatTimer = setInterval(() => {
      this.sendTabHeartbeatNow()
    }, 20_000)
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      const onVisibilityChange = () => {
        if (!document.hidden) {
          this.sendTabHeartbeatNow()
        }
      }
      document.addEventListener('visibilitychange', onVisibilityChange)
      this.tabVisibilityCleanup = () => {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
    }
  }

  private unregisterLiveStudioTab(): void {
    this.lastRegisteredTabKey = ''
    if (typeof window === 'undefined' || typeof window.orca?.plugin?.request !== 'function') return
    const workspaceId = this.getLocalWorkspaceIdSync()
    const documentKey = this.boundDocumentKey || ''
    if (!documentKey && !workspaceId) return
    try {
      void this.requestPlugin(
        'studio.unregisterTab',
        {
          ...(workspaceId ? { workspaceId } : {}),
          ...(documentKey ? { documentKey } : {}),
        },
        { priority: 'bypass' }
      ).catch(() => {})
    } catch {
      // Ignore unregister errors on teardown
    }
  }

  private async registerLiveStudioTab(): Promise<void> {
    if (this.isDestroyed || this.tabLifecycleBannerState) return
    if (typeof window === 'undefined' || typeof window.orca?.plugin?.request !== 'function') return
    const isManaged = this.isManagedStudioDocument()
    const connectionId = this.boundConnectionId || (isManaged ? this.activeConnectionId : null)
    const documentKey = this.boundDocumentKey || ''
    if (!isManaged || !connectionId || !documentKey) return
    if (!this.getLocalWorkspaceIdSync() && this.workspaceContextPromise) {
      await this.workspaceContextPromise.catch(() => {})
      if (this.isDestroyed || this.tabLifecycleBannerState) return
    }
    const workspaceId = this.getLocalWorkspaceIdSync()
    if (!workspaceId) return
    const docPath = this.extractNormalizedManagedRelPath(this.getLocalDocumentPathSync())
    const regKey = `${workspaceId}|${docPath}|${documentKey}|${connectionId}`
    if (regKey === this.lastRegisteredTabKey) return
    this.lastRegisteredTabKey = regKey
    try {
      const res = await this.requestPlugin<PluginRequests['studio.registerTab']['output']>(
        'studio.registerTab',
        {
          workspaceId,
          docPath,
          documentKey,
          connectionId,
          isManagedDoc: true,
        },
        { priority: 'foreground' }
      )
      if (this.isDestroyed || !res) return
      if (res.status === 'active' && typeof res.activeDocPath === 'string' && res.activeDocPath) {
        const resolvedRel = this.extractNormalizedManagedRelPath(res.activeDocPath)
        if (resolvedRel) {
          this.boundDocPath = resolvedRel
          this.lastRegisteredTabKey = `${workspaceId}|${resolvedRel}|${documentKey}|${connectionId}`
        }
      }
      if (res.status === 'superseded') {
        this.enterTabLifecycleBanner({
          kind: 'superseded',
          message: t('studio.tab.renamedNotice', {
            name: res.activeConnectionName || '',
          }),
          targetConnectionId: res.activeConnectionId || connectionId,
          targetConnectionName: res.activeConnectionName,
        })
        return
      }
      if (res.status === 'deleted') {
        this.enterTabLifecycleBanner({
          kind: 'deleted',
          message: t('studio.tab.deletedNotice'),
        })
        return
      }
      if (res.status === 'duplicate') {
        this.enterTabLifecycleBanner({
          kind: 'duplicate',
          message: t('studio.tab.duplicateGuardNotice', {
            name: res.activeConnectionName || res.activeConnectionId || '',
          }),
          targetConnectionId: res.activeConnectionId,
          targetConnectionName: res.activeConnectionName,
        })
        return
      }
      this.startTabHeartbeat()
    } catch {
      this.lastRegisteredTabKey = ''
    }
  }

  public attachDocumentSession(session: DocumentSessionLike): void {
    this.replaceSub?.dispose()
    this.replaceSub = null
    this.documentSession = session
    const documentRevision = ++this.documentRevision
    this.documentIdentityRevision++
    this.pendingIntentReadSeq++
    this.pendingModernOpenIntents.clear()
    this.pendingInitialDocDecision = null
    this.appliedBootIntent = false
    this.lastRegisteredTabKey = ''
    this.boundDocPath = null
    this.boundDocumentKey =
      typeof session.value === 'string' ? extractDatanoaDocumentKey(session.value) : null
    if (typeof session.value === 'string' && session.value.length > 0 && this.boundDocumentKey) {
      const parsedHeader = parseDatanoaDocument(session.value)
      if (parsedHeader.docPath) {
        const headerRel = this.extractNormalizedManagedRelPath(parsedHeader.docPath)
        if (headerRel) this.boundDocPath = headerRel
      }
      if (
        this.isManagedStudioDocument(parsedHeader.metadataLines.length > 0) &&
        parsedHeader.connectionId
      ) {
        this.boundConnectionId = parsedHeader.connectionId
      }
    }
    const syncWsId = this.getLocalWorkspaceIdSync()
    if (syncWsId && !this.boundWorkspaceScope) {
      this.boundWorkspaceScope = syncWsId
    }
    void this.registerLiveStudioTab()
    this.scheduleStudioIntentRead()
    if (typeof session.value === 'string' && session.value.length > 0) {
      const docText = session.value
      const parsed = parseDatanoaDocument(docText)
      const parsedNavToken = extractDatanoaDocumentNavToken(docText)
      const isManaged = this.isManagedStudioDocument(parsed.metadataLines.length > 0)

      if (!parsedNavToken && !isManaged) {
        this.applyDocumentMetadata(docText)
      } else if (!parsedNavToken) {
        if (this.hasRestoredBootState || this.hasRestoredLocalViewState) {
          if (this.pendingBootIntentPromise) {
            const bootPromise = this.pendingBootIntentPromise
            void bootPromise.then(() => {
              if (!this.isDestroyed) {
                this.resolveInitialDocDecision(
                  docText,
                  null,
                  !this.appliedBootIntent && !this.hasPersistedSessionTarget(),
                  documentRevision
                )
              }
            })
          } else {
            this.resolveInitialDocDecision(docText, null, !this.hasPersistedSessionTarget())
          }
        } else {
          this.pendingInitialDocDecision = {
            docText,
            navToken: null,
            claimedPromise: Promise.resolve(false),
            documentRevision,
          }
        }
      } else if (typeof window === 'undefined' || !window.orca?.plugin?.request) {
        const alreadyConsumed =
          this.consumedNavTokens.has(parsedNavToken) || hasStoredConsumedNavToken(parsedNavToken)
        if (!alreadyConsumed) {
          markStoredConsumedNavToken(this.consumedNavTokens, parsedNavToken)
          this.resolveInitialDocDecision(docText, parsedNavToken, true)
        } else {
          this.resolveInitialDocDecision(docText, parsedNavToken, false)
        }
      } else {
        const syncConsumed =
          this.consumedNavTokens.has(parsedNavToken) || hasStoredConsumedNavToken(parsedNavToken)
        const bootIntent = this.pendingBootIntentPromise ?? Promise.resolve(false)
        const claimedPromise = bootIntent.then((applied) => {
          if (applied || syncConsumed || this.appliedBootIntent || this.isDestroyed ||
              documentRevision !== this.documentRevision) return false
          return this.claimNavToken(parsedNavToken)
        })
        const decision = { docText, navToken: parsedNavToken, claimedPromise, documentRevision }
        this.pendingInitialDocDecision = decision
        const settleDecision = async (): Promise<void> => {
          if (this.pendingBootIntentPromise) {
            await this.pendingBootIntentPromise
          }
          const claimed = await claimedPromise
          if (this.isDestroyed) return
          if (
            this.pendingInitialDocDecision === decision &&
            (this.hasRestoredBootState || this.hasRestoredLocalViewState)
          ) {
            this.pendingInitialDocDecision = null
            this.resolveInitialDocDecision(decision.docText, decision.navToken, claimed, decision.documentRevision)
          }
        }
        void settleDecision()
      }
    }
    if (typeof session.onReplace === 'function') {
      const sub = session.onReplace((next) => {
        if (typeof next !== 'string' || this.documentSession !== session) return
        const nextKey = extractDatanoaDocumentKey(next)
        const identityChanged = nextKey !== this.boundDocumentKey
        this.documentRevision++
        this.pendingInitialDocDecision = null
        if (identityChanged) {
          this.documentIdentityRevision++
          this.pendingIntentReadSeq++
          this.pendingModernOpenIntents.clear()
          this.boundDocumentKey = nextKey
          const parsedNext = parseDatanoaDocument(next)
          this.boundDocPath = parsedNext.docPath
            ? this.extractNormalizedManagedRelPath(parsedNext.docPath) || null
            : null
          this.appliedBootIntent = false
          this.scheduleStudioIntentRead()
        }
        const pending = Array.from(this.pendingModernOpenIntents)
        this.applyDocumentMetadata(next, {
          resetCautionDismissal: true,
          pendingOpenIntent: pending.length > 0 ? Promise.all(pending).then((results) => results.some(Boolean)) : null,
        })
      })
      if (sub && typeof sub.dispose === 'function') {
        this.replaceSub = sub
      }
    }
  }

  private bindEvents(): void {
    const track = (sub: unknown) => {
      if (sub && typeof (sub as { dispose?: unknown }).dispose === 'function') {
        this.disposables.push(sub as { dispose(): void })
      }
    }

    if (this.inspectorAreaEl && typeof this.inspectorAreaEl.addEventListener === 'function') {
      const inspectorEl = this.inspectorAreaEl
      const onInspectorWheel = (e: WheelEvent) => {
        if (!e.ctrlKey && !e.metaKey) return
        const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
        if (!raw) return
        const step =
          e.deltaMode === 1 ? raw * 28 : e.deltaMode === 2 ? raw * 320 : raw * 1.25
        let scrollTarget: HTMLElement = inspectorEl
        if (e.target instanceof Element) {
          let cur: Element | null = e.target
          while (cur && cur !== inspectorEl) {
            if (cur instanceof HTMLElement && cur.scrollWidth > cur.clientWidth + 1) {
              scrollTarget = cur
              break
            }
            cur = cur.parentElement
          }
        }
        scrollTarget.scrollLeft += step
        e.preventDefault()
      }
      inspectorEl.addEventListener('wheel', onInspectorWheel, { passive: false })
      track({
        dispose: () => {
          inspectorEl.removeEventListener('wheel', onInspectorWheel)
        },
      })
    }

    if (typeof document !== 'undefined') {
      track(bindStudioSelectTooltipsInRoot(document))
    }

    if (this.gridAreaEl && typeof this.gridAreaEl.addEventListener === 'function') {
      const gridArea = this.gridAreaEl
      const onGridAreaScroll = (e: Event) => {
        const tgt = e.target
        if (tgt instanceof Element && tgt.classList.contains('datanoa-grid-container')) {
          this.saveStudioViewState(false)
        }
      }
      gridArea.addEventListener('scroll', onGridAreaScroll, { passive: true, capture: true })
      track({
        dispose: () => {
          gridArea.removeEventListener('scroll', onGridAreaScroll, true)
        },
      })
    }

    if (this.sidebarListEl && typeof this.sidebarListEl.addEventListener === 'function') {
      const sidebarList = this.sidebarListEl
      const onSidebarScroll = () => {
        this.closeSidebarContextMenu()
        this.closeTopbarPopover()
        this.saveStudioViewState(false)
      }
      sidebarList.addEventListener('scroll', onSidebarScroll, { passive: true })
      track({
        dispose: () => {
          sidebarList.removeEventListener('scroll', onSidebarScroll)
        },
      })
    }

    if (typeof window !== 'undefined') {
      let isUnloading = false
      let unloadResetTimer: ReturnType<typeof setTimeout> | null = null
      const clearUnloadResetTimer = (): void => {
        if (unloadResetTimer !== null) {
          clearTimeout(unloadResetTimer)
          unloadResetTimer = null
        }
      }
      const onBeforeUnload = (): void => {
        isUnloading = true
        this.stopTabHeartbeat()
        this.unregisterLiveStudioTab()
        this.erDiagramView?.flushPendingLayoutSave(true)
        this.snapshotCoalescer.enqueue({ dataCache: null })
        this.flushStudioViewState()
        this.txToolbar.rollbackOnUnload()
        clearUnloadResetTimer()
        unloadResetTimer = setTimeout(() => {
          unloadResetTimer = null
          if (!this.isDestroyed && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) {
            isUnloading = false
          }
        }, 0)
      }
      const onWindowPageShow = (): void => {
        clearUnloadResetTimer()
        isUnloading = false
        void this.registerLiveStudioTab()
      }
      window.addEventListener('beforeunload', onBeforeUnload)
      window.addEventListener('pageshow', onWindowPageShow)
      track({
        dispose: () => {
          clearUnloadResetTimer()
          window.removeEventListener('beforeunload', onBeforeUnload)
          window.removeEventListener('pageshow', onWindowPageShow)
        },
      })

      const onWindowMouseDown = (e: MouseEvent) => {
        if (
          this.sidebarContextMenuEl &&
          e.target instanceof Node &&
          !this.sidebarContextMenuEl.contains(e.target)
        ) {
          this.closeSidebarContextMenu()
          this.closeTopbarPopover()
        }
      }
      const onWindowKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (isSharedLanguagePickerOpen()) {
            e.preventDefault()
            e.stopPropagation()
            closeActiveSharedLanguagePicker({ restoreFocus: true })
            return
          }
          if (isStudioCollapsibleDropdownOpen()) {
            e.preventDefault()
            e.stopPropagation()
            closeActiveStudioCollapsibleDropdown()
            return
          }
          if (
            this.sqlConsole?.isVimTargetEvent(e.target) ||
            (typeof document !== 'undefined' &&
              this.sqlConsole?.isVimTargetEvent(document.activeElement))
          ) {
            return
          }
          this.closeSidebarContextMenu()
          this.closeTopbarPopover()
          this.closeColumnsPopover()
          return
        }
        if (e.defaultPrevented) return
        const hasOpenModal = Boolean(
          this.activeModalBackdrop ||
            this.schemaInspector?.isConfirmModalOpen() ||
            (typeof document !== 'undefined' &&
              document.querySelector(
                '.datanoa-modal-backdrop, .datanoa-ssh-trust-overlay, .datanoa-fp-overlay, .datanoa-bind-params-overlay, .datanoa-ai-backdrop, .datanoa-logs-backdrop, .datanoa-mcp-backdrop, .panel-fp-backdrop'
              ))
        )
        if (matchesKeyboardShortcut(e, this.currentKeymapSettings.shortcutFormatSql)) {
          if (hasOpenModal || isEditableShortcutTarget(e.target)) return
          e.preventDefault()
          this.formatSqlInConsole()
          return
        }
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
          const lowerKey = e.key.toLowerCase()
          if (lowerKey === 'k' || lowerKey === 'p') {
            if (hasOpenModal) return
            e.preventDefault()
            this.openCommandPalette()
            return
          }
          if (lowerKey === 'f') {
            if (hasOpenModal) return
            const targetInClientSearch = e.target === this.clientSearchEl
            if (!targetInClientSearch && isEditableShortcutTarget(e.target)) return
            if (this.clientSearchEl && isGridVisibleMode(this.activeViewMode)) {
              e.preventDefault()
              this.setGridSearchMode('find')
              this.clientSearchEl.focus()
              this.clientSearchEl.select?.()
            }
            return
          }
          if (e.key === '/' || e.key === '?') {
            if (hasOpenModal || isEditableShortcutTarget(e.target)) return
            e.preventDefault()
            this.openShortcutsModal()
            return
          }
          if (lowerKey === 's') {
            if (hasOpenModal || isEditableShortcutTarget(e.target)) return
            if (
              this.activeViewMode === 'inspector' &&
              this.schemaInspector &&
              this.schemaInspector.getStagedChangeCount() > 0 &&
              !this.isActiveConnectionReadOnly()
            ) {
              e.preventDefault()
              void this.schemaInspector.applyStagedChanges()
              return
            }
            if (
              this.dataGrid &&
              this.dataGrid.getStagedCount() > 0 &&
              !this.hasChunkedStagedBlock() &&
              !this.isActiveConnectionReadOnly() &&
              (!this.isShowingSqlResult || this.editableSqlTarget !== null) &&
              this.currentCanEdit
            ) {
              e.preventDefault()
              void this.submitStagedChanges()
            }
          }
        }
      }
      let windowResizeRafId: number | null = null
      let windowResizeRafPending = false
      const applyWindowResize = () => {
        windowResizeRafPending = false
        windowResizeRafId = null
        if (this.isDestroyed) return
        this.applyClampedSplitPaneHeight()
        if (isGridVisibleMode(this.activeViewMode)) {
          this.dataGrid?.handleViewportResize()
        }
      }
      const onWindowResize = () => {
        closeActiveStudioCollapsibleDropdown()
        this.closeTopbarPopover()
        this.closeColumnsPopover()
        if (typeof requestAnimationFrame === 'function') {
          if (!windowResizeRafPending) {
            windowResizeRafPending = true
            const id = requestAnimationFrame(applyWindowResize)
            windowResizeRafId = windowResizeRafPending ? id : null
          }
        } else {
          applyWindowResize()
        }
      }
      const onWindowPageHide = () => {
        clearUnloadResetTimer()
        isUnloading = true
        this.destroy()
      }
      let lastVisibilityRefreshAt = Date.now()
      const refreshOnFocusOrVisible = () => {
        if (this.isDestroyed) return
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          if (isUnloading) return
          this.erDiagramView?.flushPendingLayoutSave(true)
          this.saveStudioDataCache()
          this.flushStudioViewState()
          return
        }
        isUnloading = false
        if (!this.hasRestoredBootState) return
        const now = Date.now()
        if (now - lastVisibilityRefreshAt < 150) return
        lastVisibilityRefreshAt = now
        void this.refreshConnections()
      }
      window.addEventListener('mousedown', onWindowMouseDown)
      window.addEventListener('keydown', onWindowKeyDown)
      window.addEventListener('resize', onWindowResize)
      window.addEventListener('focus', refreshOnFocusOrVisible)
      window.addEventListener('pagehide', onWindowPageHide)
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', refreshOnFocusOrVisible)
      }
      track({
        dispose: () => {
          if (windowResizeRafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(windowResizeRafId)
            windowResizeRafId = null
          }
          window.removeEventListener('mousedown', onWindowMouseDown)
          window.removeEventListener('keydown', onWindowKeyDown)
          window.removeEventListener('resize', onWindowResize)
          window.removeEventListener('focus', refreshOnFocusOrVisible)
          window.removeEventListener('pagehide', onWindowPageHide)
          if (typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', refreshOnFocusOrVisible)
          }
        },
      })
    }

    if (typeof window === 'undefined' || !window.orca) return

    try {
      track(
        window.orca.on('theme', (payload) => {
          document.documentElement.removeAttribute('data-theme-override')
          if (payload && (payload.colorScheme === 'light' || payload.colorScheme === 'dark')) {
            const isLight = payload.colorScheme === 'light'
            const isDark = payload.colorScheme === 'dark'
            document.documentElement.classList.toggle('light', isLight)
            document.documentElement.classList.toggle('dark', isDark)
            document.body?.classList.toggle('light', isLight)
            document.body?.classList.toggle('dark', isDark)
            this.sqlConsole?.setColorScheme(isLight)
          } else {
            const isLight = detectInitialThemeFromHost({ forceTokenProbe: true })
            if (isLight !== null) {
              this.sqlConsole?.setColorScheme(isLight)
            }
          }
        })
      )
    } catch {
      // Ignore if test mock omits theme event
    }

    try {
      const orcaAnyEvent = window.orca as unknown as {
        on?: (event: string, handler: (payload: EditorTypography) => void) => { dispose(): void } | void
      }
      track(
        orcaAnyEvent.on?.('editor.typography.changed', (payload) => {
          this.applyHostTypography(payload)
        })
      )
    } catch {
      // Optional in older Orca builds or test mocks
    }

    try {
      const orcaWorkspaceEvent = window.orca as unknown as {
        on?: (
          event: string,
          handler: (payload: { context?: { workspaceId?: unknown } | null } | null) => void
        ) => { dispose(): void } | void
      }
      track(
        orcaWorkspaceEvent.on?.('workspace.changed', (payload) => {
          if (this.isDestroyed) return
          const nextScope =
            typeof payload?.context?.workspaceId === 'string'
              ? payload.context.workspaceId.trim()
              : ''
          // Ignore terminal-only workspace.changed events for the same workspace ID.
          if (nextScope === this.currentWorkspaceScope || (nextScope && nextScope === this.currentWorkspaceScopeAlias)) return
          // Never reassign an already-bound editor document to another workspace.
          const existingBound = this.boundWorkspaceScope.trim() || this.getLocalWorkspaceIdSync()
          if (existingBound && existingBound !== nextScope) {
            return
          }
          this.currentWorkspaceScope = nextScope
          this.currentWorkspaceScopeAlias = ''
          this.verifiedWorkspaceScopeAliasContext = ''
          if (nextScope && !this.boundWorkspaceScope) {
            this.boundWorkspaceScope = nextScope
          }
          if (nextScope) void this.refreshWorkspaceScopeAlias(nextScope)
          if (this.connections.length > 0 && this.hasRestoredBootState) {
            this.updateConnectionSelector()
          }
        })
      )
    } catch {
      // Optional workspace.changed subscription
    }

    let resolveBootWorkspaceContext: (() => void) | null = null
    const shouldReadWorkspaceContext = Boolean(window.orca.host?.has?.('workspace.readContext'))
    if (shouldReadWorkspaceContext) {
      const wsPromise = new Promise<void>((resolve) => {
        resolveBootWorkspaceContext = resolve
      }).finally(() => {
        if (this.workspaceContextPromise === wsPromise) {
          this.workspaceContextPromise = null
        }
      })
      this.workspaceContextPromise = wsPromise
    }

    try {
      track(
        window.orca.plugin.on('connections.changed', () => {
          const now = Date.now()
          while (this.selfConnChangedDeadlines.length > 0 && this.selfConnChangedDeadlines[0] < now) {
            this.selfConnChangedDeadlines.shift()
          }
          if (this.selfConnChangedDeadlines.length > 0) {
            this.selfConnChangedDeadlines.shift()
            return
          }
          if (this.pendingReorderCount > 0 || this.expectedSelfChangedEvents > 0) {
            if (this.expectedSelfChangedEvents > 0) {
              this.expectedSelfChangedEvents--
              this.consumedSelfChangedEvents++
            } else {
              this.refreshConnectionsAfterReorder = true
            }
            return
          }
          void this.refreshConnections()
        })
      )
      if (typeof window.orca.storage?.onDidChange === 'function') {
        track(
          window.orca.storage.onDidChange((change) => {
            if (
              change?.key === SAVED_CONNECTIONS_STORAGE_KEY ||
              change?.key === SAVED_FOLDER_ORDER_STORAGE_KEY ||
              change?.key === 'connections'
            ) {
              if (this.pendingReorderCount > 0) {
                this.refreshConnectionsAfterReorder = true
                return
              }
              if (Date.now() <= this.selfConnMutationSuppressUntil) {
                return
              }
              void this.refreshConnections()
            }
          })
        )
      }
      track(
        window.orca.plugin.on('studio.opened', (payload) => {
          const p =
            payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null
          if (p && this.tabLifecycleBannerState?.kind === 'superseded') {
            const openedDocKey = typeof p.documentKey === 'string' ? p.documentKey : ''
            const openedConnId = typeof p.connectionId === 'string' ? p.connectionId : ''
            if (
              openedDocKey &&
              this.boundDocumentKey &&
              openedDocKey === this.boundDocumentKey &&
              (!this.boundConnectionId || openedConnId === this.boundConnectionId)
            ) {
              this.tabLifecycleBannerState = null
              this.renderTabLifecycleBanner()
              this.lastRegisteredTabKey = ''
              void this.registerLiveStudioTab()
            }
          }
          const request = this.applyStudioOpenIntent(p, 'event')
          if (typeof p?.sequence === 'number') this.trackModernOpenIntent(request)
        })
      )
      track(
        window.orca.plugin.on('studio.tabSuperseded', (payload) => {
          if (!payload || typeof payload !== 'object') return
          const connId = typeof payload.connectionId === 'string' ? payload.connectionId : ''
          const wsId = typeof payload.workspaceId === 'string' ? payload.workspaceId : ''
          const oldDocPath = typeof payload.oldDocPath === 'string' ? payload.oldDocPath : ''
          const oldDocumentKey =
            typeof payload.oldDocumentKey === 'string' ? payload.oldDocumentKey : ''
          const newName =
            typeof payload.newConnectionName === 'string' ? payload.newConnectionName : ''
          const effectiveConnId = this.boundConnectionId || this.activeConnectionId || ''
          if (!effectiveConnId || connId !== effectiveConnId) return
          const localWs = this.getLocalWorkspaceIdSync()
          if (wsId && localWs && !workspaceIdsMatch(wsId, localWs)) return
          if (oldDocumentKey && this.boundDocumentKey) {
            if (oldDocumentKey !== this.boundDocumentKey) return
          } else {
            const localRel = this.extractNormalizedManagedRelPath(this.getLocalDocumentPathSync())
            if (oldDocPath && localRel && oldDocPath.toLowerCase() !== localRel.toLowerCase()) return
            if (oldDocPath && !localRel) return
          }
          this.enterTabLifecycleBanner({
            kind: 'superseded',
            message: t('studio.tab.renamedNotice', { name: newName }),
            targetConnectionId: connId,
            targetConnectionName: newName,
          })
        })
      )
      track(
        window.orca.plugin.on('studio.connectionDeleted', (payload) => {
          if (!payload || typeof payload !== 'object' || !this.boundConnectionId) return
          const connId = typeof payload.connectionId === 'string' ? payload.connectionId : ''
          if (connId !== this.boundConnectionId) return
          this.enterTabLifecycleBanner({
            kind: 'deleted',
            message: t('studio.tab.deletedNotice'),
          })
        })
      )
      track(
        window.orca.plugin.on('data.cellUpdated', (payload) => {
          const sameConn =
            !payload.connectionId || payload.connectionId === this.activeConnectionId
          const sameTable =
            !payload.table ||
            (this.activeTable !== null &&
              payload.table.toLowerCase() === this.activeTable.toLowerCase())
          const sameSchema =
            payload.schema === undefined ||
            !this.activeSchema ||
            (payload.schema || '').toLowerCase() === this.activeSchema.toLowerCase()
          if (sameConn && sameTable && sameSchema && !this.isShowingSqlResult) {
            this.dataGrid?.handleCellUpdated(payload)
            this.updateStatus(t('studio.cell.remoteUpdated'))
          }
        })
      )
      track(
        window.orca.plugin.on('ai.status.changed', (snapshot) => {
          this.applyAiStatus(snapshot)
        })
      )
      track(
        window.orca.plugin.on('logs.updated', (ev) => {
          if (this.isDestroyed || !ev || typeof ev !== 'object') return
          this.logsBadgeController?.onUpdated(ev)
          for (const listener of Array.from(this.logsUpdateListeners)) {
            try {
              listener(ev)
            } catch {
              // Ignore listener errors
            }
          }
        })
      )
      track(
        window.orca.plugin.on('mcp.approval.requested', (ev) => {
          void this.handleMcpApprovalRequested(ev)
        })
      )
      track(
        window.orca.plugin.on('mcp.approval.closed', (ev) => {
          this.handleMcpApprovalClosed(ev)
        })
      )
      track(
        window.orca.plugin.on('ui.tableDisplayState.changed', (payload) => {
          if (this.isDestroyed || !payload || typeof payload !== 'object') {
            return
          }
          const bulkReset = Boolean((payload as { bulkReset?: unknown }).bulkReset)
          if (bulkReset) {
            const p = payload as {
              all?: boolean
              connectionId?: string
              tableKeys?: string[]
              revision?: number
              revisions?: Record<string, number>
            }
            const curKey = this.getCurrentTableConfigKey()
            const resolveBulkRev = (key: string): number => {
              if (p.revisions && typeof p.revisions === 'object') {
                if (typeof p.revisions[key] === 'number' && Number.isFinite(p.revisions[key])) {
                  return p.revisions[key]
                }
                for (const [rk, rv] of Object.entries(p.revisions)) {
                  if (
                    normalizeStudioTableKey(rk) === key &&
                    typeof rv === 'number' &&
                    Number.isFinite(rv)
                  ) {
                    return rv
                  }
                }
              }
              return typeof p.revision === 'number' && Number.isFinite(p.revision) ? p.revision : 0
            }
            const prevCurRev = curKey ? this.getTableDisplayRevision(curKey) : 0
            let cacheCleared = false
            for (const [qKey, queue] of Array.from(this.tableDisplayPatchQueues.entries())) {
              const matchesQueue =
                Boolean(p.all) ||
                (typeof p.connectionId === 'string' &&
                  studioTableKeyMatchesConnection(qKey, p.connectionId)) ||
                (Array.isArray(p.tableKeys) &&
                  p.tableKeys.some((k) => typeof k === 'string' && normalizeStudioTableKey(k) === qKey))
              if (matchesQueue) {
                const rev = resolveBulkRev(qKey)
                const prevRev = qKey === curKey ? prevCurRev : this.getTableDisplayRevision(qKey)
                if (rev > 0 && rev <= prevRev) continue
                queue.dirty = false
                queue.overwrittenByRemoteWhileInFlight = false
                this.clearPendingRemoteRebase(queue)
                queue.latestLocalEntry = null
                queue.recentSelfRevisions.clear()
                if (rev > 0) {
                  this.setTableDisplayRevision(qKey, rev)
                }
                if (this.clearStudioColumnConfigCache(qKey)) {
                  cacheCleared = true
                }
              }
            }
            for (const cfgKey of Object.keys(this.columnConfigByTable)) {
              const normCfgKey = normalizeStudioTableKey(cfgKey)
              const matchesCfg =
                Boolean(p.all) ||
                (typeof p.connectionId === 'string' &&
                  studioTableKeyMatchesConnection(normCfgKey, p.connectionId)) ||
                (Array.isArray(p.tableKeys) &&
                  p.tableKeys.some(
                    (k) => typeof k === 'string' && normalizeStudioTableKey(k) === normCfgKey
                  ))
              if (!matchesCfg) continue
              const rev = resolveBulkRev(normCfgKey)
              const prevRev = normCfgKey === curKey ? prevCurRev : this.getTableDisplayRevision(normCfgKey)
              if (rev > 0 && rev <= prevRev) continue
              delete this.columnConfigByTable[cfgKey]
              cacheCleared = true
            }
            const matchesCurrent =
              Boolean(p.all) ||
              (typeof p.connectionId === 'string' && p.connectionId === this.activeConnectionId) ||
              (Array.isArray(p.tableKeys) &&
                p.tableKeys.some((k) => typeof k === 'string' && normalizeStudioTableKey(k) === curKey))
            if (matchesCurrent) {
              const curRev = resolveBulkRev(curKey)
              if (!(curRev > 0 && curRev <= prevCurRev)) {
                this.tableDisplayReqGen += 1
                if (curRev > 0) {
                  this.setTableDisplayRevision(curKey, curRev)
                }
                if (this.clearStudioColumnConfigCache(curKey)) {
                  cacheCleared = true
                }
                if (!this.isShowingSqlResult) {
                  this.dataGrid?.applyTableDisplayState(null)
                  this.colsPopoverSync?.()
                }
              }
            }
            if (cacheCleared) {
              this.saveStudioViewState(false)
            }
            return
          }
          const tableKey = (payload as { tableKey?: unknown }).tableKey
          const revision = (payload as { revision?: unknown }).revision
          const entry = (payload as { entry?: TableDisplayStateEntry | null }).entry ?? null
          if (typeof tableKey !== 'string') return
          const normKey = normalizeStudioTableKey(tableKey)
          const curKey = this.getCurrentTableConfigKey()
          const nextRev = typeof revision === 'number' && Number.isFinite(revision) ? revision : 0
          const queue = this.getTableDisplayPatchQueue(normKey)
          const knownRev = this.getTableDisplayRevision(normKey)
          if (nextRev > 0 && nextRev <= knownRev) {
            return
          }
          if (nextRev > 0 && queue.recentSelfRevisions.has(nextRev)) {
            this.setTableDisplayRevision(normKey, Math.max(knownRev, nextRev))
            return
          }
          if (normKey !== curKey) {
            if (!normalizeTableDisplayStateEntry(entry) && !queue.inFlight && !queue.dirty) {
              if (nextRev > 0) {
                this.setTableDisplayRevision(normKey, nextRev)
              }
              if (this.clearStudioColumnConfigCache(normKey)) {
                this.saveStudioViewState(false)
              }
            }
            return
          }
          if (queue.inFlight) {
            if (areTableDisplayStateEntriesEquivalent(entry, queue.inFlightSentNormalized)) {
              if (nextRev > 0) {
                this.recordSelfTableDisplayRevision(queue, nextRev)
                this.setTableDisplayRevision(normKey, Math.max(knownRev, nextRev))
              }
              return
            }
            if (queue.dirty) {
              if (nextRev > 0) {
                this.setTableDisplayRevision(normKey, Math.max(knownRev, nextRev))
              }
              this.setPendingRemoteRebase(queue, entry, nextRev)
              return
            }
          }
          this.tableDisplayReqGen += 1
          if (queue.inFlight) {
            queue.overwrittenByRemoteWhileInFlight = true
          }
          if (nextRev > 0) {
            this.setTableDisplayRevision(normKey, nextRev)
          }
          if (!normalizeTableDisplayStateEntry(entry) && this.clearStudioColumnConfigCache(normKey)) {
            this.saveStudioViewState(false)
          }
          if (!this.isShowingSqlResult) {
            this.dataGrid?.applyTableDisplayState(entry)
            this.colsPopoverSync?.()
          }
        })
      )
      track(
        window.orca.plugin.on('ssh.hostKeyChallenge', (challenge) => {
          if (this.isDestroyed || !challenge || typeof challenge !== 'object') return
          void openSharedSshHostKeyModal({
            challenge,
            panelId: 'studio',
            connectionId: challenge.connectionId,
            resolveDecision: async (input) => {
              const res = await this.requestPlugin<{
                ok: boolean
                decision: SshHostKeyDecision
                savedPath?: string
                retryToken?: string
              }>('ssh.hostKey.resolve', input)
              return {
                ok: Boolean(res?.ok),
                decision: res?.decision ?? input.decision,
                savedPath: res?.savedPath,
                ...(typeof res?.retryToken === 'string' && res.retryToken
                  ? { retryToken: res.retryToken }
                  : {}),
              }
            },
          })
        })
      )
      track(
        window.orca.plugin.on('ssh.hostKeyResolved', (ev) => {
          if (!ev || typeof ev !== 'object' || typeof ev.challengeId !== 'string') return
          closeByChallengeId(ev.challengeId, ev.decision)
        })
      )
    } catch {
      // Ignore if plugin event bus is mocked minimally
    }

    const keymapSettingKeys = new Set([
      'editorKeymap',
      'shortcutRunStatement',
      'shortcutRunAll',
      'shortcutFormatSql',
    ])
    try {
      const settingsApi = window.orca?.settings
      if (typeof settingsApi?.onDidChange === 'function') {
        const sub = settingsApi.onDidChange((change) => {
          const k = typeof change?.key === 'string' ? change.key : ''
          if (k.startsWith('ai')) {
            void this.hydrateAiStatus()
          }
          if (!k || k === 'all' || k === 'uiLanguage' || k.startsWith('datanoa.uiLanguage')) {
            void this.hydrateUiLanguageSetting()
          }
          const strippedKey = k.startsWith('datanoa.') ? k.slice('datanoa.'.length) : k
          if (keymapSettingKeys.has(strippedKey)) {
            void this.hydrateEditorKeymapSettings(strippedKey)
          } else if (!k || k === 'all') {
            void this.hydrateEditorKeymapSettings()
          }
        })
        if (sub && typeof sub.dispose === 'function') {
          this.disposables.push(sub)
        }
      }
    } catch {
      // Ignore if settings event bus is mocked minimally
    }

    const unsubLocale = onLocaleChange(() => {
      if (!this.isDestroyed && getLocale() !== this.appliedLocale) {
        this.applyLocale()
      }
    })
    this.disposables.push({ dispose: unsubLocale })

    // Enqueue foreground boot calls synchronously (rpcScheduler's bootYieldMicrotasks lets
    // Orca's internal `events.subscribe` calls enter the host first while preserving connectionsSeq order).
    void this.refreshConnections()
    void this.hydrateBootHostSettings()

    if (shouldReadWorkspaceContext) {
      const finishWorkspaceContext = () => {
        resolveBootWorkspaceContext?.()
        resolveBootWorkspaceContext = null
      }
      try {
        const hostApi = window.orca?.host
        if (hostApi?.has?.('workspace.readContext')) {
          void this.scheduleHostCall(
            'host:workspace.readContext',
            () => hostApi.call('workspace.readContext'),
            { priority: 'foreground' }
          )
            .then(async (result) => {
              if (this.isDestroyed) return
              const scope = typeof result?.workspaceId === 'string' ? result.workspaceId.trim() : ''
              const boundScope = this.getLocalWorkspaceIdSync()
              const canonicalId = (result as { workspaceListId?: unknown } | null)?.workspaceListId
              const canonicalScope = scope && typeof canonicalId === 'string' ? canonicalId.trim() : ''
              if (boundScope && boundScope !== scope && boundScope !== canonicalScope) return
              const needsAliasCheck = Boolean(boundScope && canonicalScope && boundScope !== canonicalScope)
              const mapping = needsAliasCheck
                ? await this.requestPlugin<PluginRequests['workspace.listScopes']['output']>(
                    'workspace.listScopes'
                  ).catch(() => null)
                : null
              if (
                needsAliasCheck &&
                (this.isDestroyed ||
                  this.getLocalWorkspaceIdSync() !== boundScope ||
                  !mapping?.currentScopeVerified ||
                  mapping.contextWorkspaceId !== scope ||
                  mapping.currentScopeId !== canonicalScope ||
                  mapping.currentScopeAlias !== boundScope)
              ) {
                return
              }
              const nextScope = canonicalScope || scope
              if (nextScope !== this.currentWorkspaceScope) {
                this.verifiedWorkspaceScopeAliasContext = ''
              }
              this.currentWorkspaceScope = nextScope
              this.boundWorkspaceScope = canonicalScope || boundScope || scope
              this.currentWorkspaceScopeAlias = mapping?.currentScopeAlias || ''
              if (scope && !mapping) void this.refreshWorkspaceScopeAlias(scope)
              const rawRoot = (result as { workspaceRoot?: unknown } | null | undefined)?.workspaceRoot
              if (typeof rawRoot === 'string' && rawRoot.trim()) {
                this.currentWorkspaceRoot =
                  rawRoot.trim().replace(/\\/g, '/').replace(/\/+$/, '') || '/'
              }
              if (this.connections.length > 0 && this.hasRestoredBootState) {
                this.reconcileWorkspacePinnedConnection()
              }
            })
            .catch(() => {})
            .finally(finishWorkspaceContext)
        } else {
          finishWorkspaceContext()
        }
      } catch {
        finishWorkspaceContext()
      }
    }

    // Background hydration strictly after foreground boot work is queued.
    try {
      const hostApi = window.orca?.host
      if (hostApi?.has?.('editor.readTypography')) {
        void this.scheduleHostCall(
          'host:editor.readTypography',
          () => hostApi.call('editor.readTypography'),
          { priority: 'background' }
        )
          .then((typography) => {
            if (this.isDestroyed) return
            this.applyHostTypography(typography)
          })
          .catch(() => {})
      }
    } catch {
      // Ignore typography query errors
    }
    void this.hydrateAiStatus()
    void this.hydrateMcpStatus()
    void this.hydrateLogsBadge()
  }

  private updateVimModePill(snapshot: VimModeSnapshot): void {
    if (!this.vimModePillEl) return
    if (snapshot.preset !== 'vim') {
      this.vimModePillEl.style.display = 'none'
      this.vimModePillEl.textContent = ''
      delete this.vimModePillEl.dataset.vimMode
      return
    }
    this.vimModePillEl.style.display = 'inline-flex'
    this.vimModePillEl.textContent = snapshot.badge || snapshot.mode.toUpperCase()
    this.vimModePillEl.dataset.vimMode = snapshot.mode
  }

  private applyKeymapSettingsSnapshot(
    snapshot: Record<string, unknown>,
    changedKey?: string
  ): void {
    const raw: Record<string, unknown> = changedKey
      ? {
          editorKeymap: this.currentKeymapSettings.editorKeymap,
          shortcutRunStatement: this.currentKeymapSettings.shortcutRunStatement,
          shortcutRunAll: this.currentKeymapSettings.shortcutRunAll,
          shortcutFormatSql: this.currentKeymapSettings.shortcutFormatSql,
        }
      : {}
    if (changedKey && typeof snapshot[changedKey] !== 'string') {
      delete raw[changedKey]
    }
    if (typeof snapshot.editorKeymap === 'string') raw.editorKeymap = snapshot.editorKeymap
    if (typeof snapshot.shortcutRunStatement === 'string') {
      raw.shortcutRunStatement = snapshot.shortcutRunStatement
    }
    if (typeof snapshot.shortcutRunAll === 'string') raw.shortcutRunAll = snapshot.shortcutRunAll
    if (typeof snapshot.shortcutFormatSql === 'string') {
      raw.shortcutFormatSql = snapshot.shortcutFormatSql
    }
    this.currentKeymapSettings = normalizeShortcutSettings(raw)
    this.sqlConsole?.applyKeymapSettings(this.currentKeymapSettings)
    if (this.sqlConsole) {
      this.updateVimModePill(this.sqlConsole.getVimModeSnapshot())
    }
  }

  private async applyHydratedUiLanguageValue(settingVal: unknown): Promise<void> {
    if (this.isDestroyed) return
    this.currentUiLanguageSetting = normalizeUiLanguageSetting(settingVal)
    const hostLocale = this.readHostOrcaLocale()
    const nextLocale = await setLocale(settingVal, hostLocale)
    if (this.isDestroyed) return
    if (nextLocale !== this.appliedLocale) {
      this.applyLocale()
    } else {
      this.syncLanguageButtonState()
    }
  }

  private async hydrateBootHostSettings(): Promise<void> {
    if (typeof window === 'undefined' || this.isDestroyed) return
    const settingsApi = window.orca?.settings
    if (typeof settingsApi?.get !== 'function') {
      await this.applyHydratedUiLanguageValue(undefined)
      return
    }
    try {
      const snapshot = await readCoalescedOrcaSettings(
        settingsApi,
        [
          'uiLanguage',
          'editorKeymap',
          'shortcutRunStatement',
          'shortcutRunAll',
          'shortcutFormatSql',
        ],
        (fn, opts) => this.rpcScheduler.schedule(fn, opts)
      )
      if (this.isDestroyed) return
      this.applyKeymapSettingsSnapshot(snapshot)
      await this.applyHydratedUiLanguageValue(snapshot.uiLanguage)
    } catch {
      // Ignore if host settings are unavailable
    }
  }

  private async hydrateEditorKeymapSettings(changedKey?: string): Promise<void> {
    if (typeof window === 'undefined' || typeof window.orca?.settings?.get !== 'function') {
      return
    }
    try {
      const targetKeys = changedKey
        ? [changedKey]
        : ['editorKeymap', 'shortcutRunStatement', 'shortcutRunAll', 'shortcutFormatSql']
      const snapshot = await readCoalescedOrcaSettings(
        window.orca.settings,
        targetKeys,
        (fn, opts) => this.rpcScheduler.schedule(fn, opts)
      )
      if (this.isDestroyed) return
      this.applyKeymapSettingsSnapshot(snapshot, changedKey)
    } catch {
      // Ignore if host settings are unavailable
    }
  }

  private syncLanguageButtonState(): void {
    if (!this.langBtn) return
    const activeLocale = getLocale()
    const codeEl = this.langBtn.querySelector('.datanoa-lang-btn-code')
    if (codeEl) {
      codeEl.textContent = activeLocale.toUpperCase()
    }
    const nextTitle = formatUiLanguageButtonTitle(this.currentUiLanguageSetting, activeLocale)
    this.langBtn.title = nextTitle
    this.langBtn.setAttribute('aria-label', nextTitle)
  }

  private openLanguagePicker(anchorEl?: HTMLElement | null): void {
    const anchor = anchorEl ?? this.langBtn
    if (!anchor || this.isDestroyed) return
    openSharedLanguagePicker({
      anchorEl: anchor,
      currentSetting: this.currentUiLanguageSetting,
      activeLocale: getLocale(),
      onSelect: (nextSetting) => {
        void this.applyUiLanguageSelection(nextSetting)
      },
    })
  }

  private readHostOrcaLocale(): string | undefined {
    if (typeof window === 'undefined') return undefined
    const orcaObj: unknown = window.orca
    if (!orcaObj || typeof orcaObj !== 'object' || !('locale' in orcaObj)) {
      return undefined
    }
    return typeof orcaObj.locale === 'string' ? orcaObj.locale : undefined
  }

  private async applyUiLanguageSelection(nextSetting: UiLanguageSetting): Promise<void> {
    this.currentUiLanguageSetting = normalizeUiLanguageSetting(nextSetting)
    const hostLocale = this.readHostOrcaLocale()
    try {
      await saveOrcaSettingsPatch(
        { uiLanguage: this.currentUiLanguageSetting },
        {
          forceKeys: ['uiLanguage'],
          scheduleHost: (method, fn, opts) => this.scheduleHostCall(method, fn, opts),
        }
      )
    } catch {
      // Continue applying locale locally even if host settings persistence is unavailable
    }
    if (this.isDestroyed) return
    const nextLocale = await setLocale(this.currentUiLanguageSetting, hostLocale)
    if (this.isDestroyed) return
    if (nextLocale !== this.appliedLocale) {
      this.applyLocale()
    } else {
      this.syncLanguageButtonState()
    }
  }

  private async hydrateUiLanguageSetting(): Promise<void> {
    if (typeof window === 'undefined' || this.isDestroyed) return
    try {
      const snapshot =
        typeof window.orca?.settings?.get === 'function'
          ? await readCoalescedOrcaSettings(
              window.orca.settings,
              ['uiLanguage'],
              (fn, opts) => this.rpcScheduler.schedule(fn, opts)
            )
          : {}
      await this.applyHydratedUiLanguageValue(snapshot.uiLanguage)
    } catch {
      // Ignore if host settings are unavailable
    }
  }

  public applyLocale(): void {
    this.appliedLocale = getLocale()
    this.refreshDomStaticLabels?.()
    this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
    this.syncLanguageButtonState()
    this.sqlConsole?.setPhrases()
    this.queryHistoryDrawer.render()
    this.valueInspector.applyLocale()
    this.txToolbar.applyLocale()
    this.erDiagramView?.applyLocale()
    this.dataGrid?.applyLocale()
    this.schemaInspector?.applyLocale()
    this.colsPopoverApplyLocale?.()
    this.renderConsoleTabs()
    this.applyAiStatus(this.aiStatus)
    this.populateConnectionSelectDom(this.activeConnectionId)
    this.updateSchemaSwitcherDisplay()
    this.updateExportDropdownOptions()
    this.syncSearchModeUiOnly(this.searchMode)
    this.applyActiveConnectionPresentation(this.getActiveConnection())
    this.renderSidebarObjects()
    this.setSidebarCollapsed(this.sidebarCollapsed, false)
    this.syncRowSelectionActionLabels(this.lastSelectionSummary?.rowCount ?? 0)
    this.updateSelectionStatusDisplay(this.lastSelectionSummary)
    if (this.batchModeBtn && this.dataGrid) {
      this.batchModeBtn.textContent = this.dataGrid.isBatchMode()
        ? t('studio.tx.modeBatchStaged')
        : t('studio.tx.modeAutoBadge')
    }
    if (this.isShowingSqlResult) {
      this.refreshCachedQueryResultsLocale()
    } else if (!this.isTableLoading && !this.isIntrospectingSchema && !this.schemaError) {
      const conn = this.getActiveConnection()
      const readOnly = Boolean(conn?.readOnly)
      if (this.activeTable) {
        const totalPages = Math.max(1, Math.ceil(this.totalRows / this.pageSize))
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = readOnly
            ? t('studio.grid.tableReadOnlyBadge', { table: this.activeTable })
            : this.activeTable
        }
        if (this.gridPageInfoEl) {
          const expectedPageRows = Math.min(
            this.pageSize,
            Math.max(0, this.totalRows - (this.currentPage - 1) * this.pageSize)
          )
          this.gridPageInfoEl.textContent = this.formatBrowsePageCounterText(
            this.currentPageRowCount,
            this.totalRows,
            totalPages,
            {
              truncated: this.currentMetricsTruncated,
              streaming: Boolean(this.activeChunkTransferId),
              expectedPageRows,
            }
          )
        }
        this.dataGrid?.setEmptyMessage(
          this.activeWhereClause
            ? t('studio.grid.tableNoMatchWhere', { table: this.activeTable })
            : t('studio.grid.tableEmpty', { table: this.activeTable })
        )
        this.updateStatus(
          t('studio.status.readyTable', { table: this.activeTable }),
          formatGridStatusMetrics(this.totalRows, this.currentColCount, {
            stagedCount: this.dataGrid?.getStagedCount?.() ?? 0,
            truncated: this.currentMetricsTruncated,
          })
        )
      } else {
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = t('studio.grid.selectTable')
        }
        if (this.gridPageInfoEl) {
          this.gridPageInfoEl.textContent = t('studio.grid.pageOne')
        }
        if (this.activeConnectionId && this.schemaObjects.length === 0) {
          this.dataGrid?.setEmptyMessage(
            this.selectedSchema
              ? t('studio.grid.noObjectsSchema', { schema: this.selectedSchema })
              : t('studio.grid.noObjectsConn')
          )
          this.updateStatus(t('studio.status.connectedNoTables'), t('studio.result.zeroRows'))
        } else {
          if (!this.activeConnectionId) {
            this.dataGrid?.setEmptyMessage(t('studio.grid.selectConnToBrowse'))
          }
          this.updateStatus(t('studio.status.ready'), formatGridStatusMetrics(0, 0))
        }
      }
    }
    if (this.activeResultBannerState) {
      this.syncQueryBannerForViewMode()
    }
  }

  private refreshCachedQueryResultsLocale(): void {
    for (const tab of this.consoleTabs.getTabs()) {
      if (tab.lastResult && tab.resultStates) {
        tab.resultStates = refreshResultStatesLocale(
          tab.lastResult,
          tab.resultStates,
          tab.executedSql || '',
          tab.lastResultMode ?? 'query'
        )
      }
    }
    if (!this.isShowingSqlResult || !this.activeQueryResult) {
      this.renderResultSetsBar()
      return
    }
    const activeTab = this.consoleTabs.getActiveTab()
    const sets = getEffectiveResultSets(this.activeQueryResult, activeTab.executedSql || '')
    const rs = sets[this.activeResultSetIndex]
    const rsState = activeTab.resultStates?.[this.activeResultSetIndex]
    if (
      rsState?.banner &&
      this.activeResultBannerState &&
      this.activeResultBannerState.source !== 'schema' &&
      this.activeResultBannerState.source !== 'connection' &&
      this.activeResultBannerState.source !== 'tls'
    ) {
      this.activeResultBannerState = { ...rsState.banner }
    }
    const isSameConnection = Boolean(
      this.activeConnectionId && activeTab.executedConnectionId === this.activeConnectionId
    )
    if (this.gridSubbarTitleEl && !this.editableSqlTarget && rs) {
      if (!isSameConnection && !rsState?.banner?.isExplain && !rs.isError && activeTab.executedConnectionId) {
        this.gridSubbarTitleEl.textContent =
          sets.length > 1
            ? t('studio.result.readOnlyTab', { index: this.activeResultSetIndex + 1 })
            : t('studio.result.readOnlyAnotherConn')
      } else if (rsState?.gridSubbarTitle) {
        this.gridSubbarTitleEl.textContent = rsState.gridSubbarTitle
      }
    }
    if (this.gridPageInfoEl && rsState?.gridPageInfo) {
      this.gridPageInfoEl.textContent = rsState.gridPageInfo
    }
    if (rsState?.emptyMessage) {
      this.dataGrid?.setEmptyMessage(rsState.emptyMessage)
    }
    if (this.statusMetricsEl && !this.editableSqlTarget && rs) {
      this.setStatusMetrics(
        formatGridStatusMetrics(
          rs.isError ? 0 : rs.isSelect ? this.totalRows : (rs.affectedRows ?? 0),
          this.currentColCount,
          {
            stagedCount: this.editableSqlTarget ? (this.dataGrid?.getStagedCount?.() ?? 0) : 0,
            truncated: this.currentMetricsTruncated,
            unit: !rs.isError && !rs.isSelect ? 'affected' : 'row',
          }
        )
      )
    }
    this.renderResultSetsBar()
  }

  private getActiveConnection(): ConnectionProfile | undefined {
    if (!this.activeConnectionId) return undefined
    return this.connections.find((c) => c.id === this.activeConnectionId)
  }

  private isActiveConnectionReadOnly(): boolean {
    return Boolean(this.getActiveConnection()?.readOnly)
  }

  private updateConsoleCapabilityButtons(): void {
    const conn = this.getActiveConnection()
    const caps = conn
      ? getDriverCapabilities(conn.driver, { readOnly: Boolean(conn.readOnly) })
      : null
    const isRunning =
      this.activeQueryId !== null && !this.cancelledQueryIds.has(this.activeQueryId)
    if (this.explainBtn) {
      this.explainBtn.disabled = !conn || !caps?.canExplain || isRunning
      if (!conn) {
        this.explainBtn.title = t('studio.tx.noActiveConnReason')
      } else if (!caps?.canExplain) {
        this.explainBtn.title = t('studio.cap.explainUnsupported')
      } else {
        this.explainBtn.title = t('studio.cap.explainTitle')
      }
    }
    if (this.formatSqlBtn) {
      this.formatSqlBtn.disabled = !conn || !caps?.canFormatSql
      if (!conn) {
        this.formatSqlBtn.title = t('studio.tx.noActiveConnReason')
      } else if (!caps?.canFormatSql) {
        this.formatSqlBtn.title = t('studio.cap.formatUnsupported')
      } else {
        this.formatSqlBtn.title = t('studio.toolbar.formatSqlTitle')
      }
    }
  }

  private applyActiveConnectionPresentation(conn?: ConnectionProfile): void {
    const driver: DatabaseDriverType = isKnownConnectionDriver(conn?.driver)
      ? conn.driver
      : 'sqlite'

    if (this.connLogoEl) {
      this.connLogoEl.innerHTML = ''
      this.connLogoEl.appendChild(createDbLogoSvg(driver))
      this.connLogoEl.title = driver.toUpperCase()
    }

    if (this.envPillEl) {
      this.envPillEl.textContent = ''
      this.envPillEl.className = 'datanoa-env-pill'
      this.envPillEl.style.display = 'none'
      this.envPillEl.hidden = true
    }

    if (this.roBadgeEl) {
      this.roBadgeEl.style.display = 'none'
      this.roBadgeEl.hidden = true
    }

    if (this.editConnBtn) {
      this.editConnBtn.disabled = !conn
    }

    if (this.cautionStripEl) {
      let cautionKind: 'prod-ro' | 'prod' | 'ro' | null = null
      let cautionClass = 'datanoa-caution-strip'
      let cautionText = ''
      if (conn?.readOnly && conn?.colorTag === 'prod') {
        cautionKind = 'prod-ro'
        cautionClass = 'datanoa-caution-strip prod'
        cautionText = t('studio.caution.prodReadOnly')
      } else if (conn?.colorTag === 'prod') {
        cautionKind = 'prod'
        cautionClass = 'datanoa-caution-strip prod'
        cautionText = t('studio.caution.prod')
      } else if (conn?.readOnly) {
        cautionKind = 'ro'
        cautionClass = 'datanoa-caution-strip'
        cautionText = t('studio.caution.readOnly')
      }

      const cautionKey = conn && cautionKind ? `${conn.id}:${cautionKind}` : null
      this.activeCautionKey = cautionKey

      if (!cautionKey) {
        this.cautionStripEl.style.display = 'none'
      } else {
        this.cautionStripEl.className = cautionClass
        if (this.cautionStripTextEl) {
          this.cautionStripTextEl.textContent = cautionText
        }
        this.cautionStripEl.style.display =
          this.dismissedCautionKey === cautionKey ? 'none' : 'flex'
      }
    }

    this.sqlConsole?.setDialect(driver as SqlDialectType)
    this.schemaInspector?.setDialect(driver)
    this.schemaInspector?.setReadOnly(Boolean(conn?.readOnly))
    const caps = conn
      ? getDriverCapabilities(driver, { readOnly: Boolean(conn.readOnly) })
      : null
    const canCreateTable = Boolean(conn && caps?.canCreateObject)
    const newTableTitle = !conn
      ? t('studio.tx.noActiveConnReason')
      : conn.readOnly
        ? t('studio.cap.readOnlyConnection')
        : !caps?.supportsCreateObject
          ? t('studio.cap.createObjectUnsupported')
          : t('studio.sidebar.newTableTitle')
    if (this.newTableBtn) {
      this.newTableBtn.disabled = !canCreateTable
      this.newTableBtn.title = newTableTitle
    }
    if (this.topbarNewTableBtn) {
      this.topbarNewTableBtn.disabled = !canCreateTable
      this.topbarNewTableBtn.title = newTableTitle
    }
    this.updateSchemaSwitcherDisplay()
    this.updateConsoleCapabilityButtons()
    this.updateExportDdlBtnState()
    if (this.dataGrid) {
      this.dataGrid.setContextMeta(
        this.activeTable || 'table_name',
        driver,
        this.activeConnectionId || '',
        this.activeSchema || ''
      )
    }
    this.updateExportDropdownOptions()
    this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
  }

  private isActiveObjectTable(): boolean {
    if (!this.activeTable) return false
    const match = this.schemaObjects.find(
      (obj) =>
        obj.name === this.activeTable &&
        (!this.activeSchema || !obj.schema || obj.schema === this.activeSchema)
    )
    if (match) {
      return match.kind === 'table'
    }
    return true
  }

  private updateStagedActionButtons(stagedCount: number): void {
    const conn = this.getActiveConnection()
    const isReadOnly = this.isActiveConnectionReadOnly()
    const activeKind =
      this.findActiveSchemaObject()?.kind || (this.isActiveObjectTable() ? 'table' : 'view')
    const connCaps = conn ? getDriverCapabilities(conn.driver, { readOnly: isReadOnly }) : null
    const objCaps = conn
      ? getDriverCapabilities(conn.driver, { readOnly: isReadOnly, objectKind: activeKind })
      : null
    const readOnlyTitle = t('studio.cap.readOnlyConnection')
    const gridEditUnsupportedTitle = t('studio.cap.gridEditUnsupported')
    const canEdit =
      this.currentCanEdit &&
      Boolean(connCaps?.canEditGrid) &&
      !isReadOnly &&
      !this.isSubmittingChanges &&
      (!this.isShowingSqlResult || this.editableSqlTarget !== null)
    const canImport = Boolean(
      !this.isShowingSqlResult &&
        this.activeConnectionId &&
        this.isActiveObjectTable() &&
        conn &&
        objCaps?.canImport &&
        !this.isSubmittingChanges
    )
    const gridMutationDisabledTitle = !conn
      ? t('studio.tx.noActiveConnReason')
      : isReadOnly
        ? readOnlyTitle
        : !connCaps?.supportsGridEdit
          ? gridEditUnsupportedTitle
          : null
    if (this.addRowBtn) {
      this.addRowBtn.disabled = !canEdit
      this.addRowBtn.title = gridMutationDisabledTitle || t('studio.toolbar.addRow')
    }
    if (this.cloneRowBtn) {
      this.cloneRowBtn.disabled = !canEdit
      this.cloneRowBtn.title = gridMutationDisabledTitle || t('studio.toolbar.clone')
    }
    if (this.delRowBtn) {
      this.delRowBtn.disabled = !canEdit
      if (gridMutationDisabledTitle) {
        this.delRowBtn.title = gridMutationDisabledTitle
      } else {
        const rowCount = this.lastSelectionSummary?.rowCount ?? 0
        this.delRowBtn.title =
          rowCount > 1
            ? t('studio.grid.delRowMulti', { count: rowCount })
            : t('studio.grid.delRowSingle')
      }
    }
    if (this.importDataBtn) {
      this.importDataBtn.disabled = !canImport
      this.importDataBtn.title = !conn
        ? t('studio.tx.noActiveConnReason')
        : isReadOnly
          ? readOnlyTitle
          : !objCaps?.supportsImport
            ? t('studio.cap.importUnsupported')
            : t('studio.toolbar.importTitle')
    }
    if (this.editTableBtn) {
      const canEditTableStruct = Boolean(
        !this.isShowingSqlResult &&
          this.activeConnectionId &&
          this.activeTable &&
          this.isActiveObjectTable() &&
          conn &&
          objCaps?.canEditStructure
      )
      this.editTableBtn.disabled = !canEditTableStruct
      this.editTableBtn.title =
        !this.isActiveObjectTable() && this.activeTable
          ? t('studio.toolbar.editTableViewTitle')
          : conn && isReadOnly
            ? readOnlyTitle
            : conn && !objCaps?.supportsStructureEdit
              ? t('studio.cap.structureEditUnsupported')
              : t('studio.toolbar.editTableTitle')
    }
    if (this.batchModeBtn) {
      const canUseBatchMode = Boolean(conn && connCaps?.canEditGrid)
      this.batchModeBtn.disabled = !canUseBatchMode
      this.batchModeBtn.title = gridMutationDisabledTitle || t('studio.tx.modeToggleTitle')
    }
    const chunkedStagedBlocked = this.hasChunkedStagedBlock()
    if (this.submitBtn && !this.isSubmittingChanges) {
      const submitLabel = t('studio.toolbar.submitBtn', { count: stagedCount })
      setGridRailButtonLabel(this.submitBtn, submitLabel)
      this.submitBtn.title = submitLabel
      this.submitBtn.setAttribute('aria-label', submitLabel)
      this.submitBtn.disabled = stagedCount === 0 || !canEdit || chunkedStagedBlocked
      this.submitBtn.classList.toggle('has-staged', stagedCount > 0 && canEdit && !chunkedStagedBlocked)
    }
    if (this.dmlApplyBtn && !this.isSubmittingChanges) {
      this.dmlApplyBtn.disabled = stagedCount === 0 || !canEdit || chunkedStagedBlocked
    }
    if (this.revertBtn) this.revertBtn.disabled = stagedCount === 0 || this.isSubmittingChanges
    if (this.dmlPreviewBtn && !this.isPreviewingDml) {
      this.dmlPreviewBtn.disabled = stagedCount === 0 || !canEdit || chunkedStagedBlocked
      this.dmlPreviewBtn.classList.toggle('active', stagedCount > 0 && canEdit && !chunkedStagedBlocked)
    }
    if (
      this.statusMetricsEl &&
      ((this.isShowingSqlResult && this.editableSqlTarget) ||
        (!this.isShowingSqlResult && this.activeTable))
    ) {
      this.setStatusMetrics(
        formatGridStatusMetrics(
          this.totalRows,
          this.currentColCount,
          { stagedCount, truncated: this.currentMetricsTruncated }
        )
      )
    }
    this.syncGridViewRailStates()
  }

  private updatePaginationButtons(): void {
    const hasMore = this.currentPage * this.pageSize < this.totalRows
    const blocked = this.isTableLoading || this.isShowingSqlResult || !this.activeTable
    if (this.prevBtn) {
      this.prevBtn.disabled = blocked || this.currentPage <= 1
    }
    if (this.nextBtn) {
      this.nextBtn.disabled = blocked || !hasMore
    }
  }

  private async handleRefreshAction(): Promise<void> {
    if (this.isRefreshingSchema) return
    this.isRefreshingSchema = true
    setButtonLoading(this.refreshBtn, true, t('studio.conn.refreshing'))
    try {
      await this.refreshConnections({ skipAutoIntrospect: true })
      if (this.activeConnectionId) {
        this.restoredPageOnBoot = this.currentPage
        await this.introspectSchema(this.activeConnectionId, true, true)
      }
    } finally {
      this.isRefreshingSchema = false
      setButtonLoading(this.refreshBtn, false)
    }
  }

  public async refreshConnections(options?: {
    bypassReorderGuard?: boolean
    skipAutoIntrospect?: boolean
  }): Promise<void> {
    if (this.isDestroyed || typeof window === 'undefined' || !window.orca?.plugin?.request) return
    const seq = ++this.connectionsSeq
    const needsBootSnap = !this.hasRestoredBootState
    try {
      const [conns, folderOrderRes, workerSnap] = await Promise.all([
        this.requestPlugin<ConnectionProfile[]>('connections.list'),
        this.requestPlugin<{ folderOrder?: string[] }>('folders.order.get').catch(() => null),
        needsBootSnap
          ? this.requestPlugin<{
              viewState?: StudioPersistedViewState | null
              dataCache?: StudioWarmCacheSnapshot | null
              updatedAt?: number
            }>('ui.getSessionSnapshot', {
              surface: 'studio',
              ...(this.getSessionScopeKey() ? { scopeKey: this.getSessionScopeKey() } : {}),
            }).catch(() => null)
          : Promise.resolve(null),
      ])
      if (seq !== this.connectionsSeq || this.isDestroyed) return
      if (!options?.bypassReorderGuard && this.pendingReorderCount > 0) {
        this.refreshConnectionsAfterReorder = true
        return
      }
      const hasPinnedConn = (conns || []).some((c) => Boolean((c.workspaceScope || '').trim()))
      if (needsBootSnap && hasPinnedConn && !this.currentWorkspaceScope && this.workspaceContextPromise) {
        try {
          await Promise.race([
            this.workspaceContextPromise,
            new Promise<void>((resolve) => setTimeout(resolve, 80)),
          ])
        } catch {
          // Ignore workspace context read errors during boot
        }
        if (seq !== this.connectionsSeq || this.isDestroyed) return
      }
      const prevActiveConnJson = this.activeConnectionId
        ? JSON.stringify(this.connections.find((c) => c.id === this.activeConnectionId) ?? null)
        : ''
      const prevConnectionsSig = JSON.stringify(this.connections)
      this.connections = conns || []
      const connsChanged = prevConnectionsSig !== JSON.stringify(this.connections)
      const nextActiveConnJson = this.activeConnectionId
        ? JSON.stringify(this.connections.find((c) => c.id === this.activeConnectionId) ?? null)
        : ''
      if (
        !needsBootSnap &&
        this.activeConnectionId &&
        prevActiveConnJson &&
        nextActiveConnJson &&
        prevActiveConnJson !== nextActiveConnJson
      ) {
        // Worker closes the cached DB session on connection.save; reset loaded flag so next introspection reconnects cleanly.
        this.hasLoadedActiveConnection = false
      }
      const liveConnIds = new Set(this.connections.map((c) => c.id))
      let prunedStale = this.pruneStaleConnectionCaches(liveConnIds)
      const prevFolderOrderSig = JSON.stringify(this.folderOrder)
      if (folderOrderRes && Array.isArray(folderOrderRes.folderOrder)) {
        this.folderOrder = normalizeFolderOrder(folderOrderRes.folderOrder)
      }
      const folderOrderChanged = prevFolderOrderSig !== JSON.stringify(this.folderOrder)
      if (needsBootSnap) {
        this.hasRestoredBootState = true
        const hasLocalState = Boolean(this.readLocalStudioViewState())
        let restoredFromWorker = false
        if (!this.appliedBootIntent && workerSnap?.dataCache && typeof workerSnap.dataCache === 'object') {
          const workerUpdatedAt =
            (typeof workerSnap.dataCache.updatedAt === 'number' && workerSnap.dataCache.updatedAt) ||
            (typeof workerSnap.updatedAt === 'number' && workerSnap.updatedAt) ||
            0
          if (!this.hasWarmBootHydrated || workerUpdatedAt > this.warmBootUpdatedAt) {
            this.pendingBootDataCache = {
              ...workerSnap.dataCache,
              updatedAt: workerUpdatedAt,
            }
          }
        }
        if (
          workerSnap?.viewState &&
          typeof workerSnap.viewState === 'object'
        ) {
          const workerViewUpdatedAt =
            typeof workerSnap.viewState.updatedAt === 'number' &&
            Number.isFinite(workerSnap.viewState.updatedAt)
              ? workerSnap.viewState.updatedAt
              : typeof workerSnap.updatedAt === 'number' && Number.isFinite(workerSnap.updatedAt)
                ? workerSnap.updatedAt
                : 0
          if (!this.appliedBootIntent && (
            !hasLocalState ||
            (workerViewUpdatedAt > this.restoredViewStateUpdatedAt && !this.hasUserInteraction)
          )) {
            this.applyRestoredStudioViewState(workerSnap.viewState, {
              forceOverwritePending: true,
            })
            restoredFromWorker = true
          } else if (!this.hasUserInteraction) {
            this.reconcileSelectedSchemasFromSnapshot(workerSnap.viewState, false)
          }
        }
        const hostStorageApi = window.orca?.storage
        if (!this.appliedBootIntent && !hasLocalState && !restoredFromWorker && typeof hostStorageApi?.get === 'function') {
          try {
            const hostSaved = (await this.scheduleHostCall(
              'host:storage.get',
              () => hostStorageApi.get(STUDIO_VIEW_STATE_STORAGE_KEY),
              { priority: 'foreground' }
            )) as StudioPersistedViewState | null
            if (seq !== this.connectionsSeq || this.isDestroyed) return
            if (!this.appliedBootIntent && hostSaved && typeof hostSaved === 'object') {
              this.applyRestoredStudioViewState(hostSaved, {
                forceOverwritePending: true,
              })
            }
          } catch {
            // Ignore host view state read errors
          }
        }
      }
      if (this.pendingBootIntentPromise) {
        const bootPromise = this.pendingBootIntentPromise
        try {
          await bootPromise
        } catch {
          // Ignore pending boot intent read errors
        }
        if (this.pendingBootIntentPromise === bootPromise) this.pendingBootIntentPromise = null
        if (seq !== this.connectionsSeq || this.isDestroyed) return
      }
      if (this.pendingInitialDocDecision) {
        const decision = this.pendingInitialDocDecision
        this.pendingInitialDocDecision = null
        const claimed = await decision.claimedPromise
        if (seq !== this.connectionsSeq || this.isDestroyed) return
        this.resolveInitialDocDecision(decision.docText, decision.navToken, claimed, decision.documentRevision)
      }
      const activeConnStorageApi = window.orca?.storage
      if (typeof activeConnStorageApi?.get === 'function') {
        if (
          !this.pendingDocConnectionId &&
          !this.activeConnectionId &&
          !this.storedActiveConnectionId
        ) {
          try {
            const stored = await this.scheduleHostCall(
              'host:storage.get',
              () => activeConnStorageApi.get(ACTIVE_CONNECTION_STORAGE_KEY),
              { priority: 'foreground' }
            )
            if (seq !== this.connectionsSeq || this.isDestroyed) return
            if (typeof stored === 'string' && stored.trim().length > 0) {
              this.storedActiveConnectionId = stored.trim()
            }
          } catch {
            // Ignore storage read errors in minimal test environments
          }
        }
      }
      if (seq !== this.connectionsSeq || this.isDestroyed) return
      if (this.pruneStaleConnectionCaches(liveConnIds)) {
        prunedStale = true
      }
      this.updateConnectionSelector(options?.skipAutoIntrospect)
      if (this.activeConnectionId && this.hasLoadedActiveConnection) {
        if (
          this.activeViewMode === 'inspector' &&
          this.activeTable &&
          !this.lastInspectorLoadedKey
        ) {
          void this.loadActiveTableSchema()
        }
        if (Object.keys(this.schemaMap).length === 0 && this.schemaObjects.length > 0) {
          const seededMap: Record<string, string[]> = {}
          for (const obj of this.schemaObjects) {
            seededMap[obj.name] = []
          }
          this.schemaMap = seededMap
          this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable || undefined)
        }
        if (!options?.skipAutoIntrospect || connsChanged || folderOrderChanged || prunedStale) {
          this.saveStudioDataCache()
        }
        if (prunedStale) {
          this.saveStudioViewState(true)
        }
      } else if (connsChanged || folderOrderChanged || prunedStale) {
        this.saveStudioDataCache()
        if (prunedStale) {
          this.saveStudioViewState(true)
        }
      }
    } catch {
      if (needsBootSnap && !this.isDestroyed) {
        this.hasRestoredBootState = true
        if (this.pendingInitialDocDecision) {
          const decision = this.pendingInitialDocDecision
          this.pendingInitialDocDecision = null
          try {
            const claimed = await decision.claimedPromise
            if (!this.isDestroyed) {
              this.resolveInitialDocDecision(decision.docText, decision.navToken, claimed, decision.documentRevision)
            }
          } catch {
            // Ignore doc decision errors
          }
        }
      }
      // Non-blocking in testing / offline environments
    }
  }

  private populateConnectionSelectDom(targetId: string | null): void {
    const connSel = this.connSelectEl
    if (!connSel) return

    connSel.innerHTML = ''
    const defaultOpt = document.createElement('option')
    defaultOpt.value = ''
    defaultOpt.textContent = t('studio.conn.selectPlaceholder')
    connSel.appendChild(defaultOpt)

    const scope = this.currentWorkspaceScope.trim()
    const buildOption = (conn: ConnectionProfile): HTMLOptionElement => {
      const opt = document.createElement('option')
      opt.value = conn.id
      const hasEnvTag = Boolean(conn.colorTag && conn.colorTag !== 'none')
      const envUpper = hasEnvTag && conn.colorTag ? conn.colorTag.toUpperCase() : ''
      const envSuffix = envUpper ? ` [${envUpper}]` : ''
      const roSuffix = conn.readOnly ? ' [RO]' : '' // i18n-ignore: compact selector badge
      const sshSuffix = conn.sshEnabled ? ' [SSH]' : '' // i18n-ignore: compact selector badge
      const folderTrimmed = (conn.folder || '').trim()
      const connScope = (conn.workspaceScope || '').trim()
      const isCurrentScope = Boolean(connScope && (connScope === scope || connScope === this.currentWorkspaceScopeAlias))
      const tlsLabel =
        conn.sslCertPath || conn.sslKeyPath
          ? 'mTLS' // i18n-ignore: protocol acronym
          : conn.sslCaPath ||
              (conn.sslMode && conn.sslMode !== 'auto' && conn.sslMode !== 'disable') ||
              (conn.ssl && conn.sslMode !== 'disable')
            ? 'TLS' // i18n-ignore: protocol acronym
            : ''
      const mtlsSuffix = tlsLabel ? ` [${tlsLabel}]` : ''
      const badges: CollapsibleSelectBadge[] = []
      if (conn.driver) {
        badges.push({ text: String(conn.driver).toUpperCase(), tone: 'neutral' })
      }
      if (tlsLabel) {
        badges.push({ text: tlsLabel, tone: 'info' })
      }
      if (conn.sshEnabled) {
        badges.push({ text: 'SSH', tone: 'neutral' }) // i18n-ignore: protocol acronym
      }
      if (conn.readOnly) {
        badges.push({ text: 'RO', tone: 'warn' }) // i18n-ignore: compact selector badge
      }
      if (conn.colorTag === 'dev' || conn.colorTag === 'staging' || conn.colorTag === 'prod') {
        badges.push({ text: conn.colorTag.toUpperCase(), tone: conn.colorTag })
      }
      opt.textContent = `${conn.name} (${conn.driver})${envSuffix}${roSuffix}${sshSuffix}${mtlsSuffix}`
      if (opt.dataset) {
        opt.dataset.driver = conn.driver
        opt.dataset.displayName = conn.name
        opt.dataset.badges = JSON.stringify(badges)
        if (isCurrentScope) opt.dataset.isCurrent = '1'
        const sub =
          conn.filePath ||
          (conn.host ? `${conn.host}:${conn.port || ''}/${conn.database || ''}` : conn.database || '')
        const engineMetaLabel = getStudioEngineMeta(conn.driver).label
        const searchTokens = [
          conn.name,
          conn.driver,
          engineMetaLabel,
          ...badges.map((b) => b.text),
          conn.readOnly ? `${t('studio.conn.roBadgeTitle')} readonly read-only` : '',
          folderTrimmed,
          isCurrentScope ? t('studio.select.currentWorkspace') : '',
          sub,
        ].filter((tok) => tok.length > 0)
        opt.dataset.searchText = searchTokens.join(' ')
        opt.dataset.fullTitle = `${opt.textContent}${folderTrimmed ? t('studio.conn.tooltipFolderPart', { folder: folderTrimmed }) : ''}${isCurrentScope ? t('studio.conn.tooltipWorkspacePart') : ''}${sub ? ` — ${sub}` : ''}`
      }
      if (conn.id === (targetId || '')) opt.selected = true
      return opt
    }

    const { grouped, groups } = groupConnectionsForSelector(
      this.connections,
      this.currentWorkspaceScope,
      this.folderOrder,
      this.currentWorkspaceScopeAlias
    )
    if (!grouped) {
      this.connections.forEach((conn) => connSel.appendChild(buildOption(conn)))
    } else {
      for (const grp of groups) {
        const group = document.createElement('optgroup')
        group.label = grp.label
        group.setAttribute('label', grp.label)
        if (group.dataset) {
          if (grp.kind === 'folder') {
            group.dataset.folderKey = grp.label
            group.dataset.folderOrderKey = grp.label
            group.dataset.sectionKey = `folder:${grp.label}`
            group.dataset.reorderableFolder = '1'
            group.dataset.reorderableItems = '1'
          } else if (grp.kind === 'ungrouped') {
            group.dataset.folderKey = ''
            group.dataset.folderOrderKey = UNGROUPED_FOLDER_ORDER_KEY
            group.dataset.sectionKey = `builtin:${UNGROUPED_FOLDER_ORDER_KEY}`
            group.dataset.reorderableFolder = '1'
            group.dataset.reorderableItems = '1'
          } else {
            group.dataset.folderKey = ''
            group.dataset.sectionKey = `builtin:${grp.kind}`
            group.dataset.reorderableFolder = '0'
            group.dataset.reorderableItems = '0'
          }
        }
        grp.items.forEach((conn) => group.appendChild(buildOption(conn)))
        connSel.appendChild(group)
      }
    }

    connSel.value = targetId || ''
    enhanceStudioCollapsibleSelect(connSel, {
      tooltipPrefix: t('studio.conn.activeTitle'),
      searchPlaceholder: t('studio.conn.searchPlaceholder'),
      reorderConnections: true,
      reorderFolders: true,
      onReorderConnections: (folderKey, orderedIds) =>
        this.reorderStudioConnections(folderKey, orderedIds),
      onReorderFolders: (orderedFolders) => this.reorderStudioFolders(orderedFolders),
      onOpen: () => {
        void this.refreshConnections()
      },
    })
  }

  private reorderStudioConnections(
    folderKey: string,
    orderedIds: string[]
  ): Promise<{ ok: boolean; changed: boolean }> {
    if (this.isDestroyed) return Promise.resolve({ ok: false, changed: false })
    const plan = reorderConnectionsWithinFolder(this.connections, folderKey, orderedIds)
    if (!plan.ok || !plan.changed) {
      return Promise.resolve({ ok: plan.ok, changed: false })
    }

    const mySeq = ++this.reorderSeq
    const myConnSeq = ++this.connReorderSeq
    this.pendingReorderCount++
    const orderedSnapshot = orderedIds.slice()
    this.connections = plan.connections
    this.populateConnectionSelectDom(this.activeConnectionId)
    this.saveStudioDataCache()

    const runPersist = async (): Promise<{ ok: boolean; changed: boolean }> => {
      if (this.isDestroyed) {
        this.pendingReorderCount = Math.max(0, this.pendingReorderCount - 1)
        if (this.pendingReorderCount === 0) {
          this.expectedSelfChangedEvents = 0
          this.consumedSelfChangedEvents = 0
          this.refreshConnectionsAfterReorder = false
        }
        return { ok: false, changed: false }
      }
      const consumedBefore = this.consumedSelfChangedEvents
      this.expectedSelfChangedEvents++
      try {
        const res = await this.requestPlugin<{
          ok?: boolean
          changed?: boolean
          connections?: ConnectionProfile[]
        }>('connections.reorder', {
          folder: plan.folder,
          orderedIds: orderedSnapshot,
        })
        if (!res?.changed) {
          if (this.expectedSelfChangedEvents > 0) {
            this.expectedSelfChangedEvents--
          } else if (this.consumedSelfChangedEvents > consumedBefore) {
            this.refreshConnectionsAfterReorder = true
          }
        }
        if (myConnSeq === this.connReorderSeq && !this.isDestroyed && Array.isArray(res?.connections)) {
          const prevSig = JSON.stringify(this.connections)
          this.connections = res.connections
          if (prevSig !== JSON.stringify(this.connections)) {
            this.populateConnectionSelectDom(this.activeConnectionId)
            this.saveStudioDataCache()
          }
        }
        return { ok: true, changed: Boolean(res?.changed) }
      } catch (err) {
        if (this.expectedSelfChangedEvents > 0) {
          this.expectedSelfChangedEvents--
        } else if (this.consumedSelfChangedEvents > consumedBefore) {
          this.refreshConnectionsAfterReorder = true
        }
        const detail = err instanceof Error ? err.message : String(err)
        if (!this.isDestroyed) {
          this.showQueryBanner('error', t('studio.conn.reorderFailed'), detail)
        }
        if (mySeq === this.reorderSeq && !this.isDestroyed) {
          await this.refreshConnections({ bypassReorderGuard: true })
        } else if (!this.isDestroyed) {
          this.refreshConnectionsAfterReorder = true
        }
        return { ok: false, changed: false }
      } finally {
        this.pendingReorderCount = Math.max(0, this.pendingReorderCount - 1)
        if (this.pendingReorderCount === 0) {
          this.expectedSelfChangedEvents = 0
          this.consumedSelfChangedEvents = 0
          if (this.refreshConnectionsAfterReorder && !this.isDestroyed) {
            this.refreshConnectionsAfterReorder = false
            void this.refreshConnections()
          }
        }
      }
    }

    const task = this.reorderQueueChain.then(runPersist)
    this.reorderQueueChain = task.then(
      () => undefined,
      () => undefined
    )
    return task
  }

  private reorderStudioFolders(
    orderedFolders: string[]
  ): Promise<{ ok: boolean; changed: boolean }> {
    if (this.isDestroyed) return Promise.resolve({ ok: false, changed: false })
    const currentFolderNames = getConnectionFolderOrderKeys(this.connections)
    const plan = reconcileFolderOrder(this.folderOrder, orderedFolders, currentFolderNames)
    if (!plan.ok || !plan.changed) {
      return Promise.resolve({ ok: plan.ok, changed: false })
    }

    const mySeq = ++this.reorderSeq
    const myFolderSeq = ++this.folderReorderSeq
    this.pendingReorderCount++
    const orderedSnapshot = orderedFolders.slice()
    this.folderOrder = plan.folderOrder
    this.populateConnectionSelectDom(this.activeConnectionId)
    this.saveStudioDataCache()

    const runPersist = async (): Promise<{ ok: boolean; changed: boolean }> => {
      if (this.isDestroyed) {
        this.pendingReorderCount = Math.max(0, this.pendingReorderCount - 1)
        if (this.pendingReorderCount === 0) {
          this.expectedSelfChangedEvents = 0
          this.consumedSelfChangedEvents = 0
          this.refreshConnectionsAfterReorder = false
        }
        return { ok: false, changed: false }
      }
      const consumedBefore = this.consumedSelfChangedEvents
      this.expectedSelfChangedEvents++
      try {
        const res = await this.requestPlugin<{
          ok?: boolean
          changed?: boolean
          folderOrder?: string[]
        }>('folders.reorder', {
          orderedFolders: orderedSnapshot,
        })
        if (!res?.changed) {
          if (this.expectedSelfChangedEvents > 0) {
            this.expectedSelfChangedEvents--
          } else if (this.consumedSelfChangedEvents > consumedBefore) {
            this.refreshConnectionsAfterReorder = true
          }
        }
        if (myFolderSeq === this.folderReorderSeq && !this.isDestroyed && Array.isArray(res?.folderOrder)) {
          const nextOrder = normalizeFolderOrder(res.folderOrder)
          if (JSON.stringify(this.folderOrder) !== JSON.stringify(nextOrder)) {
            this.folderOrder = nextOrder
            this.populateConnectionSelectDom(this.activeConnectionId)
            this.saveStudioDataCache()
          }
        }
        return { ok: true, changed: Boolean(res?.changed) }
      } catch (err) {
        if (this.expectedSelfChangedEvents > 0) {
          this.expectedSelfChangedEvents--
        } else if (this.consumedSelfChangedEvents > consumedBefore) {
          this.refreshConnectionsAfterReorder = true
        }
        const detail = err instanceof Error ? err.message : String(err)
        if (!this.isDestroyed) {
          this.showQueryBanner('error', t('studio.conn.folderOrderFailed'), detail)
        }
        if (mySeq === this.reorderSeq && !this.isDestroyed) {
          await this.refreshConnections({ bypassReorderGuard: true })
        } else if (!this.isDestroyed) {
          this.refreshConnectionsAfterReorder = true
        }
        return { ok: false, changed: false }
      } finally {
        this.pendingReorderCount = Math.max(0, this.pendingReorderCount - 1)
        if (this.pendingReorderCount === 0) {
          this.expectedSelfChangedEvents = 0
          this.consumedSelfChangedEvents = 0
          if (this.refreshConnectionsAfterReorder && !this.isDestroyed) {
            this.refreshConnectionsAfterReorder = false
            void this.refreshConnections()
          }
        }
      }
    }

    const task = this.reorderQueueChain.then(runPersist)
    this.reorderQueueChain = task.then(
      () => undefined,
      () => undefined
    )
    return task
  }

  private findPinnedConnectionForCurrentWorkspace(): ConnectionProfile | undefined {
    const scope = this.currentWorkspaceScope.trim()
    const alias = this.currentWorkspaceScopeAlias.trim()
    if (!scope && !alias) return undefined
    return this.connections.find((conn) => {
      const connScope = (conn.workspaceScope || '').trim()
      if (!connScope) return false
      return (Boolean(scope) && connScope === scope) || (Boolean(alias) && connScope === alias)
    })
  }

  private reconcileWorkspacePinnedConnection(): void {
    if (this.isStrictConnectionBoundTab()) {
      this.updateConnectionSelector()
      return
    }
    const pinned =
      !this.hasUserInteraction && !this.pendingDocConnectionId && !this.appliedBootIntent
        ? this.findPinnedConnectionForCurrentWorkspace()
        : undefined
    if (pinned && pinned.id !== this.activeConnectionId) {
      this.populateConnectionSelectDom(pinned.id)
      syncStudioSelectTooltip(this.schemaSelectEl, t('studio.sidebar.activeSchema'))
      syncStudioSelectTooltip(this.topbarSchemaSelectEl, t('studio.sidebar.activeSchema'))
      syncStudioSelectTooltip(this.pageSizeSelectEl, t('studio.grid.rowsPerPageAria'))
      syncStudioSelectTooltip(this.exportSelectEl, t('studio.export.tooltipLabel'))
      this.handleConnectionChanged(pinned.id, false)
      return
    }
    this.updateConnectionSelector()
  }

  private async refreshWorkspaceScopeAlias(contextId: string): Promise<void> {
    const cleanContextId = contextId.trim()
    if (!cleanContextId) return
    if (
      cleanContextId === this.inFlightWorkspaceScopeAliasContext ||
      cleanContextId === this.verifiedWorkspaceScopeAliasContext
    ) {
      return
    }
    const seq = ++this.workspaceScopeRefreshSeq
    const requestedScope = this.currentWorkspaceScope
    this.inFlightWorkspaceScopeAliasContext = cleanContextId
    try {
      const result = await this.requestPlugin<PluginRequests['workspace.listScopes']['output']>(
        'workspace.listScopes'
      ).catch(() => null)
      if (
        this.isDestroyed ||
        seq !== this.workspaceScopeRefreshSeq ||
        requestedScope !== this.currentWorkspaceScope ||
        result?.contextWorkspaceId !== cleanContextId ||
        !result.currentScopeVerified ||
        !result.currentScopeId
      ) {
        return
      }
      this.verifiedWorkspaceScopeAliasContext = cleanContextId
      const alias = result.currentScopeAlias || ''
      if (result.currentScopeId !== requestedScope && alias !== requestedScope) return
      if (result.currentScopeId === requestedScope && alias === this.currentWorkspaceScopeAlias) return
      this.currentWorkspaceScope = result.currentScopeId
      this.currentWorkspaceScopeAlias = alias
      if (this.connections.length && this.hasRestoredBootState) this.reconcileWorkspacePinnedConnection()
    } finally {
      if (this.inFlightWorkspaceScopeAliasContext === cleanContextId) {
        this.inFlightWorkspaceScopeAliasContext = ''
      }
    }
  }

  private updateConnectionSelector(skipAutoIntrospect = false): void {
    if (!this.connSelectEl) return

    let targetId: string | null = null
    const workspacePinned = this.findPinnedConnectionForCurrentWorkspace()
    if (this.isStrictConnectionBoundTab() && this.boundConnectionId) {
      if (this.connections.some((c) => c.id === this.boundConnectionId)) {
        targetId = this.boundConnectionId
      } else if (this.hasRestoredBootState) {
        if (!this.tabLifecycleBannerState) {
          this.enterTabLifecycleBanner({
            kind: 'deleted',
            message: t('studio.tab.deletedNotice'),
          })
        }
        targetId = null
      }
    } else if (
      this.pendingDocConnectionId &&
      this.connections.some((c) => c.id === this.pendingDocConnectionId)
    ) {
      targetId = this.pendingDocConnectionId
    } else if (
      this.activeConnectionId &&
      this.connections.some((c) => c.id === this.activeConnectionId)
    ) {
      targetId = this.activeConnectionId
    } else if (workspacePinned) {
      targetId = workspacePinned.id
    } else if (
      this.storedActiveConnectionId &&
      this.connections.some((c) => c.id === this.storedActiveConnectionId)
    ) {
      targetId = this.storedActiveConnectionId
    } else if (this.connections.length > 0) {
      targetId = this.connections[0].id
    }

    this.populateConnectionSelectDom(targetId)
    syncStudioSelectTooltip(this.schemaSelectEl, t('studio.sidebar.activeSchema'))
    syncStudioSelectTooltip(this.topbarSchemaSelectEl, t('studio.sidebar.activeSchema'))
    syncStudioSelectTooltip(this.pageSizeSelectEl, t('studio.grid.rowsPerPageAria'))
    syncStudioSelectTooltip(this.exportSelectEl, t('studio.export.tooltipLabel'))
    const preservePending = Boolean(
      this.pendingDocConnectionId && targetId === this.pendingDocConnectionId
    )
    this.handleConnectionChanged(targetId, preservePending, skipAutoIntrospect)
  }

  private handleConnectionChanged(
    connectionId: string | null,
    preservePendingTable = false,
    skipAutoIntrospect = false
  ): void {
    const prevConnId = this.activeConnectionId
    const changed = connectionId !== this.activeConnectionId
    if (changed) {
      this.dismissedCautionKey = null
      this.closeActiveModal()
      this.txToolbar.resetForConnectionSwitch(prevConnId)
      this.sqlConsole?.clearAiGhost()
      this.sqlConsole?.clearDbSyntaxError?.()
      this.clearAiFixPanel()
      this.schemaError = null
    }
    this.activeConnectionId = connectionId

    if (this.connSelectEl) {
      this.connSelectEl.value = connectionId || ''
      syncStudioSelectTooltip(this.connSelectEl, t('studio.conn.activeTitle'))
    }

    if (changed) {
      const isStrictBound =
        typeof this.isStrictConnectionBoundTab === 'function' && this.isStrictConnectionBoundTab()
      if (connectionId) {
        this.storedActiveConnectionId = connectionId
        const storageApi = typeof window !== 'undefined' ? window.orca?.storage : undefined
        if (!isStrictBound && typeof storageApi?.set === 'function') {
          try {
            if (typeof this.scheduleHostCall === 'function') {
              void this.scheduleHostCall(
                'host:storage.set',
                () => storageApi.set(ACTIVE_CONNECTION_STORAGE_KEY, connectionId),
                { priority: 'background' }
              ).catch(() => {})
            } else {
              void Promise.resolve(
                storageApi.set(ACTIVE_CONNECTION_STORAGE_KEY, connectionId)
              ).catch(() => {})
            }
          } catch {
            // Ignore storage write errors
          }
        }
        if (typeof this.registerLiveStudioTab === 'function') {
          void this.registerLiveStudioTab()
        }
      } else {
        this.storedActiveConnectionId = null
        if (!isStrictBound) {
          clearStoredActiveConnectionId(
            typeof this.scheduleHostCall === 'function'
              ? (method, fn, opts) => this.scheduleHostCall(method, fn, opts)
              : undefined
          )
        }
      }
    }

    const shouldResetState = changed || !connectionId
    if (shouldResetState) {
      this.releaseActiveChunkTransfer()
      this.introspectToken++
      this.gridViewSeq++
      this.tableLoadToken++
      this.schemaLoadToken++
      this.querySeq++
      this.isTableLoading = false
      this.isCancellingQuery = false
      this.cancelledQueryIds.clear()
      this.pendingConfirmedInlineAi = null
      setButtonLoading(this.runBtn, false)
      setButtonLoading(this.runAllBtn, false)
      setButtonLoading(this.explainBtn, false)
      this.setQueryRunningState(null)
      this.cancelClientSearchDebounce()
      this.closeSidebarContextMenu()
      this.closeTopbarPopover()
      this.hasLoadedActiveConnection = false
      this.activeTable = preservePendingTable ? this.pendingDocTable || this.activeTable : null
      this.activeSchema = preservePendingTable ? this.pendingDocSchema : undefined
      this.currentPage = preservePendingTable && this.restoredPageOnBoot ? this.restoredPageOnBoot : 1
      this.totalRows = 0
      this.loadedDataTableKey = null
      this.isShowingSqlResult = false
      this.activeQueryResult = null
      this.lastPageData = null
      this.activeResultSetIndex = 0
      this.editableSqlTarget = null
      this.hideResultSetsBar()
      this.renderExplainAiForActiveTab()
      this.currentCanEdit = false
      if (!preservePendingTable) {
        this.activeWhereClause = undefined
        this.activeOrderByClause = undefined
        if (this.whereInputEl) this.whereInputEl.value = ''
        if (this.orderByInputEl) this.orderByInputEl.value = ''
        if (this.clientSearchEl) this.clientSearchEl.value = ''
        this.dataGrid?.setClientFilter('')
      }
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
      this.hideQueryBanner()
      this.valueInspector.clearSelection()

      const matchingBootCache =
        connectionId &&
        this.pendingBootDataCache &&
        this.pendingBootDataCache.activeConnectionId === connectionId
          ? this.pendingBootDataCache
          : null

      const restoredSelectedSchema =
        (preservePendingTable ? this.pendingDocSchema : undefined) ||
        (connectionId ? this.selectedSchemaByConn[connectionId] : undefined) ||
        matchingBootCache?.selectedSchema ||
        undefined
      this.selectedSchema = restoredSelectedSchema
      if (preservePendingTable && this.pendingDocSchema) {
        this.activeSchema = this.pendingDocSchema
      } else if (restoredSelectedSchema) {
        this.activeSchema = restoredSelectedSchema
      }
      this.availableSchemas =
        connectionId && Array.isArray(this.availableSchemasByConn[connectionId])
          ? this.availableSchemasByConn[connectionId].slice()
          : Array.isArray(matchingBootCache?.availableSchemas)
            ? matchingBootCache.availableSchemas.filter((s) => typeof s === 'string' && s.length > 0)
            : []
      this.defaultSchema =
        (connectionId && this.defaultSchemaByConn[connectionId]) ||
        matchingBootCache?.defaultSchema ||
        undefined
      const cachedSchemaObjs = connectionId
        ? this.schemaObjectsByConnSchema.get(
            this.makeConnSchemaKey(connectionId, this.selectedSchema || this.defaultSchema)
          )
        : undefined
      this.schemaObjects = Array.isArray(cachedSchemaObjs)
        ? cachedSchemaObjs.slice()
        : Array.isArray(matchingBootCache?.schemaObjects) &&
            (!this.selectedSchema ||
              !matchingBootCache.selectedSchema ||
              matchingBootCache.selectedSchema === this.selectedSchema)
          ? matchingBootCache.schemaObjects
          : []
      this.schemaMap = {}
      this.activeObjectKind = matchingBootCache?.activeObjectKind ?? null
      this.activeReadOnlyObject = matchingBootCache?.activeReadOnlyObject ?? null
      if (
        changed &&
        (!this.pendingBootDataCache ||
          this.pendingBootDataCache.activeConnectionId !== connectionId)
      ) {
        this.saveStudioDataCache()
      }
      this.updateSchemaSwitcherDisplay()
      this.tableDetailsCache.clear()
      this.inFlightTableDetails.clear()
      this.inFlightIntrospect.clear()
      this.expandedSidebarObjects.clear()
      this.sidebarDetailsErrors.clear()
      this.lastInspectorLoadedKey = ''
      this.lastErLoadedKey = ''
      this.erDiagramView?.clear()
      this.currentPageRowCount = 0
      this.lastSelectionSummary = null
      this.updateSelectionStatusDisplay(null)
      this.sqlConsole?.updateSchema({}, '')
      if (connectionId && this.schemaObjects.length === 0 && !matchingBootCache) {
        this.isIntrospectingSchema = true
        this.renderSidebarSkeleton()
      } else {
        this.isIntrospectingSchema = false
        this.renderSidebarObjects()
      }
      this.dataGrid?.clearSortIndicator()
      this.dataGrid?.setForeignKeys([])
      const hydrateRes =
        matchingBootCache && connectionId
          ? this.tryHydratePendingBootCache(connectionId)
          : { loaded: false, hydratedGrid: false }
      if (!hydrateRes.hydratedGrid) {
        this.currentColCount = 0
        this.currentMetricsTruncated = false
        this.dataGrid?.setEmptyMessage(
          connectionId ? t('studio.grid.loadingSchema') : t('studio.grid.selectConnToBrowse')
        )
        this.dataGrid?.setData({
          columns: [],
          rows: [],
          totalRows: 0,
          page: 1,
          pageSize: this.pageSize,
          primaryKey: [],
          canEdit: false,
        })
        if (this.gridPageInfoEl) {
          this.gridPageInfoEl.textContent = t('studio.grid.pageOne')
        }
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = t('studio.grid.selectTable')
        }
        this.updateStatus(
          connectionId ? t('studio.grid.loadingSchema') : t('studio.status.ready'),
          formatGridStatusMetrics(0, 0)
        )
      }
      this.schemaInspector?.clear()
      this.updatePaginationButtons()
      this.updateExportDropdownOptions()
    }

    const conn = this.getActiveConnection()
    this.applyActiveConnectionPresentation(conn)
    if (!connectionId || !conn) {
      this.hasLoadedActiveConnection = false
      this.txToolbar.resetLocalStateAndRender()
      return
    }
    if (changed && this.isAiInlineReady()) {
      this.sqlConsole?.notifyAiAvailabilityChanged()
    }

    void this.refreshTransactionState(conn.id)

    if (!this.hasLoadedActiveConnection && !shouldResetState) {
      this.updateSchemaSwitcherDisplay()
      const hydrated =
        this.pendingBootDataCache && this.pendingBootDataCache.activeConnectionId === conn.id
          ? this.tryHydratePendingBootCache(conn.id).loaded
          : false
      if (!hydrated) {
        const targetCacheObjs = this.schemaObjectsByConnSchema.get(
          this.makeConnSchemaKey(conn.id, this.selectedSchema || this.defaultSchema)
        )
        if (targetCacheObjs) {
          this.schemaObjects = targetCacheObjs.slice()
          this.isIntrospectingSchema = false
          this.renderSidebarObjects()
        } else if (
          this.selectedSchema &&
          this.schemaObjects.some((o) => o.schema && o.schema !== this.selectedSchema)
        ) {
          this.schemaObjects = []
          this.isIntrospectingSchema = true
          this.renderSidebarSkeleton()
        }
      }
    }

    if (!this.hasLoadedActiveConnection) {
      this.hasLoadedActiveConnection = true
      this.pendingDocConnectionId = null
      this.pendingDocTable = null
      this.pendingDocSchema = undefined
      if (!skipAutoIntrospect) {
        void this.introspectSchema(conn.id)
      }
    }

    this.syncErDiagramIfActive()
  }

  private closeSidebarContextMenu(): void {
    if (this.sidebarContextMenuEl) {
      this.sidebarContextMenuEl.remove()
      this.sidebarContextMenuEl = null
    }
  }

  private updateSchemaSwitcherDisplay(): void {
    const selects = [this.schemaSelectEl, this.topbarSchemaSelectEl].filter(
      (sel): sel is HTMLSelectElement => sel !== null
    )
    const conn = this.getActiveConnection()
    const isSqlEngine = Boolean(conn && conn.driver !== 'redis')
    if (!isSqlEngine || this.availableSchemas.length === 0) {
      if (typeof document !== 'undefined') {
        const activeTrigger = document.activeElement
        if (
          activeTrigger instanceof HTMLElement &&
          selects.some((sel) => sel.nextElementSibling === activeTrigger)
        ) {
          closeActiveStudioCollapsibleDropdown()
        }
      }
      for (const sel of selects) {
        sel.textContent = ''
        syncStudioSelectTooltip(sel, t('studio.sidebar.activeSchema'))
      }
      if (this.schemaSelectEl) {
        this.schemaSelectEl.style.display = 'none'
        const trigger = this.schemaSelectEl.nextElementSibling as HTMLElement | null
        if (trigger?.classList.contains('datanoa-custom-select-trigger')) {
          trigger.style.display = 'none'
        }
      }
      if (this.topbarSchemaWrapEl) {
        this.topbarSchemaWrapEl.style.display = 'none'
      }
      return
    }
    const current =
      this.selectedSchema || this.defaultSchema || this.availableSchemas[0] || ''
    const resolved = this.availableSchemas.includes(current)
      ? current
      : this.availableSchemas[0] || ''
    for (const sel of selects) {
      sel.textContent = ''
      for (const schema of this.availableSchemas) {
        const opt = document.createElement('option')
        opt.value = schema
        opt.textContent = schema
        sel.appendChild(opt)
      }
      sel.value = resolved
      enhanceStudioCollapsibleSelect(sel, {
        popoverMinWidth: 220,
        popoverMaxHeight: 320,
      })
      syncStudioSelectTooltip(sel, t('studio.sidebar.activeSchema'))
    }
    if (this.schemaSelectEl) {
      this.schemaSelectEl.style.display = 'block'
      const trigger = this.schemaSelectEl.nextElementSibling as HTMLElement | null
      if (trigger?.classList.contains('datanoa-custom-select-trigger')) {
        trigger.style.display = ''
      }
    }
    if (this.topbarSchemaWrapEl) {
      this.topbarSchemaWrapEl.style.display = 'inline-flex'
    }
  }

  private handleSchemaSelectionChanged(source: 'sidebar' | 'topbar' = 'sidebar'): void {
    this.hasUserInteraction = true
    const triggerEl = source === 'topbar' ? this.topbarSchemaSelectEl : this.schemaSelectEl
    const mirrorEl = source === 'topbar' ? this.schemaSelectEl : this.topbarSchemaSelectEl
    const nextSchema = triggerEl?.value || undefined
    if (mirrorEl) {
      mirrorEl.value = nextSchema || ''
      syncStudioSelectTooltip(mirrorEl, t('studio.sidebar.activeSchema'))
    }
    syncStudioSelectTooltip(triggerEl, t('studio.sidebar.activeSchema'))
    this.closeTopbarPopover()
    if (
      nextSchema === this.selectedSchema &&
      this.hasLoadedActiveConnection &&
      !this.schemaError
    ) {
      return
    }
    this.selectedSchema = nextSchema
    this.activeSchema = nextSchema
    if (this.activeConnectionId && nextSchema) {
      this.recordSelectedSchema(this.activeConnectionId, nextSchema, true)
    }
    this.pendingDocSchema = undefined
    this.pendingDocTable = null
    this.pendingBootDataCache = null
    this.activeTable = null
    this.activeObjectKind = null
    this.activeReadOnlyObject = null
    this.isShowingSqlResult = false
    this.activeQueryResult = null
    this.lastPageData = null
    this.activeWhereClause = undefined
    this.activeOrderByClause = undefined
    if (this.whereInputEl) this.whereInputEl.value = ''
    if (this.orderByInputEl) this.orderByInputEl.value = ''
    this.dataGrid?.clearSortIndicator()
    this.dataGrid?.clearClientColumnFilters()
    this.lastInspectorLoadedKey = ''
    this.lastErLoadedKey = ''
    this.tableLoadToken++
    this.schemaLoadToken++
    if (this.shouldSyncMetadataHeaders()) {
      if (nextSchema) {
        this.updateMetadataHeader('schema', nextSchema)
      }
      this.removeMetadataHeader('table')
    }
    if (this.activeConnectionId) {
      const cachedObjs = this.schemaObjectsByConnSchema.get(
        this.makeConnSchemaKey(this.activeConnectionId, nextSchema)
      )
      if (cachedObjs) {
        this.schemaObjects = cachedObjs
        this.isIntrospectingSchema = false
        this.renderSidebarObjects()
      }
    }
    this.saveStudioViewState(true)
    this.saveStudioDataCache()
    if (this.activeConnectionId) {
      void this.introspectSchema(this.activeConnectionId)
      this.syncErDiagramIfActive()
    }
  }

  private updateExportDdlBtnState(): void {
    if (!this.exportDdlBtn) return
    const conn = this.getActiveConnection()
    const caps = conn
      ? getDriverCapabilities(conn.driver, { readOnly: Boolean(conn.readOnly) })
      : null
    const disabled =
      !this.activeConnectionId ||
      !conn ||
      !caps?.canExportSchemaDdl ||
      this.isExportingSchemaDdl
    this.exportDdlBtn.disabled = disabled
    this.exportDdlBtn.title = !conn
      ? t('studio.tx.noActiveConnReason')
      : conn.driver === 'redis'
        ? t('studio.ddl.exportRedisUnavailable')
        : !caps?.canExportSchemaDdl
          ? t('studio.cap.exportDdlUnsupported')
          : t('studio.ddl.exportBtnTitle')
  }

  private async exportFullSchemaDdl(): Promise<void> {
    if (this.isExportingSchemaDdl) return
    const conn = this.getActiveConnection()
    const caps = conn
      ? getDriverCapabilities(conn.driver, { readOnly: Boolean(conn.readOnly) })
      : null
    if (!this.activeConnectionId || !conn || !caps?.canExportSchemaDdl) {
      this.updateStatus(
        conn && conn.driver !== 'redis'
          ? t('studio.cap.exportDdlUnsupported')
          : t('studio.ddl.exportRequiresSql')
      )
      return
    }
    const targetConnId = this.activeConnectionId
    this.isExportingSchemaDdl = true
    this.updateExportDdlBtnState()
    setButtonLoading(this.exportDdlBtn, true, t('studio.ddl.exportingBtn'))
    this.updateStatus(t('studio.ddl.exportingStatus'))
    try {
      const res = await this.requestPlugin<{
        ddl: string
        objectCount: number
        fileName: string
      }>(
        'schema.exportSchemaDdl',
        {
          connectionId: targetConnId,
          ...(this.selectedSchema ? { schema: this.selectedSchema } : {}),
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (this.activeConnectionId !== targetConnId) return
      const fileName = res.fileName || 'schema.sql'
      const saveStatus = await downloadTextFile(res.ddl, fileName, 'text/sql;charset=utf-8')
      if (saveStatus === 'cancelled') {
        this.updateStatus(t('studio.ddl.exportCancelled'))
        return
      }
      if (saveStatus === 'failed') {
        throw new Error(t('studio.ddl.exportSaveError'))
      }
      const objectCount = Number.isFinite(res.objectCount) ? res.objectCount : 0
      this.showQueryBanner(
        'success',
        t('studio.ddl.exportedBadge', { count: objectCount }),
        t('studio.ddl.savedFileToast', { fileName })
      )
      this.updateStatus(t('studio.ddl.exportedStatus', { count: objectCount, fileName }))
    } catch (err: unknown) {
      if (this.activeConnectionId !== targetConnId) return
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.ddl.exportFailedTitle'), msg)
      this.updateStatus(t('studio.ddl.exportErrorStatus', { message: msg }))
    } finally {
      this.isExportingSchemaDdl = false
      setButtonLoading(this.exportDdlBtn, false)
      this.updateExportDdlBtnState()
    }
  }

  private isTabularKind(kind: SchemaObjectKind): boolean {
    return isTabularObjectKind(kind)
  }

  private activateSidebarObject(item: SchemaObject): void {
    if (item.kind === 'materialized_view') {
      this.selectReadOnlyObject(item)
    } else if (this.isTabularKind(item.kind)) {
      this.selectSidebarObject(item)
    } else {
      this.selectReadOnlyObject(item)
    }
  }

  private selectReadOnlyObject(item: SchemaObject): void {
    if (this.schemaInspector?.isMigrationInFlight()) {
      this.updateStatus(t('studio.status.waitActiveSchemaMigration'))
      return
    }
    this.activeObjectKind = item.kind
    this.activeReadOnlyObject = { ...item }
    this.activeTable = null
    this.activeSchema = item.schema || undefined
    this.currentPage = 1
    this.restoredPageOnBoot = null
    this.activeWhereClause = undefined
    this.activeOrderByClause = undefined
    if (this.whereInputEl) this.whereInputEl.value = ''
    if (this.orderByInputEl) this.orderByInputEl.value = ''
    this.hideQueryBanner()
    this.closeValueInspector()
    this.closeColumnsPopover()
    this.updateSelectedTableHighlight()
    this.sqlConsole?.updateSchema(this.schemaMap, item.name)
    this.updateMetadataHeader('table', item.name)
    if (item.schema) {
      this.updateMetadataHeader('schema', item.schema)
    }
    this.saveStudioViewState(true)
    this.lastInspectorLoadedKey = this.inspectorKey()
    this.switchMode('inspector')
    void this.loadReadOnlyObjectDdl(item)
  }

  private async loadReadOnlyObjectDdl(item: SchemaObject): Promise<void> {
    if (!this.activeConnectionId || typeof window === 'undefined' || !window.orca?.plugin?.request) {
      return
    }
    const connId = this.activeConnectionId
    const token = ++this.schemaLoadToken
    const driver = this.getActiveConnection()?.driver || 'sqlite'
    this.schemaInspector?.setLoading(true, item.name)
    try {
      const res = await this.requestObjectDdl(item)
      if (
        token !== this.schemaLoadToken ||
        this.activeConnectionId !== connId ||
        this.activeReadOnlyObject?.name !== item.name ||
        this.activeReadOnlyObject?.kind !== item.kind ||
        (this.activeSchema || '') !== (item.schema || '')
      ) {
        return
      }
      this.schemaInspector?.setReadOnlyObjectDdl(item, res, driver)
      this.lastInspectorLoadedKey = this.inspectorKey()
      this.updateStatus(t('studio.ddl.loadedStatus', { name: item.name }))
    } catch (err: unknown) {
      if (
        token !== this.schemaLoadToken ||
        this.activeConnectionId !== connId ||
        this.activeReadOnlyObject?.name !== item.name ||
        this.activeReadOnlyObject?.kind !== item.kind
      ) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.schemaInspector?.setError(msg, () => {
        void this.loadReadOnlyObjectDdl(item)
      })
      this.updateStatus(t('studio.ddl.loadedErrorStatus', { name: item.name, message: msg }))
    }
  }

  private async requestObjectDdl(item: SchemaObject): Promise<string> {
    if (!this.activeConnectionId) {
      throw new Error(t('studio.conn.noActiveConnection'))
    }
    const res = await this.requestPlugin<{ ddl: string }>(
      'schema.getObjectDdl',
      {
        connectionId: this.activeConnectionId,
        name: item.name,
        kind: item.kind,
        ...(item.schema ? { schema: item.schema } : {}),
      },
      { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
    )
    return res.ddl || ''
  }

  private async copyObjectDdl(item: SchemaObject): Promise<void> {
    const connId = this.activeConnectionId
    try {
      const ddl = await this.requestObjectDdl(item)
      if (this.activeConnectionId !== connId) return
      const copied = await copyTextFallback(ddl)
      this.updateStatus(
        copied
          ? t('studio.ddl.copiedStatus', { name: item.name })
          : t('studio.ddl.copyItemFailedStatus', { name: item.name })
      )
    } catch (err: unknown) {
      if (this.activeConnectionId !== connId) return
      const msg = err instanceof Error ? err.message : String(err)
      this.updateStatus(t('studio.ddl.copyErrorStatus', { message: msg }))
    }
  }

  private async openObjectDdlInConsole(item: SchemaObject): Promise<void> {
    const connId = this.activeConnectionId
    try {
      const ddl = await this.requestObjectDdl(item)
      if (this.activeConnectionId !== connId) return
      this.sqlConsole?.insertText(ddl)
      if (this.activeViewMode !== 'split' && this.activeViewMode !== 'sql') {
        this.switchMode('split')
      }
      this.updateStatus(t('studio.ddl.openedForItem', { name: item.name }))
    } catch (err: unknown) {
      if (this.activeConnectionId !== connId) return
      const msg = err instanceof Error ? err.message : String(err)
      this.updateStatus(t('studio.ddl.openErrorStatus', { message: msg }))
    }
  }

  private selectSidebarObject(
    item: SchemaObject,
    options?: { skipErFocus?: boolean }
  ): void {
    const isSameTable =
      this.activeTable === item.name &&
      this.activeObjectKind === item.kind &&
      (this.activeSchema || '') === (item.schema || '') &&
      !this.isShowingSqlResult
    const hadActiveFilterOrPage = Boolean(
      this.activeWhereClause ||
        this.activeOrderByClause ||
        (this.whereInputEl?.value || '').trim() ||
        (this.orderByInputEl?.value || '').trim() ||
        this.currentPage !== 1
    )
    this.activeTable = item.name
    this.activeObjectKind = item.kind
    this.activeReadOnlyObject = null
    this.activeSchema = item.schema || undefined
    this.currentPage = 1
    this.restoredPageOnBoot = null
    this.activeWhereClause = undefined
    this.activeOrderByClause = undefined
    if (this.whereInputEl) this.whereInputEl.value = ''
    if (this.orderByInputEl) this.orderByInputEl.value = ''
    this.hideQueryBanner()
    this.closeValueInspector()
    this.closeColumnsPopover()
    this.dataGrid?.clearClientColumnFilters()
    this.dataGrid?.clearSortIndicator()
    this.expandGridPaneIfCollapsed()
    this.updateSelectedTableHighlight()
    this.sqlConsole?.updateSchema(this.schemaMap, item.name)
    this.updateMetadataHeader('table', item.name)
    if (item.schema) {
      this.updateMetadataHeader('schema', item.schema)
    }
    this.saveStudioViewState(true)
    const shouldFocusEr = this.activeViewMode === 'er' && !options?.skipErFocus
    if (this.activeConnectionId && (!isSameTable || hadActiveFilterOrPage)) {
      if (this.activeQueryId) {
        const cancelTargetId = this.activeWorkerQueryId || this.activeQueryId
        this.cancelledQueryIds.add(this.activeQueryId)
        this.cancelledQueryIds.add(cancelTargetId)
        void this.requestPlugin('query.cancel', { queryId: cancelTargetId }).catch(() => {})
        this.querySeq++
        this.isCancellingQuery = false
        setButtonLoading(this.runBtn, false)
        setButtonLoading(this.runAllBtn, false)
        setButtonLoading(this.explainBtn, false)
        this.setQueryRunningState(null)
      }
      this.lastInspectorLoadedKey = ''
      void this.loadTableData(this.activeConnectionId, item.name, 1, undefined, shouldFocusEr)
      if (this.activeViewMode === 'inspector') {
        void this.loadActiveTableSchema()
      }
    }
    if (shouldFocusEr) {
      this.erDiagramView?.focusTable(item.name, item.schema)
    }
  }

  private async fetchTableDetailsDeduped(
    connectionId: string,
    table: string,
    schema?: string,
    force = false,
    priority: 'foreground' | 'background' = 'foreground'
  ): Promise<TableDetails> {
    const cacheKey = buildStudioTableKey(connectionId, schema, table)
    if (!force) {
      const cached = this.tableDetailsCache.get(cacheKey)
      if (cached) return cached
      const inflight = this.inFlightTableDetails.get(cacheKey)
      if (inflight) return inflight
    }
    const promise = this.requestPlugin<TableDetails>(
      'schema.tableDetails',
      {
        connectionId,
        table,
        ...(schema ? { schema } : {}),
      },
      { timeoutMs: DEFAULT_RPC_TIMEOUT_MS, priority }
    )
      .then((details) => {
        this.tableDetailsCache.set(cacheKey, details)
        return details
      })
      .finally(() => {
        if (this.inFlightTableDetails.get(cacheKey) === promise) {
          this.inFlightTableDetails.delete(cacheKey)
        }
      })
    this.inFlightTableDetails.set(cacheKey, promise)
    return promise
  }

  private async getObjectColumnMeta(
    item: SchemaObject
  ): Promise<{ columns: TableDetails['columns']; primaryKey: string[] }> {
    if (
      this.activeConnectionId &&
      typeof window !== 'undefined' &&
      typeof window.orca?.plugin?.request === 'function'
    ) {
      try {
        const details = await this.fetchTableDetailsDeduped(
          this.activeConnectionId,
          item.name,
          item.schema,
          false
        )
        if (details && Array.isArray(details.columns) && details.columns.length > 0) {
          return {
            columns: details.columns,
            primaryKey: details.primaryKey || [],
          }
        }
      } catch {
        // Fallback to cached schemaMap below
      }
    }
    const cachedCols = this.schemaMap[item.name] || []
    return {
      columns: cachedCols.map((name, idx) => ({
        name,
        type: 'TEXT', // i18n-ignore: SQL fallback column type
        nativeType: 'TEXT', // i18n-ignore: SQL fallback column type
        nullable: true,
        defaultValue: null,
        isPrimaryKey: idx === 0,
        isAutoIncrement: false,
      })),
      primaryKey: cachedCols.length > 0 ? [cachedCols[0]] : [],
    }
  }

  private async generateSqlTemplateForObject(
    item: SchemaObject,
    kind: 'select' | 'insert' | 'update'
  ): Promise<void> {
    const driver: DatabaseDriverType = this.getActiveConnection()?.driver || 'sqlite'
    const { columns, primaryKey } = await this.getObjectColumnMeta(item)
    const sqlText = buildSqlTemplateForObject(item, kind, driver, columns, primaryKey)

    this.sqlConsole?.insertText(sqlText)
    if (this.activeViewMode !== 'split' && this.activeViewMode !== 'sql') {
      this.switchMode('split')
    }
    this.updateStatus(
      t('studio.sidebar.generatedTemplateStatus', { kind: kind.toUpperCase(), name: item.name })
    )
  }

  private openSidebarContextMenu(clientX: number, clientY: number, item: SchemaObject): void {
    this.closeSidebarContextMenu()
    this.closeTopbarPopover()
    if (typeof document === 'undefined') return

    this.sidebarContextMenuEl = createSidebarContextMenu({
      clientX,
      clientY,
      item,
      driver: this.getActiveConnection()?.driver || 'sqlite',
      isReadOnly: this.isActiveConnectionReadOnly(),
      activeViewMode: this.activeViewMode,
      closeMenus: () => {
        this.closeSidebarContextMenu()
        this.closeTopbarPopover()
      },
      onSelectReadOnlyObject: (target) => this.selectReadOnlyObject(target),
      onSelectSidebarObject: (target) => this.selectSidebarObject(target),
      onSwitchMode: (mode) => this.switchMode(mode),
      onUpdateStatus: (msg) => this.updateStatus(msg),
      onCopyObjectDdl: (target) => {
        void this.copyObjectDdl(target)
      },
      onOpenObjectDdlInConsole: (target) => {
        void this.openObjectDdlInConsole(target)
      },
      onCountRows: (target) => {
        void this.countRowsForObject(target)
      },
      onGenerateSql: (target, kind) => {
        void this.generateSqlTemplateForObject(target, kind)
      },
      onOpenImportModal: (target) => {
        void this.openImportDataModal(target)
      },
      onOpenDangerModal: (action, target) => this.openDangerTableModal(action, target),
    })
  }

  private renderTopbarObjects(filtered: SchemaObject[]): void {
    const totalTableCount = this.schemaObjects.filter((o) => o.kind === 'table').length
    renderStudioTopbarObjects({
      filtered,
      totalCount: this.schemaObjects.length,
      totalTableCount,
      filterQuery: this.filterQuery,
      sidebarCollapsed: this.sidebarCollapsed,
      schemaError: this.schemaError,
      activeConnection: this.getActiveConnection(),
      topbarCountEl: this.topbarCountEl,
      topbarAllBtn: this.topbarAllBtn,
      topbarTrackEl: this.topbarTrackEl,
      isObjectActive: (name, schema, kind) => this.isObjectActive(name, schema, kind),
      onActivateObject: (item) => this.activateSidebarObject(item),
      onOpenContextMenu: (x, y, item) => this.openSidebarContextMenu(x, y, item),
      onScrollActiveIntoView: () => this.scrollActiveTopbarPillIntoView(),
      onRetrySchema: () => {
        if (this.activeConnectionId) {
          void this.introspectSchema(this.activeConnectionId, false)
        }
      },
      onEditConnection: (conn) => this.openConnectionModal(conn),
    })
  }

  private renderSidebarSkeleton(): void {
    renderStudioSidebarSkeleton(this.sidebarListEl, this.topbarTrackEl, this.topbarCountEl)
  }

  private formatConnectionLabel(connectionId?: string | null): string {
    const conn =
      (connectionId ? this.connections.find((c) => c.id === connectionId) : undefined) ||
      this.getActiveConnection()
    if (!conn) return ''
    const driverLabel = getConnectionEngineMeta(conn.driver)?.label || conn.driver
    return `${conn.name} (${driverLabel})`
  }

  private formatStudioBannerTitle(title: string, connectionId?: string | null): string {
    const conn =
      (connectionId ? this.connections.find((c) => c.id === connectionId) : undefined) ||
      this.getActiveConnection()
    if (!conn) return title
    const connLabel = this.formatConnectionLabel(conn.id)
    if (!connLabel || title.endsWith(` — ${connLabel}`) || title.includes(connLabel)) return title
    return t('studio.brand.windowTitleConn', { baseTitle: title, connLabel })
  }

  private isActionableTlsErrorText(text: string): boolean {
    const s = text.toLowerCase()
    if (!s) return false
    return (
      s.includes('tls.ca_requires_verify') ||
      s.includes('ca_requires_verify') ||
      s.includes('verify-ca') ||
      s.includes('verify-full') ||
      s.includes('self_signed_cert') ||
      s.includes('self-signed certificate') ||
      s.includes('depth_zero_self_signed_cert') ||
      s.includes('unable_to_verify_leaf_signature') ||
      s.includes('unable to verify the first certificate') ||
      s.includes('unable to get local issuer certificate') ||
      s.includes('err_tls_cert_altname_invalid') ||
      s.includes('hostname/ip does not match') ||
      s.includes('cert_has_expired') ||
      s.includes('certificate has expired') ||
      s.includes('certificate verify failed') ||
      s.includes('custom ca')
    )
  }

  private renderSidebarObjects(): void {
    if (!this.sidebarListEl) return
    this.sidebarCountLabels.clear()
    if (this.isIntrospectingSchema) {
      this.renderSidebarSkeleton()
      return
    }
    const filtered = this.schemaObjects.filter(
      (o) => !this.filterQuery || o.name.toLowerCase().includes(this.filterQuery)
    )
    this.renderTopbarObjects(filtered)
    const connId = this.activeConnectionId
    const makeExpandKey = (item: SchemaObject) =>
      connId ? buildStudioTableKey(connId, item.schema, item.name) : `${item.schema || ''}:${item.name}`
    renderStudioSidebarList(
      {
        sidebarListEl: this.sidebarListEl,
        schemaObjects: this.schemaObjects,
        schemaError: this.schemaError,
        schemaStale: this.schemaStale,
        schemaStaleReason: this.schemaStaleReason,
        schemaCachedAt: this.schemaCachedAt,
        filterQuery: this.filterQuery,
        activeConnectionId: this.activeConnectionId,
        activeConnection: this.getActiveConnection(),
        collapsedGroups: this.collapsedSidebarGroups,
        expandedObjects: this.expandedSidebarObjects,
        getObjectExpandKey: makeExpandKey,
        getObjectDetails: (item) => this.tableDetailsCache.get(makeExpandKey(item)),
        isObjectDetailsLoading: (item) => this.inFlightTableDetails.has(makeExpandKey(item)),
        getObjectDetailsError: (item) => this.sidebarDetailsErrors.get(makeExpandKey(item)),
        renderRowCount: (item, label) => {
          this.sidebarCountLabels.set(item, label)
          renderStudioSidebarRowCount(item, label, this.exactSidebarCounts.get(item))
        },
        isObjectActive: (name, schema, kind) => this.isObjectActive(name, schema, kind),
        onOpenConnectionModal: () => this.openConnectionModal(),
        onEditConnection: (conn) => this.openConnectionModal(conn),
        onRetrySchema: () => {
          if (this.activeConnectionId) {
            void this.introspectSchema(this.activeConnectionId, true, true)
          }
        },
        onOpenCreateTableModal: () => this.openCreateTableModal(),
        onToggleGroup: (kind) => {
          if (this.collapsedSidebarGroups.has(kind)) {
            this.collapsedSidebarGroups.delete(kind)
          } else {
            this.collapsedSidebarGroups.add(kind)
          }
          this.renderSidebarObjects()
        },
        onToggleObjectExpand: (item) => this.toggleSidebarObjectExpand(item),
        onActivateObject: (item) => this.activateSidebarObject(item),
        onInsertColumn: (_item, columnName) => this.insertSidebarColumn(columnName),
        onOpenContextMenu: (x, y, item) => this.openSidebarContextMenu(x, y, item),
      },
      filtered
    )
    if (connId && !this.schemaError && !this.schemaStale && this.schemaObjects.length) {
      this.startSidebarRowCounts(connId, this.schemaObjects)
    }
  }

  private toggleSidebarObjectExpand(item: SchemaObject): void {
    const connId = this.activeConnectionId
    if (!connId) return
    const expandKey = buildStudioTableKey(connId, item.schema, item.name)
    if (this.expandedSidebarObjects.has(expandKey)) {
      this.expandedSidebarObjects.delete(expandKey)
      this.renderSidebarObjects()
      return
    }
    this.expandedSidebarObjects.add(expandKey)
    this.sidebarDetailsErrors.delete(expandKey)
    this.renderSidebarObjects()
    if (
      this.tableDetailsCache.has(expandKey) ||
      typeof window === 'undefined' ||
      typeof window.orca?.plugin?.request !== 'function'
    ) {
      return
    }
    void this.fetchTableDetailsDeduped(connId, item.name, item.schema, false)
      .then((details) => {
        if (this.isDestroyed || this.activeConnectionId !== connId) return
        if (Array.isArray(details.columns) && details.columns.length > 0) {
          this.schemaMap[item.name] = details.columns.map((c) => c.name)
          this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable ?? undefined)
        }
        if (this.expandedSidebarObjects.has(expandKey)) {
          this.renderSidebarObjects()
        }
      })
      .catch((err: unknown) => {
        if (this.isDestroyed || this.activeConnectionId !== connId) return
        const msg = err instanceof Error ? err.message : String(err)
        this.sidebarDetailsErrors.set(expandKey, msg)
        if (this.expandedSidebarObjects.has(expandKey)) {
          this.renderSidebarObjects()
        }
      })
  }

  private insertSidebarColumn(columnName: string): void {
    const driver = this.getActiveConnection()?.driver || 'sqlite'
    const ident =
      driver === 'mongodb' || driver === 'redis'
        ? columnName
        : quoteIdentForDialect(columnName, driver)
    const showSqlEditor = this.activeViewMode === 'split' || this.activeViewMode === 'sql'
    if (showSqlEditor && this.sqlConsole?.insertSnippetAtCursor(ident)) {
      this.updateStatus(t('studio.sidebar.insertedColStatus', { column: columnName }))
      return
    }
    void copyTextToClipboardAsync(ident).then((ok) => {
      if (ok && !this.isDestroyed) {
        this.updateStatus(t('studio.sidebar.copiedColStatus', { column: columnName }))
      }
    })
  }

  private async refreshExpandedSidebarDetails(targetConnId: string): Promise<void> {
    if (
      this.isDestroyed ||
      this.activeConnectionId !== targetConnId ||
      this.expandedSidebarObjects.size === 0 ||
      typeof window === 'undefined' ||
      typeof window.orca?.plugin?.request !== 'function'
    ) {
      return
    }
    const existingKeys = new Set(
      this.schemaObjects.map((obj) => buildStudioTableKey(targetConnId, obj.schema, obj.name))
    )
    const targets: SchemaObject[] = []
    for (const expandKey of Array.from(this.expandedSidebarObjects)) {
      if (!existingKeys.has(expandKey)) {
        this.expandedSidebarObjects.delete(expandKey)
        continue
      }
      const match = this.schemaObjects.find(
        (obj) => buildStudioTableKey(targetConnId, obj.schema, obj.name) === expandKey
      )
      if (match) targets.push(match)
    }
    this.renderSidebarObjects()
    if (targets.length === 0) return
    const concurrency = 2
    for (let i = 0; i < targets.length; i += concurrency) {
      if (this.isDestroyed || this.activeConnectionId !== targetConnId) return
      const chunk = targets.slice(i, i + concurrency)
      let hitRateLimit = false
      await Promise.all(
        chunk.map(async (item) => {
          const expandKey = buildStudioTableKey(targetConnId, item.schema, item.name)
          try {
            const details = await this.fetchTableDetailsDeduped(
              targetConnId,
              item.name,
              item.schema,
              false
            )
            if (this.isDestroyed || this.activeConnectionId !== targetConnId) return
            if (Array.isArray(details.columns) && details.columns.length > 0) {
              this.schemaMap[item.name] = details.columns.map((c) => c.name)
              this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable ?? undefined)
            }
          } catch (err: unknown) {
            if (isPanelRateLimitError(err)) {
              hitRateLimit = true
            }
            if (this.isDestroyed || this.activeConnectionId !== targetConnId) return
            this.sidebarDetailsErrors.set(expandKey, err instanceof Error ? err.message : String(err))
          }
        })
      )
      if (hitRateLimit) break
    }
    if (!this.isDestroyed && this.activeConnectionId === targetConnId) {
      this.renderSidebarObjects()
    }
  }

  private recordObjectRowEstimate(
    connectionId: string,
    tableName: string,
    schema: string | undefined,
    totalRows: number
  ): void {
    if (!Number.isSafeInteger(totalRows) || totalRows < 0 || this.activeConnectionId !== connectionId) return
    const targetSchema = schema || ''
    const matchObj = this.schemaObjects.find(
      (o) =>
        o.name === tableName &&
        (o.schema || '') === targetSchema &&
        (o.kind === 'table' || o.kind === 'materialized_view')
    )
    if (matchObj) this.updateSidebarRowCount(matchObj, totalRows)
  }

  private updateSidebarRowCount(item: SchemaObject, count: number): void {
    this.exactSidebarCounts.set(item, count)
    const label = this.sidebarCountLabels.get(item)
    if (label) renderStudioSidebarRowCount(item, label, count)
  }

  private startSidebarRowCounts(connectionId: string, objects: SchemaObject[]): void {
    if (objects === this.sidebarCountSnapshot || !window.orca?.plugin?.request) return
    this.sidebarCountAbort?.abort()
    this.sidebarCountSnapshot = objects
    const driver = this.getActiveConnection()?.driver
    if (!driver || !BACKGROUND_COUNT_DRIVERS.has(driver)) return

    const controller = new AbortController()
    this.sidebarCountAbort = controller
    const schema = this.selectedSchema
    const isCurrent = () => !this.isDestroyed && !controller.signal.aborted &&
      this.schemaObjects === objects && this.activeConnectionId === connectionId &&
      this.selectedSchema === schema
    const countTables = async () => {
      for (const item of objects) {
        if (!isCurrent()) return
        if ((item.kind !== 'table' && item.kind !== 'materialized_view') || this.exactSidebarCounts.has(item)) continue
        let count: number | null = null
        try {
          count = await this.requestPlugin<number | null>(
            'schema.countRows',
            { connectionId, table: item.name, ...(item.schema ? { schema: item.schema } : {}) },
            { timeoutMs: 3500, signal: controller.signal, priority: 'background' }
          )
        } catch (err: unknown) {
          if (isPanelRateLimitError(err)) return
          count = null
        }
        if (!isCurrent()) return
        if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 && !this.exactSidebarCounts.has(item)) {
          this.updateSidebarRowCount(item, count)
        }
      }
    }
    // Let the visible grid issue its request before counting the rest of the catalog.
    setTimeout(() => void countTables(), 0)
  }

  private async prefetchAutocompleteSchema(
    connectionId: string,
    tableNames: string[],
    reqToken: number
  ): Promise<void> {
    const targets = tableNames.slice(0, 100)
    const schemaMap: Record<string, string[]> = { ...this.schemaMap }

    for (const t of targets) {
      if (this.isDestroyed || reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
        return
      }
      const obj =
        this.schemaObjects.find((o) => this.isTabularKind(o.kind) && o.name === t) ||
        this.schemaObjects.find((o) => o.name === t)
      try {
        const details = await this.fetchTableDetailsDeduped(
          connectionId,
          t,
          obj?.schema,
          false,
          'background'
        )
        if (this.isDestroyed || reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
          return
        }
        if (this.activeTable === t && !this.isShowingSqlResult) {
          this.dataGrid?.setForeignKeys(details.foreignKeys || [])
        }
        schemaMap[t] = details.columns.map((c) => c.name)
      } catch (err: unknown) {
        if (isPanelRateLimitError(err)) {
          break
        }
        if (!schemaMap[t]) {
          schemaMap[t] = []
        }
      }
    }

    if (this.isDestroyed || reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
      return
    }
    this.schemaMap = schemaMap
    this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable || undefined)
  }

  private async fetchCatalogObjects(
    connectionId: string,
    schema?: string,
    forceRefresh = false
  ): Promise<{
    objects: SchemaObject[]
    stale: boolean
    staleReason?: string
    cachedAt?: number
  }> {
    try {
      const cat = await this.requestPlugin<
        SchemaCatalogObjectsResult | SchemaObject[] | { ok?: boolean }
      >(
        'schema.listObjectsCatalog',
        {
          connectionId,
          ...(schema ? { schema } : {}),
          ...(forceRefresh ? { forceRefresh: true } : {}),
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (
        cat &&
        typeof cat === 'object' &&
        !Array.isArray(cat) &&
        'data' in cat &&
        Array.isArray(cat.data)
      ) {
        return {
          objects: cat.data,
          stale: Boolean(cat.stale),
          staleReason: cat.staleReason,
          cachedAt: cat.cachedAt,
        }
      }
      if (Array.isArray(cat)) {
        return { objects: cat, stale: false }
      }
    } catch (err: unknown) {
      if (!isUnsupportedRpcMethodError(err)) {
        throw err
      }
      // Fall back to schema.listObjects when catalog RPC is unsupported
    }
    const raw = await this.requestPlugin<SchemaObject[]>(
      'schema.listObjects',
      {
        connectionId,
        ...(schema ? { schema } : {}),
      },
      { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
    )
    return { objects: Array.isArray(raw) ? raw : [], stale: false }
  }

  private introspectSchema(
    connectionId: string,
    preservePage = false,
    forceRefresh = false
  ): Promise<void> {
    if (this.isDestroyed || typeof window === 'undefined' || !window.orca?.plugin?.request) {
      return Promise.resolve()
    }
    const dedupKey = `${connectionId}::${this.selectedSchema ?? ''}`
    if (!forceRefresh) {
      const existing = this.inFlightIntrospect.get(dedupKey)
      if (existing) {
        return existing
      }
    }
    const task = this.runIntrospectSchema(connectionId, preservePage, forceRefresh).finally(() => {
      if (this.inFlightIntrospect.get(dedupKey) === task) {
        this.inFlightIntrospect.delete(dedupKey)
      }
    })
    this.inFlightIntrospect.set(dedupKey, task)
    return task
  }

  private async runIntrospectSchema(
    connectionId: string,
    preservePage = false,
    forceRefresh = false
  ): Promise<void> {
    if (this.isDestroyed || typeof window === 'undefined' || !window.orca?.plugin?.request) return
    this.sidebarCountAbort?.abort()
    this.sidebarCountSnapshot = null
    const reqToken = ++this.introspectToken
    const startQuerySeq = this.querySeq
    this.schemaError = null
    const hasWarmCache = Boolean(
      this.pendingBootDataCache && this.pendingBootDataCache.activeConnectionId === connectionId
    )
    const hasCachedObjects = this.schemaObjects.length > 0
    if (!hasCachedObjects) {
      this.isIntrospectingSchema = true
      this.renderSidebarSkeleton()
      this.updateStatus(t('studio.grid.loadingSchema'))
      if (!hasWarmCache && !this.isShowingSqlResult) {
        this.dataGrid?.setEmptyMessage(t('studio.grid.loadingSchema'), { loading: 'preserve' })
      }
    }
    try {
      const initialRequestedSchema = this.selectedSchema
      type CatalogOutcome =
        | {
            ok: true
            value: {
              objects: SchemaObject[]
              stale: boolean
              staleReason?: string
              cachedAt?: number
            }
          }
        | { ok: false; error: unknown }
      const schemasPromise = this.requestPlugin<{ schemas: string[]; defaultSchema: string }>(
        'schema.listSchemas',
        { connectionId },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      ).catch(() => null)
      const objectsPromise: Promise<CatalogOutcome> = this.fetchCatalogObjects(
        connectionId,
        initialRequestedSchema,
        forceRefresh
      ).then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error })
      )
      const [schemasResult, objectsOutcome] = await Promise.all([schemasPromise, objectsPromise])
      if (reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
        return
      }

      const listedSchemas =
        schemasResult && Array.isArray(schemasResult.schemas)
          ? schemasResult.schemas.filter((s) => typeof s === 'string' && s.length > 0)
          : []
      const resolvedDefaultSchema =
        (schemasResult?.defaultSchema || '').trim() || listedSchemas[0] || undefined

      let objects: SchemaObject[]
      let stale = false
      let staleReason: string | undefined
      let cachedAt: number | undefined
      if (
        initialRequestedSchema &&
        listedSchemas.length > 0 &&
        !listedSchemas.includes(initialRequestedSchema)
      ) {
        this.selectedSchema = resolvedDefaultSchema
        if (this.activeSchema && !listedSchemas.includes(this.activeSchema)) {
          this.activeSchema = resolvedDefaultSchema
        }
        this.availableSchemas = listedSchemas
        this.defaultSchema = resolvedDefaultSchema
        this.updateSchemaSwitcherDisplay()
        const retryCatalog = await this.fetchCatalogObjects(
          connectionId,
          resolvedDefaultSchema,
          forceRefresh
        )
        if (reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
          return
        }
        objects = retryCatalog.objects
        stale = retryCatalog.stale
        staleReason = retryCatalog.staleReason
        cachedAt = retryCatalog.cachedAt
      } else {
        if (!objectsOutcome.ok) {
          throw objectsOutcome.error
        }
        objects = objectsOutcome.value.objects
        stale = objectsOutcome.value.stale
        staleReason = objectsOutcome.value.staleReason
        cachedAt = objectsOutcome.value.cachedAt
      }

      this.isIntrospectingSchema = false
      this.schemaError = null
      this.schemaStale = stale
      this.schemaStaleReason = staleReason
      this.schemaCachedAt = cachedAt
      this.schemaObjects = objects
      if (
        this.activeResultBannerState?.kind === 'error' &&
        this.activeResultBannerState.source === 'schema'
      ) {
        this.hideQueryBanner()
      }
      const derivedSchemas = Array.from(
        new Set(
          this.schemaObjects
            .map((o) => o.schema)
            .filter((s): s is string => typeof s === 'string' && s.length > 0)
        )
      )
      this.availableSchemas = listedSchemas.length > 0 ? listedSchemas : derivedSchemas
      this.availableSchemasByConn[connectionId] = this.availableSchemas.slice()
      this.defaultSchema =
        (schemasResult?.defaultSchema || '').trim() ||
        this.availableSchemas[0] ||
        undefined
      if (this.defaultSchema) {
        this.defaultSchemaByConn[connectionId] = this.defaultSchema
      } else {
        delete this.defaultSchemaByConn[connectionId]
      }
      if (!this.selectedSchema && this.defaultSchema) {
        this.selectedSchema = this.defaultSchema
      }
      if (this.selectedSchema && !this.availableSchemas.includes(this.selectedSchema)) {
        this.selectedSchema = this.defaultSchema
      }
      if (this.selectedSchema) {
        this.recordSelectedSchema(connectionId, this.selectedSchema, false)
      } else {
        delete this.selectedSchemaByConn[connectionId]
        delete this.selectedSchemaUpdatedAtByConn[connectionId]
      }
      const connSchemaKey = this.makeConnSchemaKey(
        connectionId,
        this.selectedSchema || this.defaultSchema
      )
      if (!forceRefresh) {
        const prevCached = this.schemaObjectsByConnSchema.get(connSchemaKey)
        if (prevCached && prevCached.length > 0) {
          const carriedCounts = new Map<string, number>()
          for (const prevObj of prevCached) {
            const count = this.exactSidebarCounts.get(prevObj)
            if (typeof count === 'number') {
              carriedCounts.set(`${prevObj.kind}:${prevObj.schema || ''}:${prevObj.name}`, count)
            }
          }
          if (carriedCounts.size > 0) {
            for (const obj of objects) {
              const carried = carriedCounts.get(`${obj.kind}:${obj.schema || ''}:${obj.name}`)
              if (typeof carried === 'number') {
                this.exactSidebarCounts.set(obj, carried)
              }
            }
          }
        }
      }
      this.schemaObjectsByConnSchema.set(connSchemaKey, objects.slice())
      if (
        this.activeSchema &&
        this.availableSchemas.length > 0 &&
        !this.availableSchemas.includes(this.activeSchema)
      ) {
        this.activeSchema = this.selectedSchema || this.defaultSchema || undefined
      } else if (!this.activeSchema && this.selectedSchema) {
        this.activeSchema = this.selectedSchema
      }
      this.updateSchemaSwitcherDisplay()
      this.syncErDiagramIfActive()
      this.updateExportDdlBtnState()
      const tableNames = this.schemaObjects.filter((o) => o.kind === 'table').map((t) => t.name)
      const tabularNames = this.schemaObjects
        .filter((o) => this.isTabularKind(o.kind))
        .map((o) => o.name)
      this.schemaInspector?.setReferenceTables(tableNames)
      const fallbackNames = tableNames.length > 0 ? tableNames : tabularNames

      if (this.activeReadOnlyObject) {
        const stillPresent = this.schemaObjects.find(
          (o) =>
            o.name === this.activeReadOnlyObject?.name &&
            o.kind === this.activeReadOnlyObject?.kind &&
            (o.schema || '') === (this.activeReadOnlyObject?.schema || '')
        )
        if (stillPresent) {
          this.activeReadOnlyObject = { ...stillPresent }
          this.activeObjectKind = stillPresent.kind
          this.activeSchema = stillPresent.schema || undefined
          this.renderSidebarObjects()
          void this.loadReadOnlyObjectDdl(stillPresent)
          return
        }
        this.activeReadOnlyObject = null
        this.activeObjectKind = null
      }

      if (this.activeTable) {
        const matchedObj =
          this.schemaObjects.find(
            (o) =>
              o.name === this.activeTable &&
              (o.schema || '') === (this.activeSchema || '')
          ) || this.schemaObjects.find((o) => o.name === this.activeTable)
        if (matchedObj) {
          this.activeSchema = matchedObj.schema || this.activeSchema
        } else if (fallbackNames.length > 0) {
          this.activeTable = fallbackNames[0]
          this.activeSchema =
            this.schemaObjects.find((o) => o.name === this.activeTable)?.schema || undefined
        } else {
          this.activeTable = null
          this.activeSchema = this.selectedSchema || this.defaultSchema || undefined
        }
      } else if (fallbackNames.length > 0) {
        this.activeTable = fallbackNames[0]
        this.activeSchema =
          this.schemaObjects.find((o) => o.name === this.activeTable)?.schema || undefined
      }

      const initialSchemaMap: Record<string, string[]> = {}
      for (const obj of this.schemaObjects) {
        initialSchemaMap[obj.name] = this.schemaMap[obj.name] || []
      }
      this.schemaMap = initialSchemaMap
      this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable || undefined)

      this.renderSidebarObjects()

      const bootCache = this.pendingBootDataCache
      if (
        bootCache &&
        bootCache.activeConnectionId === connectionId &&
        bootCache.isShowingSqlResult &&
        bootCache.lastSqlResult
      ) {
        this.pendingBootDataCache = null
        this.restoredPageOnBoot = null
        this.isShowingSqlResult = true
        this.currentCanEdit = false
        const cachedRes = bootCache.lastSqlResult
        const conn = this.getActiveConnection()
        this.dataGrid?.setContextMeta(
          this.activeTable || 'query_result',
          conn?.driver || 'sqlite',
          connectionId,
          this.activeSchema || ''
        )
        this.applyActiveQueryResult(cachedRes)
        const rowCount = cachedRes.rowCount ?? (cachedRes.rows ? cachedRes.rows.length : 0)
        this.currentPage = 1
        this.totalRows = rowCount
        this.currentColCount = cachedRes.isSelect ? (cachedRes.columns?.length ?? 0) : 0
        this.currentMetricsTruncated = Boolean(cachedRes.isSelect && cachedRes.truncated)
        this.currentPageRowCount = cachedRes.rows ? cachedRes.rows.length : 0
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = cachedRes.isSelect
            ? t('studio.result.sqlResultDefault')
            : t('studio.result.executedAffected', { count: cachedRes.affectedRows ?? 0 })
        }
        if (this.gridPageInfoEl) {
          const rowLabel = tp('studio.result.rowsCount', rowCount)
          this.gridPageInfoEl.textContent = cachedRes.truncated
            ? t('studio.result.labelTruncated', { rowLabel })
            : rowLabel
        }
        this.updatePaginationButtons()
        this.updateExportDropdownOptions()
        this.consumePendingScrollState()
        this.updateStatus(
          t('studio.result.restoredStatus'),
          formatGridStatusMetrics(
            cachedRes.isSelect ? rowCount : (cachedRes.affectedRows ?? 0),
            this.currentColCount,
            {
              truncated: this.currentMetricsTruncated,
              unit: cachedRes.isSelect ? 'row' : 'affected',
            }
          )
        )
        this.saveStudioDataCache()
        void this.prefetchAutocompleteSchema(connectionId, tabularNames, reqToken)
        return
      }

      const hasActiveSqlResult =
        this.isShowingSqlResult ||
        this.querySeq !== startQuerySeq ||
        this.activeWorkerQueryId !== null

      if (this.schemaObjects.length === 0 || !this.activeTable) {
        this.pendingBootDataCache = null
        this.activeSchema = this.selectedSchema || this.defaultSchema || undefined
        if (!hasActiveSqlResult) {
          this.currentPageRowCount = 0
          this.currentColCount = 0
          this.currentMetricsTruncated = false
          const emptyMsg = this.selectedSchema
            ? t('studio.grid.noObjectsSchema', { schema: this.selectedSchema })
            : t('studio.grid.noObjectsConn')
          this.dataGrid?.setEmptyMessage(emptyMsg)
          this.dataGrid?.setData({
            columns: [],
            rows: [],
            totalRows: 0,
            page: 1,
            pageSize: this.pageSize,
            primaryKey: [],
            canEdit: false,
          })
          if (this.gridSubbarTitleEl) {
            this.gridSubbarTitleEl.textContent = t('studio.grid.selectTable')
          }
          if (this.gridPageInfoEl) {
            this.gridPageInfoEl.textContent = t('studio.grid.pageOne')
          }
          this.updateStatus(t('studio.status.connectedNoTables'), t('studio.result.zeroRows'))
        }
        this.schemaInspector?.clear()
        this.updatePaginationButtons()
        this.updateExportDropdownOptions()
        if (this.shouldSyncMetadataHeaders()) {
          const notifyDocument = this.shouldNotifyAutomaticMetadataChange()
          if (this.selectedSchema) {
            this.updateMetadataHeader('schema', this.selectedSchema, notifyDocument)
          }
          this.removeMetadataHeader('table', notifyDocument)
        }
        this.saveStudioViewState(true)
        this.saveStudioDataCache()
        return
      }

      const initialPage =
        preservePage || this.restoredPageOnBoot
          ? Math.max(1, this.restoredPageOnBoot || this.currentPage || 1)
          : 1
      this.restoredPageOnBoot = null

      if (
        !hasActiveSqlResult &&
        bootCache &&
        bootCache.activeConnectionId === connectionId &&
        bootCache.pageData &&
        bootCache.activeTable === this.activeTable &&
        (bootCache.activeSchema || '') === (this.activeSchema || '')
      ) {
        this.pendingBootDataCache = null
        const cachedPage = bootCache.pageData
        const conn = this.getActiveConnection()
        const readOnly = Boolean(conn?.readOnly)
        this.lastPageData = cachedPage
        this.currentPage = cachedPage.page || initialPage
        this.totalRows = cachedPage.totalRows || 0
        this.currentColCount = cachedPage.columns.length
        this.currentMetricsTruncated = false
        this.currentPageRowCount = Array.isArray(cachedPage.rows) ? cachedPage.rows.length : 0
        const warmCaps = getDriverCapabilities(conn?.driver || 'sqlite', { readOnly })
        this.currentCanEdit = Boolean(cachedPage.canEdit) && warmCaps.canEditGrid
        this.dataGrid?.setContextMeta(
          this.activeTable,
          conn?.driver || 'sqlite',
          connectionId,
          this.activeSchema || ''
        )
        this.dataGrid?.setData({ ...cachedPage, canEdit: this.currentCanEdit })
        const totalPages = Math.max(1, Math.ceil(this.totalRows / this.pageSize))
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = readOnly
            ? t('studio.grid.tableReadOnlyBadge', { table: this.activeTable })
            : this.activeTable
        }
        if (this.gridPageInfoEl) {
          this.gridPageInfoEl.textContent = t('studio.grid.pageCounter', {
            page: this.currentPage,
            totalPages,
            totalRows: this.totalRows,
          })
        }
        this.updateStatus(
          this.activeTable
            ? t('studio.status.readyTable', { table: this.activeTable })
            : t('studio.status.ready'),
          formatGridStatusMetrics(this.totalRows, this.currentColCount)
        )
        this.updatePaginationButtons()
        this.consumePendingScrollState()
        await this.loadTableData(connectionId, this.activeTable, initialPage, undefined, true)
        if (this.isDestroyed || reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
          return
        }
        if (this.activeViewMode === 'inspector') {
          void this.loadActiveTableSchema()
        }
        void this.prefetchAutocompleteSchema(connectionId, tabularNames, reqToken)
        this.consumePendingImportAction()
        return
      }
      if (bootCache && bootCache.activeConnectionId === connectionId) {
        this.pendingBootDataCache = null
      }

      if (this.shouldSyncMetadataHeaders()) {
        const notifyDocument = this.shouldNotifyAutomaticMetadataChange()
        const resolvedHeaderSchema = this.selectedSchema || this.activeSchema
        if (resolvedHeaderSchema) {
          this.updateMetadataHeader('schema', resolvedHeaderSchema, notifyDocument)
        }
        if (this.activeTable) {
          this.updateMetadataHeader('table', this.activeTable, notifyDocument)
        }
      }
      this.saveStudioViewState(true)
      this.saveStudioDataCache()

      if (!hasActiveSqlResult) {
        await this.loadTableData(connectionId, this.activeTable, initialPage)
        if (this.isDestroyed || reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
          return
        }
      }

      if (this.activeViewMode === 'inspector') {
        void this.loadActiveTableSchema()
      }

      void this.prefetchAutocompleteSchema(connectionId, tabularNames, reqToken)
      this.consumePendingImportAction()
    } catch (err: unknown) {
      if (this.isDestroyed || reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) {
        return
      }
      this.isIntrospectingSchema = false
      const rawMessage = err instanceof Error ? err.message : String(err)
      const msg = localizeConnectionCredentialError(rawMessage) ?? rawMessage
      this.schemaError = msg
      this.renderSidebarObjects()
      const connLabel = this.formatConnectionLabel(connectionId)
      const connPart = connLabel ? ` (${connLabel})` : ''
      this.dataGrid?.setEmptyMessage(t('studio.sidebar.schemaFailedMsg', { connPart, message: msg }))
      this.showQueryBanner('error', t('studio.sidebar.schemaErrorTitle'), msg, {
        source: 'schema',
        connectionId,
        onRetry: () => {
          void this.introspectSchema(connectionId, preservePage)
        },
      })
      this.updatePaginationButtons()
      this.updateStatus(t('studio.sidebar.schemaMsg', { connPart, message: msg }))
    }
  }

  private renderQueryBannerDom(banner: ResultBannerState, onRetry?: (() => void) | null): void {
    if (!this.queryBannerEl || !this.queryBannerTitleEl || !this.queryBannerDetailEl) return
    this.queryBannerEl.className = `datanoa-query-banner ${banner.kind}`
    this.queryBannerEl.setAttribute('role', banner.kind === 'error' ? 'alert' : 'status')
    this.queryBannerTitleEl.textContent = banner.title
    this.queryBannerDetailEl.textContent = banner.detail
    this.queryBannerDetailEl.style.display = banner.detail ? 'block' : 'none'
    if (this.queryBannerCopyBtn) {
      this.lastQueryErrorText = banner.kind === 'error' ? banner.errorText || banner.detail || banner.title : ''
      this.queryBannerCopyBtn.style.display = banner.kind === 'error' ? 'inline-flex' : 'none'
    }
    if (this.queryBannerReportBtn) {
      this.queryBannerReportBtn.style.display = banner.kind === 'error' ? 'inline-flex' : 'none'
    }
    this.queryBannerRetryHandler = onRetry ?? null
    if (this.queryBannerRetryBtn) {
      this.queryBannerRetryBtn.textContent = this.queryBannerRetryLabel || t('common.retry')
      this.queryBannerRetryBtn.style.display = onRetry ? 'inline-flex' : 'none'
    }
    const targetConnId = banner.connectionId ?? this.activeConnectionId
    const canEditTargetConn = Boolean(
      banner.kind === 'error' &&
        targetConnId &&
        (banner.source === 'schema' || banner.source === 'connection' || banner.tlsRemedy) &&
        this.connections.some((c) => c.id === targetConnId)
    )
    this.queryBannerEditConnHandler =
      canEditTargetConn && targetConnId
        ? () => {
            const latestConn = this.connections.find((c) => c.id === targetConnId)
            if (latestConn) {
              this.openConnectionModal(
                latestConn,
                banner.tlsRemedy ? { focusSection: 'tls' } : undefined
              )
            }
          }
        : null
    if (this.queryBannerEditConnBtn) {
      this.queryBannerEditConnBtn.textContent = banner.tlsRemedy
        ? t('studio.banner.changeEncryption')
        : t('studio.banner.editConnection')
      this.queryBannerEditConnBtn.style.display = canEditTargetConn ? 'inline-flex' : 'none'
    }
    if (this.queryBannerBackBtn) {
      const canReturn = Boolean(
        banner.showBackToTable && this.activeConnectionId && this.activeTable
      )
      this.queryBannerBackBtn.style.display = canReturn ? 'inline-flex' : 'none'
    }
    if (this.queryBannerFixAiBtn) {
      const canFix = banner.kind === 'error' && Boolean(banner.failedSql?.trim())
      this.queryBannerFixAiBtn.style.display = canFix ? 'inline-flex' : 'none'
    }
  }

  private setQueryBannerVisible(visible: boolean): void {
    if (!this.queryBannerEl) return
    const wasVisible = this.queryBannerEl.style.display !== 'none'
    this.queryBannerEl.style.display = visible ? 'flex' : 'none'
    if (wasVisible !== visible && isGridVisibleMode(this.activeViewMode)) {
      this.dataGrid?.handleViewportResize()
    }
  }

  private shouldShowActiveBannerInViewMode(): boolean {
    if (this.isGridPaneCollapsedInActiveMode()) return false
    return shouldShowQueryBannerForMode(
      this.activeViewMode,
      this.isShowingSqlResult,
      this.activeResultBannerState
    )
  }

  private syncQueryBannerForViewMode(): void {
    this.renderExplainAiForActiveTab()
    if (!this.queryBannerEl) {
      this.renderAiFixPanel()
      return
    }
    if (!this.shouldShowActiveBannerInViewMode() || !this.activeResultBannerState) {
      this.setQueryBannerVisible(false)
      this.renderAiFixPanel()
      return
    }
    this.renderQueryBannerDom(this.activeResultBannerState, this.queryBannerRetryHandler)
    this.setQueryBannerVisible(true)
    this.renderAiFixPanel()
  }

  private getAiRoleStatus(role: AiRole): AiRoleStatus | AiStatusSnapshot | null {
    const snap = this.aiStatus
    if (!snap) return null
    return snap.roles?.[role] ?? snap
  }

  private isAiInlineReady(): boolean {
    const auto = this.getAiRoleStatus('autocomplete')
    return Boolean(auto?.enabled && auto.state !== 'off' && auto.state !== 'setup')
  }

  private isExplainAiConfiguredAndEnabled(): boolean {
    const exp = this.getAiRoleStatus('explain')
    return Boolean(exp?.enabled && exp.state !== 'off' && exp.state !== 'setup')
  }

  private applyAiStatus(snapshot: AiStatusSnapshot | null): void {
    const wasReady = this.isAiInlineReady()
    this.aiStatus = snapshot
    if (this.aiBtn) {
      const badge = renderAiStatusButtonContent(this.aiBtn, snapshot)
      this.aiBtn.className = `datanoa-btn datanoa-btn-sm datanoa-ai-toolbar-btn datanoa-status-ai-btn tone-${badge.tone}`
    }
    this.syncAiBusyState()
    const nowReady = this.isAiInlineReady()
    if (!nowReady) {
      this.sqlConsole?.clearAiGhost()
    } else if (!wasReady && this.activeConnectionId) {
      this.sqlConsole?.notifyAiAvailabilityChanged()
    }
    this.renderExplainAiForActiveTab()
    if (this.aiFixState && this.aiFixState.phase !== 'hidden') {
      this.renderAiFixPanel()
    }
  }

  private async hydrateAiStatus(): Promise<void> {
    try {
      const snapshot = await this.requestPlugin<AiStatusSnapshot>('ai.status.get')
      if (!this.isDestroyed) {
        this.applyAiStatus(snapshot)
      }
    } catch {
      // Ignore if worker not ready or running under test mock
    }
  }

  private async openAiSettingsModal(initialRole?: AiRole): Promise<void> {
    await openSharedAiConfigModal({
      rpc: (name, input, opts) => this.requestPlugin(name, input, opts),
      saveSettings: (patch, opts) =>
        saveOrcaSettingsPatch(patch, {
          ...opts,
          scheduleHost: (method, fn, hostOpts) => this.scheduleHostCall(method, fn, hostOpts),
        }),
      initialStatus: this.aiStatus,
      ...(initialRole ? { initialRole } : {}),
      onStatusUpdated: (snapshot) => this.applyAiStatus(snapshot),
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, onDismiss),
      closeModal: () => this.closeActiveModal(),
    })
  }

  private syncAiBusyState(): void {
    const busy = this.aiFixState?.phase === 'loading' || this.explainAiLoadingTarget !== null
    this.aiBtn?.classList.toggle('is-ai-busy', busy)
  }

  private renderExplainAiForActiveTab(): void {
    this.syncAiBusyState()
    if (!this.explainAiEl) return
    const wasHidden = this.explainAiEl.hidden
    const tab = this.consoleTabs?.getActiveTab()
    const idx = this.activeResultSetIndex
    const res = tab?.lastResult
    const sets = res ? getEffectiveResultSets(res, tab.executedSql || '') : []
    const rs = sets[idx]
    const rsState = tab?.resultStates?.[idx]
    const gridVisible = !this.gridAreaEl || this.gridAreaEl.style.display !== 'none'
    const isExplain = Boolean(
      this.isShowingSqlResult &&
        this.activeQueryResult !== null &&
        gridVisible &&
        tab &&
        res &&
        rs &&
        !rs.isError &&
        rsState?.banner?.isExplain
    )

    const explainRole = this.getAiRoleStatus('explain')
    const explainReady = this.isExplainAiConfiguredAndEnabled()

    if (!isExplain || !tab || !rsState) {
      this.gridAreaEl?.classList.remove('has-explain-ai-panel')
      if (!wasHidden) {
        renderSharedExplainAiPanel(
          this.explainAiEl,
          {
            phase: 'hidden',
            aiEnabled: Boolean(explainRole?.enabled),
            aiReady: explainReady,
            explainLanguage: this.aiStatus?.explainLanguage || 'auto',
          },
          {
            onAnalyze: () => {},
            onConfigureAi: () => {},
            onCancel: () => {},
            onApplySql: () => {},
            onOpenNewTab: () => {},
            onCopyText: () => {},
            onToggleCollapsed: () => {},
          }
        )
        this.dataGrid?.handleViewportResize()
      }
      return
    }

    const explainMeta = res ? this.explainMetaByResult.get(res) : undefined
    const originConnId = explainMeta?.connectionId ?? tab.executedConnectionId ?? this.activeConnectionId
    const explainConn = originConnId
      ? this.connections.find((c) => c.id === originConnId)
      : undefined
    const resolvedDialect = explainConn?.driver ?? explainMeta?.dialect ?? 'sqlite'
    const resolvedActiveSchema = explainMeta
      ? explainMeta.activeSchema
      : (this.selectedSchema || this.activeSchema)
    const rawPlanText =
      rs.explainPlan?.rawText ||
      explainMeta?.rawPlanTexts?.[idx] ||
      this.formatRawExplainRowsText(rs.columns || [], rs.rows || [])
    const isLoading = Boolean(
      this.explainAiLoadingTarget &&
        this.explainAiLoadingTarget.tabId === tab.id &&
        this.explainAiLoadingTarget.resultSetIndex === idx &&
        this.explainAiLoadingTarget.originLastResult === res
    )
    const phase: ExplainAiPanelState['phase'] = resolveExplainAiPhase(
      isLoading,
      rsState.explainAnalysisError,
      rsState.explainAnalysis
    )
    this.gridAreaEl?.classList.toggle('has-explain-ai-panel', !rsState.explainAnalysisCollapsed)

    const explainViewKey = `${tab.id}:${idx}`
    const explainViewMode =
      this.explainViewModeByTab.get(explainViewKey) ?? (rs.explainPlan ? 'visual' : 'raw')
    const explainPanelState: ExplainAiPanelState = {
      phase,
      aiEnabled: Boolean(explainRole?.enabled),
      aiReady: explainReady,
      explainLanguage: this.aiStatus?.explainLanguage || 'auto',
      dialect: resolvedDialect,
      destination: explainRole?.destination,
      host: explainRole?.host,
      colorTag: explainConn?.colorTag ?? explainMeta?.colorTag,
      aiPolicy: explainConn?.aiPolicy ?? explainMeta?.aiPolicy,
      activeSchema: resolvedActiveSchema,
      explainPlan: rs.explainPlan ?? null,
      rawPlanText,
      explainViewMode,
      result: rsState.explainAnalysis ?? null,
      error: rsState.explainAnalysisError ?? null,
      collapsed: Boolean(rsState.explainAnalysisCollapsed),
    }

    renderSharedExplainAiPanel(
      this.explainAiEl,
      explainPanelState,
      {
        onAnalyze: (opts) => {
          void this.runExplainAiAnalysis(tab.id, idx, opts)
        },
        onExplainViewChange: (view) => {
          explainPanelState.explainViewMode = view
          this.explainViewModeByTab.set(explainViewKey, view)
        },
        onConfigureAi: () => {
          void this.openAiSettingsModal('explain')
        },
        onCancel: () => {
          this.explainAiSeq += 1
          this.explainAiAbort?.abort()
          this.explainAiAbort = null
          this.explainAiLoadingTarget = null
          this.renderExplainAiForActiveTab()
        },
        onApplySql: (sql: string) => {
          const sqlConsole = this.sqlConsole
          if (
            !sqlConsole ||
            this.activeConnectionId !== originConnId ||
            this.consoleTabs.getActiveTabId() !== tab.id
          ) {
            return
          }
          const latestRsState = this.consoleTabs.getResultTabState(idx, tab.id) ?? rsState
          const replaceFn:
            | ((
                target: {
                  from: number
                  to: number
                  originalSlice?: string
                  fallbackSql?: string
                  statementIndex?: number
                  totalStatements?: number
                  preserveOtherStatements?: boolean
                },
                nextSql: string,
                dialect?: SqlDialectType
              ) => boolean)
            | undefined = sqlConsole.replaceSqlRange
          const target = {
            ...(latestRsState.explainTargetRange ?? { from: -1, to: -1 }),
            fallbackSql: latestRsState.statementSql,
            preserveOtherStatements: true,
          }
          const prevDoc = sqlConsole.getText()
          const dialect = explainConn?.driver || this.getActiveConnection()?.driver || 'sqlite'
          const expectedEdit = resolveSqlReplacementSpan(prevDoc, target, sql, dialect)
          if (typeof replaceFn === 'function') {
            const replaced = replaceFn.call(sqlConsole, target, sql, dialect)
            if (!replaced) {
              this.updateStatus(t('studio.ai.optimizeMultiStatementMismatch'))
              return
            }
          } else {
            if (!expectedEdit) {
              this.updateStatus(t('studio.ai.optimizeMultiStatementMismatch'))
              return
            }
            sqlConsole.setText(
              `${prevDoc.slice(0, expectedEdit.from)}${expectedEdit.insert}${prevDoc.slice(expectedEdit.to)}`
            )
          }
          if (expectedEdit) {
            this.remapTabResultTargetsAfterEdit(
              tab.id,
              expectedEdit.from,
              expectedEdit.to,
              expectedEdit.insert.length
            )
            if (!latestRsState.explainTargetRange) {
              const postState = this.consoleTabs.getResultTabState(idx, tab.id) ?? latestRsState
              const totalStmts =
                dialect === 'redis'
                  ? 1
                  : Math.max(sets.length, splitSqlStatements(prevDoc, dialect).length)
              this.consoleTabs.setResultTabState(
                idx,
                {
                  ...postState,
                  explainTargetRange: {
                    from: -1,
                    to: -1,
                    originalSlice: prevDoc.slice(expectedEdit.from, expectedEdit.to),
                    statementIndex: idx,
                    totalStatements: totalStmts,
                    preserveOtherStatements: true,
                  },
                },
                tab.id
              )
            }
          }
          this.saveActiveConsoleTabState()
          const latestDoc = sqlConsole.getText()
          this.documentSession?.change?.(this.composeSerializedDocument(latestDoc))
          this.saveStudioViewState(false)
          sqlConsole.focus()
          this.updateStatus(t('studio.ai.replacedWithOptimized'))
        },
        onOpenNewTab: (sql: string) => {
          this.addConsoleTab()
          this.sqlConsole?.setText(sql)
          this.saveActiveConsoleTabState()
          this.saveStudioViewState(false)
          this.sqlConsole?.focus()
          this.updateStatus(t('studio.ai.openedOptimizedTab'))
        },
        onCopyText: async (text: string, label?: string) => {
          const copied = await copyTextToClipboardAsync(text)
          if (this.isDestroyed) return
          const targetLabel = label || t('studio.ai.copyLabelText')
          this.updateStatus(
            copied
              ? t('studio.ai.copiedLabel', { label: targetLabel })
              : t('studio.ai.copyLabelFailed', { label: targetLabel })
          )
        },
        onToggleCollapsed: () => {
          const cur = this.consoleTabs.getResultTabState(idx, tab.id)
          if (!cur) return
          this.consoleTabs.setResultTabState(
            idx,
            { ...cur, explainAnalysisCollapsed: !cur.explainAnalysisCollapsed },
            tab.id
          )
          this.renderExplainAiForActiveTab()
          this.dataGrid?.handleViewportResize()
        },
        resizeEdge: 'top',
        onResize: () => {
          this.dataGrid?.handleViewportResize()
        },
      }
    )

    if (wasHidden || phase === 'ready' || phase === 'error') {
      this.dataGrid?.handleViewportResize()
    }
  }

  private async runExplainAiAnalysis(
    tabId: string,
    resultSetIndex: number,
    options?: { confirmed?: boolean; activeSchema?: string }
  ): Promise<void> {
    const tab = this.consoleTabs.getTabs().find((t) => t.id === tabId)
    if (!tab?.lastResult) return
    const originLastResult = tab.lastResult
    const sets = getEffectiveResultSets(originLastResult, tab.executedSql || '')
    const rs = sets[resultSetIndex]
    const rsState = tab.resultStates?.[resultSetIndex]
    if (!rs || rs.isError || !rsState) return

    const explainViewKey = `${tabId}:${resultSetIndex}`
    if (!this.isExplainAiConfiguredAndEnabled()) {
      this.explainAiSeq += 1
      this.explainAiAbort?.abort()
      this.explainAiAbort = null
      this.explainAiLoadingTarget = null
      this.explainViewModeByTab.set(explainViewKey, 'ai')
      this.consoleTabs.setResultTabState(
        resultSetIndex,
        {
          ...rsState,
          explainAnalysisError: t('studio.ai.explainNotConfigured'),
          explainAnalysisCollapsed: false,
        },
        tabId
      )
      this.renderExplainAiForActiveTab()
      return
    }

    const sql = rsState.statementSql || rs.sql || tab.executedSql || ''
    if (containsSensitiveSqlText(sql)) {
      this.explainAiSeq += 1
      this.explainAiAbort?.abort()
      this.explainAiAbort = null
      this.explainAiLoadingTarget = null
      this.explainViewModeByTab.set(explainViewKey, 'ai')
      this.consoleTabs.setResultTabState(
        resultSetIndex,
        {
          ...rsState,
          explainAnalysisError: t('studio.ai.analyzeSensitiveBlocked'),
          explainAnalysisCollapsed: false,
        },
        tabId
      )
      this.renderExplainAiForActiveTab()
      return
    }

    this.explainAiAbort?.abort()
    const ac = new AbortController()
    this.explainAiAbort = ac
    const seq = ++this.explainAiSeq
    this.explainAiLoadingTarget = { tabId, resultSetIndex, originLastResult }
    this.explainViewModeByTab.set(explainViewKey, 'ai')
    this.consoleTabs.setResultTabState(
      resultSetIndex,
      { ...rsState, explainAnalysisError: null, explainAnalysisCollapsed: false },
      tabId
    )
    this.renderExplainAiForActiveTab()

    const explainMeta = this.explainMetaByResult.get(originLastResult)
    const connId =
      explainMeta?.connectionId ?? tab.executedConnectionId ?? this.activeConnectionId ?? ''
    const conn = connId ? this.connections.find((c) => c.id === connId) : undefined
    const resolvedDialect = conn?.driver ?? explainMeta?.dialect ?? 'sqlite'
    const uiLocale = getLocale()

    try {
      const resolvedActiveSchema =
        options?.activeSchema ??
        (explainMeta ? explainMeta.activeSchema : (this.selectedSchema ?? this.activeSchema))
      const explainPayload = {
        connectionId: connId,
        fromConnection: true,
        dialect: resolvedDialect,
        sql,
        planColumns: rs.columns.map((c) => ({ name: c.name, type: c.type || '' })),
        planRows: rs.rows,
        ...(rs.explainPlan ? { explainPlan: rs.explainPlan } : {}),
        ...(resolvedActiveSchema ? { activeSchema: resolvedActiveSchema } : {}),
        ...(options?.confirmed !== undefined ? { confirmed: options.confirmed } : {}),
        language: this.aiStatus?.explainLanguage || 'auto',
        uiLocale,
      }
      const result = await this.requestPlugin<AiExplainAnalysisResult>(
        'ai.explainAnalyze',
        explainPayload,
        { signal: ac.signal, timeoutMs: 65_000 }
      )
      if (this.isDestroyed || seq !== this.explainAiSeq || ac.signal.aborted) return
      const tabNow = this.consoleTabs.getTabs().find((t) => t.id === tabId)
      if (!tabNow || tabNow.lastResult !== originLastResult) return
      const latest = this.consoleTabs.getResultTabState(resultSetIndex, tabId) ?? rsState
      this.consoleTabs.setResultTabState(
        resultSetIndex,
        {
          ...latest,
          explainAnalysis: result,
          explainAnalysisError: null,
          explainAnalysisCollapsed: false,
        },
        tabId
      )
    } catch (err: unknown) {
      if (this.isDestroyed || seq !== this.explainAiSeq || ac.signal.aborted) return
      const tabNow = this.consoleTabs.getTabs().find((t) => t.id === tabId)
      if (!tabNow || tabNow.lastResult !== originLastResult) return
      const msg = err instanceof Error ? err.message : String(err)
      const latest = this.consoleTabs.getResultTabState(resultSetIndex, tabId) ?? rsState
      this.consoleTabs.setResultTabState(
        resultSetIndex,
        { ...latest, explainAnalysisError: msg, explainAnalysisCollapsed: false },
        tabId
      )
    } finally {
      if (this.explainAiAbort === ac) {
        this.explainAiAbort = null
      }
      if (
        this.explainAiLoadingTarget?.tabId === tabId &&
        this.explainAiLoadingTarget?.resultSetIndex === resultSetIndex &&
        this.explainAiLoadingTarget?.originLastResult === originLastResult
      ) {
        this.explainAiLoadingTarget = null
      }
      if (!this.isDestroyed) {
        this.renderExplainAiForActiveTab()
        if (!ac.signal.aborted) {
          void this.hydrateAiStatus()
        }
      }
    }
  }

  private clearAiFixPanel(): void {
    this.aiFixSeq += 1
    this.aiFixAbort?.abort()
    this.aiFixAbort = null
    this.aiFixState = null
    this.renderAiFixPanel()
  }

  private renderAiFixPanel(): void {
    this.syncAiBusyState()
    if (!this.aiFixEl) return
    const wasHidden = this.aiFixEl.hidden
    const current = this.aiFixState
    const visible = Boolean(
      current &&
        current.phase !== 'hidden' &&
        this.shouldShowActiveBannerInViewMode() &&
        this.activeResultBannerState?.kind === 'error'
    )

    const explainRole = this.getAiRoleStatus('explain')
    const explainReady = this.isExplainAiConfiguredAndEnabled()

    if (!visible || !current) {
      if (!wasHidden) {
        renderSharedAiFixPanel(
          this.aiFixEl,
          {
            phase: 'hidden',
            aiEnabled: Boolean(explainRole?.enabled),
            aiReady: explainReady,
          },
          {
            onReplaceQuery: () => {},
            onCopySql: () => {},
            onRetry: () => {},
            onCancel: () => {},
            onDismiss: () => {},
            onConfigureAi: () => {},
          }
        )
        if (isGridVisibleMode(this.activeViewMode)) {
          this.dataGrid?.handleViewportResize()
        }
      }
      return
    }

    const fixConnId = current.executedConnectionId ?? current.originConnectionId
    const fixConn = fixConnId
      ? this.connections.find((c) => c.id === fixConnId)
      : undefined
    const fixDialect = fixConn?.driver || 'sqlite'
    renderSharedAiFixPanel(
      this.aiFixEl,
      {
        phase: current.phase,
        aiEnabled: Boolean(explainRole?.enabled),
        aiReady: explainReady,
        dialect: fixDialect,
        destination: explainRole?.destination,
        host: explainRole?.host,
        colorTag: fixConn?.colorTag,
        aiPolicy: fixConn?.aiPolicy,
        pendingConfirm: Boolean(current.pendingConfirm),
        result: current.result,
        error: current.error,
      },
      {
        onReplaceQuery: (sql: string) => {
          if (
            !this.sqlConsole ||
            this.activeConnectionId !== current.originConnectionId ||
            this.consoleTabs.getActiveTabId() !== current.originTabId
          ) {
            this.clearAiFixPanel()
            return
          }
          const target = current.fixTargetRange
            ? { ...current.fixTargetRange, fallbackSql: current.failedSql, preserveOtherStatements: true }
            : { from: -1, to: -1, fallbackSql: current.failedSql, preserveOtherStatements: true }
          const prevDoc = this.sqlConsole.getText()
          const expectedEdit = resolveSqlReplacementSpan(prevDoc, target, sql, fixDialect)
          const replaced = this.sqlConsole.replaceSqlRange(target, sql, fixDialect)
          if (!replaced) {
            this.updateStatus(t('studio.ai.fixMultiStatementMismatch'))
            return
          }
          if (expectedEdit) {
            this.remapTabResultTargetsAfterEdit(
              current.originTabId,
              expectedEdit.from,
              expectedEdit.to,
              expectedEdit.insert.length
            )
          }
          const nextDoc = this.sqlConsole.getText()
          this.consoleTabs.updateActiveSql(nextDoc, this.sqlConsole.getCursorOffset())
          this.documentSession?.change?.(this.composeSerializedDocument(nextDoc))
          this.saveStudioViewState(false)
          this.clearAiFixPanel()
          this.updateStatus(t('studio.ai.replacedWithFix'))
        },
        onCopySql: async (sql: string) => {
          const copied = await copyTextFallback(sql)
          if (this.isDestroyed) return
          this.updateStatus(
            copied ? t('studio.ai.copiedFixedSql') : t('studio.ai.copyFixedSqlFailed')
          )
        },
        onFixQuery: (fixOpts) => {
          void this.handleFixWithAiClick(fixOpts)
        },
        onRetry: (fixOpts) => {
          void this.handleFixWithAiClick(fixOpts)
        },
        onCancel: () => {
          this.clearAiFixPanel()
        },
        onDismiss: () => {
          this.clearAiFixPanel()
        },
        onConfigureAi: () => {
          void this.openAiSettingsModal('explain')
        },
        resizeEdge: 'bottom',
        onResize: () => {
          this.dataGrid?.handleViewportResize()
        },
      }
    )

    if ((wasHidden || current.phase === 'ready' || current.phase === 'error') && isGridVisibleMode(this.activeViewMode)) {
      this.dataGrid?.handleViewportResize()
    }
  }

  private async handleFixWithAiClick(options?: { confirmed?: boolean }): Promise<void> {
    const banner = this.activeResultBannerState
    if (!banner || banner.kind !== 'error') return
    const failedSql = String(banner.failedSql || '').trim()
    if (!failedSql) return

    const errorMessage = banner.errorText || banner.detail || banner.title || t('studio.query.failed')
    const fixTargetRange = banner.fixTargetRange ?? null
    const originTabId = this.consoleTabs.getActiveTabId()
    const originResultSetIndex = this.activeResultSetIndex
    const originConnectionId = this.activeConnectionId
    const originLastResult = this.activeQueryResult

    if (!this.isExplainAiConfiguredAndEnabled()) {
      this.aiFixSeq += 1
      this.aiFixAbort?.abort()
      this.aiFixAbort = null
      this.aiFixState = {
        phase: 'error',
        result: null,
        error: t('studio.ai.fixNotConfigured'),
        failedSql,
        errorMessage,
        fixTargetRange,
        originTabId,
        originResultSetIndex,
        originConnectionId,
        originLastResult,
      }
      this.renderAiFixPanel()
      return
    }

    const activeTab = this.consoleTabs.getActiveTab()
    const recordedConnId =
      (activeTab?.executedConnectionId && activeTab.executedConnectionId.length > 0
        ? activeTab.executedConnectionId
        : undefined) ??
      (typeof banner.connectionId === 'string' && banner.connectionId.length > 0
        ? banner.connectionId
        : undefined)
    const lookupConnId = recordedConnId ?? originConnectionId
    const conn = lookupConnId
      ? this.connections.find((c) => c.id === lookupConnId)
      : undefined
    const executedConnectionId = recordedConnId ?? conn?.id ?? originConnectionId

    const rawPolicy = conn?.aiPolicy
    const rawTag = String(conn?.colorTag || '').trim().toLowerCase()
    const effectivePolicy =
      rawPolicy === 'never' || rawPolicy === 'ask' || rawPolicy === 'allow'
        ? rawPolicy
        : rawTag === 'prod' || rawTag === 'production'
          ? 'ask'
          : 'allow'

    if (effectivePolicy === 'never') {
      this.aiFixSeq += 1
      this.aiFixAbort?.abort()
      this.aiFixAbort = null
      this.aiFixState = {
        phase: 'error',
        result: null,
        error: t('studio.ai.disabledByPolicy'),
        failedSql,
        errorMessage,
        fixTargetRange,
        originTabId,
        originResultSetIndex,
        originConnectionId,
        executedConnectionId,
        originLastResult,
      }
      this.renderAiFixPanel()
      return
    }

    if (effectivePolicy === 'ask' && options?.confirmed !== true) {
      this.aiFixSeq += 1
      this.aiFixAbort?.abort()
      this.aiFixAbort = null
      this.aiFixState = {
        phase: 'idle',
        pendingConfirm: true,
        result: null,
        error: null,
        failedSql,
        errorMessage,
        fixTargetRange,
        originTabId,
        originResultSetIndex,
        originConnectionId,
        executedConnectionId,
        originLastResult,
      }
      this.renderAiFixPanel()
      return
    }

    if (containsSensitiveSqlText(failedSql) || containsSensitiveSqlText(errorMessage)) {
      this.aiFixSeq += 1
      this.aiFixAbort?.abort()
      this.aiFixAbort = null
      this.aiFixState = {
        phase: 'error',
        result: null,
        error: t('studio.ai.fixSensitiveBlocked'),
        failedSql,
        errorMessage,
        fixTargetRange,
        originTabId,
        originResultSetIndex,
        originConnectionId,
        executedConnectionId,
        originLastResult,
      }
      this.renderAiFixPanel()
      return
    }

    this.aiFixAbort?.abort()
    const ac = new AbortController()
    this.aiFixAbort = ac
    const seq = ++this.aiFixSeq

    this.aiFixState = {
      phase: 'loading',
      result: null,
      error: null,
      failedSql,
      errorMessage,
      fixTargetRange,
      originTabId,
      originResultSetIndex,
      originConnectionId,
      executedConnectionId,
      originLastResult,
    }
    this.renderAiFixPanel()

    const isSameActiveConn = conn?.id === this.activeConnectionId
    const uiLocale = getLocale()

    try {
      const result = await this.requestPlugin<AiFixQueryResult>(
        'ai.fixQuery',
        {
          connectionId: executedConnectionId ?? '',
          fromConnection: true,
          dialect: conn?.driver || 'sqlite',
          sql: failedSql,
          errorMessage,
          activeSchema: isSameActiveConn ? this.selectedSchema : undefined,
          activeTable: isSameActiveConn ? (this.activeTable ?? undefined) : undefined,
          schemaMap: isSameActiveConn ? this.schemaMap : {},
          ...(options?.confirmed === true ? { confirmed: true } : {}),
          language: this.aiStatus?.explainLanguage || 'auto',
          uiLocale,
        },
        { signal: ac.signal, timeoutMs: 65_000 }
      )
      if (
        this.isDestroyed ||
        seq !== this.aiFixSeq ||
        ac.signal.aborted ||
        this.activeConnectionId !== originConnectionId ||
        this.consoleTabs.getActiveTabId() !== originTabId ||
        this.activeResultSetIndex !== originResultSetIndex ||
        this.activeQueryResult !== originLastResult
      ) {
        return
      }
      this.aiFixState = {
        phase: 'ready',
        result,
        error: null,
        failedSql,
        errorMessage,
        fixTargetRange,
        originTabId,
        originResultSetIndex,
        originConnectionId,
        executedConnectionId,
        originLastResult,
      }
      if (originLastResult !== null) {
        const curState = this.consoleTabs.getResultTabState(originResultSetIndex, originTabId)
        if (curState) {
          this.consoleTabs.setResultTabState(
            originResultSetIndex,
            { ...curState, aiFixResult: result, aiFixError: null },
            originTabId
          )
        }
      }
      this.renderAiFixPanel()
    } catch (err: unknown) {
      if (
        this.isDestroyed ||
        seq !== this.aiFixSeq ||
        ac.signal.aborted ||
        this.activeConnectionId !== originConnectionId ||
        this.consoleTabs.getActiveTabId() !== originTabId ||
        this.activeResultSetIndex !== originResultSetIndex ||
        this.activeQueryResult !== originLastResult
      ) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.aiFixState = {
        phase: 'error',
        result: null,
        error: msg,
        failedSql,
        errorMessage,
        fixTargetRange,
        originTabId,
        originResultSetIndex,
        originConnectionId,
        executedConnectionId,
        originLastResult,
      }
      if (originLastResult !== null) {
        const curState = this.consoleTabs.getResultTabState(originResultSetIndex, originTabId)
        if (curState) {
          this.consoleTabs.setResultTabState(
            originResultSetIndex,
            { ...curState, aiFixResult: null, aiFixError: msg },
            originTabId
          )
        }
      }
      this.renderAiFixPanel()
    } finally {
      if (this.aiFixAbort === ac) {
        this.aiFixAbort = null
      }
      if (!this.isDestroyed && !ac.signal.aborted) {
        void this.hydrateAiStatus()
      }
    }
  }

  private remapTabResultTargetsAfterEdit(
    tabId: string,
    editFrom: number,
    editTo: number,
    insertLen: number
  ): void {
    const tab = this.consoleTabs.getTabs().find((t) => t.id === tabId)
    if (tab?.resultStates) {
      for (const [idxStr, st] of Object.entries(tab.resultStates)) {
        if (!st) continue
        let changed = false
        let nextBanner = st.banner
        if (st.banner?.fixTargetRange) {
          const remapped = remapSqlTargetRange(st.banner.fixTargetRange, editFrom, editTo, insertLen)
          if (remapped !== st.banner.fixTargetRange) {
            nextBanner = { ...st.banner, fixTargetRange: remapped }
            changed = true
          }
        }
        let nextExplainRange = st.explainTargetRange
        if (st.explainTargetRange) {
          const remapped = remapSqlTargetRange(st.explainTargetRange, editFrom, editTo, insertLen)
          if (remapped !== st.explainTargetRange) {
            nextExplainRange = remapped
            changed = true
          }
        }
        if (changed) {
          this.consoleTabs.setResultTabState(
            Number(idxStr),
            {
              ...st,
              banner: nextBanner,
              explainTargetRange: nextExplainRange,
            },
            tabId
          )
        }
      }
    }
    if (tabId === this.consoleTabs.getActiveTabId() && this.activeResultBannerState?.fixTargetRange) {
      this.activeResultBannerState = {
        ...this.activeResultBannerState,
        fixTargetRange: remapSqlTargetRange(
          this.activeResultBannerState.fixTargetRange,
          editFrom,
          editTo,
          insertLen
        ),
      }
    }
    if (this.aiFixState?.originTabId === tabId && this.aiFixState.fixTargetRange) {
      this.aiFixState = {
        ...this.aiFixState,
        fixTargetRange: remapSqlTargetRange(
          this.aiFixState.fixTargetRange,
          editFrom,
          editTo,
          insertLen
        ),
      }
    }
  }

  private resolveResultStatementRange(
    targetSql: string,
    idx: number,
    totalSets: number,
    stmtSlices: Array<{ text: string; start: number; end: number }>,
    execRange: SqlExecutionRange | null,
    resultIndex?: number
  ): SqlFixTargetRange | null {
    if (!execRange) return null
    const normStmt = (s: string): string => s.trim().replace(/;\s*$/, '').trim()
    const targetNorm = normStmt(targetSql)
    const hasValidResultIndex =
      typeof resultIndex === 'number' &&
      Number.isInteger(resultIndex) &&
      resultIndex >= 0 &&
      resultIndex < stmtSlices.length
    const preferredIdx = hasValidResultIndex ? resultIndex : idx
    const candidateSlice = stmtSlices[preferredIdx]
    const matchingSlice =
      candidateSlice &&
      (stmtSlices.length === totalSets ||
        normStmt(candidateSlice.text) === targetNorm ||
        !targetNorm ||
        (hasValidResultIndex && normStmt(execRange.sql) === targetNorm))
        ? candidateSlice
        : null
    if (matchingSlice) {
      return {
        from: execRange.from + matchingSlice.start,
        to: execRange.from + matchingSlice.end,
        originalSlice: execRange.sql.slice(matchingSlice.start, matchingSlice.end),
        statementIndex: preferredIdx,
        totalStatements: stmtSlices.length,
        preserveOtherStatements: stmtSlices.length > 1,
      }
    }
    if (totalSets === 1 && stmtSlices.length === 1 && stmtSlices[0]) {
      const onlySlice = stmtSlices[0]
      return {
        from: execRange.from + onlySlice.start,
        to: execRange.from + onlySlice.end,
        originalSlice: execRange.sql.slice(onlySlice.start, onlySlice.end),
        statementIndex: 0,
        totalStatements: 1,
        preserveOtherStatements: true,
      }
    }
    if (totalSets === 1 && stmtSlices.length === 0) {
      return {
        from: execRange.from,
        to: execRange.to,
        originalSlice: execRange.originalSlice,
        statementIndex: 0,
        totalStatements: 1,
        preserveOtherStatements: true,
      }
    }
    return null
  }

  private attachFixTargetsToResultStates(
    states: Record<number, ResultSetTabRuntimeState>,
    res: QueryResult,
    overallSql: string,
    driver: DatabaseDriverType,
    execRange: SqlExecutionRange | null
  ): void {
    const sets = getEffectiveResultSets(res, overallSql)
    const stmtSlices =
      driver === 'redis'
        ? []
        : splitSqlStatements(execRange ? execRange.sql : overallSql, driver)
    const execErrIdx =
      typeof res.executionError?.failedStatementIndex === 'number' &&
      Number.isInteger(res.executionError.failedStatementIndex) &&
      res.executionError.failedStatementIndex >= 0
        ? res.executionError.failedStatementIndex
        : null
    const execErrStmtCount =
      typeof res.executionError?.statementCount === 'number' &&
      Number.isInteger(res.executionError.statementCount) &&
      res.executionError.statementCount > 0
        ? res.executionError.statementCount
        : null
    sets.forEach((rs, idx) => {
      const st = states[idx]
      if (!st?.banner || st.banner.kind !== 'error') return
      let failedSql = (st.statementSql || rs.sql || overallSql).trim()
      if (!failedSql) return
      const errMsg = rs.errorMessage || st.banner.errorText || st.banner.detail || ''
      let fixTargetRange: SqlFixTargetRange | null
      if (sets.length === 1 && stmtSlices.length > 1) {
        const resolved = resolveExecutionErrorFixTarget(
          execRange,
          failedSql,
          errMsg,
          stmtSlices,
          driver,
          execErrIdx,
          execErrStmtCount
        )
        failedSql = resolved.failedSql
        fixTargetRange = resolved.fixTargetRange
      } else {
        fixTargetRange = this.resolveResultStatementRange(
          failedSql,
          idx,
          sets.length,
          stmtSlices,
          execRange,
          rs.index
        )
        if (
          fixTargetRange &&
          typeof fixTargetRange.statementIndex === 'number' &&
          stmtSlices[fixTargetRange.statementIndex]
        ) {
          failedSql = stmtSlices[fixTargetRange.statementIndex].text.trim() || failedSql
        }
      }
      st.banner = {
        ...st.banner,
        failedSql,
        fixTargetRange,
      }
    })
  }

  private attachExplainTargetsToResultStates(
    states: Record<number, ResultSetTabRuntimeState>,
    res: QueryResult,
    overallSql: string,
    driver: DatabaseDriverType,
    execRange: SqlExecutionRange | null
  ): void {
    const sets = getEffectiveResultSets(res, overallSql)
    const stmtSlices =
      execRange && driver !== 'redis' ? splitSqlStatements(execRange.sql, driver) : []
    sets.forEach((rs, idx) => {
      const st = states[idx]
      if (!st) return
      const stmtSql = (st.statementSql || rs.sql || overallSql).trim()
      if (!stmtSql) return
      st.explainTargetRange = this.resolveResultStatementRange(
        stmtSql,
        idx,
        sets.length,
        stmtSlices,
        execRange,
        rs.index
      )
    })
  }

  private dismissActiveQueryBanner(): void {
    if (this.activeResultBannerState) {
      this.activeResultBannerState = { ...this.activeResultBannerState, dismissed: true }
      if (this.isShowingSqlResult) {
        const curState = this.consoleTabs.getResultTabState(this.activeResultSetIndex)
        if (curState) {
          this.consoleTabs.setResultTabState(this.activeResultSetIndex, {
            ...curState,
            banner: { ...this.activeResultBannerState },
          })
        }
      }
    }
    this.clearAiFixPanel()
    this.setQueryBannerVisible(false)
  }

  private showQueryBanner(
    kind: 'success' | 'error',
    title: string,
    detail = '',
    opts?: {
      onRetry?: () => void
      retryLabel?: string
      showBackToTable?: boolean
      isExplain?: boolean
      failedSql?: string
      fixTargetRange?: SqlFixTargetRange | null
      connectionId?: string | null
      source?: ResultBannerState['source']
    }
  ): void {
    this.clearAiFixPanel()
    const resolvedConnId = opts?.connectionId ?? this.activeConnectionId
    const resolvedTitle =
      kind === 'error' ? this.formatStudioBannerTitle(title, resolvedConnId) : title
    const tlsRemedy = kind === 'error' && this.isActionableTlsErrorText(detail || title)
    const banner: ResultBannerState = {
      kind,
      title: resolvedTitle,
      detail,
      dismissed: false,
      showBackToTable: opts?.showBackToTable,
      errorText: kind === 'error' ? detail || resolvedTitle : undefined,
      isExplain: opts?.isExplain,
      failedSql: opts?.failedSql,
      fixTargetRange: opts?.fixTargetRange ?? null,
      source: opts?.source,
      connectionId: resolvedConnId,
      tlsRemedy,
    }
    this.activeResultBannerState = banner
    this.queryBannerRetryHandler = opts?.onRetry ?? null
    this.queryBannerRetryLabel = opts?.retryLabel || ''
    if (!this.queryBannerEl || !this.queryBannerTitleEl || !this.queryBannerDetailEl) return
    this.renderQueryBannerDom(banner, opts?.onRetry ?? null)
    this.setQueryBannerVisible(this.shouldShowActiveBannerInViewMode())
  }

  private hideQueryBanner(): void {
    this.activeResultBannerState = null
    this.lastQueryErrorText = ''
    this.queryBannerRetryHandler = null
    this.queryBannerRetryLabel = ''
    this.queryBannerEditConnHandler = null
    if (this.queryBannerFixAiBtn) {
      this.queryBannerFixAiBtn.style.display = 'none'
    }
    if (this.queryBannerReportBtn) {
      this.queryBannerReportBtn.style.display = 'none'
    }
    if (this.queryBannerRetryBtn) {
      this.queryBannerRetryBtn.style.display = 'none'
    }
    if (this.queryBannerEditConnBtn) {
      this.queryBannerEditConnBtn.style.display = 'none'
    }
    if (this.queryBannerBackBtn) {
      this.queryBannerBackBtn.style.display = 'none'
    }
    this.clearAiFixPanel()
    this.setQueryBannerVisible(false)
  }

  private async applyServerFilters(): Promise<void> {
    if (this.isShowingSqlResult) {
      if (!this.activeConnectionId) {
        this.updateStatus(t('studio.filter.selectConnFirst'))
        return
      }
      const driver = this.getActiveConnection()?.driver || 'sqlite'
      let sanitizedWhere: string | undefined
      let sanitizedOrderBy: string | undefined
      try {
        sanitizedWhere = sanitizeFilterClause(this.whereInputEl?.value, driver)
        sanitizedOrderBy = sanitizeFilterClause(this.orderByInputEl?.value, driver)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        this.showQueryBanner('error', t('studio.filter.invalidClause'), msg)
        this.updateStatus(msg)
        return
      }
      const curState = this.consoleTabs.getResultTabState(this.activeResultSetIndex)
      if (curState) {
        curState.whereClause = sanitizedWhere || ''
        curState.orderByClause = sanitizedOrderBy || ''
        this.consoleTabs.setResultTabState(this.activeResultSetIndex, curState)
      }
      const rs = this.activeQueryResult?.resultSets?.[this.activeResultSetIndex]
      const baseSql = (curState?.baseStatementSql || this.activeExecutedSql || '').trim()
      const cleanBase = baseSql.replace(/;+\s*$/, '').trim()
      const isExplainTab = Boolean(curState?.banner?.isExplain)
      const isMssqlCte = driver === 'mssql' && /^\s*WITH\b/i.test(cleanBase)
      if (isMssqlCte && (sanitizedWhere || sanitizedOrderBy)) {
        this.updateStatus(t('studio.filter.activeCteError'))
        return
      }
      const canWrapSelect =
        !isExplainTab &&
        (rs ? rs.isSelect : Boolean(this.activeQueryResult?.isSelect)) &&
        /^\s*(?:WITH\b|SELECT\b)/i.test(cleanBase) &&
        driver !== 'redis'
      if (!canWrapSelect || !cleanBase) {
        if (!sanitizedWhere && !sanitizedOrderBy) {
          this.updateStatus(t('studio.filter.clearedWhereOrder'))
        } else {
          this.updateStatus(t('studio.filter.whereOnlySelect'))
        }
        return
      }
      const subqueryAlias = driver === 'oracle' ? '_datanoa_filter' : 'AS _datanoa_filter'
      const filteredSql =
        !sanitizedWhere && !sanitizedOrderBy
          ? cleanBase
          : `SELECT * FROM (${cleanBase}) ${subqueryAlias}${sanitizedWhere ? ` WHERE ${sanitizedWhere}` : ''}${sanitizedOrderBy ? ` ORDER BY ${sanitizedOrderBy}` : ''}`
      await this.refreshSingleResultSet(
        this.consoleTabs.getActiveTabId(),
        this.activeResultSetIndex,
        this.activeConnectionId,
        filteredSql,
        {
          preserveWhere: sanitizedWhere || '',
          preserveOrderBy: sanitizedOrderBy || '',
          preserveSearchMode: this.searchMode,
          preserveClientSearch: this.clientSearchEl?.value || '',
        }
      )
      return
    }
    if (!this.activeConnectionId || !this.activeTable) {
      this.updateStatus(t('studio.filter.selectTableFirst'))
      return
    }
    const driver = this.getActiveConnection()?.driver || 'sqlite'
    try {
      this.activeWhereClause = sanitizeFilterClause(this.whereInputEl?.value, driver)
      this.activeOrderByClause = sanitizeFilterClause(this.orderByInputEl?.value, driver)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.filter.invalidClause'), msg)
      this.updateStatus(msg)
      return
    }
    this.dataGrid?.clearSortIndicator()
    await this.loadTableData(this.activeConnectionId, this.activeTable, 1)
  }

  private async clearAllFilters(): Promise<void> {
    if (this.whereInputEl) this.whereInputEl.value = ''
    if (this.orderByInputEl) this.orderByInputEl.value = ''
    if (this.clientSearchEl) this.clientSearchEl.value = ''
    this.dataGrid?.setClientFilter('')
    this.dataGrid?.setFindQuery('')
    this.updateFindCounter({ total: 0, activeIndex: -1 })
    this.dataGrid?.clearClientColumnFilters()
    this.dataGrid?.clearSortIndicator()
    if (this.isShowingSqlResult) {
      const curState = this.consoleTabs.getResultTabState(this.activeResultSetIndex)
      const hadServerFilter = Boolean(curState?.whereClause || curState?.orderByClause)
      if (curState) {
        curState.whereClause = ''
        curState.orderByClause = ''
        curState.clientSearchText = ''
        curState.statementSql = curState.baseStatementSql
        this.consoleTabs.setResultTabState(this.activeResultSetIndex, curState)
      }
      if (hadServerFilter && curState?.baseStatementSql && this.activeConnectionId) {
        await this.refreshSingleResultSet(
          this.consoleTabs.getActiveTabId(),
          this.activeResultSetIndex,
          this.activeConnectionId,
          curState.baseStatementSql,
          {
            preserveWhere: '',
            preserveOrderBy: '',
            preserveSearchMode: this.searchMode,
            preserveClientSearch: '',
          }
        )
        return
      }
      this.captureActiveResultTabState()
      this.updateStatus(t('studio.filter.clearedResultFilters'))
      return
    }
    this.activeWhereClause = undefined
    this.activeOrderByClause = undefined
    if (this.activeConnectionId && this.activeTable) {
      await this.loadTableData(this.activeConnectionId, this.activeTable, 1)
    } else {
      this.updateStatus(t('studio.filter.clearedAllColFilters'))
    }
  }

  private getCurrentTableConfigKey(): string {
    return buildStudioTableKey(
      this.activeConnectionId || '',
      this.activeSchema,
      this.activeTable || ''
    )
  }

  private hasChunkedStagedBlock(): boolean {
    return (
      this.activeChunkTransferId !== null ||
      Boolean(this.dataGrid?.hasPendingPreservedDeltas?.())
    )
  }

  private releaseActiveChunkTransfer(options?: { finalizePreservedDeltas?: boolean }): void {
    const transferId = this.activeChunkTransferId
    const finalizePreservedDeltas = options?.finalizePreservedDeltas !== false
    if (!transferId) {
      if (finalizePreservedDeltas && this.dataGrid?.hasPendingPreservedDeltas?.()) {
        this.dataGrid.finalizeStreamedPreserveDeltas()
        this.updateStagedActionButtons(this.dataGrid.getStagedCount())
      }
      return
    }
    this.activeChunkTransferId = null
    if (finalizePreservedDeltas) {
      this.dataGrid?.finalizeStreamedPreserveDeltas()
      this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
    }
    if (typeof window !== 'undefined' && typeof window.orca?.plugin?.request === 'function') {
      void this.requestPlugin('data.releasePageChunks', { transferId }, { priority: 'background' }).catch(
        () => {}
      )
    }
  }

  private formatBrowsePageCounterText(
    loadedRows: number,
    totalRows: number,
    totalPages: number,
    opts: { truncated: boolean; streaming?: boolean; expectedPageRows?: number }
  ): string {
    const pageTarget =
      typeof opts.expectedPageRows === 'number' && opts.expectedPageRows > 0
        ? opts.expectedPageRows
        : totalRows
    if (opts.streaming) {
      return t('studio.grid.pageCounterStreaming', {
        page: this.currentPage,
        totalPages,
        loadedRows,
        totalRows: pageTarget,
      })
    }
    if (
      opts.truncated &&
      typeof opts.expectedPageRows === 'number' &&
      loadedRows < opts.expectedPageRows
    ) {
      return t('studio.grid.pageCounterTruncatedPartial', {
        page: this.currentPage,
        totalPages,
        loadedRows,
        totalRows: totalPages > 1 ? pageTarget : totalRows,
      })
    }
    return opts.truncated
      ? t('studio.grid.pageCounterTruncated', {
          page: this.currentPage,
          totalPages,
          totalRows,
        })
      : t('studio.grid.pageCounter', {
          page: this.currentPage,
          totalPages,
          totalRows,
        })
  }

  private async streamRemainingPageChunks(params: {
    chunkMeta: TableBrowseChunkMeta
    activePageData: TableBrowseResult
    connectionId: string
    table: string
    viewSeq: number
    loadToken: number
    totalPages: number
    expectedPageRows: number
  }): Promise<void> {
    const {
      chunkMeta,
      activePageData,
      connectionId,
      table,
      viewSeq,
      loadToken,
      totalPages,
      expectedPageRows,
    } = params
    const isStale = () =>
      this.isDestroyed ||
      viewSeq !== this.gridViewSeq ||
      loadToken !== this.tableLoadToken ||
      this.activeConnectionId !== connectionId ||
      this.activeTable !== table

    let anyCellTruncated = Boolean(chunkMeta.cellTruncated)
    let truncatedAfterLast = false

    try {
      for (let chunkIndex = 1; chunkIndex < chunkMeta.chunkCount; chunkIndex++) {
        if (isStale()) {
          if (this.activeChunkTransferId === chunkMeta.transferId) {
            this.releaseActiveChunkTransfer()
          } else if (typeof window !== 'undefined' && typeof window.orca?.plugin?.request === 'function') {
            void this.requestPlugin(
              'data.releasePageChunks',
              { transferId: chunkMeta.transferId },
              { priority: 'background' }
            ).catch(() => {})
          }
          return
        }
        const chunk = await this.requestPlugin<TableBrowseChunkResult>(
          'data.fetchPageChunk',
          { transferId: chunkMeta.transferId, chunkIndex },
          { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
        )
        if (isStale()) {
          if (this.activeChunkTransferId === chunkMeta.transferId) {
            this.activeChunkTransferId = null
            this.dataGrid?.finalizeStreamedPreserveDeltas()
            this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
          }
          if (!chunk.done && typeof window !== 'undefined' && typeof window.orca?.plugin?.request === 'function') {
            void this.requestPlugin(
              'data.releasePageChunks',
              { transferId: chunkMeta.transferId },
              { priority: 'background' }
            ).catch(() => {})
          }
          return
        }
        if (Array.isArray(chunk.rows) && chunk.rows.length > 0) {
          activePageData.rows.push(...chunk.rows)
          this.currentPageRowCount = activePageData.rows.length
          this.dataGrid?.appendRows(chunk.rows, { totalRows: this.totalRows })
        }
        if (chunk.cellTruncated) anyCellTruncated = true
        if (chunk.truncated) truncatedAfterLast = true
        const isLast = chunk.done || chunkIndex === chunkMeta.chunkCount - 1
        if (isLast) {
          if (this.activeChunkTransferId === chunkMeta.transferId) {
            this.activeChunkTransferId = null
          }
          this.dataGrid?.finalizeStreamedPreserveDeltas()
          this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
          const finalTruncated = Boolean(
            anyCellTruncated || truncatedAfterLast || activePageData.rows.length < expectedPageRows
          )
          activePageData.truncated = finalTruncated
          delete activePageData.chunkTransfer
          this.currentMetricsTruncated = finalTruncated
          if (this.gridPageInfoEl) {
            this.gridPageInfoEl.textContent = this.formatBrowsePageCounterText(
              activePageData.rows.length,
              this.totalRows,
              totalPages,
              { truncated: finalTruncated, expectedPageRows }
            )
          }
          this.updateExportDropdownOptions()
          this.saveStudioDataCache()
          if (this.activeViewMode !== 'er') {
            this.updateStatus(
              finalTruncated
                ? t('studio.grid.loadedTableTruncated', { table })
                : t('studio.grid.loadedTable', { table }),
              formatGridStatusMetrics(this.totalRows, this.currentColCount, {
                stagedCount: this.dataGrid?.getStagedCount?.() ?? 0,
                truncated: finalTruncated,
              })
            )
          }
          return
        }
        if (this.gridPageInfoEl) {
          this.gridPageInfoEl.textContent = this.formatBrowsePageCounterText(
            activePageData.rows.length,
            this.totalRows,
            totalPages,
            { truncated: true, streaming: true, expectedPageRows }
          )
        }
      }
    } catch {
      if (this.activeChunkTransferId === chunkMeta.transferId) {
        this.releaseActiveChunkTransfer()
      }
      if (isStale()) return
      this.dataGrid?.finalizeStreamedPreserveDeltas()
      activePageData.truncated = true
      delete activePageData.chunkTransfer
      this.currentMetricsTruncated = true
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent = this.formatBrowsePageCounterText(
          activePageData.rows.length,
          this.totalRows,
          totalPages,
          { truncated: true, expectedPageRows }
        )
      }
      this.updateExportDropdownOptions()
      if (this.activeViewMode !== 'er') {
        this.updateStatus(
          t('studio.grid.loadedTableTruncated', { table }),
          formatGridStatusMetrics(this.totalRows, this.currentColCount, {
            stagedCount: this.dataGrid?.getStagedCount?.() ?? 0,
            truncated: true,
          })
        )
      }
    }
  }

  private async loadTableData(
    connectionId: string,
    table: string,
    page: number,
    sort?: { column: string; direction: 'ASC' | 'DESC' },
    silent = false
  ): Promise<void> {
    if (typeof window === 'undefined' || !window.orca?.plugin?.request || this.isDestroyed) return
    const targetSchema = this.activeSchema
    const targetTableKey = buildStudioTableKey(connectionId, targetSchema, table)
    const isSameTable = this.lastLoadedTableKey === targetTableKey
    this.releaseActiveChunkTransfer({ finalizePreservedDeltas: !(isSameTable && silent) })
    const preservedScrollLeft = isSameTable ? (this.dataGrid?.getScrollLeft() ?? 0) : 0
    const viewSeq = ++this.gridViewSeq
    const loadToken = ++this.tableLoadToken
    const startImportSeq = this.stagedImportSeq
    const initialStagedCount = isSameTable ? (this.dataGrid?.getStagedCount?.() ?? 0) : 0
    this.isTableLoading = true
    this.updatePaginationButtons()
    try {
      const wasShowingSqlResult = this.isShowingSqlResult
      this.isShowingSqlResult = false
      if (!isSameTable) {
        this.loadedDataTableKey = null
      }
      this.activeQueryResult = null
      this.activeResultSetIndex = 0
      this.editableSqlTarget = null
      if (wasShowingSqlResult) {
        if (this.whereInputEl) this.whereInputEl.value = this.activeWhereClause || ''
        if (this.orderByInputEl) this.orderByInputEl.value = this.activeOrderByClause || ''
        if (this.clientSearchEl) this.clientSearchEl.value = ''
        this.dataGrid?.setClientFilter('')
        this.dataGrid?.setFindQuery('')
        this.updateFindCounter({ total: 0, activeIndex: -1 })
        this.dataGrid?.clearClientColumnFilters()
        this.dataGrid?.clearSortIndicator()
      }
      this.hideResultSetsBar()
      this.hideQueryBanner()
      this.renderExplainAiForActiveTab()
      if (!silent) {
        const loadingText = t('studio.grid.loadingTable', { table })
        this.updateStatus(loadingText)
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = loadingText
        }
        this.dataGrid?.setLoading(true, loadingText)
      }
      const payload: Record<string, unknown> = {
        connectionId,
        table,
        page,
        pageSize: this.pageSize,
      }
      if (targetSchema) payload.schema = targetSchema
      if (this.activeWhereClause) payload.whereClause = this.activeWhereClause
      if (this.activeOrderByClause) payload.orderByClause = this.activeOrderByClause
      if (sort) {
        payload.sortColumn = sort.column
        payload.sortDirection = sort.direction
      }

      const pageData = await this.requestPlugin<TableBrowseResult>('data.fetchPage', payload, {
        timeoutMs: DEFAULT_RPC_TIMEOUT_MS,
      })
      if (
        viewSeq !== this.gridViewSeq ||
        loadToken !== this.tableLoadToken ||
        this.activeConnectionId !== connectionId ||
        this.activeTable !== table
      ) {
        if (
          pageData?.chunkTransfer?.transferId &&
          typeof window !== 'undefined' &&
          typeof window.orca?.plugin?.request === 'function'
        ) {
          void this.requestPlugin(
            'data.releasePageChunks',
            { transferId: pageData.chunkTransfer.transferId },
            { priority: 'background' }
          ).catch(() => {})
        }
        return
      }

      this.isTableLoading = false

      if (Array.isArray(pageData.columns) && pageData.columns.length > 0) {
        this.schemaMap = {
          ...this.schemaMap,
          [table]: pageData.columns.map((c) => c.name),
        }
        this.sqlConsole?.updateSchema(this.schemaMap, table)
      }

      const conn = this.getActiveConnection()
      const readOnly = Boolean(conn?.readOnly)
      const activeKind = this.findActiveSchemaObject()?.kind
      const loadCaps = getDriverCapabilities(conn?.driver || 'sqlite', {
        readOnly,
        objectKind: activeKind || 'table',
      })
      this.currentCanEdit =
        Boolean(pageData.canEdit) &&
        loadCaps.canEditGrid &&
        activeKind !== 'materialized_view'

      const activePageData: TableBrowseResult = {
        ...pageData,
        rows: Array.isArray(pageData.rows) ? [...pageData.rows] : [],
      }
      const chunkMeta =
        activePageData.chunkTransfer && activePageData.chunkTransfer.chunkCount > 1
          ? activePageData.chunkTransfer
          : null

      this.currentPage = activePageData.page || page
      this.totalRows = activePageData.totalRows || 0
      if (!this.activeWhereClause && typeof activePageData.totalRows === 'number') {
        this.recordObjectRowEstimate(connectionId, table, targetSchema, activePageData.totalRows)
      }
      this.currentPageRowCount = activePageData.rows.length
      if (this.pageSizeSelectEl) {
        this.pageSizeSelectEl.value = String(this.pageSize)
      }
      this.dataGrid?.setContextMeta(table, conn?.driver || 'sqlite', connectionId, targetSchema || '')
      const cachedKey = buildStudioTableKey(connectionId, targetSchema, table)
      const legacyCachedKey = canUseLegacyStudioTableKeyFallback(connectionId, targetSchema, table)
        ? buildLegacyStudioTableKey(connectionId, targetSchema, table)
        : null
      const cachedDetails =
        this.tableDetailsCache.get(cachedKey) ??
        (legacyCachedKey ? this.tableDetailsCache.get(legacyCachedKey) : undefined)
      this.dataGrid?.setForeignKeys(cachedDetails?.foreignKeys || [])

      const savedColCfg =
        this.columnConfigByTable[cachedKey] ??
        (legacyCachedKey ? this.columnConfigByTable[legacyCachedKey] : undefined)
      this.dataGrid?.setColumnConfig(savedColCfg ? { ...savedColCfg } : { hidden: [], pinned: [] })

      this.dataGrid?.setEmptyMessage(
        this.activeWhereClause
          ? t('studio.grid.tableNoMatchWhere', { table })
          : t('studio.grid.tableEmpty', { table })
      )
      const isUnchangedSilentPayload = Boolean(
        silent &&
          isSameTable &&
          !chunkMeta &&
          this.lastPageData &&
          !this.lastPageData.chunkTransfer &&
          !this.dataGrid?.hasPendingPreservedDeltas?.() &&
          this.lastPageData.totalRows === activePageData.totalRows &&
          this.lastPageData.page === activePageData.page &&
          this.lastPageData.pageSize === activePageData.pageSize &&
          this.lastPageData.rows.length === activePageData.rows.length &&
          JSON.stringify(this.lastPageData.columns) === JSON.stringify(activePageData.columns) &&
          JSON.stringify(this.lastPageData.rows) === JSON.stringify(activePageData.rows)
      )
      if (!isUnchangedSilentPayload) {
        const preserveStagedDeltas =
          this.loadedDataTableKey === targetTableKey &&
          (this.stagedImportSeq !== startImportSeq ||
            this.activeImportModalKey === targetTableKey ||
            (silent && initialStagedCount > 0))
        this.dataGrid?.setData(
          {
            ...activePageData,
            canEdit: this.currentCanEdit,
          },
          preserveStagedDeltas
            ? { preserveStagedDeltas: true, hasPendingChunks: Boolean(chunkMeta) }
            : undefined
        )
      }
      if (!silent || this.currentTableDisplayKey !== cachedKey) {
        void this.hydrateTableDisplayState(cachedKey)
      }
      this.lastPageData = activePageData
      this.lastLoadedTableKey = targetTableKey
      this.loadedDataTableKey = targetTableKey
      if (this.pendingScrollState) {
        this.consumePendingScrollState()
      } else if (isSameTable && preservedScrollLeft > 0) {
        this.dataGrid?.setScrollLeft(preservedScrollLeft)
      }
      if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'

      const totalPages = Math.max(1, Math.ceil(this.totalRows / this.pageSize))
      const expectedPageRows = Math.min(
        this.pageSize,
        Math.max(0, this.totalRows - (this.currentPage - 1) * this.pageSize)
      )
      this.currentColCount = activePageData.columns.length
      this.currentMetricsTruncated = Boolean(activePageData.truncated)
      if (this.gridSubbarTitleEl) {
        this.gridSubbarTitleEl.textContent = readOnly
          ? t('studio.grid.tableReadOnlyBadge', { table })
          : table
      }
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent = this.formatBrowsePageCounterText(
          activePageData.rows.length,
          this.totalRows,
          totalPages,
          {
            truncated: this.currentMetricsTruncated,
            streaming: Boolean(chunkMeta),
            expectedPageRows,
          }
        )
      }
      if (chunkMeta) {
        this.activeChunkTransferId = chunkMeta.transferId
      }
      this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
      this.updatePaginationButtons()
      this.updateExportDropdownOptions()
      this.saveStudioViewState(true)
      this.saveStudioDataCache()
      if (this.activeViewMode !== 'er') {
        this.updateStatus(
          this.currentMetricsTruncated && !chunkMeta
            ? t('studio.grid.loadedTableTruncated', { table })
            : t('studio.grid.loadedTable', { table }),
          formatGridStatusMetrics(this.totalRows, this.currentColCount, {
            truncated: this.currentMetricsTruncated && !chunkMeta,
          })
        )
      }

      if (chunkMeta) {
        void this.streamRemainingPageChunks({
          chunkMeta,
          activePageData,
          connectionId,
          table,
          viewSeq,
          loadToken,
          totalPages,
          expectedPageRows,
        })
      }

      if (!cachedDetails) {
        void this.prefetchSingleTableForeignKeys(connectionId, table, targetSchema, loadToken)
      }
    } catch (err: unknown) {
      if (
        viewSeq !== this.gridViewSeq ||
        loadToken !== this.tableLoadToken ||
        this.activeConnectionId !== connectionId ||
        this.activeTable !== table
      ) {
        return
      }
      this.isTableLoading = false
      this.loadedDataTableKey = null
      this.currentColCount = 0
      this.currentMetricsTruncated = false
      const msg = err instanceof Error ? err.message : String(err)
      const connLabel = this.formatConnectionLabel(connectionId)
      const connPart = connLabel ? ` (${connLabel})` : ''
      const errMsg = t('studio.grid.errorLoading', { table, connPart, message: msg })
      if (this.gridSubbarTitleEl) {
        this.gridSubbarTitleEl.textContent = t('studio.grid.tableErrorBadge', { table })
      }
      this.dataGrid?.setEmptyMessage(errMsg)
      this.dataGrid?.setData({
        columns: [],
        rows: [],
        totalRows: 0,
        page,
        pageSize: this.pageSize,
        primaryKey: [],
        canEdit: false,
      })
      this.showQueryBanner('error', t('studio.grid.failedToLoadTable', { table }), msg, {
        connectionId,
        onRetry: () => {
          void this.loadTableData(connectionId, table, page, sort)
        },
      })
      this.updatePaginationButtons()
      if (this.activeViewMode !== 'er') {
        this.updateStatus(errMsg, t('studio.result.zeroRows'))
      }
    }
  }

  private async prefetchSingleTableForeignKeys(
    connectionId: string,
    table: string,
    schema: string | undefined,
    expectedLoadToken: number
  ): Promise<void> {
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) return
    try {
      const details = await this.fetchTableDetailsDeduped(connectionId, table, schema, false)
      if (
        expectedLoadToken === this.tableLoadToken &&
        this.activeConnectionId === connectionId &&
        this.activeTable === table &&
        !this.isShowingSqlResult
      ) {
        this.dataGrid?.setForeignKeys(details.foreignKeys || [])
      }
    } catch {
      // Non-blocking FK prefetch
    }
  }

  private async loadActiveTableSchema(force = false): Promise<void> {
    if (!this.activeConnectionId || !this.activeTable) {
      this.schemaInspector?.clear()
      return
    }
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) return
    const connId = this.activeConnectionId
    const tableName = this.activeTable
    if (
      this.activeSchema &&
      this.availableSchemas.length > 0 &&
      !this.availableSchemas.includes(this.activeSchema)
    ) {
      this.activeSchema = this.selectedSchema || this.defaultSchema || undefined
    }
    const targetSchema = this.activeSchema
    if (!this.activeObjectKind) {
      const found = this.schemaObjects.find(
        (o) => o.name === tableName && (o.schema || '') === (targetSchema || '')
      )
      if (found) this.activeObjectKind = found.kind
    }
    if (this.activeObjectKind === 'materialized_view') {
      const obj =
        this.activeReadOnlyObject?.kind === 'materialized_view'
          ? this.activeReadOnlyObject
          : this.schemaObjects.find(
              (o) =>
                o.name === tableName &&
                o.kind === 'materialized_view' &&
                (o.schema || '') === (targetSchema || '')
            )
      if (obj) {
        await this.loadReadOnlyObjectDdl(obj)
        return
      }
    }
    const targetKey = this.inspectorKey()
    if (!force && this.lastInspectorLoadedKey === targetKey) return

    const detailsCacheKey = buildStudioTableKey(connId, targetSchema, tableName)
    const cached = !force ? this.tableDetailsCache.get(detailsCacheKey) : undefined
    if (cached) {
      if (!this.isShowingSqlResult) {
        this.dataGrid?.setForeignKeys(cached.foreignKeys || [])
      }
      const driver = this.getActiveConnection()?.driver || 'sqlite'
      this.schemaInspector?.setReadOnly(Boolean(this.isActiveConnectionReadOnly()))
      this.schemaInspector?.setReferenceTables(
        this.schemaObjects.filter((o) => o.kind === 'table').map((t) => t.name)
      )
      this.schemaInspector?.setDetails(cached, driver)
      this.lastInspectorLoadedKey = this.inspectorKey()
      return
    }

    const schemaToken = ++this.schemaLoadToken
    this.schemaInspector?.setLoading(true, tableName)
    try {
      const details = await this.fetchTableDetailsDeduped(connId, tableName, targetSchema, force)
      if (
        schemaToken !== this.schemaLoadToken ||
        this.activeConnectionId !== connId ||
        this.activeTable !== tableName
      ) {
        return
      }
      if (!this.isShowingSqlResult) {
        this.dataGrid?.setForeignKeys(details.foreignKeys || [])
      }
      const driver = this.getActiveConnection()?.driver || 'sqlite'
      this.schemaInspector?.setReadOnly(Boolean(this.isActiveConnectionReadOnly()))
      this.schemaInspector?.setReferenceTables(
        this.schemaObjects.filter((o) => o.kind === 'table').map((t) => t.name)
      )
      this.schemaInspector?.setDetails(details, driver)
      this.lastInspectorLoadedKey = this.inspectorKey()
    } catch (err: unknown) {
      if (
        schemaToken !== this.schemaLoadToken ||
        this.activeConnectionId !== connId ||
        this.activeTable !== tableName
      ) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.schemaInspector?.setError(msg, () => {
        void this.loadActiveTableSchema(true)
      })
    }
  }

  private setQueryRunningState(queryId: string | null): void {
    this.activeQueryId = queryId
    if (this.cancelQueryBtn) {
      if (queryId) {
        this.cancelQueryBtn.style.display = 'inline-flex'
        if (!this.isCancellingQuery) {
          this.cancelQueryBtn.disabled = false
        }
      } else if (!this.isCancellingQuery) {
        setButtonLoading(this.cancelQueryBtn, false)
        this.cancelQueryBtn.style.display = 'none'
      }
    }
    this.updateConsoleCapabilityButtons()
    this.updateTransactionToolbar()
  }

  private buildTransactionToolbar(parent: HTMLElement): void {
    this.txToolbar.mount(parent)
  }

  private async refreshTransactionState(connectionId?: string): Promise<void> {
    await this.txToolbar.refreshState(connectionId)
  }

  private updateTransactionToolbar(): void {
    this.txToolbar.updateToolbar()
  }

  private renderConsoleTabs(): void {
    const bar = this.consoleTabsBarEl
    if (!bar) return
    bar.setAttribute('role', 'tablist')
    bar.innerHTML = ''
    const tabs = this.consoleTabs.getTabs()
    const activeId = this.consoleTabs.getActiveTabId()
    let activeTabEl: HTMLDivElement | null = null
    for (const tab of tabs) {
      const isActive = tab.id === activeId
      const tabEl = document.createElement('div')
      tabEl.className = `datanoa-console-tab${isActive ? ' active' : ''}`
      tabEl.title = tab.title
      tabEl.setAttribute('role', 'tab')
      tabEl.setAttribute('aria-selected', String(isActive))
      tabEl.setAttribute('tabindex', isActive ? '0' : '-1')
      if (isActive) activeTabEl = tabEl
      tabEl.addEventListener('click', () => {
        this.switchConsoleTab(tab.id)
      })
      tabEl.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          this.switchConsoleTab(tab.id)
        } else if (e.key === 'F2') {
          e.preventDefault()
          if (isActive) {
            this.beginConsoleTabRename(tabEl, tab)
          } else {
            this.switchConsoleTab(tab.id)
            this.beginConsoleTabRenameById(tab.id)
          }
        }
      })
      const titleEl = document.createElement('span')
      titleEl.className = 'datanoa-console-tab-title'
      titleEl.textContent = tab.title
      titleEl.addEventListener('dblclick', (e: MouseEvent) => {
        e.stopPropagation()
        this.beginConsoleTabRename(tabEl, tab)
      })
      tabEl.appendChild(titleEl)

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'datanoa-console-tab-close'
      closeBtn.textContent = '×'
      closeBtn.setAttribute('aria-label', t('studio.tabs.closeTitle'))
      closeBtn.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation()
        this.closeConsoleTab(tab.id)
      })
      tabEl.appendChild(closeBtn)
      bar.appendChild(tabEl)
    }

    const addBtn = document.createElement('button')
    addBtn.type = 'button'
    addBtn.className = 'datanoa-console-tab-add'
    addBtn.textContent = '+'
    addBtn.title = t('studio.tabs.newTitle')
    addBtn.setAttribute('aria-label', t('studio.tabs.newTitle'))
    addBtn.addEventListener('click', () => {
      this.addConsoleTab()
    })
    bar.appendChild(addBtn)
    activeTabEl?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }

  private beginConsoleTabRenameById(tabId: string): void {
    const tabs = this.consoleTabs.getTabs()
    const idx = tabs.findIndex((t) => t.id === tabId)
    if (idx < 0) return
    const tabEls = this.consoleTabsBarEl?.querySelectorAll('.datanoa-console-tab')
    const tabEl = tabEls?.[idx] as HTMLElement | undefined
    const tab = tabs[idx]
    if (tabEl && tab) {
      this.beginConsoleTabRename(tabEl, tab)
    }
  }

  private beginConsoleTabRename(tabEl: HTMLElement, tab: SqlConsoleTabState): void {
    let done = false
    tabEl.innerHTML = ''
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'datanoa-console-tab-rename'
    input.value = tab.title
    const finish = (commit: boolean): void => {
      if (done) return
      done = true
      if (commit) {
        this.consoleTabs.renameTab(tab.id, input.value)
        this.saveStudioViewState(false)
      }
      this.renderConsoleTabs()
    }
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        finish(true)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        finish(false)
      }
    })
    input.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation()
    })
    input.addEventListener('mousedown', (e: MouseEvent) => {
      e.stopPropagation()
    })
    input.addEventListener('blur', () => {
      finish(true)
    })
    tabEl.appendChild(input)
    input.focus()
    input.select()
  }

  private loadActiveConsoleTab(): void {
    const tab = this.consoleTabs.getActiveTab()
    this.suppressDocSync = true
    try {
      this.sqlConsole?.setText(tab.sql)
      this.sqlConsole?.setCursorOffset?.(tab.cursorOffset ?? 0)
    } finally {
      this.suppressDocSync = false
    }
    this.renderConsoleTabs()
  }

  private saveActiveConsoleTabState(): void {
    const current = this.sqlConsole?.getText()
    if (current !== undefined) {
      this.consoleTabs.updateActiveSql(current, this.sqlConsole?.getCursorOffset?.())
    }
  }

  private clearSqlResultViewForEmptyTab(): void {
    this.loadedDataTableKey = null
    this.activeQueryResult = null
    this.activeResultSetIndex = 0
    this.activeExecutedSql = ''
    this.activeEditableStmtSql = ''
    this.editableSqlTarget = null
    this.currentCanEdit = false
    if (this.whereInputEl) this.whereInputEl.value = ''
    if (this.orderByInputEl) this.orderByInputEl.value = ''
    if (this.clientSearchEl) this.clientSearchEl.value = ''
    this.syncSearchModeUiOnly('filter')
    this.dataGrid?.setClientFilter('')
    this.dataGrid?.setFindQuery('')
    this.updateFindCounter({ total: 0, activeIndex: -1 })
    this.dataGrid?.clearClientColumnFilters()
    this.dataGrid?.clearSortIndicator()
    this.hideQueryBanner()
    this.hideResultSetsBar()
    this.renderExplainAiForActiveTab()
    this.dataGrid?.setEmptyMessage(t('studio.result.runInTabHint'))
    this.dataGrid?.setData({
      columns: [],
      rows: [],
      rowCount: 0,
      executionTimeMs: 0,
      truncated: false,
      isSelect: true,
    })
    this.updateStagedActionButtons(0)
    this.currentColCount = 0
    this.currentMetricsTruncated = false
    if (this.gridSubbarTitleEl) {
      this.gridSubbarTitleEl.textContent = t('studio.result.sqlResultDefault')
    }
    if (this.gridPageInfoEl) {
      this.gridPageInfoEl.textContent = t('studio.result.zeroRows')
    }
    if (this.statusMetricsEl) {
      this.statusMetricsEl.textContent = t('studio.result.zeroRows')
    }
  }

  private switchConsoleTab(tabId: string): void {
    if (tabId === this.consoleTabs.getActiveTabId()) return
    this.clearAiFixPanel()
    this.sqlConsole?.clearDbSyntaxError?.()
    this.captureActiveResultTabState()
    this.saveActiveConsoleTabState()
    if (!this.consoleTabs.switchTab(tabId)) return
    this.loadActiveConsoleTab()
    this.restoreConsoleTabResult()
    this.saveStudioViewState(false)
  }

  private addConsoleTab(): void {
    this.clearAiFixPanel()
    this.sqlConsole?.clearDbSyntaxError?.()
    this.captureActiveResultTabState()
    this.saveActiveConsoleTabState()
    this.consoleTabs.addTab('')
    this.loadActiveConsoleTab()
    if (this.isShowingSqlResult) {
      this.clearSqlResultViewForEmptyTab()
    }
    this.saveStudioViewState(false)
    this.sqlConsole?.focus()
  }

  private closeConsoleTab(tabId: string): void {
    this.clearAiFixPanel()
    this.sqlConsole?.clearDbSyntaxError?.()
    this.captureActiveResultTabState()
    this.saveActiveConsoleTabState()
    if (!this.consoleTabs.closeTab(tabId)) return
    this.loadActiveConsoleTab()
    this.restoreConsoleTabResult()
    this.saveStudioViewState(false)
  }

  private syncSearchModeUiOnly(mode: 'filter' | 'find'): void {
    this.cancelClientSearchDebounce()
    this.searchMode = mode
    if (this.searchModeBtn) {
      this.searchModeBtn.textContent =
        mode === 'find' ? t('studio.filter.modeFind') : t('studio.filter.modeFilter')
      this.searchModeBtn.classList.toggle('active', mode === 'find')
      this.searchModeBtn.setAttribute('aria-pressed', String(mode === 'find'))
    }
    if (this.clientSearchEl) {
      this.clientSearchEl.placeholder =
        mode === 'find'
          ? t('studio.filter.searchFindPlaceholder')
          : t('studio.filter.searchRowsPlaceholder')
    }
    const showFindControls = mode === 'find'
    if (this.findCountEl) this.findCountEl.style.display = showFindControls ? 'inline-flex' : 'none'
    if (this.findPrevBtn) this.findPrevBtn.style.display = showFindControls ? 'inline-flex' : 'none'
    if (this.findNextBtn) this.findNextBtn.style.display = showFindControls ? 'inline-flex' : 'none'
  }

  private captureActiveResultTabState(): void {
    if (!this.isShowingSqlResult || !this.activeQueryResult) return
    const idx = this.activeResultSetIndex
    const existing = this.consoleTabs.getResultTabState(idx)
    const fallbackStmt =
      existing?.statementSql ||
      this.activeQueryResult.resultSets?.[idx]?.sql ||
      this.activeQueryResult.resultSets?.[idx]?.sqlPreview ||
      this.activeExecutedSql ||
      ''
    const nextState: ResultSetTabRuntimeState = {
      resultSetIndex: idx,
      baseStatementSql: existing?.baseStatementSql || fallbackStmt,
      statementSql: existing?.statementSql || fallbackStmt,
      banner: this.activeResultBannerState ? { ...this.activeResultBannerState } : existing?.banner ?? null,
      whereClause: this.whereInputEl?.value ?? existing?.whereClause ?? '',
      orderByClause: this.orderByInputEl?.value ?? existing?.orderByClause ?? '',
      searchMode: this.searchMode,
      clientSearchText: this.clientSearchEl?.value ?? existing?.clientSearchText ?? '',
      gridSnapshot: this.dataGrid?.exportRuntimeState() ?? existing?.gridSnapshot ?? null,
      editableSqlTarget: this.editableSqlTarget ? { ...this.editableSqlTarget } : null,
      activeEditableStmtSql: this.activeEditableStmtSql,
      currentCanEdit: this.currentCanEdit,
      gridSubbarTitle:
        this.gridSubbarTitleEl?.textContent ??
        existing?.gridSubbarTitle ??
        t('studio.result.sqlResultDefault'),
      gridPageInfo:
        this.gridPageInfoEl?.textContent ??
        existing?.gridPageInfo ??
        t('studio.result.zeroRows'),
      emptyMessage: existing?.emptyMessage ?? t('studio.result.queryNoRows'),
      explainTargetRange: existing?.explainTargetRange ?? null,
      explainAnalysis: existing?.explainAnalysis ?? null,
      explainAnalysisError: existing?.explainAnalysisError ?? null,
      explainAnalysisCollapsed: existing?.explainAnalysisCollapsed ?? false,
      aiFixResult: existing?.aiFixResult ?? null,
      aiFixError: existing?.aiFixError ?? null,
    }
    this.consoleTabs.setResultTabState(idx, nextState)
  }

  private applyResultTabState(
    index: number,
    tab: SqlConsoleTabState,
    opts?: { preserveScroll?: boolean }
  ): void {
    this.loadedDataTableKey = null
    this.clearAiFixPanel()
    const res = tab.lastResult
    if (!res) return
    const sets = getEffectiveResultSets(res, tab.executedSql || '')
    const rs = sets[index]
    if (!rs) return
    const existingState =
      tab.resultStates?.[index] ??
      buildInitialResultTabStates(
        res,
        [],
        tab.executedSql || '',
        res.executionTimeMs || 0,
        tab.lastResultMode ?? 'query'
      )[index]
    if (existingState?.banner?.kind === 'error' && !existingState.banner.failedSql) {
      const fallbackFailedSql = (existingState.statementSql || rs.sql || tab.executedSql || '').trim()
      if (fallbackFailedSql) {
        existingState.banner = { ...existingState.banner, failedSql: fallbackFailedSql }
      }
    }
    if (!tab.resultStates?.[index] && existingState) {
      this.consoleTabs.setResultTabState(index, existingState, tab.id)
    }

    this.activeResultSetIndex = index
    this.consoleTabs.setActiveResultSetIndex(index)
    this.activeExecutedSql = tab.executedSql || existingState?.statementSql || ''
    if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'

    if (this.whereInputEl) this.whereInputEl.value = existingState?.whereClause ?? ''
    if (this.orderByInputEl) this.orderByInputEl.value = existingState?.orderByClause ?? ''
    if (this.clientSearchEl) this.clientSearchEl.value = existingState?.clientSearchText ?? ''
    this.syncSearchModeUiOnly(existingState?.searchMode ?? 'filter')

    const isSameConnection = Boolean(
      tab.executedConnectionId &&
      this.activeConnectionId &&
      tab.executedConnectionId === this.activeConnectionId
    )
    const isActiveReadOnly = this.isActiveConnectionReadOnly()

    if (existingState?.gridSnapshot) {
      const snap = existingState.gridSnapshot
      const snapOriginConnId =
        existingState.editableSqlTarget?.originConnectionId ||
        snap.originConnectionId ||
        snap.connectionId ||
        tab.executedConnectionId ||
        ''
      const activeConn = this.getActiveConnection()
      const snapCaps = activeConn
        ? getDriverCapabilities(activeConn.driver, { readOnly: isActiveReadOnly })
        : null
      const allowSnapshotEdit = Boolean(
        isSameConnection &&
          snapCaps?.canEditGrid &&
          !isActiveReadOnly &&
          snapOriginConnId &&
          snapOriginConnId === this.activeConnectionId &&
          existingState.currentCanEdit &&
          existingState.editableSqlTarget
      )
      this.editableSqlTarget = allowSnapshotEdit && existingState.editableSqlTarget
        ? { ...existingState.editableSqlTarget }
        : null
      this.activeEditableStmtSql = allowSnapshotEdit ? existingState.activeEditableStmtSql || '' : ''
      this.currentCanEdit = allowSnapshotEdit
      const guardedSnap =
        !allowSnapshotEdit && snap.model?.canEdit
          ? { ...snap, model: { ...snap.model, canEdit: false } }
          : snap
      this.dataGrid?.restoreRuntimeState(guardedSnap)
      this.updateFindCounter(this.dataGrid?.getFindState())
      if (this.gridSubbarTitleEl) {
        if (!isSameConnection && !existingState.banner?.isExplain && !rs.isError && tab.executedConnectionId) {
          this.gridSubbarTitleEl.textContent =
            sets.length > 1
              ? t('studio.result.readOnlyTab', { index: index + 1 })
              : t('studio.result.readOnlyAnotherConn')
        } else {
          this.gridSubbarTitleEl.textContent =
            existingState.gridSubbarTitle || t('studio.result.sqlResultDefault')
        }
      }
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent =
          existingState.gridPageInfo || t('studio.result.zeroRows')
      }
      this.currentPage = 1
      this.currentPageRowCount = existingState.gridSnapshot.model?.rows.length ?? rs.rows.length
      this.totalRows = rs.rowCount
      this.currentColCount = rs.isError || !rs.isSelect
        ? 0
        : (existingState.gridSnapshot.model?.headers.length ?? rs.columns?.length ?? 0)
      this.currentMetricsTruncated = Boolean(!rs.isError && rs.isSelect && rs.truncated)
      this.updatePaginationButtons()
      this.updateExportDropdownOptions()
      this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
      if (this.statusMetricsEl && !this.editableSqlTarget) {
        this.statusMetricsEl.textContent = formatGridStatusMetrics(
          rs.isError ? 0 : rs.isSelect ? this.totalRows : (rs.affectedRows ?? 0),
          this.currentColCount,
          {
            truncated: this.currentMetricsTruncated,
            unit: !rs.isError && !rs.isSelect ? 'affected' : 'row',
          }
        )
      }
      this.renderResultSetsBar()
      this.activeResultBannerState = existingState.banner ? { ...existingState.banner } : null
      this.syncQueryBannerForViewMode()
      return
    }

    this.editableSqlTarget = null
    this.activeEditableStmtSql = ''
    this.currentCanEdit = false
    this.dataGrid?.setClientFilter('')
    this.dataGrid?.setFindQuery('')
    this.updateFindCounter({ total: 0, activeIndex: -1 })
    this.dataGrid?.clearClientColumnFilters()
    this.dataGrid?.clearSortIndicator()
    this.dataGrid?.setForeignKeys([])
    this.dataGrid?.setEmptyMessage(existingState?.emptyMessage || t('studio.result.queryNoRows'))

    const isExplain = Boolean(existingState?.banner?.isExplain)

    this.currentPage = 1
    this.currentPageRowCount = rs.isError ? 0 : rs.rows.length
    this.totalRows = rs.isError ? 0 : rs.rowCount
    this.currentColCount = rs.isError || !rs.isSelect ? 0 : (rs.columns?.length ?? 0)
    this.currentMetricsTruncated = Boolean(!rs.isError && rs.isSelect && rs.truncated)

    if (rs.isError) {
      this.dataGrid?.setData({
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0,
        truncated: false,
        isSelect: true,
      })
    } else if (!isExplain && rs.isSelect && this.activeConnectionId && isSameConnection) {
      this.applySqlResultEditability(
        res,
        index,
        this.activeConnectionId,
        tab.id,
        this.querySeq
      )
    } else {
      this.dataGrid?.setData(buildResultSetQueryResult(res, index))
    }

    if (this.gridSubbarTitleEl && !this.editableSqlTarget) {
      if (!isSameConnection && !isExplain && !rs.isError && tab.executedConnectionId) {
        this.gridSubbarTitleEl.textContent =
          sets.length > 1
            ? t('studio.result.readOnlyTab', { index: index + 1 })
            : t('studio.result.readOnlyAnotherConn')
      } else if (existingState?.gridSubbarTitle) {
        this.gridSubbarTitleEl.textContent = existingState.gridSubbarTitle
      }
    }
    if (this.gridPageInfoEl && existingState?.gridPageInfo) {
      this.gridPageInfoEl.textContent = existingState.gridPageInfo
    }

    this.updatePaginationButtons()
    this.updateExportDropdownOptions()
    this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
    if (this.statusMetricsEl && !this.editableSqlTarget) {
      this.statusMetricsEl.textContent = formatGridStatusMetrics(
        rs.isError ? 0 : rs.isSelect ? this.totalRows : (rs.affectedRows ?? 0),
        this.currentColCount,
        {
          truncated: this.currentMetricsTruncated,
          unit: !rs.isError && !rs.isSelect ? 'affected' : 'row',
        }
      )
    }
    this.renderResultSetsBar()
    this.activeResultBannerState = existingState?.banner ? { ...existingState.banner } : null
    this.syncQueryBannerForViewMode()
    if (!opts?.preserveScroll) {
      this.captureActiveResultTabState()
    }
  }

  private restoreConsoleTabResult(): void {
    if (!this.isShowingSqlResult) return
    this.editableSqlTarget = null
    this.currentCanEdit = false
    this.activeEditableStmtSql = ''
    const tab = this.consoleTabs.getActiveTab()
    this.activeExecutedSql = tab.executedSql || ''
    if (!tab.lastResult) {
      this.clearSqlResultViewForEmptyTab()
      return
    }
    this.activeQueryResult = tab.lastResult
    const sets = getEffectiveResultSets(tab.lastResult, tab.executedSql || '')
    const clampedIndex = Math.max(0, Math.min(tab.activeResultSetIndex || 0, Math.max(0, sets.length - 1)))
    this.applyResultTabState(clampedIndex, tab)
  }

  private applyActiveQueryResult(res: QueryResult, defaultIndex?: number): void {
    this.loadedDataTableKey = null
    this.editableSqlTarget = null
    this.activeEditableStmtSql = ''
    this.currentCanEdit = false
    this.activeQueryResult = res
    const idx = defaultIndex ?? getDefaultResultSetIndex(res)
    this.activeResultSetIndex = Math.max(0, idx)
    this.consoleTabs.setActiveResult(res, this.activeResultSetIndex)
    this.renderResultSetsBar()
    this.dataGrid?.setData(buildResultSetQueryResult(res, this.activeResultSetIndex))
  }

  /**
   * Resolves the table inline edits must target: the editable SQL result table when a
   * single-table SELECT is showing, otherwise the sidebar-selected table.
   */
  private resolveEditableTargetTable(): { table: string; schema?: string } | null {
    if (this.isActiveConnectionReadOnly()) return null
    if (this.isShowingSqlResult) {
      const target = this.editableSqlTarget
      if (!target) return null
      if (target.originConnectionId && target.originConnectionId !== this.activeConnectionId) {
        return null
      }
      const activeDriver = this.getActiveConnection()?.driver
      if (target.originDriver && activeDriver && target.originDriver !== activeDriver) {
        return null
      }
      return { table: target.table, schema: target.schema }
    }
    return this.activeTable ? { table: this.activeTable, schema: this.activeSchema } : null
  }

  private isEditableTargetCurrent(
    targetTable: string,
    targetSchema: string | undefined,
    inSqlResultMode: boolean
  ): boolean {
    const current = this.resolveEditableTargetTable()
    if (!current || current.table !== targetTable) return false
    if ((current.schema || '') !== (targetSchema || '')) return false
    if (!inSqlResultMode) return true
    if (!this.isShowingSqlResult || !this.editableSqlTarget) return false
    if (
      this.editableSqlTarget.originConnectionId &&
      this.editableSqlTarget.originConnectionId !== this.activeConnectionId
    ) {
      return false
    }
    if (
      this.editableSqlTarget.originTabId &&
      this.editableSqlTarget.originTabId !== this.consoleTabs.getActiveTabId()
    ) {
      return false
    }
    return (
      this.editableSqlTarget.originResultSetIndex === undefined ||
      this.editableSqlTarget.originResultSetIndex === this.activeResultSetIndex
    )
  }

  /**
   * Enables inline editing on a single-table SELECT result with a resolvable primary key
   * (Phase 5C); re-renders read-only rows otherwise.
   */
  private applySqlResultEditability(
    res: QueryResult,
    resultSetIndex: number,
    targetConnId: string,
    originTabId: string,
    seq: number,
    allowFetch = true
  ): void {
    const rs = res.resultSets?.[resultSetIndex]
    const columns = rs ? rs.columns || [] : res.columns || []
    const rows = rs ? rs.rows || [] : res.rows || []
    const isSelect = rs ? Boolean(rs.isSelect) : Boolean(res.isSelect)
    const driver = this.connections.find((c) => c.id === targetConnId)?.driver || 'sqlite'

    this.editableSqlTarget = null
    this.currentCanEdit = false
    this.activeEditableStmtSql = ''

    const sqlEditCaps = getDriverCapabilities(driver, {
      readOnly: this.isActiveConnectionReadOnly(),
    })
    if (isSelect && columns.length > 0 && sqlEditCaps.canEditGrid) {
      const rsState = this.consoleTabs.getResultTabState(resultSetIndex, originTabId)
      const stmts = splitSqlStatements(this.activeExecutedSql, driver)
      const stmtSql =
        rsState?.baseStatementSql ||
        rs?.sql ||
        (stmts[resultSetIndex] || stmts[0])?.text ||
        this.activeExecutedSql
      const resolvedSourceTable = rs ? rs.sourceTable : res.sourceTable
      const analysis: EditableSelectAnalysis = analyzeEditableSelectQuery({
        sql: stmtSql,
        dialect: driver,
        isReadOnly: this.isActiveConnectionReadOnly(),
        resultColumns: columns.map((c) => ({ name: c.name, type: c.type })),
        schemaObjects: this.schemaObjects || [],
        resolvedSourceTable,
        resolveTableDetails: (tbl, sch) => {
          const direct = this.tableDetailsCache?.get(buildStudioTableKey(targetConnId, sch, tbl))
          if (direct) return direct
          if (sch) return undefined
          return this.tableDetailsCache?.get(buildStudioTableKey(targetConnId, undefined, tbl))
        },
      })

      if (analysis.editable && analysis.table && analysis.primaryKey && analysis.columns) {
        const canonicalCols = analysis.columns
        const recordRows = rows.map((row) => {
          const rec: Record<string, unknown> = {}
          canonicalCols.forEach((colInfo, i) => {
            const key = colInfo?.name ?? columns[i]?.name
            if (key !== undefined) {
              rec[key] = row[i]
            }
          })
          return rec
        })
        this.editableSqlTarget = {
          table: analysis.table,
          schema: analysis.schema,
          primaryKey: analysis.primaryKey,
          columns: analysis.columns,
          originTabId,
          originResultSetIndex: resultSetIndex,
          originConnectionId: targetConnId,
          originDriver: driver,
          originSchema: analysis.schema,
          originTable: analysis.table,
        }
        this.activeEditableStmtSql = stmtSql
        this.currentCanEdit = true
        this.dataGrid?.setContextMeta(
          analysis.table,
          driver,
          targetConnId,
          analysis.schema || ''
        )
        const existingSnap = rsState?.gridSnapshot
        this.dataGrid?.setData({
          columns: analysis.columns,
          rows: recordRows,
          totalRows: recordRows.length,
          page: 1,
          pageSize: Math.max(1, recordRows.length),
          primaryKey: analysis.primaryKey,
          canEdit: true,
        })
        if (existingSnap) {
          if (existingSnap.sortColumn && existingSnap.sortDirection) {
            this.dataGrid?.sortInMemoryRows(existingSnap.sortColumn, existingSnap.sortDirection)
          }
          if (existingSnap.clientFilter) {
            this.dataGrid?.setClientFilter(existingSnap.clientFilter)
          }
          for (const cf of existingSnap.clientColumnFilters || []) {
            this.dataGrid?.addClientColumnFilter(cf.column, cf.value, cf.op)
          }
          if (existingSnap.findQuery) {
            this.dataGrid?.setFindQuery(existingSnap.findQuery)
          }
        }
        const totalSets = res.resultSets?.length ?? 1
        const nextSubbarTitle =
          totalSets > 1
            ? t('studio.result.editableTab', {
                index: resultSetIndex + 1,
                table: analysis.table,
              })
            : t('studio.result.editableNamed', { table: analysis.table })
        if (this.gridSubbarTitleEl) {
          this.gridSubbarTitleEl.textContent = nextSubbarTitle
        }
        this.currentColCount = canonicalCols.length
        this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
        if (rsState) {
          rsState.editableSqlTarget = { ...this.editableSqlTarget }
          rsState.activeEditableStmtSql = stmtSql
          rsState.currentCanEdit = true
          rsState.gridSubbarTitle = nextSubbarTitle
          rsState.gridSnapshot = this.dataGrid?.exportRuntimeState() ?? null
          this.consoleTabs.setResultTabState(resultSetIndex, rsState, originTabId)
        }
        return
      }

      // Table details not cached yet: fetch them once, then re-apply if still relevant.
      if (allowFetch && analysis.reason === 'missing_table_details' && analysis.table) {
        const targetTable = analysis.table
        const targetSchema = analysis.schema
        void this.fetchTableDetailsDeduped(targetConnId, targetTable, targetSchema)
          .then(() => {
            if (
              seq !== this.querySeq ||
              originTabId !== this.consoleTabs.getActiveTabId() ||
              resultSetIndex !== this.activeResultSetIndex ||
              this.activeConnectionId !== targetConnId ||
              !this.isShowingSqlResult ||
              (this.dataGrid?.getStagedCount() ?? 0) !== 0
            ) {
              return
            }
            this.applySqlResultEditability(
              res,
              resultSetIndex,
              targetConnId,
              originTabId,
              seq,
              false
            )
          })
          .catch(() => {})
      }
    }

    this.dataGrid?.setData(buildResultSetQueryResult(res, resultSetIndex))
    this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
  }

  private renderResultSetsBar(): void {
    const bar = this.resultSetsBarEl
    if (!bar) return
    const res = this.activeQueryResult
    const sets = res?.resultSets
    if (
      !res ||
      !sets ||
      sets.length <= 1 ||
      !isGridVisibleMode(this.activeViewMode) ||
      this.isGridPaneCollapsedInActiveMode()
    ) {
      bar.innerHTML = ''
      bar.style.display = 'none'
      return
    }
    const activeTab = this.consoleTabs.getActiveTab()
    bar.innerHTML = ''
    sets.forEach((rs, idx) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `datanoa-result-set-btn${idx === this.activeResultSetIndex ? ' active' : ''}${rs.isError ? ' is-error' : ''}`
      const rsState = activeTab.resultStates?.[idx]
      btn.title = rsState?.statementSql || rs.sql || rs.sqlPreview || ''
      if (rs.isError) {
        btn.textContent = t('studio.result.errorBadge', { index: idx + 1 })
      } else if (rsState?.banner?.isExplain) {
        btn.textContent = t('studio.result.planStepsTitle', {
          index: idx + 1,
          stepsPhrase: tp('studio.result.stepsCount', rs.rowCount),
        })
      } else {
        btn.textContent = rs.isSelect
          ? t('studio.result.resultTabRows', {
              index: idx + 1,
              rowsPhrase: tp('studio.result.rowsCount', rs.rowCount),
            })
          : t('studio.result.resultTabAffected', {
              index: idx + 1,
              count: rs.affectedRows ?? 0,
            })
      }
      btn.addEventListener('click', () => {
        this.selectResultSetIndex(idx)
      })
      bar.appendChild(btn)
    })
    bar.style.display = 'flex'
  }

  private selectResultSetIndex(index: number): void {
    const res = this.activeQueryResult
    const sets = res?.resultSets
    if (!res || !sets || index < 0 || index >= sets.length) return
    const rs = sets[index]
    if (!rs) return
    if (index === this.activeResultSetIndex && this.consoleTabs.getResultTabState(index)?.gridSnapshot) {
      return
    }
    this.captureActiveResultTabState()
    const activeTab = this.consoleTabs.getActiveTab()
    this.applyResultTabState(index, activeTab)
    const label = rs.isError
      ? t('common.error')
      : formatGridStatusMetrics(
          rs.isSelect ? rs.rowCount : (rs.affectedRows ?? 0),
          rs.isSelect ? (rs.columns?.length ?? 0) : 0,
          {
            stagedCount: this.editableSqlTarget ? (this.dataGrid?.getStagedCount?.() ?? 0) : 0,
            truncated: Boolean(rs.isSelect && rs.truncated),
            unit: rs.isSelect ? 'row' : 'affected',
          }
        )
    this.updateStatus(
      t('studio.result.resultOf', { index: index + 1, total: sets.length }),
      label
    )
  }

  private hideResultSetsBar(): void {
    if (this.resultSetsBarEl) {
      this.resultSetsBarEl.innerHTML = ''
      this.resultSetsBarEl.style.display = 'none'
    }
  }

  private formatRawExplainRowsText(
    columns: readonly { name: string }[],
    rows: readonly unknown[][]
  ): string {
    if (!Array.isArray(rows) || rows.length === 0) return ''
    const formatCell = (cell: unknown): string => {
      if (cell === null || cell === undefined) return 'NULL'
      if (typeof cell === 'string') return cell
      if (typeof cell === 'object') {
        try {
          return JSON.stringify(cell)
        } catch {
          return String(cell)
        }
      }
      return String(cell)
    }
    if (columns.length <= 1 && rows.every((r) => Array.isArray(r) && r.length <= 1)) {
      return rows.map((r) => formatCell(r[0])).join('\n')
    }
    const headerLine = columns.map((c) => c.name).join('\t')
    const rowLines = rows.map((r) =>
      Array.isArray(r) ? r.map(formatCell).join('\t') : formatCell(r)
    )
    return headerLine ? `${headerLine}\n${rowLines.join('\n')}` : rowLines.join('\n')
  }

  private promptBindParams(
    sql: string,
    dialect: DatabaseDriverType,
    params: DetectedSqlParam[],
    onRun: (boundSql: string) => void,
    action: 'run' | 'explain' = 'run'
  ): void {
    const expectedConnId = this.activeConnectionId
    const scopeKey = expectedConnId || '__default__'
    let rememberInRam = true
    openStudioBindParamsModal({
      sql,
      dialect,
      params,
      action,
      memoryStore: this.bindParamsMemoryStore,
      scopeKey,
      rememberedValues: this.bindParamsMemoryStore.get(scopeKey),
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, onDismiss),
      closeModal: () => this.closeActiveModal(),
      onRememberPreference: (remember) => {
        rememberInRam = remember
      },
      onConfirm: (boundSql, nextValues) => {
        if (this.activeConnectionId !== expectedConnId) {
          this.updateStatus(t('studio.query.cancelledConnChanged'))
          return
        }
        if (!rememberInRam) {
          this.bindParamsMemoryStore.clear(scopeKey)
        } else {
          this.bindParamsMemoryStore.set(scopeKey, nextValues)
        }
        onRun(boundSql)
      },
    })
  }

  public formatSqlInConsole(): void {
    if (!this.sqlConsole) return
    const conn = this.getActiveConnection()
    const driver = conn?.driver || 'sqlite'
    if (conn && !getDriverCapabilities(driver, { readOnly: Boolean(conn.readOnly) }).canFormatSql) {
      this.updateStatus(t('studio.cap.formatUnsupported'))
      return
    }
    const raw = this.sqlConsole.getText()
    if (!raw.trim()) {
      this.updateStatus(t('studio.query.noTextToFormat'))
      return
    }
    const formatted = formatSql(raw, driver)
    if (formatted !== raw) {
      this.sqlConsole.setText(formatted)
    }
    this.updateStatus(t('studio.query.formatted'))
  }

  public async executeSql(
    executeAll = false,
    skipBindCheck = false,
    sqlOverride?: string,
    skipDangerGuard = false,
    execRangeOverride?: SqlExecutionRange | null,
    templateSqlOverride?: string
  ): Promise<void> {
    if (
      !this.sqlConsole ||
      (this.activeQueryId !== null && !this.cancelledQueryIds.has(this.activeQueryId))
    ) {
      return
    }
    if (this.txToolbar.isBusy()) {
      this.updateStatus(t('studio.query.waitTransaction'))
      return
    }
    const driver = this.getActiveConnection()?.driver || 'sqlite'
    const execRange =
      execRangeOverride !== undefined
        ? execRangeOverride
        : sqlOverride
          ? null
          : this.sqlConsole.getExecutionRange?.(executeAll ? 'all' : 'caret', driver) ?? null
    const sqlText =
      sqlOverride ??
      (executeAll
        ? this.sqlConsole.getText().trim()
        : this.sqlConsole.getCaretStatementSql(driver))
    if (!sqlText) {
      this.updateStatus(t('studio.query.noText'))
      return
    }

    if (!this.activeConnectionId) {
      this.updateStatus(t('studio.query.selectConnPrompt'))
      return
    }

    if (!skipBindCheck && driver !== 'redis') {
      const detectedParams = extractSqlParameters(sqlText, driver)
      if (detectedParams.length > 0) {
        const preBindTemplateSql = sqlText
        this.promptBindParams(sqlText, driver, detectedParams, (boundSql) => {
          void this.executeSql(
            executeAll,
            true,
            boundSql,
            skipDangerGuard,
            execRange,
            preBindTemplateSql
          )
        })
        return
      }
    }

    if (typeof window === 'undefined' || !window.orca?.plugin?.request) {
      this.updateStatus(t('studio.conn.noRuntimeEnv'))
      return
    }

    if (!skipDangerGuard) {
      const conn = this.getActiveConnection()
      const activeFindings = this.resolveSqlExecutionSafetyFindings(sqlText, driver)
      if (activeFindings.length > 0) {
        const expectedConnId = this.activeConnectionId
        const expectedTabId = this.consoleTabs.getActiveTabId()
        openStudioDangerSqlModal({
          mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
          closeModal: () => this.closeActiveModal(),
          connectionName: conn?.name ?? t('studio.conn.selectActiveConn'),
          colorTag: conn?.colorTag,
          findings: activeFindings,
          sql: sqlText,
          onConfirm: () => {
            if (
              this.activeConnectionId !== expectedConnId ||
              this.consoleTabs.getActiveTabId() !== expectedTabId
            ) {
              this.updateStatus(t('studio.query.cancelledConnOrTab'))
              return
            }
            void this.executeSql(
              executeAll,
              true,
              sqlText,
              true,
              execRange,
              templateSqlOverride
            )
          },
        })
        return
      }
    }

    const seq = ++this.querySeq
    const viewSeq = ++this.gridViewSeq
    this.tableLoadToken++
    this.isTableLoading = false
    this.releaseActiveChunkTransfer?.()
    const targetConnId = this.activeConnectionId
    const originTabId = this.consoleTabs.getActiveTabId()
    this.sqlConsole?.clearDbSyntaxError?.()
    this.hideQueryBanner()
    this.updateStatus(t('studio.query.runningStart'))
    const queryId = `query_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    this.activeWorkerQueryId = queryId
    this.setQueryRunningState(queryId)

    const activeBtn = executeAll ? this.runAllBtn : this.runBtn
    setButtonLoading(this.runBtn, false)
    setButtonLoading(this.runAllBtn, false)
    setButtonLoading(this.explainBtn, false)
    if (this.runBtn) this.runBtn.disabled = true
    if (this.runAllBtn) this.runAllBtn.disabled = true
    if (this.explainBtn) this.explainBtn.disabled = true
    setButtonLoading(activeBtn, true, t('studio.query.runningStart'))
    this.dataGrid?.setLoading(true, t('studio.query.executingStatus'))

    const stopTimer = this.createElapsedTimer((elapsedText) => {
      if (seq !== this.querySeq || this.activeConnectionId !== targetConnId) return
      const runText = t('studio.query.runningElapsed', { elapsed: elapsedText })
      setButtonLoading(activeBtn, true, runText)
      this.updateStatus(runText)
    })

    const handleQueryExecutionError = (
      msg: string,
      failedStatementIndex: number | null,
      expectedStatementCount: number | null
    ): void => {
      this.consoleTabs?.setResultForTab?.(originTabId, null, 0, sqlText, targetConnId)
      if (originTabId !== this.consoleTabs.getActiveTabId()) {
        return
      }
      this.expandGridPaneIfCollapsed()
      this.loadedDataTableKey = null
      this.isShowingSqlResult = true
      this.currentCanEdit = false
      this.currentPageRowCount = 0
      this.closeValueInspector()
      const errSlices =
        driver === 'redis'
          ? []
          : splitSqlStatements(execRange ? execRange.sql : sqlText, driver)
      const { failedSql: errFailedSql, fixTargetRange: errFixRange } =
        resolveExecutionErrorFixTarget(
          execRange,
          sqlText,
          msg,
          errSlices,
          driver,
          failedStatementIndex,
          expectedStatementCount
        )
      const qErrMsg = t('studio.query.errorPrefix', { message: msg })
      this.showQueryBanner('error', t('studio.query.sqlErrorBannerTitle'), msg, {
        showBackToTable: true,
        failedSql: errFailedSql,
        fixTargetRange: errFixRange,
        connectionId: targetConnId,
      })
      this.sqlConsole?.setDbSyntaxError?.(msg, errFixRange, driver)
      this.activeQueryResult = null
      this.activeResultSetIndex = 0
      this.hideResultSetsBar()
      this.renderExplainAiForActiveTab()
      this.dataGrid?.setEmptyMessage(qErrMsg)
      this.dataGrid?.setData({
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0,
        truncated: false,
        isSelect: true,
      })
      this.updateStagedActionButtons(0)
      this.updatePaginationButtons()
      this.updateExportDropdownOptions()
      if (this.gridSubbarTitleEl) {
        this.gridSubbarTitleEl.textContent = t('studio.query.sqlErrorTitle')
      }
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent = t('studio.result.zeroRows')
      }
      this.currentColCount = 0
      this.currentMetricsTruncated = false
      this.updateStatus(qErrMsg, t('studio.result.zeroRows'))
      if (this.queryHistoryDrawer?.isOpen?.()) {
        void this.queryHistoryDrawer.load()
      }
    }

    try {
      const startTime = performance.now()
      const res = await this.requestPlugin<QueryResult>(
        'query.run',
        {
          connectionId: targetConnId,
          queryId,
          sql: sqlText,
          ...(templateSqlOverride ? { templateSql: templateSqlOverride } : {}),
          structuredError: true,
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (
        seq !== this.querySeq ||
        viewSeq !== this.gridViewSeq ||
        this.activeConnectionId !== targetConnId
      ) {
        return
      }
      if (res?.executionError) {
        const execErrIdx =
          typeof res.executionError.failedStatementIndex === 'number' &&
          Number.isInteger(res.executionError.failedStatementIndex) &&
          res.executionError.failedStatementIndex >= 0
            ? res.executionError.failedStatementIndex
            : null
        const execErrCount =
          typeof res.executionError.statementCount === 'number' &&
          Number.isInteger(res.executionError.statementCount) &&
          res.executionError.statementCount > 0
            ? res.executionError.statementCount
            : null
        handleQueryExecutionError(
          res.executionError.message || t('studio.query.executionFailed'),
          execErrIdx,
          execErrCount
        )
        return
      }

      const elapsed = Math.round(performance.now() - startTime)
      const durationMs = res.executionTimeMs || elapsed
      const rawStatements =
        driver === 'redis'
          ? [sqlText]
          : splitSqlStatements(sqlText, driver)
              .map((s) => s.text.trim())
              .filter(Boolean)
      const defaultIdx = getDefaultResultSetIndex(res)
      const initialStates = buildInitialResultTabStates(
        res,
        rawStatements,
        sqlText,
        durationMs,
        'query'
      )
      this.attachFixTargetsToResultStates(initialStates, res, sqlText, driver, execRange)
      this.consoleTabs.setResultForTab(
        originTabId,
        res,
        defaultIdx,
        sqlText,
        targetConnId,
        initialStates,
        'query'
      )
      if (originTabId !== this.consoleTabs.getActiveTabId()) {
        return
      }

      const queriedTable = extractQueriedTableName(sqlText)
      if (queriedTable) {
        const matchedObj = this.schemaObjects.find(
          (o) => o.name.toLowerCase() === queriedTable.toLowerCase()
        )
        if (matchedObj && !this.isObjectActive(matchedObj.name, matchedObj.schema)) {
          this.activeTable = matchedObj.name
          this.activeSchema = matchedObj.schema || this.activeSchema
          this.renderSidebarObjects()
          this.sqlConsole?.updateSchema(this.schemaMap, matchedObj.name)
        }
      }

      this.isShowingSqlResult = true
      this.activeQueryResult = res
      this.activeExecutedSql = sqlText
      this.currentCanEdit = false
      this.activeEditableStmtSql = ''
      this.closeValueInspector()
      this.expandGridPaneIfCollapsed()
      const contextTable = queriedTable || this.activeTable || 'query_result'
      this.dataGrid?.setContextMeta(
        contextTable,
        driver,
        targetConnId,
        this.activeSchema || ''
      )
      this.applyResultTabState(defaultIdx, this.consoleTabs.getActiveTab())

      const sets = getEffectiveResultSets(res, sqlText)
      const firstErrIdx = sets.findIndex((s) => Boolean(s.isError))
      if (firstErrIdx >= 0) {
        const errSet = sets[firstErrIdx]
        const errBanner = initialStates[firstErrIdx]?.banner
        const errMsg = errSet.errorMessage || errBanner?.errorText || errBanner?.detail || ''
        this.sqlConsole?.setDbSyntaxError?.(errMsg, errBanner?.fixTargetRange ?? null, driver)
      } else {
        this.sqlConsole?.clearDbSyntaxError?.()
      }
      const activeRs = sets[this.activeResultSetIndex] || sets[0]
      const isSelectSet = Boolean(activeRs ? activeRs.isSelect && !activeRs.isError : res.isSelect)
      const rowCount = activeRs
        ? activeRs.rowCount ?? activeRs.rows.length
        : (res.rowCount ?? res.rows.length)
      this.currentColCount = isSelectSet ? (activeRs?.columns?.length ?? res.columns?.length ?? 0) : 0
      this.currentMetricsTruncated = Boolean(isSelectSet && (activeRs?.truncated ?? res.truncated))
      const activeDuration = activeRs?.executionTimeMs ?? durationMs
      this.updateStatus(
        sets.length > 1
          ? t('studio.query.executedMultiStatus', { count: sets.length, ms: durationMs })
          : t('studio.query.executedSingleStatus', { ms: activeDuration }),
        formatGridStatusMetrics(
          activeRs?.isError
            ? 0
            : isSelectSet
              ? rowCount
              : (activeRs?.affectedRows ?? res.affectedRows ?? 0),
          this.currentColCount,
          {
            stagedCount: this.editableSqlTarget ? (this.dataGrid?.getStagedCount?.() ?? 0) : 0,
            truncated: this.currentMetricsTruncated,
            unit: activeRs?.isError ? 'row' : isSelectSet ? 'row' : 'affected',
          }
        )
      )
      this.saveStudioViewState(true)
      this.saveStudioDataCache()
      if (containsDdlStatement(sqlText, driver) && this.activeConnectionId === targetConnId) {
        void this.refreshSchemaObjectsOnly(targetConnId)
      }
      if (this.queryHistoryDrawer.isOpen()) {
        void this.queryHistoryDrawer.load()
      }
    } catch (err: unknown) {
      if (
        seq !== this.querySeq ||
        viewSeq !== this.gridViewSeq ||
        this.activeConnectionId !== targetConnId
      ) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      const meta = extractFailedStatementMetaFromError(err)
      handleQueryExecutionError(msg, meta.failedStatementIndex, meta.statementCount)
    } finally {
      stopTimer()
      this.cancelledQueryIds.delete(queryId)
      if (seq === this.querySeq) {
        this.activeWorkerQueryId = null
        setButtonLoading(this.runBtn, false)
        setButtonLoading(this.runAllBtn, false)
        setButtonLoading(this.explainBtn, false)
        this.setQueryRunningState(null)
      }
      void this.refreshTransactionState(targetConnId)
    }
  }

  public async explainSql(
    skipBindCheck = false,
    sqlOverride?: string,
    skipDangerGuard = false,
    execRangeOverride?: SqlExecutionRange | null,
    templateSqlOverride?: string
  ): Promise<void> {
    if (
      !this.sqlConsole ||
      this.txToolbar?.isBusy() ||
      (this.activeQueryId !== null && !this.cancelledQueryIds.has(this.activeQueryId))
    ) {
      return
    }
    const conn = this.getActiveConnection()
    const driver = conn?.driver || 'sqlite'
    if (conn && !getDriverCapabilities(driver, { readOnly: Boolean(conn.readOnly) }).canExplain) {
      this.updateStatus(t('studio.cap.explainUnsupported'))
      return
    }
    const execRange =
      execRangeOverride !== undefined
        ? execRangeOverride
        : sqlOverride
          ? null
          : this.sqlConsole.getExecutionRange?.('explain', driver) ?? null
    const selectedSql = sqlOverride ? '' : this.sqlConsole.getSelectedSql()
    const sqlText = sqlOverride ?? (selectedSql || this.sqlConsole.getText().trim())
    if (!sqlText) {
      this.updateStatus(t('studio.query.explainNoStatement'))
      return
    }
    if (!this.activeConnectionId) {
      this.updateStatus(t('studio.query.selectConnPrompt'))
      return
    }
    if (!skipBindCheck && driver !== 'redis') {
      const detectedParams = extractSqlParameters(sqlText, driver)
      if (detectedParams.length > 0) {
        const preBindTemplateSql = sqlText
        this.promptBindParams(
          sqlText,
          driver,
          detectedParams,
          (boundSql) => {
            void this.explainSql(
              true,
              boundSql,
              skipDangerGuard,
              execRange,
              preBindTemplateSql
            )
          },
          'explain'
        )
        return
      }
    }
    const explainStmts = splitExplainTargetStatements(sqlText, driver)
    if (explainStmts.length === 0) {
      this.updateStatus(t('studio.query.explainNoStatement'))
      return
    }
    if (!skipDangerGuard) {
      const conn = this.getActiveConnection()
      const findings = this.resolveSqlExecutionSafetyFindings(sqlText, driver, {
        isExplainAction: true,
      })
      if (findings.length > 0) {
        const expectedConnId = this.activeConnectionId
        const expectedTabId = this.consoleTabs.getActiveTabId()
        openStudioDangerSqlModal({
          mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
          closeModal: () => this.closeActiveModal(),
          connectionName: conn?.name ?? t('studio.conn.selectActiveConn'),
          colorTag: conn?.colorTag,
          findings,
          sql: sqlText,
          onConfirm: () => {
            if (
              this.activeConnectionId !== expectedConnId ||
              this.consoleTabs.getActiveTabId() !== expectedTabId
            ) {
              this.updateStatus(t('studio.query.explainCancelChanged'))
              return
            }
            void this.explainSql(true, sqlText, true, execRange, templateSqlOverride)
          },
        })
        return
      }
    }
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) return

    const seq = ++this.querySeq
    const viewSeq = ++this.gridViewSeq
    this.tableLoadToken++
    this.isTableLoading = false
    this.releaseActiveChunkTransfer?.()
    const targetConnId = this.activeConnectionId
    const executionSchema = this.selectedSchema || this.activeSchema || undefined
    const templateStmts = templateSqlOverride
      ? splitExplainTargetStatements(templateSqlOverride, driver)
      : []
    const originTabId = this.consoleTabs.getActiveTabId()
    const queryId = `explain_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    this.activeWorkerQueryId = queryId
    this.sqlConsole?.clearDbSyntaxError?.()
    this.hideQueryBanner()
    this.updateStatus(
      explainStmts.length > 1
        ? t('studio.query.explainStartBtnMulti', { count: explainStmts.length })
        : t('studio.query.explainStartBtnSingle')
    )
    this.setQueryRunningState(queryId)

    setButtonLoading(this.runBtn, false)
    setButtonLoading(this.runAllBtn, false)
    setButtonLoading(this.explainBtn, false)
    if (this.runBtn) this.runBtn.disabled = true
    if (this.runAllBtn) this.runAllBtn.disabled = true
    setButtonLoading(this.explainBtn, true, t('studio.query.explainProgressSingle'))
    this.dataGrid?.setLoading(
      true,
      explainStmts.length > 1
        ? t('studio.query.explainRunningMulti', { count: explainStmts.length })
        : t('studio.query.explainRunningSingle')
    )

    let currentIdx = 0
    const stopTimer = this.createElapsedTimer((elapsedText) => {
      if (seq !== this.querySeq || this.activeConnectionId !== targetConnId) return
      const label =
        explainStmts.length > 1
          ? t('studio.query.explainProgressMulti', {
              index: currentIdx + 1,
              total: explainStmts.length,
              elapsed: elapsedText,
            })
          : t('studio.query.explainProgressElapsed', { elapsed: elapsedText })
      setButtonLoading(this.explainBtn, true, label)
      this.updateStatus(label)
    })

    const subQueryIds: string[] = []
    try {
      const overallStart = performance.now()
      const collectedSets: QueryResultSet[] = []
      let firstNonError: QueryResult | null = null

      for (let i = 0; i < explainStmts.length; i++) {
        currentIdx = i
        if (
          seq !== this.querySeq ||
          viewSeq !== this.gridViewSeq ||
          this.activeConnectionId !== targetConnId ||
          this.cancelledQueryIds.has(queryId)
        ) {
          return
        }
        const stmtSql = explainStmts[i]
        const stmtTemplateSql = templateSqlOverride
          ? templateStmts.length === explainStmts.length
            ? templateStmts[i]
            : templateSqlOverride
          : undefined
        const workerQid = explainStmts.length === 1 ? queryId : `${queryId}_${i}`
        subQueryIds.push(workerQid)
        this.activeWorkerQueryId = workerQid
        const stmtStart = performance.now()
        try {
          const singleRes = await this.requestPlugin<QueryResult>(
            'query.explain',
            {
              connectionId: targetConnId,
              queryId: workerQid,
              sql: stmtSql,
              ...(stmtTemplateSql ? { templateSql: stmtTemplateSql } : {}),
            },
            { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
          )
          if (
            seq !== this.querySeq ||
            viewSeq !== this.gridViewSeq ||
            this.activeConnectionId !== targetConnId
          ) {
            return
          }
          const stmtMs = singleRes.executionTimeMs || Math.round(performance.now() - stmtStart)
          if (!firstNonError) firstNonError = singleRes
          collectedSets.push({
            index: i,
            sqlPreview: compactSqlPreview(stmtSql),
            sql: stmtSql,
            executionTimeMs: stmtMs,
            columns: singleRes.columns || [],
            rows: singleRes.rows || [],
            rowCount: singleRes.rowCount ?? (singleRes.rows ? singleRes.rows.length : 0),
            truncated: Boolean(singleRes.truncated),
            isSelect: true,
            ...(singleRes.explainPlan ? { explainPlan: singleRes.explainPlan } : {}),
          })
        } catch (stmtErr: unknown) {
          if (
            seq !== this.querySeq ||
            viewSeq !== this.gridViewSeq ||
            this.activeConnectionId !== targetConnId ||
            this.cancelledQueryIds.has(queryId)
          ) {
            return
          }
          if (explainStmts.length === 1) {
            throw stmtErr
          }
          const stmtMsg = stmtErr instanceof Error ? stmtErr.message : String(stmtErr)
          collectedSets.push({
            index: i,
            sqlPreview: compactSqlPreview(stmtSql),
            sql: stmtSql,
            executionTimeMs: Math.round(performance.now() - stmtStart),
            isError: true,
            errorMessage: stmtMsg,
            columns: [],
            rows: [],
            rowCount: 0,
            truncated: false,
            isSelect: true,
          })
        }
      }

      const totalMs = Math.round(performance.now() - overallStart)
      const combinedRes = buildCombinedExplainResult(collectedSets, firstNonError, totalMs)
      const execConn = this.connections.find((c) => c.id === targetConnId)
      this.explainMetaByResult.set(combinedRes, {
        connectionId: targetConnId,
        dialect: driver,
        activeSchema: executionSchema,
        colorTag: execConn?.colorTag,
        aiPolicy: execConn?.aiPolicy,
        rawPlanTexts: collectedSets.map((s) =>
          this.formatRawExplainRowsText(s.columns || [], s.rows || [])
        ),
      })

      const initialStates = buildInitialResultTabStates(
        combinedRes,
        explainStmts,
        sqlText,
        totalMs,
        'explain'
      )
      this.attachFixTargetsToResultStates(initialStates, combinedRes, sqlText, driver, execRange)
      this.attachExplainTargetsToResultStates(
        initialStates,
        combinedRes,
        sqlText,
        driver,
        execRange
      )
      this.consoleTabs.setResultForTab(
        originTabId,
        combinedRes,
        0,
        sqlText,
        targetConnId,
        initialStates,
        'explain'
      )
      if (originTabId !== this.consoleTabs.getActiveTabId()) {
        return
      }

      this.isShowingSqlResult = true
      this.activeQueryResult = combinedRes
      this.activeExecutedSql = sqlText
      this.currentCanEdit = false
      this.editableSqlTarget = null
      this.activeEditableStmtSql = ''
      this.closeValueInspector()
      this.expandGridPaneIfCollapsed()
      this.applyResultTabState(0, this.consoleTabs.getActiveTab())

      const firstErrIdx = collectedSets.findIndex((s) => Boolean(s.isError))
      if (firstErrIdx >= 0) {
        const errSet = collectedSets[firstErrIdx]
        const errBanner = initialStates[firstErrIdx]?.banner
        const errMsg = errSet.errorMessage || errBanner?.errorText || errBanner?.detail || ''
        this.sqlConsole?.setDbSyntaxError?.(errMsg, errBanner?.fixTargetRange ?? null, driver)
      } else {
        this.sqlConsole?.clearDbSyntaxError?.()
      }
      const firstSet = collectedSets[0]
      const errCount = collectedSets.filter((s) => s.isError).length
      this.currentColCount = firstSet && !firstSet.isError ? (firstSet.columns?.length ?? 0) : 0
      this.currentMetricsTruncated = false
      const failedNote =
        errCount > 0 ? t('studio.query.explainFailedClause', { count: errCount }) : ''
      this.updateStatus(
        explainStmts.length > 1
          ? t('studio.query.explainCompletedMulti', {
              count: explainStmts.length,
              failedNote,
              ms: totalMs,
            })
          : t('studio.query.explainCompletedSingle', {
              ms: firstSet?.executionTimeMs ?? totalMs,
            }),
        formatGridStatusMetrics(firstSet?.rowCount ?? 0, this.currentColCount)
      )
      this.saveStudioViewState(true)
      this.saveStudioDataCache()
    } catch (err: unknown) {
      if (
        seq !== this.querySeq ||
        viewSeq !== this.gridViewSeq ||
        this.activeConnectionId !== targetConnId
      ) {
        return
      }
      this.consoleTabs?.setResultForTab?.(originTabId, null, 0, sqlText, targetConnId)
      if (originTabId !== this.consoleTabs.getActiveTabId()) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.expandGridPaneIfCollapsed()
      this.loadedDataTableKey = null
      this.isShowingSqlResult = true
      this.currentCanEdit = false
      this.currentPageRowCount = 0
      const errSlices =
        driver === 'redis'
          ? []
          : splitSqlStatements(execRange ? execRange.sql : sqlText, driver)
      const errMeta = extractFailedStatementMetaFromError(err)
      const { failedSql: errFailedSql, fixTargetRange: errFixRange } =
        resolveExecutionErrorFixTarget(
          execRange,
          sqlText,
          msg,
          errSlices,
          driver,
          errMeta.failedStatementIndex,
          errMeta.statementCount
        )
      const explainErrMsg = t('studio.query.explainErrorStatus', { message: msg })
      this.showQueryBanner('error', t('studio.query.explainErrorTitle'), msg, {
        showBackToTable: true,
        isExplain: true,
        failedSql: errFailedSql,
        fixTargetRange: errFixRange,
        connectionId: targetConnId,
      })
      this.sqlConsole?.setDbSyntaxError?.(msg, errFixRange, driver)
      this.activeQueryResult = null
      this.activeResultSetIndex = 0
      this.hideResultSetsBar()
      this.renderExplainAiForActiveTab()
      this.dataGrid?.setEmptyMessage(explainErrMsg)
      this.dataGrid?.setData({
        columns: [],
        rows: [],
        rowCount: 0,
        executionTimeMs: 0,
        truncated: false,
        isSelect: true,
      })
      if (this.gridSubbarTitleEl) {
        this.gridSubbarTitleEl.textContent = t('studio.query.explainErrorTitle')
      }
      if (this.gridPageInfoEl) {
        this.gridPageInfoEl.textContent = t('studio.result.zeroRows')
      }
      this.currentColCount = 0
      this.currentMetricsTruncated = false
      this.updatePaginationButtons()
      this.updateExportDropdownOptions()
      this.updateStatus(explainErrMsg, t('studio.result.zeroRows'))
    } finally {
      stopTimer()
      this.cancelledQueryIds.delete(queryId)
      for (const sid of subQueryIds) {
        this.cancelledQueryIds.delete(sid)
      }
      if (seq === this.querySeq) {
        this.activeWorkerQueryId = null
        setButtonLoading(this.runBtn, false)
        setButtonLoading(this.runAllBtn, false)
        setButtonLoading(this.explainBtn, false)
        this.setQueryRunningState(null)
      }
      void this.refreshTransactionState(targetConnId)
    }
  }

  private resolveSqlExecutionSafetyFindings(
    sqlText: string,
    driver: DatabaseDriverType,
    options?: { isExplainAction?: boolean; isReadOnly?: boolean }
  ): DangerousSqlFinding[] {
    const readOnly = options?.isReadOnly ?? this.isActiveConnectionReadOnly()
    if (!readOnly) {
      return analyzeDangerousSql(sqlText, driver)
    }
    const mutatingDriver: DatabaseDriverType = BYOD_DRIVERS.has(driver) ? 'postgres' : driver
    if (isSqlReadOnlyHardBlocked(sqlText, driver) || isMutatingStatement(sqlText, mutatingDriver)) {
      return []
    }
    return analyzeReadOnlyAdvisorySql(sqlText, driver, {
      skipExplainNonSelect: Boolean(options?.isExplainAction),
    })
  }

  private async refreshSingleResultSet(
    originTabId: string,
    resultIdx: number,
    targetConnId: string,
    sqlText: string,
    opts?: {
      preserveWhere?: string
      preserveOrderBy?: string
      preserveSearchMode?: 'filter' | 'find'
      preserveClientSearch?: string
      dangerConfirmed?: boolean
    }
  ): Promise<void> {
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) return
    const conn = this.connections.find((c) => c.id === targetConnId) ?? this.getActiveConnection()
    const driver = conn?.driver || 'sqlite'
    if (!opts?.dangerConfirmed) {
      const dangerFindings = this.resolveSqlExecutionSafetyFindings(sqlText, driver, {
        isReadOnly: Boolean(conn?.readOnly),
      })
      if (dangerFindings.length > 0) {
        const expectedConnId = this.activeConnectionId
        const expectedTabId = this.consoleTabs.getActiveTabId()
        openStudioDangerSqlModal({
          mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
          closeModal: () => this.closeActiveModal(),
          connectionName: conn?.name ?? t('studio.conn.selectActiveConn'),
          colorTag: conn?.colorTag,
          findings: dangerFindings,
          sql: sqlText,
          onConfirm: () => {
            if (
              this.activeConnectionId !== expectedConnId ||
              this.consoleTabs.getActiveTabId() !== expectedTabId
            ) {
              return
            }
            void this.refreshSingleResultSet(originTabId, resultIdx, targetConnId, sqlText, {
              ...opts,
              dangerConfirmed: true,
            })
          },
        })
        return
      }
    }
    const refreshSeq = ++this.resultRefreshSeq
    const originTab = this.consoleTabs.getTabs().find((t) => t.id === originTabId)
    const originLastResult = originTab?.lastResult ?? null
    const queryId = `query_rs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const startTime = performance.now()
    try {
      const fresh = await this.requestPlugin<QueryResult>(
        'query.run',
        {
          connectionId: targetConnId,
          queryId,
          sql: sqlText,
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      const tab = this.consoleTabs.getTabs().find((t) => t.id === originTabId)
      if (
        refreshSeq !== this.resultRefreshSeq ||
        !tab ||
        !tab.lastResult ||
        tab.lastResult !== originLastResult ||
        this.activeConnectionId !== targetConnId
      ) {
        return
      }
      const elapsed = fresh.executionTimeMs || Math.round(performance.now() - startTime)
      const existingSets = tab.lastResult.resultSets
      const existingState = this.consoleTabs.getResultTabState(resultIdx, originTabId)
      const baseStmtSql = existingState?.baseStatementSql || sqlText

      const updatedSet: QueryResultSet = {
        index: resultIdx,
        sqlPreview: compactSqlPreview(baseStmtSql),
        sql: baseStmtSql,
        executionTimeMs: elapsed,
        columns: fresh.columns || [],
        rows: fresh.rows || [],
        rowCount: fresh.rowCount ?? (fresh.rows ? fresh.rows.length : 0),
        affectedRows: fresh.affectedRows,
        truncated: Boolean(fresh.truncated),
        isSelect: Boolean(fresh.isSelect),
        ...(fresh.sourceTable ? { sourceTable: fresh.sourceTable } : {}),
      }

      let nextResult: QueryResult
      if (existingSets && existingSets.length > 0 && resultIdx >= 0 && resultIdx < existingSets.length) {
        const nextSets = existingSets.map((s, i) => (i === resultIdx ? updatedSet : s))
        nextResult = {
          ...tab.lastResult,
          ...(resultIdx === nextSets.length - 1 ? fresh : {}),
          resultSets: nextSets,
        }
      } else {
        nextResult = fresh
      }

      tab.lastResult = nextResult
      const nextBanner = buildBannerForResultSet(updatedSet, baseStmtSql, elapsed, 'query')
      const nextState: ResultSetTabRuntimeState = {
        resultSetIndex: resultIdx,
        baseStatementSql: baseStmtSql,
        statementSql: sqlText,
        banner: nextBanner,
        whereClause: opts?.preserveWhere ?? existingState?.whereClause ?? '',
        orderByClause: opts?.preserveOrderBy ?? existingState?.orderByClause ?? '',
        searchMode: opts?.preserveSearchMode ?? existingState?.searchMode ?? 'filter',
        clientSearchText: opts?.preserveClientSearch ?? existingState?.clientSearchText ?? '',
        gridSnapshot: null,
        editableSqlTarget: null,
        activeEditableStmtSql: '',
        currentCanEdit: false,
        gridSubbarTitle:
          nextResult.resultSets && nextResult.resultSets.length > 1
            ? t('studio.result.resultTabNamed', { index: resultIdx + 1 })
            : t('studio.result.sqlResultDefault'),
        gridPageInfo: updatedSet.truncated
          ? t('studio.result.labelTruncated', {
              rowLabel: tp('studio.result.rowsCount', updatedSet.rowCount),
            })
          : tp('studio.result.rowsCount', updatedSet.rowCount),
        emptyMessage: t('studio.result.queryNoRows'),
      }
      this.consoleTabs.setResultTabState(resultIdx, nextState, originTabId)

      if (
        originTabId === this.consoleTabs.getActiveTabId() &&
        this.isShowingSqlResult &&
        this.activeResultSetIndex === resultIdx
      ) {
        this.activeQueryResult = nextResult
        this.applyResultTabState(resultIdx, tab)
      }
    } catch (err: unknown) {
      if (
        originTabId === this.consoleTabs.getActiveTabId() &&
        this.isShowingSqlResult &&
        this.activeResultSetIndex === resultIdx
      ) {
        const msg = err instanceof Error ? err.message : String(err)
        this.showQueryBanner('error', t('studio.query.refreshFailedTitle'), msg)
        this.updateStatus(t('studio.query.refreshFailedStatus', { message: msg }))
      }
    }
  }

  private async cancelActiveQuery(): Promise<void> {
    if (
      !this.activeQueryId ||
      this.isCancellingQuery ||
      typeof window === 'undefined' ||
      !window.orca?.plugin?.request
    ) {
      return
    }
    const qid = this.activeQueryId
    const workerQid = this.activeWorkerQueryId || qid
    this.isCancellingQuery = true
    setButtonLoading(this.cancelQueryBtn, true, t('studio.query.cancelling'))
    this.updateStatus(t('studio.query.cancellingStatus'))
    let cancelAccepted = false
    try {
      const res = await this.requestPlugin<{ ok: boolean }>('query.cancel', { queryId: workerQid })
      cancelAccepted = res?.ok !== false
      if (cancelAccepted) {
        this.cancelledQueryIds.add(qid)
        this.cancelledQueryIds.add(workerQid)
        this.updateStatus(t('studio.query.cancelled'))
      } else {
        this.updateStatus(t('studio.query.cancelAckMissing'))
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.updateStatus(t('studio.query.cancelFailed', { message: msg }))
    } finally {
      this.isCancellingQuery = false
      setButtonLoading(this.cancelQueryBtn, false)
      // Do NOT clear this.activeQueryId here — let executeSql/explainSql's finally unwind cleanly
      if (this.cancelQueryBtn && (!this.activeQueryId || (cancelAccepted && this.activeQueryId === qid))) {
        this.cancelQueryBtn.style.display = 'none'
      }
    }
  }

  private async toggleQueryHistory(): Promise<void> {
    await this.queryHistoryDrawer.toggle()
  }

  private async clearQueryHistory(): Promise<void> {
    if (
      this.isClearingHistory ||
      typeof window === 'undefined' ||
      !window.orca?.plugin?.request
    ) {
      return
    }
    this.queryHistoryDrawer.bumpSeq()
    this.isClearingHistory = true
    setButtonLoading(this.clearHistoryBtn, true, t('studio.history.clearingBtn'))
    try {
      await this.requestPlugin<{ ok: boolean }>('query.history.clear')
      this.queryHistoryDrawer.clearCached()
      await this.queryHistoryDrawer.load()
      this.updateStatus(t('studio.history.cleared'))
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.updateStatus(t('studio.history.clearFailed', { message: msg }))
    } finally {
      this.isClearingHistory = false
      setButtonLoading(this.clearHistoryBtn, false)
    }
  }

  private async previewStagedChanges(): Promise<void> {
    const editTarget = this.resolveEditableTargetTable()
    if (
      this.isPreviewingDml ||
      this.hasChunkedStagedBlock() ||
      !this.dataGrid ||
      !this.activeConnectionId ||
      !editTarget ||
      !this.dmlPreviewEl ||
      !this.dmlPreviewPreEl
    ) {
      return
    }
    const payload = this.dataGrid.getChangesPayload()
    if (payload.inserts.length === 0 && payload.updates.length === 0 && payload.deletes.length === 0) {
      this.updateStatus(t('studio.dml.noStagedChanges'))
      return
    }
    const seq = ++this.dmlPreviewSeq
    const targetConnId = this.activeConnectionId
    const targetTable = editTarget.table
    const targetSchema = editTarget.schema
    const inSqlResultMode = this.isShowingSqlResult
    this.isPreviewingDml = true
    setButtonLoading(this.dmlPreviewBtn, true, t('studio.dml.previewingBtn'))
    try {
      const res = await this.requestPlugin<{ statements: string[] }>('data.previewChanges', {
        connectionId: targetConnId,
        table: targetTable,
        ...(targetSchema ? { schema: targetSchema } : {}),
        inserts: payload.inserts,
        updates: payload.updates,
        deletes: payload.deletes,
        ...(payload.deleteRows && payload.deleteRows.length > 0
          ? { deleteRows: payload.deleteRows }
          : {}),
      })
      if (
        seq !== this.dmlPreviewSeq ||
        this.activeConnectionId !== targetConnId ||
        !this.isEditableTargetCurrent(targetTable, targetSchema, inSqlResultMode)
      ) {
        return
      }
      const statements = res?.statements || []
      this.lastPreviewDmlText = statements.join('\n')
      const previewText =
        statements.length > 300
          ? `${statements.slice(0, 300).join('\n')}\n${t('studio.dml.moreStatementsNotice', { count: statements.length - 300 })}`
          : this.lastPreviewDmlText
      this.dmlPreviewPreEl.textContent = previewText || t('studio.dml.emptyStatements')
      this.expandGridPaneIfCollapsed()
      this.dmlPreviewEl.style.display = 'block'
    } catch (err: unknown) {
      if (
        seq !== this.dmlPreviewSeq ||
        this.activeConnectionId !== targetConnId ||
        !this.isEditableTargetCurrent(targetTable, targetSchema, inSqlResultMode)
      ) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.dml.previewFailedTitle'), msg)
      this.updateStatus(t('studio.dml.previewErrorStatus', { message: msg }))
    } finally {
      this.isPreviewingDml = false
      setButtonLoading(this.dmlPreviewBtn, false)
      this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
    }
  }

  private async submitStagedChanges(): Promise<void> {
    const editTarget = this.resolveEditableTargetTable()
    if (
      this.isSubmittingChanges ||
      this.hasChunkedStagedBlock() ||
      !this.dataGrid ||
      !this.activeConnectionId ||
      !editTarget
    ) {
      return
    }
    if (this.isActiveConnectionReadOnly()) {
      this.updateStatus(t('studio.toolbar.submitReadOnly'))
      return
    }
    const payload = this.dataGrid.getChangesPayload()
    const total = payload.inserts.length + payload.updates.length + payload.deletes.length
    if (total === 0) return

    const inSqlResultMode = this.isShowingSqlResult
    const targetConnId = this.activeConnectionId
    const targetTable = editTarget.table
    const targetSchema = editTarget.schema
    const targetPage = this.currentPage
    const submitViewSeq = this.gridViewSeq

    this.isSubmittingChanges = true
    this.dataGrid.setInteractionLocked(true)
    if (this.revertBtn) this.revertBtn.disabled = true
    if (this.addRowBtn) this.addRowBtn.disabled = true
    if (this.cloneRowBtn) this.cloneRowBtn.disabled = true
    if (this.delRowBtn) this.delRowBtn.disabled = true
    if (this.importDataBtn) this.importDataBtn.disabled = true
    if (this.dmlPreviewBtn) this.dmlPreviewBtn.disabled = true
    setButtonLoading(this.submitBtn, true, t('studio.toolbar.submitSubmitting'))
    setButtonLoading(this.dmlApplyBtn, true, t('studio.toolbar.submitSubmitting'))
    this.updateStatus(t('studio.toolbar.submitSubmittingCount', { count: total }))

    const stopTimer = this.createElapsedTimer((elapsedText) => {
      setButtonLoading(
        this.submitBtn,
        true,
        t('studio.toolbar.submitSubmittingElapsed', { elapsed: elapsedText })
      )
    })

    try {
      const res = await this.requestPlugin<{
        ok: boolean
        inserted: number
        updated: number
        deleted: number
        statements: string[]
      }>(
        'data.applyChanges',
        {
          connectionId: targetConnId,
          table: targetTable,
          ...(targetSchema ? { schema: targetSchema } : {}),
          inserts: payload.inserts,
          updates: payload.updates,
          deletes: payload.deletes,
          ...(payload.deleteRows && payload.deleteRows.length > 0
            ? { deleteRows: payload.deleteRows }
            : {}),
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      const stillSameTarget =
        this.activeConnectionId === targetConnId &&
        this.isEditableTargetCurrent(targetTable, targetSchema, inSqlResultMode) &&
        this.gridViewSeq === submitViewSeq
      if (!stillSameTarget) {
        return
      }
      if (res?.ok) {
        if (this.dmlPreviewEl) this.dmlPreviewEl.style.display = 'none'
        this.updateStatus(
          this.txToolbar.getState().active
            ? t('studio.toolbar.submitOpenTx')
            : t('studio.toolbar.submitCommitStats', {
                inserted: res.inserted,
                updated: res.updated,
                deleted: res.deleted,
              })
        )
        void this.refreshTransactionState(targetConnId)
        if (inSqlResultMode) {
          this.dataGrid?.markStagedChangesCommitted()
          const targetTabId = this.editableSqlTarget?.originTabId || this.consoleTabs.getActiveTabId()
          const targetResultIdx =
            this.editableSqlTarget?.originResultSetIndex ?? this.activeResultSetIndex
          const stmtToRefresh = this.activeEditableStmtSql
          if (stmtToRefresh) {
            await this.refreshSingleResultSet(
              targetTabId,
              targetResultIdx,
              targetConnId,
              stmtToRefresh
            )
          }
        } else {
          await this.loadTableData(targetConnId, targetTable, targetPage)
        }
      } else {
        this.showQueryBanner(
          'error',
          t('studio.toolbar.submitRejectedTitle'),
          t('studio.toolbar.submitRejectedDetail')
        )
        this.updateStatus(t('studio.toolbar.submitRejected'))
      }
    } catch (err: unknown) {
      if (
        this.activeConnectionId !== targetConnId ||
        !this.isEditableTargetCurrent(targetTable, targetSchema, inSqlResultMode) ||
        this.gridViewSeq !== submitViewSeq
      ) {
        return
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.toolbar.submitFailedTitle'), msg)
      this.updateStatus(t('studio.toolbar.submitFailed', { message: msg }))
    } finally {
      stopTimer()
      this.isSubmittingChanges = false
      this.dataGrid?.setInteractionLocked(false)
      setButtonLoading(this.submitBtn, false)
      setButtonLoading(this.dmlApplyBtn, false)
      this.updateStagedActionButtons(this.dataGrid?.getStagedCount?.() ?? 0)
    }
  }

  private updateExportDropdownOptions(): void {
    populateExportDropdownOptions(this.exportSelectEl, {
      isShowingSqlResult: this.isShowingSqlResult,
      currentPageRowCount: this.currentPageRowCount,
      totalRows: this.totalRows,
      lastSelectionSummary: this.lastSelectionSummary,
      driver: this.getActiveConnection()?.driver || 'sqlite',
      readOnly: this.isActiveConnectionReadOnly(),
    })
    syncStudioSelectTooltip(this.exportSelectEl, t('studio.export.tooltipLabel'))
  }

  private handleExportAction(actionValue: string): void {
    executeStudioExportAction(
      {
        dataGrid: this.dataGrid,
        driver: this.getActiveConnection()?.driver || 'sqlite',
        tableName: this.activeTable || 'query_result',
        updateStatus: (stateText) => this.updateStatus(stateText),
      },
      actionValue
    )
  }

  private handleGridSelectionSummary(summary: SelectionSummary): void {
    const prev = this.lastSelectionSummary
    const prevMulti = Boolean(prev && prev.cellCount > 1)
    this.lastSelectionSummary = summary
    const nextMulti = summary.cellCount > 1
    if (
      prevMulti !== nextMulti ||
      (nextMulti &&
        (prev?.rowCount !== summary.rowCount ||
          prev?.colCount !== summary.colCount ||
          prev?.cellCount !== summary.cellCount))
    ) {
      this.updateExportDropdownOptions()
    }
    this.syncRowSelectionActionLabels(summary.rowCount)
    this.updateSelectionStatusDisplay(summary)
  }

  private syncRowSelectionActionLabels(rowCount: number): void {
    if (this.delRowBtn) {
      const delLabel =
        rowCount > 1 ? t('studio.grid.delRowMulti', { count: rowCount }) : t('studio.grid.delRowSingle')
      setGridRailButtonLabel(this.delRowBtn, delLabel)
      this.delRowBtn.title = delLabel
      this.delRowBtn.setAttribute('aria-label', delLabel)
    }
    if (this.cloneRowBtn) {
      const cloneLabel =
        rowCount > 1 ? t('studio.toolbar.cloneCount', { count: rowCount }) : t('studio.toolbar.clone')
      setGridRailButtonLabel(this.cloneRowBtn, cloneLabel)
      this.cloneRowBtn.title = cloneLabel
      this.cloneRowBtn.setAttribute('aria-label', cloneLabel)
    }
  }

  private updateSelectionStatusDisplay(summary: SelectionSummary | null): void {
    if (!this.statusSelectionEl) return
    const copyHint = t('studio.status.selectionCopyTitle')
    if (!summary || summary.cellCount === 0) {
      this.statusSelectionEl.style.display = 'none'
      this.statusSelectionEl.textContent = ''
      this.statusSelectionEl.title = copyHint
      this.statusSelectionEl.removeAttribute('aria-label')
      return
    }
    const rowWord = tp('studio.status.rowsWord', summary.rowCount)
    const colWord = tp('studio.status.colsWord', summary.colCount)
    const cellWord = tp('studio.status.cellsWord', summary.cellCount)
    const parts: string[] = [
      t('studio.status.selectionSummary', {
        rows: summary.rowCount,
        rowWord,
        cols: summary.colCount,
        colWord,
        cells: summary.cellCount,
        cellWord,
      }),
      t('studio.status.selectionNonNull', { count: summary.nonNullCount }),
    ]
    if (
      summary.numericCount > 0 &&
      (summary.sumFormatted != null || summary.sum !== null) &&
      (summary.avgFormatted != null || summary.avg !== null) &&
      (summary.minFormatted != null || summary.min !== null) &&
      (summary.maxFormatted != null || summary.max !== null)
    ) {
      parts.push(
        t('studio.status.selectionSum', {
          value: summary.sumFormatted ?? formatAggregateNumber(summary.sum ?? 0),
        })
      )
      parts.push(
        t('studio.status.selectionAvg', {
          value: summary.avgFormatted ?? formatAggregateNumber(summary.avg ?? 0),
        })
      )
      parts.push(
        t('studio.status.selectionMin', {
          value: summary.minFormatted ?? formatAggregateNumber(summary.min ?? 0),
        })
      )
      parts.push(
        t('studio.status.selectionMax', {
          value: summary.maxFormatted ?? formatAggregateNumber(summary.max ?? 0),
        })
      )
    }
    if (summary.isTruncatedScan) {
      parts.push(t('studio.status.selectionFirst50k'))
    }
    const fullText = parts.join(' · ')
    this.statusSelectionEl.textContent = fullText
    this.statusSelectionEl.title = `${parts.join('\n')}\n\n${copyHint}`
    this.statusSelectionEl.setAttribute('aria-label', `${fullText}. ${copyHint}`)
    this.statusSelectionEl.style.display = 'inline-block'
  }

  private setGridSearchMode(mode: 'filter' | 'find'): void {
    this.syncSearchModeUiOnly(mode)
    this.applyClientSearchOrFind()
  }

  private updateFindCounter(state?: { total: number; activeIndex: number } | null): void {
    if (!this.findCountEl) return
    if (!state || state.total === 0) {
      this.findCountEl.textContent = '0 / 0'
      return
    }
    this.findCountEl.textContent = `${state.activeIndex + 1} / ${state.total}`
  }

  private applyClientSearchOrFind(): void {
    const val = this.clientSearchEl?.value || ''
    if (this.searchMode === 'find') {
      this.dataGrid?.setClientFilter('')
      const state = this.dataGrid?.setFindQuery(val)
      this.updateFindCounter(state)
    } else {
      this.dataGrid?.setFindQuery('')
      this.dataGrid?.setClientFilter(val)
      this.saveStudioViewState(false)
    }
    if (this.isShowingSqlResult) {
      this.captureActiveResultTabState()
    }
  }

  private async handleQuickFilter(
    predicateSql: string,
    mode: 'replace' | 'and'
  ): Promise<void> {
    if (!predicateSql.trim()) return
    if (this.isShowingSqlResult) {
      const parsed = parseClientQuickFilterPredicate(predicateSql)
      if (parsed) {
        if (mode === 'replace') {
          this.dataGrid?.clearClientColumnFilters()
        }
        this.dataGrid?.addClientColumnFilter(parsed.column, parsed.value, parsed.op)
        this.updateStatus(t('studio.filter.filteredSqlResult', { predicate: predicateSql }))
      }
      return
    }
    if (!this.whereInputEl) return
    const existing = this.whereInputEl.value.trim()
    this.whereInputEl.value =
      mode === 'and' && existing ? `(${existing}) AND (${predicateSql})` : predicateSql
    await this.applyServerFilters()
  }

  private async handleColumnHeaderFilter(
    column: string,
    value: string,
    op: ColumnHeaderFilterOp,
    mode: 'query' | 'client' | 'clear'
  ): Promise<void> {
    if (mode === 'clear') {
      this.dataGrid?.removeClientColumnFilter(column)
      this.updateStatus(t('studio.filter.clearedCol', { column }))
      return
    }
    if (mode === 'client') {
      this.dataGrid?.addClientColumnFilter(column, value, op)
      this.updateStatus(t('studio.filter.filteredLoaded', { column }))
      return
    }
    const driver = this.getActiveConnection()?.driver || 'sqlite'
    if (this.isShowingSqlResult) {
      const curState = this.consoleTabs.getResultTabState(this.activeResultSetIndex)
      const rs = this.activeQueryResult?.resultSets?.[this.activeResultSetIndex]
      const baseSql = (
        curState?.baseStatementSql ||
        rs?.sql ||
        this.activeExecutedSql ||
        ''
      ).trim()
      const injected = injectSqlColumnFilter(baseSql, column, value, op, driver)
      if (injected.ok && this.activeConnectionId) {
        await this.refreshSingleResultSet(
          this.consoleTabs.getActiveTabId(),
          this.activeResultSetIndex,
          this.activeConnectionId,
          injected.sql,
          {
            preserveWhere: curState?.whereClause ?? '',
            preserveOrderBy: curState?.orderByClause ?? '',
            preserveSearchMode: this.searchMode,
            preserveClientSearch: this.clientSearchEl?.value || '',
          }
        )
        return
      }
      this.dataGrid?.addClientColumnFilter(column, value, op)
      this.updateStatus(t('studio.filter.filteredLoadedSql', { column }))
      return
    }
    const predicate = buildColumnHeaderPredicate(column, value, op, driver)
    await this.handleQuickFilter(predicate, 'and')
  }

  private async handleNavigateForeignKey(
    refTable: string,
    refColumn: string,
    value: unknown
  ): Promise<void> {
    if (!this.activeConnectionId || !refTable) return
    const cleanRef = refTable.trim()
    let targetSchema: string | undefined
    let targetTableName = cleanRef
    if (cleanRef.includes('.')) {
      const parts = cleanRef.split('.')
      targetSchema = parts[0]?.replace(/^["`[]|["`\]]$/g, '')
      targetTableName = (parts[parts.length - 1] || cleanRef).replace(/^["`[]|["`\]]$/g, '')
    } else {
      targetTableName = cleanRef.replace(/^["`[]|["`\]]$/g, '')
    }

    const matched = this.schemaObjects.find(
      (o) =>
        o.name.toLowerCase() === targetTableName.toLowerCase() &&
        (!targetSchema || (o.schema || '').toLowerCase() === targetSchema.toLowerCase())
    )
    const resolvedTable = matched ? matched.name : targetTableName
    const resolvedSchema = matched ? matched.schema : targetSchema

    const driver = this.getActiveConnection()?.driver || 'sqlite'
    const predicate = buildQuickFilterPredicate(
      refColumn,
      value,
      value === null || value === undefined ? 'is-null' : 'eq',
      driver
    )

    this.activeTable = resolvedTable
    this.activeSchema = resolvedSchema
    this.activeWhereClause = predicate
    this.activeOrderByClause = undefined
    this.currentPage = 1
    this.isShowingSqlResult = false
    if (this.whereInputEl) this.whereInputEl.value = predicate
    if (this.orderByInputEl) this.orderByInputEl.value = ''
    this.cancelClientSearchDebounce()
    if (this.clientSearchEl && this.clientSearchEl.value) {
      this.clientSearchEl.value = ''
    }
    this.dataGrid?.setClientFilter('')
    this.dataGrid?.setFindQuery('')
    this.updateFindCounter(null)
    this.dataGrid?.clearSortIndicator()
    this.updateSelectedTableHighlight()
    this.sqlConsole?.updateSchema(this.schemaMap, resolvedTable)
    this.updateMetadataHeader('table', resolvedTable)
    if (resolvedSchema) {
      this.updateMetadataHeader('schema', resolvedSchema)
    }
    if (!isGridVisibleMode(this.activeViewMode)) {
      this.switchMode('split')
    }
    this.lastInspectorLoadedKey = ''
    await this.loadTableData(this.activeConnectionId, resolvedTable, 1)
    this.updateStatus(t('studio.filter.fkJumpStatus', { table: resolvedTable, predicate }))
  }

  private handleColumnConfigChanged(config: TableColumnConfig): void {
    if (this.isShowingSqlResult || !this.activeTable) return
    const key = this.getCurrentTableConfigKey()
    if (config.hidden.length === 0 && config.pinned.length === 0) {
      delete this.columnConfigByTable[key]
    } else {
      this.columnConfigByTable[key] = {
        hidden: [...config.hidden],
        pinned: [...config.pinned],
      }
    }
    this.saveStudioViewState(false)
  }

  private getTableDisplayPatchQueue(tableKey: string) {
    let queue = this.tableDisplayPatchQueues.get(tableKey)
    if (!queue) {
      queue = {
        inFlight: false,
        dirty: false,
        overwrittenByRemoteWhileInFlight: false,
        inFlightSentNormalized: null,
        latestLocalEntry: null,
        hasPendingRemoteRebase: false,
        pendingRemoteRebaseEntry: null,
        pendingRemoteRebaseRev: 0,
        recentSelfRevisions: new Set<number>(),
      }
      this.tableDisplayPatchQueues.set(tableKey, queue)
    }
    return queue
  }

  private setPendingRemoteRebase(
    queue: {
      hasPendingRemoteRebase: boolean
      pendingRemoteRebaseEntry: TableDisplayStateEntry | null
      pendingRemoteRebaseRev: number
    },
    entry: TableDisplayStateEntry | null,
    rev: number
  ): void {
    const cleanRev = typeof rev === 'number' && Number.isFinite(rev) && rev > 0 ? Math.floor(rev) : 0
    if (!queue.hasPendingRemoteRebase || cleanRev >= queue.pendingRemoteRebaseRev) {
      queue.hasPendingRemoteRebase = true
      queue.pendingRemoteRebaseEntry = entry
      queue.pendingRemoteRebaseRev = cleanRev
    }
  }

  private clearPendingRemoteRebase(queue: {
    hasPendingRemoteRebase: boolean
    pendingRemoteRebaseEntry: TableDisplayStateEntry | null
    pendingRemoteRebaseRev: number
  }): void {
    queue.hasPendingRemoteRebase = false
    queue.pendingRemoteRebaseEntry = null
    queue.pendingRemoteRebaseRev = 0
  }

  private clearStudioColumnConfigCache(tableKey: string): boolean {
    let deleted = false
    if (Object.prototype.hasOwnProperty.call(this.columnConfigByTable, tableKey)) {
      delete this.columnConfigByTable[tableKey]
      deleted = true
    }
    if (
      this.activeConnectionId &&
      this.activeTable &&
      canUseLegacyStudioTableKeyFallback(this.activeConnectionId, this.activeSchema, this.activeTable)
    ) {
      const activeKey = buildStudioTableKey(this.activeConnectionId, this.activeSchema, this.activeTable)
      if (activeKey === tableKey) {
        const legacyKey = buildLegacyStudioTableKey(
          this.activeConnectionId,
          this.activeSchema,
          this.activeTable
        )
        if (legacyKey !== tableKey && Object.prototype.hasOwnProperty.call(this.columnConfigByTable, legacyKey)) {
          delete this.columnConfigByTable[legacyKey]
          deleted = true
        }
      }
    }
    return deleted
  }

  private recordSelfTableDisplayRevision(
    queue: { recentSelfRevisions: Set<number> },
    rev: number
  ): void {
    if (!(rev > 0)) return
    queue.recentSelfRevisions.delete(rev)
    queue.recentSelfRevisions.add(rev)
    while (queue.recentSelfRevisions.size > 16) {
      const oldest = queue.recentSelfRevisions.values().next().value
      if (oldest === undefined) break
      queue.recentSelfRevisions.delete(oldest)
    }
  }

  private getTableDisplayRevision(tableKey: string): number {
    return (
      this.tableDisplayRevisionByKey.get(tableKey) ??
      (tableKey === this.currentTableDisplayKey ? this.currentTableDisplayRevision : 0)
    )
  }

  private setTableDisplayRevision(tableKey: string, rev: number): void {
    this.tableDisplayRevisionByKey.set(tableKey, rev)
    if (tableKey === this.currentTableDisplayKey) {
      this.currentTableDisplayRevision = rev
    }
  }

  private async hydrateTableDisplayState(tableKey: string): Promise<void> {
    if (
      this.isDestroyed ||
      this.isShowingSqlResult ||
      !tableKey ||
      typeof window === 'undefined' ||
      !window.orca?.plugin?.request
    ) {
      return
    }
    const prevKey = this.currentTableDisplayKey
    const prevRev = this.tableDisplayRevisionByKey.get(tableKey) ?? 0
    this.currentTableDisplayKey = tableKey
    this.currentTableDisplayRevision = prevRev
    const reqGen = ++this.tableDisplayReqGen
    try {
      let res = await this.requestPlugin<{
        tableKey: string
        entry: TableDisplayStateEntry | null
        revision: number
      }>('ui.tableDisplayState.get', { tableKey })
      if (this.isDestroyed || this.isShowingSqlResult) return
      if (this.getCurrentTableConfigKey() !== tableKey || reqGen !== this.tableDisplayReqGen) {
        return
      }
      if (
        !res?.entry &&
        this.activeConnectionId &&
        this.activeTable &&
        canUseLegacyStudioTableKeyFallback(
          this.activeConnectionId,
          this.activeSchema,
          this.activeTable
        )
      ) {
        const legacyKey = buildLegacyStudioTableKey(
          this.activeConnectionId,
          this.activeSchema,
          this.activeTable
        )
        if (legacyKey !== tableKey) {
          const legacyRes = await this.requestPlugin<{
            tableKey: string
            entry: TableDisplayStateEntry | null
            revision: number
          }>('ui.tableDisplayState.get', { tableKey: legacyKey }).catch(() => null)
          if (this.isDestroyed || this.isShowingSqlResult) return
          if (this.getCurrentTableConfigKey() !== tableKey || reqGen !== this.tableDisplayReqGen) {
            return
          }
          if (legacyRes?.entry) {
            res = legacyRes
          }
        }
      }
      const queue = this.getTableDisplayPatchQueue(tableKey)
      if (queue.inFlight || queue.dirty) return
      const nextRev = typeof res?.revision === 'number' && Number.isFinite(res.revision) ? res.revision : 0
      const latestKnown = this.getTableDisplayRevision(tableKey)
      if (nextRev > 0 && nextRev < latestKnown) {
        return
      }
      if (nextRev > 0) {
        this.setTableDisplayRevision(tableKey, nextRev)
      }
      if (res?.entry) {
        this.dataGrid?.applyTableDisplayState(res.entry)
        this.colsPopoverSync?.()
      } else {
        if (nextRev === 0) {
          this.setTableDisplayRevision(tableKey, 0)
        }
        if (nextRev > 0 || prevRev > 0 || latestKnown > 0 || (prevKey && prevKey !== tableKey)) {
          if (
            (nextRev > 0 || prevRev > 0 || latestKnown > 0) &&
            this.clearStudioColumnConfigCache(tableKey)
          ) {
            this.saveStudioViewState(false)
          }
          this.dataGrid?.applyTableDisplayState(null)
          this.colsPopoverSync?.()
        }
      }
    } catch {
      // Best-effort table display hydration
    }
  }

  private async handleTableDisplayStateChanged(entry: TableDisplayStateEntry): Promise<void> {
    if (
      this.isDestroyed ||
      this.isShowingSqlResult ||
      !this.activeTable ||
      !this.activeConnectionId ||
      typeof window === 'undefined' ||
      !window.orca?.plugin?.request
    ) {
      return
    }
    const tableKey = this.getCurrentTableConfigKey()
    if (!tableKey) return
    this.currentTableDisplayKey = tableKey
    this.tableDisplayReqGen += 1
    const queue = this.getTableDisplayPatchQueue(tableKey)
    queue.latestLocalEntry = entry
    if (queue.inFlight) {
      queue.dirty = true
      return
    }
    await this.flushTableDisplayPatchQueue(tableKey)
  }

  private async flushTableDisplayPatchQueue(tableKey: string): Promise<void> {
    const queue = this.getTableDisplayPatchQueue(tableKey)
    if (queue.inFlight) return
    queue.inFlight = true
    let consecutiveFailures = 0
    try {
      while (!this.isDestroyed) {
        queue.dirty = false
        const isCurrentTable =
          !this.isShowingSqlResult && this.getCurrentTableConfigKey() === tableKey
        const sourceEntry =
          isCurrentTable && this.dataGrid
            ? this.dataGrid.exportTableDisplayStateEntry()
            : queue.latestLocalEntry
        if (!sourceEntry && !queue.hasPendingRemoteRebase) break

        let entryToSend = sourceEntry
        if (queue.hasPendingRemoteRebase) {
          const pendingEntry = queue.pendingRemoteRebaseEntry
          this.clearPendingRemoteRebase(queue)
          const rebased = rebaseTableDisplayStateEntry(
            queue.inFlightSentNormalized,
            sourceEntry,
            pendingEntry
          )
          if (rebased) {
            entryToSend = rebased
            if (isCurrentTable && this.dataGrid) {
              this.dataGrid.applyTableDisplayState(rebased)
              this.colsPopoverSync?.()
            }
          } else {
            entryToSend = {
              columnOrder: [],
              hiddenColumns: [],
              pinnedColumns: [],
              columnWidths: {},
              wrapCells: false,
              wrapMaxLines: 4,
              highlightRules: [],
              updatedAt: Date.now(),
              revision: this.getTableDisplayRevision(tableKey),
            }
            if (isCurrentTable && this.dataGrid) {
              if (this.clearStudioColumnConfigCache(tableKey)) {
                this.saveStudioViewState(false)
              }
              this.dataGrid.applyTableDisplayState(null)
              this.colsPopoverSync?.()
            }
          }
        }
        if (!entryToSend) break

        const sentNormalized = normalizeTableDisplayStateEntry(entryToSend)
        queue.inFlightSentNormalized = sentNormalized
        queue.overwrittenByRemoteWhileInFlight = false
        const baseRev = this.getTableDisplayRevision(tableKey)
        try {
          const res = await this.requestPlugin<{
            ok: boolean
            tableKey: string
            entry: TableDisplayStateEntry | null
            revision: number
          }>('ui.tableDisplayState.patch', {
            tableKey,
            patch: {
              columnOrder: entryToSend.columnOrder,
              hiddenColumns: entryToSend.hiddenColumns,
              pinnedColumns: entryToSend.pinnedColumns,
              columnWidths: entryToSend.columnWidths,
              wrapCells: entryToSend.wrapCells,
              wrapMaxLines: entryToSend.wrapMaxLines,
              highlightRules: entryToSend.highlightRules,
            },
            baseRevision: baseRev,
          })
          if (this.isDestroyed) break
          consecutiveFailures = 0
          const nextRev = typeof res?.revision === 'number' && Number.isFinite(res.revision) ? res.revision : 0
          const known = this.getTableDisplayRevision(tableKey)
          if (nextRev > 0) {
            this.recordSelfTableDisplayRevision(queue, nextRev)
            if (nextRev > known) {
              this.setTableDisplayRevision(tableKey, nextRev)
            }
          }
          if (!(nextRev > 0 && nextRev < known) && res && 'entry' in res) {
            const sameAsSent = areTableDisplayStateEntriesEquivalent(res.entry, sentNormalized)
            if (!sameAsSent || queue.overwrittenByRemoteWhileInFlight) {
              if (queue.dirty) {
                if (!sameAsSent) {
                  this.setPendingRemoteRebase(queue, res.entry, nextRev)
                }
              } else if (!this.isShowingSqlResult && this.getCurrentTableConfigKey() === tableKey) {
                if (!normalizeTableDisplayStateEntry(res.entry) && this.clearStudioColumnConfigCache(tableKey)) {
                  this.saveStudioViewState(false)
                }
                this.dataGrid?.applyTableDisplayState(res.entry)
                this.colsPopoverSync?.()
              }
            }
          }
          if (!queue.dirty) break
        } catch {
          consecutiveFailures += 1
          if (consecutiveFailures >= 2 || !queue.dirty) {
            queue.dirty = false
            this.clearPendingRemoteRebase(queue)
            break
          }
        }
      }
    } finally {
      queue.inFlight = false
      queue.overwrittenByRemoteWhileInFlight = false
      queue.inFlightSentNormalized = null
    }
  }

  private closeColumnsPopover(): void {
    this.colsPopoverSync = null
    this.colsPopoverApplyLocale = null
    if (this.colsPopoverOutsideCleanup) {
      this.colsPopoverOutsideCleanup()
      this.colsPopoverOutsideCleanup = null
    }
    if (this.colsPopoverEl) {
      this.colsPopoverEl.remove()
      this.colsPopoverEl = null
    }
    this.columnsBtn?.classList.remove('active')
  }

  private toggleColumnsPopover(): void {
    if (this.colsPopoverEl) {
      this.closeColumnsPopover()
      return
    }
    if (!this.dataGrid || !this.columnsBtn || typeof document === 'undefined' || !document.body) {
      return
    }
    const mounted = mountStudioColumnsPopover(this.dataGrid, this.columnsBtn, () => {
      this.closeColumnsPopover()
    })
    this.colsPopoverEl = mounted.popoverEl
    this.colsPopoverOutsideCleanup = mounted.outsideCleanup
    this.colsPopoverSync = mounted.syncState ?? null
    this.colsPopoverApplyLocale = mounted.applyLocale ?? null
  }

  private openValueInspector(info?: SelectedCellInfo): void {
    this.expandGridPaneIfCollapsed()
    this.valueInspector.open(info)
  }

  private closeValueInspector(): void {
    this.valueInspectorWasVisibleBeforeCollapse = false
    this.valueInspector.close()
  }

  private toggleValueInspector(): void {
    if (this.isGridPaneCollapsedInActiveMode()) {
      this.expandGridPaneIfCollapsed()
      this.valueInspector.open()
      return
    }
    this.valueInspector.toggle()
  }

  private handleCellSelectionChanged(info: SelectedCellInfo | null): void {
    this.valueInspector.handleSelectionChanged(info)
  }

  private findActiveSchemaObject(): SchemaObject | undefined {
    if (!this.activeTable) return undefined
    return (
      this.schemaObjects.find(
        (o) => o.name === this.activeTable && (o.schema || '') === (this.activeSchema || '')
      ) || this.schemaObjects.find((o) => o.name === this.activeTable)
    )
  }

  private async countRowsForObject(item: SchemaObject): Promise<void> {
    if (!this.activeConnectionId || typeof window === 'undefined' || !window.orca?.plugin?.request) {
      return
    }
    const driver = this.getActiveConnection()?.driver || 'sqlite'
    if (driver === 'redis') return
    const seq = ++this.countRowsSeq
    const targetConnId = this.activeConnectionId
    const normalizedSchema =
      driver === 'sqlite' || driver === 'libsql' || driver === 'd1'
        ? ''
        : item.schema === 'main'
          ? ''
          : item.schema
    const sql = buildDialectCountQuery(driver, normalizedSchema, item.name)
    this.updateStatus(t('studio.count.counting', { name: item.name }))
    try {
      const res = await this.requestPlugin<QueryResult>(
        'query.run',
        {
          connectionId: targetConnId,
          queryId: `count_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sql,
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (seq !== this.countRowsSeq || this.activeConnectionId !== targetConnId) return
      const firstRow = res.rows?.[0]
      let countVal: unknown
      if (Array.isArray(firstRow)) {
        countVal = firstRow[0]
      } else if (firstRow && typeof firstRow === 'object') {
        const vals = Object.values(firstRow)
        countVal = vals[0]
      }
      const numStr = String(countVal ?? '—')
      const parsedCount = typeof countVal === 'number' || typeof countVal === 'bigint' ||
        (typeof countVal === 'string' && /^\d+$/.test(countVal.trim()))
        ? Number(countVal)
        : NaN
      if (Number.isSafeInteger(parsedCount) && parsedCount >= 0) {
        this.recordObjectRowEstimate(targetConnId, item.name, item.schema, parsedCount)
      }
      this.showQueryBanner(
        'success',
        t('studio.count.bannerResult', {
          name: item.name,
          rows: numStr,
          ms: res.executionTimeMs,
        }),
        sql
      )
      this.updateStatus(t('studio.count.statusResult', { name: item.name, rows: numStr }))
    } catch (err: unknown) {
      if (seq !== this.countRowsSeq || this.activeConnectionId !== targetConnId) return
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.count.failedTitle', { name: item.name }), msg)
      this.updateStatus(t('studio.count.errorStatus', { message: msg }))
    }
  }

  private closeActiveModal(): void {
    if (this.activeModalKeyCleanup || this.activeModalBackdrop) {
      closeActiveStudioCollapsibleDropdown()
    }
    if (this.activeModalKeyCleanup) {
      this.activeModalKeyCleanup()
      this.activeModalKeyCleanup = null
    }
    if (this.activeModalBackdrop) {
      this.activeModalBackdrop.remove()
      this.activeModalBackdrop = null
    }
    const dismiss = this.activeModalDismiss
    this.activeModalDismiss = null
    if (dismiss) {
      try {
        dismiss()
      } catch {
        // Ignore modal dismiss cleanup errors
      }
    }
  }

  private static modalTitleSeq = 0

  private mountStudioModal(
    modalEl: HTMLElement,
    canClose: () => boolean = () => true,
    onDismiss?: () => void
  ): HTMLDivElement | null {
    if (this.isDestroyed) {
      try {
        onDismiss?.()
      } catch {
        // Ignore modal dismiss cleanup errors
      }
      return null
    }
    this.closeActiveModal()
    closeActiveStudioCollapsibleDropdown()
    if (typeof document === 'undefined' || !document.body) {
      try {
        onDismiss?.()
      } catch {
        // Ignore modal dismiss cleanup errors
      }
      return null
    }
    const backdrop = document.createElement('div')
    backdrop.className = 'datanoa-modal-backdrop'
    backdrop.setAttribute('role', 'dialog')
    backdrop.setAttribute('aria-modal', 'true')
    const titleEl = modalEl.querySelector(
      'h1, h2, h3, .datanoa-modal-title, .datanoa-modal-head span, .datanoa-feedback-title, .datanoa-import-title, .datanoa-cmd-title, [role="heading"]'
    )
    if (titleEl && (titleEl.textContent || '').trim().length > 0) {
      if (!titleEl.id) {
        titleEl.id = `datanoa-modal-title-${++DatanoaStudioEditor.modalTitleSeq}`
      }
      backdrop.setAttribute('aria-labelledby', titleEl.id)
    } else if (
      !backdrop.hasAttribute('aria-label') &&
      !backdrop.hasAttribute('aria-labelledby')
    ) {
      backdrop.setAttribute(
        'aria-label',
        modalEl.getAttribute('aria-label') || t('studio.modal.defaultAriaLabel')
      )
    }
    const rawActive = typeof document !== 'undefined' ? document.activeElement : null
    const previousFocus: HTMLElement | null =
      typeof HTMLElement === 'function' && rawActive instanceof HTMLElement
        ? rawActive
        : rawActive && typeof (rawActive as { focus?: unknown }).focus === 'function'
          ? (rawActive as HTMLElement)
          : null
    backdrop.appendChild(modalEl)
    this.activeModalDismiss = () => {
      try {
        onDismiss?.()
      } finally {
        if (
          !this.isDestroyed &&
          !this.activeModalBackdrop &&
          previousFocus &&
          previousFocus.isConnected !== false &&
          typeof previousFocus.focus === 'function'
        ) {
          try {
            previousFocus.focus({ preventScroll: true })
          } catch {
            previousFocus.focus()
          }
        }
      }
    }
    let pointerDownTarget: EventTarget | null = null
    backdrop.addEventListener('pointerdown', (e) => {
      pointerDownTarget = e.target
    })
    backdrop.addEventListener('mousedown', (e) => {
      pointerDownTarget = e.target
    })
    backdrop.addEventListener('click', (e) => {
      const startedOnBackdrop = !pointerDownTarget || pointerDownTarget === backdrop
      pointerDownTarget = null
      if (e.target === backdrop && startedOnBackdrop && canClose()) {
        this.closeActiveModal()
      }
    })
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const focusableSelector =
        'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      const isVisibleFocusable = (el: Element): el is HTMLElement => {
        const isHtmlEl =
          typeof HTMLElement === 'function'
            ? el instanceof HTMLElement
            : typeof el === 'object' && el !== null && typeof (el as { focus?: unknown }).focus === 'function'
        if (!isHtmlEl) return false
        const htmlEl = el as HTMLElement
        if (htmlEl.hidden) return false
        let node: HTMLElement | null = htmlEl
        while (node && node !== backdrop) {
          if (node.hidden) return false
          if (typeof window.getComputedStyle === 'function') {
            const st = window.getComputedStyle(node)
            if (st.display === 'none' || st.visibility === 'hidden') return false
          } else if (node.style?.display === 'none' || node.style?.visibility === 'hidden') {
            return false
          }
          node = node.parentElement
        }
        return true
      }
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          if (document.querySelector('.datanoa-fp-overlay, .datanoa-ssh-trust-overlay')) return
          ev.preventDefault()
          ev.stopPropagation()
          if (canClose()) {
            this.closeActiveModal()
          }
          return
        }
        if (ev.key === 'Tab') {
          if (document.querySelector('.datanoa-fp-overlay, .datanoa-ssh-trust-overlay')) return
          const focusables = Array.from(modalEl.querySelectorAll(focusableSelector)).filter(
            isVisibleFocusable
          )
          if (focusables.length === 0) return
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          const active = document.activeElement
          const activeInside =
            active !== null &&
            typeof modalEl.contains === 'function' &&
            (typeof Node !== 'function' || active instanceof Node) &&
            modalEl.contains(active)
          if (ev.shiftKey) {
            if (active === first || !activeInside) {
              ev.preventDefault()
              last.focus()
            }
          } else if (active === last || !activeInside) {
            ev.preventDefault()
            first.focus()
          }
        }
      }
      window.addEventListener('keydown', onKey, true)
      this.activeModalKeyCleanup = () => {
        window.removeEventListener('keydown', onKey, true)
      }
    }
    this.activeModalBackdrop = backdrop
    document.body.appendChild(backdrop)
    return backdrop
  }

  private pruneStaleConnectionCaches(liveConnIds: ReadonlySet<string>): boolean {
    let pruned = false
    const liveList = Array.from(liveConnIds)
    const decodeConnPrefix = (key: string): string => {
      const sepIdx = key.indexOf(':')
      if (sepIdx < 0) return ''
      try {
        return decodeURIComponent(key.slice(0, sepIdx))
      } catch {
        return ''
      }
    }
    const pruneRecord = (rec: Record<string, unknown> | undefined): void => {
      if (!rec || typeof rec !== 'object') return
      for (const cid of Object.keys(rec)) {
        if (!liveConnIds.has(cid)) {
          delete rec[cid]
          pruned = true
        }
      }
    }
    pruneRecord(this.selectedSchemaByConn)
    pruneRecord(this.selectedSchemaUpdatedAtByConn)
    pruneRecord(this.availableSchemasByConn)
    pruneRecord(this.defaultSchemaByConn)
    if (this.schemaObjectsByConnSchema instanceof Map) {
      for (const key of Array.from(this.schemaObjectsByConnSchema.keys())) {
        const rawCid = decodeConnPrefix(key)
        if (!rawCid || !liveConnIds.has(rawCid)) {
          this.schemaObjectsByConnSchema.delete(key)
          pruned = true
        }
      }
    }
    if (this.tableDetailsCache instanceof Map) {
      for (const key of Array.from(this.tableDetailsCache.keys())) {
        const normKey = normalizeStudioTableKey(key)
        const matchesLive = liveList.some((cid) => studioTableKeyMatchesConnection(normKey, cid))
        if (!matchesLive) {
          this.tableDetailsCache.delete(key)
          pruned = true
        }
      }
    }
    if (this.columnConfigByTable && typeof this.columnConfigByTable === 'object') {
      for (const key of Object.keys(this.columnConfigByTable)) {
        const normKey = normalizeStudioTableKey(key)
        const matchesLive = liveList.some((cid) => studioTableKeyMatchesConnection(normKey, cid))
        if (!matchesLive) {
          delete this.columnConfigByTable[key]
          pruned = true
        }
      }
    }
    if (this.pendingDocConnectionId && !liveConnIds.has(this.pendingDocConnectionId)) {
      this.pendingDocConnectionId = null
      this.pendingDocTable = null
      this.pendingDocSchema = undefined
      pruned = true
    }
    if (this.storedActiveConnectionId && !liveConnIds.has(this.storedActiveConnectionId)) {
      this.storedActiveConnectionId = null
      clearStoredActiveConnectionId(
        typeof this.scheduleHostCall === 'function'
          ? (method, fn, opts) => this.scheduleHostCall(method, fn, opts)
          : undefined
      )
      pruned = true
    }
    if (this.activeConnectionId && !liveConnIds.has(this.activeConnectionId)) {
      pruned = true
    }
    if (this.pendingBootDataCache && typeof this.pendingBootDataCache === 'object') {
      const bootCache = this.pendingBootDataCache
      if (bootCache.activeConnectionId && !liveConnIds.has(bootCache.activeConnectionId)) {
        this.pendingBootDataCache = null
        pruned = true
      } else {
        pruneRecord(bootCache.selectedSchemaByConn as Record<string, unknown> | undefined)
        pruneRecord(bootCache.availableSchemasByConn as Record<string, unknown> | undefined)
        pruneRecord(bootCache.defaultSchemaByConn as Record<string, unknown> | undefined)
        if (bootCache.schemaObjectsByKey && typeof bootCache.schemaObjectsByKey === 'object') {
          for (const key of Object.keys(bootCache.schemaObjectsByKey)) {
            const rawCid = decodeConnPrefix(key)
            if (!rawCid || !liveConnIds.has(rawCid)) {
              delete bootCache.schemaObjectsByKey[key]
              pruned = true
            }
          }
        }
      }
    }
    const localWarm = readLocalStudioWarmCache()
    if (localWarm && typeof localWarm === 'object') {
      const noActiveLiveWarm = liveConnIds.size === 0 || !localWarm.activeConnectionId
      if (
        (localWarm.activeConnectionId && !liveConnIds.has(localWarm.activeConnectionId)) ||
        (Array.isArray(localWarm.connections) &&
          localWarm.connections.some((c) => Boolean(c && c.id && !liveConnIds.has(c.id)))) ||
        (noActiveLiveWarm &&
          (Boolean(localWarm.activeTable) ||
            Boolean(localWarm.activeReadOnlyObject) ||
            Boolean(localWarm.activeObjectKind) ||
            Boolean(localWarm.selectedSchema) ||
            Boolean(localWarm.whereClause) ||
            Boolean(localWarm.orderByClause) ||
            (Array.isArray(localWarm.schemaObjects) && localWarm.schemaObjects.length > 0) ||
            (Array.isArray(localWarm.availableSchemas) && localWarm.availableSchemas.length > 0) ||
            (localWarm.schemaMap &&
              typeof localWarm.schemaMap === 'object' &&
              Object.keys(localWarm.schemaMap).length > 0)))
      ) {
        pruned = true
      } else {
        for (const rec of [
          localWarm.selectedSchemaByConn,
          localWarm.availableSchemasByConn,
          localWarm.defaultSchemaByConn,
        ]) {
          if (rec && typeof rec === 'object' && Object.keys(rec).some((cid) => !liveConnIds.has(cid))) {
            pruned = true
            break
          }
        }
        if (!pruned && localWarm.schemaObjectsByKey && typeof localWarm.schemaObjectsByKey === 'object') {
          for (const key of Object.keys(localWarm.schemaObjectsByKey)) {
            const rawCid = decodeConnPrefix(key)
            if (!rawCid || !liveConnIds.has(rawCid)) {
              pruned = true
              break
            }
          }
        }
      }
    }
    const localView = typeof this.readLocalStudioViewState === 'function' ? this.readLocalStudioViewState() : null
    if (localView && typeof localView === 'object') {
      const noActiveLiveView = liveConnIds.size === 0 || !localView.activeConnectionId
      if (
        (localView.activeConnectionId && !liveConnIds.has(localView.activeConnectionId)) ||
        (localView.selectedSchemaByConn &&
          typeof localView.selectedSchemaByConn === 'object' &&
          Object.keys(localView.selectedSchemaByConn).some((cid) => !liveConnIds.has(cid))) ||
        (localView.selectedSchemaUpdatedAtByConn &&
          typeof localView.selectedSchemaUpdatedAtByConn === 'object' &&
          Object.keys(localView.selectedSchemaUpdatedAtByConn).some((cid) => !liveConnIds.has(cid))) ||
        (localView.columnConfigByTable &&
          typeof localView.columnConfigByTable === 'object' &&
          Object.keys(localView.columnConfigByTable).some((key) => {
            const normKey = normalizeStudioTableKey(key)
            return !liveList.some((cid) => studioTableKeyMatchesConnection(normKey, cid))
          })) ||
        (noActiveLiveView &&
          (Boolean(localView.activeTable) ||
            Boolean(localView.activeSchema) ||
            Boolean(localView.activeWhereClause) ||
            Boolean(localView.activeOrderByClause) ||
            Boolean(localView.clientFilter)))
      ) {
        pruned = true
      }
    }
    return pruned
  }

  private clearConnectionSchemaState(connId: string): void {
    delete this.selectedSchemaByConn[connId]
    delete this.selectedSchemaUpdatedAtByConn[connId]
    delete this.availableSchemasByConn[connId]
    delete this.defaultSchemaByConn[connId]
    const prefix = `${encodeURIComponent(connId)}:`
    for (const k of Array.from(this.schemaObjectsByConnSchema.keys())) {
      if (k.startsWith(prefix)) {
        this.schemaObjectsByConnSchema.delete(k)
      }
    }
    for (const k of Array.from(this.tableDetailsCache.keys())) {
      if (studioTableKeyMatchesConnection(normalizeStudioTableKey(k), connId)) {
        this.tableDetailsCache.delete(k)
      }
    }
    for (const k of Object.keys(this.columnConfigByTable)) {
      if (studioTableKeyMatchesConnection(normalizeStudioTableKey(k), connId)) {
        delete this.columnConfigByTable[k]
      }
    }
    if (this.pendingBootDataCache?.activeConnectionId === connId) {
      this.pendingBootDataCache = null
    }
    if (this.activeConnectionId === connId) {
      this.selectedSchema = undefined
      this.activeSchema = undefined
      this.availableSchemas = []
      this.defaultSchema = undefined
    }
  }

  private async activateSavedConnection(savedId: string): Promise<void> {
    this.hasUserInteraction = true
    this.clearConnectionSchemaState(savedId)
    if (this.isStrictConnectionBoundTab() && this.boundConnectionId && savedId !== this.boundConnectionId) {
      await this.refreshConnections()
      await this.openConnectionInSeparateStudioTab(savedId)
      return
    }
    if (this.tabLifecycleBannerState?.kind === 'superseded') {
      await this.refreshConnections()
      return
    }
    if (savedId === this.activeConnectionId) {
      // Active profile changed (host, credentials, flags): force a full reset + re-introspection
      this.handleConnectionChanged(null)
    }
    this.pendingDocConnectionId = savedId
    this.pendingDocTable = null
    this.pendingDocSchema = undefined
    this.restoredPageOnBoot = 1
    this.saveStudioViewState(true)
    await this.refreshConnections()
  }

  private openConnectionModal(
    editProfile?: ConnectionProfile,
    options?: { focusSection?: 'tls' | 'ai' }
  ): void {
    if (this.isDestroyed) return
    openStudioConnectionModal(
      {
        isBackdropActive: (backdrop) =>
          backdrop !== null && this.activeModalBackdrop === backdrop,
        mountModal: (modalEl, canClose, onDismiss) =>
          this.mountStudioModal(modalEl, canClose, onDismiss),
        closeModal: () => this.closeActiveModal(),
        requestPlugin: <T = unknown>(
          method: string,
          payload?: Record<string, unknown>,
          options?: { timeoutMs?: number }
        ) => this.requestPlugin<T>(method, payload, options),
        createElapsedTimer: (onTick) => this.createElapsedTimer(onTick),
        updateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
        activateSavedConnection: (savedId) => this.activateSavedConnection(savedId),
        onWorkspacePinned: (savedId, workspaceScope) => {
          const scope = this.currentWorkspaceScope.trim()
          const alias = this.currentWorkspaceScopeAlias.trim()
          if (workspaceScope !== scope && workspaceScope !== alias) {
            void this.requestPlugin('studio.open', {
              connectionId: savedId,
              workspaceId: workspaceScope,
            }).catch(() => {})
          }
        },
        currentWorkspaceScope: this.currentWorkspaceScope,
        onConnectionDeleted: async (deletedId) => {
          this.hasUserInteraction = true
          this.connections = this.connections.filter((c) => c.id !== deletedId)
          this.clearConnectionSchemaState(deletedId)
          if (this.storedActiveConnectionId === deletedId) this.storedActiveConnectionId = null
          if (this.pendingDocConnectionId === deletedId) this.pendingDocConnectionId = null
          if (this.activeConnectionId === deletedId) {
            this.handleConnectionChanged(null)
          }
          this.snapshotCoalescer.enqueue({ dataCache: null })
          this.saveStudioViewState(true)
          this.updateStatus(t('studio.conn.deleteSuccess'))
          await this.refreshConnections()
        },
      },
      editProfile,
      options
    )
  }

  private openCreateTableModal(): void {
    const conn = this.getActiveConnection()
    const caps = conn
      ? getDriverCapabilities(conn.driver, { readOnly: Boolean(conn.readOnly) })
      : null
    if (!conn || !this.activeConnectionId) {
      this.updateStatus(t('studio.tx.noActiveConnReason'))
      return
    }
    if (!caps?.canCreateObject) {
      this.updateStatus(
        conn.readOnly
          ? t('studio.cap.readOnlyConnection')
          : t('studio.cap.createObjectUnsupported')
      )
      return
    }
    openStudioCreateTableModal({
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, onDismiss),
      closeModal: () => this.closeActiveModal(),
      activeConnection: this.getActiveConnection(),
      activeConnectionId: this.activeConnectionId,
      activeSchema: this.activeSchema,
      updateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
      createElapsedTimer: (onTick) => this.createElapsedTimer(onTick),
      requestPlugin: <T = unknown>(
        method: string,
        payload?: Record<string, unknown>,
        options?: { timeoutMs?: number }
      ) => this.requestPlugin<T>(method, payload, options),
      onTableCreated: async (connId, targetName, targetSchema, currentSql) => {
        if (this.activeConnectionId !== connId) return
        this.activeTable = targetName
        this.activeSchema = targetSchema
        this.showQueryBanner(
          'success',
          t('studio.createTable.createdToast', { name: targetName }),
          currentSql
        )
        await this.introspectSchema(connId, false, true)
      },
    })
  }

  private consumePendingImportAction(): void {
    if (this.isDestroyed || this.pendingDocAction !== 'import') return
    const target = this.pendingImportTarget
    if (
      target?.connectionId &&
      this.activeConnectionId &&
      target.connectionId !== this.activeConnectionId
    ) {
      return
    }
    this.pendingDocAction = null
    this.pendingImportTarget = null
    const targetTable = target?.table || this.activeTable
    const targetSchema = target?.schema ?? this.activeSchema
    let item: SchemaObject | undefined
    if (targetTable) {
      const matched = this.schemaObjects.find(
        (o) =>
          o.name === targetTable &&
          (targetSchema === undefined || (o.schema || '') === (targetSchema || ''))
      )
      item = matched ?? {
        name: targetTable,
        schema: targetSchema || '',
        kind: 'table',
      }
    }
    void this.openImportDataModal(item)
  }

  private async openImportDataModal(targetItem?: SchemaObject): Promise<void> {
    if (this.isDestroyed) return
    const conn = this.getActiveConnection()
    const connId = this.activeConnectionId
    if (!conn || !connId || conn.readOnly || conn.driver === 'redis') {
      this.updateStatus(t('studio.import.readOnlyOrRedis'))
      return
    }
    const importCaps = getDriverCapabilities(conn.driver, {
      readOnly: Boolean(conn.readOnly),
      objectKind: targetItem?.kind || (this.isActiveObjectTable() ? 'table' : 'view'),
    })
    if (!importCaps.canImport) {
      this.updateStatus(t('studio.cap.importUnsupported'))
      return
    }

    const tableName = targetItem?.name || this.activeTable
    const schemaName = targetItem ? targetItem.schema || undefined : this.activeSchema
    if (!tableName) {
      this.updateStatus(t('studio.import.selectTableBeforeImport'))
      return
    }
    if (targetItem?.kind === 'view' || (!targetItem && !this.isActiveObjectTable())) {
      this.updateStatus(t('studio.import.targetIsView'))
      return
    }

    const openSeq = ++this.importModalOpenSeq
    const cacheKey = buildStudioTableKey(connId, schemaName, tableName)
    let targetColumns: ColumnInfo[] = []
    const cachedDetails = this.tableDetailsCache.get(cacheKey)
    if (cachedDetails && cachedDetails.columns.length > 0) {
      targetColumns = cachedDetails.columns
    } else if (
      this.loadedDataTableKey === cacheKey &&
      this.isObjectActive(tableName, schemaName) &&
      !this.isShowingSqlResult &&
      this.dataGrid
    ) {
      const modelCols = this.dataGrid.getModel()?.columns || []
      const fullCols = modelCols.filter(
        (col): col is ColumnInfo => 'nullable' in col && 'isPrimaryKey' in col
      )
      if (fullCols.length > 0) {
        targetColumns = fullCols
      }
    }

    if (targetColumns.length === 0) {
      try {
        this.updateStatus(t('studio.import.loadingTableSchema', { table: tableName }))
        const details = await this.fetchTableDetailsDeduped(connId, tableName, schemaName, false)
        if (openSeq !== this.importModalOpenSeq || this.activeConnectionId !== connId) return
        if (details.kind === 'view') {
          this.updateStatus(t('studio.import.targetIsViewNamed', { table: tableName }))
          return
        }
        targetColumns = details.columns
      } catch (err: unknown) {
        if (openSeq !== this.importModalOpenSeq || this.activeConnectionId !== connId) return
        const msg = err instanceof Error ? err.message : String(err)
        this.showQueryBanner(
          'error',
          t('studio.import.unavailableTitle'),
          t('studio.import.unavailableDetail', { table: tableName, message: msg })
        )
        this.updateStatus(t('studio.import.unavailableStatus', { message: msg }))
        return
      }
    }

    const canStageInGrid =
      this.loadedDataTableKey === cacheKey &&
      this.isObjectActive(tableName, schemaName) &&
      !this.isShowingSqlResult &&
      this.currentCanEdit &&
      this.dataGrid !== null

    this.activeImportModalKey = cacheKey
    openStudioImportModal({
      mountModal: (modalEl, canClose) =>
        this.mountStudioModal(modalEl, canClose, () => {
          if (this.activeImportModalKey === cacheKey) {
            this.activeImportModalKey = null
          }
        }),
      closeModal: () => this.closeActiveModal(),
      activeConnection: conn,
      activeConnectionId: connId,
      targetTable: tableName,
      targetSchema: schemaName,
      targetColumns,
      canStageInGrid,
      updateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
      showQueryBanner: (kind, title, detail, opts) =>
        this.showQueryBanner(kind, title, detail, opts),
      createElapsedTimer: (onTick) => this.createElapsedTimer(onTick),
      requestPlugin: <T = unknown>(
        method: string,
        payload?: Record<string, unknown>,
        options?: { timeoutMs?: number }
      ) => this.requestPlugin<T>(method, payload, options),
      onStageRows: (records) => {
        if (
          !this.dataGrid ||
          this.activeConnectionId !== connId ||
          this.loadedDataTableKey !== cacheKey ||
          !this.isObjectActive(tableName, schemaName) ||
          this.isShowingSqlResult ||
          !this.currentCanEdit
        ) {
          return 0
        }
        const staged = this.dataGrid.stageImportedRows(records)
        if (staged > 0) {
          this.stagedImportSeq += 1
        }
        return staged
      },
      onDirectImportComplete: async (doneConnId, doneTable, doneSchema, insertedCount, options) => {
        if (this.activeConnectionId !== doneConnId) return
        if (this.isObjectActive(doneTable, doneSchema) && !this.isShowingSqlResult) {
          await this.loadTableData(doneConnId, doneTable, this.currentPage)
        }
        if (this.activeConnectionId !== doneConnId) return
        if (!options?.partial) {
          const qualified = doneSchema ? `${doneSchema}.${doneTable}` : doneTable
          this.showQueryBanner(
            'success',
            tp('studio.import.successBannerTitle', insertedCount),
            tp('studio.import.successBannerDetail', insertedCount, { qualified })
          )
          this.updateStatus(
            tp('studio.import.successStatus', insertedCount, { table: doneTable })
          )
        }
      },
    })
  }

  private openDangerTableModal(action: 'truncate' | 'drop', item: SchemaObject): void {
    const conn = this.getActiveConnection()
    const caps = conn
      ? getDriverCapabilities(conn.driver, {
          readOnly: Boolean(conn.readOnly),
          objectKind: item.kind,
        })
      : null
    if (!conn || !this.activeConnectionId) {
      this.updateStatus(t('studio.tx.noActiveConnReason'))
      return
    }
    const allowed = action === 'truncate' ? Boolean(caps?.canTruncate) : Boolean(caps?.canDrop)
    if (!allowed) {
      this.updateStatus(
        conn.readOnly
          ? t('studio.cap.readOnlyConnection')
          : action === 'truncate'
            ? t('studio.cap.truncateUnsupported')
            : t('studio.cap.dropUnsupported')
      )
      return
    }
    openStudioDangerTableModal(
      {
        mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
        closeModal: () => this.closeActiveModal(),
        activeConnection: this.getActiveConnection(),
        activeConnectionId: this.activeConnectionId,
        updateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
        showQueryBanner: (kind, title, detail, opts) =>
          this.showQueryBanner(kind, title, detail, opts),
        createElapsedTimer: (onTick) => this.createElapsedTimer(onTick),
        requestPlugin: <T = unknown>(
          method: string,
          payload?: Record<string, unknown>,
          options?: { timeoutMs?: number }
        ) => this.requestPlugin<T>(method, payload, options),
        onDangerActionSucceeded: async (connId, act, obj, actionTitle, sql) => {
          if (this.activeConnectionId !== connId) return
          this.showQueryBanner(
            'success',
            t('studio.dangerTable.actionSucceeded', { title: actionTitle }),
            sql
          )
          if (act === 'drop') {
            if (this.isObjectActive(obj.name, obj.schema)) {
              this.activeTable = null
              this.activeSchema = undefined
              this.lastInspectorLoadedKey = ''
      this.lastErLoadedKey = ''
      this.erDiagramView?.clear()
            }
            await this.introspectSchema(connId, false, true)
          } else if (this.isObjectActive(obj.name, obj.schema)) {
            await this.loadTableData(connId, obj.name, 1)
          }
        },
      },
      action,
      item
    )
  }

  private openSavedQueriesModal(): void {
    const conn = this.getActiveConnection()
    openStudioSavedQueriesModal({
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, onDismiss),
      closeModal: () => this.closeActiveModal(),
      currentSql: this.sqlConsole?.getText() ?? '',
      activeDialect: conn?.driver,
      requestPlugin: <T = unknown>(
        method: string,
        payload?: Record<string, unknown>,
        options?: { timeoutMs?: number }
      ) => this.requestPlugin<T>(method, payload, options),
      updateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
      onInsertSql: (sql, mode, title) => {
        if (mode === 'replace') {
          this.sqlConsole?.setText(sql)
          this.consoleTabs.updateActiveSql(sql)
        } else {
          this.saveActiveConsoleTabState()
          this.consoleTabs.addTab(sql, title)
          this.loadActiveConsoleTab()
          if (this.isShowingSqlResult) {
            this.clearSqlResultViewForEmptyTab()
          }
        }
        if (this.activeViewMode !== 'sql' && this.activeViewMode !== 'split') {
          this.switchMode('sql')
        }
        this.saveStudioViewState(false)
        this.sqlConsole?.focus()
      },
    })
  }

  private openCommandPalette(): void {
    openStudioCommandPalette({
      mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
      closeModal: () => this.closeActiveModal(),
      schemaObjects: this.schemaObjects,
      connections: this.connections,
      activeConnection: this.getActiveConnection(),
      sidebarCollapsed: this.sidebarCollapsed,
      selectSidebarObject: (obj) => this.activateSidebarObject(obj),
      openExportSchemaDdl: () => {
        void this.exportFullSchemaDdl()
      },
      selectConnection: (connId) => {
        this.hasUserInteraction = true
        this.pendingDocSchema = undefined
        this.pendingDocTable = null
        this.handleConnectionChanged(connId)
        if (this.shouldSyncMetadataHeaders()) {
          this.updateMetadataHeader('connectionId', connId)
          if (this.selectedSchema) {
            this.updateMetadataHeader('schema', this.selectedSchema)
          } else {
            this.removeMetadataHeader('schema')
          }
          this.removeMetadataHeader('table')
        }
        this.saveStudioViewState(true)
      },
      openConnectionModal: (editProfile) => this.openConnectionModal(editProfile),
      formatSqlInConsole: () => this.formatSqlInConsole(),
      openCreateTableModal: () => this.openCreateTableModal(),
      openImportDataModal: () => {
        void this.openImportDataModal()
      },
      openDriverManagerModal: () => this.openDriverManagerModal(),
      setSidebarCollapsed: (collapsed, persist) =>
        this.setSidebarCollapsed(collapsed, persist),
      switchMode: (mode) => this.switchMode(mode),
      toggleQueryHistory: () => this.toggleQueryHistory(),
      openSavedQueriesModal: () => this.openSavedQueriesModal(),
      handleRefreshAction: () => this.handleRefreshAction(),
      openShortcutsModal: () => this.openShortcutsModal(),
      openMcpSettingsModal: () => {
        void this.openMcpSettingsModal()
      },
      openLogsModal: () => {
        void this.openLogsModal()
      },
      openFeedbackModal: (initialKind) => this.openFeedbackModal(initialKind),
      openLanguagePicker: () => this.openLanguagePicker(this.langBtn),
      onThemeToggled: (isLight) => {
        this.sqlConsole?.setColorScheme(isLight)
      },
    })
  }

  private openDriverManagerModal(onCloseReturn?: () => void): void {
    const returnIfAlive = onCloseReturn
      ? () => {
          if (!this.isDestroyed) onCloseReturn()
        }
      : undefined
    openStudioDriverManagerModal({
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, () => {
          onDismiss?.()
          returnIfAlive?.()
        }),
      closeModal: () => {
        this.closeActiveModal()
      },
      requestPlugin: <T = unknown>(
        method: string,
        payload?: Record<string, unknown>,
        options?: { timeoutMs?: number }
      ) => this.requestPlugin<T>(method, payload, options),
    })
  }

  private applyMcpStatus(rawStatus: unknown): void {
    const value = String(rawStatus || '').trim().toLowerCase()
    const next: 'off' | 'listening' | 'error' =
      value === 'listening' || value === 'running' || value === 'active'
        ? 'listening'
        : value === 'error' || value === 'failed'
          ? 'error'
          : 'off'
    if (this.mcpBtn) {
      this.mcpBtn.dataset.mcpStatus = next
    }
    if (this.mcpDotEl) {
      this.mcpDotEl.classList.toggle('tone-ok', next === 'listening')
      this.mcpDotEl.classList.toggle('tone-danger', next === 'error')
      this.mcpDotEl.classList.toggle('tone-neutral', next === 'off')
    }
  }

  private async hydrateMcpStatus(): Promise<void> {
    if (this.isDestroyed || typeof window === 'undefined' || !window.orca?.plugin?.request) return
    try {
      const snap = await this.requestPlugin<McpSettingsSnapshot>('mcp.settings.get', {})
      if (!this.isDestroyed && snap && typeof snap === 'object') {
        this.applyMcpStatus(snap.status)
      }
    } catch {
      // Non-blocking: ignore if worker not ready or mocked minimally
    }
  }

  public async openMcpSettingsModal(): Promise<void> {
    if (this.isDestroyed) return
    await openSharedMcpSettingsModal({
      rpc: (name, input, opts) => this.requestPlugin(name, input, opts),
      copyText: (text) => copyTextFallback(text),
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, onDismiss),
      closeModal: () => this.closeActiveModal(),
      onStatusUpdated: (snap) => {
        if (!this.isDestroyed) {
          this.applyMcpStatus(snap?.status)
        }
      },
    })
  }

  private isMcpDocumentVisible(): boolean {
    if (typeof document === 'undefined') return true
    if (typeof document.visibilityState !== 'string') return true
    return document.visibilityState === 'visible'
  }

  private async handleMcpApprovalRequested(ev: unknown): Promise<void> {
    const id =
      ev && typeof ev === 'object' && typeof (ev as { id?: unknown }).id === 'string'
        ? ((ev as { id: string }).id).trim()
        : ''
    if (!id) return
    if (this.isDestroyed || !this.isMcpDocumentVisible()) return
    if (this.activeMcpApproval || this.claimingMcpApprovalId) return

    this.claimingMcpApprovalId = id
    this.inFlightMcpClaimIds.add(id)
    try {
      const claim = await this.requestPlugin<McpApprovalClaim | null>('mcp.approval.claim', { id })
      const claimed = Boolean(claim && typeof claim === 'object' && claim.id === id)
      const wasClaiming = this.claimingMcpApprovalId === id
      if (wasClaiming) {
        this.claimingMcpApprovalId = null
      }
      const wasClosed = this.closedMcpApprovalIds.delete(id)
      if (!claimed || wasClosed || !claim) return
      if (!wasClaiming || this.isDestroyed || !this.isMcpDocumentVisible()) {
        void this.requestPlugin('mcp.approval.resolve', { id, approved: false }).catch(() => {})
        return
      }
      const handle = openSharedMcpApprovalModal({
        rpc: (name, input, opts) => this.requestPlugin(name, input, opts),
        approval: claim,
        mountModal: (modalEl, canClose, onDismiss) =>
          this.mountStudioModal(modalEl, canClose, () => {
            if (this.activeMcpApproval?.approvalId === id) {
              this.activeMcpApproval = null
            }
            onDismiss?.()
          }),
        closeModal: () => this.closeActiveModal(),
      })
      if (handle) {
        this.activeMcpApproval = handle
      }
    } catch {
      if (this.claimingMcpApprovalId === id) {
        this.claimingMcpApprovalId = null
      }
      this.closedMcpApprovalIds.delete(id)
    } finally {
      this.inFlightMcpClaimIds.delete(id)
    }
  }

  private handleMcpApprovalClosed(ev: unknown): void {
    const id =
      ev && typeof ev === 'object' && typeof (ev as { id?: unknown }).id === 'string'
        ? ((ev as { id: string }).id).trim()
        : ''
    if (!id) return
    if (this.inFlightMcpClaimIds.has(id)) {
      this.closedMcpApprovalIds.add(id)
    }
    if (this.claimingMcpApprovalId === id) {
      this.claimingMcpApprovalId = null
    }
    if (this.activeMcpApproval && this.activeMcpApproval.approvalId === id) {
      const active = this.activeMcpApproval
      this.activeMcpApproval = null
      active.close({ resolveDeny: false })
    }
  }

  private async hydrateLogsBadge(): Promise<void> {
    if (this.isDestroyed || typeof window === 'undefined' || !window.orca?.plugin?.request) return
    try {
      const snap = await this.requestPlugin<PluginLogsSnapshot>('logs.list', { limit: 1 })
      if (!this.isDestroyed && snap && typeof snap === 'object') {
        this.logsBadgeController?.onUpdated({
          latestSeq: snap.latestSeq,
          totalCount: snap.totalCount,
          errorCount: snap.errorCount,
          warnCount: snap.warnCount,
        })
      }
    } catch {
      // Ignore if worker not ready or mocked minimally
    }
  }

  public async openLogsModal(): Promise<void> {
    if (this.isDestroyed) return
    this.logsBadgeController?.setOpen(true)
    await openSharedPluginLogsModal({
      rpc: (name, input, opts) => this.requestPlugin(name, input, opts),
      onSubscribeUpdated: (handler) => {
        this.logsUpdateListeners.add(handler)
        return () => {
          this.logsUpdateListeners.delete(handler)
        }
      },
      onViewed: (summary) => {
        this.logsBadgeController?.markViewed(summary)
      },
      copyText: (text) => copyTextFallback(text),
      mountModal: (modalEl, canClose, onDismiss) =>
        this.mountStudioModal(modalEl, canClose, () => {
          this.logsBadgeController?.setOpen(false)
          onDismiss?.()
        }),
      closeModal: () => this.closeActiveModal(),
    })
  }

  private openShortcutsModal(): void {
    openStudioShortcutsModal({
      mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
      closeModal: () => this.closeActiveModal(),
    })
  }

  public openFeedbackModal(initialKind: 'bug' | 'feature' = 'bug'): void {
    const conn = this.getActiveConnection()
    openStudioFeedbackModal(
      {
        mountModal: (modalEl, canClose) => this.mountStudioModal(modalEl, canClose),
        closeModal: () => this.closeActiveModal(),
        activeDriver: conn?.driver ?? null,
        activeViewMode: this.activeViewMode,
        isReadOnly: this.isActiveConnectionReadOnly(),
        lastQueryErrorText: this.lastQueryErrorText,
        updateStatus: (stateText, metricsText) => this.updateStatus(stateText, metricsText),
      },
      initialKind
    )
  }

  private async refreshSchemaObjectsOnly(connectionId: string): Promise<void> {
    if (typeof window === 'undefined' || !window.orca?.plugin?.request) return
    const reqToken = this.introspectToken
    try {
      const objects = await this.requestPlugin<SchemaObject[]>(
        'schema.listObjects',
        {
          connectionId,
          ...(this.selectedSchema ? { schema: this.selectedSchema } : {}),
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (reqToken !== this.introspectToken || this.activeConnectionId !== connectionId) return
      this.schemaObjects = objects || []
      const nextMap: Record<string, string[]> = {}
      for (const obj of this.schemaObjects) {
        nextMap[obj.name] = this.schemaMap[obj.name] || []
      }
      this.schemaMap = nextMap
      this.sqlConsole?.updateSchema(this.schemaMap, this.activeTable || undefined)
      this.renderSidebarObjects()
      if (this.activeViewMode === 'inspector' && this.activeTable) {
        void this.loadActiveTableSchema(true)
      }
    } catch {
      // Ignore background refresh error
    }
  }

  public async handleAlterTable(action: AlterTableAction): Promise<void> {
    if (this.isDestroyed) return
    if (!this.activeConnectionId) {
      this.updateStatus(t('studio.alter.selectConnectionFirst'))
      return
    }
    if (this.isActiveConnectionReadOnly()) {
      this.showQueryBanner(
        'error',
        t('studio.alter.readOnlyTitle'),
        t('studio.alter.readOnlyConnectionSentence')
      )
      this.updateStatus(t('studio.alter.readOnlyConnection'))
      return
    }
    const driver: DatabaseDriverType = this.getActiveConnection()?.driver || 'sqlite'
    let sql = ''
    try {
      sql = buildAlterTableSql(action, driver)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.alter.validationErrorTitle'), msg)
      this.updateStatus(t('studio.alter.errorStatus', { message: msg }))
      return
    }

    const targetConnId = this.activeConnectionId
    const queryId = `alter_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    this.updateStatus(t('studio.alter.executingStatus', { sql }))
    try {
      await this.requestPlugin<QueryResult>(
        'query.run',
        {
          connectionId: targetConnId,
          queryId,
          sql,
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (this.activeConnectionId !== targetConnId) return
      if (action.kind === 'renameTable') {
        this.activeTable = action.newTableName.trim()
        this.updateMetadataHeader('table', this.activeTable)
      }
      this.tableDetailsCache.clear()
      this.inFlightTableDetails.clear()
      this.sidebarDetailsErrors.clear()
      this.lastInspectorLoadedKey = ''
      this.lastErLoadedKey = ''
      this.erDiagramView?.clear()
      this.showQueryBanner('success', t('studio.alter.updatedTitle'), sql)
      this.updateStatus(t('studio.alter.executedStatus', { sql }))
      this.saveStudioViewState(true)
      await this.introspectSchema(targetConnId, true, true)
      await this.refreshExpandedSidebarDetails(targetConnId)
      if (this.activeConnectionId === targetConnId && this.activeViewMode === 'inspector') {
        await this.loadActiveTableSchema(true)
      }
    } catch (err: unknown) {
      if (this.activeConnectionId !== targetConnId) return
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.alter.failedTitle'), msg)
      this.updateStatus(t('studio.alter.errorStatus', { message: msg }))
    }
  }

  public async handleApplyMigration(
    statements: string[],
    draft: TableStructureDraft
  ): Promise<void> {
    if (this.isDestroyed) return
    if (!this.activeConnectionId) {
      const errMsg = t('studio.alter.selectConnectionFirst')
      this.updateStatus(errMsg)
      throw new Error(errMsg)
    }
    if (this.isActiveConnectionReadOnly()) {
      const errMsg = t('studio.alter.readOnlyMigration')
      this.showQueryBanner('error', t('studio.alter.readOnlyTitle'), errMsg)
      this.updateStatus(errMsg)
      throw new Error(errMsg)
    }
    if (!statements || statements.length === 0) {
      this.updateStatus(t('studio.alter.noChanges'))
      return
    }
    const activeConn = this.getActiveConnection()
    if (
      (activeConn?.driver === 'sqlite' || activeConn?.driver === 'libsql') &&
      this.txToolbar.hasActiveOrManualTx() &&
      requiresSqliteTableRebuild(draft)
    ) {
      const errMsg = t('studio.alter.sqliteTxRebuildBlock')
      this.showQueryBanner('error', t('studio.alter.sqliteTxRebuildTitle'), errMsg)
      this.updateStatus(errMsg)
      throw new Error(errMsg)
    }

    const targetConnId = this.activeConnectionId
    const sqlBatch = statements.join('\n')
    const queryId = `migrate_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    this.updateStatus(tp('studio.alter.applyingMigrations', statements.length))
    try {
      await this.requestPlugin<QueryResult>(
        'query.run',
        {
          connectionId: targetConnId,
          queryId,
          sql: sqlBatch,
        },
        { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
      )
      if (this.activeConnectionId !== targetConnId) return
      const nextTable = (draft.tableName || '').trim()
      if (nextTable && nextTable !== this.activeTable) {
        this.activeTable = nextTable
        this.updateMetadataHeader('table', nextTable)
      }
      this.tableDetailsCache.clear()
      this.inFlightTableDetails.clear()
      this.sidebarDetailsErrors.clear()
      this.lastInspectorLoadedKey = ''
      this.lastErLoadedKey = ''
      this.erDiagramView?.clear()
      this.showQueryBanner('success', t('studio.alter.migrationAppliedTitle'), sqlBatch)
      this.updateStatus(tp('studio.alter.appliedMigrations', statements.length))
      this.saveStudioViewState(true)
      await this.introspectSchema(targetConnId, true, true)
      await this.refreshExpandedSidebarDetails(targetConnId)
      if (this.activeConnectionId === targetConnId && this.activeViewMode === 'inspector') {
        await this.loadActiveTableSchema(true)
      }
    } catch (err: unknown) {
      this.tableDetailsCache.clear()
      this.inFlightTableDetails.clear()
      this.sidebarDetailsErrors.clear()
      this.lastInspectorLoadedKey = ''
      this.lastErLoadedKey = ''
      if (this.activeConnectionId !== targetConnId) {
        throw err instanceof Error ? err : new Error(String(err))
      }
      const msg = err instanceof Error ? err.message : String(err)
      this.showQueryBanner('error', t('studio.alter.migrationFailedTitle'), msg)
      this.updateStatus(t('studio.alter.migrationErrorStatus', { message: msg }))
      void this.introspectSchema(targetConnId, true, true)
      if (
        this.activeTable &&
        typeof window !== 'undefined' &&
        typeof window.orca?.plugin?.request === 'function'
      ) {
        const refreshTable = this.activeTable
        const refreshSchema = this.activeSchema
        void this.requestPlugin<TableDetails>(
          'schema.tableDetails',
          {
            connectionId: targetConnId,
            table: refreshTable,
            ...(refreshSchema ? { schema: refreshSchema } : {}),
          },
          { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
        )
          .then((freshDetails) => {
            if (
              this.isDestroyed ||
              this.activeConnectionId !== targetConnId ||
              this.activeTable !== refreshTable ||
              (this.activeSchema || '') !== (refreshSchema || '')
            ) {
              return
            }
            this.tableDetailsCache.set(
              buildStudioTableKey(targetConnId, refreshSchema, refreshTable),
              freshDetails
            )
            this.schemaInspector?.syncLiveDetailsAfterFailedMigration(freshDetails)
          })
          .catch(() => {})
      }
      throw err instanceof Error ? err : new Error(msg)
    }
  }

  private async handleGridSort(column: string, direction: 'ASC' | 'DESC'): Promise<void> {
    if (this.isShowingSqlResult) {
      this.dataGrid?.sortInMemoryRows(column, direction)
      this.captureActiveResultTabState()
      this.updateStatus(t('studio.grid.sortedResultStatus', { column, direction }))
      return
    }
    if (
      !this.activeConnectionId ||
      !this.activeTable ||
      typeof window === 'undefined' ||
      !window.orca?.plugin?.request
    )
      return

    this.activeOrderByClause = undefined
    if (this.orderByInputEl) this.orderByInputEl.value = ''

    await this.loadTableData(this.activeConnectionId, this.activeTable, this.currentPage, {
      column,
      direction,
    })
  }

  private async handleUpdateCell(params: {
    primaryKeys: Record<string, unknown>
    column: string
    newValue: unknown
    originalValue: unknown
    rowIndex: number
  }): Promise<{ ok: boolean; affectedRows?: number; updatedRecord?: Record<string, unknown> }> {
    const editTarget = this.resolveEditableTargetTable()
    if (
      !this.activeConnectionId ||
      !editTarget ||
      this.isActiveConnectionReadOnly() ||
      typeof window === 'undefined' ||
      !window.orca?.plugin?.request
    ) {
      return { ok: false }
    }

    const targetConnId = this.activeConnectionId
    try {
      this.updateStatus(t('studio.cell.saving', { column: params.column }))
      const res = await this.requestPlugin<{
        ok: boolean
        affectedRows?: number
        updatedRecord?: Record<string, unknown>
      }>('data.updateCell', {
        connectionId: targetConnId,
        table: editTarget.table,
        ...(editTarget.schema ? { schema: editTarget.schema } : {}),
        primaryKeys: params.primaryKeys,
        column: params.column,
        newValue: params.newValue,
        originalValue: params.originalValue,
      })

      if (res.ok) {
        if (this.activeConnectionId === targetConnId) {
          this.updateStatus(t('studio.cell.saved', { column: params.column }))
        }
        return res
      }
      if (this.activeConnectionId === targetConnId) {
        this.updateStatus(t('studio.cell.conflict', { column: params.column }))
      }
      return { ok: false }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (this.activeConnectionId === targetConnId) {
        this.updateStatus(t('studio.cell.updateFailed', { message: msg }))
      }
      return { ok: false }
    } finally {
      void this.refreshTransactionState(targetConnId)
    }
  }

  private setStatusMetrics(metricsText: string): void {
    if (!this.statusMetricsEl) return
    this.statusMetricsEl.textContent = metricsText
    this.statusMetricsEl.title = metricsText
  }

  public updateStatus(stateText: string, metricsText?: string): void {
    if (this.statusStateEl) {
      this.statusStateEl.textContent = stateText
      this.statusStateEl.title = stateText
    }
    if (metricsText && this.statusMetricsEl) {
      this.setStatusMetrics(metricsText)
    }
  }

  public getSqlConsole(): SqlConsoleController | null {
    return this.sqlConsole
  }

  public getDataGrid(): VirtualDataGrid | null {
    return this.dataGrid
  }

  public getSchemaInspector(): SchemaInspectorView | null {
    return this.schemaInspector
  }

  public destroy(): void {
    this.releaseActiveChunkTransfer()
    if (!this.isDestroyed) {
      this.snapshotCoalescer.enqueue({ dataCache: null })
    }
    this.flushStudioViewState()
    this.isDestroyed = true
    this.sidebarCountAbort?.abort()
    this.sidebarCountLabels.clear()
    this.aiFixSeq += 1
    this.aiFixAbort?.abort()
    this.aiFixAbort = null
    this.aiFixState = null
    this.explainAiSeq += 1
    this.explainAiAbort?.abort()
    this.explainAiAbort = null
    this.explainAiLoadingTarget = null
    if (this.explainAiEl) {
      renderSharedExplainAiPanel(
        this.explainAiEl,
        {
          phase: 'hidden',
          aiEnabled: false,
          aiReady: false,
          explainLanguage: this.aiStatus?.explainLanguage || 'auto',
        },
        {
          onAnalyze: () => {},
          onConfigureAi: () => {},
          onCancel: () => {},
          onApplySql: () => {},
          onOpenNewTab: () => {},
          onCopyText: () => {},
          onToggleCollapsed: () => {},
        }
      )
    }
    if (this.aiFixEl) {
      renderSharedAiFixPanel(
        this.aiFixEl,
        {
          phase: 'hidden',
          aiEnabled: false,
          aiReady: false,
        },
        {
          onReplaceQuery: () => {},
          onCopySql: () => {},
          onRetry: () => {},
          onCancel: () => {},
          onDismiss: () => {},
          onConfigureAi: () => {},
        }
      )
    }
    this.cancelClientSearchDebounce()
    this.introspectToken++
    this.gridViewSeq++
    this.tableLoadToken++
    this.schemaLoadToken++
    this.querySeq++
    this.connectionsSeq++
    this.tableDisplayReqGen++
    this.importModalOpenSeq++
    this.queryHistoryDrawer.bumpSeq()
    this.dmlPreviewSeq++
    this.countRowsSeq++
    this.stopTabHeartbeat()
    this.unregisterLiveStudioTab()
    this.tabLifecycleBannerEl?.remove()
    this.tabLifecycleBannerEl = null
    this.tabLifecycleBannerState = null
    this.txToolbar.rollbackOnUnload()
    this.txToolbar.destroy()
    this.activeConnectionId = null
    this.cancelledQueryIds.clear()
    this.logsUpdateListeners.clear()
    this.claimingMcpApprovalId = null
    this.inFlightMcpClaimIds.clear()
    this.closedMcpApprovalIds.clear()
    if (this.activeMcpApproval) {
      const pendingApproval = this.activeMcpApproval
      this.activeMcpApproval = null
      pendingApproval.close({ resolveDeny: true })
    }
    this.inFlightTableDetails.clear()
    this.inFlightIntrospect.clear()
    this.selfConnChangedDeadlines = []
    this.selfConnMutationSuppressUntil = 0
    this.expandedSidebarObjects.clear()
    this.sidebarDetailsErrors.clear()
    this.tableDisplayPatchQueues.clear()
    this.tableDisplayRevisionByKey.clear()
    this.stopAllTimers()

    if (this.scrollRestoreRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.scrollRestoreRafId)
      this.scrollRestoreRafId = null
    }

    this.valueInspector.destroy()
    this.queryHistoryDrawer.destroy()
    this.cancelSplitResize()

    closeActiveSharedLanguagePicker({ restoreFocus: false })
    closeActiveStudioCollapsibleDropdown()
    this.closeSidebarContextMenu()
    this.closeTopbarPopover()
    this.closeColumnsPopover()
    this.closeActiveModal()

    this.replaceSub?.dispose()
    this.replaceSub = null
    this.documentSession?.dispose?.()
    this.documentSession = null

    for (const sub of this.disposables) {
      try {
        sub.dispose()
      } catch {
        // Ignore disposal errors
      }
    }
    this.snapshotCoalescer.reset()
    this.rpcScheduler.reset()
    this.disposables.length = 0

    this.sqlConsole?.destroy()
    this.sqlConsole = null

    this.dataGrid?.destroy()
    this.dataGrid = null

    this.schemaInspector?.destroy()
    this.schemaInspector = null

    this.erDiagramView?.destroy()
    this.erDiagramView = null

    this.rootEl?.remove()
    this.rootEl = null

    this.styleEl?.remove()
    this.styleEl = null
  }
}

export function initializeEditor(): DatanoaStudioEditor | null {
  if (typeof document === 'undefined') return null
  return new DatanoaStudioEditor()
}

// Bootstrap custom editor frame immediately (0ms warm-cache paint), then attach orca.document session
const editor = initializeEditor()
editor?.attachHostDocumentSession()
