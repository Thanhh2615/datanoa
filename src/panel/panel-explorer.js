// src/panel/panel-explorer.js
// Side Panel Schema Explorer tree, SQL snippet generator, row counter, and unified context menu

import {
  ENGINE_BY_ID,
  quoteIdent,
  formatSqlLiteral,
  formatDdlForDisplay,
  formatConnectionScopedMessage,
  buildSelectPreviewQuery as buildCoreSelectPreviewQuery,
  buildCountQueryForDialect,
  buildQueryTemplateForDialect,
} from './panel-core.js'
import { getDriverCapabilities } from '../shared-driver-capabilities.js'
import {
  $,
  setDbLogoElement,
  rpc,
  makeTableKey,
  createEnvBadge,
  getFolderSvgMarkup,
} from './panel-utils.js'
import {
  UNGROUPED_FOLDER_ORDER_KEY,
  normalizeConnectionFolderKey,
  getConnectionReorderBounds,
  computeReorderedFolderIds,
  computeMovedFolderIds,
  getConnectionFolderOrderKeys,
  sortFoldersByOrder,
  getFolderReorderBounds,
  computeReorderedFolders,
  computeMovedFolders,
} from '../shared-connection-order.js'
import { formatNumber, t, tp } from '../shared-i18n.js'
import { formatCompactRowCountEstimate, resolveColumnTypeBadge } from '../shared-table-display.js'

export function getExplorerObjectGroupLabel(driver) {
  if (driver === 'redis') return t('panel.explorer.keyspaces')
  if (driver === 'mongodb') return t('panel.explorer.collections')
  return t('panel.explorer.tables')
}

export function buildCountQueryForObject(conn, obj) {
  return buildCountQueryForDialect(conn?.driver || 'sqlite', obj?.schema, obj?.name)
}

function buildSelectPreviewQuery(conn, obj) {
  return buildCoreSelectPreviewQuery(conn?.driver || 'sqlite', obj.name, obj.schema)
}

export function generateSqlForTable(kind, conn, obj, details) {
  const driver = conn?.driver || 'sqlite'
  return buildQueryTemplateForDialect(
    kind,
    driver,
    obj?.schema,
    obj?.name,
    details?.columns || [],
    details?.primaryKey || []
  )
}

export function closeContextMenu() {
  const menu = $('contextMenu')
  if (!menu) return
  menu.hidden = true
  menu.textContent = ''
}

