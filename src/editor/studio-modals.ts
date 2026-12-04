// src/editor/studio-modals.ts
// Fullscreen Studio Modals: Create Table, Danger Truncate/Drop, Command Palette & Keyboard Shortcuts
// (Feedback and File Import modals live in dedicated feedback-modal.ts and import-modal.ts modules)

import {
  buildCreateTableSql,
  buildDropTableSql,
  buildTruncateTableSql,
  type CreateTableColumnDraft,
} from '../drivers/common/sql-tools.js'
import type {
  ConnectionProfile,
  DatabaseDriverType,
  QueryResult,
  SchemaObject,
  SchemaObjectKind,
  StudioViewMode,
} from '../protocol.js'
import { fuzzyMatchScore, setButtonLoading } from './db-icons.js'
import { createStudioComboController, getSuggestedColumnTypesForDialect } from './schema-inspector.js'
import { DEFAULT_RPC_TIMEOUT_MS } from '../shared-constants.js'
import { getDriverCapabilities } from '../shared-driver-capabilities.js'
import { t } from '../shared-i18n.js'
import { bindCtrlWheelHorizontalScroll } from '../shared-wheel-scroll.js'

export {
  sanitizeDiagnosticErrorText,
  buildStudioDiagnosticSummary,
  openStudioFeedbackModal,
  openFeedbackModal,
  type StudioFeedbackModalContext,
} from './feedback-modal.js'

export {
  openStudioImportModal,
  openImportDataModal,
  type StudioImportDataModalContext,
} from './import-modal.js'

export interface StudioModalMountContext {
  mountModal: (
    modalEl: HTMLElement,
    canClose?: () => boolean,
    onDismiss?: () => void
  ) => HTMLDivElement | null
  closeModal: () => void
}

export interface StudioRpcModalContext extends StudioModalMountContext {
  updateStatus: (stateText: string, metricsText?: string) => void
  requestPlugin: <T = unknown>(
    method: string,
    payload?: Record<string, unknown>,
    options?: { timeoutMs?: number }
  ) => Promise<T>
}

export interface StudioTimedRpcModalContext extends StudioRpcModalContext {
  createElapsedTimer: (onTick: (elapsedText: string, elapsedMs: number) => void) => () => void
}

export interface StudioCreateTableModalContext extends StudioTimedRpcModalContext {
  activeConnection?: ConnectionProfile
  activeConnectionId: string | null
  activeSchema?: string
  onTableCreated: (connId: string, tableName: string, schema: string | undefined, sql: string) => Promise<void>
}

export interface StudioDangerTableModalContext extends StudioTimedRpcModalContext {
  activeConnection?: ConnectionProfile
  activeConnectionId: string | null
  showQueryBanner: (
    kind: 'success' | 'error',
    title: string,
    detail?: string,
    opts?: { onRetry?: () => void; showBackToTable?: boolean }
  ) => void
  onDangerActionSucceeded: (
    connId: string,
    action: 'truncate' | 'drop',
    item: SchemaObject,
    actionTitle: string,
    sql: string
  ) => Promise<void>
}

export interface StudioCommandPaletteContext extends StudioModalMountContext {
  schemaObjects: SchemaObject[]
  connections: ConnectionProfile[]
  activeConnection?: ConnectionProfile
  sidebarCollapsed: boolean
  selectSidebarObject: (item: SchemaObject) => void
  selectConnection: (connectionId: string) => void
  openConnectionModal: (editProfile?: ConnectionProfile) => void
  formatSqlInConsole: () => void
  openCreateTableModal: () => void
  openImportDataModal?: () => void
  openExportSchemaDdl?: () => void
  openDriverManagerModal?: () => void
  setSidebarCollapsed: (collapsed: boolean, persist?: boolean) => void
  switchMode: (mode: StudioViewMode) => void
  toggleQueryHistory: () => Promise<void>
  handleRefreshAction: () => Promise<void>
  openShortcutsModal: () => void
  openMcpSettingsModal?: () => void
  openLogsModal?: () => void
  openFeedbackModal: (initialKind?: 'bug' | 'feature') => void
  openLanguagePicker?: () => void
  openSavedQueriesModal?: () => void
  onThemeToggled?: (isLight: boolean) => void
}

