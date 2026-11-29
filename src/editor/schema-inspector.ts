// src/editor/schema-inspector.ts
// Feature F18: Schema Inspector Tab with Live CREATE TABLE DDL Card & Metadata Matrix

import type {
  ColumnInfo,
  DatabaseDriverType,
  ForeignKeyInfo,
  IndexInfo,
  SchemaObject,
  SchemaObjectKind,
  TableDetails,
} from '../protocol.js'
import {
  type DraftColumnItem,
  type DraftForeignKeyItem,
  type DraftIndexItem,
  type ReferentialAction,
  type TableMigrationPlan,
  type TableStructureDraft,
  countTableStructureChanges,
  createInitialTableDraft,
  isDraftColumnDirty,
  reconstructTableDdl,
  validateTableStructureDraft,
} from '../drivers/common/sql-tools.js'

import {
  escapeHtml,
  DDL_KEYWORDS,
  DDL_TYPES,
  DDL_TOKEN_REGEX,
  appendFormattedDdl,
  formatDdlForDisplay,
  COMMON_COLUMN_TYPES,
  REFERENTIAL_ACTIONS,
  normalizeTableDetailsForDraft,
} from './schema-ddl.js'
import { t, tp } from '../shared-i18n.js'
import { copyTextFallback } from './db-icons.js'

export {
  escapeHtml,
  DDL_KEYWORDS,
  DDL_TYPES,
  DDL_TOKEN_REGEX,
  appendFormattedDdl,
  formatDdlForDisplay,
  COMMON_COLUMN_TYPES,
  REFERENTIAL_ACTIONS,
  normalizeTableDetailsForDraft,
}

export interface SchemaInspectorOptions {
  dialect?: DatabaseDriverType
  readOnly?: boolean
  referenceTables?: string[]
  isManualTxActive?: () => boolean
  onInsertDdl?: (ddl: string) => void
  onCopyDdl?: (ddl: string, copied?: boolean) => void
  onOpenDdlInConsole?: (ddl: string) => void
  onApplyMigration?: (
    statements: string[],
    draft: TableStructureDraft
  ) => void | Promise<void>
  onDropTable?: () => void
  onTruncateTable?: () => void
}

const SQLITE_REBUILD_ACTIVE_TX_ERROR = (): string => t('studio.inspector.sqliteTxRebuildError')

const MSSQL_COLUMN_TYPES: readonly string[] = [
  'INT',
  'BIGINT',
  'SMALLINT',
  'TINYINT',
  'BIT',
  'DECIMAL(10,2)',
  'NUMERIC(10,2)',
  'MONEY',
  'FLOAT',
  'NVARCHAR(255)',
  'NVARCHAR(MAX)',
  'VARCHAR(255)',
  'CHAR(1)',
  'DATE',
  'DATETIME2',
  'DATETIMEOFFSET',
  'UNIQUEIDENTIFIER',
  'VARBINARY(MAX)',
  'XML',
]

const ORACLE_COLUMN_TYPES: readonly string[] = [
  'NUMBER(10)',
  'NUMBER(19)',
  'NUMBER(10,2)',
  'VARCHAR2(255)',
  'NVARCHAR2(255)',
  'CHAR(1)',
  'CLOB',
  'NCLOB',
  'BLOB',
  'DATE',
  'TIMESTAMP',
  'TIMESTAMP WITH TIME ZONE',
  'RAW(16)',
  'FLOAT',
]

function getSuggestedColumnTypesForDialect(dialect: DatabaseDriverType): readonly string[] {
  if (dialect === 'mssql') return MSSQL_COLUMN_TYPES
  if (dialect === 'oracle') return ORACLE_COLUMN_TYPES
  return COMMON_COLUMN_TYPES
}

interface TableHeaderColSpec {
  label: string
  width?: string
  minWidth?: string
  textAlign?: string
}

function createTableHeadSection(specs: ReadonlyArray<TableHeaderColSpec>): HTMLTableSectionElement {
  const thead = document.createElement('thead')
  const tr = document.createElement('tr')
  for (const spec of specs) {
    const th = document.createElement('th')
    if (spec.width) th.style.width = spec.width
    if (spec.minWidth) th.style.minWidth = spec.minWidth
    if (spec.textAlign) th.style.textAlign = spec.textAlign
    th.textContent = spec.label
    tr.appendChild(th)
  }
  thead.appendChild(tr)
  return thead
}

function createInlineNode(
  tag: 'code' | 'strong' | 'em' | 'span',
  text: string,
  className?: string
): HTMLElement {
  const el = document.createElement(tag)
  if (className) el.className = className
  el.textContent = text
  return el
}

function createTableDataCell(
  content?: Node | string,
  options?: { className?: string; color?: string; fontWeight?: string }
): HTMLTableCellElement {
  const td = document.createElement('td')
  if (options?.className) td.className = options.className
  if (options?.color) td.style.color = options.color
  if (options?.fontWeight) td.style.fontWeight = options.fontWeight
  if (typeof content === 'string') {
    td.textContent = content
  } else if (content) {
    td.appendChild(content)
  }
  return td
}

function createTextNodeOrSpan(text: string): Node {
  if (typeof document.createTextNode === 'function') {
    return document.createTextNode(text)
  }
  return createInlineNode('span', text)
}

function createEmptyHintRow(
  colSpan: number,
  prefixText: string,
  strongText: string,
  suffixText: string
): HTMLTableRowElement {
  const tr = document.createElement('tr')
  const td = document.createElement('td')
  td.colSpan = colSpan
  td.setAttribute?.('colspan', String(colSpan))
  td.style.color = 'var(--muted)'
  td.style.padding = '10px'
  td.appendChild(createTextNodeOrSpan(prefixText))
  td.appendChild(createInlineNode('strong', strongText))
  td.appendChild(createTextNodeOrSpan(suffixText))
  tr.appendChild(td)
  return tr
}

export class SchemaInspectorView {
  private container: HTMLElement
  private currentDetails: TableDetails | null = null
  private readOnlyObject: SchemaObject | null = null
  private readOnlyObjectDdl = ''
  private currentDialect: DatabaseDriverType = 'sqlite'
  private readOnly = false
  private referenceTables: string[] = []
  private draft: TableStructureDraft | null = null
  private showMigrationPreview = false
  private isLoading = false
  private loadingTableName = ''
  private errorMessage: string | null = null
  private onRetryLoad?: () => void
  private isMigrating = false
  private migrationSeq = 0
  private migrationTimerId: ReturnType<typeof setInterval> | null = null
  private confirmModalBackdrop: HTMLElement | null = null
  private confirmModalKeyCleanup: (() => void) | null = null
  private confirmModalRefs: {
    confirmBtn: HTMLButtonElement
    cancelBtn: HTMLButtonElement
    copyBtn: HTMLButtonElement
    errorBox: HTMLDivElement
    origConfirmLabel: string
  } | null = null
  private activeComboPopover: HTMLElement | null = null
  private comboOutsideCleanup: (() => void) | null = null
  private seqCounter = 1
  private onInsertDdl?: (ddl: string) => void
  private onCopyDdl?: (ddl: string, copied?: boolean) => void
  private copyResetTimers = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>()
  private onOpenDdlInConsole?: (ddl: string) => void
  private isManualTxActive?: () => boolean
  private onApplyMigration?: (
    statements: string[],
    draft: TableStructureDraft
  ) => void | Promise<void>
  private onDropTable?: () => void
  private onTruncateTable?: () => void
  private wheelCleanups: Array<() => void> = []
  private scrollBodyEl: HTMLElement | null = null
  private indexColRefsById = new Map<string, Array<{ colId?: string; fallbackName: string }>>()
  private fkColIdById = new Map<string, string>()
  private stageUiRefs: {
    titleInput?: HTMLInputElement
    applyBtn?: HTMLButtonElement
    revertBtn?: HTMLButtonElement
    previewBtn?: HTMLButtonElement
    previewApplyBtn?: HTMLButtonElement
    previewDrawer?: HTMLElement
    previewPre?: HTMLElement
    validationBar?: HTMLElement
    validationTitle?: HTMLElement
    validationList?: HTMLElement
  } = {}

  constructor(container: HTMLElement, options: SchemaInspectorOptions = {}) {
    this.container = container
    if (options.dialect) this.currentDialect = options.dialect
    this.readOnly = Boolean(options.readOnly)
    if (options.referenceTables) this.referenceTables = [...options.referenceTables]
    this.isManualTxActive = options.isManualTxActive
    this.onInsertDdl = options.onInsertDdl
    this.onCopyDdl = options.onCopyDdl
    this.onOpenDdlInConsole = options.onOpenDdlInConsole
    this.onApplyMigration = options.onApplyMigration
    this.onDropTable = options.onDropTable
    this.onTruncateTable = options.onTruncateTable
  }

  private buildDraftWithOriginAndTriggers(details: TableDetails): TableStructureDraft {
    const normalized = normalizeTableDetailsForDraft(details)
    normalized.columns = normalized.columns.map((col, i) => {
      const origCol = details.columns?.[i]
      if (!origCol) return col
      return {
        ...col,
        ...(origCol.collate ? { collate: origCol.collate } : {}),
        ...(origCol.generatedExpression !== undefined
          ? { generatedExpression: origCol.generatedExpression }
          : {}),
        ...(origCol.generatedStorage !== undefined
          ? { generatedStorage: origCol.generatedStorage }
          : {}),
      }
    })
    normalized.indexes = normalized.indexes.map((idx, i) => {
      const orig = details.indexes?.[i]
      if (!orig) return idx
      return {
        ...idx,
        ...(orig.origin ? { origin: orig.origin } : {}),
        ...(Array.isArray(orig.columnSpecs)
          ? { columnSpecs: orig.columnSpecs.map((s) => ({ ...s })) }
          : {}),
        ...(orig.onConflict ? { onConflict: orig.onConflict } : {}),
        ...(orig.whereClause !== undefined ? { whereClause: orig.whereClause } : {}),
        ...(orig.partial !== undefined ? { partial: Boolean(orig.partial) } : {}),
        ...(orig.isExpression !== undefined ? { isExpression: Boolean(orig.isExpression) } : {}),
      }
    })
    if (Array.isArray(details.triggers)) {
      normalized.triggers = details.triggers.map((t) => ({ name: t.name, sql: t.sql }))
    }
    if (Array.isArray(details.inboundForeignKeys)) {
      normalized.inboundForeignKeys = details.inboundForeignKeys.map((fk) => ({ ...fk }))
    }
    if (Array.isArray(details.checkConstraints)) {
      normalized.checkConstraints = [...details.checkConstraints]
    }
    if (details.strict !== undefined) {
      normalized.strict = Boolean(details.strict)
    }
    if (details.withoutRowid !== undefined) {
      normalized.withoutRowid = Boolean(details.withoutRowid)
    }
    const draft = createInitialTableDraft(normalized)
    draft.columns.forEach((col, i) => {
      const origCol = details.columns?.[i]
      if (origCol?.collate && !col.collate) {
        col.collate = origCol.collate
      }
      if (origCol?.generatedExpression !== undefined && col.generatedExpression === undefined) {
        col.generatedExpression = origCol.generatedExpression
      }
      if (origCol?.generatedStorage !== undefined && col.generatedStorage === undefined) {
        col.generatedStorage = origCol.generatedStorage
      }
    })
    draft.indexes.forEach((idx, i) => {
      const orig = details.indexes?.[i]
      if (!orig) return
      if (orig.origin && !idx.origin) {
        idx.origin = orig.origin
      }
      if (Array.isArray(orig.columnSpecs) && !idx.columnSpecs) {
        idx.columnSpecs = orig.columnSpecs.map((s) => ({ ...s }))
      }
      if (orig.onConflict && !idx.onConflict) {
        idx.onConflict = orig.onConflict
      }
      if (orig.whereClause !== undefined && idx.whereClause === undefined) {
        idx.whereClause = orig.whereClause
      }
      if (orig.partial !== undefined && idx.partial === undefined) {
        idx.partial = Boolean(orig.partial)
      }
      if (orig.isExpression !== undefined && idx.isExpression === undefined) {
        idx.isExpression = Boolean(orig.isExpression)
      }
    })
    if (Array.isArray(details.triggers) && !draft.triggers) {
      draft.triggers = details.triggers.map((t) => ({ name: t.name, sql: t.sql }))
    }
    if (Array.isArray(details.inboundForeignKeys) && !draft.inboundForeignKeys) {
      draft.inboundForeignKeys = details.inboundForeignKeys.map((fk) => ({ ...fk }))
    }
    if (Array.isArray(details.checkConstraints) && !draft.checkConstraints) {
      draft.checkConstraints = [...details.checkConstraints]
    }
    if (details.strict !== undefined && draft.strict === undefined) {
      draft.strict = Boolean(details.strict)
    }
    if (details.withoutRowid !== undefined && draft.withoutRowid === undefined) {
      draft.withoutRowid = Boolean(details.withoutRowid)
    }
    return draft
  }

  private computeValidatedPlan(draft: TableStructureDraft): TableMigrationPlan {
    const plan = validateTableStructureDraft(draft, this.currentDialect, this.referenceTables)
    if (
      (this.currentDialect === 'sqlite' ||
        this.currentDialect === 'libsql' ||
        this.currentDialect === 'd1') &&
      plan.isRebuild &&
      this.isManualTxActive?.()
    ) {
      const sqliteTxRebuildError = SQLITE_REBUILD_ACTIVE_TX_ERROR()
      if (!plan.errors.includes(sqliteTxRebuildError)) {
        plan.errors.push(sqliteTxRebuildError)
      }
      plan.valid = false
    }
    return plan
  }

