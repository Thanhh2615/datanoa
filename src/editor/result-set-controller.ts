// src/editor/result-set-controller.ts
// Pure helpers for Studio multi-result-set state initialization, banner generation,
// combined EXPLAIN aggregation, and view-mode banner visibility.

import type { QueryResult, QueryResultSet, StudioViewMode } from '../protocol.js'
import { t, tp } from '../shared-i18n.js'
import type { ResultBannerState, ResultSetTabRuntimeState } from './console-tabs.js'

export type { StudioViewMode }

export function isGridVisibleMode(mode: StudioViewMode): boolean {
  return mode === 'split' || mode === 'grid' || mode === 'sql'
}

const toNonNegInt = (raw: unknown): number => {
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0
}

/**
 * Formats bottom status-bar row and column metrics consistently across table browse and SQL results.
 */
export function formatGridStatusMetrics(
  rowCount: number,
  colCount: number,
  opts?: {
    stagedCount?: number
    truncated?: boolean
    unit?: 'row' | 'affected'
  }
): string {
  const rows = toNonNegInt(rowCount)
  const cols = toNonNegInt(colCount)
  const staged = toNonNegInt(opts?.stagedCount)
  if (opts?.unit === 'affected') {
    return t('studio.result.affectedCount', { count: rows })
  }
  const rowLabel = tp('studio.result.rowsCount', rows)
  const base = opts?.truncated ? t('studio.result.labelTruncated', { rowLabel }) : rowLabel
  const withCols =
    cols > 0 ? t('studio.result.withCols', { base, colsPhrase: tp('studio.result.colsCount', cols) }) : base
  return staged > 0 ? t('studio.result.stagedCountNote', { base: withCols, count: staged }) : withCols
}

/**
 * Collapses whitespace and truncates SQL for compact status/banner previews.
 */
export function compactSqlPreview(sql: string): string {
  const clean = sql.replace(/\s+/g, ' ').trim()
  return clean.length > 96 ? `${clean.slice(0, 93)}...` : clean
}

/**
 * Normalizes a QueryResult into an array of at least one QueryResultSet.
 */
export function getEffectiveResultSets(res: QueryResult, fallbackSql = ''): QueryResultSet[] {
  if (res.resultSets && res.resultSets.length > 0) {
    return res.resultSets
  }
  return [
    {
      index: 0,
      sqlPreview: fallbackSql ? compactSqlPreview(fallbackSql) : undefined,
      sql: fallbackSql || undefined,
      executionTimeMs: res.executionTimeMs,
      columns: res.columns || [],
      rows: res.rows || [],
      rowCount: res.rowCount ?? (res.rows ? res.rows.length : 0),
      affectedRows: res.affectedRows,
      truncated: Boolean(res.truncated),
      isSelect: Boolean(res.isSelect),
      ...(res.sourceTable ? { sourceTable: res.sourceTable } : {}),
      ...(res.explainPlan ? { explainPlan: res.explainPlan } : {}),
    },
  ]
}

/**
 * Returns the index of the last SELECT result set (or 0 if none).
 */
export function getDefaultResultSetIndex(res: QueryResult): number {
  const sets = res.resultSets
  if (!sets || sets.length === 0) return 0
  let index = 0
  for (let i = 0; i < sets.length; i++) {
    if (sets[i]?.isSelect) index = i
  }
  return index
}

/**
 * Projects a single result-set entry from a multi-set QueryResult into a flat QueryResult.
 */
export function buildResultSetQueryResult(res: QueryResult, index: number): QueryResult {
  const rs = res.resultSets?.[index]
  if (!rs) return res
  return {
    columns: rs.columns,
    rows: rs.rows,
    rowCount: rs.rowCount,
    affectedRows: rs.affectedRows,
    executionTimeMs: rs.executionTimeMs ?? res.executionTimeMs,
    truncated: rs.truncated,
    isSelect: rs.isSelect,
    ...(rs.sourceTable ? { sourceTable: rs.sourceTable } : {}),
    ...(rs.explainPlan ? { explainPlan: rs.explainPlan } : {}),
  }
}

/**
 * Builds the status/error banner state owned by a single result tab.
 */