export function openStudioCreateTableModal(ctx: StudioCreateTableModalContext): void {
  const conn = ctx.activeConnection
  const caps = conn
    ? getDriverCapabilities(conn.driver, { readOnly: Boolean(conn.readOnly) })
    : null
  if (!conn || !caps?.canCreateObject) {
    ctx.updateStatus(t('studio.createTable.cannotCreate'))
    return
  }
  const driver = conn.driver
  const isMongo = driver === 'mongodb'
  const comboCtrl = createStudioComboController()
  const suggestedColumnTypes = getSuggestedColumnTypesForDialect(driver)
  let isCreating = false

  const idType = driver === 'oracle' ? 'NUMBER(10)' : driver === 'mssql' ? 'INT' : 'INTEGER'
  const textType =
    driver === 'oracle' ? 'VARCHAR2(255)' : driver === 'mssql' ? 'NVARCHAR(255)' : 'TEXT'
  const columns: CreateTableColumnDraft[] = [
    {
      name: 'id',
      dataType: idType,
      nullable: false,
      defaultValue: '',
      isPrimaryKey: true,
      isAutoIncrement: true,
    },
    {
      name: 'name',
      dataType: textType,
      nullable: false,
      defaultValue: '',
      isPrimaryKey: false,
      isAutoIncrement: false,
    },
  ]

  const modal = document.createElement('div')
  modal.className = 'datanoa-create-table-modal'

  const head = document.createElement('div')
  head.className = 'datanoa-modal-head'
  const headTitle = document.createElement('span')
  headTitle.id = 'datanoa-create-table-modal-title'
  headTitle.textContent = isMongo
    ? t('studio.createTable.titleCollection')
    : t('studio.createTable.titleTable')
  modal.setAttribute('aria-labelledby', headTitle.id)
  const badge = document.createElement('span')
  badge.className = 'datanoa-badge datanoa-badge-pk'
  badge.textContent = driver.toUpperCase()
  head.appendChild(headTitle)
  head.appendChild(badge)

  const body = document.createElement('div')
  body.className = 'datanoa-modal-body'

  const execErrBox = document.createElement('div')
  execErrBox.className = 'datanoa-modal-box error'
  execErrBox.style.display = 'none'
  body.appendChild(execErrBox)

  const topFields = document.createElement('div')
  topFields.style.display = 'flex'
  topFields.style.gap = '8px'

  const tableNameInput = document.createElement('input')
  tableNameInput.type = 'text'
  tableNameInput.id = 'datanoa-create-table-name-input'
  tableNameInput.className = 'datanoa-filter-input'
  tableNameInput.placeholder = isMongo
    ? t('studio.createTable.collectionNamePlaceholder')
    : t('studio.createTable.tableNamePlaceholder')
  tableNameInput.setAttribute(
    'aria-label',
    isMongo ? t('studio.createTable.collectionNameAria') : t('studio.createTable.tableNameAria')
  )
  tableNameInput.value = isMongo ? 'new_collection' : 'new_table'
  tableNameInput.style.flex = '2'

  const schemaInput = document.createElement('input')
  schemaInput.type = 'text'
  schemaInput.id = 'datanoa-create-table-schema-input'
  schemaInput.className = 'datanoa-filter-input'
  schemaInput.placeholder = t('studio.createTable.schemaPlaceholder')
  schemaInput.setAttribute('aria-label', t('studio.createTable.schemaAria'))
  schemaInput.value =
    driver !== 'sqlite' && driver !== 'libsql' && driver !== 'd1' && !isMongo
      ? ctx.activeSchema || ''
      : ''
  schemaInput.style.flex = '1'
  if (driver === 'sqlite' || driver === 'libsql' || driver === 'd1' || isMongo) {
    schemaInput.style.display = 'none'
  }

  topFields.appendChild(tableNameInput)
  topFields.appendChild(schemaInput)
  body.appendChild(topFields)

  const colsHeader = document.createElement('div')
  colsHeader.style.display = isMongo ? 'none' : 'flex'
  colsHeader.style.justifyContent = 'space-between'
  colsHeader.style.alignItems = 'center'
  const colsTitle = document.createElement('strong')
  colsTitle.textContent = t('studio.createTable.columnsHeading')
  const addColBtn = document.createElement('button')
  addColBtn.type = 'button'
  addColBtn.className = 'datanoa-btn datanoa-btn-sm'
  addColBtn.textContent = t('studio.createTable.addColumn')
  colsHeader.appendChild(colsTitle)
  colsHeader.appendChild(addColBtn)
  body.appendChild(colsHeader)

  const colTableWrap = document.createElement('div')
  colTableWrap.className = 'datanoa-matrix-scroll'
  if (isMongo) {
    colTableWrap.style.display = 'none'
  }
  const colTable = document.createElement('table')
  colTable.className = 'datanoa-matrix-table datanoa-struct-grid'
  const colThead = document.createElement('thead')
  const colHeadRow = document.createElement('tr')
  for (const label of [
    t('studio.createTable.colName'),
    t('studio.createTable.colType'),
    t('studio.createTable.colPk'),
    t('studio.createTable.colAi'),
    t('studio.createTable.colNull'),
    t('studio.createTable.colDefault'),
    '',
  ]) {
    const th = document.createElement('th')
    th.textContent = label
    colHeadRow.appendChild(th)
  }
  colThead.appendChild(colHeadRow)
  colTable.appendChild(colThead)
  const colTbody = document.createElement('tbody')
  colTable.appendChild(colTbody)
  colTableWrap.appendChild(colTable)
  body.appendChild(colTableWrap)
  bindCtrlWheelHorizontalScroll(colTableWrap)

  const ddlLabel = document.createElement('div')
  ddlLabel.style.fontWeight = '600'
  ddlLabel.textContent = isMongo
    ? t('studio.createTable.commandPreview')
    : t('studio.createTable.livePreview')
  const ddlPre = document.createElement('pre')
  ddlPre.className = 'datanoa-modal-sql'
  body.appendChild(ddlLabel)
  body.appendChild(ddlPre)

  const actions = document.createElement('div')
  actions.className = 'datanoa-modal-actions'
  const cancelBtn = document.createElement('button')
  cancelBtn.type = 'button'
  cancelBtn.className = 'datanoa-btn datanoa-btn-sm'
  cancelBtn.textContent = t('common.cancel')
  const createBtn = document.createElement('button')
  createBtn.type = 'button'
  createBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary'
  createBtn.textContent = isMongo
    ? t('studio.createTable.createCollectionBtn')
    : t('studio.createTable.createTableBtn')
  actions.appendChild(cancelBtn)
  actions.appendChild(createBtn)

  let currentSql = ''
  const updatePreview = () => {
    try {
      if (isMongo) {
        const colName = tableNameInput.value.trim()
        if (!colName) {
          throw new Error(t('studio.createTable.collectionNameRequired'))
        }
        currentSql = `db.createCollection(${JSON.stringify(colName)});`
      } else {
        currentSql = buildCreateTableSql(
          {
            tableName: tableNameInput.value,
            schema: schemaInput.value.trim() || undefined,
            columns,
          },
          driver
        )
      }
      ddlPre.textContent = currentSql
      createBtn.disabled = isCreating || !currentSql
    } catch (err: unknown) {
      currentSql = ''
      const msg = err instanceof Error ? err.message : String(err)
      ddlPre.textContent = `-- ${msg}`
      createBtn.disabled = true
    }
  }

  const renderCols = () => {
    colTbody.innerHTML = ''
    columns.forEach((col, idx) => {
      const tr = document.createElement('tr')

      const tdName = document.createElement('td')
      const nameInp = document.createElement('input')
      nameInp.type = 'text'
      nameInp.className = 'datanoa-struct-cell-input'
      nameInp.value = col.name
      nameInp.placeholder = 'column_name'
      nameInp.setAttribute('aria-label', t('studio.createTable.nameAria', { index: idx + 1 }))
      nameInp.addEventListener('input', () => {
        col.name = nameInp.value
        updatePreview()
      })
      tdName.appendChild(nameInp)

      const tdType = document.createElement('td')
      const { wrap: typeWrap, input: typeInp } = comboCtrl.createInput({
        value: col.dataType,
        items: suggestedColumnTypes,
        className: 'datanoa-struct-cell-input',
        placeholder: t('studio.createTable.typePlaceholder'),
        onChange: (nextVal) => {
          col.dataType = nextVal
          updatePreview()
        },
      })
      typeInp.setAttribute('aria-label', t('studio.createTable.typeAria', { index: idx + 1 }))
      tdType.appendChild(typeWrap)

      const tdPk = document.createElement('td')
      const pkCb = document.createElement('input')
      pkCb.type = 'checkbox'
      pkCb.checked = Boolean(col.isPrimaryKey)
      pkCb.setAttribute('aria-label', t('studio.createTable.pkAria', { index: idx + 1 }))
      pkCb.addEventListener('change', () => {
        col.isPrimaryKey = pkCb.checked
        if (col.isPrimaryKey) col.nullable = false
        renderCols()
        updatePreview()
      })
      tdPk.appendChild(pkCb)

      const tdAi = document.createElement('td')
      const aiCb = document.createElement('input')
      aiCb.type = 'checkbox'
      aiCb.checked = Boolean(col.isAutoIncrement)
      aiCb.setAttribute('aria-label', t('studio.createTable.autoIncrementAria', { index: idx + 1 }))
      aiCb.addEventListener('change', () => {
        col.isAutoIncrement = aiCb.checked
        updatePreview()
      })
      tdAi.appendChild(aiCb)

      const tdNull = document.createElement('td')
      const nullCb = document.createElement('input')
      nullCb.type = 'checkbox'
      nullCb.checked = col.nullable !== false
      nullCb.disabled = Boolean(col.isPrimaryKey)
      nullCb.setAttribute('aria-label', t('studio.createTable.nullableAria', { index: idx + 1 }))
      nullCb.addEventListener('change', () => {
        col.nullable = nullCb.checked
        updatePreview()
      })
      tdNull.appendChild(nullCb)

      const tdDef = document.createElement('td')
      const defInp = document.createElement('input')
      defInp.type = 'text'
      defInp.className = 'datanoa-struct-cell-input'
      defInp.value = col.defaultValue || ''
      defInp.placeholder = t('studio.createTable.defaultPlaceholder')
      defInp.setAttribute('aria-label', t('studio.createTable.defaultAria', { index: idx + 1 }))
      defInp.addEventListener('input', () => {
        col.defaultValue = defInp.value
        updatePreview()
      })
      tdDef.appendChild(defInp)

      const tdAct = document.createElement('td')
      const rmBtn = document.createElement('button')
      rmBtn.type = 'button'
      rmBtn.className = 'datanoa-btn datanoa-btn-sm'
      rmBtn.textContent = '×'
      rmBtn.setAttribute('aria-label', t('studio.createTable.removeColTitle', { col: col.name || idx + 1 }))
      rmBtn.disabled = columns.length <= 1
      rmBtn.addEventListener('click', () => {
        if (columns.length <= 1) return
        columns.splice(idx, 1)
        renderCols()
        updatePreview()
      })
      tdAct.appendChild(rmBtn)

      tr.appendChild(tdName)
      tr.appendChild(tdType)
      tr.appendChild(tdPk)
      tr.appendChild(tdAi)
      tr.appendChild(tdNull)
      tr.appendChild(tdDef)
      tr.appendChild(tdAct)
      colTbody.appendChild(tr)
    })
  }

  addColBtn.addEventListener('click', () => {
    columns.push({
      name: `col_${columns.length + 1}`,
      dataType: 'TEXT',
      nullable: true,
      defaultValue: '',
      isPrimaryKey: false,
      isAutoIncrement: false,
    })
    comboCtrl.close()
    renderCols()
    updatePreview()
  })

  tableNameInput.addEventListener('input', updatePreview)
  schemaInput.addEventListener('input', updatePreview)
  cancelBtn.addEventListener('click', () => {
    if (!isCreating) {
      comboCtrl.close()
      ctx.closeModal()
    }
  })

  createBtn.addEventListener('click', () => {
    if (isCreating || !currentSql || !ctx.activeConnectionId) return
    const connId = ctx.activeConnectionId
    const targetName = tableNameInput.value.trim()
    const targetSchema = schemaInput.value.trim() || undefined
    isCreating = true
    execErrBox.style.display = 'none'
    cancelBtn.disabled = true
    addColBtn.disabled = true
    setButtonLoading(createBtn, true, t('studio.createTable.creatingStart'))
    const stopTimer = ctx.createElapsedTimer((elapsedText) => {
      setButtonLoading(createBtn, true, t('studio.createTable.creatingElapsed', { elapsed: elapsedText }))
    })

    void (async () => {
      let created = false
      try {
        await ctx.requestPlugin<QueryResult>(
          'query.run',
          {
            connectionId: connId,
            queryId: `create_tbl_${Date.now()}`,
            sql: currentSql,
          },
          { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
        )
        created = true
      } catch (err: unknown) {
        stopTimer()
        isCreating = false
        setButtonLoading(createBtn, false)
        cancelBtn.disabled = false
        addColBtn.disabled = false
        updatePreview()
        const msg = err instanceof Error ? err.message : String(err)
        execErrBox.textContent = t('studio.createTable.failed', { message: msg })
        execErrBox.style.display = 'block'
        return
      }
      if (created) {
        stopTimer()
        isCreating = false
        comboCtrl.close()
        ctx.closeModal()
        try {
          await ctx.onTableCreated(connId, targetName, targetSchema, currentSql)
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err)
          ctx.updateStatus(t('studio.createTable.refreshFailed', { message: msg }))
        }
      }
    })()
  })

  renderCols()
  updatePreview()

  modal.appendChild(head)
  modal.appendChild(body)
  modal.appendChild(actions)
  ctx.mountModal(modal, () => !isCreating, () => comboCtrl.close())
  tableNameInput.focus?.()
  tableNameInput.select?.()
}

