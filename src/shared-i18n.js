// src/shared-i18n.js
// Zero-dependency isomorphic ESM localization engine for Datanoa Studio (Browser + Node Worker).
// Pre-loads English synchronously on tick 0; lazy-loads non-English catalogs via static-branch import().

import enCatalog from './locales/en.js'

export const SUPPORTED_UI_LOCALES = Object.freeze([
  'en',
  'vi',
  'ja',
  'zh',
  'ko',
  'es',
  'fr',
  'de',
  'pt',
])

export const UI_LANGUAGE_SETTING_VALUES = Object.freeze(['auto', ...SUPPORTED_UI_LOCALES])

const SUPPORTED_SET = new Set(SUPPORTED_UI_LOCALES)

const CM_PHRASE_TO_KEY = Object.freeze({
  Completions: 'cm.completions',
  'Selection deleted': 'cm.selectionDeleted',
  'Folded lines': 'cm.foldedLines',
  'Unfolded lines': 'cm.unfoldedLines',
  to: 'cm.to',
  'folded code': 'cm.foldedCode',
  unfold: 'cm.unfold',
  'Fold line': 'cm.foldLine',
  'Unfold line': 'cm.unfoldLine',
  'Go to line': 'cm.goToLine',
  go: 'cm.go',
  'replaced match on line $': 'cm.replacedMatchOnLine',
  'replaced $ matches': 'cm.replacedMatches',
  Find: 'cm.find',
  Replace: 'cm.replaceLabel',
  next: 'cm.next',
  previous: 'cm.previous',
  all: 'cm.all',
  'match case': 'cm.matchCase',
  regexp: 'cm.regexp',
  'by word': 'cm.byWord',
  replace: 'cm.replaceAction',
  'replace all': 'cm.replaceAll',
  close: 'cm.close',
  'current match': 'cm.currentMatch',
  'on line': 'cm.onLine',
  'Control character': 'cm.controlCharacter',
})

const catalogMap = new Map([['en', enCatalog]])
const listeners = new Set()
const pluralRulesCache = new Map()
const numberFormatCache = new Map()
const rtfCache = new Map()

let activeLocale = 'en'
let pseudolocaleEnabled = false
let activeLoadSeq = 0
let customCatalogLoader = null

function isUnsafeProtoKey(key) {
  return key === '__proto__' || key === 'constructor' || key === 'prototype'
}

function freezeNullProtoCatalog(raw) {
  const out = Object.create(null)
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(raw)) {
      if (isUnsafeProtoKey(key)) continue
      const val = raw[key]
      if (typeof val === 'string') out[key] = val
    }
  }
  return Object.freeze(out)
}

export function isSupportedLocale(value) {
  return typeof value === 'string' && SUPPORTED_SET.has(value)
}

export function normalizeLocaleTag(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) return null
  if (SUPPORTED_SET.has(trimmed)) return trimmed
  const base = trimmed.split(/[-_]/)[0]
  return SUPPORTED_SET.has(base) ? base : null
}

export function resolveUiLocale(settingValue, hostLocale, fallbackLocale) {
  if (typeof settingValue === 'string' && settingValue.trim().toLowerCase() !== 'auto') {
    const explicit = normalizeLocaleTag(settingValue)
    if (explicit) return explicit
  }
  const fromHost = normalizeLocaleTag(hostLocale)
  if (fromHost) return fromHost
  const fromFallback = normalizeLocaleTag(fallbackLocale)
  if (fromFallback) return fromFallback
  return 'en'
}

async function loadBuiltinCatalog(locale) {
  switch (locale) {
    case 'en':
      return enCatalog
    case 'vi':
      return (await import('./locales/vi.js')).default
    case 'ja':
      return (await import('./locales/ja.js')).default
    case 'zh':
      return (await import('./locales/zh.js')).default
    case 'ko':
      return (await import('./locales/ko.js')).default
    case 'es':
      return (await import('./locales/es.js')).default
    case 'fr':
      return (await import('./locales/fr.js')).default
    case 'de':
      return (await import('./locales/de.js')).default
    case 'pt':
      return (await import('./locales/pt.js')).default
    default:
      return enCatalog
  }
}

async function ensureLocaleLoaded(locale) {
  if (catalogMap.has(locale)) return catalogMap.get(locale)
  const loader = typeof customCatalogLoader === 'function' ? customCatalogLoader : loadBuiltinCatalog
  const loaded = await loader(locale)
  const frozen = freezeNullProtoCatalog(loaded)
  catalogMap.set(locale, frozen)
  return frozen
}

function syncDocumentLang(locale) {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale
  }
}

function notifyLocaleListeners(locale) {
  for (const fn of [...listeners]) {
    try {
      fn(locale)
    } catch {
      // Listener errors must never block remaining subscribers
    }
  }
}

