// src/editor/studio-dom.ts
// Typed DOM shell builder for DatanoaStudioEditor (extracts ~1,000 lines of layout construction from index.ts)

import type { StudioViewMode } from '../protocol.js'
import { DATANOA_LOGO_DATA_URI } from '../assets/logo.js'
import { formatNumber, getLocale, t } from '../shared-i18n.js'
import { createDbLogoSvg, createSvgElement, updateLoadingButtonOriginalLabel } from './db-icons.js'
import {
  attachGridActionContent,
  attachGridRailIconAndLabel,
  createGridRailIconSvg,
  setGridRailButtonLabel,
} from './grid-icons.js'
import { renderAiStatusButtonContent } from '../shared-ai-ui.js'
import { createGlobeIconSvg } from '../shared-language-picker.js'
import { createLogsIconSvg } from '../shared-logs-ui.js'
import { createMcpServerIconSvg } from '../shared-mcp-ui.js'
import { bindCtrlWheelHorizontalScroll } from '../shared-wheel-scroll.js'

export interface StudioDomRefs {
  rootEl: HTMLDivElement
  sidebarEl: HTMLElement
  sidebarToggleBtn: HTMLButtonElement
  connLogoEl: HTMLSpanElement
  connSelectEl: HTMLSelectElement
  envPillEl: HTMLSpanElement
  roBadgeEl: HTMLSpanElement
  addConnBtn: HTMLButtonElement
  editConnBtn: HTMLButtonElement
  cautionStripEl: HTMLDivElement
  cautionStripTextEl: HTMLSpanElement
  cautionStripCloseBtn: HTMLButtonElement
  runBtn: HTMLButtonElement
  runAllBtn: HTMLButtonElement
  explainBtn: HTMLButtonElement
  formatSqlBtn: HTMLButtonElement
  cancelQueryBtn: HTMLButtonElement
  historyBtn: HTMLButtonElement
  savedQueriesBtn: HTMLButtonElement
  findSqlBtn: HTMLButtonElement
  aiBtn: HTMLButtonElement
  refreshBtn: HTMLButtonElement
  sqlToolbarEl: HTMLDivElement
  tabButtons: Record<StudioViewMode, HTMLButtonElement>
  searchInputEl: HTMLInputElement
  newTableBtn: HTMLButtonElement
  schemaSelectEl: HTMLSelectElement
  exportDdlBtn: HTMLButtonElement
  sidebarListEl: HTMLDivElement
  mainViewEl: HTMLDivElement
  tableTopbarEl: HTMLDivElement
  topbarSchemaWrapEl: HTMLDivElement
  topbarSchemaSelectEl: HTMLSelectElement
  topbarFilterInputEl: HTMLInputElement
  topbarCountEl: HTMLSpanElement
  topbarPrevBtn: HTMLButtonElement
  topbarTrackEl: HTMLDivElement
  topbarNextBtn: HTMLButtonElement
  topbarAllBtn: HTMLButtonElement
  topbarNewTableBtn: HTMLButtonElement
  sqlAreaEl: HTMLDivElement
  consoleTabsBarEl: HTMLDivElement
  splitResizerEl: HTMLDivElement
  historyDrawerEl: HTMLDivElement
  historySearchEl: HTMLInputElement
  clearHistoryBtn: HTMLButtonElement
  closeHistoryBtn: HTMLButtonElement
  historyListEl: HTMLDivElement
  gridSubbarEl: HTMLDivElement
  gridActionBarEl: HTMLDivElement
  gridSubbarTitleEl: HTMLSpanElement
  addRowBtn: HTMLButtonElement
  delRowBtn: HTMLButtonElement
  cloneRowBtn: HTMLButtonElement
  inspectCellBtn: HTMLButtonElement
  dmlPreviewBtn: HTMLButtonElement
  submitBtn: HTMLButtonElement
  revertBtn: HTMLButtonElement
  transposeBtn: HTMLButtonElement
  columnsBtn: HTMLButtonElement
  editTableBtn: HTMLButtonElement
  importDataBtn: HTMLButtonElement
  exportSelectEl: HTMLSelectElement
  gridRailToggleBtn: HTMLButtonElement
  toggleGridPaneBtn: HTMLButtonElement
  gridActionsEl: HTMLDivElement
  gridStageEl: HTMLDivElement
  gridViewRailEl: HTMLDivElement
  moveGridActionGroups: (rail: boolean) => void
  gridPaneMainEl: HTMLDivElement
  tableViewBtn: HTMLButtonElement
  batchModeBtn: HTMLButtonElement
  prevBtn: HTMLButtonElement
  gridPageInfoEl: HTMLSpanElement
  nextBtn: HTMLButtonElement
  pageSizeSelectEl: HTMLSelectElement
  gridToolbarEl: HTMLDivElement
  whereInputEl: HTMLInputElement
  orderByInputEl: HTMLInputElement
  filterBtn: HTMLButtonElement
  clearFilterBtn: HTMLButtonElement
  searchModeBtn: HTMLButtonElement
  clientSearchEl: HTMLInputElement
  findCountEl: HTMLSpanElement
  findPrevBtn: HTMLButtonElement
  findNextBtn: HTMLButtonElement
  dmlPreviewEl: HTMLDivElement
  dmlApplyBtn: HTMLButtonElement
  dmlCopyBtn: HTMLButtonElement
  dmlCloseBtn: HTMLButtonElement
  dmlPreviewPreEl: HTMLPreElement
  queryBannerEl: HTMLDivElement
  queryBannerTitleEl: HTMLSpanElement
  queryBannerDetailEl: HTMLDivElement
  queryBannerRetryBtn: HTMLButtonElement
  queryBannerEditConnBtn: HTMLButtonElement
  queryBannerBackBtn: HTMLButtonElement
  queryBannerFixAiBtn: HTMLButtonElement
  queryBannerCopyBtn: HTMLButtonElement
  queryBannerReportBtn: HTMLButtonElement
  queryBannerCloseBtn: HTMLButtonElement
  aiFixEl: HTMLDivElement
  gridAreaEl: HTMLDivElement
  explainAiEl: HTMLDivElement
  resultSetsBarEl: HTMLDivElement
  inspectorAreaEl: HTMLDivElement
  erAreaEl: HTMLDivElement
  statusStateEl: HTMLSpanElement
  vimModePillEl: HTMLSpanElement
  statusSelectionEl: HTMLButtonElement
  statusMetricsEl: HTMLSpanElement
  mcpBtn: HTMLButtonElement
  langBtn: HTMLButtonElement
  shortcutsBtn: HTMLButtonElement
  logsBtn: HTMLButtonElement
  feedbackBtn: HTMLButtonElement
  refreshStaticLabels: () => void
}

const PAGE_SIZE_VALUES: ReadonlyArray<string> = ['100', '500', '1000', '5000', '10000']

export function createExplorerLayoutIconSvg(collapsed: boolean): SVGElement {
  const svg = createSvgElement('svg', {
    width: '16',
    height: '16',
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.4',
    'stroke-linecap': 'round',
    'aria-hidden': 'true',
    'data-layout-mode': collapsed ? 'topbar' : 'sidebar',
  })

  if (collapsed) {
    // Top horizontal pills bar + divider + workspace area
    svg.appendChild(createSvgElement('line', { x1: '2.5', y1: '4', x2: '5.2', y2: '4' }))
    svg.appendChild(createSvgElement('line', { x1: '7.4', y1: '4', x2: '10.1', y2: '4' }))
    svg.appendChild(createSvgElement('line', { x1: '12.3', y1: '4', x2: '13.5', y2: '4' }))
    svg.appendChild(createSvgElement('line', { x1: '2.5', y1: '7.5', x2: '13.5', y2: '7.5' }))
    svg.appendChild(
      createSvgElement('rect', {
        x: '2.75',
        y: '9.75',
        width: '10.5',
        height: '3.25',
        rx: '0.8',
        'stroke-width': '1.2',
        opacity: '0.6',
      })
    )
  } else {
    // Left sidebar spine + vertical explorer tree rows
    svg.appendChild(createSvgElement('line', { x1: '3', y1: '3', x2: '3', y2: '13' }))
    svg.appendChild(createSvgElement('line', { x1: '6.5', y1: '4.5', x2: '13', y2: '4.5' }))
    svg.appendChild(createSvgElement('line', { x1: '6.5', y1: '8', x2: '11.5', y2: '8' }))
    svg.appendChild(createSvgElement('line', { x1: '6.5', y1: '11.5', x2: '13', y2: '11.5' }))
  }

  return svg
}