export const openCreateTableModal = openStudioCreateTableModal

export function buildDangerTableCommand(
  action: 'truncate' | 'drop',
  item: SchemaObject,
  driver: DatabaseDriverType
): string {
  if (driver === 'mongodb') {
    const cleanName = String(item.name || '').trim()
    if (!cleanName) {
      throw new Error(t('studio.dangerTable.collectionNameRequired'))
    }
    const colCall = `db.getCollection(${JSON.stringify(cleanName)})`
    return action === 'truncate' ? `${colCall}.deleteMany({});` : `${colCall}.drop();`
  }
  return action === 'truncate'
    ? buildTruncateTableSql(item.name, driver, item.schema)
    : buildDropTableSql(item.name, item.kind, driver, item.schema)
}

export function openStudioDangerTableModal(
  ctx: StudioDangerTableModalContext,
  action: 'truncate' | 'drop',
  item: SchemaObject
): void {
  const conn = ctx.activeConnection
  const caps = conn
    ? getDriverCapabilities(conn.driver, {
        readOnly: Boolean(conn.readOnly),
        objectKind: item.kind,
      })
    : null
  const isAllowed = action === 'truncate' ? Boolean(caps?.canTruncate) : Boolean(caps?.canDrop)
  if (!conn || !isAllowed) {
    if (!conn || conn.readOnly || conn.driver === 'redis') {
      ctx.updateStatus(t('studio.dangerTable.readOnlyOrRedis'))
    } else {
      ctx.updateStatus(
        action === 'truncate'
          ? t('studio.cap.truncateUnsupported')
          : t('studio.cap.dropUnsupported')
      )
    }
    return
  }
  const driver = conn.driver
  const isMongo = driver === 'mongodb'
  let sql = ''
  try {
    sql = buildDangerTableCommand(action, item, driver)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    ctx.showQueryBanner('error', t('studio.dangerTable.unavailable'), msg)
    return
  }

  let isExecuting = false
  const objectLabel = isMongo
    ? t('studio.dangerTable.objCollection')
    : item.kind === 'view'
      ? t('studio.dangerTable.objView')
      : t('studio.dangerTable.objTable')
  const objectType = isMongo
    ? t('studio.dangerTable.objCollectionLower')
    : item.kind === 'view'
      ? t('studio.dangerTable.objViewLower')
      : t('studio.dangerTable.objTableLower')
  const actionTitle =
    action === 'truncate'
      ? t('studio.dangerTable.truncateTitle', { objectLabel, name: item.name })
      : t('studio.dangerTable.dropTitle', { objectLabel, name: item.name })

  const modal = document.createElement('div')
  modal.className = 'datanoa-danger-modal'

  const head = document.createElement('div')
  head.className = 'datanoa-modal-head'
  const titleEl = document.createElement('span')
  titleEl.id = 'datanoa-danger-table-modal-title'
  titleEl.textContent = actionTitle
  modal.setAttribute('aria-labelledby', titleEl.id)
  const badge = document.createElement('span')
  badge.className = 'datanoa-badge'
  badge.style.color = 'var(--danger)'
  badge.textContent =
    action === 'truncate'
      ? isMongo
        ? t('studio.dangerTable.badgeDeleteDocs')
        : t('studio.dangerTable.badgeDeleteRows')
      : t('studio.dangerTable.badgeDrop')
  head.appendChild(titleEl)
  head.appendChild(badge)

  const body = document.createElement('div')
  body.className = 'datanoa-modal-body'

  const normalizedTag = String(conn.colorTag || '').trim().toLowerCase()
  if (normalizedTag === 'prod' || normalizedTag === 'production') {
    const prodWarn = document.createElement('div')
    prodWarn.className = 'datanoa-modal-box error'
    prodWarn.textContent = t('studio.dangerTable.prodWarn')
    body.appendChild(prodWarn)
  }

  const desc = document.createElement('div')
  desc.textContent =
    action === 'truncate'
      ? isMongo
        ? t('studio.dangerTable.descTruncateDocs', { name: item.name, objectType })
        : t('studio.dangerTable.descTruncateRows', { name: item.name, objectType })
      : t('studio.dangerTable.descDrop', { objectType, name: item.name })
  body.appendChild(desc)

  const sqlPre = document.createElement('pre')
  sqlPre.className = 'datanoa-modal-sql'
  sqlPre.textContent = sql
  body.appendChild(sqlPre)

  const confirmInput = document.createElement('input')
  confirmInput.type = 'text'
  confirmInput.id = 'datanoa-danger-table-confirm-input'
  confirmInput.className = 'datanoa-filter-input'
  confirmInput.placeholder = t('studio.dangerTable.confirmPlaceholder', { name: item.name })
  confirmInput.setAttribute(
    'aria-label',
    t('studio.dangerTable.confirmAria', { objectType, name: item.name })
  )
  body.appendChild(confirmInput)

  const execErrBox = document.createElement('div')
  execErrBox.className = 'datanoa-modal-box error'
  execErrBox.style.display = 'none'
  body.appendChild(execErrBox)

  const actions = document.createElement('div')
  actions.className = 'datanoa-modal-actions'
  const cancelBtn = document.createElement('button')
  cancelBtn.type = 'button'
  cancelBtn.className = 'datanoa-btn datanoa-btn-sm'
  cancelBtn.textContent = t('common.cancel')
  const confirmBtn = document.createElement('button')
  confirmBtn.type = 'button'
  confirmBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-danger-solid'
  confirmBtn.textContent =
    action === 'truncate'
      ? t('studio.dangerTable.truncateBtn', { objectLabel })
      : t('studio.dangerTable.dropBtn', { objectLabel })
  confirmBtn.disabled = true
  actions.appendChild(cancelBtn)
  actions.appendChild(confirmBtn)

  confirmInput.addEventListener('input', () => {
    confirmBtn.disabled = isExecuting || confirmInput.value.trim() !== item.name
  })

  cancelBtn.addEventListener('click', () => {
    if (!isExecuting) ctx.closeModal()
  })

  confirmBtn.addEventListener('click', () => {
    if (isExecuting || confirmInput.value.trim() !== item.name || !ctx.activeConnectionId) return
    const connId = ctx.activeConnectionId
    isExecuting = true
    execErrBox.style.display = 'none'
    cancelBtn.disabled = true
    confirmInput.disabled = true
    setButtonLoading(confirmBtn, true, t('studio.dangerTable.executingStart'))
    const stopTimer = ctx.createElapsedTimer((elapsedText) => {
      setButtonLoading(confirmBtn, true, t('studio.dangerTable.executingElapsed', { elapsed: elapsedText }))
    })

    void (async () => {
      let executed = false
      try {
        await ctx.requestPlugin<QueryResult>(
          'query.run',
          {
            connectionId: connId,
            queryId: `${action}_${Date.now()}`,
            sql,
          },
          { timeoutMs: DEFAULT_RPC_TIMEOUT_MS }
        )
        executed = true
      } catch (err: unknown) {
        stopTimer()
        isExecuting = false
        setButtonLoading(confirmBtn, false)
        cancelBtn.disabled = false
        confirmInput.disabled = false
        confirmBtn.disabled = confirmInput.value.trim() !== item.name
        const msg = err instanceof Error ? err.message : String(err)
        execErrBox.textContent = t('studio.dangerTable.executionFailed', { message: msg })
        execErrBox.style.display = 'block'
        return
      }
      if (executed) {
        stopTimer()
        isExecuting = false
        ctx.closeModal()
        try {
          await ctx.onDangerActionSucceeded(connId, action, item, actionTitle, sql)
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err)
          ctx.updateStatus(t('studio.dangerTable.refreshFailed', { title: actionTitle, message: msg }))
        }
      }
    })()
  })

  modal.appendChild(head)
  modal.appendChild(body)
  modal.appendChild(actions)
  ctx.mountModal(modal, () => !isExecuting)
  confirmInput.focus?.()
}