export function getLocale() {
  return activeLocale
}

export function onLocaleChange(listener) {
  if (typeof listener !== 'function') return () => {}
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function registerLocaleCatalog(locale, entries) {
  if (!isSupportedLocale(locale) || !entries || typeof entries !== 'object') return
  const existing = catalogMap.get(locale)
  const merged = Object.create(null)
  if (existing) {
    for (const k of Object.keys(existing)) merged[k] = existing[k]
  }
  for (const k of Object.keys(entries)) {
    if (isUnsafeProtoKey(k)) continue
    if (typeof entries[k] === 'string') merged[k] = entries[k]
  }
  catalogMap.set(locale, Object.freeze(merged))
}

export function enablePseudolocale(enabled) {
  pseudolocaleEnabled = Boolean(enabled)
}

export async function setLocale(localeOrSetting, hostLocale) {
  const target = resolveUiLocale(
    localeOrSetting,
    hostLocale,
    typeof navigator !== 'undefined' ? navigator.language : undefined
  )
  const seq = ++activeLoadSeq
  if (target !== 'en' || !catalogMap.has('en')) {
    try {
      await ensureLocaleLoaded(target)
    } catch {
      if (seq !== activeLoadSeq) return activeLocale
      const changed = activeLocale !== 'en'
      activeLocale = 'en'
      syncDocumentLang('en')
      if (changed) {
        notifyLocaleListeners('en')
      }
      return 'en'
    }
  }
  if (seq !== activeLoadSeq) return activeLocale
  const changed = activeLocale !== target
  activeLocale = target
  syncDocumentLang(target)
  if (changed) {
    notifyLocaleListeners(target)
  }
  return activeLocale
}

export async function initI18n(options) {
  customCatalogLoader = typeof options?.loadCatalog === 'function' ? options.loadCatalog : null
  let settingValue = options?.uiLanguage
  if (settingValue === undefined && typeof options?.getSetting === 'function') {
    try {
      settingValue = await Promise.resolve(options.getSetting())
    } catch {
      settingValue = undefined
    }
  }
  const fallbackLoc =
    options && Object.hasOwn(options, 'fallbackLocale')
      ? options.fallbackLocale
      : typeof navigator !== 'undefined'
        ? navigator.language
        : undefined
  const resolved = resolveUiLocale(settingValue, options?.hostLocale, fallbackLoc)
  return await setLocale(resolved, options?.hostLocale)
}

function interpolate(template, params) {
  const base = pseudolocaleEnabled ? `⟪${template}⟫` : template
  if (!params || typeof params !== 'object') return base
  return base.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
    if (!Object.hasOwn(params, name)) return match
    const val = params[name]
    return val === null || val === undefined ? '' : String(val)
  })
}

function lookupRaw(key) {
  if (typeof key !== 'string' || isUnsafeProtoKey(key)) {
    return null
  }
  const active = catalogMap.get(activeLocale) || enCatalog
  if (Object.hasOwn(active, key)) return active[key]
  const baseEn = catalogMap.get('en') || enCatalog
  if (Object.hasOwn(baseEn, key)) return baseEn[key]
  return null
}

export function t(key, params) {
  const raw = lookupRaw(key)
  if (raw === null) return String(key)
  return interpolate(raw, params)
}

function getPluralRules(locale) {
  let pr = pluralRulesCache.get(locale)
  if (!pr && typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
    pr = new Intl.PluralRules(locale)
    pluralRulesCache.set(locale, pr)
  }
  return pr
}

function resolvePluralInCatalog(catalog, keyBase, n, pr, locale) {
  if (!catalog) return null
  if (n === 0 && Object.hasOwn(catalog, `${keyBase}.zero`)) {
    return catalog[`${keyBase}.zero`]
  }
  // Portuguese CLDR treats 0 as 'one' ("0 item"), whereas natural UI pluralization uses 'other' ("0 itens").
  if (n === 0 && locale === 'pt' && Object.hasOwn(catalog, `${keyBase}.other`)) {
    return catalog[`${keyBase}.other`]
  }
  const cat = pr ? pr.select(n) : n === 1 ? 'one' : 'other'
  if (Object.hasOwn(catalog, `${keyBase}.${cat}`)) {
    return catalog[`${keyBase}.${cat}`]
  }
  if (Object.hasOwn(catalog, `${keyBase}.other`)) {
    return catalog[`${keyBase}.other`]
  }
  if (Object.hasOwn(catalog, keyBase)) {
    return catalog[keyBase]
  }
  return null
}

