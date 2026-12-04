import { getLocale, normalizeLocaleTag, t } from './shared-i18n.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const PICKER_STYLE_ID = 'datanoa-lang-picker-style'

export const UI_LANGUAGE_CHOICES = Object.freeze([
  Object.freeze({ value: 'auto', code: 'AUTO', labelKey: 'common.language.auto', autonym: null }),
  Object.freeze({ value: 'en', code: 'EN', autonym: 'English' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'vi', code: 'VI', autonym: 'Tiếng Việt' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'ja', code: 'JA', autonym: '日本語' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'zh', code: 'ZH', autonym: '中文' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'ko', code: 'KO', autonym: '한국어' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'es', code: 'ES', autonym: 'Español' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'fr', code: 'FR', autonym: 'Français' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'de', code: 'DE', autonym: 'Deutsch' }), // i18n-ignore: native language autonym
  Object.freeze({ value: 'pt', code: 'PT', autonym: 'Português' }), // i18n-ignore: native language autonym
])

const AUTONYM_BY_LOCALE = new Map(
  UI_LANGUAGE_CHOICES.filter((c) => typeof c.autonym === 'string' && c.autonym).map((c) => [
    c.value,
    c.autonym,
  ])
)

const LANGUAGE_PICKER_CSS = `
.datanoa-lang-picker-menu {
  position: fixed;
  z-index: 2147483000;
  min-width: 216px;
  max-width: 260px;
  padding: 5px;
  border-radius: 8px;
  background: var(--surface, var(--orca-popover, var(--bg, #000000)));
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  border: 1px solid var(--border-strong, var(--border, var(--orca-border, rgba(255, 255, 255, 0.12))));
  box-shadow: var(--menu-shadow, var(--shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.45)));
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  outline: none;
  font-family: var(--ui-font, var(--font, inherit));
}
.datanoa-lang-picker-item {
  width: 100%;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font-size: 12px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition: background-color 110ms ease, border-color 110ms ease;
}
.datanoa-lang-picker-item:hover,
.datanoa-lang-picker-item:focus-visible {
  background: var(--hover, var(--orca-accent, rgba(255, 255, 255, 0.08)));
  outline: none;
}
.datanoa-lang-picker-item:focus-visible {
  border-color: var(--accent-ring, var(--orca-ring, var(--btn-primary-bg, #2563eb)));
}
.datanoa-lang-picker-item.is-selected {
  background: var(--active, var(--hover, var(--orca-accent, rgba(255, 255, 255, 0.08))));
  font-weight: 600;
}
.datanoa-lang-picker-code {
  flex: 0 0 auto;
  min-width: 34px;
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #8a8a8a)));
}
.datanoa-lang-picker-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.datanoa-lang-picker-check {
  flex: 0 0 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-ring, var(--orca-ring, var(--btn-primary-bg, #2563eb)));
}
html.light .datanoa-lang-picker-menu,
body.light .datanoa-lang-picker-menu {
  background: var(--surface, var(--orca-popover, var(--bg, #ffffff)));
  color: var(--text, var(--t1, var(--orca-foreground, #0f172a)));
  border-color: var(--border-strong, var(--border, var(--orca-border, rgba(15, 23, 42, 0.16))));
  box-shadow: var(--menu-shadow, var(--shadow-lg, 0 8px 24px rgba(15, 23, 42, 0.14)));
}
html.light .datanoa-lang-picker-item:hover,
body.light .datanoa-lang-picker-item:hover,
html.light .datanoa-lang-picker-item:focus-visible,
body.light .datanoa-lang-picker-item:focus-visible {
  background: var(--hover, var(--orca-accent, rgba(15, 23, 42, 0.08)));
}
html.light .datanoa-lang-picker-item.is-selected,
body.light .datanoa-lang-picker-item.is-selected {
  background: var(--active, var(--hover, var(--orca-accent, rgba(15, 23, 42, 0.12))));
}
`

let activePickerState = null

