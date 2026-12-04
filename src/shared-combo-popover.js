// src/shared-combo-popover.js
// Shared searchable combobox popover controller for Side Panel and Studio Table Designers.

import { t } from './shared-i18n.js'

const DEFAULT_SEARCH_THRESHOLD = 6
const DEFAULT_MAX_HEIGHT = 256
const DEFAULT_MIN_WIDTH = 176

/**
 * Builds an isolated searchable combobox popover controller parameterized by CSS classes and layout options.
 */
export function createComboPopoverController(adapter) {
  const c = adapter.classes
  const searchThreshold =
    typeof adapter.searchThreshold === 'number' && adapter.searchThreshold >= 0
      ? adapter.searchThreshold
      : DEFAULT_SEARCH_THRESHOLD
  const maxHeightLimit =
    typeof adapter.maxHeight === 'number' && adapter.maxHeight > 0
      ? adapter.maxHeight
      : DEFAULT_MAX_HEIGHT
  const minWidthFloor =
    typeof adapter.minWidth === 'number' && adapter.minWidth > 0
      ? adapter.minWidth
      : DEFAULT_MIN_WIDTH
  const fallbackVw = adapter.vwFallback || 400
  const fallbackVh = adapter.vhFallback || 600
  const closeOnScroll = adapter.closeOnScroll !== false
  const closeOnResize = adapter.closeOnResize !== false

  let activePopover = null
  let activeOwner = null
  let activeToggle = null
  let cleanupListeners = null
  let seqCounter = 1

  function close() {
    if (cleanupListeners) {
      cleanupListeners()
      cleanupListeners = null
    }
    if (activePopover) {
      activePopover.remove?.()
      activePopover = null
    }
    if (activeToggle) {
      activeToggle.setAttribute?.('aria-expanded', 'false')
      activeToggle = null
    }
    activeOwner = null
  }

  function isOpen() {
    return Boolean(activePopover && activePopover.isConnected !== false)
  }

  function createInput(options) {
    const wrap = document.createElement('div')
    wrap.className = c.wrap

    const input = document.createElement('input')
    input.type = 'text'
    input.className = options.className || c.input
    input.value = options.value
    input.disabled = Boolean(options.disabled)
    if (options.placeholder) {
      input.placeholder = options.placeholder
    }
    input.addEventListener('input', () => {
      options.onChange(input.value)
    })

    const toggleBtn = document.createElement('button')
    toggleBtn.type = 'button'
    toggleBtn.className = c.toggle
    toggleBtn.tabIndex = 0
    toggleBtn.disabled = Boolean(options.disabled)
    toggleBtn.title = adapter.toggleTitle()
    toggleBtn.setAttribute?.('aria-haspopup', 'listbox')
    toggleBtn.setAttribute?.('aria-expanded', 'false')
    toggleBtn.textContent = '▾'

    let itemBtns = []
    let filteredValues = []
    let highlightedIdx = -1

    const isOwnOpen = () => {
      return Boolean(
        activePopover &&
          input.dataset?.comboId &&
          activePopover.dataset?.ownerId === input.dataset.comboId
      )
    }

    const applyHighlight = (nextIdx) => {
      if (itemBtns.length === 0) {
        highlightedIdx = -1
        return
      }
      const wrapped = ((nextIdx % itemBtns.length) + itemBtns.length) % itemBtns.length
      highlightedIdx = wrapped
      itemBtns.forEach((btn, idx) => {
        const isHl = idx === highlightedIdx
        btn.classList?.toggle?.(c.itemActive, isHl)
        btn.classList?.toggle?.('highlighted', isHl)
        btn.setAttribute?.('aria-selected', isHl ? 'true' : 'false')
      })
      itemBtns[highlightedIdx]?.scrollIntoView?.({ block: 'nearest' })
    }

    const commitItem = (itemText, restoreFocus = false) => {
      input.value = itemText
      options.onChange(itemText)
      itemBtns = []
      filteredValues = []
      highlightedIdx = -1
      close()
      if (restoreFocus) {
        input.focus?.()
      }
    }

    const handleListKeydown = (e, allowOpenOnDown) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (!isOwnOpen()) {
          if (allowOpenOnDown) openMenu(false, false)
        } else {
          applyHighlight(highlightedIdx + 1)
        }
      } else if (e.key === 'ArrowUp') {
        if (isOwnOpen()) {
          e.preventDefault()
          applyHighlight(highlightedIdx - 1)
        }
      } else if (e.key === 'Enter') {
        const fromSearch = !allowOpenOnDown
        if (isOwnOpen() && filteredValues.length > 0 && (highlightedIdx >= 0 || fromSearch)) {
          e.preventDefault()
          const targetIdx = highlightedIdx >= 0 && highlightedIdx < filteredValues.length ? highlightedIdx : 0
          commitItem(filteredValues[targetIdx], true)
        }
      } else if (e.key === 'Escape') {
        if (isOwnOpen()) {
          e.preventDefault()
          e.stopPropagation()
          close()
          input.focus?.()
        }
      }
    }

    const openMenu = (toggleIfOpen = true, focusSearchOnOpen = false) => {
      if (input.disabled) return
      if (activePopover) {
        const wasSame = activeOwner === wrap
        const prevOwnerId = activePopover.dataset?.ownerId
        close()
        itemBtns = []
        filteredValues = []
        highlightedIdx = -1
        if (toggleIfOpen && (wasSame || (input.dataset?.comboId && prevOwnerId === input.dataset.comboId))) {
          return
        }
      }
      if (typeof document === 'undefined' || !document.body) return

      const comboId = `combo_${seqCounter++}`
      if (input.dataset) input.dataset.comboId = comboId

      const baseItems =
        options.items && options.items.length > 0
          ? [...options.items]
          : options.fallbackItems && options.fallbackItems.length > 0
            ? [...options.fallbackItems]
            : []

      const pop = document.createElement('div')
      pop.className = c.popover
      pop.setAttribute('role', 'listbox')
      if (pop.dataset) pop.dataset.ownerId = comboId

      const hasSearch = baseItems.length > searchThreshold
      let searchInp = null

      if (hasSearch) {
        const head = document.createElement('div')
        head.className = c.head
        searchInp = document.createElement('input')
        searchInp.type = 'search'
        searchInp.className = c.search
        const ph =
          typeof adapter.searchPlaceholder === 'function'
            ? adapter.searchPlaceholder()
            : t('shared.select.searchPlaceholder')
        const aria =
          typeof adapter.searchAriaLabel === 'function'
            ? adapter.searchAriaLabel()
            : t('shared.select.searchAria')
        searchInp.placeholder = ph
        searchInp.setAttribute('aria-label', aria)
        head.appendChild(searchInp)
        pop.appendChild(head)
      }

      const listBox = document.createElement('div')
      listBox.className = c.list
      pop.appendChild(listBox)

      const renderItems = (rawQuery = '') => {
        const q = rawQuery.trim().toLowerCase()
        const currentUpper = input.value.trim().toUpperCase()
        const matched = q ? baseItems.filter((item) => item.toLowerCase().includes(q)) : baseItems

        listBox.textContent = ''
        itemBtns = []
        filteredValues = [...matched]
        highlightedIdx = -1

        if (matched.length === 0) {
          const emptyEl = document.createElement('div')
          emptyEl.className = c.empty
          emptyEl.textContent =
            typeof adapter.emptyText === 'function'
              ? adapter.emptyText(rawQuery.trim())
              : rawQuery.trim()
                ? t('shared.select.noMatches', { query: rawQuery.trim() })
                : t('shared.select.noOptions')
          listBox.appendChild(emptyEl)
          return
        }

        matched.forEach((itemText, idx) => {
          const optBtn = document.createElement('button')
          optBtn.type = 'button'
          const isCurrent = currentUpper.length > 0 && itemText.trim().toUpperCase() === currentUpper
          if (!q && isCurrent && highlightedIdx === -1) {
            highlightedIdx = idx
          }
          optBtn.className = `${c.item}${isCurrent && c.itemCurrent ? ` ${c.itemCurrent}` : ''}`
          optBtn.setAttribute('role', 'option')
          optBtn.setAttribute('aria-selected', 'false')
          optBtn.textContent = itemText
          optBtn.title = itemText
          optBtn.addEventListener('mousedown', (e) => {
            e.preventDefault()
            e.stopPropagation()
            commitItem(itemText, false)
          })
          optBtn.addEventListener('click', (e) => {
            e.preventDefault()
            e.stopPropagation()
            if (!isOwnOpen()) return
            commitItem(itemText, true)
          })
          optBtn.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Escape') {
              handleListKeydown(e, false)
            }
          })
          optBtn.addEventListener('mouseenter', () => {
            applyHighlight(idx)
          })
          itemBtns.push(optBtn)
          listBox.appendChild(optBtn)
        })

        if (highlightedIdx === -1 && itemBtns.length > 0 && q.length > 0) {
          applyHighlight(0)
        } else if (highlightedIdx >= 0) {
          applyHighlight(highlightedIdx)
        }
      }

      if (searchInp) {
        searchInp.addEventListener('input', () => {
          renderItems(searchInp.value)
        })
        searchInp.addEventListener('keydown', (e) => {
          handleListKeydown(e, false)
        })
      }

      renderItems('')

      pop.style.visibility = 'hidden'
      pop.style.left = '6px'
      pop.style.top = '6px'
      document.body.appendChild(pop)
      activePopover = pop
      activeOwner = wrap
      activeToggle = toggleBtn
      toggleBtn.setAttribute?.('aria-expanded', 'true')

      const rect = typeof wrap.getBoundingClientRect === 'function' ? wrap.getBoundingClientRect() : null
      const vh = (typeof window !== 'undefined' && window.innerHeight) || fallbackVh
      const vw = (typeof window !== 'undefined' && window.innerWidth) || fallbackVw
      const maxAllowedW = Math.max(120, vw - 12)
      const minW = Math.min(Math.max(minWidthFloor, Math.round(rect?.width || minWidthFloor)), maxAllowedW)
      pop.style.minWidth = `${minW}px`
      pop.style.maxWidth = `${maxAllowedW}px`

      const popRect = typeof pop.getBoundingClientRect === 'function' ? pop.getBoundingClientRect() : null
      const actualW = Math.min(Math.ceil((popRect?.width && popRect.width > 0 ? popRect.width : minW)), maxAllowedW)
      const headerOverhead = hasSearch ? 42 : 8
      const estH = Math.min(maxHeightLimit, baseItems.length * 28 + headerOverhead)
      const measuredH = popRect?.height && popRect.height > 0 ? Math.ceil(popRect.height) : estH
      const desiredH = Math.min(maxHeightLimit, measuredH)
      const rectBottom = rect?.bottom ?? 0
      const rectTop = rect?.top ?? 0
      const rectLeft = rect?.left ?? 6
      const spaceBelow = Math.max(0, Math.floor(vh - rectBottom - 8))
      const spaceAbove = Math.max(0, Math.floor(rectTop - 8))
      const openAbove = spaceBelow < desiredH && spaceAbove > spaceBelow
      const availH = openAbove ? spaceAbove : spaceBelow
      const resolvedMaxH = Math.max(64, Math.min(maxHeightLimit, availH))
      const usedH = Math.min(desiredH, resolvedMaxH)
      const top = openAbove
        ? Math.max(6, Math.round(rectTop - usedH - 2))
        : Math.max(6, Math.min(Math.round(rectBottom + 2), Math.max(6, vh - usedH - 6)))
      const left = Math.max(6, Math.min(Math.round(rectLeft), Math.max(6, vw - actualW - 6)))
      pop.style.maxHeight = `${resolvedMaxH}px`
      pop.style.top = `${top}px`
      pop.style.left = `${left}px`
      pop.style.visibility = ''

      if (focusSearchOnOpen && searchInp) {
        searchInp.focus?.()
      }

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        const onDocDown = (ev) => {
          const target = typeof Node !== 'undefined' && ev.target instanceof Node ? ev.target : null
          if (target && (wrap.contains?.(target) || pop.contains?.(target))) return
          close()
        }
        const onAnyScroll = (ev) => {
          const target = ev.target
          if (
            target &&
            (target === pop || (typeof Node !== 'undefined' && target instanceof Node && pop.contains?.(target)))
          ) {
            return
          }
          close()
        }
        const onWinResize = () => close()
        window.addEventListener('mousedown', onDocDown, true)
        if (closeOnScroll && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('scroll', onAnyScroll, true)
        }
        if (closeOnResize) {
          window.addEventListener('resize', onWinResize)
        }
        cleanupListeners = () => {
          window.removeEventListener('mousedown', onDocDown, true)
          if (closeOnScroll && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('scroll', onAnyScroll, true)
          }
          if (closeOnResize) {
            window.removeEventListener('resize', onWinResize)
          }
        }
      }
    }

    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      openMenu(true, true)
    })

    toggleBtn.addEventListener('keydown', (e) => {
      handleListKeydown(e, true)
    })

    input.addEventListener('keydown', (e) => {
      handleListKeydown(e, true)
    })

    wrap.appendChild(input)
    wrap.appendChild(toggleBtn)
    return { wrap, input }
  }

  return {
    createInput,
    isOpen,
    close,
  }
}
