// src/editor/studio-sidebar.ts
// Schema Explorer sidebar rendering, horizontal topbar pills, SQL template builders,
// and object context menu for DatanoaStudioEditor.

import { quoteIdentForDialect } from '../drivers/common/sql-tools.js'
import type {
  ConnectionProfile,
  DatabaseDriverType,
  SchemaObject,
  SchemaObjectKind,
  StudioViewMode,
  TableDetails,
} from '../protocol.js'
import { copyTextFallback, createSvgElement } from './db-icons.js'
import { t } from '../shared-i18n.js'
import { isGridVisibleMode } from './result-set-controller.js'

export function getObjectKindShortLabel(kind: SchemaObjectKind): string {
  switch (kind) {
    case 'table':
      return 'TBL'
    case 'view':
      return 'VIEW'
    case 'materialized_view':
      return 'MAT VIEW'
    case 'function':
      return 'FN'
    case 'procedure':
      return 'PROC'
    case 'trigger':
      return 'TRIG'
    case 'sequence':
      return 'SEQ'
    case 'type':
      return 'TYPE'
  }
}

export function isTabularObjectKind(kind: SchemaObjectKind): boolean {
  return kind === 'table' || kind === 'view' || kind === 'materialized_view'
}

export function formatQualifiedSqlTable(item: SchemaObject, driver: DatabaseDriverType): string {
  const quotedName = quoteIdentForDialect(item.name, driver)
  if (
    item.schema &&
    item.schema !== 'main' &&
    driver !== 'sqlite' &&
    driver !== 'libsql' &&
    driver !== 'd1' &&
    driver !== 'redis' &&
    driver !== 'mongodb'
  ) {
    return `${quoteIdentForDialect(item.schema, driver)}.${quotedName}`
  }
  return quotedName
}

export function buildSelectPreviewSql(item: SchemaObject, driver: DatabaseDriverType): string {
  if (driver === 'mongodb') {
    return `db.getCollection(${JSON.stringify(item.name)}).find({}).limit(100);`
  }
  const tableRef = formatQualifiedSqlTable(item, driver)
  if (driver === 'mssql') {
    return `SELECT TOP 100 *\nFROM ${tableRef};`
  }
  if (driver === 'oracle') {
    return `SELECT *\nFROM ${tableRef}\nFETCH FIRST 100 ROWS ONLY;`
  }
  return `SELECT *\nFROM ${tableRef} LIMIT 100;`
}

function buildMongoSampleValue(type: string): unknown {
  if (/INT|NUMBER|DECIMAL|NUMERIC|DOUBLE|FLOAT|LONG/i.test(type)) return 0
  if (/BOOL/i.test(type)) return false
  if (/DATE|TIME/i.test(type)) return ''
  return ''
}

export function buildSqlTemplateForObject(
  item: SchemaObject,
  kind: 'select' | 'insert' | 'update',
  driver: DatabaseDriverType,
  columns: TableDetails['columns'],
  primaryKey: string[]
): string {
  if (driver === 'mongodb') {
    const colCall = `db.getCollection(${JSON.stringify(item.name)})`
    if (kind === 'select') {
      return `${colCall}.find({}).limit(100);`
    }
    const sampleDoc: Record<string, unknown> = {}
    const writableCols = columns.filter((c) => c.name !== '_id' && !c.isAutoIncrement)
    for (const c of writableCols.length > 0 ? writableCols : [{ name: 'name', type: 'String' }]) {
      sampleDoc[c.name] = buildMongoSampleValue(c.type)
    }
    if (kind === 'insert') {
      return `${colCall}.insertOne(${JSON.stringify(sampleDoc, null, 2)});`
    }
    return `${colCall}.updateOne({ _id: "" }, { $set: ${JSON.stringify(sampleDoc, null, 2)} });`
  }

  const tableRef = formatQualifiedSqlTable(item, driver)
  const colNames = columns.map((c) => c.name)

  if (kind === 'select') {
    const colList =
      colNames.length > 0
        ? colNames.map((name) => quoteIdentForDialect(name, driver)).join(', ')
        : '*'
    if (driver === 'mssql') {
      return `SELECT TOP 100 ${colList}\nFROM ${tableRef};`
    }
    if (driver === 'oracle') {
      return `SELECT ${colList}\nFROM ${tableRef}\nFETCH FIRST 100 ROWS ONLY;`
    }
    return `SELECT ${colList}\nFROM ${tableRef}\nLIMIT 100;`
  }

  if (kind === 'insert') {
    const editableCols = columns.filter((c) => !c.isAutoIncrement)
    const targetCols = editableCols.length > 0 ? editableCols : columns
    if (targetCols.length > 0) {
      const colsSql = targetCols.map((c) => quoteIdentForDialect(c.name, driver)).join(', ')
      const valsSql = targetCols
        .map((c) =>
          /INT|REAL|FLOAT|NUMERIC|DECIMAL/i.test(c.type)
            ? '0'
            : /BOOL/i.test(c.type)
              ? 'false'
              : "''"
        )
        .join(', ')
      return `INSERT INTO ${tableRef} (${colsSql})\nVALUES (${valsSql});`
    }
    return `INSERT INTO ${tableRef} ()\nVALUES ();`
  }

  const pkSet = new Set(primaryKey)
  const setCols = columns.filter((c) => !pkSet.has(c.name) && !c.isAutoIncrement)
  const effectiveSetCols = setCols.length > 0 ? setCols : columns
  const setSql =
    effectiveSetCols.length > 0
      ? effectiveSetCols
          .map((c) => {
            const val = /INT|REAL|FLOAT|NUMERIC|DECIMAL/i.test(c.type)
              ? '0'
              : /BOOL/i.test(c.type)
                ? 'false'
                : "''"
            return `${quoteIdentForDialect(c.name, driver)} = ${val}`
          })
          .join(',\n  ')
      : `${quoteIdentForDialect('column_name', driver)} = ''`
  const whereCols = primaryKey.length > 0 ? primaryKey : colNames.slice(0, 1)
  const whereSql =
    whereCols.length > 0
      ? whereCols.map((c) => `${quoteIdentForDialect(c, driver)} = ''`).join(' AND ')
      : '1 = 0'
  return `UPDATE ${tableRef}\nSET ${setSql}\nWHERE ${whereSql};`
}

