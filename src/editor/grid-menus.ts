// src/editor/grid-menus.ts
// Context menus and floating popovers for VirtualDataGrid (cell menu, header menu, bulk fill, column filter)

import type { DatabaseDriverType, ForeignKeyInfo } from '../protocol.js'
import { formatSqlInList, formatSqlLiteral } from '../drivers/common/sql-tools.js'
import { getDriverCapabilities } from '../shared-driver-capabilities.js'
import { t, tp } from '../shared-i18n.js'
import type { SelectionSummary } from './grid-selection.js'
import type { ColumnHeaderFilterOp } from './sql-column-filter.js'
import {
  checkCellEditGate,
  copyTextToClipboard,
  getCellValue,
  previewMenuValue,
  stringifyFilterValue,
  type GridModel,
} from './grid-formatters.js'
import { clampFixedPopup } from './grid-icons.js'
import type {
  ClientColumnFilter,
  InternalRowState,
  SelectedCellInfo,
  SelectionExportFormat,
} from './grid-data-ops.js'

export interface GridCellContextMenuOptions {
  clientX: number
  clientY: number
  rowIndex: number
  colIndex: number
  columnName: string
  rawValue: unknown
  td: HTMLTableCellElement
  model: GridModel
  rowState: InternalRowState | undefined
  interactionLocked: boolean
  batchMode: boolean
  stagedCount: number
  dialect: DatabaseDriverType
  summary: SelectionSummary
  fk: ForeignKeyInfo | null
  hasFkHandler: boolean
  isCellEditable: boolean
  isColumnNullable: boolean
  closeMenu: () => void
  copySelection: (format: SelectionExportFormat) => string
  onNotify?: (message: string) => void
  triggerPasteAction: (asNewRows: boolean) => Promise<void>
  buildSelectedCellInfo: () => SelectedCellInfo | null
  onInspectCell?: (info: SelectedCellInfo) => void
  bulkSetCellsValue: (value: unknown) => number
  applyDirectNull: () => void
  openBulkFill: (clientX: number, clientY: number, cellCount: number) => void
  triggerQuickFilter: (
    column: string,
    value: unknown,
    op: 'eq' | 'neq' | 'is-null' | 'is-not-null',
    mode: 'replace' | 'and'
  ) => void
  triggerFkJump: () => void
  bulkCloneSelectedRows: () => number
  cloneSingleRow: () => void
  bulkMarkRowsDeleted: () => void
  markSingleRowDeleted: () => void
}