export function buildBannerForResultSet(
  rs: QueryResultSet,
  statementSql: string,
  fallbackDurationMs: number,
  mode: 'query' | 'explain'
): ResultBannerState {
  const durationMs =
    typeof rs.executionTimeMs === 'number' && Number.isFinite(rs.executionTimeMs)
      ? rs.executionTimeMs
      : fallbackDurationMs
  const preview = compactSqlPreview(statementSql || rs.sql || rs.sqlPreview || '')
  if (rs.isError) {
    const failedFallback = t('studio.query.failed')
    return {
      kind: 'error',
      title: mode === 'explain' ? t('studio.query.explainErrorTitle') : t('studio.query.sqlErrorBannerTitle'),
      detail: rs.errorMessage || failedFallback,
      dismissed: false,
      showBackToTable: true,
      errorText: rs.errorMessage || failedFallback,
      isExplain: mode === 'explain',
    }
  }
  if (mode === 'explain') {
    const steps = rs.rowCount ?? rs.rows.length
    return {
      kind: 'success',
      title: t('studio.result.explainBannerTitle', {
        stepsPhrase: tp('studio.result.stepsCount', steps),
        ms: durationMs,
      }),
      detail: preview,
      dismissed: false,
      isExplain: true,
    }
  }
  if (rs.isSelect) {
    const count = rs.rowCount ?? rs.rows.length
    const rowLabel = tp('studio.result.rowsCount', count)
    const truncNote = rs.truncated ? t('studio.result.truncatedParens') : ''
    return {
      kind: 'success',
      title: t('studio.result.queryBannerTitle', {
        rowLabel,
        ms: durationMs,
        truncNote,
      }),
      detail: preview,
      dismissed: false,
    }
  }
  const affected = rs.affectedRows ?? 0
  return {
    kind: 'success',
    title: t('studio.result.stmtBannerTitle', {
      rowsPhrase: tp('studio.result.rowsCount', affected),
      ms: durationMs,
    }),
    detail: preview,
    dismissed: false,
  }
}

/**
 * Initializes per-result-set runtime states (banner, filters, grid snapshot placeholder).
 */
export function buildInitialResultTabStates(
  res: QueryResult,
  rawStatements: string[],
  overallSql: string,
  fallbackDurationMs: number,
  mode: 'query' | 'explain'
): Record<number, ResultSetTabRuntimeState> {
  const sets = getEffectiveResultSets(res, overallSql)
  const out: Record<number, ResultSetTabRuntimeState> = {}
  sets.forEach((rs, idx) => {
    const stmtSql =
      rs.sql ||
      (rawStatements.length === sets.length ? rawStatements[idx] : undefined) ||
      rs.sqlPreview ||
      overallSql
    const rowCount = rs.rowCount ?? rs.rows.length
    const rowLabel = tp('studio.result.rowsCount', rowCount)
    const defaultTitle = rs.isError
      ? sets.length > 1
        ? t('studio.result.errorBadge', { index: idx + 1 })
        : mode === 'explain'
          ? t('studio.query.explainErrorTitle')
          : t('studio.query.sqlErrorTitle')
      : mode === 'explain'
        ? sets.length > 1
          ? t('studio.result.explainPlanTab', { index: idx + 1, count: rowCount })
          : t('studio.result.explainPlanTitle', { count: rowCount })
        : !rs.isSelect
          ? sets.length > 1
            ? t('studio.result.resultTabAffected', { index: idx + 1, count: rs.affectedRows ?? 0 })
            : t('studio.result.executedAffected', { count: rs.affectedRows ?? 0 })
          : sets.length > 1
            ? t('studio.result.resultTabNamed', { index: idx + 1 })
            : t('studio.result.sqlResultDefault')

    out[idx] = {
      resultSetIndex: idx,
      baseStatementSql: stmtSql,
      statementSql: stmtSql,
      banner: buildBannerForResultSet(rs, stmtSql, fallbackDurationMs, mode),
      whereClause: '',
      orderByClause: '',
      searchMode: 'filter',
      clientSearchText: '',
      gridSnapshot: null,
      editableSqlTarget: null,
      activeEditableStmtSql: '',
      currentCanEdit: false,
      gridSubbarTitle: defaultTitle,
      gridPageInfo: rs.isError
        ? t('studio.result.zeroRows')
        : !rs.isSelect
          ? t('studio.result.affectedCount', { count: rs.affectedRows ?? 0 })
          : rs.truncated
            ? t('studio.result.labelTruncated', { rowLabel })
            : rowLabel,
      emptyMessage: rs.isError
        ? t('studio.result.errorInlineDetail', {
            modeLabel:
              mode === 'explain'
                ? t('studio.result.errorModeExplain')
                : t('studio.result.errorModeQuery'),
            message: rs.errorMessage || t('studio.result.failedFallback'),
          })
        : mode === 'explain'
          ? t('studio.result.explainNoRows')
          : rs.isSelect
            ? t('studio.result.queryNoRows')
            : t('studio.result.stmtDetail', { count: rs.affectedRows ?? 0 }),
    }
  })
  return out
}

