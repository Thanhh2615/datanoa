// src/editor/studio-sidebar.ts
// Schema Explorer sidebar rendering, horizontal topbar pills, SQL template builders,
// and object context menu for DatanoaStudioEditor.

import {
  buildDialectQueryTemplate,
  buildDialectSelectPreview,
  buildDialectTableRef,
} from '../shared-sql-core.js'
import { getDriverCapabilities } from '../shared-driver-capabilities.js'
import type {
  ConnectionProfile,
  DatabaseDriverType,
  SchemaObject,
  SchemaObjectKind,
  StudioViewMode,
  TableDetails,
} from '../protocol.js'
import { copyTextFallback, createSvgElement } from './db-icons.js'
import { formatNumber, t, tp } from '../shared-i18n.js'
import { resolveColumnTypeBadge } from '../shared-table-display.js'
import { isGridVisibleMode } from './result-set-controller.js'

function normalizeStudioSchema(
  schema: string | undefined,
  driver: DatabaseDriverType
): string | undefined {
  if (
    !schema ||
    schema === 'main' ||
    driver === 'sqlite' ||
    driver === 'libsql' ||
    driver === 'd1'
  ) {
    return undefined
  }
  return schema
}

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
  return buildDialectTableRef(driver, normalizeStudioSchema(item.schema, driver), item.name)
}

export function buildSelectPreviewSql(item: SchemaObject, driver: DatabaseDriverType): string {
  return buildDialectSelectPreview(
    driver,
    normalizeStudioSchema(item.schema, driver),
    item.name,
    100
  )
}

export function buildSqlTemplateForObject(
  item: SchemaObject,
  kind: 'select' | 'insert' | 'update',
  driver: DatabaseDriverType,
  columns: TableDetails['columns'],
  primaryKey: string[]
): string {
  return buildDialectQueryTemplate(
    kind,
    driver,
    normalizeStudioSchema(item.schema, driver),
    item.name,
    columns,
    primaryKey
  )
}