export function normalizeUiLanguageSetting(value) {
  if (typeof value !== 'string') return 'auto'
  const clean = value.trim().toLowerCase()
  if (!clean || clean === 'auto') return 'auto'
  return normalizeLocaleTag(clean) ?? 'auto'
}

export function getLanguageAutonym(locale) {
  const normalized = normalizeLocaleTag(locale)
  return normalized ? AUTONYM_BY_LOCALE.get(normalized) ?? null : null
}

export function formatUiLanguageButtonTitle(currentSetting, activeLocale) {
  const normalizedSetting = normalizeUiLanguageSetting(currentSetting)
  const resolvedLocale =
    typeof activeLocale === 'string' && activeLocale.trim() ? activeLocale : getLocale()
  if (normalizedSetting === 'auto') {
    const autonym = getLanguageAutonym(resolvedLocale)
    const label = autonym
      ? t('common.language.autoWithLocale', { locale: autonym })
      : t('common.language.auto')
    return t('common.language.currentTitle', { locale: label })
  }
  const explicitAutonym =
    getLanguageAutonym(normalizedSetting) || getLanguageAutonym(resolvedLocale) || normalizedSetting
  return t('common.language.currentTitle', { locale: explicitAutonym })
}

function createPickerSvg(size, strokeWidth) {
  const dim = String(Number.isFinite(size) && size > 0 ? size : 12)
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', dim)
  svg.setAttribute('height', dim)
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', String(strokeWidth))
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  return svg
}

export function createGlobeIconSvg(size = 12) {
  const svg = createPickerSvg(size, 2)

  const outer = document.createElementNS(SVG_NS, 'circle')
  outer.setAttribute('cx', '12')
  outer.setAttribute('cy', '12')
  outer.setAttribute('r', '10')
  svg.appendChild(outer)

  const equator = document.createElementNS(SVG_NS, 'line')
  equator.setAttribute('x1', '2')
  equator.setAttribute('y1', '12')
  equator.setAttribute('x2', '22')
  equator.setAttribute('y2', '12')
  svg.appendChild(equator)

  const meridian = document.createElementNS(SVG_NS, 'path')
  meridian.setAttribute(
    'd',
    'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'
  )
  svg.appendChild(meridian)

  return svg
}

function createCheckIconSvg(size = 12) {
  const svg = createPickerSvg(size, 2.5)
  const poly = document.createElementNS(SVG_NS, 'polyline')
  poly.setAttribute('points', '20 6 9 17 4 12')
  svg.appendChild(poly)
  return svg
}

function ensurePickerStyleElement() {
  if (typeof document === 'undefined') return
  if (document.getElementById(PICKER_STYLE_ID)) return
  const styleEl = document.createElement('style')
  styleEl.id = PICKER_STYLE_ID
  styleEl.textContent = LANGUAGE_PICKER_CSS
  ;(document.head || document.documentElement || document.body)?.appendChild(styleEl)
}

function positionPickerMenu(menuEl, anchorEl) {
  const vw =
    (typeof window !== 'undefined' && window.innerWidth) ||
    document.documentElement?.clientWidth ||
    1280
  const vh =
    (typeof window !== 'undefined' && window.innerHeight) ||
    document.documentElement?.clientHeight ||
    800
  const rect =
    typeof anchorEl.getBoundingClientRect === 'function'
      ? anchorEl.getBoundingClientRect()
      : { left: 16, top: 40, right: 96, bottom: 64, width: 80, height: 24 }

  const gap = 6
  const margin = 8
  const estimatedHeight = 320
  const menuWidth = 224
  const spaceBelow = Math.max(0, vh - rect.bottom)
  const spaceAbove = Math.max(0, rect.top)
  const placeTop = spaceBelow < estimatedHeight && spaceAbove > spaceBelow

  menuEl.dataset.placement = placeTop ? 'top' : 'bottom'
  if (placeTop) {
    menuEl.style.top = ''
    menuEl.style.bottom = `${Math.max(margin, Math.round(vh - rect.top + gap))}px`
    menuEl.style.maxHeight = `${Math.max(140, Math.min(360, Math.floor(spaceAbove - gap - margin)))}px`
  } else {
    menuEl.style.bottom = ''
    const topPos = Math.max(margin, Math.min(vh - 140, Math.round(rect.bottom + gap)))
    menuEl.style.top = `${topPos}px`
    menuEl.style.maxHeight = `${Math.max(140, Math.min(360, Math.floor(spaceBelow - gap - margin)))}px`
  }

  const alignRight = rect.left + menuWidth > vw - margin || rect.right > vw - 140
  const rawLeft = alignRight ? rect.right - menuWidth : rect.left
  const clampedLeft = Math.max(margin, Math.min(vw - menuWidth - margin, Math.round(rawLeft)))
  menuEl.style.left = `${clampedLeft}px`
}