export function tp(keyBase, count, params) {
  const n = typeof count === 'number' && Number.isFinite(count) ? count : 0
  const mergedParams =
    params && typeof params === 'object' ? { count: n, ...params } : { count: n }

  const active = catalogMap.get(activeLocale) || enCatalog
  const fromActive = resolvePluralInCatalog(
    active,
    keyBase,
    n,
    getPluralRules(activeLocale),
    activeLocale
  )
  if (fromActive !== null) {
    return interpolate(fromActive, mergedParams)
  }

  const baseEn = catalogMap.get('en') || enCatalog
  const fromEn = resolvePluralInCatalog(baseEn, keyBase, n, getPluralRules('en'), 'en')
  if (fromEn !== null) {
    return interpolate(fromEn, mergedParams)
  }

  return String(keyBase)
}

const MAX_FORMAT_CACHE_ENTRIES = 128

export function formatNumber(value, options) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value ?? '')
  try {
    const cacheKey = options ? `${activeLocale}:${JSON.stringify(options)}` : activeLocale
    let nf = numberFormatCache.get(cacheKey)
    if (!nf) {
      if (numberFormatCache.size >= MAX_FORMAT_CACHE_ENTRIES) {
        numberFormatCache.clear()
      }
      nf = new Intl.NumberFormat(activeLocale, options)
      numberFormatCache.set(cacheKey, nf)
    }
    return nf.format(value)
  } catch {
    return String(value)
  }
}

export function formatRelativeTime(timestampMs, nowMs = Date.now(), style = 'narrow') {
  if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) return ''
  const refNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now()
  const diffSec = Math.round((timestampMs - refNow) / 1000)
  if (Math.abs(diffSec) < 5) {
    return t('common.justNow')
  }

  const absSec = Math.abs(diffSec)
  let value
  let unit
  if (absSec < 60) {
    value = diffSec
    unit = 'second'
  } else if (absSec < 3600) {
    value = Math.trunc(diffSec / 60)
    unit = 'minute'
  } else if (absSec < 86400) {
    value = Math.trunc(diffSec / 3600)
    unit = 'hour'
  } else if (absSec < 2592000) {
    value = Math.trunc(diffSec / 86400)
    unit = 'day'
  } else {
    value = Math.trunc(diffSec / 2592000)
    unit = 'month'
  }

  try {
    if (typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function') {
      const cacheKey = `${activeLocale}:${style}`
      let rtf = rtfCache.get(cacheKey)
      if (!rtf) {
        rtf = new Intl.RelativeTimeFormat(activeLocale, { numeric: 'auto', style })
        rtfCache.set(cacheKey, rtf)
      }
      return rtf.format(value, unit)
    }
  } catch {
    // Fallback below
  }
  const suffix = unit.charAt(0)
  return value < 0 ? `${Math.abs(value)}${suffix} ago` : `in ${value}${suffix}`
}

const I18N_ATTR_BINDINGS = [
  [
    'data-i18n',
    (el, val) => {
      if (el.classList?.contains?.('is-loading') || el.getAttribute?.('aria-busy') === 'true') {
        return
      }
      if (el.textContent !== val) el.textContent = val
    },
  ],
  ['data-i18n-title', (el, val) => { if (el.getAttribute('title') !== val) el.setAttribute('title', val) }],
  ['data-i18n-placeholder', (el, val) => { if (el.getAttribute('placeholder') !== val) el.setAttribute('placeholder', val) }],
  ['data-i18n-aria-label', (el, val) => { if (el.getAttribute('aria-label') !== val) el.setAttribute('aria-label', val) }],
  ['data-i18n-alt', (el, val) => { if (el.getAttribute('alt') !== val) el.setAttribute('alt', val) }],
]

const I18N_COMBINED_SELECTOR =
  '[data-i18n],[data-i18n-title],[data-i18n-placeholder],[data-i18n-aria-label],[data-i18n-alt]'

function applyI18nBindingsToElement(el) {
  for (const [attr, applyVal] of I18N_ATTR_BINDINGS) {
    const key = el.getAttribute(attr)
    if (key) applyVal(el, t(key))
  }
}

export function applyI18nToDom(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return
  if (typeof root.getAttribute === 'function') {
    applyI18nBindingsToElement(root)
  }
  for (const el of root.querySelectorAll(I18N_COMBINED_SELECTOR)) {
    applyI18nBindingsToElement(el)
  }
}

export function getCodeMirrorPhrases(locale) {
  const target = locale && isSupportedLocale(locale) ? locale : activeLocale
  const phrases = Object.create(null)
  const targetCatalog = catalogMap.get(target) || enCatalog
  const baseEn = catalogMap.get('en') || enCatalog
  for (const [cmPhrase, key] of Object.entries(CM_PHRASE_TO_KEY)) {
    let raw = null
    if (Object.hasOwn(targetCatalog, key)) raw = targetCatalog[key]
    else if (Object.hasOwn(baseEn, key)) raw = baseEn[key]
    else raw = cmPhrase
    phrases[cmPhrase] = pseudolocaleEnabled ? `⟪${raw}⟫` : raw
  }
  return phrases
}