export interface ContextMenuItem {
  label: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  title?: string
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
    itemOpts?: { danger?: boolean; disabled?: boolean; title?: string }
  ): void => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `datanoa-context-item${itemOpts?.danger ? ' danger' : ''}`
    btn.textContent = label
    if (itemOpts?.disabled) {
      btn.disabled = true
      btn.setAttribute('aria-disabled', 'true')
    }
    if (itemOpts?.title) {
      btn.title = itemOpts.title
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

  const effectiveDriver = driver || 'sqlite'
  const isRedis = effectiveDriver === 'redis'
  const isMongo = effectiveDriver === 'mongodb'
  const caps = getDriverCapabilities(effectiveDriver, {
    readOnly: isReadOnly,
    objectKind: item.kind,
  })
  const roTip = t('studio.cap.readOnlyConnection')
  const writeQueryTip = !caps.canGenerateWriteQuery
    ? isReadOnly
      ? roTip
      : t('studio.cap.writeQueryUnsupported')
    : undefined
  const structEditTip = !caps.canEditStructure
    ? isReadOnly
      ? roTip
      : t('studio.cap.structureEditUnsupported')
    : undefined
  const importTip = !caps.canImport
    ? isReadOnly
      ? roTip
      : t('studio.cap.importUnsupported')
    : undefined
  const truncateTip = !caps.canTruncate
    ? isReadOnly
      ? roTip
      : t('studio.cap.truncateUnsupported')
    : undefined
  const dropTip = !caps.canDrop
    ? isReadOnly
      ? roTip
      : t('studio.cap.dropUnsupported')
    : undefined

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
      const selectSql = buildSelectPreviewSql(item, effectiveDriver)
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
    {
      disabled: isRedis,
      title: isRedis ? t('studio.cap.unsupportedEngine') : undefined,
    }
  )
  addSep()
  addItem(
    isMongo ? t('studio.sidebar.ctxGenFind') : t('studio.sidebar.ctxGenSelect'),
    () => onGenerateSql(item, 'select')
  )
  addItem(
    isMongo ? t('studio.sidebar.ctxGenInsert') : t('studio.sidebar.ctxGenInsertSql'),
    () => onGenerateSql(item, 'insert'),
    {
      disabled: !caps.canGenerateWriteQuery,
      title: writeQueryTip,
    }
  )
  addItem(
    isMongo ? t('studio.sidebar.ctxGenUpdate') : t('studio.sidebar.ctxGenUpdateSql'),
    () => onGenerateSql(item, 'update'),
    {
      disabled: !caps.canGenerateWriteQuery,
      title: writeQueryTip,
    }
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
      addItem(
        t('studio.sidebar.ctxEditStructure'),
        () => {
          onSelectSidebarObject(item)
          onSwitchMode('inspector')
        },
        {
          disabled: !caps.canEditStructure,
          title: structEditTip,
        }
      )
    }
    if (!isRedis) {
      addItem(t('studio.sidebar.ctxImportFile'), () => onOpenImportModal(item), {
        disabled: !caps.canImport,
        title: importTip,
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
      const selectSql = buildSelectPreviewSql(item, effectiveDriver)
      void copyTextFallback(selectSql).then((copied) => {
        if (copied) {
          onUpdateStatus(t('studio.sidebar.copiedSelectSql', { sql: selectSql }))
        }
      })
    },
    {
      disabled: isRedis,
      title: isRedis ? t('studio.cap.unsupportedEngine') : undefined,
    }
  )

  if (!isRedis) {
    addSep()
    if (item.kind === 'table') {
      addItem(
        isMongo ? t('studio.sidebar.ctxTruncateCollection') : t('studio.sidebar.ctxTruncateTable'),
        () => onOpenDangerModal('truncate', item),
        {
          danger: true,
          disabled: !caps.canTruncate,
          title: truncateTip,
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
      {
        danger: true,
        disabled: !caps.canDrop,
        title: dropTip,
      }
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
  expandedObjects?: Set<string>
  getObjectExpandKey?: (item: SchemaObject) => string
  getObjectDetails?: (item: SchemaObject) => TableDetails | undefined
  isObjectDetailsLoading?: (item: SchemaObject) => boolean
  getObjectDetailsError?: (item: SchemaObject) => string | undefined
  renderRowCount?: (item: SchemaObject, label: HTMLSpanElement) => void
  isObjectActive: (name: string, schema: string | undefined, kind: SchemaObjectKind) => boolean
  onOpenConnectionModal: () => void
  onEditConnection?: (conn: ConnectionProfile) => void
  onRetrySchema?: () => void
  onOpenCreateTableModal: () => void
  onToggleGroup: (kind: SchemaObjectKind) => void
  onToggleObjectExpand?: (item: SchemaObject) => void
  onActivateObject: (item: SchemaObject) => void
  onInsertColumn?: (item: SchemaObject, columnName: string) => void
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

export function renderStudioSidebarRowCount(
  item: SchemaObject,
  label: HTMLSpanElement,
  exact?: number
): void {
  const estimate = item.estimatedRows
  const count = exact ?? (typeof estimate === 'number' && Number.isFinite(estimate) && estimate >= 0
    ? Math.round(estimate)
    : undefined)
  const approximate = exact === undefined && count !== undefined
  label.dataset.countState = exact !== undefined ? 'exact' : approximate ? 'estimate' : 'unknown'
  if (count === 0) {
    label.dataset.countZero = 'true'
  } else {
    delete label.dataset.countZero
  }
  label.textContent = count === undefined
    ? '—'
    : (approximate ? '≈' : '') + formatNumber(count, { notation: 'compact', maximumFractionDigits: 1 })
  label.title = count === undefined ? '' : approximate
    ? t('studio.sidebar.estRowsTitle', { count: formatNumber(count) })
    : tp('studio.result.rowsCount', count, { count: formatNumber(count) })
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
      getDriverCapabilities(activeConnection.driver, {
        readOnly: Boolean(activeConnection.readOnly),
      }).canCreateObject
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
      const {
        expandedObjects,
        getObjectExpandKey,
        getObjectDetails,
        isObjectDetailsLoading,
        getObjectDetailsError,
        onToggleObjectExpand,
        onInsertColumn,
      } = opts
      const itemsWrap = document.createElement('div')
      itemsWrap.className = 'datanoa-sidebar-group-items'
      for (const item of group.items) {
        const canExpandCols =
          Boolean(onToggleObjectExpand) &&
          isTabularObjectKind(item.kind) &&
          activeConnection?.driver !== 'redis'
        const expandKey = getObjectExpandKey ? getObjectExpandKey(item) : `${item.schema || ''}:${item.name}`
        const isObjExpanded = canExpandCols && Boolean(expandedObjects?.has(expandKey))

        const entryWrap = document.createElement('div')
        entryWrap.className = 'datanoa-sidebar-entry'

        const isActive = isObjectActive(item.name, item.schema, item.kind)
        const rowWrap = document.createElement('div')
        rowWrap.className = `datanoa-sidebar-row${isActive ? ' active' : ''}`

        if (canExpandCols && onToggleObjectExpand) {
          const expandBtn = document.createElement('button')
          expandBtn.type = 'button'
          expandBtn.className = `datanoa-sidebar-expand-btn${isObjExpanded ? ' open' : ''}`
          expandBtn.setAttribute('aria-expanded', isObjExpanded ? 'true' : 'false')
          const ariaLabel = t(
            isObjExpanded ? 'studio.sidebar.collapseColumnsAria' : 'studio.sidebar.expandColumnsAria',
            { name: item.name }
          )
          expandBtn.setAttribute('aria-label', ariaLabel)
          expandBtn.title = ariaLabel
          const chevSvg = createSvgElement('svg', {
            width: '10',
            height: '10',
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': '2.25',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true',
          })
          chevSvg.appendChild(createSvgElement('polyline', { points: '9 18 15 12 9 6' }))
          expandBtn.appendChild(chevSvg)
          expandBtn.addEventListener('click', (e) => {
            e.stopPropagation()
            onToggleObjectExpand(item)
          })
          rowWrap.appendChild(expandBtn)
        }

        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = `datanoa-sidebar-item${isActive ? ' active' : ''}`
        if (btn.dataset) {
          btn.dataset.tableName = item.name
          btn.dataset.tableSchema = item.schema || ''
          btn.dataset.objectKind = item.kind
        }
        btn.title = [item.name, item.detail ? `(${item.detail})` : '']
          .filter(Boolean)
          .join(' ')

        const nameSpan = document.createElement('span')
        nameSpan.className = 'datanoa-sidebar-item-name'
        nameSpan.textContent = item.name
        btn.appendChild(nameSpan)

        if (activeConnection?.driver !== 'redis' && (item.kind === 'table' || item.kind === 'materialized_view')) {
          const rowsSpan = document.createElement('span')
          rowsSpan.className = 'datanoa-sidebar-item-rows'
          btn.appendChild(rowsSpan)
          if (opts.renderRowCount) opts.renderRowCount(item, rowsSpan)
          else renderStudioSidebarRowCount(item, rowsSpan)
        }

        const kindSpan = document.createElement('span')
        kindSpan.className = `datanoa-sidebar-item-kind datanoa-object-kind-badge datanoa-kind-${item.kind}`
        kindSpan.textContent = group.badge
        btn.appendChild(kindSpan)

        btn.addEventListener('click', () => onActivateObject(item))
        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault()
          onOpenContextMenu(e.clientX, e.clientY, item)
        })
        rowWrap.appendChild(btn)
        entryWrap.appendChild(rowWrap)

        if (isObjExpanded) {
          const childrenBox = document.createElement('div')
          childrenBox.className = 'datanoa-sidebar-children'
          const details = getObjectDetails?.(item)
          const isLoading = Boolean(isObjectDetailsLoading?.(item))
          const loadErr = getObjectDetailsError?.(item)

          if (details && details.columns.length > 0) {
            const fkByCol = new Map<string, string>()
            for (const fk of details.foreignKeys || []) {
              if (!fkByCol.has(fk.column)) {
                fkByCol.set(fk.column, `${fk.referencedTable}.${fk.referencedColumn}`)
              }
            }
            for (const col of details.columns) {
              const colBtn = document.createElement('button')
              colBtn.type = 'button'
              colBtn.className = 'datanoa-sidebar-col-leaf'
              const badge = resolveColumnTypeBadge(col.type || col.nativeType)
              const fkRef = fkByCol.get(col.name)
              const metaParts = [
                col.name,
                badge?.label || col.type || col.nativeType || '',
                col.isPrimaryKey ? 'PK' : '',
                fkRef ? `FK -> ${fkRef}` : '',
                col.nullable ? 'NULL' : 'NOT NULL',
              ].filter(Boolean)
              colBtn.title = metaParts.join(' · ')

              const left = document.createElement('span')
              left.className = 'datanoa-sidebar-col-left'
              const cName = document.createElement('span')
              cName.className = 'datanoa-sidebar-col-name'
              cName.textContent = col.name
              left.appendChild(cName)

              if (col.isPrimaryKey) {
                const pkTag = document.createElement('span')
                pkTag.className = 'datanoa-sidebar-col-key is-pk'
                pkTag.textContent = 'PK' // i18n-ignore: Primary key abbreviation
                left.appendChild(pkTag)
              } else if (fkRef) {
                const fkTag = document.createElement('span')
                fkTag.className = 'datanoa-sidebar-col-key is-fk'
                fkTag.textContent = 'FK' // i18n-ignore: Foreign key abbreviation
                left.appendChild(fkTag)
              }

              colBtn.appendChild(left)
              if (badge) {
                const cType = document.createElement('span')
                cType.className = 'datanoa-sidebar-col-type'
                cType.dataset.typeTone = badge.tone
                cType.textContent = badge.label
                colBtn.appendChild(cType)
              }
              colBtn.addEventListener('click', (e) => {
                e.stopPropagation()
                onInsertColumn?.(item, col.name)
              })
              childrenBox.appendChild(colBtn)
            }
          } else if (details) {
            const noColsEl = document.createElement('div')
            noColsEl.className = 'datanoa-sidebar-col-empty'
            noColsEl.textContent = t('studio.columnsPopover.empty')
            childrenBox.appendChild(noColsEl)
          } else if (isLoading) {
            for (const w of ['62%', '78%', '54%']) {
              const sk = document.createElement('div')
              sk.className = 'datanoa-sidebar-col-skeleton'
              sk.style.width = w
              childrenBox.appendChild(sk)
            }
          } else if (loadErr !== undefined) {
            const errEl = document.createElement('div')
            errEl.className = 'datanoa-sidebar-col-empty is-error'
            errEl.textContent = loadErr || t('studio.sidebar.failedColumns')
            childrenBox.appendChild(errEl)
          } else {
            const emptyEl = document.createElement('div')
            emptyEl.className = 'datanoa-sidebar-col-empty'
            emptyEl.textContent = t('studio.sidebar.loadingColumns')
            childrenBox.appendChild(emptyEl)
          }

          entryWrap.appendChild(childrenBox)
        }

        itemsWrap.appendChild(entryWrap)
      }
      groupWrap.appendChild(itemsWrap)
    }

    sidebarListEl.appendChild(groupWrap)
  }
}