export const openDangerTableModal = openStudioDangerTableModal

export function openStudioCommandPalette(ctx: StudioCommandPaletteContext): void {
  interface PaletteEntry {
    label: string
    category: string
    searchText: string
    run: () => void
  }

  const kindCategory: Record<SchemaObjectKind, string> = {
    table: t('studio.dangerTable.objTable'),
    view: t('studio.dangerTable.objView'),
    materialized_view: t('studio.sidebar.groupMaterializedViews'),
    function: t('studio.sidebar.groupFunctions'),
    procedure: t('studio.sidebar.groupProcedures'),
    trigger: t('studio.sidebar.groupTriggers'),
    sequence: t('studio.sidebar.groupSequences'),
    type: t('studio.sidebar.groupTypes'),
  }

  const commandCategory = t('studio.cmd.catCommand')
  const entries: PaletteEntry[] = []
  for (const obj of ctx.schemaObjects) {
    entries.push({
      label: obj.schema ? `${obj.schema}.${obj.name}` : obj.name,
      category: kindCategory[obj.kind] || t('studio.dangerTable.objTable'),
      searchText: `${obj.name} ${obj.schema || ''} ${obj.kind}`,
      run: () => {
        ctx.selectSidebarObject(obj)
      },
    })
  }
  for (const conn of ctx.connections) {
    const folderBadge = conn.folder ? ` [${conn.folder}]` : ''
    entries.push({
      label: `${conn.name} (${conn.driver})${folderBadge}`,
      category: t('studio.cmd.catConnection'),
      searchText: `${conn.name} ${conn.driver} connection ${conn.folder || ''} ${conn.workspaceScope || ''}`,
      run: () => {
        ctx.selectConnection(conn.id)
      },
    })
  }
  entries.push(
    {
      label: t('studio.cmd.newConn'),
      category: commandCategory,
      searchText: 'New Database Connection new add connect database connection server uri',
      run: () => ctx.openConnectionModal(),
    },
    {
      label: t('studio.cmd.formatSql'),
      category: commandCategory,
      searchText: 'Format SQL format sql prettify',
      run: () => ctx.formatSqlInConsole(),
    },
    {
      label: t('studio.cmd.newTable'),
      category: commandCategory,
      searchText: 'New Table new create table',
      run: () => ctx.openCreateTableModal(),
    },
    ...(ctx.openImportDataModal
      ? [
          {
            label: t('studio.cmd.importFile'),
            category: commandCategory,
            searchText: 'Import CSV JSON File import csv tsv json ndjson file upload load rows',
            run: () => ctx.openImportDataModal?.(),
          },
        ]
      : []),
    ...(ctx.openExportSchemaDdl
      ? [
          {
            label: t('studio.cmd.exportDdl'),
            category: commandCategory,
            searchText: 'Export Full Schema DDL export full schema ddl sql database dump backup',
            run: () => ctx.openExportSchemaDdl?.(),
          },
        ]
      : []),
    ...(ctx.openDriverManagerModal
      ? [
          {
            label: t('studio.cmd.driverManager'),
            category: commandCategory,
            searchText: 'Driver Manager BYOD Drivers driver manager byod install oracle mssql mongodb duckdb snowflake bigquery',
            run: () => ctx.openDriverManagerModal?.(),
          },
        ]
      : []),
    {
      label: t('studio.cmd.toggleSidebar'),
      category: commandCategory,
      searchText: 'Toggle Sidebar Horizontal Top Bar toggle sidebar topbar layout',
      run: () => ctx.setSidebarCollapsed(!ctx.sidebarCollapsed, true),
    },
    {
      label: t('studio.cmd.switchSplit'),
      category: commandCategory,
      searchText: 'Switch View Mode Split View view mode split',
      run: () => ctx.switchMode('split'),
    },
    {
      label: t('studio.cmd.switchGrid'),
      category: commandCategory,
      searchText: 'Switch View Mode Data Grid view mode data grid',
      run: () => ctx.switchMode('grid'),
    },
    {
      label: t('studio.cmd.switchSql'),
      category: commandCategory,
      searchText: 'Switch View Mode SQL Console view mode sql console',
      run: () => ctx.switchMode('sql'),
    },
    {
      label: t('studio.cmd.switchInspector'),
      category: commandCategory,
      searchText: 'Switch View Mode Schema Inspector view mode schema inspector structure',
      run: () => ctx.switchMode('inspector'),
    },
    {
      label: t('studio.cmd.switchEr'),
      category: commandCategory,
      searchText: 'Switch View Mode ER Diagram view mode er diagram entity relationship schema graph',
      run: () => ctx.switchMode('er'),
    },
    {
      label: t('studio.cmd.toggleHistory'),
      category: commandCategory,
      searchText: 'Toggle Query History query history drawer',
      run: () => {
        void ctx.toggleQueryHistory()
      },
    },
    ...(ctx.openSavedQueriesModal
      ? [
          {
            label: t('studio.cmd.savedQueries'),
            category: commandCategory,
            searchText: 'Saved Queries SQL Snippets saved queries snippets library sql bookmark insert load',
            run: () => ctx.openSavedQueriesModal?.(),
          },
        ]
      : []),
    {
      label: t('studio.cmd.refreshSchema'),
      category: commandCategory,
      searchText: 'Refresh Schema refresh reload schema',
      run: () => {
        void ctx.handleRefreshAction()
      },
    },
    {
      label: t('studio.cmd.shortcuts'),
      category: commandCategory,
      searchText: 'Keyboard Shortcuts keyboard shortcuts help cheatsheet',
      run: () => ctx.openShortcutsModal(),
    },
    ...(ctx.openMcpSettingsModal
      ? [
          {
            label: t('studio.palette.cmd.mcp'),
            category: commandCategory,
            searchText: `${t('studio.palette.cmd.mcpKeywords')} Local MCP Server Settings mcp server agent local tools token clients`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
            run: () => ctx.openMcpSettingsModal?.(),
          },
        ]
      : []),
    ...(ctx.openLogsModal
      ? [
          {
            label: t('studio.cmd.pluginLogs'),
            category: commandCategory,
            searchText: 'Plugin Logs logs console debug diagnostics worker error',
            run: () => ctx.openLogsModal?.(),
          },
        ]
      : []),
    {
      label: t('studio.cmd.toggleTheme'),
      category: commandCategory,
      searchText: 'Toggle Light Dark Theme toggle theme light dark appearance mode color scheme',
      run: () => {
        if (typeof document !== 'undefined') {
          const isLight = !document.documentElement.classList.contains('light')
          document.documentElement.classList.toggle('light', isLight)
          document.documentElement.classList.toggle('dark', !isLight)
          document.documentElement.dataset.themeOverride = isLight ? 'light' : 'dark'
          document.body?.classList.toggle('light', isLight)
          document.body?.classList.toggle('dark', !isLight)
          ctx.onThemeToggled?.(isLight)
        }
      },
    },
    {
      label: t('studio.cmd.reportFeedback'),
      category: commandCategory,
      searchText: 'Report Bug Request Feature report bug issue feedback feature request github',
      run: () => ctx.openFeedbackModal(),
    }
  )

  const paletteActiveConn = ctx.activeConnection
  if (paletteActiveConn) {
    entries.push({
      label: t('studio.cmd.editActiveConn'),
      category: commandCategory,
      searchText: 'Edit Active Connection edit configure connection server',
      run: () => ctx.openConnectionModal(paletteActiveConn),
    })
  }
  if (ctx.openLanguagePicker) {
    entries.push({
      label: t('common.language.switchCommand'),
      category: commandCategory,
      searchText: `${t('common.language.switchKeywords')} Switch UI Language locale translate i18n`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
      run: () => ctx.openLanguagePicker?.(),
    })
  }

  const modal = document.createElement('div')
  modal.className = 'datanoa-cmd-palette'
  modal.setAttribute('aria-label', t('studio.cmd.title'))

  const searchInp = document.createElement('input')
  searchInp.type = 'search'
  searchInp.id = 'datanoa-cmd-palette-search'
  searchInp.className = 'datanoa-cmd-palette-input datanoa-filter-input'
  searchInp.placeholder = t('studio.cmd.searchPlaceholder')
  searchInp.setAttribute('aria-label', t('studio.cmd.searchAria'))

  const listEl = document.createElement('div')
  listEl.className = 'datanoa-cmd-palette-list'

  let filtered: PaletteEntry[] = []
  let activeIdx = 0

  const renderMatches = (scrollActiveIntoView = false) => {
    const q = searchInp.value.trim()
    filtered = entries
      .map((e) => ({ entry: e, score: fuzzyMatchScore(q, `${e.label} ${e.category} ${e.searchText}`) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40)
      .map((x) => x.entry)

    if (activeIdx >= filtered.length) activeIdx = 0
    listEl.innerHTML = ''
    if (filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-cell-null'
      empty.style.padding = '10px'
      empty.textContent = t('studio.cmd.empty')
      listEl.appendChild(empty)
      return
    }

    filtered.forEach((item, idx) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `datanoa-cmd-palette-item${idx === activeIdx ? ' active' : ''}`
      const labelSpan = document.createElement('span')
      labelSpan.textContent = item.label
      const catSpan = document.createElement('span')
      catSpan.className = 'datanoa-badge'
      catSpan.textContent = item.category
      btn.appendChild(labelSpan)
      btn.appendChild(catSpan)
      btn.addEventListener('click', () => {
        ctx.closeModal()
        item.run()
      })
      listEl.appendChild(btn)
      if (scrollActiveIntoView && idx === activeIdx) {
        btn.scrollIntoView?.({ block: 'nearest' })
      }
    })
  }

  searchInp.addEventListener('input', () => {
    activeIdx = 0
    renderMatches(false)
  })

  searchInp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (filtered.length > 0) {
        activeIdx = (activeIdx + 1) % filtered.length
        renderMatches(true)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (filtered.length > 0) {
        activeIdx = (activeIdx - 1 + filtered.length) % filtered.length
        renderMatches(true)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const target = filtered[activeIdx]
      if (target) {
        ctx.closeModal()
        target.run()
      }
    }
  })

  renderMatches(false)
  modal.appendChild(searchInp)
  modal.appendChild(listEl)
  ctx.mountModal(modal)
  searchInp.focus?.()
}