export function buildGridCellContextMenu(opts: GridCellContextMenuOptions): HTMLDivElement {
  const {
    clientX,
    clientY,
    columnName,
    rawValue,
    model,
    rowState,
    interactionLocked,
    batchMode,
    stagedCount,
    dialect,
    summary,
    fk,
    hasFkHandler,
    isCellEditable,
    isColumnNullable,
    closeMenu,
    copySelection,
    onNotify,
    triggerPasteAction,
    buildSelectedCellInfo,
    onInspectCell,
    bulkSetCellsValue,
    applyDirectNull,
    openBulkFill,
    triggerQuickFilter,
    triggerFkJump,
    bulkCloneSelectedRows,
    cloneSingleRow,
    bulkMarkRowsDeleted,
    markSingleRowDeleted,
  } = opts

  const caps = getDriverCapabilities(dialect || 'sqlite')
  const effectiveModelCanEdit = model.canEdit && caps.canEditGrid
  const editDisabledTitle = !caps.canEditGrid
    ? t('studio.cap.gridEditUnsupported')
    : !model.canEdit
      ? t('studio.cap.readOnlyConnection')
      : undefined
  const sqlLiteralDisabledTitle = !caps.supportsSqlLiteralCopy
    ? t('studio.cap.sqlLiteralCopyUnsupported')
    : undefined
  const sqlWriteExportDisabledTitle = !caps.supportsSqlWriteExport
    ? t('studio.cap.sqlWriteExportUnsupported')
    : undefined

  const gate = checkCellEditGate(effectiveModelCanEdit, model.primaryKey)
  const canEditRow =
    !interactionLocked &&
    (gate.allowed || (effectiveModelCanEdit && rowState?.kind === 'inserted')) &&
    !rowState?.deleted

  const isMultiCell = summary.cellCount > 1
  const selectedRowCount = Math.max(1, summary.rowCount)

  const menu = document.createElement('div')
  menu.className = 'datanoa-context-menu'

  const addItem = (
    label: string,
    disabled: boolean,
    onClick: () => void,
    danger = false,
    title?: string
  ): void => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `datanoa-context-item${danger ? ' danger' : ''}`
    btn.textContent = label
    btn.disabled = disabled
    if (disabled) {
      btn.setAttribute('aria-disabled', 'true')
    }
    if (title) {
      btn.title = title
    }
    btn.addEventListener('click', () => {
      closeMenu()
      onClick()
    })
    menu.appendChild(btn)
  }

  const addSep = (): void => {
    const sep = document.createElement('div')
    sep.className = 'datanoa-context-sep'
    menu.appendChild(sep)
  }

  addItem(
    isMultiCell
      ? t('studio.gridMenu.copyCellsTsv', { count: summary.cellCount })
      : t('studio.gridMenu.copyCellTsv'),
    false,
    () => {
      copySelection('tsv')
      onNotify?.(
        isMultiCell
          ? t('studio.gridMenu.copiedCellsTsv', { count: summary.cellCount })
          : t('studio.gridMenu.copiedCell', { column: columnName })
      )
    }
  )

  addItem(t('studio.gridMenu.copyWithHeadersTsv'), false, () => {
    copySelection('tsv-headers')
    onNotify?.(t('studio.gridMenu.copiedTsvHeaders'))
  })

  addItem(t('studio.gridMenu.copyCsv'), false, () => {
    copySelection('csv')
    onNotify?.(t('studio.gridMenu.copiedCsv'))
  })

  addItem(t('studio.gridMenu.copyJson'), false, () => {
    copySelection('json')
    onNotify?.(t('studio.gridMenu.copiedJson'))
  })

  addItem(
    t('studio.gridMenu.copySqlIn'),
    !caps.supportsSqlLiteralCopy,
    () => {
      if (!caps.supportsSqlLiteralCopy) return
      const sqlIn = copySelection('sql-in')
      if (sqlIn) {
        onNotify?.(t('studio.gridMenu.copiedSqlIn'))
      }
    },
    false,
    sqlLiteralDisabledTitle
  )

  addItem(
    t('studio.gridMenu.copySqlInsert'),
    !caps.supportsSqlWriteExport,
    () => {
      if (!caps.supportsSqlWriteExport) return
      const sqlIns = copySelection('sql-insert')
      if (sqlIns) {
        onNotify?.(t('studio.gridMenu.copiedSqlInsert'))
      }
    },
    false,
    sqlWriteExportDisabledTitle
  )

  addItem(
    t('studio.gridMenu.copySqlLiteral'),
    !caps.supportsSqlLiteralCopy,
    () => {
      if (!caps.supportsSqlLiteralCopy) return
      const literal = formatSqlLiteral(rawValue, dialect)
      copyTextToClipboard(literal)
      const preview = literal.length > 60 ? `${literal.slice(0, 60)}...` : literal
      onNotify?.(t('studio.gridMenu.copiedSqlLiteral', { literal: preview }))
    },
    false,
    sqlLiteralDisabledTitle
  )

  const canInsertRows = !interactionLocked && effectiveModelCanEdit
  const pasteOverwriteDisabled = !canEditRow && !canInsertRows

  addItem(
    t('studio.gridMenu.pasteOverwrite'),
    pasteOverwriteDisabled,
    () => {
      void triggerPasteAction(false)
    },
    false,
    pasteOverwriteDisabled ? editDisabledTitle : undefined
  )

  addItem(
    t('studio.gridMenu.pasteAsNewRows'),
    !canInsertRows,
    () => {
      void triggerPasteAction(true)
    },
    false,
    !canInsertRows ? editDisabledTitle : undefined
  )

  addSep()

  addItem(t('studio.gridMenu.editInValueInspector'), false, () => {
    const info = buildSelectedCellInfo()
    if (info) {
      onInspectCell?.(info)
    }
  })

  const canEditTargetCell = isMultiCell ? canEditRow : isCellEditable && effectiveModelCanEdit
  const canSetNullTargetCell = isMultiCell ? canEditRow : canEditTargetCell && isColumnNullable
  addItem(
    isMultiCell
      ? t('studio.gridMenu.bulkSetNull', { count: summary.cellCount })
      : t('studio.gridMenu.setNull'),
    !canSetNullTargetCell,
    () => {
      if (isMultiCell || batchMode || stagedCount > 0 || rowState?.kind === 'inserted') {
        const count = bulkSetCellsValue(null)
        if (count > 0) {
          onNotify?.(tp('studio.grid.setNullCount', count))
        }
      } else {
        if (!isColumnNullable) {
          onNotify?.(t('studio.grid.colNotNull', { column: columnName }))
          return
        }
        applyDirectNull()
      }
    },
    false,
    !canSetNullTargetCell ? editDisabledTitle : undefined
  )

  addItem(
    t('studio.gridMenu.bulkFillBtn'),
    !canEditTargetCell,
    () => {
      openBulkFill(clientX, clientY, summary.cellCount || 1)
    },
    false,
    !canEditTargetCell ? editDisabledTitle : undefined
  )

  addSep()

  const valPreview = previewMenuValue(rawValue)
  const isNullVal = rawValue === null || rawValue === undefined

  addItem(
    isNullVal
      ? t('studio.gridMenu.filterIsNull', { column: columnName })
      : t('studio.gridMenu.filterEq', { column: columnName, value: valPreview }),
    false,
    () => {
      triggerQuickFilter(columnName, rawValue, isNullVal ? 'is-null' : 'eq', 'replace')
    }
  )

  addItem(
    isNullVal
      ? t('studio.gridMenu.filterIsNotNull', { column: columnName })
      : t('studio.gridMenu.filterNeq', { column: columnName, value: valPreview }),
    false,
    () => {
      triggerQuickFilter(columnName, rawValue, isNullVal ? 'is-not-null' : 'neq', 'replace')
    }
  )

  addItem(
    isNullVal
      ? t('studio.gridMenu.filterAndIsNull', { column: columnName })
      : t('studio.gridMenu.filterAndEq', { column: columnName, value: valPreview }),
    false,
    () => {
      triggerQuickFilter(columnName, rawValue, isNullVal ? 'is-null' : 'eq', 'and')
    }
  )

  if (!isNullVal) {
    addItem(t('studio.gridMenu.filterIsNull', { column: columnName }), false, () => {
      triggerQuickFilter(columnName, null, 'is-null', 'replace')
    })
  }

  if (fk && !isNullVal && hasFkHandler) {
    addSep()
    addItem(
      t('studio.gridMenu.goToFk', { table: fk.referencedTable, col: fk.referencedColumn }),
      false,
      () => {
        triggerFkJump()
      }
    )
  }

  addSep()

  const cloneDisabled = !effectiveModelCanEdit || interactionLocked
  addItem(
    selectedRowCount > 1
      ? t('studio.gridMenu.cloneRows', { count: selectedRowCount })
      : t('studio.gridMenu.cloneRow'),
    cloneDisabled,
    () => {
      if (selectedRowCount > 1) {
        const cloned = bulkCloneSelectedRows()
        if (cloned > 0) onNotify?.(t('studio.gridMenu.clonedRowsStatus', { count: cloned }))
      } else {
        cloneSingleRow()
      }
    },
    false,
    cloneDisabled ? editDisabledTitle : undefined
  )

  const delLabel =
    selectedRowCount > 1
      ? t('studio.gridMenu.markRowsDeleted', { count: selectedRowCount })
      : rowState?.deleted
        ? t('studio.gridMenu.restoreRow')
        : t('studio.gridMenu.markRowDeleted')

  const delDisabled =
    !effectiveModelCanEdit || interactionLocked || (!gate.allowed && rowState?.kind !== 'inserted')
  addItem(
    delLabel,
    delDisabled,
    () => {
      if (selectedRowCount > 1) {
        bulkMarkRowsDeleted()
      } else {
        markSingleRowDeleted()
      }
    },
    selectedRowCount > 1 || !rowState?.deleted,
    delDisabled ? editDisabledTitle : undefined
  )

  document.body.appendChild(menu)
  clampFixedPopup(menu, clientX, clientY)
  return menu
}

