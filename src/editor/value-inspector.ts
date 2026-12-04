// src/editor/value-inspector.ts
// Collapsible Cell Value / JSON Inspector Drawer controller for Datanoa Studio.

import { formatJsonPreservingNumbers } from '../shared-grid-paste.js'
import { t, tp } from '../shared-i18n.js'
import { copyTextFallback, setButtonLoading, updateLoadingButtonOriginalLabel } from './db-icons.js'
import {
  coerceCellInputValue,
  type SelectedCellInfo,
  type VirtualDataGrid,
} from './grid.js'

export interface ValueInspectorHost {
  getInspectButton: () => HTMLButtonElement | null
  getDataGrid: () => VirtualDataGrid | null
  onOpenStateChange?: (isOpen: boolean) => void
  getActiveTarget: () => {
    connectionId: string | null
    table: string | null
    schema?: string
    page: number
    viewSeq: number
    isShowingSqlResult?: boolean
  }
  updateCell: (params: {
    primaryKeys: Record<string, unknown>
    column: string
    newValue: unknown
    originalValue: unknown
    rowIndex: number
  }) => Promise<{ ok: boolean }>
  reloadTableData: (connId: string, table: string, page: number) => Promise<void>
  updateStatus: (stateText: string) => void
}

const VALUE_INSPECTOR_STORAGE_KEY = 'datanoa.studioValueInspectorPx'
const DEFAULT_INSPECTOR_HEIGHT_PX = 220
const MIN_INSPECTOR_HEIGHT_PX = 140
const MAX_INSPECTOR_HEIGHT_RATIO = 0.75
const FALLBACK_MAX_INSPECTOR_HEIGHT_PX = 560
const INSPECTOR_KEY_STEP_PX = 24

export class ValueInspectorController {
  private readonly host: ValueInspectorHost
  private rootEl: HTMLDivElement | null = null
  private resizerEl: HTMLDivElement | null = null
  private titleEl: HTMLSpanElement | null = null
  private nullBadgeEl: HTMLSpanElement | null = null
  private statusEl: HTMLDivElement | null = null
  private textEl: HTMLTextAreaElement | null = null
  private applyBtn: HTMLButtonElement | null = null
  private nullBtn: HTMLButtonElement | null = null
  private prettyBtn: HTMLButtonElement | null = null
  private minifyBtn: HTMLButtonElement | null = null
  private copyBtn: HTMLButtonElement | null = null
  private closeBtn: HTMLButtonElement | null = null
  private selectedCell: SelectedCellInfo | null = null
  private openState = false
  private savingCell = false
  private saveSeq = 0
  private userModified = false
  private initialDisplayText = ''
  private heightPx = DEFAULT_INSPECTOR_HEIGHT_PX
  private resizeRafId: number | null = null
  private resizeDragCleanup: (() => void) | null = null
  private boundCleanups: Array<() => void> = []

  constructor(host: ValueInspectorHost) {
    this.host = host
    this.heightPx = this.readPersistedHeight()
  }

