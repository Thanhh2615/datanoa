// src/editor/studio-export.ts
// Export dropdown builder, file metadata resolver, and copy/download dispatch for Datanoa Studio.

import type { ExportFormat } from '../drivers/common/sql-tools.js'
import type { DatabaseDriverType } from '../protocol.js'
import { getDriverCapabilities } from '../shared-driver-capabilities.js'
import { t } from '../shared-i18n.js'
import { copyTextFallback, downloadTextFile } from './db-icons.js'
import type { VirtualDataGrid } from './grid.js'
import type { SelectionSummary } from './grid-selection.js'

export interface ExportDropdownOptionsState {
  isShowingSqlResult: boolean
  currentPageRowCount: number
  totalRows: number
  lastSelectionSummary: SelectionSummary | null
  driver?: DatabaseDriverType
  readOnly?: boolean
}

export interface StudioExportActionContext {
  dataGrid: VirtualDataGrid | null
  driver: DatabaseDriverType
  tableName: string
  updateStatus: (stateText: string) => void
}

export function populateExportDropdownOptions(
  selectEl: HTMLSelectElement | null,
  state: ExportDropdownOptionsState
): void {
  if (!selectEl) return
  selectEl.innerHTML = ''

  const caps = getDriverCapabilities(state.driver || 'postgres', {
    readOnly: Boolean(state.readOnly),
  })
  const sqlWriteDisabled = !caps.supportsSqlWriteExport
  const sqlLiteralDisabled = !caps.supportsSqlLiteralCopy
  const sqlWriteDisabledTitle = sqlWriteDisabled
    ? t('studio.cap.sqlWriteExportUnsupported')
    : undefined
  const sqlLiteralDisabledTitle = sqlLiteralDisabled
    ? t('studio.cap.sqlLiteralCopyUnsupported')
    : undefined

  const placeholder = document.createElement('option')
  placeholder.value = ''
  placeholder.textContent = t('studio.export.placeholder')
  selectEl.appendChild(placeholder)

  const pageScopeLabel = state.isShowingSqlResult
    ? t('studio.export.copySqlResultGroup', { count: state.currentPageRowCount })
    : t('studio.export.copyPageGroup', {
        pageCount: state.currentPageRowCount,
        totalRows: state.totalRows,
      })

  const addGroup = (
    label: string,
    items: ReadonlyArray<{ value: string; label: string; disabled?: boolean; title?: string }>
  ) => {
    const group = document.createElement('optgroup')
    group.label = label
    for (const optDef of items) {
      const opt = document.createElement('option')
      opt.value = optDef.value
      opt.textContent = optDef.label
      if (optDef.disabled) {
        opt.disabled = true
      }
      if (optDef.title) {
        opt.title = optDef.title
      }
      group.appendChild(opt)
    }
    selectEl.appendChild(group)
  }

  addGroup(pageScopeLabel, [
    {
      value: 'sql-insert',
      label: t('studio.export.copySqlInsert'),
      disabled: sqlWriteDisabled,
      title: sqlWriteDisabledTitle,
    },
    {
      value: 'sql-update',
      label: t('studio.export.copySqlUpdate'),
      disabled: sqlWriteDisabled,
      title: sqlWriteDisabledTitle,
    },
    { value: 'json', label: t('studio.export.copyJson') },
    { value: 'ndjson', label: t('studio.export.copyNdjson') },
    { value: 'csv', label: t('studio.export.copyCsv') },
    { value: 'tsv', label: t('studio.export.copyTsv') },
    { value: 'markdown', label: t('studio.export.copyMarkdown') },
  ])

  addGroup(t('studio.export.downloadFileGroup'), [
    { value: 'download:csv', label: t('studio.export.downloadCsv') },
    { value: 'download:json', label: t('studio.export.downloadJson') },
    {
      value: 'download:sql-insert',
      label: t('studio.export.downloadSqlInsert'),
      disabled: sqlWriteDisabled,
      title: sqlWriteDisabledTitle,
    },
    { value: 'download:markdown', label: t('studio.export.downloadMd') },
  ])

  const summary = state.lastSelectionSummary
  if (summary && summary.cellCount > 1) {
    addGroup(
      t('studio.export.exportSelectedGroup', {
        rows: summary.rowCount,
        cols: summary.colCount,
        cells: summary.cellCount,
      }),
      [
        { value: 'sel-copy:tsv', label: t('studio.export.copySelectedTsv') },
        { value: 'sel-copy:tsv-headers', label: t('studio.export.copySelectedTsvHeaders') },
        { value: 'sel-copy:csv', label: t('studio.export.copySelectedCsv') },
        { value: 'sel-copy:json', label: t('studio.export.copySelectedJson') },
        {
          value: 'sel-copy:sql-in',
          label: t('studio.export.copySelectedSqlIn'),
          disabled: sqlLiteralDisabled,
          title: sqlLiteralDisabledTitle,
        },
        {
          value: 'sel-copy:sql-insert',
          label: t('studio.export.copySelectedSqlInsert'),
          disabled: sqlWriteDisabled,
          title: sqlWriteDisabledTitle,
        },
        { value: 'sel-download:csv', label: t('studio.export.downloadSelectedCsv') },
        { value: 'sel-download:json', label: t('studio.export.downloadSelectedJson') },
        {
          value: 'sel-download:sql-insert',
          label: t('studio.export.downloadSelectedSql'),
          disabled: sqlWriteDisabled,
          title: sqlWriteDisabledTitle,
        },
      ]
    )
  }
}