export interface GridCanvasContextMenuOptions {
  clientX: number
  clientY: number
  canInsert: boolean
  closeMenu: () => void
  onPasteNewRows: () => Promise<void>
  onAddBlankRow: () => void
}

export function buildGridCanvasContextMenu(opts: GridCanvasContextMenuOptions): HTMLDivElement {
  const { clientX, clientY, canInsert, closeMenu, onPasteNewRows, onAddBlankRow } = opts

  const menu = document.createElement('div')
  menu.className = 'datanoa-context-menu'

  const addItem = (label: string, disabled: boolean, onClick: () => void): void => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'datanoa-context-item'
    btn.textContent = label
    btn.disabled = disabled
    if (disabled) {
      btn.setAttribute('aria-disabled', 'true')
    }
    btn.addEventListener('click', () => {
      if (disabled) return
      closeMenu()
      onClick()
    })
    menu.appendChild(btn)
  }

  addItem(t('studio.gridMenu.pasteAsNewRowsShort'), !canInsert, () => {
    void onPasteNewRows()
  })
  addItem(t('studio.gridMenu.addBlankRow'), !canInsert, () => {
    onAddBlankRow()
  })

  document.body.appendChild(menu)
  clampFixedPopup(menu, clientX, clientY)
  return menu
}