export interface SidebarContextMenuCallbacks {
  clientX: number
  clientY: number
  item: SchemaObject
  driver: DatabaseDriverType
  isReadOnly: boolean
  activeViewMode: StudioViewMode
  closeMenus: () => void
  onSelectReadOnlyObject: (item: SchemaObject) => void
  onSelectSidebarObject: (item: SchemaObject) => void
  onSwitchMode: (mode: StudioViewMode) => void
  onUpdateStatus: (msg: string) => void
  onCopyObjectDdl: (item: SchemaObject) => void
  onOpenObjectDdlInConsole: (item: SchemaObject) => void
  onCountRows: (item: SchemaObject) => void
  onGenerateSql: (item: SchemaObject, kind: 'select' | 'insert' | 'update') => void
  onOpenImportModal: (item: SchemaObject) => void
  onOpenDangerModal: (action: 'truncate' | 'drop', item: SchemaObject) => void
}

const NON_TABULAR_KINDS: readonly SchemaObjectKind[] = [
  'function',
  'procedure',
  'trigger',
  'sequence',
  'type',
]

export function createSidebarContextMenu(opts: SidebarContextMenuCallbacks): HTMLDivElement {
  const {
    clientX,
    clientY,
    item,
    driver,
    isReadOnly,
    activeViewMode,
    closeMenus,
    onSelectReadOnlyObject,
    onSelectSidebarObject,
    onSwitchMode,
    onUpdateStatus,
    onCopyObjectDdl,
    onOpenObjectDdlInConsole,
    onCountRows,
    onGenerateSql,
    onOpenImportModal,
    onOpenDangerModal,
  } = opts

  const menu = document.createElement('div')
  menu.className = 'datanoa-context-menu'

  const addItem = (
    label: string,
    onClick: () => void,
    itemOpts?: { danger?: boolean; disabled?: boolean }
  ): void => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `datanoa-context-item${itemOpts?.danger ? ' danger' : ''}`
    btn.textContent = label
    if (itemOpts?.disabled) {
      btn.disabled = true
    }
    btn.addEventListener('click', () => {
      if (itemOpts?.disabled) return
      closeMenus()
      onClick()
    })
    menu.appendChild(btn)
  }

  const addSep = (): void => {
    const sep = document.createElement('div')
    sep.className = 'datanoa-context-sep'
    menu.appendChild(sep)
  }

  const placeMenu = (): HTMLDivElement => {
    document.body.appendChild(menu)
    const rect = menu.getBoundingClientRect()
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768
    const left = Math.max(6, Math.min(clientX, vw - rect.width - 8))
    const top = Math.max(6, Math.min(clientY, vh - rect.height - 8))
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
    return menu
  }

  const isRedis = driver === 'redis'
  const isMongo = driver === 'mongodb'

  if (NON_TABULAR_KINDS.includes(item.kind)) {
    addItem(t('studio.sidebar.ctxViewDdl'), () => onSelectReadOnlyObject(item))
    addItem(t('studio.sidebar.ctxCopyName'), () => {
      void copyTextFallback(item.name).then((copied) => {
        if (copied) {
          onUpdateStatus(t('studio.sidebar.copiedItemName', { name: item.name }))
        }
      })
    })
    addItem(t('studio.sidebar.ctxCopyDdl'), () => onCopyObjectDdl(item))
    addItem(t('studio.sidebar.ctxOpenDdlConsole'), () => onOpenObjectDdlInConsole(item))
    return placeMenu()
  }

  if (item.kind === 'materialized_view') {
    addItem(t('studio.sidebar.ctxOpenData'), () => {
      onSelectSidebarObject(item)
      if (!isGridVisibleMode(activeViewMode)) {
        onSwitchMode('split')
      }
    })
    addItem(t('studio.sidebar.ctxViewDdl'), () => onSelectReadOnlyObject(item))
    addItem(t('studio.sidebar.ctxCopyName'), () => {
      void copyTextFallback(item.name).then((copied) => {
        if (copied) {
          onUpdateStatus(t('studio.sidebar.copiedItemName', { name: item.name }))
        }
      })
    })
    addItem(t('studio.sidebar.ctxCopySelect'), () => {
      const selectSql = buildSelectPreviewSql(item, driver)
      void copyTextFallback(selectSql).then((copied) => {
        if (copied) {
          onUpdateStatus(t('studio.sidebar.copiedSelectSql', { sql: selectSql }))
        }
      })
    })
    return placeMenu()
  }

  addItem(t('studio.sidebar.ctxOpenData'), () => {
    onSelectSidebarObject(item)
    if (!isGridVisibleMode(activeViewMode)) {
      onSwitchMode('split')
    }
  })
  addItem(
    isMongo ? t('studio.sidebar.ctxCountDocs') : t('studio.sidebar.ctxCountRows'),
    () => onCountRows(item),
    { disabled: isRedis }
  )
  addSep()
  addItem(
    isMongo ? t('studio.sidebar.ctxGenFind') : t('studio.sidebar.ctxGenSelect'),
    () => onGenerateSql(item, 'select')
  )
  addItem(
    isMongo ? t('studio.sidebar.ctxGenInsert') : t('studio.sidebar.ctxGenInsertSql'),
    () => onGenerateSql(item, 'insert')
  )
  addItem(
    isMongo ? t('studio.sidebar.ctxGenUpdate') : t('studio.sidebar.ctxGenUpdateSql'),
    () => onGenerateSql(item, 'update')
  )
  addSep()
  addItem(
    isMongo ? t('studio.sidebar.ctxInspectIndexes') : t('studio.sidebar.ctxInspectDdl'),
    () => {
      onSelectSidebarObject(item)
      onSwitchMode('inspector')
    }
  )
  if (item.kind === 'table') {
    if (!isRedis && !isMongo) {
      addItem(t('studio.sidebar.ctxEditStructure'), () => {
        onSelectSidebarObject(item)
        onSwitchMode('inspector')
      })
    }
    if (!isRedis) {
      addItem(t('studio.sidebar.ctxImportFile'), () => onOpenImportModal(item), {
        disabled: isReadOnly,
      })
    }
  }
  addItem(
    isMongo ? t('studio.sidebar.ctxCopyCollectionName') : t('studio.sidebar.ctxCopyTableName'),
    () => {
      void copyTextFallback(item.name).then((copied) => {
        if (copied) {
          onUpdateStatus(t('studio.sidebar.copiedItemName', { name: item.name }))
        }
      })
    }
  )
  addItem(
    isMongo ? t('studio.sidebar.ctxCopyFind') : t('studio.sidebar.ctxCopySelect'),
    () => {
      const selectSql = buildSelectPreviewSql(item, driver)
      void copyTextFallback(selectSql).then((copied) => {
        if (copied) {
          onUpdateStatus(t('studio.sidebar.copiedSelectSql', { sql: selectSql }))
        }
      })
    },
    { disabled: isRedis }
  )

  if (!isRedis) {
    addSep()
    if (item.kind === 'table') {
      addItem(
        isMongo ? t('studio.sidebar.ctxTruncateCollection') : t('studio.sidebar.ctxTruncateTable'),
        () => onOpenDangerModal('truncate', item),
        {
          danger: true,
          disabled: isReadOnly,
        }
      )
    }
    addItem(
      isMongo
        ? t('studio.sidebar.ctxDropCollection')
        : item.kind === 'view'
          ? t('studio.sidebar.ctxDropView')
          : t('studio.sidebar.ctxDropTable'),
      () => onOpenDangerModal('drop', item),
      { danger: true, disabled: isReadOnly }
    )
  }

  return placeMenu()
}

