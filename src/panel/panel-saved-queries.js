// src/panel/panel-saved-queries.js
// Side Panel Saved Queries / SQL Snippets library modal backed by queries.saved.* RPCs

import { formatNumber, t } from '../shared-i18n.js'

function describeError(err) {
  return err instanceof Error ? err.message : String(err || '')
}

function parseTagsInput(raw) {
  return String(raw || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12)
}

export function createPanelSavedQueriesController(ctx) {
  const {
    rpc,
    getActiveConn,
    getSqlText,
    setSqlText,
    addConsoleTab,
    focusSqlEditor,
    switchTab,
    showBanner,
    closeOverlays,
  } = ctx

  let backdropEl = null
  let entries = []
  let isLoading = false
  let isBusy = false
  let editingId = null
  let editingDialect = undefined
  let confirmDeleteId = null
  let confirmDeleteTimer = null
  let loadSeq = 0
  let sessionSeq = 0
  let searchQuery = ''
  let dialectFilter = 'all'

  let countBadgeEl = null
  let noticeEl = null
  let nameInputEl = null
  let tagsInputEl = null
  let sqlInputEl = null
  let saveBtnEl = null
  let cancelEditBtnEl = null
  let searchInputEl = null
  let dialectSelectEl = null
  let listEl = null

  function clearConfirmDeleteTimer() {
    if (confirmDeleteTimer !== null) {
      clearTimeout(confirmDeleteTimer)
      confirmDeleteTimer = null
    }
  }

  function isOpen() {
    return Boolean(backdropEl && backdropEl.isConnected && !backdropEl.hidden)
  }

  function setNotice(kind, text) {
    if (!noticeEl) return
    noticeEl.setAttribute('role', kind === 'alert' ? 'alert' : 'status')
    noticeEl.className = `banner ${kind === 'alert' ? 'danger' : 'success'}`
    noticeEl.textContent = text || ''
    noticeEl.hidden = !text
  }

  function resetForm(prefillSql = '') {
    editingId = null
    editingDialect = undefined
    if (nameInputEl) nameInputEl.value = ''
    if (tagsInputEl) tagsInputEl.value = ''
    if (sqlInputEl) sqlInputEl.value = prefillSql
    if (saveBtnEl) saveBtnEl.textContent = t('panel.savedQueries.saveBtn')
    if (cancelEditBtnEl) cancelEditBtnEl.hidden = true
  }

  function syncDialectOptions() {
    if (!dialectSelectEl) return
    const activeDriver = getActiveConn?.()?.driver || ''
    const prev = dialectFilter
    dialectSelectEl.textContent = ''
    const allOpt = document.createElement('option')
    allOpt.value = 'all'
    allOpt.textContent = t('panel.savedQueries.allDialects')
    dialectSelectEl.appendChild(allOpt)

    if (activeDriver) {
      const drvOpt = document.createElement('option')
      drvOpt.value = activeDriver
      drvOpt.textContent = t('panel.savedQueries.activeDialectOnly', {
        driver: activeDriver.toUpperCase(),
      })
      dialectSelectEl.appendChild(drvOpt)
    }

    const stillValid = Array.from(dialectSelectEl.options).some((opt) => opt.value === prev)
    dialectFilter = stillValid ? prev : 'all'
    dialectSelectEl.value = dialectFilter
  }

  function getFilteredEntries() {
    const q = searchQuery.trim().toLowerCase()
    return entries.filter((entry) => {
      if (dialectFilter !== 'all') {
        if ((entry.dialect || '').toLowerCase() !== dialectFilter.toLowerCase()) return false
      }
      if (!q) return true
      const hayName = String(entry.name || '').toLowerCase()
      const haySql = String(entry.sql || '').toLowerCase()
      const hayTags = Array.isArray(entry.tags) ? entry.tags.join(' ').toLowerCase() : ''
      return hayName.includes(q) || haySql.includes(q) || hayTags.includes(q)
    })
  }

  function renderList() {
    if (!listEl) return
    if (countBadgeEl) countBadgeEl.textContent = formatNumber(entries.length)
    listEl.textContent = ''

    if (isLoading) {
      const loadingEl = document.createElement('div')
      loadingEl.className = 'panel-saved-empty'
      loadingEl.textContent = t('panel.savedQueries.loading')
      listEl.appendChild(loadingEl)
      return
    }

    const filtered = getFilteredEntries()
    if (filtered.length === 0) {
      const emptyEl = document.createElement('div')
      emptyEl.className = 'panel-saved-empty'
      emptyEl.textContent =
        entries.length === 0
          ? t('panel.savedQueries.empty')
          : t('panel.savedQueries.emptyFiltered')
      listEl.appendChild(emptyEl)
      return
    }

    for (const entry of filtered) {
      const card = document.createElement('div')
      card.className = 'panel-saved-item'
      card.dataset.entryId = entry.id

      const head = document.createElement('div')
      head.className = 'panel-saved-item-head'

      const titleWrap = document.createElement('div')
      titleWrap.className = 'panel-saved-item-title-wrap'

      const nameEl = document.createElement('span')
      nameEl.className = 'panel-saved-item-name'
      nameEl.textContent = entry.name
      nameEl.title = entry.name
      titleWrap.appendChild(nameEl)

      if (entry.dialect) {
        const dialectEl = document.createElement('span')
        dialectEl.className = 'badge badge-neutral panel-saved-dialect'
        dialectEl.textContent = String(entry.dialect).toUpperCase()
        titleWrap.appendChild(dialectEl)
      }

      head.appendChild(titleWrap)

      const sqlPreview = document.createElement('div')
      sqlPreview.className = 'panel-saved-item-sql'
      sqlPreview.textContent = String(entry.sql || '').replace(/\s+/g, ' ').trim()
      sqlPreview.title = entry.sql

      const foot = document.createElement('div')
      foot.className = 'panel-saved-item-foot'

      const tagsWrap = document.createElement('div')
      tagsWrap.className = 'panel-saved-tags'
      if (Array.isArray(entry.tags)) {
        for (const tag of entry.tags) {
          const chip = document.createElement('span')
          chip.className = 'panel-saved-tag'
          chip.textContent = tag
          tagsWrap.appendChild(chip)
        }
      }

      const actions = document.createElement('div')
      actions.className = 'panel-saved-item-actions'

      const loadBtn = document.createElement('button')
      loadBtn.type = 'button'
      loadBtn.className = 'mini-btn'
      loadBtn.dataset.action = 'load'
      loadBtn.textContent = t('panel.savedQueries.loadBtn')
      loadBtn.title = t('panel.savedQueries.loadBtnTitle')
      loadBtn.disabled = isBusy
      loadBtn.addEventListener('click', () => {
        switchTab?.('sql')
        setSqlText?.(entry.sql, { focus: true })
        close()
        focusSqlEditor?.()
      })

      const newTabBtn = document.createElement('button')
      newTabBtn.type = 'button'
      newTabBtn.className = 'mini-btn'
      newTabBtn.dataset.action = 'new-tab'
      newTabBtn.textContent = t('panel.savedQueries.newTabBtn')
      newTabBtn.title = t('panel.savedQueries.newTabTitle')
      newTabBtn.disabled = isBusy
      newTabBtn.addEventListener('click', () => {
        switchTab?.('sql')
        addConsoleTab?.(entry.sql, entry.name)
        close()
      })

      const editBtn = document.createElement('button')
      editBtn.type = 'button'
      editBtn.className = 'mini-btn'
      editBtn.dataset.action = 'edit'
      editBtn.textContent = t('common.edit')
      editBtn.disabled = isBusy
      editBtn.addEventListener('click', () => {
        editingId = entry.id
        editingDialect = entry.dialect
        if (nameInputEl) nameInputEl.value = entry.name
        if (tagsInputEl) {
          tagsInputEl.value = Array.isArray(entry.tags) ? entry.tags.join(', ') : ''
        }
        if (sqlInputEl) sqlInputEl.value = entry.sql
        if (saveBtnEl) saveBtnEl.textContent = t('panel.savedQueries.updateBtn')
        if (cancelEditBtnEl) cancelEditBtnEl.hidden = false
        setNotice('status', '')
        nameInputEl?.focus()
      })

      const delBtn = document.createElement('button')
      delBtn.type = 'button'
      delBtn.className = `mini-btn panel-saved-del-btn${confirmDeleteId === entry.id ? ' is-confirm' : ''}`
      delBtn.dataset.action = 'delete'
      delBtn.disabled = isBusy
      const isConfirming = confirmDeleteId === entry.id
      delBtn.textContent = isConfirming ? t('panel.savedQueries.confirmDeleteBtn') : t('common.delete')
      delBtn.setAttribute(
        'aria-label',
        isConfirming
          ? t('panel.savedQueries.confirmDeleteAria', { name: entry.name })
          : t('panel.savedQueries.deleteAria', { name: entry.name })
      )
      delBtn.addEventListener('click', () => {
        if (isBusy) return
        if (confirmDeleteId !== entry.id) {
          clearConfirmDeleteTimer()
          confirmDeleteId = entry.id
          renderList()
          confirmDeleteTimer = setTimeout(() => {
            confirmDeleteId = null
            confirmDeleteTimer = null
            if (isOpen()) renderList()
          }, 4000)
          return
        }
        clearConfirmDeleteTimer()
        confirmDeleteId = null
        void handleDelete(entry)
      })

      actions.append(loadBtn, newTabBtn, editBtn, delBtn)
      foot.append(tagsWrap, actions)
      card.append(head, sqlPreview, foot)
      listEl.appendChild(card)
    }
  }

  async function loadEntries() {
    const seq = ++loadSeq
    isLoading = true
    renderList()
    try {
      const res = await rpc('queries.saved.list')
      if (seq !== loadSeq || !isOpen()) return
      entries = Array.isArray(res?.entries) ? res.entries : []
    } catch (err) {
      if (seq !== loadSeq || !isOpen()) return
      entries = []
      setNotice('alert', t('panel.savedQueries.loadFailed', { message: describeError(err) }))
    } finally {
      if (seq === loadSeq && isOpen()) {
        isLoading = false
        renderList()
      }
    }
  }

  async function handleSave() {
    if (isBusy) return
    const name = String(nameInputEl?.value || '').trim()
    const sql = String(sqlInputEl?.value || '').trim()
    if (!name) {
      setNotice('alert', t('panel.savedQueries.nameRequired'))
      nameInputEl?.focus()
      return
    }
    if (!sql) {
      setNotice('alert', t('panel.savedQueries.sqlRequired'))
      sqlInputEl?.focus()
      return
    }

    const saveSessionSeq = sessionSeq
    const wasEditing = Boolean(editingId)
    const dialect = wasEditing ? editingDialect : getActiveConn?.()?.driver
    const tags = parseTagsInput(tagsInputEl?.value || '')

    isBusy = true
    loadSeq += 1
    isLoading = false
    if (cancelEditBtnEl) cancelEditBtnEl.disabled = true
    if (saveBtnEl) {
      saveBtnEl.disabled = true
      saveBtnEl.textContent = wasEditing
        ? t('panel.savedQueries.updating')
        : t('panel.savedQueries.saving')
    }
    renderList()
    try {
      const res = await rpc('queries.saved.save', {
        ...(editingId ? { id: editingId } : {}),
        name,
        sql,
        ...(dialect ? { dialect } : {}),
        tags,
      })
      if (saveSessionSeq !== sessionSeq || !isOpen()) return
      loadSeq += 1
      const savedEntry = res?.entry
      if (savedEntry) {
        entries = [savedEntry, ...entries.filter((e) => e.id !== savedEntry.id)]
      } else {
        await loadEntries()
        if (saveSessionSeq !== sessionSeq || !isOpen()) return
      }
      resetForm(getSqlText?.() || '')
      setNotice('status', t('panel.savedQueries.savedBanner', { name }))
      showBanner?.(t('panel.savedQueries.savedStatus', { name }), 'success')
    } catch (err) {
      if (saveSessionSeq !== sessionSeq || !isOpen()) return
      setNotice('alert', t('panel.savedQueries.saveFailed', { message: describeError(err) }))
    } finally {
      if (saveSessionSeq === sessionSeq) {
        isBusy = false
        if (cancelEditBtnEl) cancelEditBtnEl.disabled = false
        if (saveBtnEl) {
          saveBtnEl.disabled = false
          saveBtnEl.textContent = editingId
            ? t('panel.savedQueries.updateBtn')
            : t('panel.savedQueries.saveBtn')
        }
        if (isOpen()) renderList()
      }
    }
  }

  async function handleDelete(entry) {
    if (isBusy) return
    const deleteSessionSeq = sessionSeq
    isBusy = true
    loadSeq += 1
    isLoading = false
    if (cancelEditBtnEl) cancelEditBtnEl.disabled = true
    if (saveBtnEl) saveBtnEl.disabled = true
    renderList()
    try {
      await rpc('queries.saved.delete', { id: entry.id })
      if (deleteSessionSeq !== sessionSeq || !isOpen()) return
      loadSeq += 1
      entries = entries.filter((e) => e.id !== entry.id)
      if (editingId === entry.id) {
        resetForm(getSqlText?.() || '')
      }
      setNotice('status', t('panel.savedQueries.deletedBanner', { name: entry.name }))
      showBanner?.(t('panel.savedQueries.deletedStatus', { name: entry.name }), 'neutral')
    } catch (err) {
      if (deleteSessionSeq !== sessionSeq || !isOpen()) return
      setNotice('alert', t('panel.savedQueries.deleteFailed', { message: describeError(err) }))
    } finally {
      if (deleteSessionSeq === sessionSeq) {
        isBusy = false
        if (cancelEditBtnEl) cancelEditBtnEl.disabled = false
        if (saveBtnEl) saveBtnEl.disabled = false
        if (isOpen()) renderList()
      }
    }
  }

  function buildModalDom() {
    const backdrop = document.createElement('div')
    backdrop.id = 'savedQueriesModal'
    backdrop.className = 'modal-backdrop'
    backdrop.setAttribute('role', 'dialog')
    backdrop.setAttribute('aria-modal', 'true')
    backdrop.setAttribute('aria-labelledby', 'panelSavedQueriesTitle')

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && !isBusy) close()
    })

    const card = document.createElement('div')
    card.className = 'modal-card modal-card-wide panel-saved-modal-card'

    const head = document.createElement('div')
    head.className = 'drawer-head'
    const headLeft = document.createElement('div')
    headLeft.className = 'input-group'
    const titleEl = document.createElement('h3')
    titleEl.id = 'panelSavedQueriesTitle'
    titleEl.className = 'panel-title'
    titleEl.textContent = t('panel.savedQueries.title')
    countBadgeEl = document.createElement('span')
    countBadgeEl.className = 'badge badge-neutral'
    countBadgeEl.textContent = '0'
    headLeft.append(titleEl, countBadgeEl)

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'btn btn-ghost btn-sm'
    closeBtn.textContent = '×'
    closeBtn.setAttribute('aria-label', t('panel.savedQueries.closeAria'))
    closeBtn.addEventListener('click', () => {
      if (!isBusy) close()
    })
    head.append(headLeft, closeBtn)

    noticeEl = document.createElement('div')
    noticeEl.className = 'banner'
    noticeEl.hidden = true

    const form = document.createElement('div')
    form.className = 'panel-saved-form'

    const metaRow = document.createElement('div')
    metaRow.className = 'field-row'

    const nameField = document.createElement('label')
    nameField.className = 'field'
    const nameLbl = document.createElement('span')
    nameLbl.className = 'field-label'
    nameLbl.textContent = t('panel.savedQueries.nameLabel')
    nameInputEl = document.createElement('input')
    nameInputEl.id = 'panelSavedNameInput'
    nameInputEl.className = 'input'
    nameInputEl.type = 'text'
    nameInputEl.maxLength = 120
    nameInputEl.placeholder = t('panel.savedQueries.namePlaceholder')
    nameInputEl.setAttribute('aria-label', t('panel.savedQueries.nameAria'))
    nameField.append(nameLbl, nameInputEl)

    const tagsField = document.createElement('label')
    tagsField.className = 'field'
    const tagsLbl = document.createElement('span')
    tagsLbl.className = 'field-label'
    tagsLbl.textContent = t('panel.savedQueries.tagsLabel')
    tagsInputEl = document.createElement('input')
    tagsInputEl.id = 'panelSavedTagsInput'
    tagsInputEl.className = 'input'
    tagsInputEl.type = 'text'
    tagsInputEl.maxLength = 160
    tagsInputEl.placeholder = t('panel.savedQueries.tagsPlaceholder')
    tagsInputEl.setAttribute('aria-label', t('panel.savedQueries.tagsAria'))
    tagsField.append(tagsLbl, tagsInputEl)

    metaRow.append(nameField, tagsField)

    const sqlField = document.createElement('label')
    sqlField.className = 'field'
    const sqlLbl = document.createElement('span')
    sqlLbl.className = 'field-label'
    sqlLbl.textContent = t('panel.savedQueries.sqlLabel')
    sqlInputEl = document.createElement('textarea')
    sqlInputEl.id = 'panelSavedSqlInput'
    sqlInputEl.className = 'textarea panel-saved-sql-input'
    sqlInputEl.spellcheck = false
    sqlInputEl.placeholder = t('panel.savedQueries.sqlPlaceholder')
    sqlInputEl.setAttribute('aria-label', t('panel.savedQueries.sqlAria'))
    sqlField.append(sqlLbl, sqlInputEl)

    const formActions = document.createElement('div')
    formActions.className = 'panel-saved-form-actions'
    cancelEditBtnEl = document.createElement('button')
    cancelEditBtnEl.id = 'panelSavedCancelEditBtn'
    cancelEditBtnEl.type = 'button'
    cancelEditBtnEl.className = 'btn btn-ghost btn-sm'
    cancelEditBtnEl.textContent = t('panel.savedQueries.cancelEditBtn')
    cancelEditBtnEl.hidden = true
    cancelEditBtnEl.addEventListener('click', () => {
      if (isBusy) return
      resetForm(getSqlText?.() || '')
      setNotice('status', '')
    })
    saveBtnEl = document.createElement('button')
    saveBtnEl.id = 'panelSavedSaveBtn'
    saveBtnEl.type = 'button'
    saveBtnEl.className = 'btn btn-primary btn-sm'
    saveBtnEl.textContent = t('panel.savedQueries.saveBtn')
    saveBtnEl.addEventListener('click', () => void handleSave())
    formActions.append(cancelEditBtnEl, saveBtnEl)

    form.append(metaRow, sqlField, formActions)

    const filterRow = document.createElement('div')
    filterRow.className = 'panel-saved-filter-row'
    searchInputEl = document.createElement('input')
    searchInputEl.id = 'panelSavedSearchInput'
    searchInputEl.className = 'input'
    searchInputEl.type = 'search'
    searchInputEl.placeholder = t('panel.savedQueries.filterPlaceholder')
    searchInputEl.setAttribute('aria-label', t('panel.savedQueries.filterAria'))
    searchInputEl.value = searchQuery
    searchInputEl.addEventListener('input', (e) => {
      searchQuery = e.target.value || ''
      renderList()
    })

    dialectSelectEl = document.createElement('select')
    dialectSelectEl.id = 'panelSavedDialectSelect'
    dialectSelectEl.className = 'select panel-saved-dialect-select'
    dialectSelectEl.setAttribute('aria-label', t('panel.savedQueries.allDialects'))
    dialectSelectEl.addEventListener('change', (e) => {
      dialectFilter = e.target.value || 'all'
      renderList()
    })
    filterRow.append(searchInputEl, dialectSelectEl)

    listEl = document.createElement('div')
    listEl.id = 'panelSavedList'
    listEl.className = 'panel-saved-list'

    card.append(head, noticeEl, form, filterRow, listEl)
    backdrop.appendChild(card)
    return backdrop
  }

  function open() {
    closeOverlays?.()
    close()
    searchQuery = ''
    dialectFilter = 'all'
    backdropEl = buildModalDom()
    document.body.appendChild(backdropEl)
    syncDialectOptions()
    resetForm(getSqlText?.() || '')
    setNotice('status', '')
    nameInputEl?.focus()
    void loadEntries()
  }

  function close() {
    sessionSeq += 1
    loadSeq += 1
    clearConfirmDeleteTimer()
    confirmDeleteId = null
    editingId = null
    editingDialect = undefined
    isBusy = false
    isLoading = false
    if (backdropEl) {
      backdropEl.remove()
      backdropEl = null
    }
    countBadgeEl = null
    noticeEl = null
    nameInputEl = null
    tagsInputEl = null
    sqlInputEl = null
    saveBtnEl = null
    cancelEditBtnEl = null
    searchInputEl = null
    dialectSelectEl = null
    listEl = null
  }

  function refreshLocale() {
    if (!isOpen()) return
    const savedName = nameInputEl?.value || ''
    const savedTags = tagsInputEl?.value || ''
    const savedSql = sqlInputEl?.value || ''
    const savedNoticeText = noticeEl && !noticeEl.hidden ? noticeEl.textContent || '' : ''
    const savedNoticeRole = noticeEl?.getAttribute?.('role') === 'alert' ? 'alert' : 'status'
    const prevEditingId = editingId
    const prevEditingDialect = editingDialect
    const prevSearch = searchQuery
    const prevDialect = dialectFilter
    const prevEntries = entries

    if (backdropEl) backdropEl.remove()
    backdropEl = buildModalDom()
    document.body.appendChild(backdropEl)
    entries = prevEntries
    editingId = prevEditingId
    editingDialect = prevEditingDialect
    searchQuery = prevSearch
    dialectFilter = prevDialect
    syncDialectOptions()
    if (nameInputEl) nameInputEl.value = savedName
    if (tagsInputEl) tagsInputEl.value = savedTags
    if (sqlInputEl) sqlInputEl.value = savedSql
    if (searchInputEl) searchInputEl.value = prevSearch
    if (saveBtnEl) {
      saveBtnEl.disabled = isBusy
      saveBtnEl.textContent = isBusy
        ? (editingId ? t('panel.savedQueries.updating') : t('panel.savedQueries.saving'))
        : (editingId ? t('panel.savedQueries.updateBtn') : t('panel.savedQueries.saveBtn'))
    }
    if (cancelEditBtnEl) {
      cancelEditBtnEl.hidden = !editingId
      cancelEditBtnEl.disabled = isBusy
    }
    if (savedNoticeText) {
      setNotice(savedNoticeRole, savedNoticeText)
    }
    renderList()
  }

  return {
    open,
    close,
    isOpen,
    isBusy: () => isBusy,
    refreshLocale,
  }
}