export interface GridHeaderContextMenuOptions {
  clientX: number
  clientY: number
  modelColIdx: number
  header: string
  model: GridModel
  dialect: DatabaseDriverType
  isPinned: boolean
  visibleColsCount: number
  rowIndices: readonly number[]
  closeMenu: () => void
  selectColumn: () => void
  onNotify?: (message: string) => void
  onSort: (direction: 'ASC' | 'DESC') => void
  togglePin: () => void
  hideColumn: () => void
  autoFitColumn: () => void
}

export function buildGridHeaderContextMenu(opts: GridHeaderContextMenuOptions): HTMLDivElement {
  const {
    clientX,
    clientY,
    modelColIdx,
    header,
    model,
    dialect,
    isPinned,
    visibleColsCount,
    rowIndices,
    closeMenu,
    selectColumn,
    onNotify,
    onSort,
    togglePin,
    hideColumn,
    autoFitColumn,
  } = opts

  const caps = getDriverCapabilities(dialect || 'sqlite')
  const sqlLiteralDisabledTitle = !caps.supportsSqlLiteralCopy
    ? t('studio.cap.sqlLiteralCopyUnsupported')
    : undefined

  const menu = document.createElement('div')
  menu.className = 'datanoa-context-menu'

  const addItem = (
    label: string,
    disabled: boolean,
    onClick: () => void,
    title?: string
  ): void => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'datanoa-context-item'
    btn.textContent = label
    btn.disabled = disabled
    if (disabled) {
      btn.setAttribute('aria-disabled', 'true')
    }
    if (title) {
      btn.title = title
    }
    btn.addEventListener('click', () => {
      if (disabled) return
      closeMenu()
      onClick()
    })
    menu.appendChild(btn)
  }

  const addSep = (): void => {
    const sep = document.createElement('div')
    sep.className = 'datanoa-context-sep'
    menu.appendChild(sep)
  }

  addItem(t('studio.gridMenu.selectColumn'), false, selectColumn)

  addItem(t('studio.gridMenu.copyColValues'), false, () => {
    const lines = rowIndices.map((rIdx) => {
      const val = getCellValue(model.rows[rIdx], modelColIdx, header)
      if (val === null || val === undefined) return ''
      const str = stringifyFilterValue(val)
      if (
        rowIndices.length > 1 &&
        (str.includes('\t') || str.includes('"') || str.includes('\n') || str.includes('\r'))
      ) {
        return `"${str.replace(/"/g, '""')}"`
      }
      return str
    })
    copyTextToClipboard(lines.join('\n'))
    onNotify?.(t('studio.gridMenu.copiedColValues', { count: lines.length, header }))
  })

  addItem(
    t('studio.gridMenu.copySqlIn'),
    !caps.supportsSqlLiteralCopy,
    () => {
      const vals = rowIndices.map((rIdx) => getCellValue(model.rows[rIdx], modelColIdx, header))
      const sqlIn = formatSqlInList(vals, dialect, { deduplicate: true, columnName: header })
      if (sqlIn) {
        copyTextToClipboard(sqlIn)
        onNotify?.(t('studio.gridMenu.copiedColSqlIn', { header }))
      }
    },
    sqlLiteralDisabledTitle
  )

  addItem(t('studio.gridMenu.copyColName'), false, () => {
    copyTextToClipboard(header)
    onNotify?.(t('studio.gridMenu.copiedColName', { header }))
  })

  addSep()

  addItem(t('studio.gridMenu.sortAsc'), false, () => onSort('ASC'))
  addItem(t('studio.gridMenu.sortDesc'), false, () => onSort('DESC'))

  addSep()

  addItem(
    isPinned ? t('studio.gridMenu.unpinColumn') : t('studio.gridMenu.pinColumn'),
    false,
    togglePin
  )
  addItem(t('studio.gridMenu.hideColumn'), visibleColsCount <= 1, hideColumn)
  addItem(t('studio.gridMenu.autoFitColumn'), false, autoFitColumn)

  document.body.appendChild(menu)
  clampFixedPopup(menu, clientX, clientY)
  return menu
}