export function renderStudioSidebarSkeleton(
  sidebarListEl: HTMLElement | null,
  topbarTrackEl: HTMLElement | null,
  topbarCountEl: HTMLElement | null
): void {
  if (sidebarListEl) {
    sidebarListEl.innerHTML = ''
    const skelWrap = document.createElement('div')
    skelWrap.className = 'datanoa-sidebar-skeleton'
    for (const w of [72, 58, 84, 64, 78, 52]) {
      const bar = document.createElement('div')
      bar.className = 'datanoa-skeleton-bar'
      bar.style.width = `${w}%`
      skelWrap.appendChild(bar)
    }
    sidebarListEl.appendChild(skelWrap)
  }
  if (topbarTrackEl) {
    topbarTrackEl.innerHTML = ''
    const topSkel = document.createElement('div')
    topSkel.className = 'datanoa-sidebar-skeleton'
    topSkel.style.flexDirection = 'row'
    topSkel.style.padding = '0 4px'
    for (let i = 0; i < 4; i++) {
      const bar = document.createElement('div')
      bar.className = 'datanoa-skeleton-bar'
      bar.style.width = `${64 + (i % 3) * 18}px`
      bar.style.height = '18px'
      topSkel.appendChild(bar)
    }
    topbarTrackEl.appendChild(topSkel)
  }
  if (topbarCountEl) {
    topbarCountEl.textContent = '...'
  }
}