export const openCommandPalette = openStudioCommandPalette

export function openStudioShortcutsModal(ctx: StudioModalMountContext): void {
  const modal = document.createElement('div')
  modal.className = 'datanoa-shortcuts-modal'

  const head = document.createElement('div')
  head.className = 'datanoa-modal-head'
  const titleEl = document.createElement('span')
  titleEl.id = 'datanoa-shortcuts-modal-title'
  titleEl.textContent = t('studio.shortcuts.title')
  modal.setAttribute('aria-labelledby', titleEl.id)
  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'datanoa-btn datanoa-btn-sm'
  closeBtn.textContent = t('common.close')
  closeBtn.addEventListener('click', () => ctx.closeModal())
  head.appendChild(titleEl)
  head.appendChild(closeBtn)

  const body = document.createElement('div')
  body.className = 'datanoa-modal-body'

  const groups: ReadonlyArray<{
    title: string
    items: ReadonlyArray<[string, string]>
  }> = [
    {
      title: t('studio.shortcuts.catSql'),
      items: [
        ['Ctrl+Enter / Cmd+Enter', t('studio.shortcuts.sqlExecStmt')],
        ['Ctrl+Shift+Enter', t('studio.shortcuts.sqlExecAll')],
        ['Ctrl+F / Ctrl+H', t('studio.shortcuts.sqlFind')],
        ['Ctrl+Shift+[ / ]', t('studio.shortcuts.sqlFold')],
        ['Shift+Alt+F', t('studio.shortcuts.sqlFormat')],
        ['Tab / Ctrl+Right', t('studio.shortcuts.sqlAcceptAi')],
        ['Ctrl+Alt+Right / Cmd+Alt+Right', t('studio.shortcuts.sqlAcceptLine')],
        ['Alt+\\', t('studio.shortcuts.sqlEditAi')],
      ],
    },
    {
      title: t('studio.shortcuts.catGrid'),
      items: [
        ['Arrow / Shift+Arrow', t('studio.shortcuts.gridNav')],
        ['Ctrl+A', t('studio.shortcuts.gridSelectAll')],
        ['Ctrl+C / Ctrl+V', t('studio.shortcuts.gridCopyPaste')],
        ['Ctrl+Shift+V', t('studio.shortcuts.gridAcceptPaste')],
        ['Enter / F2', t('studio.shortcuts.gridEdit')],
        ['Delete / Backspace', t('studio.shortcuts.gridSetNull')],
        ['Ctrl+F', t('studio.shortcuts.gridFind')],
        ['Ctrl+S', t('studio.shortcuts.gridSubmit')],
        [t('studio.shortcuts.keyPan'), t('studio.shortcuts.gridPan')],
        [t('studio.shortcuts.keyFkCell'), t('studio.shortcuts.gridFkJump')],
      ],
    },
    {
      title: t('studio.shortcuts.catNav'),
      items: [
        ['Ctrl+K / Ctrl+P', t('studio.shortcuts.navCmdPalette')],
        ['Ctrl+/', t('studio.shortcuts.navShortcuts')],
        ['Escape', t('studio.shortcuts.navEsc')],
      ],
    },
  ]

  for (const grp of groups) {
    const box = document.createElement('div')
    box.className = 'datanoa-modal-box'
    const grpTitle = document.createElement('strong')
    grpTitle.textContent = grp.title
    box.appendChild(grpTitle)

    const list = document.createElement('div')
    list.style.display = 'grid'
    list.style.gridTemplateColumns = '190px 1fr'
    list.style.gap = '4px 12px'
    list.style.marginTop = '6px'

    for (const [keys, desc] of grp.items) {
      const kbd = document.createElement('kbd')
      kbd.textContent = keys
      const descSpan = document.createElement('span')
      descSpan.style.color = 'var(--muted)'
      descSpan.textContent = desc
      list.appendChild(kbd)
      list.appendChild(descSpan)
    }
    box.appendChild(list)
    body.appendChild(box)
  }

  modal.appendChild(head)
  modal.appendChild(body)
  ctx.mountModal(modal)
}

export const openShortcutsModal = openStudioShortcutsModal