export function isSharedLanguagePickerOpen() {
  return Boolean(activePickerState)
}

export function closeActiveSharedLanguagePicker(options) {
  const state = activePickerState
  if (!state) return false
  activePickerState = null
  state.cleanup()
  if (state.anchorEl && typeof state.anchorEl.setAttribute === 'function') {
    state.anchorEl.setAttribute('aria-expanded', 'false')
  }
  state.menuEl.remove()
  if (options?.restoreFocus && state.anchorEl && typeof state.anchorEl.focus === 'function') {
    try {
      state.anchorEl.focus()
    } catch {
      // Ignore focus restoration errors on detached elements
    }
  }
  if (typeof state.onClose === 'function') {
    state.onClose()
  }
  return true
}

export function openSharedLanguagePicker(options) {
  if (!options || !options.anchorEl || typeof document === 'undefined') return null
  const { anchorEl, currentSetting, activeLocale, onSelect, onClose } = options

  if (activePickerState && activePickerState.anchorEl === anchorEl) {
    closeActiveSharedLanguagePicker({ restoreFocus: false })
    return {
      close: () => false,
    }
  }

  closeActiveSharedLanguagePicker({ restoreFocus: false })
  ensurePickerStyleElement()

  const normalizedSetting = normalizeUiLanguageSetting(currentSetting)
  const resolvedLocale =
    typeof activeLocale === 'string' && activeLocale.trim() ? activeLocale : getLocale()

  const menuEl = document.createElement('div')
  menuEl.className = 'datanoa-lang-picker-menu'
  menuEl.setAttribute('role', 'menu')
  menuEl.setAttribute('aria-label', t('common.language.menuAria'))
  menuEl.tabIndex = -1

  if (!anchorEl.getAttribute('aria-haspopup')) {
    anchorEl.setAttribute('aria-haspopup', 'menu')
  }
  anchorEl.setAttribute('aria-expanded', 'true')

  const itemButtons = []
  let selectedIdx = 0

  UI_LANGUAGE_CHOICES.forEach((choice, idx) => {
    const isSelected = normalizedSetting === choice.value
    if (isSelected) selectedIdx = idx

    let labelText = choice.autonym || ''
    if (choice.value === 'auto') {
      const autonym = getLanguageAutonym(resolvedLocale)
      labelText = autonym
        ? t('common.language.autoWithLocale', { locale: autonym })
        : t(choice.labelKey || 'common.language.auto')
    }

    const itemBtn = document.createElement('button')
    itemBtn.type = 'button'
    itemBtn.className = isSelected
      ? 'datanoa-lang-picker-item is-selected'
      : 'datanoa-lang-picker-item'
    itemBtn.setAttribute('role', 'menuitemradio')
    itemBtn.setAttribute('aria-checked', isSelected ? 'true' : 'false')
    itemBtn.dataset.localeValue = choice.value
    itemBtn.tabIndex = isSelected ? 0 : -1

    const codeSpan = document.createElement('span')
    codeSpan.className = 'datanoa-lang-picker-code'
    codeSpan.textContent = choice.code

    const labelSpan = document.createElement('span')
    labelSpan.className = 'datanoa-lang-picker-label'
    labelSpan.textContent = labelText

    const checkSpan = document.createElement('span')
    checkSpan.className = 'datanoa-lang-picker-check'
    checkSpan.setAttribute('aria-hidden', 'true')
    if (isSelected) {
      checkSpan.appendChild(createCheckIconSvg(12))
    }

    itemBtn.appendChild(codeSpan)
    itemBtn.appendChild(labelSpan)
    itemBtn.appendChild(checkSpan)
    menuEl.appendChild(itemBtn)
    itemButtons.push(itemBtn)
  })

  let focusedIndex = selectedIdx
  const focusItemAt = (nextIdx) => {
    if (itemButtons.length === 0) return
    const wrapped = ((nextIdx % itemButtons.length) + itemButtons.length) % itemButtons.length
    focusedIndex = wrapped
    itemButtons.forEach((btn, idx) => {
      btn.tabIndex = idx === wrapped ? 0 : -1
    })
    const target = itemButtons[wrapped]
    if (target && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true })
      } catch {
        target.focus()
      }
    }
  }

  const getCurrentFocusedIndex = () => {
    const active = document.activeElement
    const found = itemButtons.findIndex((btn) => btn === active)
    return found >= 0 ? found : focusedIndex
  }

  const chooseIndex = (idx, restoreFocus = false) => {
    const choice = UI_LANGUAGE_CHOICES[idx]
    if (!choice) return
    closeActiveSharedLanguagePicker({ restoreFocus })
    if (typeof onSelect === 'function') {
      onSelect(choice.value)
    }
  }

  itemButtons.forEach((btn, idx) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      chooseIndex(idx, false)
    })
  })

  const onMenuKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      focusItemAt(getCurrentFocusedIndex() + 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      focusItemAt(getCurrentFocusedIndex() - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      e.stopPropagation()
      focusItemAt(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      e.stopPropagation()
      focusItemAt(itemButtons.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      chooseIndex(getCurrentFocusedIndex(), true)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeActiveSharedLanguagePicker({ restoreFocus: true })
    } else if (e.key === 'Tab') {
      closeActiveSharedLanguagePicker({ restoreFocus: false })
    }
  }

  const onDocPointerDown = (e) => {
    const target = e?.target
    if (target && (menuEl.contains(target) || anchorEl.contains(target))) {
      return
    }
    closeActiveSharedLanguagePicker({ restoreFocus: false })
  }

  const onDocKeyDown = (e) => {
    if (e.key === 'Escape' && activePickerState?.menuEl === menuEl) {
      e.preventDefault()
      e.stopPropagation()
      closeActiveSharedLanguagePicker({ restoreFocus: true })
    }
  }

  const onViewportChange = (e) => {
    if (e?.type === 'scroll' && e.target === menuEl) return
    if (anchorEl.isConnected === false) {
      closeActiveSharedLanguagePicker({ restoreFocus: false })
      return
    }
    if (activePickerState?.menuEl === menuEl) {
      positionPickerMenu(menuEl, anchorEl)
    }
  }

  menuEl.addEventListener('keydown', onMenuKeyDown)
  document.addEventListener('pointerdown', onDocPointerDown, true)
  document.addEventListener('keydown', onDocKeyDown, false)
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
  }

  const cleanup = () => {
    menuEl.removeEventListener('keydown', onMenuKeyDown)
    document.removeEventListener('pointerdown', onDocPointerDown, true)
    document.removeEventListener('keydown', onDocKeyDown, false)
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }

  activePickerState = {
    anchorEl,
    menuEl,
    onClose,
    cleanup,
  }

  positionPickerMenu(menuEl, anchorEl)
  ;(document.body || document.documentElement).appendChild(menuEl)
  focusItemAt(selectedIdx)

  return {
    menuEl,
    close: (closeOpts) => {
      if (activePickerState?.menuEl !== menuEl) return false
      return closeActiveSharedLanguagePicker(closeOpts)
    },
  }
}