export interface RenderTopbarObjectsOptions {
  filtered: SchemaObject[]
  totalCount: number
  totalTableCount?: number
  filterQuery: string
  sidebarCollapsed: boolean
  schemaError?: string | null
  activeConnection?: ConnectionProfile | null
  topbarCountEl: HTMLElement | null
  topbarAllBtn: HTMLButtonElement | null
  topbarTrackEl: HTMLElement | null
  isObjectActive: (name: string, schema: string | undefined, kind: SchemaObjectKind) => boolean
  onActivateObject: (item: SchemaObject) => void
  onOpenContextMenu: (clientX: number, clientY: number, item: SchemaObject) => void
  onScrollActiveIntoView: () => void
  onRetrySchema?: () => void
  onEditConnection?: (conn: ConnectionProfile) => void
}

export function renderStudioTopbarObjects(opts: RenderTopbarObjectsOptions): void {
  const {
    filtered,
    totalTableCount,
    filterQuery,
    sidebarCollapsed,
    schemaError,
    activeConnection,
    topbarCountEl,
    topbarAllBtn,
    topbarTrackEl,
    isObjectActive,
    onActivateObject,
    onOpenContextMenu,
    onScrollActiveIntoView,
    onRetrySchema,
    onEditConnection,
  } = opts

  const filteredTables = filtered.filter((item) => item.kind === 'table')
  const effectiveTotalTables =
    typeof totalTableCount === 'number' && Number.isFinite(totalTableCount)
      ? totalTableCount
      : filteredTables.length

  if (topbarCountEl) {
    topbarCountEl.textContent =
      filterQuery && filteredTables.length !== effectiveTotalTables
        ? `${filteredTables.length}/${effectiveTotalTables}`
        : String(effectiveTotalTables)
    topbarCountEl.classList.toggle('has-error', Boolean(schemaError))
    topbarCountEl.title = schemaError
      ? t('studio.topbar.schemaError', { message: schemaError })
      : t('studio.topbar.tablesShownTitle', { count: filteredTables.length })
  }
  if (topbarAllBtn) {
    topbarAllBtn.textContent = t('studio.topbar.allBtn', { count: filtered.length })
  }
  if (!topbarTrackEl) return
  topbarTrackEl.innerHTML = ''

  if (schemaError) {
    const errPill = document.createElement('button')
    errPill.type = 'button'
    errPill.className = 'datanoa-topbar-error-pill'
    errPill.title = activeConnection
      ? t('studio.topbar.schemaErrorConn', {
          name: activeConnection.name,
          message: schemaError,
        })
      : t('studio.topbar.schemaError', { message: schemaError })
    errPill.setAttribute('aria-label', errPill.title)
    errPill.textContent = t('studio.topbar.schemaErrorBtn')
    errPill.addEventListener('click', () => {
      if (onRetrySchema) {
        onRetrySchema()
      } else if (activeConnection && onEditConnection) {
        onEditConnection(activeConnection)
      }
    })
    topbarTrackEl.appendChild(errPill)
  }

  if (filteredTables.length === 0) {
    if (schemaError) return
    const empty = document.createElement('span')
    empty.className = 'datanoa-cell-null'
    empty.style.padding = '0 8px'
    empty.textContent = filterQuery
      ? t('studio.topbar.noTablesMatch', { query: filterQuery })
      : t('studio.topbar.noTables')
    topbarTrackEl.appendChild(empty)
    return
  }

  for (const item of filteredTables) {
    const pill = document.createElement('button')
    pill.type = 'button'
    const isActive = isObjectActive(item.name, item.schema, item.kind)
    pill.className = `datanoa-topbar-pill${isActive ? ' active' : ''}`
    if (pill.dataset) {
      pill.dataset.tableName = item.name
      pill.dataset.tableSchema = item.schema || ''
      pill.dataset.objectKind = item.kind
    }
    pill.title = `${item.schema ? `${item.schema}.` : ''}${item.name} (${getObjectKindShortLabel(item.kind)})`

    const nameSpan = document.createElement('span')
    nameSpan.textContent = item.name
    pill.appendChild(nameSpan)

    pill.addEventListener('click', () => onActivateObject(item))
    pill.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      onOpenContextMenu(e.clientX, e.clientY, item)
    })
    topbarTrackEl.appendChild(pill)
  }

  if (sidebarCollapsed) {
    onScrollActiveIntoView()
  }
}