/**
 * Rebuilds locale-dependent labels and banners on existing result-tab runtime states while preserving user edits and UI flags.
 */
export function refreshResultStatesLocale(
  res: QueryResult,
  existingStates: Record<number, ResultSetTabRuntimeState>,
  overallSql: string,
  mode: 'query' | 'explain'
): Record<number, ResultSetTabRuntimeState> {
  const sets = getEffectiveResultSets(res, overallSql)
  const fresh = buildInitialResultTabStates(
    res,
    [],
    overallSql,
    res.executionTimeMs || 0,
    mode
  )
  const out: Record<number, ResultSetTabRuntimeState> = {}
  for (const [key, freshState] of Object.entries(fresh)) {
    const idx = Number(key)
    const prev = existingStates[idx]
    if (!prev) {
      out[idx] = freshState
      continue
    }
    const rs = sets[idx]
    const baseStmt = prev.baseStatementSql || freshState.baseStatementSql
    const rebuiltBanner = rs
      ? buildBannerForResultSet(rs, baseStmt, res.executionTimeMs || 0, mode)
      : freshState.banner
    const mergedBanner: ResultBannerState | null = prev.banner && rebuiltBanner
      ? {
          ...rebuiltBanner,
          dismissed: prev.banner.dismissed,
          ...(prev.banner.failedSql !== undefined ? { failedSql: prev.banner.failedSql } : {}),
          ...(prev.banner.fixTargetRange !== undefined
            ? { fixTargetRange: prev.banner.fixTargetRange }
            : {}),
          ...(prev.banner.source !== undefined ? { source: prev.banner.source } : {}),
          ...(prev.banner.connectionId !== undefined
            ? { connectionId: prev.banner.connectionId }
            : {}),
          ...(prev.banner.tlsRemedy !== undefined ? { tlsRemedy: prev.banner.tlsRemedy } : {}),
        }
      : prev.banner
    out[idx] = {
      ...prev,
      banner: mergedBanner,
      gridSubbarTitle: prev.editableSqlTarget
        ? prev.gridSubbarTitle
        : freshState.gridSubbarTitle,
      gridPageInfo: freshState.gridPageInfo,
      emptyMessage: freshState.emptyMessage,
    }
  }
  return out
}

/**
 * Aggregates individual EXPLAIN QueryResultSets into a single QueryResult payload.
 */
export function buildCombinedExplainResult(
  collectedSets: QueryResultSet[],
  firstNonError: QueryResult | null,
  totalMs: number
): QueryResult {
  const lead = firstNonError ?? {
    columns: collectedSets[0]?.columns ?? [],
    rows: collectedSets[0]?.rows ?? [],
    rowCount: collectedSets[0]?.rowCount ?? 0,
    executionTimeMs: totalMs,
    truncated: false,
    isSelect: true,
  }
  const leadExplainPlan = firstNonError?.explainPlan ?? collectedSets.find((s) => s.explainPlan)?.explainPlan
  return {
    columns: lead.columns,
    rows: lead.rows,
    rowCount: lead.rowCount,
    executionTimeMs: totalMs,
    truncated: lead.truncated,
    isSelect: true,
    ...(leadExplainPlan ? { explainPlan: leadExplainPlan } : {}),
    ...(collectedSets.length > 1 || collectedSets.some((s) => s.isError)
      ? { resultSets: collectedSets }
      : {}),
  }
}

/**
 * Determines whether the query status banner should be visible in the current Studio view mode.
 */
export function shouldShowQueryBannerForMode(
  viewMode: StudioViewMode,
  isShowingSqlResult: boolean,
  banner: ResultBannerState | null
): boolean {
  if (!banner || banner.dismissed) return false
  if (!isGridVisibleMode(viewMode)) return false
  if (viewMode === 'grid' && !isShowingSqlResult && banner.kind === 'success') {
    return false
  }
  return true
}