  private readPersistedHeight(): number {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(VALUE_INSPECTOR_STORAGE_KEY) : null
      const parsed = raw ? Number(raw) : Number.NaN
      return Number.isFinite(parsed) && parsed >= MIN_INSPECTOR_HEIGHT_PX
        ? Math.round(parsed)
        : DEFAULT_INSPECTOR_HEIGHT_PX
    } catch {
      return DEFAULT_INSPECTOR_HEIGHT_PX
    }
  }

  private persistHeight(px: number): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(VALUE_INSPECTOR_STORAGE_KEY, String(Math.round(px)))
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  private getMaxAllowedHeight(): number {
    const parentH = this.rootEl?.parentElement?.getBoundingClientRect?.().height
    return parentH && Number.isFinite(parentH) && parentH > 0
      ? Math.max(MIN_INSPECTOR_HEIGHT_PX, Math.floor(parentH * MAX_INSPECTOR_HEIGHT_RATIO))
      : FALLBACK_MAX_INSPECTOR_HEIGHT_PX
  }

  private clampHeight(px: number, cachedMaxAllowed?: number): number {
    const maxAllowed = cachedMaxAllowed ?? this.getMaxAllowedHeight()
    return Math.max(MIN_INSPECTOR_HEIGHT_PX, Math.min(maxAllowed, Math.round(px)))
  }

  private applyHeight(px: number, notifyGrid: boolean, cachedMaxAllowed?: number): void {
    const clamped = this.clampHeight(px, cachedMaxAllowed)
    this.heightPx = clamped
    if (this.rootEl) {
      this.rootEl.style.height = `${clamped}px`
    }
    this.resizerEl?.setAttribute('aria-valuenow', String(clamped))
    if (notifyGrid) {
      this.host.getDataGrid()?.handleViewportResize()
    }
  }

  private startResizeDrag(e: MouseEvent): void {
    if (e.button !== undefined && e.button !== 0) return
    if (!this.rootEl || typeof window === 'undefined') return
    e.preventDefault()
    this.resizeDragCleanup?.()

    const startY = e.clientY
    const parentEl = this.rootEl.parentElement
    const cachedMaxAllowed = this.getMaxAllowedHeight()
    const rectH = this.rootEl.getBoundingClientRect?.().height
    const startHeight = this.clampHeight(
      rectH && Number.isFinite(rectH) && rectH > 0 ? rectH : this.heightPx,
      cachedMaxAllowed
    )
    let pendingPx = startHeight
    let lastAppliedPx = -1
    let rafPending = false

    this.resizerEl?.classList.add('resizing')
    parentEl?.classList?.add?.('datanoa-split-resizing')
    this.host.getDataGrid()?.setViewportResizing?.(true)
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.cursor = 'row-resize'
      document.body.style.userSelect = 'none'
    }

    const applyPendingHeight = () => {
      rafPending = false
      this.resizeRafId = null
      if (pendingPx === lastAppliedPx) return
      lastAppliedPx = pendingPx
      this.applyHeight(pendingPx, typeof ResizeObserver !== 'function', cachedMaxAllowed)
    }

    const onMove = (moveEv: MouseEvent) => {
      if (moveEv.isTrusted && moveEv.buttons === 0) {
        onEnd()
        return
      }
      const nextPx = this.clampHeight(startHeight + (startY - moveEv.clientY), cachedMaxAllowed)
      if (nextPx === pendingPx) return
      pendingPx = nextPx
      if (typeof requestAnimationFrame === 'function') {
        if (!rafPending) {
          rafPending = true
          const id = requestAnimationFrame(applyPendingHeight)
          this.resizeRafId = rafPending ? id : null
        }
      } else {
        applyPendingHeight()
      }
    }

    const onKeyDown = (keyEv: KeyboardEvent) => {
      if (keyEv.key === 'Escape') {
        keyEv.preventDefault()
        cleanup()
      }
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onEnd)
      window.removeEventListener('blur', onEnd)
      window.removeEventListener('keydown', onKeyDown)
      rafPending = false
      if (this.resizeRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.resizeRafId)
        this.resizeRafId = null
      }
      this.resizerEl?.classList.remove('resizing')
      parentEl?.classList?.remove?.('datanoa-split-resizing')
      if (typeof document !== 'undefined' && document.body) {
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      this.host.getDataGrid()?.setViewportResizing?.(false)
      if (this.resizeDragCleanup === cleanup) {
        this.resizeDragCleanup = null
      }
    }

    const onEnd = () => {
      const hadPending = pendingPx !== lastAppliedPx
      cleanup()
      if (hadPending) {
        lastAppliedPx = pendingPx
        this.applyHeight(pendingPx, false, cachedMaxAllowed)
      }
      this.persistHeight(this.heightPx)
      this.host.getDataGrid()?.handleViewportResize()
    }

    this.resizeDragCleanup = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onEnd)
    window.addEventListener('blur', onEnd)
    window.addEventListener('keydown', onKeyDown)
  }

  private addListener<K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void
  ): void {
    el.addEventListener(type, handler)
    this.boundCleanups.push(() => el.removeEventListener(type, handler))
  }

  public buildElement(): HTMLDivElement {
    const root = document.createElement('div')
    root.className = 'datanoa-value-inspector'
    root.style.display = 'none'
    this.rootEl = root

    const resizer = document.createElement('div')
    resizer.className = 'datanoa-value-inspector-resizer'
    resizer.setAttribute('role', 'separator')
    resizer.setAttribute('aria-orientation', 'horizontal')
    resizer.setAttribute('aria-label', t('studio.valueInspector.resizerAria'))
    resizer.tabIndex = 0
    resizer.title = t('studio.valueInspector.resizerTitle')
    this.resizerEl = resizer
    this.addListener(resizer, 'mousedown', (e) => this.startResizeDrag(e))
    this.addListener(resizer, 'dblclick', () => {
      this.applyHeight(DEFAULT_INSPECTOR_HEIGHT_PX, true)
      this.persistHeight(this.heightPx)
    })
    this.addListener(resizer, 'keydown', (e) => {
      let next: number | null = null
      if (e.key === 'ArrowUp') next = this.heightPx + INSPECTOR_KEY_STEP_PX
      else if (e.key === 'ArrowDown') next = this.heightPx - INSPECTOR_KEY_STEP_PX
      else if (e.key === 'Home') next = MIN_INSPECTOR_HEIGHT_PX
      else if (e.key === 'End') next = FALLBACK_MAX_INSPECTOR_HEIGHT_PX
      if (next !== null) {
        e.preventDefault()
        this.applyHeight(next, true)
        this.persistHeight(this.heightPx)
      }
    })
    root.appendChild(resizer)

    const valHead = document.createElement('div')
    valHead.className = 'datanoa-drawer-head'
    const valTitleWrap = document.createElement('div')
    valTitleWrap.style.display = 'inline-flex'
    valTitleWrap.style.alignItems = 'center'
    valTitleWrap.style.gap = '6px'

    this.titleEl = document.createElement('span')
    this.titleEl.textContent = t('studio.valueInspector.title')
    this.nullBadgeEl = document.createElement('span')
    this.nullBadgeEl.className = 'datanoa-null-badge'
    this.nullBadgeEl.textContent = 'NULL' // i18n-ignore: SQL NULL literal badge
    this.nullBadgeEl.style.display = 'none'
    valTitleWrap.appendChild(this.titleEl)
    valTitleWrap.appendChild(this.nullBadgeEl)

    const valActions = document.createElement('div')
    valActions.className = 'datanoa-btn-group'

    const valPrettyBtn = document.createElement('button')
    valPrettyBtn.type = 'button'
    valPrettyBtn.className = 'datanoa-btn datanoa-btn-sm'
    valPrettyBtn.textContent = t('studio.valueInspector.formatJson')
    this.prettyBtn = valPrettyBtn
    this.addListener(valPrettyBtn, 'click', () => {
      if (!this.textEl) return
      try {
        this.textEl.value = formatJsonPreservingNumbers(this.textEl.value, 2)
        this.userModified = this.textEl.value !== this.initialDisplayText
        this.syncActionButtons()
        this.updateMeta(false)
      } catch {
        this.host.updateStatus(t('studio.valueInspector.notValidJson'))
      }
    })

    const valMinifyBtn = document.createElement('button')
    valMinifyBtn.type = 'button'
    valMinifyBtn.className = 'datanoa-btn datanoa-btn-sm'
    valMinifyBtn.textContent = t('studio.valueInspector.minifyJson')
    this.minifyBtn = valMinifyBtn
    this.addListener(valMinifyBtn, 'click', () => {
      if (!this.textEl) return
      try {
        this.textEl.value = formatJsonPreservingNumbers(this.textEl.value, 0)
        this.userModified = this.textEl.value !== this.initialDisplayText
        this.syncActionButtons()
        this.updateMeta(false)
      } catch {
        this.host.updateStatus(t('studio.valueInspector.notValidJson'))
      }
    })

    this.nullBtn = document.createElement('button')
    this.nullBtn.type = 'button'
    this.nullBtn.className = 'datanoa-btn datanoa-btn-sm'
    this.nullBtn.textContent = t('studio.valueInspector.setNull')
    this.addListener(this.nullBtn, 'click', () => {
      void this.applyValue(true)
    })

    this.applyBtn = document.createElement('button')
    this.applyBtn.type = 'button'
    this.applyBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary'
    this.applyBtn.textContent = t('common.apply')
    this.applyBtn.title = t('studio.valueInspector.applyTitle')
    this.addListener(this.applyBtn, 'click', () => {
      void this.applyValue(false)
    })

    const valCopyBtn = document.createElement('button')
    valCopyBtn.type = 'button'
    valCopyBtn.className = 'datanoa-btn datanoa-btn-sm'
    valCopyBtn.textContent = t('common.copy')
    this.copyBtn = valCopyBtn
    this.addListener(valCopyBtn, 'click', () => {
      if (!this.textEl) return
      void copyTextFallback(this.textEl.value, valCopyBtn).then((copied) => {
        if (copied) {
          this.host.updateStatus(t('studio.valueInspector.copiedToast'))
        }
      })
    })

    const valCloseBtn = document.createElement('button')
    valCloseBtn.type = 'button'
    valCloseBtn.className = 'datanoa-btn datanoa-btn-sm'
    valCloseBtn.textContent = t('common.close')
    this.closeBtn = valCloseBtn
    this.addListener(valCloseBtn, 'click', () => {
      this.close()
    })

    valActions.appendChild(valPrettyBtn)
    valActions.appendChild(valMinifyBtn)
    valActions.appendChild(this.nullBtn)
    valActions.appendChild(this.applyBtn)
    valActions.appendChild(valCopyBtn)
    valActions.appendChild(valCloseBtn)
    valHead.appendChild(valTitleWrap)
    valHead.appendChild(valActions)

    const valBody = document.createElement('div')
    valBody.className = 'datanoa-value-inspector-body'
    this.textEl = document.createElement('textarea')
    this.textEl.className = 'datanoa-value-textarea'
    this.textEl.spellcheck = false
    this.addListener(this.textEl, 'input', () => {
      this.userModified = true
      this.syncActionButtons()
      this.updateMeta(false)
    })
    this.addListener(this.textEl, 'keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        void this.applyValue(false)
      }
    })
    this.statusEl = document.createElement('div')
    this.statusEl.className = 'datanoa-json-status'
    valBody.appendChild(this.textEl)
    valBody.appendChild(this.statusEl)

    root.appendChild(valHead)
    root.appendChild(valBody)
    return root
  }

  private canApplyCurrentValue(): boolean {
    if (!this.selectedCell?.isEditable || this.savingCell) return false
    if (this.selectedCell.value === null || this.selectedCell.value === undefined) return true
    return this.userModified
  }

  private syncActionButtons(): void {
    const editable = Boolean(this.selectedCell?.isEditable)
    const canSetNull = editable && this.selectedCell?.isNullable !== false
    if (this.applyBtn) this.applyBtn.disabled = !this.canApplyCurrentValue()
    if (this.nullBtn) this.nullBtn.disabled = !canSetNull || this.savingCell
  }

  public getSelectedCell(): SelectedCellInfo | null {
    return this.selectedCell
  }

  public clearSelection(): void {
    this.saveSeq++
    this.selectedCell = null
    this.userModified = false
    this.initialDisplayText = ''
    const btn = this.host.getInspectButton()
    if (btn) btn.disabled = true
    this.close()
  }

  public open(info?: SelectedCellInfo): void {
    const target = info ?? this.selectedCell
    if (!target) return
    if (info && info !== this.selectedCell) {
      this.saveSeq++
    }
    this.selectedCell = target
    this.openState = true
    const btn = this.host.getInspectButton()
    if (btn) {
      btn.disabled = false
      btn.classList.add('active')
    }
    this.host.onOpenStateChange?.(true)
    this.render(target)
    this.textEl?.focus()
  }

  public close(): void {
    this.resizeDragCleanup?.()
    const wasOpen = this.openState
    this.openState = false
    if (this.rootEl) {
      this.rootEl.style.display = 'none'
    }
    this.host.getInspectButton()?.classList.remove('active')
    if (wasOpen) {
      this.host.onOpenStateChange?.(false)
      this.host.getDataGrid()?.handleViewportResize()
    }
  }

  public isOpen(): boolean {
    return this.openState
  }

  public toggle(): void {
    if (this.openState) {
      this.close()
      return
    }
    this.open()
  }

  public handleSelectionChanged(info: SelectedCellInfo | null): void {
    const prev = this.selectedCell
    const isSameCellWithUnsavedDraft = Boolean(
      this.openState &&
        this.userModified &&
        prev &&
        info &&
        prev.colIndex === info.colIndex &&
        prev.columnName === info.columnName &&
        prev.isEditable === info.isEditable &&
        prev.isDeleted === info.isDeleted &&
        Object.is(prev.value, info.value) &&
        (prev.rowIdentity !== undefined && info.rowIdentity !== undefined
          ? prev.rowIdentity === info.rowIdentity
          : prev.rowIndex === info.rowIndex)
    )
    this.selectedCell = info
    const btn = this.host.getInspectButton()
    if (btn) {
      btn.disabled = !info
      btn.classList.toggle('active', Boolean(info && this.openState))
    }
    if (isSameCellWithUnsavedDraft && info) {
      if (this.titleEl) {
        const typeLabel = info.columnType ? ` (${info.columnType})` : ''
        this.titleEl.textContent = t('studio.valueInspector.headerTitle', {
          column: info.columnName,
          typeLabel,
          rowNum: info.rowIndex + 1,
        })
      }
      return
    }
    this.saveSeq++
    if (!info) {
      this.close()
      return
    }
    if (!this.openState) return
    this.render(info)
  }

  private updateMeta(isNullValue: boolean): void {
    if (this.nullBadgeEl) {
      this.nullBadgeEl.style.display = isNullValue ? 'inline-flex' : 'none'
    }
    if (!this.statusEl || !this.textEl) return
    const text = this.textEl.value
    const chars = text.length
    const lines = text.length === 0 ? 1 : text.split('\n').length
    const trimmed = text.trim()

    let jsonNote = ''
    let statusClass = 'datanoa-json-status'
    if (isNullValue) {
      jsonNote = t('studio.valueInspector.nullStatus')
    } else if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        JSON.parse(trimmed)
        jsonNote = t('studio.valueInspector.validJson')
        statusClass = 'datanoa-json-status valid'
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : t('studio.valueInspector.invalidJson')
        jsonNote = t('studio.valueInspector.invalidJsonDetail', { message: msg })
        statusClass = 'datanoa-json-status invalid'
      }
    }
    this.statusEl.className = statusClass
    this.statusEl.textContent = jsonNote
      ? tp('studio.valueInspector.metricsWithJson', lines, { chars, jsonNote })
      : tp('studio.valueInspector.metrics', lines, { chars })
  }

  public applyLocale(): void {
    if (this.resizerEl) {
      this.resizerEl.setAttribute('aria-label', t('studio.valueInspector.resizerAria'))
      this.resizerEl.title = t('studio.valueInspector.resizerTitle')
    }
    if (this.prettyBtn) this.prettyBtn.textContent = t('studio.valueInspector.formatJson')
    if (this.minifyBtn) this.minifyBtn.textContent = t('studio.valueInspector.minifyJson')
    if (this.nullBtn) {
      const nullLabel = t('studio.valueInspector.setNull')
      if (!updateLoadingButtonOriginalLabel(this.nullBtn, nullLabel)) {
        this.nullBtn.textContent = nullLabel
      }
    }
    if (this.applyBtn) {
      const applyLabel = t('common.apply')
      if (!updateLoadingButtonOriginalLabel(this.applyBtn, applyLabel)) {
        this.applyBtn.textContent = applyLabel
      }
      this.applyBtn.title = t('studio.valueInspector.applyTitle')
    }
    if (this.copyBtn) this.copyBtn.textContent = t('common.copy')
    if (this.closeBtn) this.closeBtn.textContent = t('common.close')
    if (this.selectedCell) {
      const info = this.selectedCell
      const typeLabel = info.columnType ? ` (${info.columnType})` : ''
      if (this.titleEl) {
        this.titleEl.textContent = t('studio.valueInspector.headerTitle', {
          column: info.columnName,
          typeLabel,
          rowNum: info.rowIndex + 1,
        })
      }
      const isNullVal = info.value === null || info.value === undefined
      if (this.textEl && !this.userModified && isNullVal) {
        this.textEl.placeholder = t('studio.valueInspector.nullPlaceholder')
      }
      this.updateMeta(isNullVal && !this.userModified)
    } else if (this.titleEl) {
      this.titleEl.textContent = t('studio.valueInspector.title')
    }
  }

  private render(info: SelectedCellInfo): void {
    if (!this.rootEl || !this.titleEl || !this.textEl) return
    this.rootEl.style.display = 'flex'
    this.applyHeight(this.heightPx, false)
    const typeLabel = info.columnType ? ` (${info.columnType})` : ''
    this.titleEl.textContent = t('studio.valueInspector.headerTitle', {
      column: info.columnName,
      typeLabel,
      rowNum: info.rowIndex + 1,
    })

    const isNullVal = info.value === null || info.value === undefined
    let formattedText = ''
    if (isNullVal) {
      formattedText = ''
    } else if (typeof info.value === 'object') {
      try {
        formattedText = JSON.stringify(info.value, null, 2)
      } catch {
        formattedText = String(info.value)
      }
    } else if (typeof info.value === 'string') {
      const trimmed = info.value.trim()
      if (
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'))
      ) {
        try {
          formattedText = formatJsonPreservingNumbers(trimmed, 2)
        } catch {
          formattedText = info.value
        }
      } else {
        formattedText = info.value
      }
    } else {
      formattedText = String(info.value)
    }

    this.textEl.value = formattedText
    this.initialDisplayText = formattedText
    this.userModified = false
    this.textEl.placeholder = isNullVal ? t('studio.valueInspector.nullPlaceholder') : ''
    this.textEl.readOnly = !info.isEditable
    this.syncActionButtons()
    this.updateMeta(isNullVal)
  }

  private async applyValue(setNull: boolean): Promise<void> {
    const grid = this.host.getDataGrid()
    if (this.savingCell || !this.selectedCell || !grid || !this.textEl) return
    const info = this.selectedCell
    if (!info.isEditable) return
    if (setNull && info.isNullable === false) return
    if (!setNull && !this.canApplyCurrentValue()) return

    const nextValue: unknown = setNull
      ? null
      : coerceCellInputValue(
          this.textEl.value,
          info.value,
          info.columnType,
          info.isNullable !== false
        )
    if (nextValue === null && info.isNullable === false) {
      this.host.updateStatus(t('studio.grid.colNotNull', { column: info.columnName }))
      return
    }

    if (grid.isBatchMode() || grid.getStagedCount() > 0 || info.isInserted) {
      if (!grid.stageCellEdit(info.rowIndex, info.colIndex, nextValue)) {
        return
      }
      if (setNull) {
        this.textEl.value = ''
        this.textEl.placeholder = t('studio.valueInspector.nullPlaceholder')
      }
      this.selectedCell = { ...info, value: nextValue }
      this.initialDisplayText = setNull ? '' : this.textEl.value
      this.userModified = false
      this.syncActionButtons()
      this.updateMeta(setNull)
      this.host.updateStatus(
        setNull
          ? t('studio.valueInspector.stagedNull', { column: info.columnName })
          : t('studio.valueInspector.stagedEdit', { column: info.columnName })
      )
      return
    }

    const model = grid.getModel()
    const target = this.host.getActiveTarget()
    if (!model || !target.connectionId || !target.table) return

    const row = model.rows[info.rowIndex]
    if (!row || model.primaryKey.length === 0) return
    const primaryKeys: Record<string, unknown> = {}
    const rowRecord = !Array.isArray(row) && typeof row === 'object' ? (row as Record<string, unknown>) : null
    model.primaryKey.forEach((pk) => {
      const pkIdx = model.headers.indexOf(pk)
      const val = Array.isArray(row)
        ? row[pkIdx]
        : rowRecord && Object.prototype.hasOwnProperty.call(rowRecord, pk)
          ? rowRecord[pk]
          : undefined
      if (pk === '__proto__') {
        Object.defineProperty(primaryKeys, pk, {
          value: val,
          enumerable: true,
          writable: true,
          configurable: true,
        })
      } else {
        primaryKeys[pk] = val
      }
    })

    const mySaveSeq = ++this.saveSeq
    const submittedText = setNull ? '' : this.textEl.value
    this.savingCell = true
    const triggerBtn = setNull ? this.nullBtn : this.applyBtn
    if (this.applyBtn) this.applyBtn.disabled = true
    if (this.nullBtn) this.nullBtn.disabled = true
    setButtonLoading(triggerBtn, true, t('studio.valueInspector.saving'))

    try {
      const res = await this.host.updateCell({
        primaryKeys,
        column: info.columnName,
        newValue: nextValue,
        originalValue: info.value,
        rowIndex: info.rowIndex,
      })
      if (res.ok && mySaveSeq === this.saveSeq && this.selectedCell === info && this.textEl) {
        if (setNull) {
          this.textEl.value = ''
          this.textEl.placeholder = t('studio.valueInspector.nullPlaceholder')
        }
        this.selectedCell = { ...info, value: nextValue }
        this.initialDisplayText = submittedText
        this.userModified = false
        this.updateMeta(setNull)
      }
      const latest = this.host.getActiveTarget()
      if (
        res.ok &&
        !latest.isShowingSqlResult &&
        latest.connectionId === target.connectionId &&
        latest.table === target.table &&
        (latest.schema || '') === (target.schema || '') &&
        latest.viewSeq === target.viewSeq
      ) {
        await this.host.reloadTableData(target.connectionId, target.table, target.page)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      this.host.updateStatus(t('studio.valueInspector.updateFailed', { column: info.columnName, message: msg }))
    } finally {
      this.savingCell = false
      setButtonLoading(triggerBtn, false)
      this.syncActionButtons()
    }
  }

  public destroy(): void {
    this.resizeDragCleanup?.()
    this.resizeDragCleanup = null
    while (this.boundCleanups.length > 0) {
      this.boundCleanups.pop()?.()
    }
    this.rootEl = null
    this.resizerEl = null
    this.titleEl = null
    this.nullBadgeEl = null
    this.statusEl = null
    this.textEl = null
    this.applyBtn = null
    this.nullBtn = null
    this.selectedCell = null
    this.openState = false
    this.userModified = false
    this.initialDisplayText = ''
  }
}