export interface RenderTopbarObjectsPopoverOptions {
  popoverEl: HTMLElement
  objects: SchemaObject[]
  driver?: DatabaseDriverType
  initialFilterQuery?: string
  collapsedGroups: Set<SchemaObjectKind>
  isObjectActive: (name: string, schema: string | undefined, kind: SchemaObjectKind) => boolean
  onSelectObject: (item: SchemaObject) => void
  onOpenContextMenu?: (clientX: number, clientY: number, item: SchemaObject) => void
  onClose?: () => void
}

function createDoubleChevronSvg(expand: boolean): SVGElement {
  const svg = createSvgElement('svg', {
    width: '11',
    height: '11',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  svg.appendChild(
    createSvgElement('polyline', {
      points: expand ? '7 13 12 18 17 13' : '17 11 12 6 7 11',
    })
  )
  svg.appendChild(
    createSvgElement('polyline', {
      points: expand ? '7 6 12 11 17 6' : '17 18 12 13 7 18',
    })
  )
  return svg
}

export function renderStudioTopbarObjectsPopover(
  opts: RenderTopbarObjectsPopoverOptions
): { focusSearch: () => void } {
  const {
    popoverEl,
    objects,
    driver,
    initialFilterQuery = '',
    collapsedGroups,
    isObjectActive,
    onSelectObject,
    onOpenContextMenu,
    onClose,
  } = opts

  popoverEl.innerHTML = ''
  popoverEl.setAttribute('role', 'listbox')

  let localQuery = initialFilterQuery

  const head = document.createElement('div')
  head.className = 'datanoa-topbar-popover-head'

  const searchInp = document.createElement('input')
  searchInp.type = 'search'
  searchInp.className = 'datanoa-topbar-popover-search'
  searchInp.placeholder = t('studio.sidebar.filterObjectsAria')
  searchInp.value = localQuery

  const expandAllBtn = document.createElement('button')
  expandAllBtn.type = 'button'
  expandAllBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-topbar-expand-all-btn'
  expandAllBtn.title = t('studio.sidebar.expandAll')
  expandAllBtn.setAttribute('aria-label', t('studio.sidebar.expandAll'))
  expandAllBtn.appendChild(createDoubleChevronSvg(true))

  const collapseAllBtn = document.createElement('button')
  collapseAllBtn.type = 'button'
  collapseAllBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-topbar-collapse-all-btn'
  collapseAllBtn.title = t('studio.sidebar.collapseAll')
  collapseAllBtn.setAttribute('aria-label', t('studio.sidebar.collapseAll'))
  collapseAllBtn.appendChild(createDoubleChevronSvg(false))

  head.appendChild(searchInp)
  head.appendChild(expandAllBtn)
  head.appendChild(collapseAllBtn)

  const listEl = document.createElement('div')
  listEl.className = 'datanoa-topbar-popover-list'

  const getGroupedObjects = (q: string) => {
    const trimmed = q.trim().toLowerCase()
    return SCHEMA_OBJECT_GROUPS.map((group) => {
      const displayLabel = getSidebarObjectGroupLabel(group.kind, driver)
      const groupLabelMatches =
        !trimmed ||
        displayLabel.toLowerCase().includes(trimmed) ||
        group.label.toLowerCase().includes(trimmed) ||
        group.badge.toLowerCase().includes(trimmed)
      const items = objects
        .filter((item) => {
          if (item.kind !== group.kind) return false
          if (!trimmed || groupLabelMatches) return true
          const qualified = item.schema ? `${item.schema}.${item.name}` : item.name
          return qualified.toLowerCase().includes(trimmed)
        })
        .sort((a, b) => a.name.localeCompare(b.name))
      return { ...group, displayLabel, items }
    }).filter((group) => group.items.length > 0)
  }

  const renderGroups = (): void => {
    listEl.innerHTML = ''
    const q = localQuery.trim()
    const isFiltering = q.length > 0
    expandAllBtn.disabled = isFiltering
    collapseAllBtn.disabled = isFiltering
    expandAllBtn.title = isFiltering
      ? t('studio.sidebar.clearFilterExpand')
      : t('studio.sidebar.expandAll')
    collapseAllBtn.title = isFiltering
      ? t('studio.sidebar.clearFilterCollapse')
      : t('studio.sidebar.collapseAll')
    const nonEmptyGroups = getGroupedObjects(q)

    if (nonEmptyGroups.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-cell-null'
      empty.style.padding = '10px 8px'
      empty.style.textAlign = 'center'
      empty.textContent = q
        ? t('studio.sidebar.emptyMatch', { query: q })
        : t('studio.sidebar.emptyUnavailable')
      listEl.appendChild(empty)
      return
    }

    for (const group of nonEmptyGroups) {
      const groupWrap = document.createElement('div')
      groupWrap.className = 'datanoa-topbar-group'

      const isCollapsed = !q && collapsedGroups.has(group.kind)

      const headerBtn = document.createElement('button')
      headerBtn.type = 'button'
      headerBtn.className = 'datanoa-topbar-group-header'
      headerBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true')
      if (headerBtn.dataset) {
        headerBtn.dataset.groupKind = group.kind
      }
      headerBtn.title = q
        ? t('studio.sidebar.clearFilterCollapse')
        : isCollapsed
          ? t('studio.sidebar.expandGroupTitle', { group: group.displayLabel, count: group.items.length })
          : t('studio.sidebar.collapseGroupTitle', { group: group.displayLabel, count: group.items.length })

      const chev = document.createElement('span')
      chev.className = 'datanoa-topbar-group-chev'
      chev.textContent = isCollapsed ? '▸' : '▾'

      const labelSpan = document.createElement('span')
      labelSpan.className = 'datanoa-topbar-group-label'
      labelSpan.textContent = group.displayLabel

      const countSpan = document.createElement('span')
      countSpan.className = 'datanoa-topbar-group-count'
      countSpan.textContent = String(group.items.length)

      headerBtn.appendChild(chev)
      headerBtn.appendChild(labelSpan)
      headerBtn.appendChild(countSpan)
      headerBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (q) return
        if (collapsedGroups.has(group.kind)) {
          collapsedGroups.delete(group.kind)
        } else {
          collapsedGroups.add(group.kind)
        }
        renderGroups()
      })
      groupWrap.appendChild(headerBtn)

      if (!isCollapsed) {
        const itemsWrap = document.createElement('div')
        itemsWrap.className = 'datanoa-topbar-group-items'

        for (const item of group.items) {
          const btn = document.createElement('button')
          btn.type = 'button'
          const isActive = isObjectActive(item.name, item.schema, item.kind)
          btn.className = `datanoa-topbar-popover-item${isActive ? ' active' : ''}`
          const displayName = item.schema ? `${item.schema}.${item.name}` : item.name
          btn.title = `${displayName} (${group.label})`

          const nameSpan = document.createElement('span')
          nameSpan.className = 'datanoa-topbar-popover-item-name'
          nameSpan.textContent = displayName

          const kindSpan = document.createElement('span')
          kindSpan.className = `datanoa-topbar-pill-kind datanoa-object-kind-badge datanoa-kind-${item.kind}`
          kindSpan.textContent = group.badge

          btn.appendChild(nameSpan)
          btn.appendChild(kindSpan)
          btn.addEventListener('click', (e) => {
            e.stopPropagation()
            onSelectObject(item)
          })
          if (onOpenContextMenu) {
            btn.addEventListener('contextmenu', (e) => {
              e.preventDefault()
              e.stopPropagation()
              onOpenContextMenu(e.clientX, e.clientY, item)
            })
          }
          itemsWrap.appendChild(btn)
        }

        groupWrap.appendChild(itemsWrap)
      }

      listEl.appendChild(groupWrap)
    }
  }

  expandAllBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    collapsedGroups.clear()
    renderGroups()
  })

  collapseAllBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    for (const group of getGroupedObjects(localQuery)) {
      collapsedGroups.add(group.kind)
    }
    renderGroups()
  })

  searchInp.addEventListener('input', () => {
    localQuery = searchInp.value
    renderGroups()
  })

  searchInp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose?.()
    }
  })

  popoverEl.appendChild(head)
  popoverEl.appendChild(listEl)
  renderGroups()

  return {
    focusSearch: () => {
      searchInp.focus?.()
    },
  }
}