export interface GridBulkFillPopoverOptions {
  clientX: number
  clientY: number
  cellCount: number
  closePopover: () => void
  onApplyValue: (val: unknown) => number
  onNotify?: (message: string) => void
}

export function buildGridBulkFillPopover(opts: GridBulkFillPopoverOptions): HTMLDivElement {
  const { clientX, clientY, cellCount, closePopover, onApplyValue, onNotify } = opts

  const pop = document.createElement('div')
  pop.className = 'datanoa-bulk-fill-popover'

  const title = document.createElement('div')
  title.className = 'datanoa-bulk-fill-title'
  title.textContent = tp('studio.gridMenu.bulkFillTitle', cellCount)
  pop.appendChild(title)

  const input = document.createElement('input')
  input.type = 'text'
  input.className = 'datanoa-search-input'
  input.placeholder = t('studio.gridMenu.bulkFillPlaceholder')
  pop.appendChild(input)

  const actions = document.createElement('div')
  actions.className = 'datanoa-bulk-fill-actions'

  const nullBtn = document.createElement('button')
  nullBtn.type = 'button'
  nullBtn.className = 'datanoa-btn datanoa-btn-sm'
  nullBtn.textContent = t('studio.gridMenu.setNull')
  nullBtn.addEventListener('click', () => {
    closePopover()
    const updated = onApplyValue(null)
    if (updated > 0) onNotify?.(t('studio.gridMenu.setNullBulkResult', { count: updated }))
  })

  const cancelBtn = document.createElement('button')
  cancelBtn.type = 'button'
  cancelBtn.className = 'datanoa-btn datanoa-btn-sm'
  cancelBtn.textContent = t('common.cancel')
  cancelBtn.addEventListener('click', closePopover)

  const applyBtn = document.createElement('button')
  applyBtn.type = 'button'
  applyBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary'
  applyBtn.textContent = t('common.apply')
  const doApply = (): void => {
    const val = input.value
    closePopover()
    const updated = onApplyValue(val)
    if (updated > 0) {
      onNotify?.(tp('studio.gridMenu.bulkFillSuccess', updated))
    }
  }
  applyBtn.addEventListener('click', doApply)

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault()
      doApply()
    } else if (ev.key === 'Escape') {
      ev.preventDefault()
      closePopover()
    }
  })

  actions.appendChild(nullBtn)
  actions.appendChild(cancelBtn)
  actions.appendChild(applyBtn)
  pop.appendChild(actions)

  document.body.appendChild(pop)
  clampFixedPopup(pop, clientX, clientY)
  input.focus()
  return pop
}

export interface GridColumnFilterPopoverOptions {
  column: string
  anchorEl: HTMLElement
  existingForCol: ClientColumnFilter | undefined
  closePopover: () => void
  onApply: (rawVal: string, op: ColumnHeaderFilterOp, mode: 'query' | 'client') => void
  onClear: (op: ColumnHeaderFilterOp) => void
}