  private stopMigrationTimer(): void {
    if (this.migrationTimerId !== null) {
      clearInterval(this.migrationTimerId)
      this.migrationTimerId = null
    }
  }

  private clearCopyResetTimers(): void {
    for (const timer of this.copyResetTimers.values()) {
      clearTimeout(timer)
    }
    this.copyResetTimers.clear()
  }

  private clearWheelListeners(): void {
    for (const cleanup of this.wheelCleanups) {
      cleanup()
    }
    this.wheelCleanups.length = 0
  }

  private closeConfirmModal(force = false): void {
    if (this.isMigrating && !force) return
    this.stopMigrationTimer()
    if (this.confirmModalKeyCleanup) {
      this.confirmModalKeyCleanup()
      this.confirmModalKeyCleanup = null
    }
    if (this.confirmModalBackdrop) {
      this.confirmModalBackdrop.remove()
      this.confirmModalBackdrop = null
    }
    this.confirmModalRefs = null
  }

  private closeComboPopover(): void {
    if (this.comboOutsideCleanup) {
      this.comboOutsideCleanup()
      this.comboOutsideCleanup = null
    }
    if (this.activeComboPopover) {
      this.activeComboPopover.remove()
      this.activeComboPopover = null
    }
  }

  private createComboCellInput(options: {
    value: string
    items: readonly string[]
    placeholder: string
    className: string
    disabled?: boolean
    onChange: (nextVal: string) => void
  }): { wrap: HTMLElement; input: HTMLInputElement } {
    const wrap = document.createElement('div')
    wrap.className = 'datanoa-combo-wrap'

    const input = document.createElement('input')
    input.type = 'text'
    input.className = options.className
    input.value = options.value
    input.disabled = Boolean(options.disabled)
    input.placeholder = options.placeholder
    input.addEventListener('input', () => {
      options.onChange(input.value)
    })

    const toggleBtn = document.createElement('button')
    toggleBtn.type = 'button'
    toggleBtn.className = 'datanoa-combo-toggle'
    toggleBtn.tabIndex = -1
    toggleBtn.disabled = Boolean(options.disabled)
    toggleBtn.title = t('studio.inspector.comboPlaceholder')
    toggleBtn.textContent = '▾'

    let comboItemBtns: HTMLButtonElement[] = []
    let comboItemValues: string[] = []
    let highlightedIdx = -1

    const isOwnPopoverOpen = (): boolean => {
      return Boolean(
        this.activeComboPopover &&
          input.dataset?.comboId &&
          this.activeComboPopover.dataset?.ownerId === input.dataset.comboId
      )
    }

    const applyHighlight = (nextIdx: number): void => {
      if (comboItemBtns.length === 0) {
        highlightedIdx = -1
        return
      }
      const wrapped = ((nextIdx % comboItemBtns.length) + comboItemBtns.length) % comboItemBtns.length
      highlightedIdx = wrapped
      comboItemBtns.forEach((btn, idx) => {
        const isHighlighted = idx === highlightedIdx
        btn.classList?.toggle?.('active', isHighlighted)
        btn.classList?.toggle?.('highlighted', isHighlighted)
        btn.setAttribute?.('aria-selected', isHighlighted ? 'true' : 'false')
      })
      comboItemBtns[highlightedIdx]?.scrollIntoView?.({ block: 'nearest' })
    }

    const commitItem = (itemText: string): void => {
      input.value = itemText
      options.onChange(itemText)
      comboItemBtns = []
      comboItemValues = []
      highlightedIdx = -1
      this.closeComboPopover()
    }

    const openMenu = (toggleIfOpen = true) => {
      if (input.disabled) return
      if (this.activeComboPopover) {
        const prevOwner = this.activeComboPopover.dataset?.ownerId
        this.closeComboPopover()
        comboItemBtns = []
        comboItemValues = []
        highlightedIdx = -1
        if (toggleIfOpen && prevOwner === input.dataset?.comboId) return
      }
      if (typeof document === 'undefined' || !document.body) return
      const comboId = `combo_${this.seqCounter++}`
      if (input.dataset) input.dataset.comboId = comboId

      const pop = document.createElement('div')
      pop.className = 'datanoa-combo-popover'
      pop.setAttribute('role', 'listbox')
      if (pop.dataset) pop.dataset.ownerId = comboId

      const currentUpper = input.value.trim().toUpperCase()
      const listItems = options.items.length > 0 ? options.items : ['id']
      comboItemBtns = []
      comboItemValues = [...listItems]
      highlightedIdx = -1

      listItems.forEach((itemText, idx) => {
        const btn = document.createElement('button')
        btn.type = 'button'
        const isCurrent = itemText.trim().toUpperCase() === currentUpper
        if (isCurrent && highlightedIdx === -1) {
          highlightedIdx = idx
        }
        btn.className = `datanoa-combo-item${isCurrent ? ' active' : ''}`
        btn.setAttribute('role', 'option')
        btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false')
        btn.textContent = itemText
        btn.addEventListener('mousedown', (e: MouseEvent) => {
          e.preventDefault()
          e.stopPropagation()
          commitItem(itemText)
        })
        btn.addEventListener('mouseenter', () => {
          applyHighlight(idx)
        })
        comboItemBtns.push(btn)
        pop.appendChild(btn)
      })

      if (highlightedIdx === -1 && comboItemBtns.length > 0) {
        applyHighlight(0)
      }

      document.body.appendChild(pop)
      this.activeComboPopover = pop

      if (typeof wrap.getBoundingClientRect === 'function') {
        const rect = wrap.getBoundingClientRect()
        const vh = typeof window !== 'undefined' ? window.innerHeight || 768 : 768
        const vw = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024
        const popHeight = Math.min(224, listItems.length * 26 + 8)
        const popWidth = Math.max(156, Math.round(rect.width))
        const top =
          rect.bottom + popHeight + 8 > vh && rect.top > popHeight
            ? Math.max(6, Math.round(rect.top - popHeight - 2))
            : Math.round(rect.bottom + 2)
        const left = Math.max(6, Math.min(Math.round(rect.left), vw - popWidth - 8))
        pop.style.top = `${top}px`
        pop.style.left = `${left}px`
        pop.style.minWidth = `${popWidth}px`
      }

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        const onDocMouseDown = (ev: MouseEvent) => {
          const target = ev.target instanceof Node ? ev.target : null
          if (target && (wrap.contains?.(target) || pop.contains?.(target))) return
          this.closeComboPopover()
        }
        window.addEventListener('mousedown', onDocMouseDown, true)
        this.comboOutsideCleanup = () => {
          window.removeEventListener('mousedown', onDocMouseDown, true)
        }
      }
    }

    toggleBtn.addEventListener?.('click', (e: MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      openMenu(true)
    })