export interface RenderSidebarObjectsOptions {
  sidebarListEl: HTMLElement | null
  schemaObjects: SchemaObject[]
  schemaError?: string | null
  schemaStale?: boolean
  schemaStaleReason?: string
  schemaCachedAt?: number
  filterQuery: string
  activeConnectionId: string | null
  activeConnection: ConnectionProfile | undefined
  collapsedGroups: Set<SchemaObjectKind>
  isObjectActive: (name: string, schema: string | undefined, kind: SchemaObjectKind) => boolean
  onOpenConnectionModal: () => void
  onEditConnection?: (conn: ConnectionProfile) => void
  onRetrySchema?: () => void
  onOpenCreateTableModal: () => void
  onToggleGroup: (kind: SchemaObjectKind) => void
  onActivateObject: (item: SchemaObject) => void
  onOpenContextMenu: (clientX: number, clientY: number, item: SchemaObject) => void
}

export const SCHEMA_OBJECT_GROUPS: ReadonlyArray<{
  kind: SchemaObjectKind
  label: string
  badge: string
}> = [
  { kind: 'table', get label() { return t('studio.sidebar.groupTables') }, badge: 'TBL' },
  { kind: 'view', get label() { return t('studio.sidebar.groupViews') }, badge: 'VIEW' },
  { kind: 'materialized_view', get label() { return t('studio.sidebar.groupMaterializedViews') }, badge: 'MAT VIEW' },
  { kind: 'sequence', get label() { return t('studio.sidebar.groupSequences') }, badge: 'SEQ' },
  { kind: 'function', get label() { return t('studio.sidebar.groupFunctions') }, badge: 'FN' },
  { kind: 'procedure', get label() { return t('studio.sidebar.groupProcedures') }, badge: 'PROC' },
  { kind: 'trigger', get label() { return t('studio.sidebar.groupTriggers') }, badge: 'TRIG' },
  { kind: 'type', get label() { return t('studio.sidebar.groupTypes') }, badge: 'TYPE' },
]