export function createStudioDomTree(
  initialPageSize: number,
  mountTransactionToolbar: (parent: HTMLElement) => void,
  valueInspectorEl: HTMLElement
): StudioDomRefs {
  const rootEl = document.createElement('div')
  rootEl.className = 'datanoa-editor-root'

  // 1. Top Studio Header Toolbar
  const toolbar = document.createElement('div')
  toolbar.className = 'datanoa-toolbar'

  const sidebarToggleBtn = document.createElement('button')
  sidebarToggleBtn.type = 'button'
  sidebarToggleBtn.className = 'datanoa-btn datanoa-sidebar-toggle'
  sidebarToggleBtn.title = t('studio.explorer.switchTitle')
  sidebarToggleBtn.setAttribute('aria-label', t('studio.explorer.switchAria'))
  sidebarToggleBtn.setAttribute('aria-pressed', 'false')
  sidebarToggleBtn.appendChild(createExplorerLayoutIconSvg(false))

  const brandPill = document.createElement('div')
  brandPill.className = 'datanoa-brand-pill'
  const brandLogo = document.createElement('img')
  brandLogo.className = 'datanoa-brand-logo'
  brandLogo.src = DATANOA_LOGO_DATA_URI
  brandLogo.alt = t('studio.brand.name')
  const brandText = document.createElement('span')
  brandText.textContent = t('studio.brand.windowTitle')
  brandPill.appendChild(brandLogo)
  brandPill.appendChild(brandText)

  const connCluster = document.createElement('div')
  connCluster.className = 'datanoa-conn-cluster'

  const connLogoEl = document.createElement('span')
  connLogoEl.className = 'datanoa-db-logo'
  connLogoEl.appendChild(createDbLogoSvg('sqlite'))

  const connSelectEl = document.createElement('select')
  connSelectEl.className = 'datanoa-select'
  connSelectEl.setAttribute('aria-label', t('studio.conn.activeTitle'))
  const defaultOpt = document.createElement('option')
  defaultOpt.value = ''
  defaultOpt.textContent = t('studio.conn.selectPlaceholder')
  connSelectEl.appendChild(defaultOpt)

  const envPillEl = document.createElement('span')
  envPillEl.className = 'datanoa-env-pill'
  envPillEl.style.display = 'none'

  const roBadgeEl = document.createElement('span')
  roBadgeEl.className = 'datanoa-ro-badge'
  roBadgeEl.textContent = 'RO' // i18n-ignore: compact read-only badge
  roBadgeEl.style.display = 'none'

  const addConnBtn = document.createElement('button')
  addConnBtn.type = 'button'
  addConnBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-add-conn-btn'

  const editConnBtn = document.createElement('button')
  editConnBtn.type = 'button'
  editConnBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-edit-conn-btn'
  editConnBtn.disabled = true

  connCluster.appendChild(connLogoEl)
  connCluster.appendChild(connSelectEl)
  connCluster.appendChild(envPillEl)
  connCluster.appendChild(roBadgeEl)
  connCluster.appendChild(addConnBtn)
  connCluster.appendChild(editConnBtn)

  const runBtn = document.createElement('button')
  runBtn.type = 'button'
  runBtn.className = 'datanoa-btn datanoa-btn-primary'

  const runAllBtn = document.createElement('button')
  runAllBtn.type = 'button'
  runAllBtn.className = 'datanoa-btn'

  const explainBtn = document.createElement('button')
  explainBtn.type = 'button'
  explainBtn.className = 'datanoa-btn'

  const formatSqlBtn = document.createElement('button')
  formatSqlBtn.type = 'button'
  formatSqlBtn.className = 'datanoa-btn'

  const cancelQueryBtn = document.createElement('button')
  cancelQueryBtn.type = 'button'
  cancelQueryBtn.className = 'datanoa-btn datanoa-btn-danger'
  cancelQueryBtn.style.display = 'none'

  const historyBtn = document.createElement('button')
  historyBtn.type = 'button'
  historyBtn.className = 'datanoa-btn'

  const savedQueriesBtn = document.createElement('button')
  savedQueriesBtn.type = 'button'
  savedQueriesBtn.className = 'datanoa-btn'

  const refreshBtn = document.createElement('button')
  refreshBtn.type = 'button'
  refreshBtn.className = 'datanoa-btn'

  const sqlToolbarEl = document.createElement('div')
  sqlToolbarEl.className = 'datanoa-sql-toolbar'
  sqlToolbarEl.appendChild(runBtn)
  sqlToolbarEl.appendChild(runAllBtn)
  sqlToolbarEl.appendChild(explainBtn)
  sqlToolbarEl.appendChild(formatSqlBtn)
  sqlToolbarEl.appendChild(cancelQueryBtn)
  sqlToolbarEl.appendChild(historyBtn)
  sqlToolbarEl.appendChild(savedQueriesBtn)
  mountTransactionToolbar(sqlToolbarEl)

  const findSqlBtn = document.createElement('button')
  findSqlBtn.type = 'button'
  findSqlBtn.className = 'datanoa-btn'
  sqlToolbarEl.appendChild(findSqlBtn)

  const tabsContainer = document.createElement('div')
  tabsContainer.className = 'datanoa-tabs'

  const splitTabBtn = document.createElement('button')
  splitTabBtn.type = 'button'
  splitTabBtn.className = 'datanoa-tab-btn active'

  const gridTabBtn = document.createElement('button')
  gridTabBtn.type = 'button'
  gridTabBtn.className = 'datanoa-tab-btn'

  const sqlTabBtn = document.createElement('button')
  sqlTabBtn.type = 'button'
  sqlTabBtn.className = 'datanoa-tab-btn'

  const inspectorTabBtn = document.createElement('button')
  inspectorTabBtn.type = 'button'
  inspectorTabBtn.className = 'datanoa-tab-btn'

  const erTabBtn = document.createElement('button')
  erTabBtn.type = 'button'
  erTabBtn.className = 'datanoa-tab-btn'

  const tabButtons: Record<StudioViewMode, HTMLButtonElement> = {
    split: splitTabBtn,
    grid: gridTabBtn,
    sql: sqlTabBtn,
    inspector: inspectorTabBtn,
    er: erTabBtn,
  }

  tabsContainer.appendChild(splitTabBtn)
  tabsContainer.appendChild(gridTabBtn)
  tabsContainer.appendChild(sqlTabBtn)
  tabsContainer.appendChild(inspectorTabBtn)
  tabsContainer.appendChild(erTabBtn)

  toolbar.appendChild(sidebarToggleBtn)
  toolbar.appendChild(brandPill)
  toolbar.appendChild(connCluster)
  toolbar.appendChild(refreshBtn)
  toolbar.appendChild(tabsContainer)

  const cautionStripEl = document.createElement('div')
  cautionStripEl.className = 'datanoa-caution-strip'
  cautionStripEl.style.display = 'none'

  const cautionStripTextEl = document.createElement('span')
  cautionStripTextEl.className = 'datanoa-caution-strip-text'

  const cautionStripCloseBtn = document.createElement('button')
  cautionStripCloseBtn.type = 'button'
  cautionStripCloseBtn.className = 'datanoa-caution-strip-close'
  cautionStripCloseBtn.setAttribute('aria-label', t('studio.caution.dismissLabel'))
  cautionStripCloseBtn.title = t('studio.caution.dismissLabel')
  cautionStripCloseBtn.textContent = '×'

  cautionStripEl.appendChild(cautionStripTextEl)
  cautionStripEl.appendChild(cautionStripCloseBtn)

  // 2. Three-Pane Studio Body
  const workspaceBody = document.createElement('div')
  workspaceBody.className = 'datanoa-workspace-body'

  const sidebarEl = document.createElement('aside')
  sidebarEl.className = 'datanoa-sidebar'

  const sidebarHeader = document.createElement('div')
  sidebarHeader.className = 'datanoa-sidebar-header'

  const searchInputEl = document.createElement('input')
  searchInputEl.className = 'datanoa-search-input'
  searchInputEl.type = 'search'
  searchInputEl.placeholder = t('studio.sidebar.filterPlaceholder')

  const newTableBtn = document.createElement('button')
  newTableBtn.type = 'button'
  newTableBtn.className = 'datanoa-btn datanoa-btn-sm'
  newTableBtn.disabled = true

  const sidebarControls = document.createElement('div')
  sidebarControls.className = 'datanoa-sidebar-controls'

  const schemaSelectEl = document.createElement('select')
  schemaSelectEl.className = 'datanoa-schema-select'
  schemaSelectEl.style.display = 'none'

  const exportDdlBtn = document.createElement('button')
  exportDdlBtn.type = 'button'
  exportDdlBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-export-ddl-btn'
  exportDdlBtn.disabled = true

  sidebarControls.appendChild(schemaSelectEl)
  sidebarControls.appendChild(exportDdlBtn)
  sidebarHeader.appendChild(searchInputEl)
  sidebarHeader.appendChild(sidebarControls)
  sidebarHeader.appendChild(newTableBtn)

  const sidebarListEl = document.createElement('div')
  sidebarListEl.className = 'datanoa-sidebar-list'

  sidebarEl.appendChild(sidebarHeader)
  sidebarEl.appendChild(sidebarListEl)

  const mainViewEl = document.createElement('div')
  mainViewEl.className = 'datanoa-main-view'

  const tableTopbarEl = document.createElement('div')
  tableTopbarEl.className = 'datanoa-table-topbar'

  const topbarSchemaWrapEl = document.createElement('div')
  topbarSchemaWrapEl.className = 'datanoa-topbar-schema-wrap'
  topbarSchemaWrapEl.style.display = 'none'

  const topbarSchemaIcon = createSvgElement('svg', {
    class: 'datanoa-topbar-schema-icon',
    width: '12',
    height: '12',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.9',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  topbarSchemaIcon.append(
    createSvgElement('polygon', { points: '12 2 2 7 12 12 22 7 12 2' }),
    createSvgElement('polyline', { points: '2 17 12 22 22 17' }),
    createSvgElement('polyline', { points: '2 12 12 17 22 12' })
  )

  const topbarSchemaSelectEl = document.createElement('select')
  topbarSchemaSelectEl.className = 'datanoa-schema-select datanoa-topbar-schema-select'

  topbarSchemaWrapEl.appendChild(topbarSchemaIcon)
  topbarSchemaWrapEl.appendChild(topbarSchemaSelectEl)

  const topbarFilterWrap = document.createElement('div')
  topbarFilterWrap.className = 'datanoa-topbar-filter-wrap'

  const topbarFilterInputEl = document.createElement('input')
  topbarFilterInputEl.className = 'datanoa-topbar-filter'
  topbarFilterInputEl.type = 'search'

  const topbarCountEl = document.createElement('span')
  topbarCountEl.className = 'datanoa-topbar-count'
  topbarCountEl.textContent = '0'

  topbarFilterWrap.appendChild(topbarFilterInputEl)
  topbarFilterWrap.appendChild(topbarCountEl)

  const topbarPrevBtn = document.createElement('button')
  topbarPrevBtn.type = 'button'
  topbarPrevBtn.className = 'datanoa-topbar-nav-btn'
  topbarPrevBtn.textContent = '‹'

  const topbarTrackEl = document.createElement('div')
  topbarTrackEl.className = 'datanoa-table-topbar-track'

  const topbarNextBtn = document.createElement('button')
  topbarNextBtn.type = 'button'
  topbarNextBtn.className = 'datanoa-topbar-nav-btn'
  topbarNextBtn.textContent = '›'

  const topbarAllBtn = document.createElement('button')
  topbarAllBtn.type = 'button'
  topbarAllBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-topbar-all-btn'
  topbarAllBtn.textContent = t('studio.topbar.allBtn', { count: 0 })
  topbarAllBtn.setAttribute('aria-haspopup', 'listbox')
  topbarAllBtn.setAttribute('aria-expanded', 'false')

  const topbarNewTableBtn = document.createElement('button')
  topbarNewTableBtn.type = 'button'
  topbarNewTableBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-topbar-new-table-btn'
  topbarNewTableBtn.disabled = true

  tableTopbarEl.appendChild(topbarSchemaWrapEl)
  tableTopbarEl.appendChild(topbarFilterWrap)
  tableTopbarEl.appendChild(topbarPrevBtn)
  tableTopbarEl.appendChild(topbarTrackEl)
  tableTopbarEl.appendChild(topbarNextBtn)
  tableTopbarEl.appendChild(topbarAllBtn)
  tableTopbarEl.appendChild(topbarNewTableBtn)

  const sqlAreaEl = document.createElement('div')
  sqlAreaEl.className = 'datanoa-sql-area'

  const consoleTabsBarEl = document.createElement('div')
  consoleTabsBarEl.className = 'datanoa-console-tabs'
  bindCtrlWheelHorizontalScroll(consoleTabsBarEl)

  const splitResizerEl = document.createElement('div')
  splitResizerEl.className = 'datanoa-split-resizer'
  splitResizerEl.setAttribute('role', 'separator')
  splitResizerEl.setAttribute('aria-orientation', 'horizontal')
  splitResizerEl.setAttribute('aria-valuemin', '80')
  splitResizerEl.tabIndex = 0

  const historyDrawerEl = document.createElement('div')
  historyDrawerEl.className = 'datanoa-history-drawer'
  historyDrawerEl.style.display = 'none'

  const historyHead = document.createElement('div')
  historyHead.className = 'datanoa-drawer-head'
  const historyTitle = document.createElement('span')

  const historySearchEl = document.createElement('input')
  historySearchEl.type = 'search'
  historySearchEl.className = 'datanoa-history-search'

  const historyHeadActions = document.createElement('div')
  historyHeadActions.className = 'datanoa-btn-group'

  const clearHistoryBtn = document.createElement('button')
  clearHistoryBtn.type = 'button'
  clearHistoryBtn.className = 'datanoa-btn datanoa-btn-sm'

  const closeHistoryBtn = document.createElement('button')
  closeHistoryBtn.type = 'button'
  closeHistoryBtn.className = 'datanoa-btn datanoa-btn-sm'

  historyHeadActions.appendChild(historySearchEl)
  historyHeadActions.appendChild(clearHistoryBtn)
  historyHeadActions.appendChild(closeHistoryBtn)
  historyHead.appendChild(historyTitle)
  historyHead.appendChild(historyHeadActions)

  const historyListEl = document.createElement('div')
  historyListEl.className = 'datanoa-history-list'
  historyDrawerEl.appendChild(historyHead)
  historyDrawerEl.appendChild(historyListEl)

  // Grid Sub-bar: fixed top metadata/pagination row + collapsible horizontal action bar (when un-railed)
  const gridSubbarEl = document.createElement('div')
  gridSubbarEl.className = 'datanoa-grid-subbar'

  const gridSubbarRowEl = document.createElement('div')
  gridSubbarRowEl.className = 'datanoa-grid-subbar-row'

  const gridActionBarEl = document.createElement('div')
  gridActionBarEl.className = 'datanoa-grid-actionbar'
  gridActionBarEl.hidden = true

  const gridActionGroupEl = document.createElement('div')
  gridActionGroupEl.className = 'datanoa-btn-group datanoa-grid-actionbar-group'
  gridActionBarEl.appendChild(gridActionGroupEl)

  const subLeft = document.createElement('div')
  subLeft.className = 'datanoa-grid-subbar-left'
  const gridSubbarTitleEl = document.createElement('span')
  gridSubbarTitleEl.className = 'datanoa-grid-subbar-title'
  gridSubbarTitleEl.textContent = t('studio.grid.selectTable')
  subLeft.appendChild(gridSubbarTitleEl)

  const gridActions = document.createElement('div')
  gridActions.className = 'datanoa-btn-group'

  const addRowBtn = document.createElement('button')
  addRowBtn.type = 'button'
  addRowBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-action-tile'
  addRowBtn.disabled = true
  attachGridActionContent(addRowBtn, 'addRow')

  const delRowBtn = document.createElement('button')
  delRowBtn.type = 'button'
  delRowBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-action-tile'
  delRowBtn.disabled = true
  attachGridActionContent(delRowBtn, 'delRow', t('studio.grid.delRowSingle'))

  const cloneRowBtn = document.createElement('button')
  cloneRowBtn.type = 'button'
  cloneRowBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-action-wide'
  cloneRowBtn.disabled = true
  attachGridActionContent(cloneRowBtn, 'clone', t('studio.toolbar.clone'))

  const inspectCellBtn = document.createElement('button')
  inspectCellBtn.type = 'button'
  inspectCellBtn.className = 'datanoa-btn datanoa-btn-sm'
  inspectCellBtn.disabled = true

  const dmlPreviewBtn = document.createElement('button')
  dmlPreviewBtn.type = 'button'
  dmlPreviewBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-action-tile'
  dmlPreviewBtn.disabled = true
  attachGridActionContent(dmlPreviewBtn, 'dmlPreview')

  const submitBtn = document.createElement('button')
  submitBtn.type = 'button'
  submitBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary datanoa-grid-rail-action-wide'
  submitBtn.disabled = true
  attachGridActionContent(submitBtn, null, t('studio.toolbar.submitBtn', { count: 0 }))

  const revertBtn = document.createElement('button')
  revertBtn.type = 'button'
  revertBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-action-tile'
  revertBtn.disabled = true
  attachGridActionContent(revertBtn, 'revert')

  const transposeBtn = document.createElement('button')
  transposeBtn.type = 'button'
  transposeBtn.className = 'datanoa-btn datanoa-btn-sm'

  const columnsBtn = document.createElement('button')
  columnsBtn.type = 'button'
  columnsBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-action-tile'
  attachGridActionContent(columnsBtn, 'columns')

  const editTableBtn = document.createElement('button')
  editTableBtn.type = 'button'
  editTableBtn.className = 'datanoa-btn datanoa-btn-sm'

  const importDataBtn = document.createElement('button')
  importDataBtn.type = 'button'
  importDataBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-import-btn datanoa-grid-rail-action-tile'
  importDataBtn.disabled = true
  attachGridActionContent(importDataBtn, 'importData')

  const exportSelectEl = document.createElement('select')
  exportSelectEl.className = 'datanoa-select datanoa-select-sm datanoa-export-select'

  const toggleGridPaneBtn = document.createElement('button')
  toggleGridPaneBtn.type = 'button'
  toggleGridPaneBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-icon datanoa-grid-collapse-btn'
  toggleGridPaneBtn.setAttribute('aria-expanded', 'true')
  const toggleGridPaneChevron = createSvgElement('svg', {
    class: 'datanoa-grid-collapse-chevron',
    width: '13',
    height: '13',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  toggleGridPaneChevron.appendChild(createSvgElement('polyline', { points: '6 9 12 15 18 9' }))
  toggleGridPaneBtn.appendChild(toggleGridPaneChevron)

  const createSubbarSep = (): HTMLSpanElement => {
    const sep = document.createElement('span')
    sep.className = 'datanoa-grid-subbar-sep'
    sep.setAttribute('aria-hidden', 'true')
    return sep
  }
  const sepRows = createSubbarSep()
  const sepChanges = createSubbarSep()
  sepChanges.classList.add('datanoa-grid-subbar-sep-split')
  const sepData = createSubbarSep()
  const sepToggle = createSubbarSep()

  const gridRailToggleBtn = document.createElement('button')
  gridRailToggleBtn.type = 'button'
  gridRailToggleBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-icon datanoa-grid-rail-toggle-btn active'
  gridRailToggleBtn.setAttribute('aria-pressed', 'true')
  gridRailToggleBtn.appendChild(createGridRailIconSvg('railDock'))

  attachGridRailIconAndLabel(inspectCellBtn, 'inspect')
  attachGridRailIconAndLabel(transposeBtn, 'transpose')
  attachGridRailIconAndLabel(editTableBtn, 'editTable')

  gridActions.appendChild(sepData)
  gridActions.appendChild(gridRailToggleBtn)
  gridActions.appendChild(toggleGridPaneBtn)

  const toolbarActionOrder: ReadonlyArray<HTMLElement> = [
    transposeBtn,
    inspectCellBtn,
    editTableBtn,
    sepToggle,
    addRowBtn,
    delRowBtn,
    cloneRowBtn,
    sepRows,
    dmlPreviewBtn,
    revertBtn,
    submitBtn,
    sepChanges,
    columnsBtn,
    importDataBtn,
    exportSelectEl,
  ]
  subLeft.appendChild(gridActions)

  const subRight = document.createElement('div')
  subRight.className = 'datanoa-grid-subbar-right'

  const batchModeBtn = document.createElement('button')
  batchModeBtn.type = 'button'
  batchModeBtn.className = 'datanoa-btn datanoa-btn-sm active'
  batchModeBtn.textContent = t('studio.tx.modeBatchStaged')

  const prevBtn = document.createElement('button')
  prevBtn.type = 'button'
  prevBtn.className = 'datanoa-btn datanoa-btn-sm'
  prevBtn.disabled = true

  const gridPageInfoEl = document.createElement('span')
  gridPageInfoEl.className = 'datanoa-page-info'
  gridPageInfoEl.textContent = t('studio.grid.pageOne')

  const nextBtn = document.createElement('button')
  nextBtn.type = 'button'
  nextBtn.className = 'datanoa-btn datanoa-btn-sm'
  nextBtn.disabled = true

  const pageSizeSelectEl = document.createElement('select')
  pageSizeSelectEl.className = 'datanoa-select datanoa-select-sm'
  for (const val of PAGE_SIZE_VALUES) {
    const opt = document.createElement('option')
    opt.value = val
    opt.textContent = t('studio.grid.rowsPerPageLabel', { size: formatNumber(Number(val)) })
    if (val === String(initialPageSize)) {
      opt.selected = true
    }
    pageSizeSelectEl.appendChild(opt)
  }
  pageSizeSelectEl.value = String(initialPageSize)

  subRight.appendChild(batchModeBtn)
  subRight.appendChild(pageSizeSelectEl)
  subRight.appendChild(prevBtn)
  subRight.appendChild(gridPageInfoEl)
  subRight.appendChild(nextBtn)

  gridSubbarRowEl.appendChild(subLeft)
  gridSubbarRowEl.appendChild(subRight)
  gridSubbarEl.appendChild(gridSubbarRowEl)
  gridSubbarEl.appendChild(gridActionBarEl)

  // Filter Toolbar
  const gridToolbarEl = document.createElement('div')
  gridToolbarEl.className = 'datanoa-grid-toolbar'

  const whereGroup = document.createElement('div')
  whereGroup.className = 'datanoa-filter-group'
  const whereLbl = document.createElement('span')
  whereLbl.className = 'datanoa-filter-label'
  whereLbl.textContent = 'WHERE' // i18n-ignore: SQL clause keyword
  const whereInputEl = document.createElement('input')
  whereInputEl.className = 'datanoa-filter-input'
  whereInputEl.type = 'text'
  whereGroup.appendChild(whereLbl)
  whereGroup.appendChild(whereInputEl)

  const orderGroup = document.createElement('div')
  orderGroup.className = 'datanoa-filter-group'
  const orderLbl = document.createElement('span')
  orderLbl.className = 'datanoa-filter-label'
  orderLbl.textContent = 'ORDER BY' // i18n-ignore: SQL clause keyword
  const orderByInputEl = document.createElement('input')
  orderByInputEl.className = 'datanoa-filter-input'
  orderByInputEl.type = 'text'
  orderGroup.appendChild(orderLbl)
  orderGroup.appendChild(orderByInputEl)

  const filterBtn = document.createElement('button')
  filterBtn.type = 'button'
  filterBtn.className = 'datanoa-btn datanoa-btn-sm'

  const clearFilterBtn = document.createElement('button')
  clearFilterBtn.type = 'button'
  clearFilterBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-filter-clear-btn'
  clearFilterBtn.textContent = '×'

  const findNavWrap = document.createElement('div')
  findNavWrap.className = 'datanoa-find-nav'

  const searchModeBtn = document.createElement('button')
  searchModeBtn.type = 'button'
  searchModeBtn.className = 'datanoa-btn datanoa-btn-sm'
  searchModeBtn.setAttribute('aria-pressed', 'false')

  const clientSearchEl = document.createElement('input')
  clientSearchEl.className = 'datanoa-client-search'
  clientSearchEl.type = 'search'

  const findCountEl = document.createElement('span')
  findCountEl.className = 'datanoa-page-info'
  findCountEl.style.display = 'none'
  findCountEl.textContent = '0 / 0'

  const findPrevBtn = document.createElement('button')
  findPrevBtn.type = 'button'
  findPrevBtn.className = 'datanoa-btn datanoa-btn-sm'
  findPrevBtn.textContent = '▲'
  findPrevBtn.style.display = 'none'

  const findNextBtn = document.createElement('button')
  findNextBtn.type = 'button'
  findNextBtn.className = 'datanoa-btn datanoa-btn-sm'
  findNextBtn.textContent = '▼'
  findNextBtn.style.display = 'none'

  findNavWrap.appendChild(searchModeBtn)
  findNavWrap.appendChild(clientSearchEl)
  findNavWrap.appendChild(findCountEl)
  findNavWrap.appendChild(findPrevBtn)
  findNavWrap.appendChild(findNextBtn)

  gridToolbarEl.appendChild(whereGroup)
  gridToolbarEl.appendChild(orderGroup)
  gridToolbarEl.appendChild(filterBtn)
  gridToolbarEl.appendChild(clearFilterBtn)
  gridToolbarEl.appendChild(findNavWrap)

  // Inline DML Preview Drawer
  const dmlPreviewEl = document.createElement('div')
  dmlPreviewEl.className = 'datanoa-dml-preview'
  dmlPreviewEl.style.display = 'none'

  const dmlHead = document.createElement('div')
  dmlHead.className = 'datanoa-drawer-head'
  const dmlHeadTitle = document.createElement('span')
  const dmlHeadBtns = document.createElement('div')
  dmlHeadBtns.className = 'datanoa-btn-group'
  const dmlApplyBtn = document.createElement('button')
  dmlApplyBtn.type = 'button'
  dmlApplyBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary'
  const dmlCopyBtn = document.createElement('button')
  dmlCopyBtn.type = 'button'
  dmlCopyBtn.className = 'datanoa-btn datanoa-btn-sm'
  const dmlCloseBtn = document.createElement('button')
  dmlCloseBtn.type = 'button'
  dmlCloseBtn.className = 'datanoa-btn datanoa-btn-sm'
  dmlHeadBtns.appendChild(dmlApplyBtn)
  dmlHeadBtns.appendChild(dmlCopyBtn)
  dmlHeadBtns.appendChild(dmlCloseBtn)
  dmlHead.appendChild(dmlHeadTitle)
  dmlHead.appendChild(dmlHeadBtns)

  const dmlPreviewPreEl = document.createElement('pre')
  dmlPreviewPreEl.className = 'datanoa-dml-pre'
  dmlPreviewEl.appendChild(dmlHead)
  dmlPreviewEl.appendChild(dmlPreviewPreEl)

  // Query Banner
  const queryBannerEl = document.createElement('div')
  queryBannerEl.className = 'datanoa-query-banner'
  queryBannerEl.style.display = 'none'

  const bannerBody = document.createElement('div')
  bannerBody.className = 'datanoa-query-banner-body'
  const queryBannerTitleEl = document.createElement('span')
  queryBannerTitleEl.className = 'datanoa-query-banner-title'
  const queryBannerDetailEl = document.createElement('div')
  queryBannerDetailEl.className = 'datanoa-query-banner-detail'
  bannerBody.appendChild(queryBannerTitleEl)
  bannerBody.appendChild(queryBannerDetailEl)

  const bannerActions = document.createElement('div')
  bannerActions.className = 'datanoa-query-banner-actions'

  const queryBannerRetryBtn = document.createElement('button')
  queryBannerRetryBtn.type = 'button'
  queryBannerRetryBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-error-retry-btn'
  queryBannerRetryBtn.style.display = 'none'

  const queryBannerEditConnBtn = document.createElement('button')
  queryBannerEditConnBtn.type = 'button'
  queryBannerEditConnBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-error-edit-conn-btn'
  queryBannerEditConnBtn.style.display = 'none'

  const queryBannerBackBtn = document.createElement('button')
  queryBannerBackBtn.type = 'button'
  queryBannerBackBtn.className = 'datanoa-btn datanoa-btn-sm'
  queryBannerBackBtn.style.display = 'none'

  const queryBannerFixAiBtn = document.createElement('button')
  queryBannerFixAiBtn.type = 'button'
  queryBannerFixAiBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-btn-primary datanoa-fix-ai-btn'
  queryBannerFixAiBtn.style.display = 'none'

  const queryBannerCopyBtn = document.createElement('button')
  queryBannerCopyBtn.type = 'button'
  queryBannerCopyBtn.className = 'datanoa-btn datanoa-btn-sm'
  queryBannerCopyBtn.style.display = 'none'

  const queryBannerReportBtn = document.createElement('button')
  queryBannerReportBtn.type = 'button'
  queryBannerReportBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-report-issue-btn'
  queryBannerReportBtn.style.display = 'none'

  const queryBannerCloseBtn = document.createElement('button')
  queryBannerCloseBtn.type = 'button'
  queryBannerCloseBtn.className = 'datanoa-btn datanoa-btn-sm'

  bannerActions.appendChild(queryBannerRetryBtn)
  bannerActions.appendChild(queryBannerEditConnBtn)
  bannerActions.appendChild(queryBannerBackBtn)
  bannerActions.appendChild(queryBannerFixAiBtn)
  bannerActions.appendChild(queryBannerCopyBtn)
  bannerActions.appendChild(queryBannerReportBtn)
  bannerActions.appendChild(queryBannerCloseBtn)
  queryBannerEl.appendChild(bannerBody)
  queryBannerEl.appendChild(bannerActions)

  const aiFixEl = document.createElement('div')
  aiFixEl.className = 'datanoa-ai-fix-panel'
  aiFixEl.hidden = true

  const gridAreaEl = document.createElement('div')
  gridAreaEl.className = 'datanoa-grid-area'

  const gridStageEl = document.createElement('div')
  gridStageEl.className = 'datanoa-grid-stage'

  const gridViewRailEl = document.createElement('div')
  gridViewRailEl.className = 'datanoa-grid-view-rail'
  gridViewRailEl.setAttribute('role', 'toolbar')

  const tableViewBtn = document.createElement('button')
  tableViewBtn.type = 'button'
  tableViewBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-grid-rail-btn active'
  tableViewBtn.setAttribute('aria-pressed', 'true')
  attachGridRailIconAndLabel(tableViewBtn, 'table')

  transposeBtn.classList.add('datanoa-grid-rail-btn')
  inspectCellBtn.classList.add('datanoa-grid-rail-btn')
  editTableBtn.classList.add('datanoa-grid-rail-btn')

  gridViewRailEl.appendChild(tableViewBtn)
  gridViewRailEl.appendChild(transposeBtn)
  gridViewRailEl.appendChild(inspectCellBtn)
  gridViewRailEl.appendChild(editTableBtn)

  const createRailSep = (): HTMLDivElement => {
    const sep = document.createElement('div')
    sep.className = 'datanoa-grid-rail-sep'
    sep.setAttribute('aria-hidden', 'true')
    return sep
  }
  const gridRailRowActionsEl = document.createElement('div')
  gridRailRowActionsEl.className = 'datanoa-grid-rail-actions datanoa-grid-rail-row-actions'
  const gridRailActionsEl = document.createElement('div')
  gridRailActionsEl.className = 'datanoa-grid-rail-actions'
  const sepRailTop = createRailSep()
  const sepRailRows = createRailSep()
  const sepRailChanges = createRailSep()
  const railRowActionOrder: ReadonlyArray<HTMLElement> = [
    sepRailRows,
    addRowBtn,
    delRowBtn,
    cloneRowBtn,
  ]
  const railActionOrder: ReadonlyArray<HTMLElement> = [
    sepRailTop,
    dmlPreviewBtn,
    revertBtn,
    submitBtn,
    sepRailChanges,
    columnsBtn,
    importDataBtn,
    exportSelectEl,
  ]

  const moveGridActionGroups = (rail: boolean) => {
    gridActionGroupEl.textContent = ''
    if (rail) {
      gridActionBarEl.hidden = true
      for (const action of railRowActionOrder) {
        gridRailRowActionsEl.appendChild(action)
      }
      gridViewRailEl.appendChild(gridRailRowActionsEl)
      for (const action of railActionOrder) {
        gridRailActionsEl.appendChild(action)
      }
      gridViewRailEl.appendChild(gridRailActionsEl)
    } else {
      gridRailRowActionsEl.remove()
      gridRailActionsEl.remove()
      for (const action of toolbarActionOrder) {
        gridActionGroupEl.appendChild(action)
      }
      gridActionBarEl.hidden = false
    }
  }
  moveGridActionGroups(true)

  const gridPaneMainEl = document.createElement('div')
  gridPaneMainEl.className = 'datanoa-grid-pane-main'

  gridStageEl.appendChild(gridViewRailEl)
  gridStageEl.appendChild(gridPaneMainEl)
  gridAreaEl.appendChild(gridStageEl)

  const resultSetsBarEl = document.createElement('div')
  resultSetsBarEl.className = 'datanoa-result-sets-bar'
  resultSetsBarEl.style.display = 'none'
  bindCtrlWheelHorizontalScroll(resultSetsBarEl)

  const inspectorAreaEl = document.createElement('div')
  inspectorAreaEl.className = 'datanoa-inspector-view'
  inspectorAreaEl.style.display = 'none'

  const erAreaEl = document.createElement('div')
  erAreaEl.className = 'datanoa-er-view'
  erAreaEl.style.display = 'none'

  mainViewEl.appendChild(tableTopbarEl)
  mainViewEl.appendChild(sqlToolbarEl)
  mainViewEl.appendChild(consoleTabsBarEl)
  mainViewEl.appendChild(sqlAreaEl)
  mainViewEl.appendChild(splitResizerEl)
  mainViewEl.appendChild(historyDrawerEl)
  mainViewEl.appendChild(gridSubbarEl)
  mainViewEl.appendChild(gridToolbarEl)
  mainViewEl.appendChild(dmlPreviewEl)
  mainViewEl.appendChild(queryBannerEl)
  mainViewEl.appendChild(aiFixEl)
  mainViewEl.appendChild(resultSetsBarEl)
  mainViewEl.appendChild(gridAreaEl)
  const explainAiEl = document.createElement('div')
  explainAiEl.className = 'datanoa-ai-explain-panel'
  explainAiEl.hidden = true
  mainViewEl.appendChild(explainAiEl)
  mainViewEl.appendChild(valueInspectorEl)
  mainViewEl.appendChild(inspectorAreaEl)
  mainViewEl.appendChild(erAreaEl)

  workspaceBody.appendChild(sidebarEl)
  workspaceBody.appendChild(mainViewEl)

  // 3. Status Bar
  const statusBar = document.createElement('div')
  statusBar.className = 'datanoa-status-bar'

  const statusStateEl = document.createElement('span')
  statusStateEl.className = 'datanoa-status-state'
  const initialStatusText = t('studio.status.ready')
  statusStateEl.textContent = initialStatusText
  statusStateEl.title = initialStatusText

  const vimModePillEl = document.createElement('span')
  vimModePillEl.className = 'datanoa-vim-mode-pill'
  vimModePillEl.style.display = 'none'
  vimModePillEl.textContent = 'NORMAL' // i18n-ignore: Vim mode indicator badge

  const statusSelectionEl = document.createElement('button')
  statusSelectionEl.type = 'button'
  statusSelectionEl.className = 'datanoa-status-selection'
  statusSelectionEl.style.display = 'none'

  const statusMetricsEl = document.createElement('span')
  statusMetricsEl.className = 'datanoa-status-metrics'
  const initialMetricsText = t('studio.result.zeroRows')
  statusMetricsEl.textContent = initialMetricsText
  statusMetricsEl.title = initialMetricsText

  const statusActionsEl = document.createElement('div')
  statusActionsEl.className = 'datanoa-status-actions'

  const aiBtn = document.createElement('button')
  aiBtn.type = 'button'
  aiBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-ai-toolbar-btn datanoa-status-ai-btn tone-neutral'
  renderAiStatusButtonContent(aiBtn, null)

  const mcpBtn = document.createElement('button')
  mcpBtn.type = 'button'
  mcpBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-mcp-btn'
  mcpBtn.dataset.mcpStatus = 'off'
  const mcpLabelEl = document.createElement('span')
  mcpLabelEl.className = 'datanoa-mcp-btn-label'
  const mcpDotEl = document.createElement('span')
  mcpDotEl.className = 'datanoa-mcp-dot tone-neutral'
  mcpDotEl.setAttribute('aria-hidden', 'true')
  mcpBtn.appendChild(createMcpServerIconSvg(12))
  mcpBtn.appendChild(mcpLabelEl)
  mcpBtn.appendChild(mcpDotEl)

  const langBtn = document.createElement('button')
  langBtn.type = 'button'
  langBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-lang-btn'
  langBtn.setAttribute('aria-haspopup', 'menu')
  langBtn.setAttribute('aria-expanded', 'false')
  const langCodeEl = document.createElement('span')
  langCodeEl.className = 'datanoa-lang-btn-code'
  langBtn.appendChild(createGlobeIconSvg(12))
  langBtn.appendChild(langCodeEl)

  const shortcutsBtn = document.createElement('button')
  shortcutsBtn.type = 'button'
  shortcutsBtn.className = 'datanoa-btn datanoa-btn-sm'
  shortcutsBtn.textContent = '?'

  const logsBtn = document.createElement('button')
  logsBtn.type = 'button'
  logsBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-logs-btn'
  const logsLabelEl = document.createElement('span')
  logsLabelEl.className = 'datanoa-logs-btn-label'
  const logsDotEl = document.createElement('span')
  logsDotEl.className = 'datanoa-logs-dot'
  logsDotEl.setAttribute('aria-hidden', 'true')
  logsDotEl.hidden = true
  logsBtn.appendChild(createLogsIconSvg(12))
  logsBtn.appendChild(logsLabelEl)
  logsBtn.appendChild(logsDotEl)

  const feedbackBtn = document.createElement('button')
  feedbackBtn.type = 'button'
  feedbackBtn.className = 'datanoa-btn datanoa-btn-sm datanoa-feedback-btn'

  const refreshStaticLabels = (): void => {
    sidebarToggleBtn.title = t('studio.explorer.switchTitle')
    sidebarToggleBtn.setAttribute('aria-label', t('studio.explorer.switchAria'))
    brandLogo.alt = t('studio.brand.name')
    brandText.textContent = t('studio.brand.windowTitle')
    connSelectEl.setAttribute('aria-label', t('studio.conn.activeTitle'))
    const emptyConnOpt = connSelectEl.querySelector('option[value=""]')
    if (emptyConnOpt) emptyConnOpt.textContent = t('studio.conn.selectPlaceholder')
    roBadgeEl.title = t('studio.conn.roBadgeTitle')
    addConnBtn.textContent = t('studio.conn.addBtn')
    addConnBtn.title = t('studio.conn.addTitle')
    editConnBtn.textContent = t('common.edit')
    editConnBtn.title = t('studio.conn.editTitle')
    const setLocalizedButtonLabel = (btn: HTMLButtonElement, label: string): void => {
      if (!updateLoadingButtonOriginalLabel(btn, label)) {
        btn.textContent = label
      }
    }
    setLocalizedButtonLabel(runBtn, t('studio.toolbar.execute'))
    setLocalizedButtonLabel(runAllBtn, t('studio.toolbar.executeAll'))
    runAllBtn.title = t('studio.toolbar.executeAllTitle')
    setLocalizedButtonLabel(explainBtn, t('studio.toolbar.explain'))
    formatSqlBtn.textContent = t('studio.toolbar.formatSql')
    formatSqlBtn.title = t('studio.toolbar.formatSqlTitle')
    setLocalizedButtonLabel(cancelQueryBtn, t('common.cancel'))
    historyBtn.textContent = t('studio.toolbar.history')
    savedQueriesBtn.textContent = t('studio.toolbar.saved')
    savedQueriesBtn.title = t('studio.toolbar.savedTitle')
    setLocalizedButtonLabel(refreshBtn, t('common.refresh'))
    findSqlBtn.textContent = t('studio.toolbar.find')
    findSqlBtn.title = t('studio.toolbar.findTitle')
    splitTabBtn.textContent = t('studio.toolbar.viewSplit')
    gridTabBtn.textContent = t('studio.toolbar.viewGrid')
    sqlTabBtn.textContent = t('studio.toolbar.viewSql')
    inspectorTabBtn.textContent = t('studio.toolbar.viewInspector')
    erTabBtn.textContent = t('studio.toolbar.viewEr')
    erTabBtn.title = t('studio.toolbar.viewErTitle')
    cautionStripCloseBtn.setAttribute('aria-label', t('studio.caution.dismissLabel'))
    cautionStripCloseBtn.title = t('studio.caution.dismissLabel')
    searchInputEl.placeholder = t('studio.sidebar.filterPlaceholder')
    schemaSelectEl.title = t('studio.sidebar.activeSchemaTitle')
    schemaSelectEl.setAttribute('aria-label', t('studio.sidebar.activeSchemaAria'))
    setLocalizedButtonLabel(exportDdlBtn, t('studio.ddl.exportBtn'))
    exportDdlBtn.title = t('studio.ddl.exportBtnTitle')
    newTableBtn.textContent = t('studio.sidebar.newTableBtn')
    newTableBtn.title = t('studio.sidebar.newTableTitle')
    topbarSchemaSelectEl.title = t('studio.sidebar.activeSchemaTitle')
    topbarSchemaSelectEl.setAttribute('aria-label', t('studio.topbar.schemaAria'))
    topbarFilterInputEl.placeholder = t('studio.sidebar.filterPlaceholder')
    topbarPrevBtn.title = t('studio.topbar.scrollLeft')
    topbarNextBtn.title = t('studio.topbar.scrollRight')
    topbarAllBtn.title = t('studio.topbar.allTitle')
    topbarNewTableBtn.textContent = t('studio.topbar.newTable')
    topbarNewTableBtn.title = t('studio.sidebar.newTableTitle')
    splitResizerEl.setAttribute('aria-label', t('studio.resizer.ariaLabel'))
    splitResizerEl.title = t('studio.resizer.title')
    historyTitle.textContent = t('studio.history.drawerTitle')
    historySearchEl.placeholder = t('studio.history.filterPlaceholder')
    setLocalizedButtonLabel(clearHistoryBtn, t('common.clear'))
    closeHistoryBtn.textContent = t('common.close')
    const addRowLabel = t('studio.toolbar.addRow')
    setGridRailButtonLabel(addRowBtn, addRowLabel)
    addRowBtn.title = addRowLabel
    addRowBtn.setAttribute('aria-label', addRowLabel)
    const delRowLabel = t('studio.grid.delRowSingle')
    setGridRailButtonLabel(delRowBtn, delRowLabel)
    delRowBtn.title = delRowLabel
    delRowBtn.setAttribute('aria-label', delRowLabel)
    const cloneLabel = t('studio.toolbar.clone')
    setGridRailButtonLabel(cloneRowBtn, cloneLabel)
    cloneRowBtn.title = cloneLabel
    cloneRowBtn.setAttribute('aria-label', cloneLabel)
    setGridRailButtonLabel(inspectCellBtn, t('studio.toolbar.editCell'))
    inspectCellBtn.title = t('studio.toolbar.editCellTitle')
    inspectCellBtn.setAttribute('aria-label', t('studio.toolbar.editCell'))
    const dmlPreviewLabel = t('studio.toolbar.dmlPreview')
    setGridRailButtonLabel(dmlPreviewBtn, dmlPreviewLabel)
    dmlPreviewBtn.title = dmlPreviewLabel
    dmlPreviewBtn.setAttribute('aria-label', dmlPreviewLabel)
    const submitLabel = t('studio.toolbar.submitBtn', { count: 0 })
    setGridRailButtonLabel(submitBtn, submitLabel)
    submitBtn.title = submitLabel
    submitBtn.setAttribute('aria-label', submitLabel)
    const revertLabel = t('studio.toolbar.revert')
    setGridRailButtonLabel(revertBtn, revertLabel)
    revertBtn.title = revertLabel
    revertBtn.setAttribute('aria-label', revertLabel)
    const transposeLabel = t('studio.toolbar.transpose').replace(/^⇄\s*/, '')
    setGridRailButtonLabel(transposeBtn, transposeLabel)
    transposeBtn.title = transposeLabel
    transposeBtn.setAttribute('aria-label', transposeLabel)
    const columnsLabel = t('studio.toolbar.columns')
    setGridRailButtonLabel(columnsBtn, columnsLabel)
    columnsBtn.title = t('studio.toolbar.columnsTitle')
    columnsBtn.setAttribute('aria-label', columnsLabel)
    setGridRailButtonLabel(editTableBtn, t('studio.toolbar.editTable'))
    editTableBtn.title = t('studio.toolbar.editTableTitle')
    editTableBtn.setAttribute('aria-label', t('studio.toolbar.editTable'))
    setGridRailButtonLabel(tableViewBtn, t('studio.gridRail.tableView'))
    tableViewBtn.title = t('studio.gridRail.tableViewTitle')
    tableViewBtn.setAttribute('aria-label', t('studio.gridRail.tableView'))
    gridViewRailEl.setAttribute('aria-label', t('studio.gridRail.ariaLabel'))
    const isRailLayout = gridRailToggleBtn.getAttribute('aria-pressed') !== 'false'
    const railToggleTitle = isRailLayout
      ? t('studio.gridRail.switchToToolbarTitle')
      : t('studio.gridRail.switchToRailTitle')
    gridRailToggleBtn.title = railToggleTitle
    gridRailToggleBtn.setAttribute('aria-label', railToggleTitle)
    const importLabel = t('studio.toolbar.import')
    setGridRailButtonLabel(importDataBtn, importLabel)
    importDataBtn.title = t('studio.toolbar.importTitle')
    importDataBtn.setAttribute('aria-label', importLabel)
    exportSelectEl.setAttribute('aria-label', t('studio.export.formatSelectTitle'))
    const isGridPaneCollapsed = toggleGridPaneBtn.getAttribute('aria-expanded') === 'false'
    const togglePaneTitle = isGridPaneCollapsed
      ? t('studio.grid.expandPaneTitle')
      : t('studio.grid.collapsePaneTitle')
    toggleGridPaneBtn.title = togglePaneTitle
    toggleGridPaneBtn.setAttribute('aria-label', togglePaneTitle)
    batchModeBtn.title = t('studio.tx.modeToggleTitle')
    prevBtn.textContent = t('studio.grid.prev')
    nextBtn.textContent = t('studio.grid.next')
    pageSizeSelectEl.setAttribute('aria-label', t('studio.grid.rowsPerPageAria'))
    pageSizeSelectEl.title = t('studio.grid.rowsPerPageAria')
    for (const opt of Array.from(pageSizeSelectEl.options || [])) {
      opt.textContent = t('studio.grid.rowsPerPageLabel', {
        size: formatNumber(Number(opt.value)),
      })
    }
    whereInputEl.placeholder = t('studio.filter.wherePlaceholder')
    orderByInputEl.placeholder = t('studio.filter.orderPlaceholder')
    filterBtn.textContent = t('studio.filter.applyBtn')
    clearFilterBtn.title = t('studio.filter.clearTitle')
    clearFilterBtn.setAttribute('aria-label', t('studio.filter.clearTitle'))
    const isFindMode = searchModeBtn.getAttribute('aria-pressed') === 'true'
    searchModeBtn.textContent = isFindMode
      ? t('studio.filter.modeFind')
      : t('studio.filter.modeFilter')
    searchModeBtn.title = t('studio.filter.modeTitle')
    clientSearchEl.placeholder = isFindMode
      ? t('studio.filter.searchFindPlaceholder')
      : t('studio.filter.searchRowsPlaceholder')
    findPrevBtn.title = t('studio.filter.prevMatchTitle')
    findNextBtn.title = t('studio.filter.nextMatchTitle')
    dmlHeadTitle.textContent = t('studio.dml.previewTitle')
    setLocalizedButtonLabel(dmlApplyBtn, t('studio.dml.applyBtn'))
    dmlCopyBtn.textContent = t('studio.dml.copySqlBtn')
    dmlCloseBtn.textContent = t('common.close')
    queryBannerRetryBtn.textContent = t('common.retry')
    queryBannerEditConnBtn.textContent = t('studio.banner.editConnection')
    queryBannerBackBtn.textContent = t('studio.banner.backToTable')
    queryBannerFixAiBtn.textContent = t('studio.banner.fixWithAi')
    queryBannerFixAiBtn.title = t('studio.banner.fixWithAiTitle')
    queryBannerCopyBtn.textContent = t('studio.banner.copyError')
    queryBannerReportBtn.textContent = t('studio.banner.reportIssue')
    queryBannerReportBtn.title = t('studio.banner.reportIssueTitle')
    queryBannerCloseBtn.textContent = t('studio.banner.dismiss')
    statusSelectionEl.title = t('studio.status.selectionCopyTitle')
    mcpLabelEl.textContent = t('studio.mcp.statusBtn')
    mcpBtn.title = t('studio.mcp.statusBtnTitle')
    mcpBtn.setAttribute('aria-label', t('studio.mcp.statusBtnTitle'))
    langCodeEl.textContent = getLocale().toUpperCase()
    const defaultLangTitle = t('common.language.title')
    langBtn.title = defaultLangTitle
    langBtn.setAttribute('aria-label', defaultLangTitle)
    shortcutsBtn.title = t('studio.shortcuts.statusBtnTitle')
    shortcutsBtn.setAttribute('aria-label', t('studio.shortcuts.statusBtnAria'))
    logsLabelEl.textContent = t('studio.logs.statusBtn')
    logsBtn.title = t('studio.logs.statusBtnTitle')
    logsBtn.setAttribute('aria-label', t('studio.logs.statusBtnTitle'))
    feedbackBtn.textContent = t('studio.feedback.statusBtn')
    feedbackBtn.title = t('studio.feedback.statusBtnTitle')
    feedbackBtn.setAttribute('aria-label', t('studio.feedback.statusBtnTitle'))
  }
  refreshStaticLabels()

  statusActionsEl.appendChild(aiBtn)
  statusActionsEl.appendChild(mcpBtn)
  statusActionsEl.appendChild(langBtn)
  statusActionsEl.appendChild(shortcutsBtn)
  statusActionsEl.appendChild(logsBtn)
  statusActionsEl.appendChild(feedbackBtn)

  statusBar.appendChild(statusStateEl)
  statusBar.appendChild(vimModePillEl)
  statusBar.appendChild(statusSelectionEl)
  statusBar.appendChild(statusMetricsEl)
  statusBar.appendChild(statusActionsEl)

  rootEl.appendChild(toolbar)
  rootEl.appendChild(cautionStripEl)
  rootEl.appendChild(workspaceBody)
  rootEl.appendChild(statusBar)

  return {
    rootEl,
    sidebarEl,
    sidebarToggleBtn,
    connLogoEl,
    connSelectEl,
    envPillEl,
    roBadgeEl,
    addConnBtn,
    editConnBtn,
    cautionStripEl,
    cautionStripTextEl,
    cautionStripCloseBtn,
    runBtn,
    runAllBtn,
    explainBtn,
    formatSqlBtn,
    cancelQueryBtn,
    historyBtn,
    savedQueriesBtn,
    findSqlBtn,
    aiBtn,
    refreshBtn,
    sqlToolbarEl,
    tabButtons,
    searchInputEl,
    newTableBtn,
    schemaSelectEl,
    exportDdlBtn,
    sidebarListEl,
    mainViewEl,
    tableTopbarEl,
    topbarSchemaWrapEl,
    topbarSchemaSelectEl,
    topbarFilterInputEl,
    topbarCountEl,
    topbarPrevBtn,
    topbarTrackEl,
    topbarNextBtn,
    topbarAllBtn,
    topbarNewTableBtn,
    sqlAreaEl,
    consoleTabsBarEl,
    splitResizerEl,
    historyDrawerEl,
    historySearchEl,
    clearHistoryBtn,
    closeHistoryBtn,
    historyListEl,
    gridSubbarEl,
    gridActionBarEl,
    gridSubbarTitleEl,
    addRowBtn,
    delRowBtn,
    cloneRowBtn,
    inspectCellBtn,
    dmlPreviewBtn,
    submitBtn,
    revertBtn,
    transposeBtn,
    columnsBtn,
    editTableBtn,
    importDataBtn,
    exportSelectEl,
    gridRailToggleBtn,
    toggleGridPaneBtn,
    gridActionsEl: gridActions,
    gridStageEl,
    gridViewRailEl,
    moveGridActionGroups,
    gridPaneMainEl,
    tableViewBtn,
    batchModeBtn,
    prevBtn,
    gridPageInfoEl,
    nextBtn,
    pageSizeSelectEl,
    gridToolbarEl,
    whereInputEl,
    orderByInputEl,
    filterBtn,
    clearFilterBtn,
    searchModeBtn,
    clientSearchEl,
    findCountEl,
    findPrevBtn,
    findNextBtn,
    dmlPreviewEl,
    dmlApplyBtn,
    dmlCopyBtn,
    dmlCloseBtn,
    dmlPreviewPreEl,
    queryBannerEl,
    queryBannerTitleEl,
    queryBannerDetailEl,
    queryBannerRetryBtn,
    queryBannerEditConnBtn,
    queryBannerBackBtn,
    queryBannerFixAiBtn,
    queryBannerCopyBtn,
    queryBannerReportBtn,
    queryBannerCloseBtn,
    aiFixEl,
    gridAreaEl,
    explainAiEl,
    resultSetsBarEl,
    inspectorAreaEl,
    erAreaEl,
    statusStateEl,
    vimModePillEl,
    statusSelectionEl,
    statusMetricsEl,
    mcpBtn,
    langBtn,
    shortcutsBtn,
    logsBtn,
    feedbackBtn,
    refreshStaticLabels,
  }
}