export function createPanelExplorerController(ctx) {
  const {
    state,
    QUERY_TIMEOUT_MS,
    getActiveConn,
    getConnById,
    isSubmittingChanges,
    getDataGridSel,
    getActiveTableKey,
    getPinnedColsSet,
    activateConnection,
    loadSchema,
    selectTableAndOpen,
    showBanner,
    showConnectionBanner,
    copyText,
    exportCurrentDataPage,
    exportCurrentSqlResult,
    openSqlCellInspector,
    renderValueInspector,
    renderStagingBar,
    copyDataSelection,
    copySqlSelection,
    triggerPanelPasteSmart,
    triggerPanelPasteNewRows,
    isActiveDataObjectView,
    addBlankDataRow,
    bulkSetSelectedCellsValue,
    openBulkFillModal,
    applyQuickWhere,
    jumpToForeignKeyTarget,
    cloneSelectedRows,
    toggleDeleteSelectedRows,
    toggleColumnPinned,
    toggleColumnHidden,
    autoFitDataColumn,
    switchTab,
    openFullStudio,
    getCurrentWorkspaceId = () => '',
    getCurrentWorkspaceAlias = () => '',
    openDangerTableModal,
    openCreateTableModal,
    persistActiveConnectionId,
    renderConnectionsBar,
    renderSqlSafetyBanner,
    resetSqlSafetyBannerDismissal,
    setSqlText,
    insertSqlAtCursor,
    populateFormFromProfile,
    openDeleteConfirmModal,
    savePanelViewState,
    reorderConnectionsInFolder,
    reorderFolders,
  } = ctx

  let countRowsSeq = 0
  let sqlGenSeq = 0
  const announcedSchemaErrors = new Map()
  let activeDrag = null
  let dropIndicator = null
  let pendingFocusTarget = null

  function clearDropIndicator() {
    if (!dropIndicator) return
    dropIndicator.rowEl?.classList?.remove('is-drop-before', 'is-drop-after')
    dropIndicator = null
  }

  function clearActiveDrag() {
    clearDropIndicator()
    if (activeDrag?.rowEl) {
      activeDrag.rowEl.classList.remove('is-dragging')
    }
    activeDrag = null
  }

  function setDropIndicator(rowEl, placement) {
    if (dropIndicator && dropIndicator.rowEl === rowEl && dropIndicator.placement === placement) {
      return
    }
    clearDropIndicator()
    rowEl.classList.add(placement === 'before' ? 'is-drop-before' : 'is-drop-after')
    dropIndicator = { rowEl, placement }
  }

  function resolveDropPlacement(connItem, clientY) {
    const rect =
      typeof connItem.getBoundingClientRect === 'function' ? connItem.getBoundingClientRect() : null
    const midpoint = rect ? rect.top + rect.height / 2 : 0
    return clientY < midpoint ? 'before' : 'after'
  }

  function getFolderCollapseKey(folderOrderKey) {
    return folderOrderKey === UNGROUPED_FOLDER_ORDER_KEY
      ? `builtin:${UNGROUPED_FOLDER_ORDER_KEY}`
      : `folder:${folderOrderKey}`
  }

  function isFolderSectionCollapsed(folderOrderKey) {
    const collapsed = state.collapsedFolders
    if (!collapsed) return false
    const sectionKey = getFolderCollapseKey(folderOrderKey)
    if (collapsed.has(sectionKey)) return true
    if (folderOrderKey === UNGROUPED_FOLDER_ORDER_KEY) {
      return collapsed.has(UNGROUPED_FOLDER_ORDER_KEY) || collapsed.has('General (Ungrouped)')
    }
    if (folderOrderKey !== 'General (Ungrouped)') {
      return collapsed.has(folderOrderKey)
    }
    return false
  }

  function toggleFolderSectionCollapsed(folderOrderKey) {
    if (!state.collapsedFolders) state.collapsedFolders = new Set()
    const sectionKey = getFolderCollapseKey(folderOrderKey)
    if (isFolderSectionCollapsed(folderOrderKey)) {
      state.collapsedFolders.delete(sectionKey)
      if (folderOrderKey === UNGROUPED_FOLDER_ORDER_KEY) {
        state.collapsedFolders.delete(UNGROUPED_FOLDER_ORDER_KEY)
        state.collapsedFolders.delete('General (Ungrouped)')
      } else if (folderOrderKey !== 'General (Ungrouped)') {
        state.collapsedFolders.delete(folderOrderKey)
      }
    } else {
      state.collapsedFolders.add(sectionKey)
    }
  }

  function getFolderOrderKeys() {
    return getConnectionFolderOrderKeys(state.connections)
  }

  function moveConnectionDirection(connectionId, direction, focusTarget = 'row') {
    if (state.filter.trim().length > 0) return
    if (typeof reorderConnectionsInFolder !== 'function') return
    const plan = computeMovedFolderIds(state.connections, connectionId, direction)
    if (!plan.ok || !plan.changed) return
    if (focusTarget === 'row' || focusTarget === 'menu') {
      pendingFocusTarget = { kind: 'connection', connectionId, onMenuBtn: focusTarget === 'menu' }
    }
    void reorderConnectionsInFolder(plan.folder, plan.orderedIds)
  }

  function moveFolderDirection(folderOrderKey, direction, focusTarget = 'row') {
    if (state.filter.trim().length > 0) return
    if (typeof reorderFolders !== 'function') return
    const folderKeys = getFolderOrderKeys()
    const plan = computeMovedFolders(folderKeys, folderOrderKey, direction, state.folderOrder)
    if (!plan.ok || !plan.changed) return
    if (focusTarget === 'row' || focusTarget === 'menu') {
      pendingFocusTarget = { kind: 'folder', folderOrderKey, onMenuBtn: focusTarget === 'menu' }
    }
    void reorderFolders(plan.orderedFolders)
  }

  function reportConnectionError(connectionId, connObj, msg) {
    if (typeof showConnectionBanner === 'function') {
      showConnectionBanner(connectionId, msg, 'danger')
    } else {
      showBanner(formatConnectionScopedMessage(connObj, msg), 'danger')
    }
  }

  async function countRowsForTable(conn, obj) {
    if (!conn || !obj || conn.driver === 'redis') return
    const reqSeq = ++countRowsSeq
    const targetConnId = conn.id
    const isMongo = conn.driver === 'mongodb'
    const sql = buildCountQueryForObject(conn, obj)
    showBanner(
      t(isMongo ? 'panel.explorer.countingDocs' : 'panel.explorer.countingRows', {
        name: obj.name,
      }),
      'neutral'
    )
    try {
      const res = await rpc(
        'query.run',
        {
          connectionId: targetConnId,
          queryId: `panel_count_${Date.now()}`,
          sql,
          maxRows: 1,
        },
        { timeoutMs: QUERY_TIMEOUT_MS }
      )
      if (reqSeq !== countRowsSeq || !getConnById(targetConnId)) return
      const cnt = res?.rows?.[0]?.[0]
      const countNum = typeof cnt === 'number' ? cnt : Number(cnt) || 0
      if (obj.kind === 'table' || obj.kind === 'materialized_view') {
        obj.estimatedRows = Math.max(0, Math.round(countNum))
        renderExplorer()
      }
      showBanner(
        tp(
          isMongo ? 'panel.explorer.countResultDocs' : 'panel.explorer.countResultRows',
          countNum,
          { name: obj.name, count: formatNumber(countNum) }
        ),
        'success'
      )
    } catch (err) {
      if (reqSeq !== countRowsSeq || !getConnById(targetConnId)) return
      const msg = t('panel.explorer.countFailed', { name: obj.name, error: err?.message || err })
      reportConnectionError(targetConnId, conn, msg)
    }
  }

  function renderExplorer() {
    const empty = $('explorerEmpty')
    const filterWrap = $('schemaFilterWrap')
    const container = $('schemaTreeContainer')
    clearActiveDrag()

    const activeEl = typeof document !== 'undefined' ? document.activeElement : null
    let restoreFocus = pendingFocusTarget
    if (
      !restoreFocus &&
      activeEl &&
      typeof container.contains === 'function' &&
      container.contains(activeEl)
    ) {
      const focusedConnItem =
        typeof activeEl.closest === 'function' ? activeEl.closest('.tree-conn-item') : null
      const focusedRow =
        focusedConnItem && typeof focusedConnItem.closest === 'function'
          ? focusedConnItem.closest('.tree-row[data-connection-id]')
          : null
      if (focusedRow?.dataset?.connectionId) {
        restoreFocus = {
          kind: 'connection',
          connectionId: focusedRow.dataset.connectionId,
          onMenuBtn: Boolean(
            typeof activeEl.closest === 'function' && activeEl.closest('.tree-actions')
          ),
        }
      } else {
        const focusedFolderItem =
          typeof activeEl.closest === 'function' ? activeEl.closest('.tree-folder-item') : null
        const focusedFolderGroup =
          focusedFolderItem && typeof focusedFolderItem.closest === 'function'
            ? focusedFolderItem.closest('.tree-folder-group[data-folder-order-key]') ||
              focusedFolderItem.closest('.tree-folder-group[data-folder-name]')
            : null
        const focusedFolderKey =
          focusedFolderGroup?.dataset?.folderOrderKey || focusedFolderGroup?.dataset?.folderName
        if (focusedFolderKey) {
          restoreFocus = {
            kind: 'folder',
            folderOrderKey: focusedFolderKey,
            onMenuBtn: Boolean(
              typeof activeEl.closest === 'function' && activeEl.closest('.tree-actions')
            ),
          }
        }
      }
    }
    pendingFocusTarget = null

    const restoreFocusedTarget = () => {
      if (!restoreFocus) return
      if (restoreFocus.kind === 'connection') {
        const rows = container.querySelectorAll('.tree-row[data-connection-id]')
        for (const row of rows) {
          if (row?.dataset?.connectionId !== restoreFocus.connectionId) continue
          const targetEl = restoreFocus.onMenuBtn
            ? row.querySelector('.tree-conn-item .tree-actions .mini-btn') ||
              row.querySelector('.tree-conn-item')
            : row.querySelector('.tree-conn-item')
          targetEl?.focus?.()
          break
        }
        return
      }
      if (restoreFocus.kind === 'folder') {
        const groups = container.querySelectorAll('.tree-folder-group[data-folder-order-key]')
        for (const group of groups) {
          if (group?.dataset?.folderOrderKey !== restoreFocus.folderOrderKey) continue
          const folderHeadEl = group.querySelector('.tree-folder-item')
          const targetEl = restoreFocus.onMenuBtn
            ? folderHeadEl?.querySelector('.tree-actions .mini-btn') || folderHeadEl
            : folderHeadEl
          targetEl?.focus?.()
          break
        }
      }
    }

    container.textContent = ''
    if (!state.collapsedFolders) {
      state.collapsedFolders = new Set()
    }

    if (state.initialBootLoading && state.connections.length === 0) {
      empty.hidden = true
      filterWrap.hidden = true
      for (let i = 0; i < 4; i++) {
        const skRow = document.createElement('div')
        skRow.className = 'tree-item tree-conn-item'
        skRow.style.cursor = 'default'
        const bar = document.createElement('div')
        bar.className = 'panel-skeleton-bar'
        bar.style.width = `${55 + (i % 3) * 14}%`
        skRow.appendChild(bar)
        container.appendChild(skRow)
      }
      return
    }

    if (state.connections.length === 0) {
      empty.hidden = false
      filterWrap.hidden = true
      return
    }
    empty.hidden = true
    filterWrap.hidden = false

    const q = state.filter.trim().toLowerCase()
    const workspaceId = getCurrentWorkspaceId()
    const workspaceAlias = getCurrentWorkspaceAlias()
    const folderCounts = new Map()
    for (const c of state.connections) {
      const fk = normalizeConnectionFolderKey(c?.folder)
      folderCounts.set(fk, (folderCounts.get(fk) || 0) + 1)
    }
    let hasAnyReorderableRow = false
    if (!q) {
      for (const count of folderCounts.values()) {
        if (count > 1) {
          hasAnyReorderableRow = true
          break
        }
      }
    }

    const createConnectionErrorBlock = (conn, schemaErr) => {
      const errBox = document.createElement('div')
      errBox.className = 'tree-conn-error'
      const prevAnnounced = announcedSchemaErrors.get(conn.id)
      if (!q && prevAnnounced !== schemaErr) {
        errBox.setAttribute('role', 'alert')
        announcedSchemaErrors.set(conn.id, schemaErr)
      }

      const errHead = document.createElement('div')
      errHead.className = 'tree-conn-error-head'

      const errIcon = document.createElement('span')
      errIcon.className = 'tree-conn-error-icon'
      errIcon.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>'

      const errMsg = document.createElement('span')
      errMsg.className = 'tree-conn-error-msg'
      errMsg.textContent = schemaErr

      errHead.append(errIcon, errMsg)
      errBox.appendChild(errHead)

      const errActions = document.createElement('div')
      errActions.className = 'tree-conn-error-actions'

      const isReloading = state.schemaLoading.has(conn.id)
      const retryBtn = document.createElement('button')
      retryBtn.type = 'button'
      retryBtn.className = 'mini-btn'
      retryBtn.dataset.action = 'retry-schema'
      retryBtn.textContent = isReloading ? t('panel.explorer.retrying') : t('common.retry')
      retryBtn.disabled = isReloading
      if (isReloading) retryBtn.setAttribute('aria-busy', 'true')
      retryBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (state.schemaLoading.has(conn.id)) return
        void loadSchema(conn.id)
      })
      errActions.appendChild(retryBtn)

      const isEditable = !ENGINE_BY_ID[conn.driver]?.studioOnly
      if (isEditable) {
        const editBtn = document.createElement('button')
        editBtn.type = 'button'
        editBtn.className = 'mini-btn'
        editBtn.dataset.action = 'edit-connection'
        editBtn.textContent = t('common.edit')
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          const latest = getConnById(conn.id) || conn
          populateFormFromProfile(latest, 'edit')
        })
        errActions.appendChild(editBtn)
      }

      errBox.appendChild(errActions)
      return errBox
    }

    const buildConnectionRow = (conn) => {
      const objects = state.schemaObjects[conn.id] || []
      const connSchemas = new Set(objects.map((o) => o.schema || '').filter(Boolean))
      const hasMultiSchemas = connSchemas.size > 1
      const matchingObjs = objects.filter((o) => {
        if (!q) return true
        if (o.name.toLowerCase().includes(q)) return true
        if (o.schema && `${o.schema}.${o.name}`.toLowerCase().includes(q)) return true
        const d = state.tableDetails[makeTableKey(conn.id, o.name, o.schema)]
        return Boolean(d?.columns?.some((c) => c.name.toLowerCase().includes(q)))
      })
      const folderStr = (conn.folder || '').trim().toLowerCase()
      const connMatches =
        !q ||
        conn.name.toLowerCase().includes(q) ||
        conn.driver.toLowerCase().includes(q) ||
        folderStr.includes(q)
      if (q && !connMatches && matchingObjs.length === 0) return null

      const isConnOpen = state.expandedConns.has(conn.id) || (Boolean(q) && matchingObjs.length > 0)
      const schemaErr =
        typeof state.schemaErrors?.[conn.id] === 'string' ? state.schemaErrors[conn.id] : ''
      const folderKey = normalizeConnectionFolderKey(conn.folder)
      const canReorderRow = !q && (folderCounts.get(folderKey) || 0) > 1
      const connRow = document.createElement('div')
      connRow.className = 'tree-row'
      connRow.dataset.connectionId = conn.id
      connRow.dataset.folderKey = folderKey

      const connItem = document.createElement('div')
      connItem.className = `tree-item tree-conn-item${state.activeConnectionId === conn.id ? ' active' : ''}${schemaErr ? ' has-error' : ''}${canReorderRow ? ' is-reorderable' : ''}`
      connItem.setAttribute('role', 'button')
      connItem.tabIndex = 0
      let connTitle = `${conn.name} (${conn.driver})`
      if (conn.folder) {
        connTitle = t('panel.explorer.connTitleFolder', { base: connTitle, folder: conn.folder })
      }
      if (schemaErr) {
        connTitle = t('panel.explorer.connTitleError', { base: connTitle, error: schemaErr })
      }
      connItem.title = connTitle
      if (canReorderRow) {
        connItem.draggable = true
        connItem.setAttribute('draggable', 'true')
        const grip = document.createElement('span')
        grip.className = 'tree-drag-handle'
        grip.setAttribute('aria-hidden', 'true')
        grip.title = t('panel.explorer.dragReorderConnTitle')
        grip.innerHTML =
          '<svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor" aria-hidden="true"><circle cx="3" cy="2" r="1"></circle><circle cx="7" cy="2" r="1"></circle><circle cx="3" cy="6" r="1"></circle><circle cx="7" cy="6" r="1"></circle><circle cx="3" cy="10" r="1"></circle><circle cx="7" cy="10" r="1"></circle></svg>'
        connItem.appendChild(grip)
      } else if (hasAnyReorderableRow) {
        const spacer = document.createElement('span')
        spacer.className = 'tree-drag-spacer'
        spacer.setAttribute('aria-hidden', 'true')
        connItem.appendChild(spacer)
      }

      const chev = document.createElement('span')
      chev.className = `tree-chevron${isConnOpen ? ' open' : ''}`
      chev.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>'

      const logo = document.createElement('span')
      setDbLogoElement(logo, conn.driver, 14)

      const nameEl = document.createElement('span')
      nameEl.className = 'tree-name'
      nameEl.textContent = conn.name

      connItem.append(chev, logo, nameEl)

      if (schemaErr) {
        const errDot = document.createElement('span')
        errDot.className = 'conn-status-dot error'
        errDot.setAttribute('role', 'img')
        errDot.title = schemaErr
        errDot.setAttribute('aria-label', t('panel.explorer.connErrAria', { error: schemaErr }))
        connItem.appendChild(errDot)
      } else {
        announcedSchemaErrors.delete(conn.id)
      }

      if (state.schemaLoading.has(conn.id) && objects.length > 0) {
        const sp = document.createElement('span')
        sp.className = 'btn-spinner btn-spinner-sm'
        sp.title = t('panel.explorer.refreshingSchemaTitle')
        sp.setAttribute('aria-hidden', 'true')
        connItem.appendChild(sp)
      }

      const envBadge = createEnvBadge(conn.colorTag)
      if (envBadge) connItem.appendChild(envBadge)

      if (conn.readOnly) {
        const ro = document.createElement('span')
        ro.className = 'badge badge-ro'
        ro.textContent = 'RO' // i18n-ignore: Short Read-Only connection badge
        connItem.appendChild(ro)
      }

      const connScope = (conn.workspaceScope || '').trim()
      const isPinnedHere = Boolean(
        connScope &&
          workspaceId &&
          (connScope === workspaceId || (workspaceAlias && connScope === workspaceAlias))
      )
      if (isPinnedHere) {
        const pinBadge = document.createElement('span')
        pinBadge.className = 'badge badge-pin'
        pinBadge.title = t('shared.workspacePins.heading')
        pinBadge.setAttribute('aria-label', t('shared.workspacePins.heading'))
        pinBadge.innerHTML =
          '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2h4l-.5 3.5L9 7H3l1.5-1.5L4 2z"></path><path d="M6 7v3.5"></path></svg>'
        connItem.appendChild(pinBadge)
      }

      const cActions = document.createElement('div')
      cActions.className = 'tree-actions'
      const openStudioRowBtn = document.createElement('button')
      openStudioRowBtn.type = 'button'
      openStudioRowBtn.className = 'mini-btn mini-btn-studio'
      openStudioRowBtn.draggable = false
      openStudioRowBtn.setAttribute('draggable', 'false')
      openStudioRowBtn.title = t('panel.ctx.openInFullStudio')
      openStudioRowBtn.setAttribute('aria-label', t('panel.ctx.openInFullStudio'))
      openStudioRowBtn.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4"></path><path d="M13.5 2.5L7.5 8.5"></path><path d="M12.5 9.5v3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3"></path></svg>'
      openStudioRowBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        void openFullStudio({ connectionId: conn.id })
      })
      cActions.appendChild(openStudioRowBtn)
      const menuBtn = document.createElement('button')
      menuBtn.type = 'button'
      menuBtn.className = 'mini-btn'
      menuBtn.draggable = false
      menuBtn.setAttribute('draggable', 'false')
      menuBtn.title = t('panel.explorer.connActionsTitle')
      menuBtn.setAttribute('aria-label', t('panel.explorer.connActionsTitle'))
      menuBtn.textContent = '⋮'
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        const r = menuBtn.getBoundingClientRect()
        openContextMenu(r.left, r.bottom + 4, { type: 'connection', conn })
      })
      cActions.appendChild(menuBtn)
      connItem.appendChild(cActions)

      const toggleConn = () => {
        const isSwitching = state.activeConnectionId !== conn.id
        if (isSwitching) {
          state.expandedConns.add(conn.id)
          activateConnection(conn.id)
          return
        }
        if (state.expandedConns.has(conn.id)) {
          state.expandedConns.delete(conn.id)
        } else {
          state.expandedConns.add(conn.id)
          if (!state.schemaObjects[conn.id]) {
            void loadSchema(conn.id)
          }
        }
        savePanelViewState?.()
        renderExplorer()
      }

      connItem.addEventListener('click', toggleConn)
      connItem.addEventListener('dblclick', (e) => {
        e.stopPropagation()
        void openFullStudio({ connectionId: conn.id })
      })
      connItem.addEventListener('keydown', (e) => {
        if (
          e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey &&
          (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        ) {
          if (state.filter.trim().length > 0) return
          e.preventDefault()
          e.stopPropagation()
          moveConnectionDirection(conn.id, e.key === 'ArrowUp' ? 'up' : 'down', 'row')
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          toggleConn()
        }
      })
      connItem.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        openContextMenu(e.clientX, e.clientY, { type: 'connection', conn })
      })

      if (canReorderRow) {
        let pointerDownInActions = false
        const markPointerDown = (e) => {
          const tgt = e.target
          pointerDownInActions = Boolean(
            tgt && typeof tgt.closest === 'function' && tgt.closest('.tree-actions')
          )
        }
        const clearPointerDown = () => {
          pointerDownInActions = false
        }
        connItem.addEventListener('pointerdown', markPointerDown)
        connItem.addEventListener('mousedown', markPointerDown)
        connItem.addEventListener('pointerup', clearPointerDown)
        connItem.addEventListener('mouseup', clearPointerDown)

        connItem.addEventListener('dragstart', (e) => {
          if (state.filter.trim().length > 0 || pointerDownInActions) {
            pointerDownInActions = false
            e.preventDefault()
            return
          }
          const tgt = e.target
          if (tgt && typeof tgt.closest === 'function' && tgt.closest('.tree-actions')) {
            e.preventDefault()
            return
          }
          closeContextMenu()
          clearActiveDrag()
          activeDrag = { kind: 'connection', connectionId: conn.id, folderKey, rowEl: connRow }
          connRow.classList.add('is-dragging')
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move'
            try {
              e.dataTransfer.setData('application/x-datanoa-connection-id', conn.id)
              e.dataTransfer.setData('text/plain', conn.id)
            } catch {
              // Ignore synthetic/read-only DataTransfer restrictions
            }
          }
        })
        connItem.addEventListener('dragend', () => {
          pointerDownInActions = false
          clearActiveDrag()
        })
      }

      connRow.addEventListener('dragover', (e) => {
        if (!activeDrag || activeDrag.kind !== 'connection' || state.filter.trim().length > 0) return
        if (activeDrag.folderKey !== folderKey) {
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
          clearDropIndicator()
          return
        }
        if (activeDrag.connectionId === conn.id) {
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
          clearDropIndicator()
          return
        }
        const placement = resolveDropPlacement(connItem, e.clientY)
        const plan = computeReorderedFolderIds(
          state.connections,
          activeDrag.connectionId,
          conn.id,
          placement
        )
        if (!plan.ok || !plan.changed) {
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
          clearDropIndicator()
          return
        }
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
        setDropIndicator(connRow, placement)
      })

      connRow.addEventListener('dragleave', (e) => {
        if (e.relatedTarget && typeof connRow.contains === 'function' && connRow.contains(e.relatedTarget)) {
          return
        }
        if (dropIndicator?.rowEl === connRow) {
          clearDropIndicator()
        }
      })

      connRow.addEventListener('drop', (e) => {
        if (!activeDrag || activeDrag.kind !== 'connection' || state.filter.trim().length > 0) return
        if (activeDrag.folderKey !== folderKey) {
          clearDropIndicator()
          return
        }
        e.preventDefault()
        e.stopPropagation()
        const sourceId = activeDrag.connectionId
        const placement = resolveDropPlacement(connItem, e.clientY)
        clearActiveDrag()
        const plan = computeReorderedFolderIds(state.connections, sourceId, conn.id, placement)
        if (plan.ok && plan.changed && typeof reorderConnectionsInFolder === 'function') {
          void reorderConnectionsInFolder(plan.folder, plan.orderedIds)
        }
      })

      connRow.appendChild(connItem)

      if (isConnOpen) {
        const childrenBox = document.createElement('div')
        childrenBox.className = 'tree-children'

        if (state.schemaLoading.has(conn.id) && objects.length === 0) {
          const loadingMsg = document.createElement('div')
          loadingMsg.className = 'col-leaf'
          loadingMsg.style.justifyContent = 'flex-start'
          const sp = document.createElement('span')
          sp.className = 'btn-spinner btn-spinner-sm'
          sp.setAttribute('aria-hidden', 'true')
          const txt = document.createElement('span')
          txt.textContent = t('panel.explorer.loadingSchema')
          loadingMsg.append(sp, txt)
          childrenBox.appendChild(loadingMsg)
          for (const w of ['72%', '58%', '64%']) {
            const sk = document.createElement('div')
            sk.className = 'col-leaf'
            const bar = document.createElement('div')
            bar.className = 'panel-skeleton-bar'
            bar.style.width = w
            sk.appendChild(bar)
            childrenBox.appendChild(sk)
          }
        } else {
          if (schemaErr) {
            childrenBox.appendChild(createConnectionErrorBlock(conn, schemaErr))
          }

          const staleInfo = state.schemaStaleByConn?.[conn.id]
          if (staleInfo?.stale) {
            const staleBanner = document.createElement('div')
            staleBanner.className = 'datanoa-sidebar-stale-banner'
            const badge = document.createElement('span')
            badge.className = 'datanoa-stale-badge'
            badge.textContent = t('panel.explorer.cachedStale')
            if (staleInfo.staleReason) badge.title = staleInfo.staleReason
            const retryBtn = document.createElement('button')
            retryBtn.type = 'button'
            retryBtn.className = 'mini-btn datanoa-stale-retry-btn'
            retryBtn.textContent = t('common.retry')
            retryBtn.title = t('panel.explorer.forceRefreshTitle')
            retryBtn.addEventListener('click', (e) => {
              e.stopPropagation()
              void loadSchema(conn.id, { force: true, forceRefresh: true })
            })
            staleBanner.append(badge, retryBtn)
            childrenBox.appendChild(staleBanner)
          }

          const listToShow = q && !connMatches ? matchingObjs : q ? matchingObjs : objects
          const tables = listToShow.filter((o) => o.kind === 'table')
          const views = listToShow.filter(
            (o) => o.kind === 'view' || o.kind === 'materialized_view'
          )

          const renderObjGroup = (label, list, isView) => {
            if (list.length === 0) return
            const head = document.createElement('div')
            head.className = 'tree-group-head'
            const sp1 = document.createElement('span')
            sp1.textContent = label
            const sp2 = document.createElement('span')
            sp2.textContent = String(list.length)
            head.append(sp1, sp2)
            childrenBox.appendChild(head)

            const listEl = document.createElement('div')
            listEl.className = 'tree-list'

            for (const obj of list) {
              const tKey = makeTableKey(conn.id, obj.name, obj.schema)
              const isActiveTable =
                state.activeConnectionId === conn.id &&
                state.activeTable === obj.name &&
                (state.activeSchema || '') === (obj.schema || '')
              const isTableOpen = state.expandedTables.has(tKey)

              const objRow = document.createElement('div')
              objRow.className = 'tree-row'

              const itemBtn = document.createElement('div')
              itemBtn.className = `tree-item${isActiveTable ? ' active' : ''}`
              itemBtn.setAttribute('role', 'button')
              itemBtn.tabIndex = 0

              const tChev = document.createElement('span')
              tChev.className = `tree-chevron${isTableOpen ? ' open' : ''}`
              tChev.innerHTML =
                '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>'

              const icon = document.createElement('span')
              icon.style.color = isView ? 'var(--warn)' : 'var(--t2)'
              icon.innerHTML = isView
                ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
                : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>'

              const nm = document.createElement('span')
              nm.className = 'tree-name'
              nm.textContent =
                hasMultiSchemas && obj.schema ? `${obj.schema}.${obj.name}` : obj.name

              const estLabel =
                obj.kind === 'table' || obj.kind === 'materialized_view'
                  ? formatCompactRowCountEstimate(obj.estimatedRows)
                  : null
              if (estLabel && obj.estimatedRows !== undefined) {
                nm.title = t('panel.explorer.estRowsTitle', {
                  count: formatNumber(obj.estimatedRows),
                })
              }

              const actions = document.createElement('div')
              actions.className = 'tree-actions'
              const browseBtn = document.createElement('button')
              browseBtn.type = 'button'
              browseBtn.className = 'mini-btn'
              browseBtn.textContent = t('panel.tabs.data')
              browseBtn.addEventListener('click', (e) => {
                e.stopPropagation()
                selectTableAndOpen(conn.id, obj.name, obj.schema, true)
              })
              const moreBtn = document.createElement('button')
              moreBtn.type = 'button'
              moreBtn.className = 'mini-btn'
              moreBtn.title =
                conn.driver === 'mongodb'
                  ? t('panel.explorer.colActionsTitle')
                  : t('panel.explorer.tblActionsTitle')
              moreBtn.setAttribute('aria-label', moreBtn.title)
              moreBtn.textContent = '⋮'
              moreBtn.addEventListener('click', (e) => {
                e.stopPropagation()
                const r = moreBtn.getBoundingClientRect()
                openContextMenu(r.left, r.bottom + 4, { type: 'object', conn, obj })
              })
              actions.append(browseBtn, moreBtn)

              itemBtn.append(tChev, icon, nm, actions)

              const activateObj = () => {
                if (state.expandedTables.has(tKey)) {
                  state.expandedTables.delete(tKey)
                } else {
                  state.expandedTables.add(tKey)
                }
                selectTableAndOpen(conn.id, obj.name, obj.schema, false)
              }

              itemBtn.addEventListener('click', activateObj)
              itemBtn.addEventListener('keydown', (e) => {
                if (e.target !== itemBtn) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateObj()
                }
              })
              itemBtn.addEventListener('contextmenu', (e) => {
                e.preventDefault()
                openContextMenu(e.clientX, e.clientY, { type: 'object', conn, obj })
              })
              objRow.appendChild(itemBtn)

              const details = state.tableDetails[tKey]
              const detailsErr = state.tableDetailsErrors[tKey]
              if (isTableOpen && !details && detailsErr) {
                const errBox = document.createElement('div')
                errBox.className = 'tree-children'
                const errLine = document.createElement('div')
                errLine.className = 'col-leaf'
                errLine.style.color = 'var(--danger)'
                errLine.textContent = detailsErr
                errBox.appendChild(errLine)
                objRow.appendChild(errBox)
              } else if (isTableOpen && !details) {
                const skBox = document.createElement('div')
                skBox.className = 'tree-children'
                for (const w of ['68%', '54%', '76%']) {
                  const skLine = document.createElement('div')
                  skLine.className = 'col-leaf'
                  const bar = document.createElement('div')
                  bar.className = 'panel-skeleton-bar'
                  bar.style.width = w
                  skLine.appendChild(bar)
                  skBox.appendChild(skLine)
                }
                objRow.appendChild(skBox)
              } else if (isTableOpen && details) {
                const metaBox = document.createElement('div')
                metaBox.className = 'tree-children'

                if (details.columns?.length) {
                  const fkByCol = new Map()
                  for (const fk of details.foreignKeys || []) {
                    if (!fkByCol.has(fk.column)) {
                      fkByCol.set(fk.column, `${fk.referencedTable}.${fk.referencedColumn}`)
                    }
                  }
                  for (const col of details.columns) {
                    const leaf = document.createElement('button')
                    leaf.type = 'button'
                    leaf.className = 'col-leaf col-leaf-btn'
                    const badge = resolveColumnTypeBadge(col.type || col.nativeType)
                    const fkRef = fkByCol.get(col.name)
                    const metaTitleParts = [
                      col.name,
                      badge?.label || col.type || col.nativeType || '',
                      col.isPrimaryKey ? 'PK' : '',
                      fkRef ? `FK -> ${fkRef}` : '',
                      typeof col.nullable === 'boolean' ? (col.nullable ? 'NULL' : 'NOT NULL') : '',
                    ].filter(Boolean)
                    leaf.title = metaTitleParts.join(' · ')
                    const cName = document.createElement('span')
                    cName.className = 'col-leaf-name'
                    cName.textContent = col.name
                    const right = document.createElement('div')
                    right.className = 'col-leaf-meta'
                    if (col.isPrimaryKey) {
                      const pk = document.createElement('span')
                      pk.className = 'badge badge-pk'
                      pk.textContent = 'PK' // i18n-ignore: Primary key badge abbreviation
                      right.appendChild(pk)
                    } else if (fkRef) {
                      const fk = document.createElement('span')
                      fk.className = 'badge badge-fk'
                      fk.textContent = 'FK' // i18n-ignore: Foreign key badge abbreviation
                      right.appendChild(fk)
                    }
                    const cType = document.createElement('span')
                    cType.className = 'col-leaf-type'
                    if (badge) {
                      cType.dataset.typeTone = badge.tone
                    }
                    cType.textContent = badge?.label || col.type || col.nativeType
                    right.appendChild(cType)
                    leaf.append(cName, right)
                    leaf.addEventListener('click', (e) => {
                      e.stopPropagation()
                      const ident =
                        conn.driver === 'mongodb' || conn.driver === 'redis'
                          ? col.name
                          : quoteIdent(col.name, conn.driver)
                      if (state.tab === 'sql' && typeof insertSqlAtCursor === 'function' && insertSqlAtCursor(ident)) {
                        showBanner(t('panel.explorer.insertedColStatus', { column: col.name }), 'neutral')
                        return
                      }
                      void copyText(ident, t('panel.explorer.copiedColStatus', { column: col.name }))
                    })
                    metaBox.appendChild(leaf)
                  }
                }

                if (details.indexes?.length) {
                  const idxHead = document.createElement('div')
                  idxHead.className = 'tree-group-head'
                  idxHead.textContent = t('panel.explorer.indexesHeader', {
                    count: formatNumber(details.indexes.length),
                  })
                  metaBox.appendChild(idxHead)
                  for (const idx of details.indexes) {
                    const leaf = document.createElement('div')
                    leaf.className = 'col-leaf'
                    const n = document.createElement('span')
                    n.className = 'col-leaf-name'
                    n.textContent = idx.name
                    const tEl = document.createElement('span')
                    tEl.className = 'col-leaf-type'
                    tEl.textContent = idx.columns.join(', ')
                    leaf.append(n, tEl)
                    metaBox.appendChild(leaf)
                  }
                }

                if (details.foreignKeys?.length) {
                  const fkHead = document.createElement('div')
                  fkHead.className = 'tree-group-head'
                  fkHead.textContent = t('panel.explorer.foreignKeysHeader', {
                    count: formatNumber(details.foreignKeys.length),
                  })
                  metaBox.appendChild(fkHead)
                  for (const fk of details.foreignKeys) {
                    const leaf = document.createElement('div')
                    leaf.className = 'col-leaf'
                    const n = document.createElement('span')
                    n.className = 'col-leaf-name'
                    n.textContent = `${fk.column} → ${fk.referencedTable}.${fk.referencedColumn}`
                    metaBox.appendChild(n)
                  }
                }

                objRow.appendChild(metaBox)
              }

              listEl.appendChild(objRow)
            }
            childrenBox.appendChild(listEl)
          }

          renderObjGroup(getExplorerObjectGroupLabel(conn.driver), tables, false)
          renderObjGroup(t('panel.explorer.views'), views, true)

          if (tables.length === 0 && views.length === 0 && (!schemaErr || objects.length > 0)) {
            const none = document.createElement('div')
            none.className = 'col-leaf'
            const selectedSchema =
              typeof state.selectedSchemaByConn?.[conn.id] === 'string'
                ? state.selectedSchemaByConn[conn.id].trim()
                : ''
            const hasMultiSchemasAvail =
              Array.isArray(state.availableSchemasByConn?.[conn.id]) &&
              state.availableSchemasByConn[conn.id].length > 1
            none.textContent =
              objects.length === 0
                ? !schemaErr && selectedSchema && hasMultiSchemasAvail
                  ? t('panel.explorer.noTablesInSchema', { schema: selectedSchema })
                  : conn.driver === 'mongodb'
                    ? t('panel.explorer.noCollections')
                    : t('panel.explorer.noTables')
                : t('panel.explorer.noMatchingObjects')
            childrenBox.appendChild(none)
          }
        }

        connRow.appendChild(childrenBox)
      }

      return connRow
    }

    const hasAnyFolder = state.connections.some((c) => Boolean(normalizeConnectionFolderKey(c.folder)))
    if (!hasAnyFolder) {
      for (const conn of state.connections) {
        const node = buildConnectionRow(conn)
        if (node) container.appendChild(node)
      }
      restoreFocusedTarget()
      return
    }

    const byFolder = new Map()
    const ungrouped = []
    for (const conn of state.connections) {
      const f = normalizeConnectionFolderKey(conn.folder)
      if (f) {
        if (!byFolder.has(f)) byFolder.set(f, [])
        byFolder.get(f).push(conn)
      } else {
        ungrouped.push(conn)
      }
    }

    const sectionKeys = [
      ...byFolder.keys(),
      ...(ungrouped.length > 0 ? [UNGROUPED_FOLDER_ORDER_KEY] : []),
    ]
    const sortedSectionKeys = sortFoldersByOrder(sectionKeys, state.folderOrder)
    const hasMultipleFolders = sortedSectionKeys.length > 1
    const hasReorderableFolders = !q && hasMultipleFolders

    const renderFolderSection = (folderOrderKey, folderLabel, connList) => {
      const nodes = []
      for (const conn of connList) {
        const node = buildConnectionRow(conn)
        if (node) nodes.push(node)
      }
      if (nodes.length === 0) return
      const hasActiveConn = Boolean(
        state.activeConnectionId && connList.some((c) => c.id === state.activeConnectionId)
      )

      const collapseKey = getFolderCollapseKey(folderOrderKey)
      const isCollapsed = !q && isFolderSectionCollapsed(folderOrderKey)
      const canReorderFolder = hasReorderableFolders
      const folderGroup = document.createElement('div')
      folderGroup.className = `tree-folder-group${hasActiveConn ? ' has-active' : ''}`
      folderGroup.dataset.folderName = folderLabel
      folderGroup.dataset.folderOrderKey = folderOrderKey
      folderGroup.dataset.sectionKey = collapseKey
      if (canReorderFolder) {
        folderGroup.dataset.reorderableFolder = '1'
      }

      const folderHead = document.createElement('div')
      folderHead.className = `tree-item tree-folder-item${hasActiveConn ? ' has-active' : ''}${canReorderFolder ? ' is-reorderable' : ''}`
      folderHead.setAttribute('role', 'button')
      folderHead.tabIndex = 0
      folderHead.title = tp(
        isCollapsed
          ? 'panel.explorer.folderHeadTitleExpand'
          : 'panel.explorer.folderHeadTitleCollapse',
        nodes.length,
        { name: folderLabel, count: formatNumber(nodes.length) }
      )

      if (canReorderFolder) {
        folderHead.draggable = true
        folderHead.setAttribute('draggable', 'true')
        const grip = document.createElement('span')
        grip.className = 'tree-drag-handle'
        grip.setAttribute('aria-hidden', 'true')
        grip.title = t('panel.explorer.dragReorderFolderTitle')
        grip.innerHTML =
          '<svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor" aria-hidden="true"><circle cx="3" cy="2" r="1"></circle><circle cx="7" cy="2" r="1"></circle><circle cx="3" cy="6" r="1"></circle><circle cx="7" cy="6" r="1"></circle><circle cx="3" cy="10" r="1"></circle><circle cx="7" cy="10" r="1"></circle></svg>'
        folderHead.appendChild(grip)
      }

      const fChev = document.createElement('span')
      fChev.className = `tree-chevron${isCollapsed ? '' : ' open'}`
      fChev.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>'

      const fIcon = document.createElement('span')
      fIcon.className = 'tree-folder-icon'
      fIcon.innerHTML = getFolderSvgMarkup(!isCollapsed, 13)

      const fName = document.createElement('span')
      fName.className = 'tree-name'
      fName.textContent = folderLabel

      const fCount = document.createElement('span')
      fCount.className = 'badge badge-neutral'
      fCount.textContent = String(nodes.length)

      folderHead.append(fChev, fIcon, fName, fCount)

      if (hasMultipleFolders) {
        const fActions = document.createElement('div')
        fActions.className = 'tree-actions'
        const fMenuBtn = document.createElement('button')
        fMenuBtn.type = 'button'
        fMenuBtn.className = 'mini-btn'
        fMenuBtn.draggable = false
        fMenuBtn.setAttribute('draggable', 'false')
        fMenuBtn.title = t('panel.explorer.folderActionsTitle')
        fMenuBtn.setAttribute('aria-label', t('panel.explorer.folderActionsTitle'))
        fMenuBtn.textContent = '⋮'
        fMenuBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          const r = fMenuBtn.getBoundingClientRect()
          openContextMenu(r.left, r.bottom + 4, {
            type: 'folder',
            folderName: folderLabel,
            folderOrderKey,
          })
        })
        fActions.appendChild(fMenuBtn)
        folderHead.appendChild(fActions)
      }

      const toggleFolder = () => {
        toggleFolderSectionCollapsed(folderOrderKey)
        savePanelViewState?.()
        renderExplorer()
      }

      folderHead.addEventListener('click', toggleFolder)
      folderHead.addEventListener('keydown', (e) => {
        if (
          hasMultipleFolders &&
          e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey &&
          (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        ) {
          if (state.filter.trim().length > 0) return
          e.preventDefault()
          e.stopPropagation()
          moveFolderDirection(folderOrderKey, e.key === 'ArrowUp' ? 'up' : 'down', 'row')
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          toggleFolder()
        }
      })

      folderHead.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        openContextMenu(e.clientX, e.clientY, {
          type: 'folder',
          folderName: folderLabel,
          folderOrderKey,
        })
      })

      if (canReorderFolder) {
        let pointerDownInActions = false
        const markPointerDown = (e) => {
          const tgt = e.target
          pointerDownInActions = Boolean(
            tgt && typeof tgt.closest === 'function' && tgt.closest('.tree-actions')
          )
        }
        const clearPointerDown = () => {
          pointerDownInActions = false
        }
        folderHead.addEventListener('pointerdown', markPointerDown)
        folderHead.addEventListener('mousedown', markPointerDown)
        folderHead.addEventListener('pointerup', clearPointerDown)
        folderHead.addEventListener('mouseup', clearPointerDown)

        folderHead.addEventListener('dragstart', (e) => {
          if (state.filter.trim().length > 0 || pointerDownInActions) {
            pointerDownInActions = false
            e.preventDefault()
            return
          }
          const tgt = e.target
          if (tgt && typeof tgt.closest === 'function' && tgt.closest('.tree-actions')) {
            e.preventDefault()
            return
          }
          closeContextMenu()
          clearActiveDrag()
          activeDrag = {
            kind: 'folder',
            folderOrderKey,
            folderLabel,
            rowEl: folderGroup,
          }
          folderGroup.classList.add('is-dragging')
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move'
            try {
              e.dataTransfer.setData('application/x-datanoa-folder-name', folderOrderKey)
              e.dataTransfer.setData('text/plain', folderOrderKey)
            } catch {
              // Ignore synthetic/read-only DataTransfer restrictions
            }
          }
        })
        folderHead.addEventListener('dragend', () => {
          pointerDownInActions = false
          clearActiveDrag()
        })
      }

      folderGroup.addEventListener('dragover', (e) => {
        if (!activeDrag || state.filter.trim().length > 0) return
        if (activeDrag.kind !== 'folder') {
          const tgt = e.target
          const insideConnRow =
            tgt &&
            typeof tgt.closest === 'function' &&
            Boolean(tgt.closest('.tree-row[data-connection-id]'))
          if (!insideConnRow) {
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
            clearDropIndicator()
          }
          return
        }
        if (!canReorderFolder || activeDrag.folderOrderKey === folderOrderKey) {
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
          clearDropIndicator()
          return
        }
        const placement = resolveDropPlacement(folderHead, e.clientY)
        const plan = computeReorderedFolders(
          sortedSectionKeys,
          activeDrag.folderOrderKey,
          folderOrderKey,
          placement,
          state.folderOrder
        )
        if (!plan.ok || !plan.changed) {
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
          clearDropIndicator()
          return
        }
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
        setDropIndicator(folderGroup, placement)
      })

      folderGroup.addEventListener('dragleave', (e) => {
        if (
          e.relatedTarget &&
          typeof folderGroup.contains === 'function' &&
          folderGroup.contains(e.relatedTarget)
        ) {
          return
        }
        if (dropIndicator?.rowEl === folderGroup) {
          clearDropIndicator()
        }
      })

      folderGroup.addEventListener('drop', (e) => {
        if (!activeDrag || activeDrag.kind !== 'folder' || state.filter.trim().length > 0) return
        if (!canReorderFolder || activeDrag.folderOrderKey === folderOrderKey) {
          clearDropIndicator()
          return
        }
        e.preventDefault()
        e.stopPropagation()
        const sourceFolderKey = activeDrag.folderOrderKey
        const placement = resolveDropPlacement(folderHead, e.clientY)
        clearActiveDrag()
        const plan = computeReorderedFolders(
          sortedSectionKeys,
          sourceFolderKey,
          folderOrderKey,
          placement,
          state.folderOrder
        )
        if (plan.ok && plan.changed && typeof reorderFolders === 'function') {
          void reorderFolders(plan.orderedFolders)
        }
      })

      folderGroup.appendChild(folderHead)

      if (!isCollapsed) {
        const folderChildren = document.createElement('div')
        folderChildren.className = 'tree-folder-children'
        for (const node of nodes) {
          folderChildren.appendChild(node)
        }
        folderGroup.appendChild(folderChildren)
      }

      container.appendChild(folderGroup)
    }

    for (const sectionKey of sortedSectionKeys) {
      if (sectionKey === UNGROUPED_FOLDER_ORDER_KEY) {
        renderFolderSection(UNGROUPED_FOLDER_ORDER_KEY, t('panel.explorer.ungrouped'), ungrouped)
      } else {
        renderFolderSection(sectionKey, sectionKey, byFolder.get(sectionKey))
      }
    }
    restoreFocusedTarget()
  }

  function expandAllExplorer() {
    if (state.collapsedFolders) state.collapsedFolders.clear()
    for (const conn of state.connections) {
      state.expandedConns.add(conn.id)
      if (!state.schemaObjects[conn.id]) {
        void loadSchema(conn.id)
      }
    }
    savePanelViewState?.()
    renderExplorer()
  }

  function collapseAllExplorer() {
    if (!state.collapsedFolders) state.collapsedFolders = new Set()
    const hasAnyFolder = state.connections.some((c) => Boolean(normalizeConnectionFolderKey(c.folder)))
    if (hasAnyFolder) {
      for (const conn of state.connections) {
        const f = normalizeConnectionFolderKey(conn.folder)
        state.collapsedFolders.add(
          getFolderCollapseKey(f || UNGROUPED_FOLDER_ORDER_KEY)
        )
      }
    }
    state.expandedConns.clear()
    state.expandedTables.clear()
    state.expandedMeta.clear()
    savePanelViewState?.()
    renderExplorer()
  }

  function openContextMenu(clientX, clientY, target) {
    const menu = $('contextMenu')
    menu.textContent = ''

    const addHeader = (text) => {
      const h = document.createElement('div')
      h.className = 'ctx-header'
      h.textContent = text
      menu.appendChild(h)
    }
    const addSep = () => {
      const s = document.createElement('div')
      s.className = 'ctx-sep'
      menu.appendChild(s)
    }
    const addItem = (label, onClick, danger = false, disabled = false, opts = null) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `ctx-item${danger ? ' danger' : ''}`
      btn.setAttribute('role', 'menuitem')
      btn.disabled = Boolean(disabled)
      if (disabled) {
        btn.setAttribute('aria-disabled', 'true')
        btn.style.opacity = '0.45'
        btn.style.cursor = 'not-allowed'
      }
      if (opts?.action) btn.dataset.action = opts.action
      if (opts?.title) btn.title = opts.title
      if (opts?.shortcut) {
        const lbl = document.createElement('span')
        lbl.className = 'ctx-item-label'
        lbl.textContent = label
        const kbd = document.createElement('kbd')
        kbd.className = 'ctx-kbd'
        kbd.textContent = opts.shortcut
        btn.append(lbl, kbd)
      } else {
        btn.textContent = label
      }
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (disabled) return
        closeContextMenu()
        void onClick()
      })
      menu.appendChild(btn)
    }

    const positionMenu = () => {
      menu.hidden = false
      const rect = menu.getBoundingClientRect()
      const maxX = Math.max(8, window.innerWidth - rect.width - 8)
      const maxY = Math.max(8, window.innerHeight - rect.height - 8)
      menu.style.left = `${Math.max(8, Math.min(clientX, maxX))}px`
      menu.style.top = `${Math.max(8, Math.min(clientY, maxY))}px`
    }

    if (target.type === 'dataDownload') {
      addHeader(t('panel.ctx.downloadPage'))
      const activeConn = getActiveConn()
      const dlCaps = getDriverCapabilities(activeConn?.driver || 'sqlite', {
        readOnly: Boolean(activeConn?.readOnly),
      })
      const formats = [
        { fmt: 'csv', label: 'CSV (.csv)', ext: 'csv', mime: 'text/csv;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'json', label: 'JSON (.json)', ext: 'json', mime: 'application/json;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'ndjson', label: 'NDJSON (.ndjson)', ext: 'ndjson', mime: 'application/x-ndjson;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'sql-insert', label: 'SQL INSERT (.sql)', ext: 'sql', mime: 'text/sql;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'tsv', label: 'TSV (.tsv)', ext: 'tsv', mime: 'text/tab-separated-values;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'markdown', label: 'Markdown (.md)', ext: 'md', mime: 'text/markdown;charset=utf-8' }, // i18n-ignore: Technical data format name
      ]
      for (const f of formats) {
        const disabled = f.fmt === 'sql-insert' && !dlCaps.supportsSqlWriteExport
        addItem(
          f.label,
          () => exportCurrentDataPage(f.fmt, true, f.ext, f.mime),
          false,
          disabled,
          disabled ? { title: t('panel.cap.sqlWriteExportUnsupported') } : null
        )
      }
      positionMenu()
      return
    }

    if (target.type === 'sqlDownload') {
      addHeader(t('panel.ctx.downloadResult'))
      const activeConn = getActiveConn()
      const dlCaps = getDriverCapabilities(activeConn?.driver || 'sqlite', {
        readOnly: Boolean(activeConn?.readOnly),
      })
      const formats = [
        { fmt: 'csv', label: 'CSV (.csv)', ext: 'csv', mime: 'text/csv;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'json', label: 'JSON (.json)', ext: 'json', mime: 'application/json;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'sql-insert', label: 'SQL INSERT (.sql)', ext: 'sql', mime: 'text/sql;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'tsv', label: 'TSV (.tsv)', ext: 'tsv', mime: 'text/tab-separated-values;charset=utf-8' }, // i18n-ignore: Technical data format name
        { fmt: 'markdown', label: 'Markdown (.md)', ext: 'md', mime: 'text/markdown;charset=utf-8' }, // i18n-ignore: Technical data format name
      ]
      for (const f of formats) {
        const disabled = f.fmt === 'sql-insert' && !dlCaps.supportsSqlWriteExport
        addItem(
          f.label,
          () => exportCurrentSqlResult(f.fmt, true, f.ext, f.mime),
          false,
          disabled,
          disabled ? { title: t('panel.cap.sqlWriteExportUnsupported') } : null
        )
      }
      positionMenu()
      return
    }

    if (target.type === 'dataCanvas') {
      const conn = getActiveConn()
      const isConnRo = Boolean(conn?.readOnly)
      const isView = Boolean(isActiveDataObjectView?.())
      const caps = getDriverCapabilities(conn?.driver || 'sqlite', {
        readOnly: isConnRo,
        objectKind: isView ? 'view' : 'table',
      })
      const pd = state.pageData
      const canMutate = caps.canEditGrid && !isSubmittingChanges() && Boolean(pd)
      const mutateTip = isConnRo
        ? t('panel.cap.readOnlyConnection')
        : isView
          ? t('panel.cap.readOnlyView')
          : !caps.supportsGridEdit
            ? t('panel.cap.gridEditUnsupported')
            : undefined
      const mutateOpts = !canMutate && mutateTip ? { title: mutateTip } : null
      addHeader(state.activeTable || t('panel.ctx.dataGridDefault'))
      addItem(t('panel.ctx.pasteNewRows'), () => void triggerPanelPasteNewRows(), false, !canMutate, mutateOpts)
      addItem(t('panel.ctx.addBlankRow'), () => addBlankDataRow?.(), false, !canMutate, mutateOpts)
      positionMenu()
      return
    }

    if (target.type === 'dataCell') {
      const { col, entry, val, cellCount, rowCount, fkInfo } = target
      const conn = getActiveConn()
      const driver = conn?.driver || 'sqlite'
      const isConnRo = Boolean(conn?.readOnly)
      const isView = Boolean(isActiveDataObjectView?.())
      const caps = getDriverCapabilities(driver, {
        readOnly: isConnRo,
        objectKind: isView ? 'view' : 'table',
      })
      const pd = state.pageData
      const canMutate = caps.canEditGrid && !isSubmittingChanges() && Boolean(pd)
      const mutateTip = isConnRo
        ? t('panel.cap.readOnlyConnection')
        : isView
          ? t('panel.cap.readOnlyView')
          : !caps.supportsGridEdit
            ? t('panel.cap.gridEditUnsupported')
            : undefined
      const mutateOpts = !canMutate && mutateTip ? { title: mutateTip } : null
      addHeader(
        cellCount > 1
          ? tp('panel.ctx.colCellCount', cellCount, { col: col.name, count: formatNumber(cellCount) })
          : col.name
      )
      addItem(t('panel.ctx.editInInspector'), () => {
        state.selectedRowKey = entry.rowKey
        state.selectedCol = col.name
        state.inspectorOpen = true
        state.inspectorCollapsed = false
        renderValueInspector()
        renderStagingBar()
        $('valueInspectorText')?.focus()
      })
      addSep()
      addItem(t('panel.ctx.copyTsv'), () => copyDataSelection('tsv', false))
      addItem(t('panel.ctx.copyWithHeaders'), () => copyDataSelection('tsv', true))
      addItem(t('panel.ctx.copyCsv'), () => copyDataSelection('csv', true))
      addItem(t('panel.ctx.copyJson'), () => copyDataSelection('json', true))
      addItem(
        t('panel.ctx.copySqlIn'),
        () => copyDataSelection('sql-in', false),
        false,
        !caps.supportsSqlLiteralCopy,
        !caps.supportsSqlLiteralCopy ? { title: t('panel.cap.sqlLiteralCopyUnsupported') } : null
      )
      addItem(
        t('panel.ctx.copySqlInsert'),
        () => copyDataSelection('sql-insert', false),
        false,
        !caps.supportsSqlWriteExport,
        !caps.supportsSqlWriteExport ? { title: t('panel.cap.sqlWriteExportUnsupported') } : null
      )
      addItem(t('panel.ctx.pasteSmart'), () => void triggerPanelPasteSmart(), false, !canMutate, mutateOpts)
      addItem(
        t('panel.ctx.pasteNewRowsCtrlShiftV'),
        () => void triggerPanelPasteNewRows(),
        false,
        !canMutate,
        mutateOpts
      )
      addSep()
      addItem(
        tp('panel.ctx.bulkSetNull', cellCount, { count: formatNumber(cellCount) }),
        () => bulkSetSelectedCellsValue(null),
        false,
        !canMutate,
        mutateOpts
      )
      addItem(t('panel.ctx.bulkFillValue'), () => openBulkFillModal(), false, !canMutate, mutateOpts)
      addSep()
      const qCol = quoteIdent(col.name, driver)
      if (val === null || val === undefined) {
        addItem(t('panel.ctx.filterIsNull', { col: col.name }), () => applyQuickWhere(`${qCol} IS NULL`))
        addItem(t('panel.ctx.filterIsNotNull', { col: col.name }), () => applyQuickWhere(`${qCol} IS NOT NULL`))
      } else {
        const lit = formatSqlLiteral(val, driver)
        addItem(t('panel.ctx.filterEq', { col: col.name }), () => applyQuickWhere(`${qCol} = ${lit}`))
        addItem(t('panel.ctx.filterNeq', { col: col.name }), () => applyQuickWhere(`${qCol} != ${lit}`))
        addItem(t('panel.ctx.filterIsNull', { col: col.name }), () => applyQuickWhere(`${qCol} IS NULL`))
      }
      if (fkInfo && val !== null && val !== undefined) {
        addSep()
        addItem(
          t('panel.ctx.goToFk', { table: fkInfo.referencedTable, col: fkInfo.referencedColumn }),
          () => jumpToForeignKeyTarget(fkInfo.referencedTable, fkInfo.referencedColumn, val)
        )
      }
      addSep()
      addItem(
        rowCount > 1 ? t('panel.ctx.cloneRows', { count: formatNumber(rowCount) }) : t('panel.ctx.cloneRow'),
        () => cloneSelectedRows(),
        false,
        !canMutate,
        mutateOpts
      )
      addItem(
        rowCount > 1
          ? t('panel.ctx.markDeletedRows', { count: formatNumber(rowCount) })
          : t('panel.ctx.markDeletedRow'),
        () => toggleDeleteSelectedRows(),
        true,
        !canMutate || (!entry.isInsert && !pd?.canEdit),
        mutateOpts
      )
      positionMenu()
      return
    }

    if (target.type === 'dataHeader') {
      const { col, colIdx } = target
      const activeConn = getActiveConn()
      const hdrCaps = getDriverCapabilities(activeConn?.driver || 'sqlite', {
        readOnly: Boolean(activeConn?.readOnly),
      })
      const tblKey = getActiveTableKey()
      const pinnedSet = getPinnedColsSet(tblKey)
      const isPinned = pinnedSet.has(col.name)
      const dataGridSel = getDataGridSel()
      addHeader(t('panel.ctx.columnHeader', { col: col.name }))
      addItem(t('panel.ctx.selectColumn'), () => dataGridSel?.selectCol(colIdx))
      addItem(t('panel.ctx.copyColumnName'), () =>
        copyText(col.name, t('panel.ctx.copiedName', { name: col.name }))
      )
      addItem(
        t('panel.ctx.copySqlIn'),
        () => {
          dataGridSel?.selectCol(colIdx)
          copyDataSelection('sql-in', false)
        },
        false,
        !hdrCaps.supportsSqlLiteralCopy,
        !hdrCaps.supportsSqlLiteralCopy ? { title: t('panel.cap.sqlLiteralCopyUnsupported') } : null
      )
      addSep()
      addItem(t(isPinned ? 'panel.ctx.unpinColumn' : 'panel.ctx.pinColumn'), () =>
        toggleColumnPinned(col.name)
      )
      addItem(t('panel.ctx.hideColumn'), () => toggleColumnHidden(col.name))
      addItem(t('panel.ctx.autoFitColumn'), () => autoFitDataColumn(col.name))
      positionMenu()
      return
    }

    if (target.type === 'sqlCell') {
      const { colName, cellCount, rowIdx, colIdx } = target
      const activeConn = getActiveConn()
      const sqlCaps = getDriverCapabilities(activeConn?.driver || 'sqlite', {
        readOnly: Boolean(activeConn?.readOnly),
      })
      addHeader(
        cellCount > 1
          ? tp('panel.ctx.colCellCount', cellCount, { col: colName, count: formatNumber(cellCount) })
          : colName
      )
      if (
        typeof openSqlCellInspector === 'function' &&
        Number.isInteger(rowIdx) &&
        Number.isInteger(colIdx)
      ) {
        addItem(t('panel.ctx.inspectSqlCell'), () => openSqlCellInspector(rowIdx, colIdx))
        addSep()
      }
      addItem(t('panel.ctx.copyTsv'), () => copySqlSelection('tsv', false))
      addItem(t('panel.ctx.copyWithHeaders'), () => copySqlSelection('tsv', true))
      addItem(t('panel.ctx.copyCsv'), () => copySqlSelection('csv', true))
      addItem(t('panel.ctx.copyJson'), () => copySqlSelection('json', true))
      addItem(
        t('panel.ctx.copySqlIn'),
        () => copySqlSelection('sql-in', false),
        false,
        !sqlCaps.supportsSqlLiteralCopy,
        !sqlCaps.supportsSqlLiteralCopy ? { title: t('panel.cap.sqlLiteralCopyUnsupported') } : null
      )
      addItem(
        t('panel.ctx.copySqlInsert'),
        () => copySqlSelection('sql-insert', false),
        false,
        !sqlCaps.supportsSqlWriteExport,
        !sqlCaps.supportsSqlWriteExport ? { title: t('panel.cap.sqlWriteExportUnsupported') } : null
      )
      addSep()
      addItem(t('panel.ctx.downloadCsv'), () =>
        exportCurrentSqlResult('csv', true, 'csv', 'text/csv;charset=utf-8')
      )
      addItem(t('panel.ctx.downloadJson'), () =>
        exportCurrentSqlResult('json', true, 'json', 'application/json;charset=utf-8')
      )
      positionMenu()
      return
    }

    if (target.type === 'folder') {
      const folderName = String(target.folderName || '').trim()
      const folderOrderKey = String(target.folderOrderKey || folderName).trim()
      if (!folderName || !folderOrderKey) return
      addHeader(folderName)
      const isCollapsed = isFolderSectionCollapsed(folderOrderKey)
      addItem(t(isCollapsed ? 'panel.ctx.expandFolder' : 'panel.ctx.collapseFolder'), () => {
        toggleFolderSectionCollapsed(folderOrderKey)
        savePanelViewState?.()
        renderExplorer()
      })
      const folderKeys = getFolderOrderKeys()
      const folderBounds = getFolderReorderBounds(folderKeys, folderOrderKey, state.folderOrder)
      if (folderBounds.found && folderBounds.total > 1) {
        addSep()
        const filterActive = state.filter.trim().length > 0
        const filterTip = t('panel.ctx.clearFilterReorderFolders')
        addItem(
          t('panel.ctx.moveFolderUp'),
          () => moveFolderDirection(folderOrderKey, 'up', 'menu'),
          false,
          filterActive || !folderBounds.canMoveUp,
          {
            action: 'move-folder-up',
            shortcut: 'Alt+↑',
            title: filterActive ? filterTip : t('panel.ctx.moveFolderUpTitle'),
          }
        )
        addItem(
          t('panel.ctx.moveFolderDown'),
          () => moveFolderDirection(folderOrderKey, 'down', 'menu'),
          false,
          filterActive || !folderBounds.canMoveDown,
          {
            action: 'move-folder-down',
            shortcut: 'Alt+↓',
            title: filterActive ? filterTip : t('panel.ctx.moveFolderDownTitle'),
          }
        )
      }
      positionMenu()
      return
    }

    const { conn, obj } = target
    const isMongo = conn?.driver === 'mongodb'
    const isRedis = conn?.driver === 'redis'
    const isReadOnly = Boolean(conn?.readOnly)
    if (target.type === 'object' && obj) {
      const objKind = obj.kind || 'table'
      const isViewObj = objKind === 'view' || objKind === 'materialized_view'
      const caps = getDriverCapabilities(conn?.driver || 'sqlite', {
        readOnly: isReadOnly,
        objectKind: objKind,
      })
      const capDisabledOpts = (canDo, engineSupported, unsupportedKey, allowOnView = false) => {
        if (canDo) return null
        if (isReadOnly) return { title: t('panel.cap.readOnlyConnection') }
        if (isViewObj && !allowOnView) return { title: t('panel.cap.readOnlyView') }
        if (!engineSupported) return { title: t(unsupportedKey) }
        return { title: t('panel.cap.unsupportedEngine') }
      }
      addHeader(`${conn.name} · ${obj.name}`)
      addItem(t('panel.ctx.openData'), () => selectTableAndOpen(conn.id, obj.name, obj.schema, true))
      if (objKind === 'table' && !isRedis && !isMongo) {
        addItem(
          t('panel.ctx.editTableStructure'),
          async () => {
            await selectTableAndOpen(conn.id, obj.name, obj.schema, false)
            switchTab('structure')
          },
          false,
          !caps.canEditStructure,
          capDisabledOpts(
            caps.canEditStructure,
            caps.supportsStructureEdit,
            'panel.cap.structureEditUnsupported'
          )
        )
      }
      if (objKind === 'table' && !isRedis) {
        addItem(
          t('panel.ctx.importData'),
          () =>
            openFullStudio({
              connectionId: conn.id,
              table: obj.name,
              schema: obj.schema,
              viewMode: 'grid',
              action: 'import',
            }),
          false,
          !caps.canImport,
          capDisabledOpts(caps.canImport, caps.supportsImport, 'panel.cap.importUnsupported')
        )
      }
      addItem(t('panel.ctx.openInFullStudio'), () =>
        openFullStudio({ connectionId: conn.id, table: obj.name, schema: obj.schema })
      )
      addItem(t('panel.ctx.jumpToConsole'), async () => {
        resetSqlSafetyBannerDismissal?.()
        await selectTableAndOpen(conn.id, obj.name, obj.schema, false)
        const details = state.tableDetails[makeTableKey(conn.id, obj.name, obj.schema)]
        setSqlText(generateSqlForTable('select', conn, obj, details))
        renderSqlSafetyBanner()
        switchTab('sql')
      })
      addSep()
      addItem(
        t(isMongo ? 'panel.ctx.copyCollectionName' : 'panel.ctx.copyTableName'),
        () => copyText(obj.name, t('panel.ctx.copiedName', { name: obj.name }))
      )
      if (!isRedis) {
        addItem(t(isMongo ? 'panel.ctx.copyFindQuery' : 'panel.ctx.copySelectAll'), () => {
          void copyText(
            buildSelectPreviewQuery(conn, obj),
            t('panel.ctx.copiedQueryFor', { name: obj.name })
          )
        })
        addItem(t(isMongo ? 'panel.ctx.countDocs' : 'panel.ctx.countRows'), () =>
          countRowsForTable(conn, obj)
        )
      }
      addSep()
      const runSqlTemplateAction = async (kind) => {
        const reqSeq = ++sqlGenSeq
        const targetConnId = conn.id
        const targetTable = obj.name
        await selectTableAndOpen(targetConnId, targetTable, obj.schema, false)
        if (reqSeq !== sqlGenSeq) return
        const connAfterSelect = state.activeConnectionId
        const tableAfterSelect = state.activeTable
        const schemaAfterSelect = state.activeSchema || ''
        const tabAfterSelect = state.tab
        let details = state.tableDetails[makeTableKey(targetConnId, targetTable, obj.schema)]
        if (!details) {
          details = await rpc('schema.tableDetails', {
            connectionId: targetConnId,
            table: targetTable,
            ...(obj.schema ? { schema: obj.schema } : {}),
          }).catch(() => null)
        }
        if (
          reqSeq !== sqlGenSeq ||
          state.activeConnectionId !== connAfterSelect ||
          state.activeTable !== tableAfterSelect ||
          (state.activeSchema || '') !== schemaAfterSelect ||
          state.tab !== tabAfterSelect
        ) {
          return
        }
        const latestConn = getConnById(targetConnId) || conn
        setSqlText(generateSqlForTable(kind, latestConn, obj, details))
        switchTab('sql')
      }
      addItem(t(isMongo ? 'panel.ctx.generateFind' : 'panel.ctx.generateSelect'), () =>
        runSqlTemplateAction('select')
      )
      const writeQueryOpts = capDisabledOpts(
        caps.canGenerateWriteQuery,
        caps.supportsWriteConsole,
        'panel.cap.writeQueryUnsupported'
      )
      addItem(
        t(isMongo ? 'panel.ctx.generateInsert' : 'panel.ctx.generateInsertSql'),
        () => runSqlTemplateAction('insert'),
        false,
        !caps.canGenerateWriteQuery,
        writeQueryOpts
      )
      addItem(
        t(isMongo ? 'panel.ctx.generateUpdate' : 'panel.ctx.generateUpdateSql'),
        () => runSqlTemplateAction('update'),
        false,
        !caps.canGenerateWriteQuery,
        writeQueryOpts
      )
      addItem(
        t(isMongo ? 'panel.ctx.inspectSchemaIndexes' : 'panel.ctx.generateCreateDdl'),
        async () => {
          const reqSeq = ++sqlGenSeq
          const targetConnId = conn.id
          const targetTable = obj.name
          await selectTableAndOpen(targetConnId, targetTable, obj.schema, false)
          if (reqSeq !== sqlGenSeq) return
          const connAfterSelect = state.activeConnectionId
          const tableAfterSelect = state.activeTable
          const schemaAfterSelect = state.activeSchema || ''
          const tabAfterSelect = state.tab
          if (isMongo) {
            switchTab('structure')
            return
          }
          try {
            const ddlRes = await rpc(
              'schema.generateDdl',
              {
                connectionId: targetConnId,
                table: targetTable,
                ...(obj.schema ? { schema: obj.schema } : {}),
              },
              { timeoutMs: QUERY_TIMEOUT_MS }
            )
            if (
              reqSeq !== sqlGenSeq ||
              state.activeConnectionId !== connAfterSelect ||
              state.activeTable !== tableAfterSelect ||
              (state.activeSchema || '') !== schemaAfterSelect ||
              state.tab !== tabAfterSelect
            ) {
              return
            }
            if (ddlRes?.ddl) {
              setSqlText(formatDdlForDisplay(ddlRes.ddl))
              switchTab('sql')
            }
          } catch (err) {
            if (
              reqSeq !== sqlGenSeq ||
              state.activeConnectionId !== connAfterSelect ||
              state.activeTable !== tableAfterSelect ||
              (state.activeSchema || '') !== schemaAfterSelect
            ) {
              return
            }
            const msg = err?.message || t('panel.ctx.failedGenerateDdl')
            reportConnectionError(targetConnId, conn, msg)
          }
        }
      )
      if (!isRedis) {
        addSep()
        if (objKind === 'table') {
          addItem(
            t(isMongo ? 'panel.ctx.truncateCollection' : 'panel.ctx.truncateTable'),
            () => openDangerTableModal('truncate', conn, obj),
            true,
            !caps.canTruncate,
            capDisabledOpts(caps.canTruncate, caps.supportsTruncate, 'panel.cap.truncateUnsupported')
          )
        }
        addItem(
          t(
            isMongo
              ? 'panel.ctx.dropCollection'
              : objKind === 'view'
                ? 'panel.ctx.dropView'
                : 'panel.ctx.dropTable'
          ),
          () => openDangerTableModal('drop', conn, obj),
          true,
          !caps.canDrop,
          capDisabledOpts(caps.canDrop, caps.supportsDrop, 'panel.cap.dropUnsupported', true)
        )
      }
      addSep()
    } else {
      const connCaps = getDriverCapabilities(conn?.driver || 'sqlite', {
        readOnly: isReadOnly,
      })
      addHeader(conn.name)
      addItem(t('panel.ctx.openInFullStudio'), () => openFullStudio({ connectionId: conn.id }))
      if (!isRedis) {
        addItem(t('panel.ctx.openErDiagram'), () =>
          openFullStudio({
            connectionId: conn.id,
            ...(state.selectedSchemaByConn?.[conn.id]
              ? { schema: state.selectedSchemaByConn[conn.id] }
              : {}),
            viewMode: 'er',
          })
        )
      }
      if (!isRedis) {
        const createDisabled = !connCaps.canCreateObject
        const createOpts = createDisabled
          ? {
              title: isReadOnly
                ? t('panel.cap.readOnlyConnection')
                : t('panel.cap.createObjectUnsupported'),
            }
          : null
        addItem(
          t(isMongo ? 'panel.ctx.newCollection' : 'panel.ctx.newTable'),
          () => {
            if (state.activeConnectionId !== conn.id) activateConnection(conn.id)
            openCreateTableModal()
          },
          false,
          createDisabled,
          createOpts
        )
      }
      addItem(t('panel.ctx.jumpToConsole'), () => {
        if (state.activeConnectionId !== conn.id) {
          activateConnection(conn.id)
        } else {
          resetSqlSafetyBannerDismissal?.()
          renderConnectionsBar()
          renderSqlSafetyBanner()
        }
        switchTab('sql')
      })
      addSep()
      const reorderBounds = getConnectionReorderBounds(state.connections, conn.id)
      if (reorderBounds.found && reorderBounds.total > 1) {
        const filterActive = state.filter.trim().length > 0
        const filterTip = t('panel.ctx.clearFilterReorderConns')
        addItem(
          t('panel.ctx.moveUp'),
          () => moveConnectionDirection(conn.id, 'up', 'menu'),
          false,
          filterActive || !reorderBounds.canMoveUp,
          {
            action: 'move-conn-up',
            shortcut: 'Alt+↑',
            title: filterActive ? filterTip : t('panel.ctx.moveConnUpTitle'),
          }
        )
        addItem(
          t('panel.ctx.moveDown'),
          () => moveConnectionDirection(conn.id, 'down', 'menu'),
          false,
          filterActive || !reorderBounds.canMoveDown,
          {
            action: 'move-conn-down',
            shortcut: 'Alt+↓',
            title: filterActive ? filterTip : t('panel.ctx.moveConnDownTitle'),
          }
        )
        addSep()
      }
    }

    addItem(t('panel.ctx.editConnection'), () => populateFormFromProfile(conn, 'edit'))
    addItem(t('panel.ctx.duplicateConnection'), () => populateFormFromProfile(conn, 'duplicate'))
    addItem(t('panel.ctx.refreshSchema'), () => loadSchema(conn.id, { force: true, forceRefresh: true }))
    addSep()
    addItem(t('panel.ctx.deleteConnection'), () => openDeleteConfirmModal(conn), true)

    positionMenu()
  }

  return {
    renderExplorer,
    expandAllExplorer,
    collapseAllExplorer,
    countRowsForTable,
    openContextMenu,
  }
}