export function buildGridColumnFilterPopover(opts: GridColumnFilterPopoverOptions): HTMLDivElement {
  const { column, anchorEl, existingForCol, closePopover, onApply, onClear } = opts

  const pop = document.createElement('div')
  pop.className = 'datanoa-col-filter-popover'
  pop.setAttribute('role', 'dialog')
  pop.setAttribute('aria-label', t('studio.colFilter.ariaLabel', { column }))

  const title = document.createElement('div')
  title.className = 'datanoa-col-filter-title'
  title.textContent = t('studio.colFilter.title', { column })
  pop.appendChild(title)

  const opSel = document.createElement('select')
  opSel.className = 'datanoa-select datanoa-col-filter-select'
  const ops: Array<[ColumnHeaderFilterOp, string]> = [
    ['contains', t('studio.colFilter.opContains')],
    ['eq', t('studio.colFilter.opEq')],
    ['neq', t('studio.colFilter.opNeq')],
    ['is-null', t('studio.colFilter.opIsNull')],
    ['is-not-null', t('studio.colFilter.opIsNotNull')],
  ]
  for (const [val, label] of ops) {
    const opt = document.createElement('option')
    opt.value = val
    opt.textContent = label
    opSel.appendChild(opt)
  }
  opSel.value = existingForCol?.op ?? 'contains'
  pop.appendChild(opSel)

  const valInp = document.createElement('input')
  valInp.type = 'text'
  valInp.className = 'datanoa-filter-input datanoa-col-filter-input'
  valInp.placeholder = t('studio.colFilter.valuePlaceholder')
  valInp.value =
    existingForCol && existingForCol.value !== null && existingForCol.value !== undefined
      ? stringifyFilterValue(existingForCol.value)
      : ''
  pop.appendChild(valInp)

  const syncInputDisabled = (): void => {
    const noVal = opSel.value === 'is-null' || opSel.value === 'is-not-null'
    valInp.disabled = noVal
    valInp.placeholder = noVal
      ? t('studio.colFilter.noValueNeeded')
      : t('studio.colFilter.valuePlaceholder')
  }
  opSel.addEventListener('change', syncInputDisabled)
  syncInputDisabled()

  const actions = document.createElement('div')
  actions.className = 'datanoa-col-filter-actions'

  const applyMode = (mode: 'query' | 'client'): void => {
    const op = opSel.value as ColumnHeaderFilterOp
    const rawVal = valInp.value
    if (op !== 'is-null' && op !== 'is-not-null' && rawVal.trim().length === 0) {
      closePopover()
      onClear(op)
      return
    }
    closePopover()
    onApply(rawVal, op, mode)
  }

  const applyBtn = document.createElement('button')
  applyBtn.type = 'button'
  applyBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary'
  applyBtn.textContent = t('common.apply')
  applyBtn.title = t('studio.colFilter.applyTitle')
  applyBtn.addEventListener('click', () => applyMode('query'))

  const localBtn = document.createElement('button')
  localBtn.type = 'button'
  localBtn.className = 'datanoa-btn datanoa-btn-sm'
  localBtn.textContent = t('studio.colFilter.loadedBtn')
  localBtn.title = t('studio.colFilter.loadedTitle')
  localBtn.addEventListener('click', () => applyMode('client'))

  const clearBtn = document.createElement('button')
  clearBtn.type = 'button'
  clearBtn.className = 'datanoa-btn datanoa-btn-sm'
  clearBtn.textContent = t('common.clear')
  clearBtn.addEventListener('click', () => {
    closePopover()
    onClear('contains')
  })

  actions.appendChild(applyBtn)
  actions.appendChild(localBtn)
  actions.appendChild(clearBtn)
  pop.appendChild(actions)

  valInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      applyMode('query')
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closePopover()
    }
  })

  document.body.appendChild(pop)
  const rect = anchorEl.getBoundingClientRect()
  clampFixedPopup(pop, rect.left, rect.bottom + 4)
  if (!valInp.disabled) {
    valInp.focus()
    valInp.select()
  } else {
    applyBtn.focus()
  }
  return pop
}