    input.addEventListener?.('keydown', (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (!isOwnPopoverOpen()) {
          openMenu(false)
        } else {
          applyHighlight(highlightedIdx + 1)
        }
      } else if (e.key === 'ArrowUp') {
        if (isOwnPopoverOpen()) {
          e.preventDefault()
          applyHighlight(highlightedIdx - 1)
        }
      } else if (e.key === 'Enter') {
        if (isOwnPopoverOpen() && highlightedIdx >= 0 && highlightedIdx < comboItemValues.length) {
          e.preventDefault()
          commitItem(comboItemValues[highlightedIdx])
        }
      } else if (e.key === 'Escape') {
        if (isOwnPopoverOpen()) {
          e.preventDefault()
          e.stopPropagation()
          this.closeComboPopover()
        }
      }
    })

    wrap.appendChild(input)
    wrap.appendChild(toggleBtn)
    return { wrap, input }
  }

  private bindHorizontalWheel(el: HTMLElement): void {
    if (typeof el.addEventListener !== 'function') return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (!raw) return
      const step =
        e.deltaMode === 1 ? raw * 28 : e.deltaMode === 2 ? raw * 320 : raw * 1.25
      el.scrollLeft += step
      e.preventDefault()
      e.stopPropagation()
    }
    const onHorizScroll = () => {
      this.closeComboPopover()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('scroll', onHorizScroll, { passive: true })
    this.wheelCleanups.push(() => {
      el.removeEventListener?.('wheel', onWheel)
      el.removeEventListener?.('scroll', onHorizScroll)
    })
  }

  public setDialect(dialect: DatabaseDriverType): void {
    const prevDialect = this.currentDialect
    this.currentDialect = dialect
    if (this.currentDetails && prevDialect !== dialect) {
      this.render()
      return
    }
    this.refreshStageControls()
  }

  public setReadOnly(readOnly: boolean): void {
    const next = Boolean(readOnly)
    if (this.readOnly === next) return
    this.readOnly = next
    if (this.currentDetails) {
      this.render()
    }
  }

  public setReferenceTables(tables: string[]): void {
    this.referenceTables = [...tables]
  }

  public isMigrationInFlight(): boolean {
    return this.isMigrating
  }

  public isConfirmModalOpen(): boolean {
    return this.confirmModalBackdrop !== null
  }

  public closeConfirmModalIfIdle(): boolean {
    if (this.isMigrating) return false
    this.closeConfirmModal(false)
    return true
  }

  public setLoading(loading: boolean, tableName?: string): void {
    this.isLoading = Boolean(loading)
    this.loadingTableName = tableName || ''
    if (this.isLoading) {
      this.errorMessage = null
      this.onRetryLoad = undefined
      this.closeConfirmModal(true)
      this.closeComboPopover()
      this.scrollBodyEl = null
      this.currentDetails = null
      this.readOnlyObject = null
      this.readOnlyObjectDdl = ''
      this.draft = null
    }
    this.render()
  }

  public setError(message: string, onRetry?: () => void): void {
    this.isLoading = false
    this.loadingTableName = ''
    this.errorMessage = message || t('studio.inspector.loadFailedStatus')
    this.onRetryLoad = onRetry
    this.closeConfirmModal(true)
    this.closeComboPopover()
    this.scrollBodyEl = null
    this.readOnlyObject = null
    this.readOnlyObjectDdl = ''
    this.render()
  }

  public setDetails(details: TableDetails, dialect?: DatabaseDriverType): void {
    if (dialect) this.currentDialect = dialect
    this.isLoading = false
    this.loadingTableName = ''
    this.errorMessage = null
    this.onRetryLoad = undefined
    this.readOnlyObject = null
    this.readOnlyObjectDdl = ''
    this.currentDetails = details
    this.draft = this.buildDraftWithOriginAndTriggers(details)
    this.initDraftColumnRefs(this.draft)
    this.showMigrationPreview = false
    this.closeConfirmModal(true)
    this.closeComboPopover()
    this.scrollBodyEl = null
    this.render()
  }

  public setReadOnlyObjectDdl(
    obj: SchemaObject,
    ddl: string,
    dialect: DatabaseDriverType
  ): void {
    this.currentDialect = dialect
    this.readOnlyObject = { ...obj }
    this.readOnlyObjectDdl = ddl || ''
    this.isLoading = false
    this.loadingTableName = ''
    this.errorMessage = null
    this.onRetryLoad = undefined
    this.currentDetails = null
    this.draft = null
    this.indexColRefsById.clear()
    this.fkColIdById.clear()
    this.showMigrationPreview = false
    this.closeConfirmModal(true)
    this.closeComboPopover()
    this.scrollBodyEl = null
    this.render()
  }

  public getStagedChangeCount(): number {
    if (!this.draft) return 0
    return countTableStructureChanges(this.draft)
  }

  public async applyStagedChanges(): Promise<void> {
    if (!this.draft || this.isMigrating) return
    this.openMigrationConfirmModal()
  }

  private setModalConfirmBusy(busy: boolean, elapsedLabel?: string): void {
    const refs = this.confirmModalRefs
    if (!refs) return
    if (busy) {
      refs.confirmBtn.disabled = true
      refs.cancelBtn.disabled = true
      refs.copyBtn.disabled = true
      refs.confirmBtn.classList?.add?.('is-loading')
      const text = elapsedLabel || t('studio.inspector.executingStart')
      let timerSpan = refs.confirmBtn.querySelector?.('.datanoa-live-timer')
      if (!timerSpan) {
        refs.confirmBtn.innerHTML = ''
        const spinner = document.createElement('span')
        spinner.className = 'datanoa-spinner'
        spinner.setAttribute('aria-hidden', 'true')
        timerSpan = document.createElement('span')
        timerSpan.className = 'datanoa-live-timer'
        refs.confirmBtn.appendChild(spinner)
        refs.confirmBtn.appendChild(timerSpan)
      }
      timerSpan.textContent = text
    } else {
      refs.confirmBtn.classList?.remove?.('is-loading')
      refs.confirmBtn.textContent = refs.origConfirmLabel
      refs.confirmBtn.disabled = false
      refs.cancelBtn.disabled = false
      refs.copyBtn.disabled = false
    }
  }

  private async executeValidatedMigration(
    plan: TableMigrationPlan,
    expectedTarget?: { draft: TableStructureDraft; dialect: DatabaseDriverType; table: string }
  ): Promise<void> {
    if (this.isMigrating || this.readOnly || !this.draft || !plan.valid || plan.statements.length === 0) {
      return
    }
    if (
      expectedTarget &&
      (this.draft !== expectedTarget.draft ||
        this.currentDialect !== expectedTarget.dialect ||
        this.draft.originalTableName !== expectedTarget.table)
    ) {
      this.closeConfirmModal(true)
      return
    }
    if (
      (this.currentDialect === 'sqlite' ||
        this.currentDialect === 'libsql' ||
        this.currentDialect === 'd1') &&
      plan.isRebuild &&
      this.isManualTxActive?.()
    ) {
      if (this.confirmModalRefs) {
        this.confirmModalRefs.errorBox.textContent = t('studio.inspector.sqliteTxRebuildError')
        this.confirmModalRefs.errorBox.style.display = 'block'
      }
      return
    }

    const myMigrationSeq = ++this.migrationSeq
    this.isMigrating = true
    if (this.confirmModalRefs) {
      this.confirmModalRefs.errorBox.style.display = 'none'
      this.confirmModalRefs.errorBox.textContent = ''
    }
    this.setModalConfirmBusy(true, t('studio.inspector.executingStart'))
    if (this.stageUiRefs.applyBtn) this.stageUiRefs.applyBtn.disabled = true
    if (this.stageUiRefs.revertBtn) this.stageUiRefs.revertBtn.disabled = true
    if (this.stageUiRefs.previewApplyBtn) this.stageUiRefs.previewApplyBtn.disabled = true

    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
    this.stopMigrationTimer()
    this.migrationTimerId = setInterval(() => {
      if (!this.isMigrating || myMigrationSeq !== this.migrationSeq) return
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      const elapsedSec = ((now - startedAt) / 1000).toFixed(1)
      this.setModalConfirmBusy(true, t('studio.inspector.executingElapsed', { elapsed: `${elapsedSec}s` }))
    }, 100)

    try {
      if (this.onApplyMigration) {
        await this.onApplyMigration(plan.statements, this.draft)
      }
      if (myMigrationSeq !== this.migrationSeq) return
      this.stopMigrationTimer()
      this.isMigrating = false
      this.closeConfirmModal(true)
      this.refreshStageControls()
    } catch (err: unknown) {
      if (myMigrationSeq !== this.migrationSeq) return
      this.stopMigrationTimer()
      this.isMigrating = false
      this.setModalConfirmBusy(false)
      this.refreshStageControls()
      const msg = err instanceof Error ? err.message : String(err)
      if (this.confirmModalRefs) {
        this.confirmModalRefs.errorBox.innerHTML = ''
        const errTitle = document.createElement('strong')
        errTitle.style.color = 'var(--danger)'
        errTitle.textContent = t('studio.inspector.migrationFailedHeading')
        const errText = document.createElement('div')
        errText.style.marginTop = '4px'
        errText.style.fontFamily = 'var(--mono-font)'
        errText.style.whiteSpace = 'pre-wrap'
        errText.style.wordBreak = 'break-word'
        errText.textContent = msg
        this.confirmModalRefs.errorBox.appendChild(errTitle)
        this.confirmModalRefs.errorBox.appendChild(errText)
        this.confirmModalRefs.errorBox.style.display = 'block'
      }
    }
  }

  private static migrationConfirmTitleSeq = 0

  private openMigrationConfirmModal(): void {
    if (!this.draft || this.isMigrating || this.readOnly) return
    const originDraft = this.draft
    const originDialect = this.currentDialect
    const originTable = this.draft.originalTableName
    const count = countTableStructureChanges(this.draft)
    if (count === 0) return

    this.closeConfirmModal()
    const plan = this.computeValidatedPlan(this.draft)

    const backdrop = document.createElement('div')
    backdrop.className = 'datanoa-modal-backdrop'
    backdrop.setAttribute('role', 'alertdialog')
    backdrop.setAttribute('aria-modal', 'true')

    const modal = document.createElement('div')
    modal.className = 'datanoa-struct-confirm-modal'

    const head = document.createElement('div')
    head.className = 'datanoa-modal-head'
    const headTitle = document.createElement('span')
    headTitle.id = `datanoa-struct-confirm-title-${++SchemaInspectorView.migrationConfirmTitleSeq}`
    headTitle.textContent = plan.valid
      ? t('studio.inspector.confirmTitle', { table: this.draft.originalTableName })
      : t('studio.inspector.invalidTitle', { table: this.draft.originalTableName })
    backdrop.setAttribute('aria-labelledby', headTitle.id)
    const dialectBadge = document.createElement('span')
    dialectBadge.className = 'datanoa-badge datanoa-badge-pk'
    dialectBadge.textContent = t('studio.inspector.confirmModalHeader', {
      dialect: this.currentDialect.toUpperCase(),
      count,
    })
    head.appendChild(headTitle)
    head.appendChild(dialectBadge)

    const body = document.createElement('div')
    body.className = 'datanoa-modal-body'

    // 0. Runtime Execution Error Box (shown if onApplyMigration throws)
    const execErrorBox = document.createElement('div')
    execErrorBox.className = 'datanoa-modal-box error datanoa-struct-exec-error'
    execErrorBox.setAttribute('role', 'alert')
    execErrorBox.style.display = 'none'
    body.appendChild(execErrorBox)

    // 1. Validation Errors (Blocking)
    if (plan.errors.length > 0) {
      const errBox = document.createElement('div')
      errBox.className = 'datanoa-modal-box error'
      const errTitle = document.createElement('strong')
      errTitle.style.color = 'var(--danger)'
      errTitle.textContent = t('studio.inspector.validationErrorsHeading', {
        count: plan.errors.length,
      })
      const errList = document.createElement('ul')
      errList.className = 'datanoa-modal-list'
      for (const errMsg of plan.errors) {
        const li = document.createElement('li')
        li.textContent = errMsg
        errList.appendChild(li)
      }
      errBox.appendChild(errTitle)
      errBox.appendChild(errList)
      body.appendChild(errBox)
    }

    // 2. Risk Warnings
    if (plan.warnings.length > 0) {
      const warnBox = document.createElement('div')
      warnBox.className = 'datanoa-modal-box warn'
      const warnTitle = document.createElement('strong')
      warnTitle.style.color = 'var(--warn)'
      warnTitle.textContent = t('studio.inspector.warningsHeading', {
        count: plan.warnings.length,
      })
      const warnList = document.createElement('ul')
      warnList.className = 'datanoa-modal-list'
      for (const w of plan.warnings) {
        const li = document.createElement('li')
        li.textContent = w
        warnList.appendChild(li)
      }
      warnBox.appendChild(warnTitle)
      warnBox.appendChild(warnList)
      body.appendChild(warnBox)
    }

    // 3. Readable Change Diff Summary
    if (plan.changeSummaries.length > 0) {
      const diffBox = document.createElement('div')
      diffBox.className = 'datanoa-modal-box'
      const diffTitle = document.createElement('strong')
      diffTitle.textContent = t('studio.inspector.summaryChanges', {
        count: plan.changeSummaries.length,
      })
      const diffList = document.createElement('ul')
      diffList.className = 'datanoa-modal-list'
      for (const item of plan.changeSummaries) {
        const li = document.createElement('li')
        li.style.fontFamily = 'var(--mono-font)'
        li.textContent = item
        diffList.appendChild(li)
      }
      diffBox.appendChild(diffTitle)
      diffBox.appendChild(diffList)
      body.appendChild(diffBox)
    }

    // 4. Exact SQL Script Preview
    const sqlLabel = document.createElement('div')
    sqlLabel.style.fontWeight = '600'
    sqlLabel.textContent = t('studio.inspector.generatedSqlHeading')
    const sqlPre = document.createElement('pre')
    sqlPre.className = 'datanoa-modal-sql'
    sqlPre.textContent =
      plan.statements.length > 0
        ? plan.statements.join('\n\n')
        : t('studio.inspector.generatedSqlPlaceholder')
    body.appendChild(sqlLabel)
    body.appendChild(sqlPre)

    // 5. Actions Footer
    const actions = document.createElement('div')
    actions.className = 'datanoa-modal-actions'

    const copyBtn = document.createElement('button')
    copyBtn.type = 'button'
    copyBtn.className = 'datanoa-btn datanoa-btn-sm'
    copyBtn.textContent = t('studio.inspector.copySql')
    copyBtn.disabled = plan.statements.length === 0
    copyBtn.addEventListener?.('click', () => {
      if (this.isMigrating) return
      void this.handleCopyButtonClick(
        copyBtn,
        plan.statements.join('\n\n'),
        t('studio.inspector.copySql'),
        1200,
        () => !this.isMigrating
      )
    })

    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-struct-confirm-cancel-btn'
    cancelBtn.textContent = t('studio.inspector.backToEdit')
    cancelBtn.addEventListener?.('click', () => {
      if (this.isMigrating) return
      this.closeConfirmModal()
    })

    const hasDestructiveDrop =
      this.draft.columns.some((c) => c.status === 'deleted') ||
      this.draft.foreignKeys.some((fk) => fk.status === 'deleted')

    const confirmLabel = plan.valid
      ? t('studio.inspector.confirmExecute')
      : t('studio.inspector.fixErrorsApplyBtn')
    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.className = `datanoa-btn datanoa-btn-sm datanoa-struct-confirm-execute-btn ${
      hasDestructiveDrop ? 'datanoa-btn-danger-solid' : 'datanoa-btn-primary'
    }`
    confirmBtn.textContent = confirmLabel
    confirmBtn.disabled = !plan.valid || plan.statements.length === 0
    confirmBtn.addEventListener?.('click', () => {
      void this.executeValidatedMigration(plan, {
        draft: originDraft,
        dialect: originDialect,
        table: originTable,
      })
    })

    actions.appendChild(copyBtn)
    actions.appendChild(cancelBtn)
    actions.appendChild(confirmBtn)

    modal.appendChild(head)
    modal.appendChild(body)
    modal.appendChild(actions)
    backdrop.appendChild(modal)

    backdrop.addEventListener?.('click', (e: MouseEvent) => {
      if (e.target === backdrop && !this.isMigrating) {
        this.closeConfirmModal()
      }
    })

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onModalKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault()
          ev.stopPropagation()
          if (!this.isMigrating) {
            this.closeConfirmModal()
          }
        }
      }
      window.addEventListener('keydown', onModalKeyDown, true)
      this.confirmModalKeyCleanup = () => {
        window.removeEventListener('keydown', onModalKeyDown, true)
      }
    }

    this.confirmModalRefs = {
      confirmBtn,
      cancelBtn,
      copyBtn,
      errorBox: execErrorBox,
      origConfirmLabel: confirmLabel,
    }
    this.confirmModalBackdrop = backdrop
    this.container.appendChild(backdrop)
  }

  public revertStagedChanges(): void {
    if (!this.currentDetails || this.isMigrating) return
    this.closeConfirmModal()
    this.draft = this.buildDraftWithOriginAndTriggers(this.currentDetails)
    this.initDraftColumnRefs(this.draft)
    this.showMigrationPreview = false
    this.render()
  }

  private async handleCopyButtonClick(
    btn: HTMLButtonElement,
    text: string,
    defaultLabel: string,
    resetDelayMs: number,
    canReset?: () => boolean
  ): Promise<void> {
    const copied = await this.copyTextToClipboard(text)
    if (!copied) return
    const prevTimer = this.copyResetTimers.get(btn)
    if (prevTimer !== undefined) {
      clearTimeout(prevTimer)
    }
    btn.textContent = t('common.copied')
    const timer = setTimeout(() => {
      this.copyResetTimers.delete(btn)
      if (canReset && !canReset()) return
      btn.textContent = defaultLabel
    }, resetDelayMs)
    this.copyResetTimers.set(btn, timer)
  }

  private async copyTextToClipboard(text: string): Promise<boolean> {
    const copied = await copyTextFallback(text)
    this.onCopyDdl?.(text, copied)
    return copied
  }

  public syncLiveDetailsAfterFailedMigration(details: TableDetails): void {
    this.currentDetails = details
    this.draft = this.buildDraftWithOriginAndTriggers(details)
    this.initDraftColumnRefs(this.draft)
    this.showMigrationPreview = false
    this.render({ preserveConfirmModal: true })
  }

  public clear(): void {
    this.migrationSeq += 1
    this.clearCopyResetTimers()
    this.clearWheelListeners()
    this.stopMigrationTimer()
    this.isMigrating = false
    this.closeConfirmModal(true)
    this.closeComboPopover()
    this.isLoading = false
    this.loadingTableName = ''
    this.errorMessage = null
    this.onRetryLoad = undefined
    this.scrollBodyEl = null
    this.currentDetails = null
    this.readOnlyObject = null
    this.readOnlyObjectDdl = ''
    this.draft = null
    this.indexColRefsById.clear()
    this.fkColIdById.clear()
    this.stageUiRefs = {}
    this.render()
  }

  private initDraftColumnRefs(draft: TableStructureDraft): void {
    this.indexColRefsById.clear()
    this.fkColIdById.clear()
    const findColByName = (rawName: string): DraftColumnItem | undefined => {
      const target = rawName.trim()
      if (!target) return undefined
      return (
        draft.columns.find((c) => c.name.trim() === target) ||
        draft.columns.find((c) => c.name.trim().toLowerCase() === target.toLowerCase())
      )
    }

    for (const idx of draft.indexes) {
      const refs = (idx.columns || []).map((colName) => {
        const matched = findColByName(colName)
        return matched
          ? { colId: matched.id, fallbackName: colName.trim() }
          : { fallbackName: colName.trim() }
      })
      this.indexColRefsById.set(idx.id, refs)
    }

    for (const fk of draft.foreignKeys) {
      const matched = findColByName(fk.column || '')
      if (matched) {
        this.fkColIdById.set(fk.id, matched.id)
      }
    }
  }

  private resolveIndexColumnNames(draft: TableStructureDraft, idx: DraftIndexItem): string[] {
    const refs = this.indexColRefsById.get(idx.id)
    if (!refs) return idx.columns
    const colById = new Map<string, DraftColumnItem>()
    for (const col of draft.columns) {
      colById.set(col.id, col)
    }
    const resolved: string[] = []
    for (const ref of refs) {
      if (ref.colId) {
        const col = colById.get(ref.colId)
        const name = col ? col.name.trim() : ref.fallbackName
        if (name) resolved.push(name)
      } else if (ref.fallbackName) {
        resolved.push(ref.fallbackName)
      }
    }
    return resolved
  }

  private syncColumnRenameInDraft(colId: string, nextColName: string): void {
    if (!this.draft || !colId) return
    const next = nextColName.trim()
    const displayLabel = next || '(unnamed)'

    for (const idx of this.draft.indexes) {
      if (this.indexColRefsById.has(idx.id)) {
        idx.columns = this.resolveIndexColumnNames(this.draft, idx)
      }
    }
    for (const fk of this.draft.foreignKeys) {
      if (this.fkColIdById.get(fk.id) === colId) {
        fk.column = next
      }
    }

    // Update visible pill, FK option & existing constraint labels in place by stable col.id
    const pillButtons = Array.from(this.container.querySelectorAll?.('.datanoa-col-pill') || [])
    for (const pill of pillButtons) {
      if (pill instanceof HTMLElement && pill.dataset.colId === colId) {
        pill.textContent = displayLabel
      }
    }
    const fkOptions = Array.from(
      this.container.querySelectorAll?.('.datanoa-fk-col-select option') || []
    )
    for (const opt of fkOptions) {
      if (opt instanceof HTMLOptionElement && opt.dataset.colId === colId) {
        opt.value = next
        opt.textContent = displayLabel
      }
    }
    const idxCells = Array.from(
      this.container.querySelectorAll?.('[data-struct-idx-cols]') || []
    )
    for (const cell of idxCells) {
      if (cell instanceof HTMLElement) {
        const idxId = cell.dataset.structIdxCols
        const idx = this.draft.indexes.find((item) => item.id === idxId)
        if (idx) {
          cell.textContent = (idx.columns || []).join(', ')
        }
      }
    }
    const fkCells = Array.from(
      this.container.querySelectorAll?.('[data-struct-fk-col]') || []
    )
    for (const cell of fkCells) {
      if (cell instanceof HTMLElement) {
        const fkId = cell.dataset.structFkCol
        const fk = this.draft.foreignKeys.find((item) => item.id === fkId)
        if (fk) {
          cell.textContent = fk.column || t('studio.inspector.unnamedPlaceholder')
        }
      }
    }
  }

  private refreshStageControls(): void {
    if (!this.draft) return
    const count = countTableStructureChanges(this.draft)
    const plan = this.computeValidatedPlan(this.draft)
    const {
      titleInput,
      applyBtn,
      revertBtn,
      previewBtn,
      previewApplyBtn,
      previewDrawer,
      previewPre,
      validationBar,
      validationTitle,
      validationList,
    } = this.stageUiRefs

    if (titleInput) {
      const isTitleDirty =
        titleInput.value.trim().length > 0 &&
        titleInput.value.trim() !== this.draft.originalTableName.trim()
      titleInput.classList?.toggle?.('dirty', isTitleDirty)
    }

    if (applyBtn) {
      applyBtn.textContent =
        plan.errors.length > 0 && count > 0
          ? t('studio.inspector.fixErrorsCountBadge', { errors: plan.errors.length, count })
          : t('studio.inspector.reviewApplyCount', { count })
      applyBtn.disabled = count === 0 || this.isMigrating
      applyBtn.classList?.toggle?.('datanoa-btn-primary', count > 0 && plan.errors.length === 0)
      applyBtn.classList?.toggle?.('datanoa-btn-danger', count > 0 && plan.errors.length > 0)
    }

    if (previewApplyBtn) {
      previewApplyBtn.disabled = count === 0 || this.isMigrating
      previewApplyBtn.textContent =
        plan.errors.length > 0
          ? t('studio.inspector.fixErrorsBadge', { errors: plan.errors.length })
          : t('studio.inspector.reviewApplyCount', { count })
    }

    if (revertBtn) {
      revertBtn.disabled = count === 0 || this.isMigrating
    }

    if (previewBtn) {
      previewBtn.classList?.toggle?.('active', this.showMigrationPreview)
    }

    if (validationBar && validationTitle && validationList) {
      validationBar.style.display = count > 0 && plan.errors.length > 0 ? 'flex' : 'none'
      validationTitle.textContent = tp('studio.inspector.validationNotice', plan.errors.length)
      validationList.innerHTML = ''
      for (const errText of plan.errors) {
        const li = document.createElement('li')
        li.textContent = errText
        validationList.appendChild(li)
      }
    }

    if (previewDrawer && previewPre) {
      previewDrawer.style.display = this.showMigrationPreview ? 'block' : 'none'
      if (this.showMigrationPreview) {
        if (plan.errors.length > 0) {
          previewPre.textContent = plan.errors
            .map((e) => t('studio.inspector.validationErrorLine', { message: e }))
            .join('\n')
        } else {
          previewPre.textContent =
            plan.statements.length > 0
              ? plan.statements.join('\n\n')
              : t('studio.inspector.noStagedSqlPlaceholder')
        }
      }
    }
  }

  private pruneDeletedColumnRefsInDraft(draft: TableStructureDraft): void {
    const activeCols = draft.columns.filter((c) => c.status !== 'deleted')
    const activeIdSet = new Set(activeCols.map((c) => c.id))
    const fallbackCol = activeCols[0]

    for (const idx of draft.indexes) {
      if (idx.status !== 'new') continue
      const refs = this.indexColRefsById.get(idx.id)
      if (!refs) continue
      const kept = refs.filter((r) => !r.colId || activeIdSet.has(r.colId))
      this.indexColRefsById.set(idx.id, kept)
      idx.columns = this.resolveIndexColumnNames(draft, idx)
    }

    for (const fk of draft.foreignKeys) {
      if (fk.status !== 'new') continue
      const boundId = this.fkColIdById.get(fk.id)
      if (boundId && !activeIdSet.has(boundId)) {
        if (fallbackCol) {
          this.fkColIdById.set(fk.id, fallbackCol.id)
          fk.column = fallbackCol.name
        } else {
          this.fkColIdById.delete(fk.id)
          fk.column = ''
        }
      } else if (!boundId && fk.column && !activeCols.some((c) => c.name === fk.column)) {
        if (fallbackCol) {
          this.fkColIdById.set(fk.id, fallbackCol.id)
          fk.column = fallbackCol.name
        } else {
          fk.column = ''
        }
      }
    }
  }

  public render(options?: { preserveConfirmModal?: boolean }): void {
    const prevScrollTop = this.scrollBodyEl ? this.scrollBodyEl.scrollTop : 0
    this.clearWheelListeners()
    const preservedBackdrop =
      options?.preserveConfirmModal && this.confirmModalBackdrop
        ? this.confirmModalBackdrop
        : null
    if (preservedBackdrop) {
      preservedBackdrop.remove()
    } else {
      this.closeConfirmModal(true)
    }
    this.closeComboPopover()
    this.scrollBodyEl = null
    this.container.innerHTML = ''
    this.stageUiRefs = {}
    try {
      this.renderContent(prevScrollTop)
    } finally {
      if (preservedBackdrop && this.confirmModalBackdrop === preservedBackdrop) {
        this.container.appendChild(preservedBackdrop)
      }
    }
  }

  private renderContent(prevScrollTop: number): void {
    if (this.isLoading) {
      const topZone = document.createElement('div')
      topZone.className = 'datanoa-inspector-top-zone'
      const headerEl = document.createElement('div')
      headerEl.className = 'datanoa-inspector-header'
      const titleEl = document.createElement('div')
      titleEl.className = 'datanoa-inspector-title'
      titleEl.textContent = this.loadingTableName
        ? t('studio.inspector.loadingNamed', { table: this.loadingTableName })
        : t('studio.inspector.loadingDefault')
      headerEl.appendChild(titleEl)
      topZone.appendChild(headerEl)
      this.container.appendChild(topZone)

      const skelWrap = document.createElement('div')
      skelWrap.className = 'datanoa-inspector-skeleton'
      for (const rowsCount of [6, 2]) {
        const card = document.createElement('div')
        card.className = 'datanoa-inspector-skeleton-card'
        for (let r = 0; r < rowsCount; r++) {
          const bar = document.createElement('div')
          bar.className = 'datanoa-skeleton-bar'
          bar.style.width = `${65 + ((r * 13) % 30)}%`
          card.appendChild(bar)
        }
        skelWrap.appendChild(card)
      }
      this.container.appendChild(skelWrap)
      return
    }
    if (this.errorMessage) {
      const topZone = document.createElement('div')
      topZone.className = 'datanoa-inspector-top-zone'
      const headerEl = document.createElement('div')
      headerEl.className = 'datanoa-inspector-header'
      const titleEl = document.createElement('div')
      titleEl.className = 'datanoa-inspector-title'
      titleEl.textContent = t('studio.inspector.titleFallback')
      headerEl.appendChild(titleEl)
      topZone.appendChild(headerEl)
      this.container.appendChild(topZone)

      const scrollBody = document.createElement('div')
      scrollBody.className = 'datanoa-inspector-scroll-body'

      const errCard = document.createElement('div')
      errCard.className = 'datanoa-modal-box error datanoa-inspector-error-card'
      errCard.setAttribute('role', 'alert')
      const errTitle = document.createElement('strong')
      errTitle.style.color = 'var(--danger)'
      errTitle.textContent = t('studio.inspector.loadFailedTitle')
      const errDetail = document.createElement('div')
      errDetail.style.marginTop = '6px'
      errDetail.style.fontFamily = 'var(--mono-font)'
      errDetail.style.whiteSpace = 'pre-wrap'
      errDetail.style.wordBreak = 'break-word'
      errDetail.textContent = this.errorMessage
      errCard.appendChild(errTitle)
      errCard.appendChild(errDetail)

      if (this.onRetryLoad) {
        const retryRow = document.createElement('div')
        retryRow.style.marginTop = '10px'
        const retryBtn = document.createElement('button')
        retryBtn.type = 'button'
        retryBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-error-retry-btn'
        retryBtn.textContent = t('common.retry')
        const retryHandler = this.onRetryLoad
        retryBtn.addEventListener?.('click', () => {
          retryHandler()
        })
        retryRow.appendChild(retryBtn)
        errCard.appendChild(retryRow)
      }

      scrollBody.appendChild(errCard)
      this.container.appendChild(scrollBody)
      return
    }
    if (this.readOnlyObject) {
      this.renderReadOnlyObjectDdl()
      return
    }
    if (!this.currentDetails) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-cell-null'
      empty.style.padding = '20px'
      empty.textContent = t('studio.inspector.noTableSelected')
      this.container.appendChild(empty)
      return
    }

    const { name, schema, kind, columns, primaryKey = [], indexes = [], foreignKeys = [] } =
      this.currentDetails

    if (!this.draft) {
      this.draft = this.buildDraftWithOriginAndTriggers(this.currentDetails)
      this.initDraftColumnRefs(this.draft)
    }

    const canEditStructure =
      !this.readOnly &&
      kind === 'table' &&
      this.currentDialect !== 'redis' &&
      this.currentDialect !== 'mongodb' &&
      Boolean(this.onApplyMigration) &&
      typeof this.container.addEventListener === 'function'

    const topZone = document.createElement('div')
    topZone.className = 'datanoa-inspector-top-zone'

    const scrollBody = document.createElement('div')
    scrollBody.className = 'datanoa-inspector-scroll-body'
    this.scrollBodyEl = scrollBody
    scrollBody.addEventListener?.('scroll', () => {
      this.closeComboPopover()
    })

    // 1. Header with Inline Table Name & Staged Structure Action Bar
    const headerEl = document.createElement('div')
    headerEl.className = 'datanoa-inspector-header'

    const titleEl = document.createElement('div')
    titleEl.className = 'datanoa-inspector-title-group'

    if (canEditStructure && this.draft) {
      if (schema) {
        const schemaSpan = document.createElement('span')
        schemaSpan.style.color = 'var(--muted)'
        schemaSpan.style.fontFamily = 'var(--mono-font)'
        schemaSpan.style.fontSize = '13px'
        schemaSpan.textContent = `${schema}.`
        titleEl.appendChild(schemaSpan)
      }
      const nameInput = document.createElement('input')
      nameInput.type = 'text'
      nameInput.className = 'datanoa-struct-title-input datanoa-edit-table-name-input'
      nameInput.value = this.draft.tableName
      nameInput.title = t('studio.inspector.tableNameTitle')
      nameInput.placeholder = t('studio.inspector.tableNamePlaceholder')
      if (typeof nameInput.addEventListener === 'function') {
        nameInput.addEventListener('input', () => {
          if (!this.draft) return
          this.draft.tableName = nameInput.value
          this.refreshStageControls()
        })
      }
      this.stageUiRefs.titleInput = nameInput
      titleEl.appendChild(nameInput)
    } else {
      const nameSpan = document.createElement('span')
      nameSpan.className = 'datanoa-inspector-title'
      nameSpan.textContent = `${schema ? `${schema}.` : ''}${name}`
      titleEl.appendChild(nameSpan)
    }

    const kindBadge = document.createElement('span')
    kindBadge.className = 'datanoa-badge'
    kindBadge.style.background = 'var(--card)'
    kindBadge.style.border = '1px solid var(--border)'
    kindBadge.style.color = 'var(--text)'
    kindBadge.textContent = (kind || 'table').toUpperCase()
    titleEl.appendChild(kindBadge)

    if (primaryKey && primaryKey.length > 0) {
      const pkBadge = document.createElement('span')
      pkBadge.className = 'datanoa-badge datanoa-badge-pk'
      pkBadge.textContent =
        primaryKey.length > 1
          ? t('studio.inspector.compositePkBadge', { cols: primaryKey.join(', ') })
          : t('studio.inspector.pkBadge', { col: primaryKey[0] })
      titleEl.appendChild(pkBadge)
    }

    const metaSummary = document.createElement('span')
    metaSummary.style.fontSize = '12px'
    metaSummary.style.color = 'var(--muted)'
    metaSummary.textContent = t('studio.inspector.metaCounts', {
      cols: columns.length,
      idx: indexes.length,
      fk: foreignKeys.length,
    })
    titleEl.appendChild(metaSummary)

    const headerRight = document.createElement('div')
    headerRight.className = 'datanoa-struct-toolbar'

    if (canEditStructure && this.draft) {
      const addColBtn = document.createElement('button')
      addColBtn.type = 'button'
      addColBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-add-col-btn'
      addColBtn.textContent = t('studio.inspector.actionAddCol')
      addColBtn.addEventListener?.('click', () => {
        if (!this.draft) return
        const nextNum = this.draft.columns.length + 1
        const defaultNewColType =
          this.currentDialect === 'oracle'
            ? 'VARCHAR2(255)'
            : this.currentDialect === 'mssql'
              ? 'NVARCHAR(255)'
              : 'TEXT'
        this.draft.columns.push({
          id: `new_col_${this.seqCounter++}`,
          name: `col_${nextNum}`,
          dataType: defaultNewColType,
          nullable: true,
          defaultValue: '',
          isPrimaryKey: false,
          status: 'new',
        })
        this.render()
      })

      const addIdxBtn = document.createElement('button')
      addIdxBtn.type = 'button'
      addIdxBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-add-idx-btn'
      addIdxBtn.textContent = t('studio.inspector.actionAddIdx')
      addIdxBtn.addEventListener?.('click', () => {
        if (!this.draft) return
        const activeCols = this.draft.columns.filter((c) => c.status !== 'deleted')
        const firstColItem = activeCols[0]
        const firstCol = firstColItem?.name || 'id'
        const tbl = (this.draft.tableName || this.draft.originalTableName).trim()
        const newIdxId = `new_idx_${this.seqCounter++}`
        this.draft.indexes.push({
          id: newIdxId,
          name: `idx_${tbl}_${firstCol}`.replace(/[^A-Za-z0-9_]/g, '_'),
          columns: [firstCol],
          unique: false,
          isPrimary: false,
          status: 'new',
        })
        this.indexColRefsById.set(
          newIdxId,
          firstColItem ? [{ colId: firstColItem.id, fallbackName: firstCol }] : [{ fallbackName: firstCol }]
        )
        this.render()
      })

      const addFkBtn = document.createElement('button')
      addFkBtn.type = 'button'
      addFkBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-add-fk-btn'
      addFkBtn.textContent = t('studio.inspector.actionAddFk')
      addFkBtn.addEventListener?.('click', () => {
        if (!this.draft) return
        const activeCols = this.draft.columns.filter((c) => c.status !== 'deleted')
        const firstColItem = activeCols[0]
        const firstCol = firstColItem?.name || 'id'
        const tbl = (this.draft.tableName || this.draft.originalTableName).trim()
        const refTbl =
          this.referenceTables.find((t) => t !== tbl) || this.referenceTables[0] || ''
        const newFkId = `new_fk_${this.seqCounter++}`
        this.draft.foreignKeys.push({
          id: newFkId,
          constraintName: `fk_${tbl}_${firstCol}`.replace(/[^A-Za-z0-9_]/g, '_'),
          column: firstCol,
          foreignTable: refTbl,
          foreignColumn: 'id',
          onDelete: 'NO ACTION',
          onUpdate: 'NO ACTION',
          status: 'new',
        })
        if (firstColItem) {
          this.fkColIdById.set(newFkId, firstColItem.id)
        }
        this.render()
      })

      const previewBtn = document.createElement('button')
      previewBtn.type = 'button'
      previewBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-struct-preview-btn'
      previewBtn.textContent = t('studio.inspector.ddlPreview')
      previewBtn.addEventListener?.('click', () => {
        this.showMigrationPreview = !this.showMigrationPreview
        this.refreshStageControls()
      })
      this.stageUiRefs.previewBtn = previewBtn

      const applyBtn = document.createElement('button')
      applyBtn.type = 'button'
      applyBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-struct-apply-btn'
      applyBtn.textContent = t('studio.inspector.reviewApplyCount', { count: 0 })
      applyBtn.title = t('studio.inspector.reviewApplyTitle')
      applyBtn.addEventListener?.('click', () => {
        void this.applyStagedChanges()
      })
      this.stageUiRefs.applyBtn = applyBtn

      const revertBtn = document.createElement('button')
      revertBtn.type = 'button'
      revertBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-struct-revert-btn'
      revertBtn.textContent = t('studio.inspector.revertBtn')
      revertBtn.addEventListener?.('click', () => {
        this.revertStagedChanges()
      })
      this.stageUiRefs.revertBtn = revertBtn

      headerRight.appendChild(addColBtn)
      headerRight.appendChild(addIdxBtn)
      headerRight.appendChild(addFkBtn)
      headerRight.appendChild(previewBtn)
      headerRight.appendChild(revertBtn)
      headerRight.appendChild(applyBtn)

      if (this.onTruncateTable) {
        const truncateBtn = document.createElement('button')
        truncateBtn.type = 'button'
        truncateBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-danger datanoa-struct-truncate-btn'
        truncateBtn.textContent = t('studio.inspector.truncateBtn')
        truncateBtn.title = t('studio.inspector.truncateTitle')
        truncateBtn.addEventListener?.('click', () => {
          if (this.isMigrating) return
          this.onTruncateTable?.()
        })
        headerRight.appendChild(truncateBtn)
      }
      if (this.onDropTable) {
        const dropBtn = document.createElement('button')
        dropBtn.type = 'button'
        dropBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-danger datanoa-struct-drop-btn'
        dropBtn.textContent = t('studio.inspector.dropAction')
        dropBtn.title = t('studio.inspector.dropTableTitle')
        dropBtn.addEventListener?.('click', () => {
          if (this.isMigrating) return
          this.onDropTable?.()
        })
        headerRight.appendChild(dropBtn)
      }
    } else {
      const panHint = document.createElement('span')
      panHint.className = 'datanoa-shortcut-hint'
      panHint.textContent = t('studio.inspector.panHint')
      headerRight.appendChild(panHint)
      if (!this.readOnly && this.currentDialect !== 'redis' && this.onDropTable) {
        const dropBtn = document.createElement('button')
        dropBtn.type = 'button'
        dropBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-danger datanoa-struct-drop-btn'
        dropBtn.textContent =
          this.currentDialect === 'mongodb'
            ? t('studio.inspector.dropCollectionAction')
            : kind === 'view'
              ? t('studio.inspector.dropViewAction')
              : t('studio.inspector.dropAction')
        dropBtn.addEventListener?.('click', () => {
          if (this.isMigrating) return
          this.onDropTable?.()
        })
        headerRight.appendChild(dropBtn)
      }
    }

    headerEl.appendChild(titleEl)
    headerEl.appendChild(headerRight)
    topZone.appendChild(headerEl)

    // Live Validation Bar & Staged Migration SQL Preview Drawer (inside pinned topZone)
    if (canEditStructure && this.draft) {
      const valBar = document.createElement('div')
      valBar.className = 'datanoa-struct-validation-bar'
      valBar.style.display = 'none'
      valBar.setAttribute('role', 'alert')
      const valTitle = document.createElement('div')
      valTitle.className = 'datanoa-struct-validation-title'
      const valList = document.createElement('ul')
      valList.className = 'datanoa-struct-validation-list'
      valBar.appendChild(valTitle)
      valBar.appendChild(valList)
      this.stageUiRefs.validationBar = valBar
      this.stageUiRefs.validationTitle = valTitle
      this.stageUiRefs.validationList = valList
      topZone.appendChild(valBar)

      const previewDrawer = document.createElement('div')
      previewDrawer.className = 'datanoa-ddl-card datanoa-dml-preview datanoa-struct-preview-drawer'
      previewDrawer.style.display = this.showMigrationPreview ? 'block' : 'none'

      const drawerHead = document.createElement('div')
      drawerHead.className = 'datanoa-ddl-header datanoa-drawer-head'
      const drawerTitle = document.createElement('span')
      drawerTitle.textContent = t('studio.inspector.stagedSqlHeader', {
        dialect: this.currentDialect.toUpperCase(),
      })

      const drawerActions = document.createElement('div')
      drawerActions.className = 'datanoa-ddl-actions'

      const copyMigrationBtn = document.createElement('button')
      copyMigrationBtn.type = 'button'
      copyMigrationBtn.className = 'datanoa-btn datanoa-btn-sm'
      copyMigrationBtn.textContent = t('studio.inspector.copySql')
      copyMigrationBtn.addEventListener?.('click', () => {
        const sql = this.stageUiRefs.previewPre?.textContent || ''
        void this.handleCopyButtonClick(copyMigrationBtn, sql, t('studio.inspector.copySql'), 1200)
      })

      const openInConsoleBtn = document.createElement('button')
      openInConsoleBtn.type = 'button'
      openInConsoleBtn.className = 'datanoa-btn datanoa-btn-sm'
      openInConsoleBtn.textContent = t('studio.inspector.openInConsole')
      openInConsoleBtn.addEventListener?.('click', () => {
        const sql = this.stageUiRefs.previewPre?.textContent || ''
        if (sql && !sql.startsWith('--')) {
          this.onInsertDdl?.(sql)
        }
      })

      const previewApplyBtn = document.createElement('button')
      previewApplyBtn.type = 'button'
      previewApplyBtn.className = 'datanoa-btn datanoa-btn-primary datanoa-btn-sm datanoa-struct-preview-apply-btn'
      previewApplyBtn.textContent = t('studio.inspector.reviewApply')
      previewApplyBtn.addEventListener?.('click', () => {
        void this.applyStagedChanges()
      })
      this.stageUiRefs.previewApplyBtn = previewApplyBtn

      const closePreviewBtn = document.createElement('button')
      closePreviewBtn.type = 'button'
      closePreviewBtn.className = 'datanoa-btn datanoa-btn-sm'
      closePreviewBtn.textContent = t('common.close')
      closePreviewBtn.addEventListener?.('click', () => {
        this.showMigrationPreview = false
        this.refreshStageControls()
      })

      drawerActions.appendChild(copyMigrationBtn)
      drawerActions.appendChild(openInConsoleBtn)
      drawerActions.appendChild(previewApplyBtn)
      drawerActions.appendChild(closePreviewBtn)
      drawerHead.appendChild(drawerTitle)
      drawerHead.appendChild(drawerActions)

      const previewPre = document.createElement('pre')
      previewPre.className = 'datanoa-dml-pre datanoa-dml-drawer-pre'
      this.stageUiRefs.previewDrawer = previewDrawer
      this.stageUiRefs.previewPre = previewPre

      previewDrawer.appendChild(drawerHead)
      previewDrawer.appendChild(previewPre)
      topZone.appendChild(previewDrawer)
    }

    this.container.appendChild(topZone)
    this.container.appendChild(scrollBody)

    // Helper for CREATE TABLE DDL Card (placed below designer in Edit mode, or top in Read-Only mode)
    const buildDdlCard = () => {
      const rawDdl =
        (this.currentDetails?.ddl && this.currentDetails.ddl.trim()) ||
        (this.currentDetails ? reconstructTableDdl(this.currentDetails, this.currentDialect) : '')
      const ddlText = formatDdlForDisplay(rawDdl, this.currentDialect)

      const ddlCard = document.createElement('div')
      ddlCard.className = 'datanoa-ddl-card'

      const ddlHeader = document.createElement('div')
      ddlHeader.className = 'datanoa-ddl-header'

      const ddlTitle = document.createElement('span')
      ddlTitle.textContent = t('studio.inspector.ddlDefinition')

      const ddlActions = document.createElement('div')
      ddlActions.className = 'datanoa-ddl-actions'

      const copyBtn = document.createElement('button')
      copyBtn.className = 'datanoa-btn datanoa-btn-sm'
      copyBtn.textContent = t('studio.inspector.copyDdl')
      if (typeof copyBtn.addEventListener === 'function') {
        copyBtn.addEventListener('click', () => {
          void this.handleCopyButtonClick(copyBtn, ddlText, t('studio.inspector.copyDdl'), 1400)
        })
      }

      const insertBtn = document.createElement('button')
      insertBtn.className = 'datanoa-btn datanoa-btn-sm'
      insertBtn.textContent = t('studio.inspector.insertDdlInConsole')
      if (typeof insertBtn.addEventListener === 'function') {
        insertBtn.addEventListener('click', () => {
          this.onInsertDdl?.(ddlText)
        })
      }

      ddlActions.appendChild(copyBtn)
      ddlActions.appendChild(insertBtn)
      ddlHeader.appendChild(ddlTitle)
      ddlHeader.appendChild(ddlActions)

      const ddlPre = document.createElement('pre')
      ddlPre.className = 'datanoa-ddl-pre'
      const ddlCode = document.createElement('code')
      appendFormattedDdl(ddlCode, ddlText)
      ddlPre.appendChild(ddlCode)
      this.bindHorizontalWheel(ddlPre)

      ddlCard.appendChild(ddlHeader)
      ddlCard.appendChild(ddlPre)
      return ddlCard
    }

    if (canEditStructure && this.draft) {
      this.renderEditableColumnsSection(this.draft, scrollBody)
      this.renderEditableForeignKeysSection(this.draft, scrollBody)
      this.renderEditableIndexesSection(this.draft, scrollBody)
      scrollBody.appendChild(buildDdlCard())
      this.refreshStageControls()
      if (prevScrollTop > 0) {
        scrollBody.scrollTop = prevScrollTop
      }
      return
    }

    if (this.currentDialect === 'mongodb' && !this.readOnly) {
      const mongoNotice = document.createElement('div')
      mongoNotice.className = 'datanoa-modal-box'
      mongoNotice.style.marginBottom = '10px'
      mongoNotice.textContent = t('studio.inspector.mongoSchemalessNotice')
      scrollBody.appendChild(mongoNotice)
    }

    scrollBody.appendChild(buildDdlCard())

    // Read-Only / Mock DOM Fallback (Preserves exact structure for read-only views & unit tests)
    const columnsTitle = document.createElement('div')
    columnsTitle.className = 'datanoa-section-title'
    columnsTitle.textContent = t('studio.inspector.columnsReadOnlyHeading')
    scrollBody.appendChild(columnsTitle)

    const colScrollWrap = document.createElement('div')
    colScrollWrap.className = 'datanoa-matrix-scroll'
    this.bindHorizontalWheel(colScrollWrap)

    const tableEl = document.createElement('table')
    tableEl.className = 'datanoa-matrix-table'

    const thead = createTableHeadSection([
      { label: '#', width: '40px' },
      { label: t('studio.inspector.colName') },
      { label: t('studio.inspector.colType') },
      { label: t('studio.inspector.colNativeType') },
      { label: t('studio.inspector.colNullable') },
      { label: t('studio.inspector.colDefaultValue') },
      { label: t('studio.inspector.colKey') },
      { label: t('studio.inspector.colExtra') },
    ])
    tableEl.appendChild(thead)

    const tbody = document.createElement('tbody')
    columns.forEach((col: ColumnInfo & { nativeType?: string }, idx: number) => {
      const tr = document.createElement('tr')
      const isPk = col.isPrimaryKey || primaryKey.includes(col.name)
      const displayType = col.type || 'TEXT'

      tr.appendChild(createTableDataCell(String(idx + 1), { color: 'var(--muted)' }))

      const nameTd = createTableDataCell(col.name, { fontWeight: '600' })
      if (isPk) {
        nameTd.appendChild(createTextNodeOrSpan(' '))
        nameTd.appendChild(createInlineNode('span', 'PK', 'datanoa-badge datanoa-badge-pk'))
      }
      tr.appendChild(nameTd)

      tr.appendChild(createTableDataCell(createInlineNode('code', displayType)))
      tr.appendChild(
        createTableDataCell(col.nativeType || displayType || '-', { color: 'var(--muted)' })
      )
      tr.appendChild(
        createTableDataCell(
          col.nullable !== false ? 'YES' : createInlineNode('strong', 'NO')
        )
      )

      const hasDefault = col.defaultValue !== null && col.defaultValue !== undefined
      tr.appendChild(
        createTableDataCell(
          hasDefault
            ? createInlineNode('code', String(col.defaultValue))
            : createInlineNode('em', 'NULL'),
          { color: hasDefault ? 'var(--text)' : 'var(--muted)' }
        )
      )
      tr.appendChild(createTableDataCell(isPk ? 'PRI' : ''))
      tr.appendChild(
        createTableDataCell(col.isAutoIncrement ? 'auto_increment' : '', {
          color: 'var(--muted)',
        })
      )
      tbody.appendChild(tr)
    })
    tableEl.appendChild(tbody)
    colScrollWrap.appendChild(tableEl)
    scrollBody.appendChild(colScrollWrap)

    if (foreignKeys.length > 0) {
      const fkTitle = document.createElement('div')
      fkTitle.className = 'datanoa-section-title'
      fkTitle.textContent = t('studio.inspector.fkHeadingCount', { count: foreignKeys.length })
      scrollBody.appendChild(fkTitle)

      const fkScrollWrap = document.createElement('div')
      fkScrollWrap.className = 'datanoa-matrix-scroll'
      this.bindHorizontalWheel(fkScrollWrap)

      const fkTable = document.createElement('table')
      fkTable.className = 'datanoa-matrix-table'
      fkTable.appendChild(
        createTableHeadSection([
          { label: t('studio.inspector.colConstraintName') },
          { label: t('studio.inspector.colColumn') },
          { label: t('studio.inspector.colRefTable') },
          { label: t('studio.inspector.colRefColumn') },
        ])
      )
      const fkTbody = document.createElement('tbody')
      for (const fk of foreignKeys) {
        const tr = document.createElement('tr')
        tr.appendChild(createTableDataCell(createInlineNode('code', fk.constraintName || '-')))
        tr.appendChild(createTableDataCell(createInlineNode('strong', fk.column)))
        tr.appendChild(
          createTableDataCell(
            createInlineNode('span', fk.referencedTable, 'datanoa-badge datanoa-badge-fk')
          )
        )
        tr.appendChild(createTableDataCell(createInlineNode('code', fk.referencedColumn)))
        fkTbody.appendChild(tr)
      }
      fkTable.appendChild(fkTbody)
      fkScrollWrap.appendChild(fkTable)
      scrollBody.appendChild(fkScrollWrap)
    }

    if (indexes.length > 0) {
      const idxTitle = document.createElement('div')
      idxTitle.className = 'datanoa-section-title'
      idxTitle.textContent = t('studio.inspector.idxHeadingCount', { count: indexes.length })
      scrollBody.appendChild(idxTitle)

      const idxScrollWrap = document.createElement('div')
      idxScrollWrap.className = 'datanoa-matrix-scroll'
      this.bindHorizontalWheel(idxScrollWrap)

      const idxTable = document.createElement('table')
      idxTable.className = 'datanoa-matrix-table'
      idxTable.appendChild(
        createTableHeadSection([
          { label: t('studio.inspector.colIndexName') },
          { label: t('studio.inspector.colColumns') },
          { label: t('studio.inspector.colUnique') },
          { label: t('studio.inspector.colPrimary') },
        ])
      )
      const idxTbody = document.createElement('tbody')
      for (const idx of indexes) {
        const tr = document.createElement('tr')
        tr.appendChild(createTableDataCell(createInlineNode('code', idx.name)))
        tr.appendChild(
          createTableDataCell(createInlineNode('strong', (idx.columns || []).join(', ')))
        )
        tr.appendChild(
          createTableDataCell(
            idx.isUnique
              ? createInlineNode('span', 'UNIQUE', 'datanoa-badge datanoa-badge-unique')
              : 'NO'
          )
        )
        tr.appendChild(
          createTableDataCell(
            idx.isPrimary
              ? createInlineNode('span', 'PRIMARY', 'datanoa-badge datanoa-badge-pk')
              : 'NO'
          )
        )
        idxTbody.appendChild(tr)
      }
      idxTable.appendChild(idxTbody)
      idxScrollWrap.appendChild(idxTable)
      scrollBody.appendChild(idxScrollWrap)
    }
    if (prevScrollTop > 0) {
      scrollBody.scrollTop = prevScrollTop
    }
  }

  private renderEditableColumnsSection(draft: TableStructureDraft, parentEl: HTMLElement): void {
    const section = document.createElement('div')
    section.className = 'datanoa-struct-section'

    const head = document.createElement('div')
    head.className = 'datanoa-struct-section-head'

    const title = document.createElement('div')
    title.className = 'datanoa-section-title'
    title.style.marginBottom = '0'
    title.textContent = t('studio.inspector.columnsHeadingCount', {
      count: draft.columns.filter((c) => c.status !== 'deleted').length,
    })
    head.appendChild(title)
    section.appendChild(head)

    const scrollWrap = document.createElement('div')
    scrollWrap.className = 'datanoa-matrix-scroll'
    this.bindHorizontalWheel(scrollWrap)

    const table = document.createElement('table')
    table.className = 'datanoa-matrix-table datanoa-struct-grid datanoa-struct-columns-table'

    const thead = createTableHeadSection([
      { label: '#', width: '36px' },
      { label: t('studio.inspector.colName'), minWidth: '160px' },
      { label: t('studio.inspector.colDataType'), minWidth: '140px' },
      { label: 'PK', width: '70px', textAlign: 'center' },
      { label: t('studio.inspector.colNullable'), width: '84px', textAlign: 'center' },
      { label: t('studio.inspector.colDefaultValue'), minWidth: '190px' },
      { label: t('studio.inspector.colState'), width: '110px' },
      { label: t('studio.inspector.colAction'), width: '96px', textAlign: 'right' },
    ])
    table.appendChild(thead)

    const tbody = document.createElement('tbody')

    draft.columns.forEach((col: DraftColumnItem, idx: number) => {
      const tr = document.createElement('tr')
      tr.classList.toggle('datanoa-struct-row-inserted', col.status === 'new')
      tr.classList.toggle('datanoa-struct-row-deleted', col.status === 'deleted')

      const isDeleted = col.status === 'deleted'

      // #
      const numTd = document.createElement('td')
      numTd.className = 'datanoa-struct-td-pad'
      numTd.style.color = 'var(--muted)'
      numTd.textContent = String(idx + 1)
      tr.appendChild(numTd)

      // State badge element created early so input listeners can update it in place
      const stateBadge = document.createElement('span')
      stateBadge.className = 'datanoa-badge'
      stateBadge.textContent = this.getColumnStateLabel(col)

      // Column Name (bound to stable col.id so renaming through another column's name never corrupts indexes/FKs)
      const nameTd = document.createElement('td')
      const nameInput = document.createElement('input')
      nameInput.type = 'text'
      nameInput.className = 'datanoa-struct-cell-input datanoa-col-name-input'
      nameInput.value = col.name
      nameInput.disabled = isDeleted
      nameInput.placeholder = 'column_name'
      nameInput.addEventListener('input', () => {
        col.name = nameInput.value
        this.syncColumnRenameInDraft(col.id, col.name)
        nameTd.classList.toggle(
          'datanoa-struct-cell-dirty',
          col.status === 'existing' && col.name.trim() !== (col.originalName ?? '').trim()
        )
        stateBadge.textContent = this.getColumnStateLabel(col)
        this.refreshStageControls()
      })
      nameTd.classList.toggle(
        'datanoa-struct-cell-dirty',
        col.status === 'existing' && col.name.trim() !== (col.originalName ?? '').trim()
      )
      nameTd.appendChild(nameInput)
      tr.appendChild(nameTd)

      // Data Type (in-DOM aligned combobox replacing broken iframe <datalist>)
      const typeTd = document.createElement('td')
      const { wrap: typeWrap } = this.createComboCellInput({
        value: col.dataType,
        items: getSuggestedColumnTypesForDialect(this.currentDialect),
        placeholder: t('studio.inspector.typePlaceholder'),
        className: 'datanoa-struct-cell-input datanoa-col-type-input',
        disabled: isDeleted,
        onChange: (nextVal) => {
          col.dataType = nextVal
          typeTd.classList.toggle(
            'datanoa-struct-cell-dirty',
            col.status === 'existing' &&
              col.dataType.trim().toUpperCase() !== (col.originalDataType ?? 'TEXT').trim().toUpperCase() // i18n-ignore: SQL default column type
          )
          stateBadge.textContent = this.getColumnStateLabel(col)
          this.refreshStageControls()
        },
      })
      typeTd.classList.toggle(
        'datanoa-struct-cell-dirty',
        col.status === 'existing' &&
          col.dataType.trim().toUpperCase() !== (col.originalDataType ?? 'TEXT').trim().toUpperCase() // i18n-ignore: SQL default column type
      )
      typeTd.appendChild(typeWrap)
      tr.appendChild(typeTd)

      // Primary Key checkbox
      const pkTd = document.createElement('td')
      pkTd.style.textAlign = 'center'
      const pkCb = document.createElement('input')
      pkCb.type = 'checkbox'
      pkCb.className = 'datanoa-struct-checkbox datanoa-col-pk-checkbox'
      pkCb.checked = col.isPrimaryKey
      pkCb.disabled = isDeleted

      // Nullable checkbox (declared before pkCb listener so toggling PK can update nullCb)
      const nullTd = document.createElement('td')
      nullTd.style.textAlign = 'center'
      const nullCb = document.createElement('input')
      nullCb.type = 'checkbox'
      nullCb.className = 'datanoa-struct-checkbox datanoa-col-nullable-checkbox'
      nullCb.checked = col.nullable
      nullCb.disabled = isDeleted || col.isPrimaryKey

      pkCb.addEventListener('change', () => {
        col.isPrimaryKey = Boolean(pkCb.checked)
        if (col.isPrimaryKey) {
          col.nullable = false
          nullCb.checked = false
        }
        nullCb.disabled = isDeleted || col.isPrimaryKey
        pkTd.classList.toggle(
          'datanoa-struct-cell-dirty',
          col.status === 'existing' && col.isPrimaryKey !== Boolean(col.originalIsPrimaryKey)
        )
        nullTd.classList.toggle(
          'datanoa-struct-cell-dirty',
          col.status === 'existing' && col.nullable !== Boolean(col.originalNullable)
        )
        stateBadge.textContent = this.getColumnStateLabel(col)
        this.refreshStageControls()
      })
      pkTd.classList.toggle(
        'datanoa-struct-cell-dirty',
        col.status === 'existing' && col.isPrimaryKey !== Boolean(col.originalIsPrimaryKey)
      )
      pkTd.appendChild(pkCb)
      tr.appendChild(pkTd)

      nullCb.addEventListener('change', () => {
        col.nullable = Boolean(nullCb.checked)
        nullTd.classList.toggle(
          'datanoa-struct-cell-dirty',
          col.status === 'existing' && col.nullable !== Boolean(col.originalNullable)
        )
        stateBadge.textContent = this.getColumnStateLabel(col)
        this.refreshStageControls()
      })
      nullTd.classList.toggle(
        'datanoa-struct-cell-dirty',
        col.status === 'existing' && col.nullable !== Boolean(col.originalNullable)
      )
      nullTd.appendChild(nullCb)
      tr.appendChild(nullTd)

      // Default Value input + 1-click clear button
      const defTd = document.createElement('td')
      const defWrap = document.createElement('div')
      defWrap.className = 'datanoa-struct-default-wrap'

      const defInput = document.createElement('input')
      defInput.type = 'text'
      defInput.className = 'datanoa-struct-cell-input datanoa-col-default-input'
      defInput.value = col.defaultValue
      defInput.disabled = isDeleted
      defInput.placeholder = col.nullable
        ? t('studio.inspector.nullDefaultOption')
        : t('studio.inspector.noDefault')

      const clearDefBtn = document.createElement('button')
      clearDefBtn.type = 'button'
      clearDefBtn.className = 'datanoa-clear-default-btn'
      clearDefBtn.textContent = '×'
      clearDefBtn.title = t('studio.inspector.clearDefaultTitle')
      clearDefBtn.style.display = col.defaultValue.length > 0 && !isDeleted ? 'inline-flex' : 'none'

      const syncDefaultDirty = () => {
        clearDefBtn.style.display =
          col.defaultValue.length > 0 && !isDeleted ? 'inline-flex' : 'none'
        defTd.classList.toggle(
          'datanoa-struct-cell-dirty',
          col.status === 'existing' &&
            col.defaultValue.trim() !== (col.originalDefaultValue ?? '').trim()
        )
        stateBadge.textContent = this.getColumnStateLabel(col)
        this.refreshStageControls()
      }

      defInput.addEventListener('input', () => {
        col.defaultValue = defInput.value
        syncDefaultDirty()
      })

      clearDefBtn.addEventListener('click', () => {
        col.defaultValue = ''
        defInput.value = ''
        syncDefaultDirty()
      })

      defWrap.appendChild(defInput)
      defWrap.appendChild(clearDefBtn)
      defTd.classList.toggle(
        'datanoa-struct-cell-dirty',
        col.status === 'existing' &&
          col.defaultValue.trim() !== (col.originalDefaultValue ?? '').trim()
      )
      defTd.appendChild(defWrap)
      tr.appendChild(defTd)

      // State badge cell
      const stateTd = document.createElement('td')
      stateTd.className = 'datanoa-struct-td-pad'
      stateTd.appendChild(stateBadge)
      tr.appendChild(stateTd)

      // Action (Drop / Undo / Remove new)
      const actionTd = document.createElement('td')
      actionTd.className = 'datanoa-struct-td-pad'
      actionTd.style.textAlign = 'right'
      const actionBtn = document.createElement('button')
      actionBtn.type = 'button'
      actionBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-col-drop-btn'
      if (col.status === 'new') {
        actionBtn.textContent = t('studio.inspector.removeAction')
        actionBtn.addEventListener('click', () => {
          const pos = draft.columns.indexOf(col)
          if (pos !== -1) draft.columns.splice(pos, 1)
          this.pruneDeletedColumnRefsInDraft(draft)
          this.render()
        })
      } else if (col.status === 'deleted') {
        actionBtn.textContent = t('studio.inspector.undoAction')
        actionBtn.addEventListener('click', () => {
          col.status = 'existing'
          this.render()
        })
      } else {
        actionBtn.textContent = t('studio.inspector.dropAction')
        actionBtn.addEventListener('click', () => {
          col.status = 'deleted'
          this.pruneDeletedColumnRefsInDraft(draft)
          this.render()
        })
      }
      actionTd.appendChild(actionBtn)
      tr.appendChild(actionTd)

      tbody.appendChild(tr)
    })

    table.appendChild(tbody)
    scrollWrap.appendChild(table)
    section.appendChild(scrollWrap)
    parentEl.appendChild(section)
  }

  private getColumnStateLabel(col: DraftColumnItem): string {
    if (col.status === 'new') return 'NEW' // i18n-ignore: compact SQL schema state badge
    if (col.status === 'deleted') return 'DROP' // i18n-ignore: compact SQL schema state badge
    if (isDraftColumnDirty(col)) return 'MODIFIED' // i18n-ignore: compact SQL schema state badge
    return col.isPrimaryKey ? 'PK' : 'OK' // i18n-ignore: compact SQL schema state badge
  }

  private renderEditableForeignKeysSection(draft: TableStructureDraft, parentEl: HTMLElement): void {
    const section = document.createElement('div')
    section.className = 'datanoa-struct-section'

    const head = document.createElement('div')
    head.className = 'datanoa-struct-section-head'

    const title = document.createElement('div')
    title.className = 'datanoa-section-title'
    title.style.marginBottom = '0'
    title.textContent = t('studio.inspector.fkHeadingCount', {
      count: draft.foreignKeys.filter((fk) => fk.status !== 'deleted').length,
    })
    head.appendChild(title)
    section.appendChild(head)

    const scrollWrap = document.createElement('div')
    scrollWrap.className = 'datanoa-matrix-scroll'
    this.bindHorizontalWheel(scrollWrap)

    const table = document.createElement('table')
    table.className = 'datanoa-matrix-table datanoa-struct-grid datanoa-struct-fks-table'
    table.appendChild(
      createTableHeadSection([
        { label: t('studio.inspector.colConstraintName'), minWidth: '150px' },
        { label: t('studio.inspector.colLocalCol'), minWidth: '140px' },
        { label: t('studio.inspector.colTargetTable'), minWidth: '150px' },
        { label: t('studio.inspector.colTargetCol'), minWidth: '130px' },
        { label: t('studio.inspector.colOnDelete'), minWidth: '130px' },
        { label: t('studio.inspector.colAction'), width: '96px', textAlign: 'right' },
      ])
    )

    const tbody = document.createElement('tbody')
    if (draft.foreignKeys.length === 0) {
      tbody.appendChild(
        createEmptyHintRow(
          6,
          t('studio.inspector.emptyFkPrefix'),
          t('studio.inspector.actionAddFk'),
          t('studio.inspector.emptyFkSuffix')
        )
      )
    } else {
      const activeCols = draft.columns.filter((c) => c.status !== 'deleted')

      draft.foreignKeys.forEach((fk: DraftForeignKeyItem) => {
        const tr = document.createElement('tr')
        tr.classList.toggle('datanoa-struct-row-inserted', fk.status === 'new')
        tr.classList.toggle('datanoa-struct-row-deleted', fk.status === 'deleted')

        if (fk.status === 'new') {
          const nameTd = document.createElement('td')
          const nameInput = document.createElement('input')
          nameInput.type = 'text'
          nameInput.className = 'datanoa-struct-cell-input datanoa-fk-name-input'
          nameInput.value = fk.constraintName || ''
          nameInput.placeholder = 'fk_name' // i18n-ignore: SQL identifier placeholder
          nameInput.addEventListener('input', () => {
            fk.constraintName = nameInput.value
            this.refreshStageControls()
          })
          nameTd.appendChild(nameInput)
          tr.appendChild(nameTd)

          const colTd = document.createElement('td')
          const colSelect = document.createElement('select')
          colSelect.className = 'datanoa-struct-cell-select datanoa-fk-col-select'
          const boundFkColId = this.fkColIdById.get(fk.id)
          for (const c of activeCols) {
            const opt = document.createElement('option')
            opt.value = c.name
            opt.textContent = c.name.trim() || t('studio.inspector.unnamedPlaceholder')
            opt.dataset.colId = c.id
            if (boundFkColId ? c.id === boundFkColId : c.name === fk.column) {
              opt.selected = true
            }
            colSelect.appendChild(opt)
          }
          colSelect.addEventListener('change', () => {
            const opts = Array.from(colSelect.querySelectorAll('option')).filter(
              (o): o is HTMLOptionElement => o instanceof HTMLOptionElement
            )
            const idxOpt =
              typeof colSelect.selectedIndex === 'number' && colSelect.selectedIndex >= 0
                ? opts[colSelect.selectedIndex]
                : undefined
            const matchedOpt =
              (idxOpt && idxOpt.value === colSelect.value ? idxOpt : undefined) ||
              opts.find((o) => o.value === colSelect.value)
            const nextColId =
              matchedOpt?.dataset.colId ||
              activeCols.find((c) => c.name === colSelect.value)?.id
            if (nextColId) {
              this.fkColIdById.set(fk.id, nextColId)
            } else {
              this.fkColIdById.delete(fk.id)
            }
            fk.column = colSelect.value
            this.refreshStageControls()
          })
          colTd.appendChild(colSelect)
          tr.appendChild(colTd)

          const refTableTd = document.createElement('td')
          const { wrap: refTableWrap } = this.createComboCellInput({
            value: fk.foreignTable,
            items: this.referenceTables,
            placeholder: t('studio.inspector.refTablePlaceholder'),
            className: 'datanoa-struct-cell-input datanoa-fk-target-table-input',
            onChange: (nextVal) => {
              fk.foreignTable = nextVal
              this.refreshStageControls()
            },
          })
          refTableTd.appendChild(refTableWrap)
          tr.appendChild(refTableTd)

          const refColTd = document.createElement('td')
          const refColInput = document.createElement('input')
          refColInput.type = 'text'
          refColInput.className = 'datanoa-struct-cell-input datanoa-fk-target-col-input'
          refColInput.value = fk.foreignColumn
          refColInput.placeholder = 'id' // i18n-ignore: SQL column placeholder
          refColInput.addEventListener('input', () => {
            fk.foreignColumn = refColInput.value
            this.refreshStageControls()
          })
          refColTd.appendChild(refColInput)
          tr.appendChild(refColTd)

          const onDelTd = document.createElement('td')
          const onDelSelect = document.createElement('select')
          onDelSelect.className = 'datanoa-struct-cell-select datanoa-fk-ondelete-select'
          for (const act of REFERENTIAL_ACTIONS) {
            const opt = document.createElement('option')
            opt.value = act
            opt.textContent = act
            if (act === fk.onDelete) opt.selected = true
            onDelSelect.appendChild(opt)
          }
          onDelSelect.addEventListener('change', () => {
            fk.onDelete = onDelSelect.value as ReferentialAction
            this.refreshStageControls()
          })
          onDelTd.appendChild(onDelSelect)
          tr.appendChild(onDelTd)

          const actionTd = document.createElement('td')
          actionTd.className = 'datanoa-struct-td-pad'
          actionTd.style.textAlign = 'right'
          const removeBtn = document.createElement('button')
          removeBtn.type = 'button'
          removeBtn.className = 'datanoa-btn datanoa-btn-sm'
          removeBtn.textContent = t('studio.inspector.removeAction')
          removeBtn.addEventListener('click', () => {
            const pos = draft.foreignKeys.indexOf(fk)
            if (pos !== -1) draft.foreignKeys.splice(pos, 1)
            this.fkColIdById.delete(fk.id)
            this.render()
          })
          actionTd.appendChild(removeBtn)
          tr.appendChild(actionTd)
        } else {
          tr.appendChild(
            createTableDataCell(createInlineNode('code', fk.constraintName || '-'), {
              className: 'datanoa-struct-td-pad',
            })
          )
          const fkColStrong = createInlineNode('strong', fk.column)
          fkColStrong.dataset.structFkCol = fk.id
          tr.appendChild(createTableDataCell(fkColStrong, { className: 'datanoa-struct-td-pad' }))
          tr.appendChild(
            createTableDataCell(
              createInlineNode('span', fk.foreignTable, 'datanoa-badge datanoa-badge-fk'),
              { className: 'datanoa-struct-td-pad' }
            )
          )
          tr.appendChild(
            createTableDataCell(createInlineNode('code', fk.foreignColumn), {
              className: 'datanoa-struct-td-pad',
            })
          )
          tr.appendChild(
            createTableDataCell(createInlineNode('code', fk.onDelete || 'NO ACTION'), {
              className: 'datanoa-struct-td-pad',
            })
          )
          const actionTd = document.createElement('td')
          actionTd.className = 'datanoa-struct-td-pad'
          actionTd.style.textAlign = 'right'
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'datanoa-btn datanoa-btn-sm datanoa-fk-drop-btn'
          btn.textContent =
            fk.status === 'deleted'
              ? t('studio.inspector.undoAction')
              : t('studio.inspector.dropAction')
          btn.addEventListener('click', () => {
            fk.status = fk.status === 'deleted' ? 'existing' : 'deleted'
            this.render()
          })
          actionTd.appendChild(btn)
          tr.appendChild(actionTd)
        }

        tbody.appendChild(tr)
      })
    }

    table.appendChild(tbody)
    scrollWrap.appendChild(table)
    section.appendChild(scrollWrap)
    parentEl.appendChild(section)
  }

  private renderEditableIndexesSection(draft: TableStructureDraft, parentEl: HTMLElement): void {
    const section = document.createElement('div')
    section.className = 'datanoa-struct-section'

    const head = document.createElement('div')
    head.className = 'datanoa-struct-section-head'

    const title = document.createElement('div')
    title.className = 'datanoa-section-title'
    title.style.marginBottom = '0'
    title.textContent = t('studio.inspector.idxKeysHeadingCount', {
      count: draft.indexes.filter((idx) => idx.status !== 'deleted').length,
    })
    head.appendChild(title)
    section.appendChild(head)

    const scrollWrap = document.createElement('div')
    scrollWrap.className = 'datanoa-matrix-scroll'
    this.bindHorizontalWheel(scrollWrap)

    const table = document.createElement('table')
    table.className = 'datanoa-matrix-table datanoa-struct-grid datanoa-struct-indexes-table'
    table.appendChild(
      createTableHeadSection([
        { label: t('studio.inspector.colIndexName'), minWidth: '180px' },
        { label: t('studio.inspector.colIndexedColumns'), minWidth: '240px' },
        { label: t('studio.inspector.colKind'), width: '130px' },
        { label: t('studio.inspector.colAction'), width: '96px', textAlign: 'right' },
      ])
    )

    const tbody = document.createElement('tbody')
    if (draft.indexes.length === 0) {
      tbody.appendChild(
        createEmptyHintRow(
          4,
          t('studio.inspector.emptyIdxPrefix'),
          t('studio.inspector.actionAddIdx'),
          t('studio.inspector.emptyIdxSuffix')
        )
      )
    } else {
      const activeCols = draft.columns.filter((c) => c.status !== 'deleted')

      draft.indexes.forEach((idx: DraftIndexItem) => {
        const tr = document.createElement('tr')
        tr.classList.toggle('datanoa-struct-row-inserted', idx.status === 'new')
        tr.classList.toggle('datanoa-struct-row-deleted', idx.status === 'deleted')

        if (idx.status === 'new') {
          const nameTd = document.createElement('td')
          const nameInput = document.createElement('input')
          nameInput.type = 'text'
          nameInput.className = 'datanoa-struct-cell-input datanoa-idx-name-input'
          nameInput.value = idx.name
          nameInput.placeholder = 'idx_table_col' // i18n-ignore: SQL identifier placeholder
          nameInput.addEventListener('input', () => {
            idx.name = nameInput.value
            this.refreshStageControls()
          })
          nameTd.appendChild(nameInput)
          tr.appendChild(nameTd)

          const colsTd = document.createElement('td')
          const pillsWrap = document.createElement('div')
          pillsWrap.className = 'datanoa-col-pills-wrap'
          let refs = this.indexColRefsById.get(idx.id)
          if (!refs) {
            refs = (idx.columns || []).map((colName) => {
              const matched = activeCols.find((c) => c.name === colName)
              return matched
                ? { colId: matched.id, fallbackName: colName }
                : { fallbackName: colName }
            })
            this.indexColRefsById.set(idx.id, refs)
          }
          const idxRefs = refs
          for (const col of activeCols) {
            const pill = document.createElement('button')
            pill.type = 'button'
            const isSelected = idxRefs.some((r) => r.colId === col.id)
            pill.className = `datanoa-col-pill${isSelected ? ' active' : ''}`
            pill.dataset.colId = col.id
            pill.textContent = col.name.trim() || t('studio.inspector.unnamedPlaceholder')
            pill.addEventListener('click', () => {
              const pos = idxRefs.findIndex((r) => r.colId === col.id)
              if (pos !== -1) {
                if (idxRefs.length > 1) idxRefs.splice(pos, 1)
              } else {
                idxRefs.push({ colId: col.id, fallbackName: col.name })
              }
              idx.columns = this.resolveIndexColumnNames(draft, idx)
              pill.classList.toggle('active', idxRefs.some((r) => r.colId === col.id))
              this.refreshStageControls()
            })
            pillsWrap.appendChild(pill)
          }
          colsTd.appendChild(pillsWrap)
          tr.appendChild(colsTd)

          const kindTd = document.createElement('td')
          const kindSelect = document.createElement('select')
          kindSelect.className = 'datanoa-struct-cell-select datanoa-idx-unique-select'
          const optIdx = document.createElement('option')
          optIdx.value = 'index'
          optIdx.textContent = 'INDEX' // i18n-ignore: SQL index keyword
          optIdx.selected = !idx.unique
          const optUniq = document.createElement('option')
          optUniq.value = 'unique'
          optUniq.textContent = 'UNIQUE KEY' // i18n-ignore: SQL index keyword
          optUniq.selected = idx.unique
          kindSelect.appendChild(optIdx)
          kindSelect.appendChild(optUniq)
          kindSelect.addEventListener('change', () => {
            idx.unique = kindSelect.value === 'unique'
            this.refreshStageControls()
          })
          kindTd.appendChild(kindSelect)
          tr.appendChild(kindTd)

          const actionTd = document.createElement('td')
          actionTd.className = 'datanoa-struct-td-pad'
          actionTd.style.textAlign = 'right'
          const removeBtn = document.createElement('button')
          removeBtn.type = 'button'
          removeBtn.className = 'datanoa-btn datanoa-btn-sm'
          removeBtn.textContent = t('studio.inspector.removeAction')
          removeBtn.addEventListener('click', () => {
            const pos = draft.indexes.indexOf(idx)
            if (pos !== -1) draft.indexes.splice(pos, 1)
            this.indexColRefsById.delete(idx.id)
            this.render()
          })
          actionTd.appendChild(removeBtn)
          tr.appendChild(actionTd)
        } else {
          tr.appendChild(
            createTableDataCell(createInlineNode('code', idx.name), {
              className: 'datanoa-struct-td-pad',
            })
          )
          const idxColsStrong = createInlineNode('strong', (idx.columns || []).join(', '))
          idxColsStrong.dataset.structIdxCols = idx.id
          tr.appendChild(
            createTableDataCell(idxColsStrong, { className: 'datanoa-struct-td-pad' })
          )
          const kindBadge = idx.isPrimary
            ? createInlineNode('span', 'PRIMARY', 'datanoa-badge datanoa-badge-pk') // i18n-ignore: SQL index keyword
            : idx.unique
              ? createInlineNode('span', 'UNIQUE', 'datanoa-badge datanoa-badge-unique') // i18n-ignore: SQL index keyword
              : createInlineNode('span', 'INDEX', 'datanoa-badge') // i18n-ignore: SQL index keyword
          tr.appendChild(createTableDataCell(kindBadge, { className: 'datanoa-struct-td-pad' }))
          const actionTd = document.createElement('td')
          actionTd.className = 'datanoa-struct-td-pad'
          actionTd.style.textAlign = 'right'
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'datanoa-btn datanoa-btn-sm datanoa-idx-drop-btn'
          const isUniqueAutoIndex =
            idx.origin === 'u' || (!idx.isPrimary && idx.unique && /^sqlite_autoindex_/i.test(idx.name))
          const isPkLocked = Boolean(
            idx.isPrimary ||
              idx.origin === 'pk' ||
              (/^sqlite_autoindex_/i.test(idx.name) && !isUniqueAutoIndex)
          )
          if (isPkLocked) {
            btn.textContent = t('studio.inspector.lockedBadge')
            btn.disabled = true
            btn.title = t('studio.inspector.lockedPrimaryTitle')
          } else {
            btn.textContent =
              idx.status === 'deleted'
                ? t('studio.inspector.undoAction')
                : t('studio.inspector.dropAction')
            btn.addEventListener('click', () => {
              idx.status = idx.status === 'deleted' ? 'existing' : 'deleted'
              this.render()
            })
          }
          actionTd.appendChild(btn)
          tr.appendChild(actionTd)
        }

        tbody.appendChild(tr)
      })
    }

    table.appendChild(tbody)
    scrollWrap.appendChild(table)
    section.appendChild(scrollWrap)
    parentEl.appendChild(section)
  }

  private readOnlyKindLabel(kind: SchemaObjectKind): string {
    const labels: Record<SchemaObjectKind, string> = {
      table: 'TABLE', // i18n-ignore: compact uppercase SQL object kind badge
      view: 'VIEW', // i18n-ignore: compact uppercase SQL object kind badge
      materialized_view: 'MAT VIEW', // i18n-ignore: compact uppercase SQL object kind badge
      function: 'FUNCTION', // i18n-ignore: compact uppercase SQL object kind badge
      procedure: 'PROCEDURE', // i18n-ignore: compact uppercase SQL object kind badge
      trigger: 'TRIGGER', // i18n-ignore: compact uppercase SQL object kind badge
      sequence: 'SEQUENCE', // i18n-ignore: compact uppercase SQL object kind badge
      type: 'TYPE', // i18n-ignore: compact uppercase SQL object kind badge
    }
    return labels[kind] || kind.toUpperCase()
  }

  private renderReadOnlyObjectDdl(): void {
    const obj = this.readOnlyObject
    if (!obj) return
    const ddlText = this.readOnlyObjectDdl

    const topZone = document.createElement('div')
    topZone.className = 'datanoa-inspector-top-zone'

    const headerEl = document.createElement('div')
    headerEl.className = 'datanoa-inspector-header'

    const titleEl = document.createElement('div')
    titleEl.className = 'datanoa-inspector-title-group'

    if (obj.schema) {
      const schemaSpan = document.createElement('span')
      schemaSpan.className = 'datanoa-badge datanoa-object-schema-badge'
      schemaSpan.textContent = obj.schema
      titleEl.appendChild(schemaSpan)
    }

    const nameSpan = document.createElement('span')
    nameSpan.className = 'datanoa-inspector-title'
    nameSpan.textContent = obj.name
    titleEl.appendChild(nameSpan)

    const kindBadge = document.createElement('span')
    kindBadge.className = `datanoa-badge datanoa-object-kind-badge datanoa-kind-${obj.kind}`
    kindBadge.textContent = this.readOnlyKindLabel(obj.kind)
    titleEl.appendChild(kindBadge)

    if (obj.detail) {
      const detailPill = document.createElement('span')
      detailPill.className = 'datanoa-badge datanoa-object-detail-pill'
      detailPill.title = obj.detail
      detailPill.textContent = obj.detail
      titleEl.appendChild(detailPill)
    }

    const headerRight = document.createElement('div')
    headerRight.className = 'datanoa-ddl-actions'

    const copyBtn = document.createElement('button')
    copyBtn.type = 'button'
    copyBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-copy-ddl-btn'
    copyBtn.textContent = t('studio.inspector.copyDdl')
    copyBtn.addEventListener?.('click', () => {
      void this.handleCopyButtonClick(copyBtn, ddlText, t('studio.inspector.copyDdl'), 1400)
    })
    headerRight.appendChild(copyBtn)

    if (this.onOpenDdlInConsole) {
      const openBtn = document.createElement('button')
      openBtn.type = 'button'
      openBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-open-ddl-console-btn'
      openBtn.textContent = t('studio.inspector.openInSqlConsole')
      openBtn.addEventListener?.('click', () => {
        this.onOpenDdlInConsole?.(ddlText)
      })
      headerRight.appendChild(openBtn)
    }

    headerEl.appendChild(titleEl)
    headerEl.appendChild(headerRight)
    topZone.appendChild(headerEl)
    this.container.appendChild(topZone)

    const scrollBody = document.createElement('div')
    scrollBody.className = 'datanoa-inspector-scroll-body'
    this.scrollBodyEl = scrollBody
    scrollBody.addEventListener?.('scroll', () => {
      this.closeComboPopover()
    })

    const ddlCard = document.createElement('div')
    ddlCard.className = 'datanoa-ddl-card datanoa-readonly-object-ddl-card'

    const ddlHeader = document.createElement('div')
    ddlHeader.className = 'datanoa-ddl-header'
    const ddlTitle = document.createElement('span')
    ddlTitle.textContent = t('studio.inspector.ddlDefinition')
    ddlHeader.appendChild(ddlTitle)

    const ddlPre = document.createElement('pre')
    ddlPre.className = 'datanoa-ddl-pre'
    const ddlCode = document.createElement('code')
    appendFormattedDdl(ddlCode, ddlText)
    ddlPre.appendChild(ddlCode)
    this.bindHorizontalWheel(ddlPre)

    ddlCard.appendChild(ddlHeader)
    ddlCard.appendChild(ddlPre)
    scrollBody.appendChild(ddlCard)
    this.container.appendChild(scrollBody)
  }

  public applyLocale(): void {
    this.render({ preserveConfirmModal: true })
  }

  public destroy(): void {
    this.migrationSeq += 1
    this.clearCopyResetTimers()
    this.clearWheelListeners()
    this.stopMigrationTimer()
    this.isMigrating = false
    this.closeConfirmModal(true)
    this.closeComboPopover()
    this.scrollBodyEl = null
    this.container.innerHTML = ''
    this.currentDetails = null
    this.readOnlyObject = null
    this.readOnlyObjectDdl = ''
    this.draft = null
    this.indexColRefsById.clear()
    this.fkColIdById.clear()
    this.errorMessage = null
    this.onRetryLoad = undefined
    this.stageUiRefs = {}
  }
}