export function getExportFileMeta(
  format: string,
  tableName: string
): { filename: string; mimeType: string } {
  const safeName = tableName.replace(/[^A-Za-z0-9_-]/g, '_') || 'export'
  if (format === 'csv') return { filename: `${safeName}.csv`, mimeType: 'text/csv;charset=utf-8' }
  if (format === 'json')
    return { filename: `${safeName}.json`, mimeType: 'application/json;charset=utf-8' }
  if (format === 'markdown')
    return { filename: `${safeName}.md`, mimeType: 'text/markdown;charset=utf-8' }
  return { filename: `${safeName}.sql`, mimeType: 'text/sql;charset=utf-8' }
}

export function exportStudioFormat(
  ctx: StudioExportActionContext,
  format: ExportFormat
): void {
  if (!ctx.dataGrid) return
  const output = ctx.dataGrid.exportData(format, ctx.tableName, ctx.driver)
  if (!output) {
    ctx.updateStatus(t('studio.export.noRowsExport'))
    return
  }
  void copyTextFallback(output).then((copied) => {
    if (copied) {
      ctx.updateStatus(t('studio.export.copiedAsFormat', { format: format.toUpperCase() }))
    }
  })
}

export function executeStudioExportAction(
  ctx: StudioExportActionContext,
  actionValue: string
): void {
  if (!ctx.dataGrid || !actionValue) return

  const caps = getDriverCapabilities(ctx.driver || 'postgres')

  if (actionValue.startsWith('sel-copy:') || actionValue.startsWith('sel-download:')) {
    const isDownload = actionValue.startsWith('sel-download:')
    const rawFmt = actionValue.slice(isDownload ? 'sel-download:'.length : 'sel-copy:'.length)
    if (
      rawFmt !== 'tsv' &&
      rawFmt !== 'tsv-headers' &&
      rawFmt !== 'csv' &&
      rawFmt !== 'json' &&
      rawFmt !== 'sql-in' &&
      rawFmt !== 'sql-insert'
    ) {
      return
    }
    if (rawFmt === 'sql-insert' && !caps.supportsSqlWriteExport) {
      ctx.updateStatus(t('studio.cap.sqlWriteExportUnsupported'))
      return
    }
    if (rawFmt === 'sql-in' && !caps.supportsSqlLiteralCopy) {
      ctx.updateStatus(t('studio.cap.sqlLiteralCopyUnsupported'))
      return
    }
    const output = ctx.dataGrid.exportSelection(
      rawFmt,
      isDownload ? { sanitizeSpreadsheetFormulas: true } : undefined
    )
    if (!output) {
      ctx.updateStatus(t('studio.export.noSelectedCells'))
      return
    }
    if (isDownload) {
      const meta = getExportFileMeta(rawFmt, `${ctx.tableName}_selected`)
      void downloadTextFile(output, meta.filename, meta.mimeType).then((status) => {
        if (status === 'cancelled') {
          ctx.updateStatus(t('studio.export.exportCancelled'))
        } else if (status === 'failed') {
          ctx.updateStatus(t('studio.export.exportFailed'))
        } else {
          ctx.updateStatus(t('studio.export.savedSelectedFile', { filename: meta.filename }))
        }
      })
    } else {
      void copyTextFallback(output).then((copied) => {
        if (copied) {
          ctx.updateStatus(t('studio.export.copiedSelectedAs', { format: rawFmt.toUpperCase() }))
        }
      })
    }
    return
  }

  const isDownload = actionValue.startsWith('download:')
  const rawFmt = actionValue.startsWith('copy:')
    ? actionValue.slice('copy:'.length)
    : isDownload
      ? actionValue.slice('download:'.length)
      : actionValue

  if (
    rawFmt !== 'sql-insert' &&
    rawFmt !== 'sql-update' &&
    rawFmt !== 'json' &&
    rawFmt !== 'ndjson' &&
    rawFmt !== 'csv' &&
    rawFmt !== 'tsv' &&
    rawFmt !== 'markdown'
  ) {
    return
  }

  if ((rawFmt === 'sql-insert' || rawFmt === 'sql-update') && !caps.supportsSqlWriteExport) {
    ctx.updateStatus(t('studio.cap.sqlWriteExportUnsupported'))
    return
  }

  if (isDownload) {
    const output = ctx.dataGrid.exportData(rawFmt, ctx.tableName, ctx.driver, {
      sanitizeSpreadsheetFormulas: true,
    })
    if (!output) {
      ctx.updateStatus(t('studio.export.noRowsDownload'))
      return
    }
    const meta = getExportFileMeta(rawFmt, ctx.tableName)
    void downloadTextFile(output, meta.filename, meta.mimeType).then((status) => {
      if (status === 'cancelled') {
        ctx.updateStatus(t('studio.export.exportCancelled'))
      } else if (status === 'failed') {
        ctx.updateStatus(t('studio.export.exportFailed'))
      } else {
        ctx.updateStatus(t('studio.export.savedFile', { filename: meta.filename }))
      }
    })
    return
  }

  exportStudioFormat(ctx, rawFmt)
}