export function getSidebarObjectGroupLabel(
  kind: SchemaObjectKind,
  driver?: DatabaseDriverType
): string {
  if (kind === 'table') {
    if (driver === 'mongodb') return t('studio.sidebar.groupCollections')
    if (driver === 'redis') return t('studio.sidebar.groupKeyspaces')
    return t('studio.sidebar.groupTables')
  }
  return SCHEMA_OBJECT_GROUPS.find((g) => g.kind === kind)?.label ?? kind
}

export function renderStudioSidebarList(
  opts: RenderSidebarObjectsOptions,
  filtered: SchemaObject[]
): void {
  const {
    sidebarListEl,
    schemaError,
    schemaStale,
    schemaStaleReason,
    filterQuery,
    activeConnectionId,
    activeConnection,
    collapsedGroups,
    isObjectActive,
    onOpenConnectionModal,
    onEditConnection,
    onRetrySchema,
    onOpenCreateTableModal,
    onToggleGroup,
    onActivateObject,
    onOpenContextMenu,
  } = opts
  if (!sidebarListEl) return
  sidebarListEl.innerHTML = ''

  if (!activeConnectionId) {
    const emptyConnWrap = document.createElement('div')
    emptyConnWrap.className = 'datanoa-sidebar-empty-cta'
    const emptyConnText = document.createElement('div')
    emptyConnText.className = 'datanoa-cell-null'
    emptyConnText.textContent = t('studio.sidebar.emptyNoConn')
    const connectBtn = document.createElement('button')
    connectBtn.type = 'button'
    connectBtn.className = 'datanoa-btn datanoa-btn-primary datanoa-btn-sm'
    connectBtn.textContent = t('studio.sidebar.connectDatabaseBtn')
    connectBtn.addEventListener('click', onOpenConnectionModal)
    emptyConnWrap.appendChild(emptyConnText)
    emptyConnWrap.appendChild(connectBtn)
    sidebarListEl.appendChild(emptyConnWrap)
    return
  }

  const nonEmptyGroups = SCHEMA_OBJECT_GROUPS.map((group) => ({
    kind: group.kind,
    label: group.label,
    badge: group.badge,
    items: filtered.filter((o) => o.kind === group.kind),
  })).filter((group) => group.items.length > 0)

  if (schemaError) {
    const errWrap = document.createElement('div')
    errWrap.className = 'datanoa-sidebar-error'
    if (!filterQuery) {
      errWrap.setAttribute('role', 'alert')
    }

    const errTitle = document.createElement('div')
    errTitle.className = 'datanoa-sidebar-error-title'
    errTitle.textContent = activeConnection
      ? t('studio.sidebar.schemaErrorConn', { name: activeConnection.name })
      : t('studio.sidebar.schemaErrorGeneric')

    const errMsg = document.createElement('div')
    errMsg.className = 'datanoa-sidebar-error-msg'
    errMsg.textContent = schemaError

    const errActions = document.createElement('div')
    errActions.className = 'datanoa-sidebar-error-actions'

    if (onRetrySchema) {
      const retryBtn = document.createElement('button')
      retryBtn.type = 'button'
      retryBtn.className = 'datanoa-btn datanoa-btn-sm'
      retryBtn.textContent = t('common.retry')
      retryBtn.addEventListener('click', onRetrySchema)
      errActions.appendChild(retryBtn)
    }
    if (activeConnection && onEditConnection) {
      const editBtn = document.createElement('button')
      editBtn.type = 'button'
      editBtn.className = 'datanoa-btn datanoa-btn-sm'
      editBtn.textContent = t('studio.banner.editConnection')
      editBtn.addEventListener('click', () => onEditConnection(activeConnection))
      errActions.appendChild(editBtn)
    }

    errWrap.appendChild(errTitle)
    errWrap.appendChild(errMsg)
    if (errActions.childNodes.length > 0) {
      errWrap.appendChild(errActions)
    }
    sidebarListEl.appendChild(errWrap)

    if (nonEmptyGroups.length === 0) {
      return
    }
  }

  if (schemaStale) {
    const staleBanner = document.createElement('div')
    staleBanner.className = 'datanoa-sidebar-stale-banner'
    staleBanner.style.display = 'flex'
    staleBanner.style.alignItems = 'center'
    staleBanner.style.justifyContent = 'space-between'
    staleBanner.style.gap = '6px'
    staleBanner.style.padding = '6px 10px'
    const badge = document.createElement('span')
    badge.className = 'datanoa-stale-badge'
    badge.textContent = t('studio.sidebar.cachedStale')
    if (schemaStaleReason) badge.title = schemaStaleReason
    staleBanner.appendChild(badge)
    if (onRetrySchema) {
      const retryBtn = document.createElement('button')
      retryBtn.type = 'button'
      retryBtn.className = 'datanoa-btn datanoa-btn-sm'
      retryBtn.dataset.sidebarRetryCatalog = 'true'
      retryBtn.textContent = t('common.retry')
      retryBtn.addEventListener('click', onRetrySchema)
      staleBanner.appendChild(retryBtn)
    }
    sidebarListEl.appendChild(staleBanner)
  }

  if (nonEmptyGroups.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'datanoa-cell-null'
    empty.style.padding = '12px'
    empty.textContent = filterQuery
      ? t('studio.sidebar.emptyMatch', { query: filterQuery })
      : t('studio.sidebar.emptyNoObjects')
    sidebarListEl.appendChild(empty)

    if (
      !filterQuery &&
      activeConnection &&
      !activeConnection.readOnly &&
      activeConnection.driver !== 'redis'
    ) {
      const ctaWrap = document.createElement('div')
      ctaWrap.style.padding = '0 12px 12px'
      const ctaBtn = document.createElement('button')
      ctaBtn.type = 'button'
      ctaBtn.className = 'datanoa-btn datanoa-btn-primary datanoa-btn-sm'
      ctaBtn.textContent =
        activeConnection.driver === 'mongodb'
          ? t('studio.sidebar.newCollectionBtn')
          : t('studio.sidebar.newTableBtn')
      ctaBtn.addEventListener('click', onOpenCreateTableModal)
      ctaWrap.appendChild(ctaBtn)
      sidebarListEl.appendChild(ctaWrap)
    }
    return
  }

  for (const group of nonEmptyGroups) {
    const groupWrap = document.createElement('div')
    groupWrap.className = 'datanoa-sidebar-group'

    const isCollapsed = !filterQuery && collapsedGroups.has(group.kind)

    const header = document.createElement('button')
    header.type = 'button'
    header.className = 'datanoa-sidebar-group-header'
    header.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true')
    if (filterQuery) {
      header.title = t('studio.sidebar.clearFilterCollapse')
    }

    const chevron = document.createElement('span')
    chevron.className = 'datanoa-sidebar-group-chevron'
    chevron.textContent = isCollapsed ? '▸' : '▾'

    const labelSpan = document.createElement('span')
    labelSpan.className = 'datanoa-sidebar-group-label'
    labelSpan.textContent = getSidebarObjectGroupLabel(group.kind, activeConnection?.driver)

    const countSpan = document.createElement('span')
    countSpan.className = 'datanoa-sidebar-group-count'
    countSpan.textContent = String(group.items.length)

    header.appendChild(chevron)
    header.appendChild(labelSpan)
    header.appendChild(countSpan)
    header.addEventListener('click', () => {
      if (filterQuery) return
      onToggleGroup(group.kind)
    })
    groupWrap.appendChild(header)

    if (!isCollapsed) {
      const itemsWrap = document.createElement('div')
      itemsWrap.className = 'datanoa-sidebar-group-items'
      for (const item of group.items) {
        const btn = document.createElement('button')
        btn.type = 'button'
        const isActive = isObjectActive(item.name, item.schema, item.kind)
        btn.className = `datanoa-sidebar-item${isActive ? ' active' : ''}`
        if (btn.dataset) {
          btn.dataset.tableName = item.name
          btn.dataset.tableSchema = item.schema || ''
          btn.dataset.objectKind = item.kind
        }
        btn.title = item.detail ? `${item.name} (${item.detail})` : item.name
        const nameSpan = document.createElement('span')
        nameSpan.className = 'datanoa-sidebar-item-name'
        nameSpan.textContent = item.name
        const kindSpan = document.createElement('span')
        kindSpan.className = `datanoa-sidebar-item-kind datanoa-object-kind-badge datanoa-kind-${item.kind}`
        kindSpan.textContent = group.badge
        btn.appendChild(nameSpan)
        btn.appendChild(kindSpan)
        btn.addEventListener('click', () => onActivateObject(item))
        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault()
          onOpenContextMenu(e.clientX, e.clientY, item)
        })
        itemsWrap.appendChild(btn)
      }
      groupWrap.appendChild(itemsWrap)
    }

    sidebarListEl.appendChild(groupWrap)
  }
}
