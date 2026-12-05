// src/shared-sql-safety.js
// Pure lexer-aware Dangerous SQL Analyzer, URI secret masker, and Redis credential command detector
// Shared by Worker/Studio (.ts) and native-ESM Side Panel (.js) modules.

import {
  advanceMongoJsToken,
  getDialectLexerRules,
  hasBareCrInLineComment,
  isDashLineCommentStart,
  isIdentContChar,
  isIdentStartChar,
  isPostgresEscapeStringStart,
  matchDollarQuoteTag,
  matchMysqlExecCommentPrefix,
  scanBlockCommentEnd,
  scanBlockCommentWithState,
  scanBracketIdentEnd,
  scanLineCommentEnd,
  scanOracleQuoteEnd,
  scanQuotedSegmentEnd,
  splitMssqlBatches,
  splitOracleSlashChunks,
  splitSqlStatements,
  stripCommentsAndLiteralsDetailed,
  stripLeadingSqlComments,
} from './shared-sql-core.js'
import { t } from './shared-i18n.js'

function interpolateFallbackTemplate(template, params) {
  if (!params || typeof params !== 'object') return template
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (full, key) =>
    Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined && params[key] !== null
      ? String(params[key])
      : full
  )
}

function translateSafetyMessage(messageKey, messageParams, fallbackTemplate) {
  const translated = messageParams ? t(messageKey, messageParams) : t(messageKey)
  if (translated && translated !== messageKey) {
    return translated
  }
  return fallbackTemplate ? interpolateFallbackTemplate(fallbackTemplate, messageParams) : messageKey
}

function createSafetyFinding(
  kind,
  statementIndex,
  statementPreview,
  target,
  messageKey,
  messageParams,
  fallbackTemplate
) {
  const message = translateSafetyMessage(messageKey, messageParams, fallbackTemplate)
  const finding = {
    kind,
    statementIndex,
    statementPreview,
    target,
    message,
    messageKey,
  }
  if (messageParams) {
    finding.messageParams = messageParams
  }
  return finding
}

const SENSITIVE_QUERY_KEY_RE =
  /^(?:(?:.*[-_])?(?:token|pass(?:word|wd|phrase)?|pwd|secret|api[-_]?key|apikey|key|jwt|bearer|credentials?|auth[-_]?token|authtoken|authorization|sig(?:nature)?)|(?:auth|access|refresh|id|api|client|session|private|secret|signing|encryption)[_-]?(?:token|key|secret|pass(?:word|wd|phrase)?|pwd)|.*(?:pass(?:word|wd|phrase)|secret|token|apikey|privatekey))$/i

export function isSensitiveUriParamKey(rawKey) {
  if (typeof rawKey !== 'string') return false
  const trimmed = rawKey.trim()
  if (!trimmed) return false
  if (SENSITIVE_QUERY_KEY_RE.test(trimmed)) return true
  try {
    const decoded = decodeURIComponent(trimmed)
    return SENSITIVE_QUERY_KEY_RE.test(decoded.trim())
  } catch {
    return false
  }
}

const PLACEHOLDER_CREDENTIAL_RE =
  /^\[?(?:YOUR[-_]?DATABASE[-_]?PASSWORD|YOUR[-_]?PASSWORD|PASSWORD|<PASSWORD>|YOUR[-_]?TOKEN|<TOKEN>)\]?$/i

const BIND_PLACEHOLDER_RE = /^(?:\$\d+|\?|:[\w]+|@[\w]+|\{\{?[\w.-]+\}?\})$/

function isRealSecretToken(raw) {
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (PLACEHOLDER_CREDENTIAL_RE.test(trimmed)) return false
  if (BIND_PLACEHOLDER_RE.test(trimmed)) return false
  return true
}

function splitAmpersandRespectingQuotes(segment) {
  if (!/[;{"']/.test(segment)) return segment.split('&')
  const pairs = []
  let start = 0
  let lastSemi = -1
  let firstEq = -1
  let quote = ''
  const len = segment.length
  for (let i = 0; i < len; i++) {
    const ch = segment[i]
    if (quote) {
      if (ch === quote) {
        if (segment[i + 1] === quote) {
          i++
          continue
        }
        quote = ''
      }
      continue
    }
    if (ch === '&') {
      pairs.push(segment.slice(start, i))
      start = i + 1
      lastSemi = -1
      firstEq = -1
      continue
    }
    if (ch === ';') {
      lastSemi = i
      firstEq = -1
      continue
    }
    if (ch === '=' && firstEq < 0) {
      firstEq = i
      continue
    }
    if ((ch === '{' || ch === '"' || ch === "'") && firstEq >= 0) {
      // Only enter quote/brace mode right after the parameter's FIRST `=` when its key is sensitive.
      let p = i - 1
      while (p > firstEq && (segment[p] === ' ' || segment[p] === '\t')) p--
      if (p === firstEq) {
        const keyStart = lastSemi >= start ? lastSemi + 1 : start
        if (isSensitiveUriParamKey(segment.slice(keyStart, firstEq))) {
          quote = ch === '{' ? '}' : ch
        }
      }
    }
  }
  pairs.push(segment.slice(start))
  return pairs
}

function maskSensitiveKvSegment(segment) {
  return splitAmpersandRespectingQuotes(segment)
    .map((pair) => {
      const eqIdx = pair.indexOf('=')
      const semiIdx = pair.indexOf(';')
      if (eqIdx > 0 && (semiIdx < 0 || eqIdx < semiIdx)) {
        const rawKey = pair.slice(0, eqIdx)
        if (isSensitiveUriParamKey(rawKey)) {
          return `${rawKey}=***`
        }
      }
      if (semiIdx >= 0) {
        return maskSensitiveSemicolonSegment(pair, false)
      }
      return pair
    })
    .join('&')
}

function isSingleAuthorityHost(entry) {
  if (!entry) return false
  if (entry.startsWith('[')) {
    return /^\[[0-9a-fA-F:]+\](?::\d{1,5})?$/.test(entry)
  }
  const colonIdx = entry.indexOf(':')
  const hostOnly = colonIdx >= 0 ? entry.slice(0, colonIdx) : entry
  if (colonIdx >= 0) {
    const portStr = entry.slice(colonIdx + 1)
    if (!/^\d{1,5}$/.test(portStr)) return false
    const port = Number(portStr)
    if (port < 1 || port > 65535) return false
  }
  if (!hostOnly || /^\d+$/.test(hostOnly)) return false
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/.test(
    hostOnly
  )
}

function scanHostEndInBody(body, startIdx) {
  let j = startIdx
  while (j < body.length) {
    const ch = body[j]
    if (ch === '@') {
      return -1
    }
    if (
      ch === '/' ||
      ch === '\\' ||
      ch === '?' ||
      ch === '#' ||
      ch === '"' ||
      ch === "'" ||
      ch === '`' ||
      ch === '<' ||
      ch === '>' ||
      ch === ')' ||
      ch === ';' ||
      ch === '}' ||
      /\s/.test(ch)
    ) {
      break
    }
    j++
  }
  while (j > startIdx && (body[j - 1] === ',' || body[j - 1] === '.')) {
    j--
  }
  return j
}

const WEB_URI_SCHEME_RE = /^(?:https?|wss?):(?:\\*\/){2}$/i
const NESTED_URI_SCHEME_RE = /:(?:\\*\/){2}/y

function skipBackslashes(body, idx) {
  let i = idx
  while (i < body.length && body[i] === '\\') i++
  return i
}

/**
 * Collects every `@` after the userinfo colon that is immediately followed by a syntactically valid
 * authority (`host[:port]` or comma-separated seeds). Stops at a nested `scheme://` (scrubbed by the
 * caller as its own URI). O(N): each host scan stops at the next delimiter or `@`.
 */
function collectAuthorityCandidates(body, colonIdx) {
  const candidates = []
  for (let i = colonIdx + 1; i < body.length; i++) {
    const ch = body[i]
    if (ch === ':') {
      NESTED_URI_SCHEME_RE.lastIndex = i
      if (NESTED_URI_SCHEME_RE.test(body)) break
      continue
    }
    if (ch !== '@') continue
    const hostEnd = scanHostEndInBody(body, i + 1)
    if (hostEnd <= i + 1) continue
    const seeds = body.slice(i + 1, hostEnd).split(',')
    if (!seeds.every(isSingleAuthorityHost)) continue
    const afterHost = skipBackslashes(body, hostEnd)
    candidates.push({
      atIdx: i,
      hostEnd,
      isOrigin: false,
      hasPort: seeds.some((s) => /:\d{1,5}$/.test(s)),
      hasPathAfterHost: body[afterHost] === '/',
      nextChar: body[afterHost] ?? '',
    })
  }
  return candidates
}

/**
 * Forward-only scanner over the text that follows the current reference authority. Because both the
 * reference and the candidates only move right, the whole resolution stays O(N).
 */
function createTrailingTextScanner(body) {
  let pos = 0
  let state = { forbidden: false, inSuffix: false, delimIdx: -1, paramHasEq: false }
  return {
    reset(start) {
      pos = start
      state = { forbidden: false, inSuffix: false, delimIdx: -1, paramHasEq: false }
    },
    advanceTo(target) {
      while (pos < target) {
        const ch = body[pos]
        if (ch === '"' || ch === '<' || ch === '>' || ch === '`' || ch === '|' || ch === '^') {
          state.forbidden = true
        } else if (ch === '?' || ch === '#' || (ch === '&' && state.inSuffix)) {
          state.inSuffix = true
          state.delimIdx = pos
          state.paramHasEq = false
        } else if (ch === '=' && state.inSuffix && pos > state.delimIdx + 1) {
          state.paramHasEq = true
        }
        pos++
      }
      return state
    },
  }
}

/**
 * Whether candidate `cand` is a benign path/query/fragment `@` of the URL whose authority is `ref`:
 * - path `/@segment` (npm scope, handle) after an established authority; after an ambiguous
 *   `user:digits` origin only for web schemes (DB URI paths are database names);
 * - query/fragment `key=value@x` when `ref` already has a path; otherwise only when `x` is not followed
 *   by a path (`@x/...` is an authority with its own path, i.e. the real credential `@`) and, unless
 *   `ref` is a web `host:port` origin (`?next=@host#tab`), not followed by `?`/`#` either.
 * Fail-closed otherwise: a port after the `@`, non-URL punctuation right after `ref`'s host, quotes or
 * angle brackets in between, or an `@` outside a `key=value` all mean the earlier `@` was password.
 */
function isBenignTrailingAt(body, ref, cand, isWebScheme, trailing) {
  if (cand.hasPort || trailing.forbidden) return false
  const lead = body[skipBackslashes(body, ref.hostEnd)]
  if (lead !== '/' && lead !== '?' && lead !== '#') return false
  if (!trailing.inSuffix) {
    // Only web schemes (`http(s)`/`ws(s)`) have `/@scope` or `/@handle` paths; DB URI paths are DB names.
    return isWebScheme && body[cand.atIdx - 1] === '/'
  }
  if (!trailing.paramHasEq) return false
  // `@host/...` in a query/fragment is a real authority unless `ref` is an uncredentialed web `host:port/path` origin.
  if (cand.nextChar === '/') return isWebScheme && ref.isOrigin && ref.hasPathAfterHost
  // `?` never delimits a query-param email (`&` does); `@host?options` is a real authority.
  if (cand.nextChar === '?') return false
  // `#` after `@host` on non-web DB schemes is only benign after an already-credentialed `host:port/path`.
  if (cand.nextChar === '#') {
    return isWebScheme
      ? ref.isOrigin || ref.hasPathAfterHost
      : !ref.isOrigin && Boolean(ref.hasPort) && ref.hasPathAfterHost
  }
  return true
}

/**
 * Resolves the index of the credential-terminating `@` inside `body` (everything after `schemePrefix`),
 * returning `-1` when `body` starts with an uncredentialed `host:port` origin or has no real userinfo `@`.
 *
 * Single deterministic rule: walk the valid-authority `@` candidates left to right; a candidate is
 * skipped only when it is a benign trailing `@` of the authority chosen so far (or of the `host:port`
 * origin when `user:digits` could be one). Every other candidate extends the password through it, so
 * password characters (`@ / ? # = ; ) ' "` ...) never leak into the host, path or query. O(N).
 */
export function findCredentialAuthorityAtIndex(schemePrefix, body, colonIdx) {
  if (typeof body !== 'string' || colonIdx < 0 || colonIdx >= body.length || body[colonIdx] !== ':') {
    return -1
  }
  const user = body.slice(0, colonIdx)
  if (/[/?#@\s[\]]/.test(user)) return -1
  const candidates = collectAuthorityCandidates(body, colonIdx)
  if (candidates.length === 0) return -1
  const isWebScheme = WEB_URI_SCHEME_RE.test(String(schemePrefix || ''))
  const portMatch = /^(\d{1,5})(?=\\*\/|[?#]|$)/.exec(body.slice(colonIdx + 1))
  const trailing = createTrailingTextScanner(body)
  let ref = null
  if (portMatch !== null && isSingleAuthorityHost(`${user}:${Number(portMatch[1])}`)) {
    const hostEnd = colonIdx + 1 + portMatch[1].length
    ref = { hostEnd, isOrigin: true, hasPathAfterHost: body[skipBackslashes(body, hostEnd)] === '/' }
    trailing.reset(hostEnd)
  }
  let chosen = -1
  for (const cand of candidates) {
    if (ref && isBenignTrailingAt(body, ref, cand, isWebScheme, trailing.advanceTo(cand.atIdx))) continue
    ref = cand
    chosen = cand.atIdx
    trailing.reset(cand.hostEnd)
  }
  return chosen
}

function maskAuthorityUserinfo(out, schemeLen) {
  const schemePrefix = out.slice(0, schemeLen)
  const rest = out.slice(schemeLen)
  const delimIdx = rest.search(/[:/?#@[\]]/)
  if (delimIdx < 0 || rest[delimIdx] !== ':') return out

  const atIdx = findCredentialAuthorityAtIndex(schemePrefix, rest, delimIdx)
  if (atIdx <= 0) return out

  return `${schemePrefix}${rest.slice(0, delimIdx + 1)}***${rest.slice(atIdx)}`
}

function hasNextKeyValueParam(segment, afterSemi, stopAtQueryHash) {
  const len = segment.length
  if (afterSemi >= len) return true
  let nextEnd = len
  let eqIdx = -1
  for (let p = afterSemi; p < len; p++) {
    const c = segment[p]
    if (c === ';' || (stopAtQueryHash && (c === '?' || c === '#'))) {
      nextEnd = p
      break
    }
    if (eqIdx < 0 && c === '=') eqIdx = p
  }
  if (eqIdx <= afterSemi) return false
  let hasRealVal = false
  for (let q = eqIdx + 1; q < nextEnd; q++) {
    const vc = segment[q]
    if (vc !== '=' && vc !== ' ' && vc !== '\t') {
      hasRealVal = true
      break
    }
  }
  if (!hasRealVal) return false
  const nextKey = segment.slice(afterSemi, eqIdx).trim()
  return /^[A-Za-z0-9_ .-]+$/.test(nextKey)
}

function findSemicolonSegmentEnd(segment, valStart, stopAtQueryHash = true, isSensitive = false) {
  const len = segment.length
  if (isSensitive) {
    let j = valStart
    while (j < len && (segment[j] === ' ' || segment[j] === '\t')) j++
    if (j < len && (segment[j] === '{' || segment[j] === '"' || segment[j] === "'")) {
      const closeCh = segment[j] === '{' ? '}' : segment[j]
      let k = j + 1
      while (k < len) {
        if (segment[k] === closeCh) {
          if (segment[k + 1] === closeCh) {
            k += 2
            continue
          }
          let end = k + 1
          while (end < len) {
            if (segment[end] === ';' && hasNextKeyValueParam(segment, end + 1, stopAtQueryHash)) {
              return end
            }
            end++
          }
          return len
        }
        k++
      }
      return len
    }
  }
  for (let k = valStart; k < len; k++) {
    const ch = segment[k]
    if (!isSensitive && stopAtQueryHash && (ch === '?' || ch === '#')) return k
    if (ch === ';') {
      if (!isSensitive || hasNextKeyValueParam(segment, k + 1, stopAtQueryHash)) return k
    }
  }
  return len
}

function maskSensitiveSemicolonSegment(segment, stopAtQueryHash = true) {
  const parts = []
  let cursor = 0
  const len = segment.length
  let nextEq = segment.indexOf('=', 0)
  let swallowedKind = ''
  let nextAmp = -2
  let nextHash = -2
  let nextQ = -2
  while (cursor <= len) {
    if (cursor === len) {
      if (segment.endsWith(';')) parts.push('')
      break
    }
    const semiIdx = segment.indexOf(';', cursor)
    if (nextEq >= 0 && nextEq < cursor) nextEq = segment.indexOf('=', cursor)
    const eqIdx = nextEq
    const hasEqBeforeSemi = eqIdx > cursor && (semiIdx < 0 || eqIdx < semiIdx)
    const rawKey = hasEqBeforeSemi ? segment.slice(cursor, eqIdx) : ''
    const isSensitive = hasEqBeforeSemi && isSensitiveUriParamKey(rawKey)
    if (swallowedKind && !isSensitive) {
      if (nextAmp === -2 || (nextAmp >= 0 && nextAmp < cursor)) nextAmp = segment.indexOf('&', cursor)
      if (swallowedKind === '?' && (nextHash === -2 || (nextHash >= 0 && nextHash < cursor))) {
        nextHash = segment.indexOf('#', cursor)
      }
      if (swallowedKind === '#' && (nextQ === -2 || (nextQ >= 0 && nextQ < cursor))) {
        nextQ = segment.indexOf('?', cursor)
      }
      const limit = swallowedKind === '?' && nextHash >= 0 ? nextHash : len
      const scanEnd = semiIdx >= 0 && semiIdx < limit ? semiIdx : limit
      if (
        (nextAmp >= 0 && nextAmp < scanEnd) ||
        (swallowedKind === '#' && nextQ >= 0 && nextQ < scanEnd)
      ) {
        let maskedTail = maskSensitiveKvSegment(segment.slice(cursor, limit))
        if (swallowedKind === '#') {
          const fragQIdx = maskedTail.indexOf('?')
          if (fragQIdx >= 0) {
            maskedTail = `${maskedTail.slice(0, fragQIdx)}?${maskSensitiveKvSegment(maskedTail.slice(fragQIdx + 1))}`
          }
        }
        parts.push(`${maskedTail}${segment.slice(limit)}`)
        break
      }
    }
    if (!hasEqBeforeSemi) {
      const nextSemi = semiIdx >= 0 ? semiIdx : len
      parts.push(segment.slice(cursor, nextSemi))
      cursor = nextSemi < len ? nextSemi + 1 : len + 1
      continue
    }
    const stopQh = stopAtQueryHash && swallowedKind !== '#'
    const segEnd = findSemicolonSegmentEnd(segment, eqIdx + 1, stopQh, isSensitive)
    const termCh = segment[segEnd]
    if (isSensitive) {
      if (stopQh) {
        const consumed = segment.slice(eqIdx + 1, segEnd)
        if (consumed.includes('#')) swallowedKind = '#'
        else if (!swallowedKind && consumed.includes('?')) swallowedKind = '?'
      }
      parts.push(`${rawKey}=***`)
    } else {
      if (stopQh && (termCh === '?' || termCh === '#')) {
        parts.push(segment.slice(cursor))
        break
      }
      parts.push(segment.slice(cursor, segEnd))
    }
    cursor = segEnd < len ? segEnd + 1 : len + 1
  }
  return parts.join(';')
}

const QUOTED_URI_PREFIX_RE =
  /^(?:jdbc:[a-zA-Z][a-zA-Z0-9+.-]*:(?:\/\/|thin:)|[a-zA-Z][a-zA-Z0-9+.-]*:\/\/|(?:sqlite3?|duckdb|file):)/i

const ORACLE_THIN_TNS_TARGET_RE = /^@\(\s*DESCRIPTION(?:_LIST)?\s*=/i
const ORACLE_THIN_EASY_TARGET_RE =
  /^@?@\/\/(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9_.-]+)(?::\d{1,5})?(?:[:/][^\s?#]*)?$|^@(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9_.-]+)(?::\d{1,5}[:/][^\s?#]+|\/[^\s?#]+)$/

function findOracleJdbcThinTargetAt(rest, slashIdx, searchEnd) {
  let idx = rest.lastIndexOf('@', searchEnd - 1)
  while (idx > slashIdx) {
    let effIdx = idx
    if (rest[effIdx - 1] === '@' && rest.slice(effIdx - 1).startsWith('@@//')) {
      effIdx -= 1
    }
    const afterAt = rest.slice(effIdx, searchEnd)
    const qhRel = afterAt.search(/[?#]/)
    const targetPart = qhRel >= 0 ? afterAt.slice(0, qhRel) : afterAt
    if (ORACLE_THIN_TNS_TARGET_RE.test(afterAt) || ORACLE_THIN_EASY_TARGET_RE.test(targetPart)) {
      return effIdx
    }
    idx = rest.lastIndexOf('@', effIdx - 1)
  }
  return -1
}

function maskOracleJdbcThinPassword(uri) {
  const prefix = uri.slice(0, 'jdbc:oracle:thin:'.length)
  const rest = uri.slice(prefix.length)
  const slashIdx = rest.indexOf('/')
  if (slashIdx <= 0) return uri
  const user = rest.slice(0, slashIdx)
  if (/[@:\s]/.test(user)) return uri

  const qhRel = rest.slice(slashIdx + 1).search(/[?#]/)
  const authorityLimit = qhRel >= 0 ? slashIdx + 1 + qhRel : rest.length
  let atIdx = findOracleJdbcThinTargetAt(rest, slashIdx, authorityLimit)
  if (atIdx <= slashIdx && authorityLimit < rest.length) {
    atIdx = findOracleJdbcThinTargetAt(rest, slashIdx, rest.length)
  }
  if (atIdx <= slashIdx) return uri
  return `${prefix}${user}/***${rest.slice(atIdx)}`
}

/**
 * Masks embedded userinfo password (handling `/`, `#`, `?`, `@` inside passwords before `@host`),
 * `ENV_KEY=...` assignments, standalone quoted URIs, JDBC (`jdbc:postgresql://`, `jdbc:sqlserver://...;password={...}`,
 * `jdbc:oracle:thin:user/pass@//...` and `@host:port:SID`), and sensitive query & fragment parameter values
 * (`password`, `pwd`, `pass`, `token`, `authToken`, `auth_token`, `jwt`, `api_key`, `apikey`,
 * `key`, `access_token`, `bearer`, etc.) with `***`.
 */
export function maskConnectionUriSecret(rawUri) {
  const raw = String(rawUri || '')
  if (!raw) return ''

  let prefix = ''
  let suffix = ''
  let out = raw

  const envMatch = /^([A-Za-z_][A-Za-z0-9_]*\s*=\s*)(.+)$/.exec(out)
  if (envMatch) {
    const rhs = envMatch[2]
    const rhsTrimmed = rhs.trim()
    const rhsUnquoted =
      rhsTrimmed.length >= 2 &&
      ((rhsTrimmed.startsWith('"') && rhsTrimmed.endsWith('"')) ||
        (rhsTrimmed.startsWith("'") && rhsTrimmed.endsWith("'")))
        ? rhsTrimmed.slice(1, -1).trim()
        : rhsTrimmed
    if (QUOTED_URI_PREFIX_RE.test(rhsUnquoted)) {
      prefix = envMatch[1]
      out = rhs
    }
  }

  const trimmed = out.trim()
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))) &&
    QUOTED_URI_PREFIX_RE.test(trimmed.slice(1, -1).trim())
  ) {
    const leadingWs = out.slice(0, out.indexOf(trimmed[0]))
    const trailingWs = out.slice(out.lastIndexOf(trimmed[trimmed.length - 1]) + 1)
    prefix += `${leadingWs}${trimmed[0]}`
    suffix = `${trimmed[trimmed.length - 1]}${trailingWs}`
    out = trimmed.slice(1, -1)
  }

  // Handle JDBC prefixes (jdbc:sqlserver://...;password=..., jdbc:oracle:thin:u/p@..., jdbc:scheme://u:p@...)
  if (/^jdbc:/i.test(out)) {
    if (/^jdbc:oracle:thin:/i.test(out)) {
      out = maskOracleJdbcThinPassword(out)
    } else {
      const jdbcSchemeMatch = /^(jdbc:[a-zA-Z][a-zA-Z0-9+.-]*:\/\/)/i.exec(out)
      if (jdbcSchemeMatch) {
        out = maskAuthorityUserinfo(out, jdbcSchemeMatch[1].length)
      }
    }
  } else {
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)/.exec(out)
    if (schemeMatch) {
      out = maskAuthorityUserinfo(out, schemeMatch[1].length)
    }
  }

  // Mask `;sensitiveKey=...` segments on ANY semicolon-parameterized URI (jdbc:sqlserver://, sqlserver://, mssql://, etc.)
  const firstSemiIdx = out.indexOf(';')
  const firstQhIdx = out.search(/[?#]/)
  if (firstSemiIdx >= 0 && (firstQhIdx < 0 || firstSemiIdx < firstQhIdx)) {
    out = `${out.slice(0, firstSemiIdx + 1)}${maskSensitiveSemicolonSegment(out.slice(firstSemiIdx + 1))}`
  }

  const hashIdx = out.indexOf('#')
  const qIdx = out.indexOf('?')
  if (qIdx >= 0 && (hashIdx < 0 || qIdx < hashIdx)) {
    const queryEnd = hashIdx >= 0 ? hashIdx : out.length
    const queryStr = out.slice(qIdx + 1, queryEnd)
    const maskedQuery = maskSensitiveKvSegment(queryStr)
    out = `${out.slice(0, qIdx + 1)}${maskedQuery}${out.slice(queryEnd)}`
  }

  const finalHashIdx = out.indexOf('#')
  if (finalHashIdx >= 0 && finalHashIdx + 1 < out.length) {
    const fragStr = out.slice(finalHashIdx + 1)
    const fragQIdx = fragStr.indexOf('?')
    const maskedFrag =
      fragQIdx >= 0
        ? `${maskSensitiveKvSegment(fragStr.slice(0, fragQIdx))}?${maskSensitiveKvSegment(fragStr.slice(fragQIdx + 1))}`
        : fragStr.includes('=')
          ? maskSensitiveKvSegment(fragStr)
          : fragStr === '[REDACTED]'
            ? fragStr
            : '***'
    out = `${out.slice(0, finalHashIdx + 1)}${maskedFrag}`
  }

  return `${prefix}${out}${suffix}`
}

const URI_SCHEME_GLOBAL_RE = /(?<![a-zA-Z0-9+.-])([a-zA-Z][a-zA-Z0-9+.-]{0,31}:(?:\\*\/){2})/g
const URI_FRAGMENT_SCHEME_RE = /([a-zA-Z][a-zA-Z0-9+.-]{0,31}:(?:\\*\/){2}|file:(?!\s))/gi
const SENSITIVE_TEXT_KV_PARAM_PREFIX_RE = /([?&#])([^=&\s#;"'{}\\]+)=/g
const ADO_KV_SECRET_PREFIX_RE =
  /(^|[;\s,"'{(\[]|\\["'nrt])((?:[A-Za-z0-9_.-]*[-_])?(?:pass(?:word|wd|phrase)?|pwd|sslpassword|tlsCertificateKeyFilePassword|auth[-_]?token|authtoken|jwt|secret|client[-_]?secret|access[-_]?token|refresh[-_]?token|id[-_]?token|private[-_]?key|api[-_]?key|apikey|token|bearer|credentials?|authorization|sig(?:nature)?)|(?:pg|db|mysql|maria|redis|mongo|oracle|mssql|sql|aws|gcp|azure|openai|anthropic|gemini|smtp|ldap|ssh|tls|ssl|app|service|admin|root|user)[A-Za-z0-9_-]*(?:pass(?:word|wd|phrase)?|pwd|secret|token|apikey))\s*=\s*/gi

const JSON_KV_SECRET_RE =
  /("(?:[^"\\]*(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[-_]?key|apikey|private[-_]?key|client[-_]?secret|authorization|credentials?))"\s*:\s*")(?!\[REDACTED\]")((?:\\.|[^"\\])+)(")/gi

const ORACLE_JDBC_THIN_SECRET_RE =
  /\b(jdbc:oracle:thin:)([A-Za-z_][A-Za-z0-9_$.#-]{0,63})\/(?!\[REDACTED\]@)(?:"[^"\r\n]{1,256}"|\\"(?:[^"\\\r\n]|\\[^\r\n]){1,256}\\"|[^\s"'`<>]{1,256})(@\(\s*DESCRIPTION(?:_LIST)?\s*=|@(?:@?\/\/)(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9_.-]+)(?::\d{1,5})?(?:[:/][A-Za-z0-9_.$#-]+)?|@(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9_.-]+)(?::\d{1,5}[:/][A-Za-z0-9_.$#-]+|\/[A-Za-z0-9_.$#-]+))/gi

const ORACLE_EASY_CONNECT_SECRET_RE =
  /(?<![:/\\A-Za-z0-9_.-])([A-Za-z_][A-Za-z0-9_$.#-]{0,63})\/(?!\[REDACTED\]@)([^\s/@"'`<>]{1,128})@(\(\s*DESCRIPTION(?:_LIST)?\s*=|[A-Za-z0-9_.-]+(?::\d{1,5})?\/[A-Za-z0-9_.$#-]+)/gi

const AUTH_HEADER_SECRET_RE =
  /\b(Authorization\s*[:=]\s*(?:Bearer|Basic|ApiKey))[ \t]+(?!\[REDACTED\](?:$|[\s,;'"`}\])<>\\]))(?:\\+\/|[^\s,;'"`}\])<>\\])+/gi
const BEARER_TOKEN_SECRET_RE =
  /\b(Bearer)[ \t]+(?!(?:token|auth|header|scheme|flow|missing|required|invalid|expired|type|based|only|mode)\b)((?:\\*\/|[A-Za-z0-9\-._~+]){4,}=*)(?=$|[\s,;'"`}\])<>]|\\["'nrt])/gi
const BASIC_TOKEN_SECRET_RE =
  /\b(Basic)[ \t]+((?:(?:\\*\/|[A-Za-z0-9+]){4,}={1,2}|(?=(?:\\*\/|[A-Za-z0-9+])*[0-9+/A-Z])(?:\\*\/|[A-Za-z0-9+]){4,}))(?=$|[\s,;'"`}\])<>]|\\["'nrt])/g
const APIKEY_TOKEN_SECRET_RE =
  /\b(ApiKey)[ \t]+(?!(?:token|auth|header|scheme|flow|missing|required|invalid|expired|type|based|only|mode|value|secret|field|placeholder)\b)((?:(?:\\*\/|[A-Za-z0-9\-._~+]){6,}={1,2}|(?=(?:\\*\/|[A-Za-z0-9\-._~+])*[0-9+/=_-])(?:\\*\/|[A-Za-z0-9\-._~+]){8,}))(?=$|[\s,;'"`}\])<>]|\\["'nrt])/gi

function isSecretValueTerminator(ch, mode) {
  if (!ch) return true
  if (mode === 'query') return /[\s&#;"'`}\]),<>\\]/.test(ch)
  if (mode === 'ado') return /[;\r\n&\s"'`}\]),<>\\]/.test(ch)
  return /[\s'"`,;)}\]\\]/.test(ch)
}

function scanQuotedLiteralEnd(input, startIdx, quote) {
  let i = startIdx + 1
  while (i < input.length) {
    if (input[i] === '\\' && i + 1 < input.length) {
      i += 2
      continue
    }
    if (input[i] === quote) {
      return i + 1
    }
    i++
  }
  return -1
}

/**
 * Strictly linear single-pass scan for a literal opened by `bsCount` (odd) backslashes + `quoteChar`
 * (JSON/ClickHouse nesting depth `(bsCount + 1) / 2`). A run of `r` backslashes before `quoteChar`:
 * - `r` even: unescaped outer delimiter -> stop before it;
 * - `r === bsCount` (or `bsCount + k * 2 * (bsCount + 1)`): our closing delimiter;
 * - any other odd `r`: an escaped quote at another nesting level -> literal content (never a close).
 * There is no per-occurrence lookahead, so the scan is O(N). Ambiguous over-long spans are safe for
 * secret values (longer redaction); non-secret values that might swallow a later sensitive key are
 * covered by the escape-agnostic `redactLooseSensitiveKeyValues` sweep.
 */
function scanEscapedQuoteEnd(input, startIdx, bsCount, quoteChar) {
  let i = startIdx + bsCount + 1
  while (i < input.length) {
    const ch = input[i]
    if (ch === '\r' || ch === '\n' || ch === quoteChar) break
    if (ch !== '\\') {
      i++
      continue
    }
    let run = 0
    while (i + run < input.length && input[i + run] === '\\') run++
    if (input[i + run] !== quoteChar) {
      i += run
      continue
    }
    if (run % 2 === 0) return i + run
    if (run === bsCount || (run > bsCount && (run - bsCount) % (2 * (bsCount + 1)) === 0)) {
      return i + run + 1
    }
    i += run + 1
  }
  return i
}

function isRedactedSentinelBoundary(input, afterIdx, mode) {
  const ch = input[afterIdx]
  if (isSecretValueTerminator(ch, mode)) return true
  if (ch === ':') {
    const next = input[afterIdx + 1]
    return !next || /[\s&#;"'`}\]),<>\\]/.test(next)
  }
  return false
}

function scanSingleQuotedSqlLiteralEnd(input, startIdx, allowBackslash) {
  let i = startIdx + 1
  while (i < input.length) {
    if (allowBackslash && input[i] === '\\' && i + 1 < input.length) {
      i += 2
      continue
    }
    if (input[i] === "'") {
      if (input[i + 1] === "'") {
        i += 2
        continue
      }
      return i + 1
    }
    i++
  }
  return -1
}

const DOLLAR_QUOTE_TAG_RE = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y

function matchDollarQuoteTagAt(input, startIdx) {
  if (input[startIdx] !== '$') return ''
  DOLLAR_QUOTE_TAG_RE.lastIndex = startIdx
  const m = DOLLAR_QUOTE_TAG_RE.exec(input)
  return m ? m[0] : ''
}

/**
 * End of a `PASSWORD(...)` / `OLD_PASSWORD(...)` call starting at `startIdx`, or `-1` when the text is
 * not such a call. Once the call prefix matched, it never returns `-1`: an unterminated literal or a
 * missing `)` fails closed to the unterminated-literal boundary (end of line / outer quote).
 */
function scanPasswordCallEnd(input, startIdx) {
  const callMatch = /^(?:old_)?password\s*\(\s*/i.exec(input.slice(startIdx))
  if (!callMatch) return -1
  let i = startIdx + callMatch[0].length
  if (i >= input.length) return i
  const first = input[i]
  const isPrefixedLiteral =
    (first === 'N' || first === 'n' || first === 'E' || first === 'e') && input[i + 1] === "'"
  const isEscapedPrefixedLiteral =
    (first === 'N' || first === 'n' || first === 'E' || first === 'e') && input[i + 1] === '\\'
  if (first === "'" || first === '"' || isPrefixedLiteral) {
    const quoteIdx = isPrefixedLiteral ? i + 1 : i
    const quote = input[quoteIdx]
    const qEnd = scanSqlQuotedLiteralEnd(input, quoteIdx, quote)
    if (qEnd <= quoteIdx) return scanUnterminatedSqlLiteralBoundary(input, quoteIdx, quote === "'" ? '"' : "'")
    i = qEnd
  } else if (first === '\\' || isEscapedPrefixedLiteral) {
    const bsStart = isEscapedPrefixedLiteral ? i + 1 : i
    let bsCount = 0
    while (bsStart + bsCount < input.length && input[bsStart + bsCount] === '\\') bsCount++
    const q = input[bsStart + bsCount]
    if (bsCount > 0 && bsCount % 2 === 1 && (q === '"' || q === "'")) {
      i = scanEscapedQuoteEnd(input, bsStart, bsCount, q)
    } else {
      while (i < input.length && input[i] !== ')' && input[i] !== '\r' && input[i] !== '\n') i++
    }
  } else if (first === '$') {
    const tag = matchDollarQuoteTagAt(input, i)
    if (tag) {
      const closeIdx = input.indexOf(tag, i + tag.length)
      if (closeIdx < 0) return scanUnterminatedSqlLiteralBoundary(input, i + tag.length - 1, '"')
      i = closeIdx + tag.length
    } else {
      while (i < input.length && input[i] !== ')' && input[i] !== '\r' && input[i] !== '\n') i++
    }
  } else {
    while (i < input.length && input[i] !== ')' && input[i] !== '\r' && input[i] !== '\n') i++
  }
  while (i < input.length && (input[i] === ' ' || input[i] === '\t')) i++
  return input[i] === ')' ? i + 1 : i
}

/**
 * End index (exclusive) of a SQL `'...'`/`"..."` literal opened at `quoteIdx`, honoring backslash
 * escapes first and falling back to a strict ANSI (`''`-doubling) close; `-1` when unterminated.
 */
function scanSqlQuotedLiteralEnd(input, quoteIdx, quote) {
  if (quote === '"') return scanQuotedLiteralEnd(input, quoteIdx, '"')
  const end = scanSingleQuotedSqlLiteralEnd(input, quoteIdx, true)
  if (end > quoteIdx) return end
  const retryEnd = scanSingleQuotedSqlLiteralEnd(input, quoteIdx, false)
  return isValidAnsiSingleQuoteRetryEnd(input, retryEnd) ? retryEnd : -1
}

/** Fail-closed end of an unterminated literal: end of line or an unescaped outer quote (never `;`). */
function scanUnterminatedSqlLiteralBoundary(input, quoteIdx, outerQuote) {
  let i = quoteIdx + 1
  let backslashRun = 0
  while (i < input.length) {
    const ch = input[i]
    if (ch === '\r' || ch === '\n') break
    if (outerQuote && ch === outerQuote && backslashRun % 2 === 0) break
    backslashRun = ch === '\\' ? backslashRun + 1 : 0
    i++
  }
  return i
}

/**
 * An ANSI retry close (`'My\'`) is only trusted when the closing quote is followed by a real token
 * boundary (end, whitespace, or `;`/`,`/`)`/quote that is itself followed by end/whitespace/quote).
 * `'My\')SecretPass123` or `'My\';SecretPass123` are truncated backslash literals, not ANSI closes.
 */
function isValidAnsiSingleQuoteRetryEnd(input, endIdx) {
  if (endIdx <= 0) return false
  if (endIdx >= input.length) return true
  const next = input[endIdx]
  if (/\s/.test(next)) return true
  if (!/[;,)"'\]}]/.test(next)) return false
  const after = input[endIdx + 1]
  return after === undefined || /[\s"'\]}]/.test(after)
}

function scanSqlSecretValueEnd(input, startIdx) {
  if (typeof input !== 'string' || startIdx < 0 || startIdx >= input.length) return startIdx
  const first = input[startIdx]
  if (first === 'N' || first === 'n' || first === 'E' || first === 'e') {
    if (input[startIdx + 1] === "'") {
      let end = scanSingleQuotedSqlLiteralEnd(input, startIdx + 1, true)
      if (end <= startIdx && (first === 'N' || first === 'n')) {
        const retryEnd = scanSingleQuotedSqlLiteralEnd(input, startIdx + 1, false)
        if (isValidAnsiSingleQuoteRetryEnd(input, retryEnd)) {
          end = retryEnd
        }
      }
      if (end > startIdx) return end
      return scanUnterminatedSqlLiteralBoundary(input, startIdx + 1, '"')
    }
    if (input[startIdx + 1] === '\\') {
      let bsCount = 0
      while (startIdx + 1 + bsCount < input.length && input[startIdx + 1 + bsCount] === '\\') {
        bsCount++
      }
      if (bsCount > 0 && bsCount % 2 === 1 && input[startIdx + 1 + bsCount] === "'") {
        const end = scanEscapedQuoteEnd(input, startIdx + 1, bsCount, "'")
        if (end > startIdx) return end
      }
    }
  }
  if (first === "'") {
    let end = scanSingleQuotedSqlLiteralEnd(input, startIdx, true)
    if (end <= startIdx) {
      const retryEnd = scanSingleQuotedSqlLiteralEnd(input, startIdx, false)
      if (isValidAnsiSingleQuoteRetryEnd(input, retryEnd)) {
        end = retryEnd
      }
    }
    if (end > startIdx) return end
    return scanUnterminatedSqlLiteralBoundary(input, startIdx, '"')
  }
  if (first === '"') {
    const end = scanQuotedLiteralEnd(input, startIdx, '"')
    if (end > startIdx) return end
    return scanUnterminatedSqlLiteralBoundary(input, startIdx, "'")
  }
  if (first === '\\') {
    let bsCount = 0
    while (startIdx + bsCount < input.length && input[startIdx + bsCount] === '\\') bsCount++
    const q = input[startIdx + bsCount]
    if (bsCount > 0 && bsCount % 2 === 1 && (q === '"' || q === "'")) {
      const end = scanEscapedQuoteEnd(input, startIdx, bsCount, q)
      if (end > startIdx) return end
    }
  }
  if (first === '$') {
    const tag = matchDollarQuoteTagAt(input, startIdx)
    if (tag) {
      const closeIdx = input.indexOf(tag, startIdx + tag.length)
      return closeIdx >= 0
        ? closeIdx + tag.length
        : scanUnterminatedSqlLiteralBoundary(input, startIdx + tag.length - 1, '"')
    }
  }
  if (first === 'p' || first === 'P' || first === 'o' || first === 'O') {
    const end = scanPasswordCallEnd(input, startIdx)
    if (end > startIdx) return end
  }
  let i = startIdx
  while (i < input.length && !/[\s;,()]/.test(input[i])) i++
  return i
}

/**
 * Linear-time value span scanner for query, ADO.NET, and Mongo credential attributes.
 * Preserves already-redacted `[REDACTED]` (and `***` in `'mongo'` mode) sentinels idempotently,
 * handles arbitrary odd backslash-escaped quotes (`\"`, `\\\"`, `\\\\\"`, `\\\\\\\\\\\\\"`, ...)
 * in nested JSON/ClickHouse exceptions, SQL `N'...'`/`E'...'`/`$$...$$`/`PASSWORD('...')` literals,
 * and stops before unescaped JSON string boundaries.
 */
export function scanSecretValueSpan(input, startIdx, mode = 'ado') {
  if (typeof input !== 'string' || startIdx < 0 || startIdx > input.length) {
    return { skip: true, end: startIdx }
  }
  if (
    input.startsWith('[REDACTED]', startIdx) &&
    isRedactedSentinelBoundary(input, startIdx + 10, mode)
  ) {
    return { skip: true, end: startIdx + 10 }
  }
  if (
    mode === 'mongo' &&
    input.startsWith('***', startIdx) &&
    isRedactedSentinelBoundary(input, startIdx + 3, mode)
  ) {
    return { skip: true, end: startIdx + 3 }
  }

  const first = input[startIdx]
  if (first === '{') {
    let i = startIdx + 1
    while (i < input.length) {
      if (input[i] === '}') {
        if (input[i + 1] === '}') {
          i += 2
          continue
        }
        return { skip: false, end: i + 1 }
      }
      i++
    }
  }

  if (mode === 'ado') {
    if (first === 'N' || first === 'n' || first === 'E' || first === 'e') {
      if (input[startIdx + 1] === "'") {
        const end = scanSqlQuotedLiteralEnd(input, startIdx + 1, "'")
        return {
          skip: false,
          end: end > startIdx ? end : scanUnterminatedSqlLiteralBoundary(input, startIdx + 1, '"'),
        }
      } else if (input[startIdx + 1] === '\\') {
        let bsCount = 0
        while (startIdx + 1 + bsCount < input.length && input[startIdx + 1 + bsCount] === '\\') {
          bsCount++
        }
        if (bsCount > 0 && bsCount % 2 === 1 && input[startIdx + 1 + bsCount] === "'") {
          const end = scanEscapedQuoteEnd(input, startIdx + 1, bsCount, "'")
          if (end > startIdx) {
            return { skip: false, end }
          }
        }
      }
    }

    if (first === '$') {
      const tag = matchDollarQuoteTagAt(input, startIdx)
      if (tag) {
        const closeIdx = input.indexOf(tag, startIdx + tag.length)
        if (closeIdx >= 0) {
          const end = closeIdx + tag.length
          if (isSecretValueTerminator(input[end], mode)) {
            return { skip: false, end }
          }
        } else {
          return {
            skip: false,
            end: scanUnterminatedSqlLiteralBoundary(input, startIdx + tag.length - 1, '"'),
          }
        }
      }
    }

    if (first === 'p' || first === 'P' || first === 'o' || first === 'O') {
      const end = scanPasswordCallEnd(input, startIdx)
      if (end > startIdx) {
        return { skip: false, end }
      }
    }
  }

  if (first === '"' || first === "'") {
    const quotedEnd = scanSqlQuotedLiteralEnd(input, startIdx, first)
    if (quotedEnd > startIdx) return { skip: false, end: quotedEnd }
    // Unterminated quote. When the quote is immediately followed by a boundary it is an outer
    // delimiter (empty value), otherwise the secret is truncated: fail closed past the quote.
    if (!isSecretValueTerminator(input[startIdx + 1], mode)) {
      if (mode === 'query') {
        let q = startIdx + 1
        while (q < input.length && !isSecretValueTerminator(input[q], mode)) q++
        return { skip: false, end: q }
      }
      return { skip: false, end: scanUnterminatedSqlLiteralBoundary(input, startIdx, first === "'" ? '"' : "'") }
    }
  }

  if (first === '\\') {
    let bsCount = 0
    while (startIdx + bsCount < input.length && input[startIdx + bsCount] === '\\') bsCount++
    const q = input[startIdx + bsCount]
    if (bsCount > 0 && (q === '"' || (mode === 'ado' && q === "'"))) {
      // Even backslashes before quote mean it is an unescaped outer delimiter (e.g. `"Pwd=\\"` in JSON)
      if (bsCount % 2 === 0) {
        return { skip: false, end: startIdx + bsCount }
      }
      return { skip: false, end: scanEscapedQuoteEnd(input, startIdx, bsCount, q) }
    }
  }

  let i = startIdx
  if (mode === 'query' || mode === 'ado') {
    const bearerMatch = /^(?:Bearer|Basic|ApiKey)[ \t]+/i.exec(input.slice(startIdx))
    if (bearerMatch) {
      i += bearerMatch[0].length
      if (input.startsWith('[REDACTED]', i) && isRedactedSentinelBoundary(input, i + 10, mode)) {
        return { skip: false, end: i + 10 }
      }
    }
  }

  while (i < input.length) {
    if (input.startsWith('[REDACTED]', i) && !isRedactedSentinelBoundary(input, i + 10, mode)) {
      i += 10
      continue
    }
    if (input[i] === '\\') {
      const slashMatch = /^\\+\//.exec(input.slice(i))
      if (slashMatch) {
        i += slashMatch[0].length
        continue
      }
      break
    }
    if (isSecretValueTerminator(input[i], mode)) break
    i++
  }

  if (mode !== 'query' && i === startIdx) {
    return { skip: true, end: startIdx }
  }
  return { skip: false, end: i }
}

function replaceKvSecretsWithScanner(text, prefixRe, mode, replacement, shouldHandleMatch) {
  prefixRe.lastIndex = 0
  let out = ''
  let cursor = 0
  let match
  while ((match = prefixRe.exec(text)) !== null) {
    if (shouldHandleMatch && !shouldHandleMatch(match)) continue
    const valStart = match.index + match[0].length
    const span = scanSecretValueSpan(text, valStart, mode)
    if (span.skip) {
      if (span.end > prefixRe.lastIndex) prefixRe.lastIndex = span.end
      continue
    }
    out += text.slice(cursor, valStart) + replacement
    cursor = span.end
    if (span.end > prefixRe.lastIndex) prefixRe.lastIndex = span.end
  }
  return cursor === 0 ? text : out + text.slice(cursor)
}

function isUriSchemeBoundaryValid(text, matchIndex) {
  return matchIndex === 0 || !/[a-zA-Z0-9+.-]/.test(text[matchIndex - 1])
}

function isJsonStructuralStringEnd(input, quoteIdx) {
  const next = input[quoteIdx + 1] ?? ''
  if (!next) return true
  const after = input[quoteIdx + 2] ?? ''
  if (next === ',') return after === '"' || after === '{' || after === '[' || after === '' || /\s/.test(after)
  if (next === '}' || next === ']') return after === '' || after === ',' || after === '}' || after === ']' || /\s/.test(after)
  if (next === ':') return after === '"' || after === '{' || after === '[' || after === '' || /\s/.test(after)
  return false
}

function findNestedSchemeStartAt(input, colonIdx, minIdx) {
  NESTED_URI_SCHEME_RE.lastIndex = colonIdx
  if (!NESTED_URI_SCHEME_RE.test(input)) return -1
  let s = colonIdx
  const lower = Math.max(minIdx, colonIdx - 32)
  while (s > lower && /[a-zA-Z0-9+.-]/.test(input[s - 1])) s--
  if (s <= minIdx || s === colonIdx || !/[a-zA-Z]/.test(input[s])) return -1
  return isUriSchemeBoundaryValid(input, s) ? s : -1
}

/**
 * End of a URI body starting at `startIdx`. Quotes, backticks, angle brackets and backslash-escaped
 * quotes may appear inside passwords, so each of them terminates the body only when no credential
 * `@<host>` follows before whitespace, a nested `scheme://`, an unescaped JSON structural string end,
 * or a terminating unescaped outer delimiter (`outerDelim`, `\"`/`\'` when `escapedOuter`). Strictly
 * O(N): stops at nested `scheme://` boundaries, tracks backslash parity, and caches the `@` probe.
 */
function scanUriBodyEnd(input, startIdx, outerDelim = '', escapedOuter = false) {
  const len = input.length
  const isOuterAt = (k, bsRun) =>
    outerDelim !== '' &&
    input[k] === outerDelim &&
    (escapedOuter ? bsRun % 4 === 1 : bsRun % 2 === 0)
  const allowJsonStringEnd = outerDelim !== "'" && outerDelim !== '`' && outerDelim !== '>'
  let eventIdx = -1
  let eventHasAt = false
  const hasCredentialAtAhead = (from) => {
    if (from <= eventIdx) return eventHasAt
    let k = from
    let bsRun = 0
    while (k < len) {
      const c = input[k]
      if (c === '\\') {
        bsRun++
        k++
        continue
      }
      if (c === '@' && /[A-Za-z0-9[]/.test(input[k + 1] ?? '')) {
        eventIdx = k
        eventHasAt = true
        return true
      }
      if (c === ':' && findNestedSchemeStartAt(input, k, startIdx) >= 0) break
      const isEscapedQuote =
        (c === '"' || c === "'") && (escapedOuter ? bsRun % 4 === 3 : bsRun % 2 === 1)
      if (!isEscapedQuote) {
        if (
          c === '"' &&
          allowJsonStringEnd &&
          (!outerDelim || (escapedOuter && bsRun % 2 === 0)) &&
          isJsonStructuralStringEnd(input, k)
        ) {
          break
        }
        if (isOuterAt(k, bsRun)) {
          const afterOuter = input[k + 1] ?? ''
          if (!afterOuter || /[\s,}\]):;]/.test(afterOuter)) break
        }
      }
      if (/\s/.test(c)) break
      bsRun = 0
      k++
    }
    eventIdx = k
    eventHasAt = false
    return false
  }
  let i = startIdx
  while (i < len) {
    const ch = input[i]
    if (/\s/.test(ch)) break
    if (ch === ':' && i > startIdx) {
      const nestedStart = findNestedSchemeStartAt(input, i, startIdx)
      if (nestedStart >= 0) return nestedStart
    }
    if (ch === '\\') {
      let bs = 0
      while (i + bs < len && input[i + bs] === '\\') bs++
      const q = input[i + bs]
      if (bs % 2 === 1 && (q === '"' || q === "'")) {
        if (!hasCredentialAtAhead(i + bs + 1)) return i + bs - 1
        i += bs + 1
        continue
      }
      i += bs
      continue
    }
    if (ch === '"' && allowJsonStringEnd && isJsonStructuralStringEnd(input, i)) break
    if (ch === '"' || ch === "'" || ch === '`' || ch === '<' || ch === '>') {
      if (!hasCredentialAtAhead(i + 1)) break
    }
    i++
  }
  return i
}

/**
 * Strips passwords from embedded `scheme://user:pass@host` (including arbitrary backslash-escaped
 * slashes like `:\\/\\/` and `:\\\\/\\\\/`) without touching path `/@handle` or query `@`.
 * Strictly O(N): skips URIs without a `<user>:` prefix in O(len(user)), and `scanUriBodyEnd`
 * never scans past a nested `scheme://`.
 */
function redactUriCredentials(input) {
  URI_SCHEME_GLOBAL_RE.lastIndex = 0
  let out = ''
  let cursor = 0
  let match
  while ((match = URI_SCHEME_GLOBAL_RE.exec(input)) !== null) {
    const matchStart = match.index
    if (!isUriSchemeBoundaryValid(input, matchStart)) continue

    const bodyStart = matchStart + match[0].length
    // Fast O(len(user)) pre-check: credentialed URIs must have `:` before any URI/text delimiter
    // (allowing empty username for password-only URIs such as `redis://:secret@host:6379`).
    let colonPos = bodyStart
    while (colonPos < input.length && !/[:/?#@[\]\\\s"'`<>]/.test(input[colonPos])) colonPos++
    if (input[colonPos] !== ':') continue

    const prevCh = matchStart > 0 ? input[matchStart - 1] : ''
    const outerDelim =
      prevCh === '"' || prevCh === "'" || prevCh === '`'
        ? prevCh
        : prevCh === '<'
          ? '>'
          : ''
    let openBs = 0
    if (prevCh === '"' || prevCh === "'") {
      let p = matchStart - 2
      while (p >= 0 && input[p] === '\\') {
        openBs++
        p--
      }
    }
    const escapedOuter = openBs % 2 === 1

    const restEnd = scanUriBodyEnd(input, bodyStart, outerDelim, escapedOuter)
    const body = input.slice(bodyStart, restEnd)
    const colonIdx = colonPos - bodyStart

    const atIdx = findCredentialAuthorityAtIndex(match[1], body, colonIdx)
    if (atIdx <= colonIdx) continue

    out += input.slice(cursor, bodyStart) + (colonIdx > 0 ? body.slice(0, colonIdx) + '@' : '')
    cursor = bodyStart + atIdx + 1
    URI_SCHEME_GLOBAL_RE.lastIndex = cursor
  }
  return out + input.slice(cursor)
}

/**
 * Single-pass O(N) URI fragment scrubber replacing the backtracking `SCRUB_URI_FRAGMENT_RE`.
 * Handles both network `scheme://` (including JSON `\\/` slashes) and `file:` paths (including
 * Windows backslash paths such as `file:.\local.db#secret` and `file:C:\data\local.db#secret`),
 * stopping at nested schemes so unspaced CSV URL lists never rescan prior characters.
 */
function scrubUriFragmentsLinear(text, stripAll) {
  if (!text.includes('#')) return text
  const len = text.length
  URI_FRAGMENT_SCHEME_RE.lastIndex = 0
  let out = ''
  let cursor = 0
  let match
  while ((match = URI_FRAGMENT_SCHEME_RE.exec(text)) !== null) {
    const matchStart = match.index
    if (!isUriSchemeBoundaryValid(text, matchStart)) continue
    const bodyStart = matchStart + match[0].length
    const isFileScheme = match[0].slice(0, 5).toLowerCase() === 'file:'
    let i = bodyStart
    let hashIdx = -1
    let nestedStart = -1
    while (i < len) {
      const ch = text[i]
      if (ch === '#') {
        if (i > bodyStart) hashIdx = i
        break
      }
      if (/[\s'"`<>}]/.test(ch)) break
      if (ch === ':') {
        const ns = findNestedSchemeStartAt(text, i, bodyStart)
        if (ns >= 0) {
          nestedStart = ns
          break
        }
        if (
          i - 4 > bodyStart &&
          text.slice(i - 4, i + 1).toLowerCase() === 'file:' &&
          isUriSchemeBoundaryValid(text, i - 4) &&
          !/\s/.test(text[i + 1] ?? '')
        ) {
          nestedStart = i - 4
          break
        }
      }
      if (ch === '\\') {
        let bs = 0
        while (i + bs < len && text[i + bs] === '\\') bs++
        const next = text[i + bs] ?? ''
        if (isFileScheme) {
          if (bs % 2 === 1 && (next === '"' || next === "'")) break
          i += bs
          continue
        }
        if (next === '/') {
          i += bs + 1
          continue
        }
        break
      }
      i++
    }
    if (hashIdx < 0) {
      URI_FRAGMENT_SCHEME_RE.lastIndex = nestedStart >= 0 ? nestedStart : Math.max(i, bodyStart)
      continue
    }
    let fragEnd = hashIdx + 1
    let nestedFragStart = -1
    while (fragEnd < len) {
      const ch = text[fragEnd]
      if (/[\s'"`<>}]/.test(ch)) break
      if (!stripAll && ch === ':') {
        const ns = findNestedSchemeStartAt(text, fragEnd, hashIdx + 1)
        if (ns >= 0) {
          nestedFragStart = ns
          fragEnd = ns
          break
        }
        if (
          fragEnd - 4 > hashIdx + 1 &&
          text.slice(fragEnd - 4, fragEnd + 1).toLowerCase() === 'file:' &&
          isUriSchemeBoundaryValid(text, fragEnd - 4) &&
          !/\s/.test(text[fragEnd + 1] ?? '')
        ) {
          nestedFragStart = fragEnd - 4
          fragEnd = nestedFragStart
          break
        }
      }
      if (ch === '\\') {
        let bs = 0
        while (fragEnd + bs < len && text[fragEnd + bs] === '\\') bs++
        const next = text[fragEnd + bs] ?? ''
        if (bs % 2 === 1 && (next === '"' || next === "'" || next === 'n' || next === 'r' || next === 't')) {
          break
        }
        fragEnd += next === '/' ? bs + 1 : bs
        continue
      }
      fragEnd++
    }
    if (stripAll) {
      out += text.slice(cursor, hashIdx)
      cursor = fragEnd
    } else {
      const frag = text.slice(hashIdx + 1, fragEnd)
      if (!/^\[REDACTED\][)\],;]*$/.test(frag)) {
        const trailMatch = /([)\],;]+)$/.exec(frag)
        const trailing = trailMatch ? trailMatch[1] : ''
        const coreFrag = trailing ? frag.slice(0, frag.length - trailing.length) : frag
        if (coreFrag && !coreFrag.includes('=')) {
          out += text.slice(cursor, hashIdx + 1) + '[REDACTED]' + trailing
          cursor = fragEnd
        }
      }
    }
    URI_FRAGMENT_SCHEME_RE.lastIndex = nestedFragStart >= 0 ? nestedFragStart : fragEnd
  }
  return cursor === 0 ? text : out + text.slice(cursor)
}

/**
 * Unified credential/secret text scrubber shared across Worker, Drivers, Panel, and Editor storage.
 * Strips URI passwords (`user@host`), redacts sensitive query/fragment parameters (`[REDACTED]`),
 * optionally strips/redacts URL fragments, and redacts Bearer/Basic headers and ADO.NET/KV secrets.
 */
export function scrubSensitiveText(input, options = {}) {
  if (typeof input !== 'string' || !input) return ''

  let out = redactUriCredentials(input)

  out = replaceKvSecretsWithScanner(
    out,
    SENSITIVE_TEXT_KV_PARAM_PREFIX_RE,
    'query',
    '[REDACTED]',
    (match) => isSensitiveUriParamKey(match[2])
  )

  if (options && options.stripAllFragments) {
    out = scrubUriFragmentsLinear(out, true)
  } else if (options && options.stripOpaqueFragment) {
    out = scrubUriFragmentsLinear(out, false)
  }

  out = out
    .replace(AUTH_HEADER_SECRET_RE, '$1 [REDACTED]')
    .replace(BEARER_TOKEN_SECRET_RE, '$1 [REDACTED]')
    .replace(BASIC_TOKEN_SECRET_RE, '$1 [REDACTED]')
    .replace(APIKEY_TOKEN_SECRET_RE, '$1 [REDACTED]')

  out = replaceKvSecretsWithScanner(out, ADO_KV_SECRET_PREFIX_RE, 'ado', '[REDACTED]')
  out = out.replace(JSON_KV_SECRET_RE, '$1[REDACTED]$3')
  out = out.replace(ORACLE_JDBC_THIN_SECRET_RE, '$1$2/[REDACTED]$3')
  out = out.replace(ORACLE_EASY_CONNECT_SECRET_RE, '$1/[REDACTED]@$3')

  return out
}

// --- LibSQL URL normalization: ONE source of truth for Worker, Panel, Studio forms & warm caches ---
const LIBSQL_NETWORK_URL_RE = /^(?:libsql|https?|wss?|sqld):\/\//i
const LIBSQL_FOREIGN_URL_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//
const LIBSQL_FILE_PATH_RE = /^file:(?:\/|\\|\.{1,2}[\\/]|:memory:|[A-Za-z]:[\\/])/i
const LIBSQL_SYNTHETIC_SCHEME = 'libsql://'
// Greedy to the LAST `@<host>`: for unrecognized schemes everything before it (including whitespace/newlines) may be password text.
const LIBSQL_FOREIGN_USERINFO_RE =
  /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[\s\S]*@(?=[A-Za-z0-9[][A-Za-z0-9_.:[\]-]*(?:[/?#;\s]|$))/

/**
 * Classifies a LibSQL URL:
 * - `network`: `libsql|http(s)|ws(s)|sqld://...` -> scrub as a network URL as-is;
 * - `foreign`: any other `scheme://...` (e.g. `admin://p/w@host`) -> scrubbed as a network URL, then
 *   fail-closed: everything up to the last `@<host>` is dropped (see `finalizeScrubbedLibsqlUrl`);
 * - `file`: a genuine `file:` path (`/`, `\`, `./`, `../`, `:memory:`, drive letter, or no `@` anywhere
 *   in the URL) -> keep the path verbatim (WHATWG would rewrite `file:./x.db` to `file:///x.db`);
 * - `schemeless`: everything else, including `file:pw@host`, `file:pw?x@host`, `file:pw#x@host` (a
 *   `user:pass@host` whose user is `file`) -> scrubbed behind the synthetic `libsql://` scheme (`target`).
 * @param {unknown} raw
 * @returns {{ kind: 'empty' | 'network' | 'foreign' | 'file' | 'schemeless', trimmed: string, target: string }}
 */
export function classifyLibsqlUrl(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (!trimmed) return { kind: 'empty', trimmed, target: '' }
  if (LIBSQL_NETWORK_URL_RE.test(trimmed)) return { kind: 'network', trimmed, target: trimmed }
  if (/^file:/i.test(trimmed)) {
    if (LIBSQL_FILE_PATH_RE.test(trimmed) || !trimmed.includes('@')) {
      return { kind: 'file', trimmed, target: trimmed }
    }
  } else if (LIBSQL_FOREIGN_URL_RE.test(trimmed)) {
    return { kind: 'foreign', trimmed, target: trimmed }
  }
  return { kind: 'schemeless', trimmed, target: `${LIBSQL_SYNTHETIC_SCHEME}${trimmed}` }
}

/**
 * Applies the classification-specific post-processing to a URL already scrubbed by a caller's network
 * scrubber: foreign schemes drop any remaining `userinfo@`; malformed (whitespace) schemeless text loses
 * the synthetic `libsql://` again (form fallback contract).
 * @param {{ kind: string, trimmed: string }} libsql result of `classifyLibsqlUrl`
 * @param {string} scrubbed
 * @returns {string}
 */
export function finalizeScrubbedLibsqlUrl(libsql, scrubbed) {
  if (libsql.kind === 'foreign') return scrubbed.replace(LIBSQL_FOREIGN_USERINFO_RE, '$1')
  if (libsql.kind === 'schemeless' && /\s/.test(libsql.trimmed) && scrubbed.startsWith(LIBSQL_SYNTHETIC_SCHEME)) {
    return scrubbed.slice(LIBSQL_SYNTHETIC_SCHEME.length)
  }
  return scrubbed
}

/**
 * Scrubs a LibSQL URL for display/storage. Genuine `file:` URLs are text-scrubbed only (path kept
 * verbatim; query/fragment/userinfo secrets redacted). Every other kind goes through `scrubNetworkUrl`
 * (the caller's network scrubber) followed by `finalizeScrubbedLibsqlUrl`.
 * @param {unknown} raw
 * @param {(networkUrl: string) => string} [scrubNetworkUrl]
 * @returns {string}
 */
export function scrubLibsqlUrl(raw, scrubNetworkUrl) {
  const libsql = classifyLibsqlUrl(raw)
  if (libsql.kind === 'empty') return ''
  if (libsql.kind === 'file') return scrubSensitiveText(libsql.trimmed, { stripOpaqueFragment: true })
  const scrubbed = scrubNetworkUrl
    ? scrubNetworkUrl(libsql.target)
    : scrubSensitiveText(libsql.target, { stripOpaqueFragment: true })
  return finalizeScrubbedLibsqlUrl(libsql, scrubbed)
}

// --- Connection form URL scrubbing: single source of truth for Panel and Studio forms ---
const FALLBACK_FORM_SECRET_QUERY_KV_RE =
  /([?&#])(?:[^=&\s#]*(?:api[-_]?key|apikey|auth[-_]?token|authtoken|access[-_]?token|refresh[-_]?token|id[-_]?token|client[-_]?secret|private[-_]?key|token|jwt|secret|pass(?:word|wd|phrase)?|pwd|bearer|credentials?|authorization|key)|sig(?:nature)?)=[^&\s#]*/gi

function stripSingleUrlFormEmbeddedCredentials(rawWithScheme) {
  const str = String(rawWithScheme || '')
  const schemeEnd = str.indexOf('://')
  if (schemeEnd <= 0) return str
  const schemePrefix = str.slice(0, schemeEnd + 3)
  const body = str.slice(schemeEnd + 3)
  const delimIdx = body.search(/[:/?#@[\]]/)
  if (delimIdx < 0 || body[delimIdx] !== ':') return str
  const atIdx = findCredentialAuthorityAtIndex(schemePrefix, body, delimIdx)
  return atIdx > delimIdx ? `${schemePrefix}${body.slice(atIdx + 1)}` : str
}

function stripEmbeddedFormSchemeCredentials(raw) {
  return raw.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^\s]+)/g, (full, scheme, rest) => {
    const delimIdx = rest.search(/[:/?#@]/)
    if (delimIdx < 0 || rest[delimIdx] !== ':') return full
    const atIdx = findCredentialAuthorityAtIndex(scheme, rest, delimIdx)
    return atIdx > 0 ? `${scheme}${rest.slice(atIdx + 1)}` : full
  })
}

function scrubFallbackFormUrlText(raw) {
  const str = String(raw || '')
  const preStripped = !/\s/.test(str.trim())
    ? stripSingleUrlFormEmbeddedCredentials(str.trim())
    : stripEmbeddedFormSchemeCredentials(str)
  const scrubbed = scrubSensitiveText(preStripped, {
    stripOpaqueFragment: true,
    stripAllFragments: false,
  })
  return scrubbed
    .replace(FALLBACK_FORM_SECRET_QUERY_KV_RE, '$1')
    .replace(/\?&+/g, '?')
    .replace(/#&+/g, '#')
    .replace(/[?&]+#/g, '#')
    .replace(/&{2,}/g, '&')
    .replace(/[?&#]+(?=$|\s)/g, '')
}

function scrubParsedFormUrlSecrets(parsed) {
  parsed.username = ''
  parsed.password = ''
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (isSensitiveUriParamKey(key)) {
      parsed.searchParams.delete(key)
    }
  }
  if (parsed.hash.length > 1) {
    const rawFrag = parsed.hash.slice(1)
    if (!rawFrag.includes('=')) {
      parsed.hash = ''
      return
    }
    const qIdx = rawFrag.indexOf('?')
    const cleanPairs = (seg) =>
      seg
        .split('&')
        .filter((pair) => {
          const eqIdx = pair.indexOf('=')
          if (eqIdx <= 0) return true
          const rawKey = pair.slice(0, eqIdx).trim()
          let decodedKey = rawKey
          try {
            decodedKey = decodeURIComponent(rawKey)
          } catch {
            // Keep rawKey when percent-decoding fails
          }
          return !(isSensitiveUriParamKey(rawKey) || isSensitiveUriParamKey(decodedKey))
        })
        .join('&')
    const cleaned =
      qIdx >= 0
        ? (() => {
            const pfx = cleanPairs(rawFrag.slice(0, qIdx))
            const tail = cleanPairs(rawFrag.slice(qIdx + 1))
            return tail ? `${pfx}?${tail}` : pfx
          })()
        : cleanPairs(rawFrag)
    parsed.hash = cleaned ? `#${cleaned}` : ''
  }
}

/**
 * WHATWG-parses an absolute `scheme://host...` URL for structured scrubbing. Returns `null` (forcing
 * the text fallback scrubber) for whitespace, non-`scheme://` input, opaque-path schemes such as
 * `jdbc:sqlserver://...;password=...` / `jdbc:oracle:thin:u/p@...`, and any URL without a host, whose
 * credentials would otherwise hide in `pathname` where structured scrubbing never looks.
 */
function parseNetworkFormUrlSafely(rawWithScheme) {
  if (/\s/.test(rawWithScheme) || !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawWithScheme)) return null
  const isStructurallyScrubbable = (u) =>
    u.protocol !== 'jdbc:' &&
    (u.host !== '' || u.protocol === 'file:') &&
    !u.host.includes(';') &&
    !u.pathname.includes(';') &&
    !u.search.includes(';') &&
    !u.hash.includes(';')
  try {
    const direct = new URL(rawWithScheme)
    if (!isStructurallyScrubbable(direct)) return null
    if (
      (direct.username === '' && direct.password === '') ||
      (direct.pathname + direct.search + direct.hash).includes('@')
    ) {
      const recovered = stripSingleUrlFormEmbeddedCredentials(rawWithScheme)
      if (recovered !== rawWithScheme) {
        const recoveredUrl = new URL(recovered)
        return isStructurallyScrubbable(recoveredUrl) ? recoveredUrl : null
      }
    }
    return direct
  } catch {
    return null
  }
}

export function sanitizeLibsqlFormUrlAndName(rawUrl) {
  const libsql = classifyLibsqlUrl(rawUrl)
  if (libsql.kind === 'empty') return { cleanUrl: '', defaultName: 'LibSQL' }
  const parsed = libsql.kind === 'file' ? null : parseNetworkFormUrlSafely(libsql.target)
  if (!parsed) {
    return { cleanUrl: scrubLibsqlUrl(libsql.trimmed, scrubFallbackFormUrlText), defaultName: 'LibSQL' }
  }
  const hostname = parsed.hostname || 'LibSQL'
  scrubParsedFormUrlSecrets(parsed)
  const cleanPath =
    parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : ''
  const cleanSearch = parsed.searchParams.toString()
  const cleanUrl = finalizeScrubbedLibsqlUrl(
    libsql,
    `${parsed.protocol}//${parsed.host}${cleanPath}${cleanSearch ? `?${cleanSearch}` : ''}`
  )
  // Foreign schemes: derive the name from the finalized (userinfo-free) URL, never from WHATWG's host.
  const defaultName =
    libsql.kind === 'foreign'
      ? /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#:@\s]+)/.exec(cleanUrl)?.[1] || 'LibSQL'
      : hostname
  return { cleanUrl, defaultName }
}

export function scrubNetworkFormUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) return ''
  const parsed = parseNetworkFormUrlSafely(trimmed)
  if (!parsed) {
    return scrubFallbackFormUrlText(trimmed)
  }
  scrubParsedFormUrlSecrets(parsed)
  return parsed.toString()
}

/**
 * Quote- and escape-aware tokenizer for a single Redis CLI command line.
 * Supports single/double quotes, `\n`, `\r`, `\t`, `\xHH`, `\"`, `\'`, `\\`,
 * and leading comment lines (`#`, `--`, `//`).
 */
export function tokenizeRedisCommandLine(line, options = {}) {
  const strict = Boolean(options && options.strict)
  const str = String(line || '')
  const args = []
  let token = ''
  let inToken = false
  let quoteChar = null
  const len = str.length
  let i = 0

  while (i < len) {
    const ch = str[i]
    if (quoteChar !== null) {
      if (ch === '\\' && i + 1 < len) {
        const next = str[i + 1]
        if (next === 'n') token += '\n'
        else if (next === 'r') token += '\r'
        else if (next === 't') token += '\t'
        else if (next === 'x' && i + 3 < len && /^[0-9a-fA-F]{2}$/.test(str.slice(i + 2, i + 4))) {
          token += String.fromCharCode(parseInt(str.slice(i + 2, i + 4), 16))
          i += 2
        } else {
          token += next
        }
        i += 2
        continue
      }
      if (ch === quoteChar) {
        quoteChar = null
        i++
        continue
      }
      token += ch
      i++
      continue
    }

    if (!inToken && args.length === 0) {
      if (
        ch === '#' ||
        (ch === '-' && str[i + 1] === '-') ||
        (ch === '/' && str[i + 1] === '/')
      ) {
        break
      }
    }

    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      if (inToken) {
        args.push(token)
        token = ''
        inToken = false
      }
      i++
      continue
    }

    if (ch === '"' || ch === "'") {
      quoteChar = ch
      inToken = true
      i++
      continue
    }

    token += ch
    inToken = true
    i++
  }

  if (strict && quoteChar !== null) {
    const err = new Error(t('shared.safety.unterminatedRedisQuote', { quote: quoteChar }))
    err.code = 'shared.safety.unterminatedRedisQuote'
    err.params = { quote: quoteChar }
    throw err
  }
  if (inToken) {
    args.push(token)
  }
  return args
}

/**
 * Line-by-line, case-insensitive detector for Redis commands carrying credentials:
 * - `AUTH <password>` / `AUTH <username> <password>`
 * - `HELLO ... AUTH <username> <password>`
 * - `ACL SETUSER <username> ... ><password>` / `<<password>` / `#<hash>` / `!<hash>`
 * - `CONFIG SET requirepass <password>` / `CONFIG SET masterauth <password>`
 * - `MIGRATE ... AUTH <password>` / `MIGRATE ... AUTH2 <username> <password>`
 */
export function detectRedisCredentialCommand(script) {
  if (typeof script !== 'string' || !script.trim()) return false
  for (const rawLine of script.split(/\r?\n/)) {
    const args = tokenizeRedisCommandLine(rawLine)
    if (args.length < 2) continue
    const cmd = args[0].toUpperCase()

    if (cmd === 'AUTH') {
      if (args.slice(1).some((arg) => isRealSecretToken(arg))) return true
      continue
    }

    if (cmd === 'HELLO') {
      for (let i = 1; i < args.length; i++) {
        if (args[i].toUpperCase() === 'AUTH') {
          const slot1 = args[i + 1]
          const slot2 = args[i + 2]
          if (
            (slot2 !== undefined && isRealSecretToken(slot2)) ||
            (slot1 !== undefined &&
              slot1.toLowerCase() !== 'default' &&
              (slot2 === undefined || !isRealSecretToken(slot2)) &&
              isRealSecretToken(slot1))
          ) {
            return true
          }
        }
      }
      continue
    }

    if (cmd === 'ACL' && args[1].toUpperCase() === 'SETUSER') {
      for (let i = 3; i < args.length; i++) {
        const rule = args[i]
        if (
          (rule.startsWith('>') ||
            rule.startsWith('#') ||
            rule.startsWith('<') ||
            rule.startsWith('!')) &&
          isRealSecretToken(rule.slice(1))
        ) {
          return true
        }
      }
      continue
    }

    if (cmd === 'CONFIG' && args[1].toUpperCase() === 'SET') {
      for (let i = 2; i + 1 < args.length; i += 2) {
        const param = args[i].toLowerCase()
        if (
          (param === 'requirepass' ||
            param === 'masterauth' ||
            param === 'tls-key-file-pass' ||
            /(?:^|[-_])(?:pass(?:word|phrase)?|secret|auth)$/.test(param)) &&
          isRealSecretToken(args[i + 1])
        ) {
          return true
        }
      }
      continue
    }

    if (cmd === 'MIGRATE') {
      for (let i = 1; i < args.length; i++) {
        const opt = args[i].toUpperCase()
        if (opt === 'KEYS') break
        if (opt === 'AUTH' && i + 1 < args.length) {
          if (isRealSecretToken(args[i + 1])) return true
          i += 1
        } else if (opt === 'AUTH2' && i + 2 < args.length) {
          if (isRealSecretToken(args[i + 2])) return true
          i += 2
        }
      }
    }
  }
  return false
}

// --- SQL account-auth grammar: ONE source for detection (containsSensitiveSqlText /
// scrubSqlPreviewForStorage) and redaction (scrubErrorTextForStorage). ---
const BACKTICK = '`'
// A quoted account/host name, including JSON-escaped quotes (\'my user\') and names containing ';'.
const SQL_QUOTED_ACCOUNT_NAME_SRC =
  String.raw`(?:\\+'[^'\r\n]*?\\+'|'(?:''|[^'])*'|` +
  `${BACKTICK}[^${BACKTICK}]+${BACKTICK}` +
  String.raw`|\\+"[^"\r\n]*?\\+"|"(?:""|[^"])*")`
// `SET PASSWORD [FOR user[@host]] = ` prefix (the secret value follows).
const SQL_SET_PASSWORD_PREFIX_SRC =
  String.raw`set\s+password(?:\s+for\s+(?:` +
  SQL_QUOTED_ACCOUNT_NAME_SRC +
  String.raw`|[^\s=@]+)(?:\s*@\s*(?:` +
  SQL_QUOTED_ACCOUNT_NAME_SRC +
  String.raw`|[^\s=]+))?)?\s*=\s*`
// Quote-aware bounded span: skips quoted names/options that may contain ';' (and multi-line
// statements) without crossing a real statement terminator. Alternatives are disjoint by first char and
// quoted parts are bounded, so the composed regexes stay linear (no catastrophic backtracking).
const SQL_QUOTE_AWARE_SPAN_SRC =
  `(?:'[^']{0,256}'|"[^"]{0,256}"|${BACKTICK}[^${BACKTICK}]{0,256}${BACKTICK}|[^;'"${BACKTICK}])`
const SQL_SECRET_LITERAL_SRC = String.raw`(?:[nNeE]?'(?:''|\\.|[^'\\])*'|\\+'[^'\r\n]*?\\+'|\\+"[^"\r\n]*?\\+"|\$\$[^$]*\$\$|"[^"]*")`
const SQL_AUTH_METHOD_NAME_SRC = String.raw`(?:'(?:''|[^'])*'|` + `${BACKTICK}[^${BACKTICK}]+${BACKTICK}` + String.raw`|[^\s;,()]+)`

const SQL_ACCOUNT_AUTH_LITERAL_RE = new RegExp(
  String.raw`\b(?:identified\s+(?:with\s+` +
    SQL_AUTH_METHOD_NAME_SRC +
    String.raw`\s+(?:by(?:\s+values)?|as)|via\s+` +
    SQL_AUTH_METHOD_NAME_SRC +
    String.raw`\s+using|by(?:\s+values)?)\s+(?:` +
    SQL_SECRET_LITERAL_SRC +
    String.raw`|[^\s;,()]+)|` +
    SQL_SET_PASSWORD_PREFIX_SRC +
    String.raw`(?:` +
    SQL_SECRET_LITERAL_SRC +
    String.raw`|(?:old_)?password\s*\()|(?:alter|create)\s+(?:user|role|login)\b` +
    SQL_QUOTE_AWARE_SPAN_SRC +
    String.raw`{0,512}?\b(?:password|identified\s+(?:with|via|by))\b|(?:password|passwd|pwd|secret|client_?secret|access_?token|refresh_?token|auth_?token|api_?key|token)\s*=\s*(?:[nNeE]?'[^']+'|"[^"]+")|auth\s+['"][^'"]+['"])`,
  'i'
)
const SQL_SET_PASSWORD_PREFIX_RE = new RegExp(String.raw`\b` + SQL_SET_PASSWORD_PREFIX_SRC, 'gi')
const SQL_PASSWORD_REPLACE_PREFIX_RE = new RegExp(
  String.raw`\b(?:identified|set\s+password)\b` + SQL_QUOTE_AWARE_SPAN_SRC + String.raw`{0,256}?\breplace\s+`,
  'gi'
)
const SQL_ACCOUNT_PASSWORD_PREFIX_RE = new RegExp(
  String.raw`\b(?:alter|create)\s+(?:user|role|login)\b` +
    SQL_QUOTE_AWARE_SPAN_SRC +
    String.raw`{0,512}?\bpassword(?:\s*=\s*|\s+)`,
  'gi'
)

export function containsSensitiveSqlText(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false
  if (detectRedisCredentialCommand(raw)) return true
  if (SQL_ACCOUNT_AUTH_LITERAL_RE.test(raw)) return true
  return scrubSensitiveText(raw, { stripOpaqueFragment: true }) !== raw
}

export function scrubSqlPreviewForStorage(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  if (detectRedisCredentialCommand(raw) || SQL_ACCOUNT_AUTH_LITERAL_RE.test(raw)) {
    return '[REDACTED]'
  }
  return scrubSensitiveText(raw, { stripOpaqueFragment: true })
}

function replaceSqlSecretAfterPrefix(text, prefixRe) {
  prefixRe.lastIndex = 0
  let out = ''
  let cursor = 0
  let m
  while ((m = prefixRe.exec(text)) !== null) {
    const valStart = m.index + m[0].length
    if (text.startsWith('[REDACTED]', valStart)) {
      prefixRe.lastIndex = valStart + 10
      continue
    }
    const valEnd = scanSqlSecretValueEnd(text, valStart)
    if (valEnd <= valStart) continue
    out += text.slice(cursor, valStart) + '[REDACTED]'
    cursor = valEnd
    if (valEnd > prefixRe.lastIndex) prefixRe.lastIndex = valEnd
  }
  return cursor === 0 ? text : out + text.slice(cursor)
}

function isRedisEscapedOuterCloseAt(str, idx, len) {
  if (str[idx] !== '\\') return false
  let bs = 0
  while (idx + bs < len && str[idx + bs] === '\\') bs++
  const q = str[idx + bs]
  if (bs === 0 || bs % 2 === 0 || (q !== '"' && q !== "'")) return false
  const after = str[idx + bs + 1]
  return after === undefined || /[\s}\],]/.test(after)
}

/**
 * Monotonic O(N) trailing-punctuation predicate: returns true iff every character from `idx` up to
 * the next whitespace/EOL is closing punctuation (`) ] ; , } " ' \``). Because `nextNonPunctIdx` only
 * advances right, arbitrary repeated-quote inputs (`""...""x`) stay strictly O(N).
 */
function createRedisTrailingPunctChecker(str) {
  const len = str.length
  let nextNonPunctIdx = -1
  return (idx) => {
    if (idx >= len) return false
    if (idx >= nextNonPunctIdx) {
      let k = idx
      while (k < len && str[k] !== ' ' && str[k] !== '\t' && str[k] !== '\r' && str[k] !== '\n') {
        if (!/[)\];,}"'`]/.test(str[k])) break
        k++
      }
      nextNonPunctIdx = k
    }
    const stop = nextNonPunctIdx
    return (
      stop > idx &&
      (stop >= len || str[stop] === ' ' || str[stop] === '\t' || str[stop] === '\r' || str[stop] === '\n')
    )
  }
}

function unquoteRedisFragment(raw, quoteKind, bsCount, quoteChar) {
  if (quoteKind === 'escaped') {
    const delimLen = bsCount + 1
    if (raw.length >= delimLen * 2 && raw.endsWith('\\'.repeat(bsCount) + quoteChar)) {
      return raw.slice(delimLen, -delimLen).replace(/\\\\(.)/g, '$1').replace(/\\(.)/g, '$1')
    }
    return raw.slice(delimLen)
  }
  if (quoteKind === 'plain') {
    if (raw.length >= 2 && raw[0] === quoteChar && raw[raw.length - 1] === quoteChar) {
      const inner = raw.slice(1, -1).replace(/\\(.)/g, '$1')
      return quoteChar === "'" ? inner.replace(/''/g, "'") : inner.replace(/""/g, '"')
    }
    return raw.slice(1)
  }
  return raw
}

/**
 * Tokenizes a Redis CLI command tail into logical arguments, coalescing zero-whitespace adjacent
 * quoted + bare fragments (e.g. `"my"SecretPass99`, `">my"SecretPass99`, `my"Sec"ret`) into ONE
 * token just like `tokenizeRedisCommandLine`, while respecting enclosing JSON/paren boundaries. O(N).
 */
function tokenizeRedisSegment(str) {
  const tokens = []
  const len = str.length
  const isTrailingPunctToWs = createRedisTrailingPunctChecker(str)
  let i = 0
  while (i < len) {
    while (i < len && (str[i] === ' ' || str[i] === '\t')) i++
    if (i >= len || str[i] === '\r' || str[i] === '\n') break
    const start = i
    let fragCount = 0
    let firstKind = 'bare'
    let firstBs = 0
    let firstQuote = ''
    let unquoted = ''
    let lastEnd = i
    let lastRawEnd = i

    while (i < len) {
      const ch = str[i]
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') break
      if (fragCount > 0) {
        if (ch === '"' && isJsonStructuralStringEnd(str, i)) break
        if (isRedisEscapedOuterCloseAt(str, i, len)) break
        if (isTrailingPunctToWs(i)) break
      }

      if (ch === '\\') {
        let bs = 0
        while (i + bs < len && str[i + bs] === '\\') bs++
        const q = str[i + bs]
        if (bs > 0 && bs % 2 === 1 && (q === '"' || q === "'")) {
          const end = scanEscapedQuoteEnd(str, i, bs, q)
          const rawFrag = str.slice(i, end)
          if (fragCount === 0) {
            firstKind = 'escaped'
            firstBs = bs
            firstQuote = q
          }
          unquoted += unquoteRedisFragment(rawFrag, 'escaped', bs, q)
          fragCount++
          i = end
          lastEnd = end
          lastRawEnd = end
          continue
        }
      }

      if (ch === '"' || ch === "'") {
        let end = scanSqlQuotedLiteralEnd(str, i, ch)
        if (end <= i) {
          end = scanUnterminatedSqlLiteralBoundary(str, i, ch === "'" ? '"' : "'")
        }
        const rawFrag = str.slice(i, end)
        if (fragCount === 0) {
          firstKind = 'plain'
          firstQuote = ch
        }
        unquoted += unquoteRedisFragment(rawFrag, 'plain', 0, ch)
        fragCount++
        i = end
        lastEnd = end
        lastRawEnd = end
        continue
      }

      // Bare fragment: stops at whitespace, JSON closing quote, or an embedded opening quote/escaped-quote.
      const fragStart = i
      let rawEnd = i
      let parenOpens = 0
      let parenCloses = 0
      let bracketOpens = 0
      let bracketCloses = 0
      while (
        rawEnd < len &&
        str[rawEnd] !== ' ' &&
        str[rawEnd] !== '\t' &&
        str[rawEnd] !== '\r' &&
        str[rawEnd] !== '\n'
      ) {
        const c = str[rawEnd]
        if (rawEnd > fragStart) {
          if (c === '"' && isJsonStructuralStringEnd(str, rawEnd)) break
          if (c === '\\') {
            let bs = 0
            while (rawEnd + bs < len && str[rawEnd + bs] === '\\') bs++
            const q = str[rawEnd + bs]
            if (bs > 0 && bs % 2 === 1 && (q === '"' || q === "'")) break
            rawEnd += bs
            continue
          }
          if ((c === '"' || c === "'") && !isTrailingPunctToWs(rawEnd)) break
        }
        if (c === '(') parenOpens++
        else if (c === ')') parenCloses++
        else if (c === '[') bracketOpens++
        else if (c === ']') bracketCloses++
        rawEnd++
      }
      // Trim unbalanced closing punctuation in O(L) only when this fragment ends the token.
      let end = rawEnd
      const atWsOrEol =
        rawEnd >= len ||
        str[rawEnd] === ' ' ||
        str[rawEnd] === '\t' ||
        str[rawEnd] === '\r' ||
        str[rawEnd] === '\n'
      if (atWsOrEol) {
        while (end > fragStart) {
          const tail = str[end - 1]
          if (tail === ')' && parenCloses > parenOpens) {
            parenCloses--
            end--
            continue
          }
          if (tail === ']' && bracketCloses > bracketOpens) {
            bracketCloses--
            end--
            continue
          }
          if (tail === ';' || tail === ',' || tail === '"' || tail === "'" || tail === '`') {
            end--
            continue
          }
          break
        }
      }
      if (fragCount === 0) firstKind = 'bare'
      if (end > fragStart) {
        unquoted += str.slice(fragStart, end)
        lastEnd = end
        lastRawEnd = rawEnd
      } else if (rawEnd > fragStart) {
        unquoted += str.slice(fragStart, rawEnd)
        lastEnd = rawEnd
        lastRawEnd = rawEnd
      }
      fragCount++
      i = rawEnd
      if (end < rawEnd) break
    }

    if (fragCount > 0 && lastEnd > start) {
      tokens.push({
        start,
        end: lastEnd,
        rawEnd: lastRawEnd,
        raw: str.slice(start, lastEnd),
        unquoted,
        quoteKind: fragCount > 1 ? 'composite' : firstKind,
        bsCount: fragCount > 1 ? 0 : firstBs,
        quoteChar: fragCount > 1 ? '' : firstQuote,
      })
    } else if (i === start) {
      i++
    }
  }
  return tokens
}

function unquoteRedisScannedToken(tok) {
  if (typeof tok.unquoted === 'string') return tok.unquoted
  return unquoteRedisFragment(tok.raw, tok.quoteKind, tok.bsCount, tok.quoteChar)
}

/**
 * Fail-closed end of an ambiguous value: end of line, or an unescaped `"` that closes an enclosing
 * JSON string (followed by end, `}`, `]`, `,` or `:`). Linear: backslash parity is tracked forward.
 */
function scanAmbiguousValueBoundary(text, startIdx) {
  let i = startIdx
  let backslashRun = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\r' || ch === '\n') break
    if (ch === '"' && backslashRun % 2 === 0 && i > startIdx && /^(?:$|[}\],:\r\n])/.test(text.slice(i + 1, i + 2))) {
      break
    }
    backslashRun = ch === '\\' ? backslashRun + 1 : 0
    i++
  }
  return i
}

function isRedisTokenSeparator(rest, prevTok, nextTok) {
  return /^[ \t]+$/.test(rest.slice(prevTok.rawEnd ?? prevTok.end, nextTok.start))
}

/**
 * Linear value-span scanner for escape-agnostic Redis sweeps (`CONFIG SET` & `ACL SETUSER`).
 * Handles backslash-escaped quotes with nested escapes (`\"p1 \\\"p2\\\" p3\"`), plain quotes,
 * adjacent coalesced tails (`"my"Secret`), and bare tokens containing `\` or `'` (`my\secret123`),
 * while stopping cleanly before enclosing JSON string boundaries (`"}` / `\"}"`).
 */
function scanLooseRedisValueEnd(segment, startIdx, isTrailingPunctToWs) {
  const len = segment.length
  const checkTrailingPunct = isTrailingPunctToWs || createRedisTrailingPunctChecker(segment)
  let i = startIdx
  let consumed = false
  while (i < len) {
    const ch = segment[i]
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') break
    if (consumed) {
      if (ch === '"' && isJsonStructuralStringEnd(segment, i)) break
      if (isRedisEscapedOuterCloseAt(segment, i, len)) break
      if (checkTrailingPunct(i)) break
    }
    if (ch === '\\') {
      if (isRedisEscapedOuterCloseAt(segment, i, len)) break
      let bs = 0
      while (i + bs < len && segment[i + bs] === '\\') bs++
      const q = segment[i + bs]
      if (bs > 0 && bs % 2 === 1 && (q === '"' || q === "'")) {
        i = scanEscapedQuoteEnd(segment, i, bs, q)
        consumed = true
        continue
      }
      i += bs
      consumed = true
      continue
    }
    if (ch === '"' || ch === "'") {
      if (ch === '"' && isJsonStructuralStringEnd(segment, i)) break
      if (!consumed) {
        const qEnd = scanSqlQuotedLiteralEnd(segment, i, ch)
        i = qEnd > i ? qEnd : scanAmbiguousValueBoundary(segment, i)
        consumed = true
        continue
      }
      const qEnd = scanSqlQuotedLiteralEnd(segment, i, ch)
      if (qEnd > i) {
        i = qEnd
        continue
      }
      i++
      continue
    }
    i++
    consumed = true
  }
  return i
}

const LOOSE_KEY_WORD_RE = /[A-Za-z0-9_.-]+/g

/**
 * Escape-agnostic second pass for `key value` lists (Redis `CONFIG SET`): any sensitive key word that
 * starts a token (start, whitespace, quote or backslash before it) gets its following value redacted,
 * even if quote-aware tokenization merged it into a previous (ambiguously escaped) value. O(N).
 */
function redactLooseSensitiveKeyValues(segment, isSensitiveKey) {
  LOOSE_KEY_WORD_RE.lastIndex = 0
  const isTrailingPunctToWs = createRedisTrailingPunctChecker(segment)
  let out = ''
  let cursor = 0
  let match
  while ((match = LOOSE_KEY_WORD_RE.exec(segment)) !== null) {
    const keyStart = match.index
    const prev = keyStart > 0 ? segment[keyStart - 1] : ' '
    if (!/[\s"'\\]/.test(prev) || !isSensitiveKey(match[0])) continue
    let v = keyStart + match[0].length
    while (v < segment.length && (segment[v] === '\\' || segment[v] === '"' || segment[v] === "'")) v++
    const wsStart = v
    while (v < segment.length && (segment[v] === ' ' || segment[v] === '\t')) v++
    if (v === wsStart || v >= segment.length) continue
    let probe = v
    while (probe < segment.length && (segment[probe] === '\\' || segment[probe] === '"' || segment[probe] === "'")) probe++
    if (segment.startsWith('[REDACTED]', probe)) {
      LOOSE_KEY_WORD_RE.lastIndex = probe + 10
      continue
    }
    const end = scanLooseRedisValueEnd(segment, v, isTrailingPunctToWs)
    if (end <= v) continue
    out += segment.slice(cursor, v) + '[REDACTED]'
    cursor = end
    LOOSE_KEY_WORD_RE.lastIndex = end
  }
  return cursor === 0 ? segment : out + segment.slice(cursor)
}

/**
 * Escape-agnostic second pass for Redis `ACL SETUSER <user> <rules...>`: catches password/hash rules
 * (`>pass`, `<pass`, `#hash`, `!hash`) even when an earlier unterminated/mismatched quote merged them
 * into a preceding token. Skips the first (username) token so usernames are untouched. O(N).
 */
function redactLooseAclSecretTokens(rest) {
  const len = rest.length
  const isTrailingPunctToWs = createRedisTrailingPunctChecker(rest)
  let i = 0
  while (i < len && (rest[i] === ' ' || rest[i] === '\t')) i++
  // Skip the username token (first non-whitespace word).
  while (i < len && rest[i] !== ' ' && rest[i] !== '\t' && rest[i] !== '\r' && rest[i] !== '\n') i++
  let out = ''
  let cursor = 0
  while (i < len) {
    const ch = rest[i]
    if (ch === '\r' || ch === '\n') break
    const prev = i > 0 ? rest[i - 1] : ' '
    if ((ch === '>' || ch === '<' || ch === '#' || ch === '!') && /[\s"'\\]/.test(prev)) {
      const valStart = i + 1
      if (rest.startsWith('[REDACTED]', valStart)) {
        i = valStart + 10
        continue
      }
      let scanStart = valStart
      if (prev === '"' || prev === "'") {
        let bs = 0
        let p = i - 2
        while (p >= 0 && rest[p] === '\\') {
          bs++
          p--
        }
        const quoteStart = bs % 2 === 1 ? i - 1 - bs : i - 1
        if (quoteStart === 0 || /[\s,;(\[{:"'\\]/.test(rest[quoteStart - 1])) {
          scanStart = quoteStart
        }
      }
      const end = scanLooseRedisValueEnd(rest, scanStart, isTrailingPunctToWs)
      if (end > valStart) {
        out += rest.slice(cursor, valStart) + '[REDACTED]'
        cursor = end
        i = end
        continue
      }
    }
    i++
  }
  return cursor === 0 ? rest : out + rest.slice(cursor)
}

/**
 * Redacts the value of `head` (e.g. `AUTH2 `) from token `fromTok` to a fail-closed boundary when the
 * argument list cannot be split unambiguously (missing whitespace separator between arguments).
 */
function redactAmbiguousRedisArgs(head, rest, fromTok) {
  const end = scanAmbiguousValueBoundary(rest, fromTok.start)
  return head + rest.slice(0, fromTok.start) + '[REDACTED]' + rest.slice(end)
}

function scrubRedisAuthSegments(text) {
  // 1. AUTH2 <user> <pass>
  let out = text.replace(/\b(auth2[ \t]+)([^\r\n]*)/gi, (full, head, rest) => {
    const toks = tokenizeRedisSegment(rest)
    if (toks.length === 0) return full
    if (toks.length < 2 || !isRedisTokenSeparator(rest, toks[0], toks[1])) {
      if (toks[0].raw.startsWith('[REDACTED]')) return full
      return redactAmbiguousRedisArgs(head, rest, toks[0])
    }
    if (toks[1].raw.startsWith('[REDACTED]')) return full
    return head + rest.slice(0, toks[1].start) + '[REDACTED]' + rest.slice(toks[1].end)
  })
  // 2. AUTH <pass> | AUTH <user> <pass>
  out = out.replace(/(^|[:;\s(\['"`])(auth[ \t]+)([^\r\n]*)/gi, (full, pfx, head, rest) => {
    const toks = tokenizeRedisSegment(rest)
    if (toks.length === 0 || toks[0].raw.startsWith('[REDACTED]')) return full
    // `(AUTH secret) ok`: the closer of the enclosing `(`/`[` ends the argument list.
    const enclosingCloser = pfx === '(' ? ')' : pfx === '[' ? ']' : ''
    const argsClosed = enclosingCloser !== '' && rest[toks[0].end] === enclosingCloser
    if (!argsClosed && toks.length >= 2 && !isRedisTokenSeparator(rest, toks[0], toks[1])) {
      return pfx + redactAmbiguousRedisArgs(head, rest, toks[0])
    }
    const redactEnd = !argsClosed && toks.length >= 2 ? toks[1].end : toks[0].end
    return pfx + head + rest.slice(0, toks[0].start) + '[REDACTED]' + rest.slice(redactEnd)
  })
  return out
}

function scrubErrorTextForStorage(raw) {
  let out = scrubSensitiveText(raw, { stripOpaqueFragment: true })
  const redisSensitiveConfigParamRe =
    /^(?:requirepass|masterauth|tls-key-file-pass|(?:.+[-_])?(?:pass(?:word|phrase)?|secret|auth))$/i
  out = replaceSqlSecretAfterPrefix(
    out,
    /\bidentified\s+(?:with\s+(?:'(?:''|[^'])*'|`[^`]+`|[^\s;,()]+)\s+(?:by(?:\s+values)?|as)|via\s+(?:'(?:''|[^'])*'|`[^`]+`|[^\s;,()]+)\s+using|by(?:\s+values)?)\s+/gi
  )
  out = replaceSqlSecretAfterPrefix(out, SQL_SET_PASSWORD_PREFIX_RE)
  out = replaceSqlSecretAfterPrefix(out, SQL_PASSWORD_REPLACE_PREFIX_RE)
  out = replaceSqlSecretAfterPrefix(
    out,
    /\b(?:with|encrypted|unencrypted)\s+password(?:\s*=\s*|\s+)/gi
  )
  out = replaceSqlSecretAfterPrefix(out, SQL_ACCOUNT_PASSWORD_PREFIX_RE)
  out = scrubRedisAuthSegments(out)
    .replace(/\bconfig\s+set\b[^\r\n]*/gi, (segment) => {
      const headMatch = /^config\s+set[ \t]+/i.exec(segment)
      if (!headMatch) return segment
      const head = headMatch[0]
      const rest = segment.slice(head.length)
      const tokens = tokenizeRedisSegment(rest)
      const isSensitiveConfigKey = (word) => redisSensitiveConfigParamRe.test(word)
      if (tokens.length < 2) return head + redactLooseSensitiveKeyValues(rest, isSensitiveConfigKey)
      let rebuilt = ''
      let cursor = 0
      for (let idx = 0; idx + 1 < tokens.length; idx += 2) {
        const keyTok = tokens[idx]
        const valTok = tokens[idx + 1]
        const keyName = unquoteRedisScannedToken(keyTok).trim()
        if (redisSensitiveConfigParamRe.test(keyName) && !valTok.raw.startsWith('[REDACTED]')) {
          rebuilt += rest.slice(cursor, valTok.start) + '[REDACTED]'
          cursor = valTok.end
        }
      }
      rebuilt += rest.slice(cursor)
      return head + redactLooseSensitiveKeyValues(rebuilt, isSensitiveConfigKey)
    })
    .replace(/\bacl\s+setuser\b[^\r\n]*/gi, (segment) => {
      const headMatch = /^acl\s+setuser[ \t]+/i.exec(segment)
      if (!headMatch) return segment
      const head = headMatch[0]
      const rest = segment.slice(head.length)
      const tokens = tokenizeRedisSegment(rest)
      if (tokens.length < 2) return head + redactLooseAclSecretTokens(rest)
      let rebuilt = ''
      let cursor = 0
      for (let idx = 1; idx < tokens.length; idx++) {
        const tok = tokens[idx]
        const unq = unquoteRedisScannedToken(tok)
        if (
          unq.length > 0 &&
          (unq[0] === '>' || unq[0] === '<' || unq[0] === '#' || unq[0] === '!')
        ) {
          let replacement = `${unq[0]}[REDACTED]`
          if (tok.quoteKind === 'escaped') {
            const delim = '\\'.repeat(tok.bsCount) + tok.quoteChar
            replacement = `${delim}${unq[0]}[REDACTED]${delim}`
          } else if (tok.quoteKind === 'plain') {
            replacement = `${tok.quoteChar}${unq[0]}[REDACTED]${tok.quoteChar}`
          }
          rebuilt += rest.slice(cursor, tok.start) + replacement
          cursor = tok.end
        }
      }
      rebuilt += rest.slice(cursor)
      return head + redactLooseAclSecretTokens(rebuilt)
    })
  if (detectRedisCredentialCommand(out)) {
    return '[REDACTED]'
  }
  return out
}

const MAX_ERROR_SCRUB_DEPTH = 12

export function scrubErrorValueForStorage(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return scrubErrorTextForStorage(value)
  }
  if (!value || typeof value !== 'object') {
    return value
  }
  if (seen.has(value)) {
    return '[Circular]'
  }
  if (depth >= MAX_ERROR_SCRUB_DEPTH) {
    return '[MaxDepth]'
  }
  seen.add(value)
  try {
    if (Array.isArray(value)) {
      return value.map((item) => scrubErrorValueForStorage(item, depth + 1, seen))
    }
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      if (k === 'sqlPreview' && typeof v === 'string') {
        out[k] = scrubSqlPreviewForStorage(v)
      } else if (k === 'sql' && typeof v === 'string') {
        out[k] = containsSensitiveSqlText(v)
          ? ''
          : scrubSensitiveText(v, { stripOpaqueFragment: true })
      } else {
        out[k] = scrubErrorValueForStorage(v, depth + 1, seen)
      }
    }
    return out
  } finally {
    seen.delete(value)
  }
}

function sanitizeSqlResultNode(node) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node
  const copy = { ...node }
  if (typeof copy.sqlPreview === 'string') {
    copy.sqlPreview = scrubSqlPreviewForStorage(copy.sqlPreview)
  }
  if (typeof copy.sql === 'string') {
    copy.sql = containsSensitiveSqlText(copy.sql)
      ? ''
      : scrubSensitiveText(copy.sql, { stripOpaqueFragment: true })
  }
  if (copy.error !== undefined && copy.error !== null) {
    copy.error = scrubErrorValueForStorage(copy.error)
  }
  if (copy.errorMessage !== undefined && copy.errorMessage !== null) {
    copy.errorMessage = scrubErrorValueForStorage(copy.errorMessage)
  }
  if (copy.executionError !== undefined && copy.executionError !== null) {
    copy.executionError = scrubErrorValueForStorage(copy.executionError)
  }
  if ('rows' in copy) {
    copy.rows = []
  }
  if ('rawText' in copy) {
    delete copy.rawText
  }
  if ('explainPlan' in copy) {
    delete copy.explainPlan
  }
  return copy
}

export function sanitizeSqlResultForStorage(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return result
  const copy = sanitizeSqlResultNode(result)
  if (Array.isArray(copy.resultSets)) {
    copy.resultSets = copy.resultSets.map((rs) => sanitizeSqlResultNode(rs))
  }
  return copy
}

export function scrubConnectionNameForStorage(raw) {
  if (typeof raw !== 'string') return ''
  let out = scrubSensitiveText(raw, { stripOpaqueFragment: true })
  out = out.replace(
    /(^|[\s(\["'`])([^\s:/?#@"'`]*):([^\s/?#@"'`]+)@([A-Za-z0-9_.-]+|\[[0-9a-fA-F:]+\])/g,
    (full, lead, user, _pass, host) => {
      if (user.toLowerCase() === 'mailto') return full
      return user ? `${lead}${user}@${host}` : `${lead}@${host}`
    }
  )
  return out
}

const SAFE_EXPLAIN_PAREN_OPTION_RE =
  /^(?:VERBOSE|COSTS|SETTINGS|GENERIC_PLAN|BUFFERS|SERIALIZE|WAL|TIMING|SUMMARY|MEMORY)(?:\s+(?:TRUE|FALSE|ON|OFF|0|1))?$|^FORMAT\s+(?:TEXT|XML|JSON|YAML)$/i
const SAFE_ANALYZE_FALSE_OPTION_RE = /^ANALY[ZS]E\s+(?:FALSE|OFF|0)$/i

function splitTopLevelParenExplainOptions(groupContent) {
  const items = []
  let depth = 0
  let start = 0
  for (let i = 0; i < groupContent.length; i += 1) {
    const ch = groupContent[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      items.push(groupContent.slice(start, i))
      start = i + 1
    }
  }
  items.push(groupContent.slice(start))
  return items
}

/**
 * Fail-closed parser for parenthesized `EXPLAIN (...)` option lists:
 * treats `ANALYZE`/`ANALYSE` as non-executing ONLY when explicitly `FALSE`/`OFF`/`0`,
 * and fails closed (`true`) on any unknown/quoted option token (e.g. `"analyze"` -> `x`).
 */
export function hasFailClosedParenExplainAnalyzeOption(groupContent) {
  const items = splitTopLevelParenExplainOptions(String(groupContent ?? ''))
  for (const rawItem of items) {
    const item = rawItem.trim().replace(/\s+/g, ' ')
    if (!item) return true
    if (/^ANALY[ZS]E\b/i.test(item)) {
      if (!SAFE_ANALYZE_FALSE_OPTION_RE.test(item)) {
        return true
      }
      continue
    }
    if (!SAFE_EXPLAIN_PAREN_OPTION_RE.test(item)) {
      return true
    }
  }
  return false
}

function parseExplainAnalyzeAndMutating(rawText, dialect) {
  const clean = stripCommentsAndLiteralsDetailed(rawText, dialect, {
    preserveMysqlExecComments: true,
    literalPlaceholder: " '' ",
    identPlaceholder: ' x ',
  })
    .text.replace(/^[\s(]+/, '')
    .trim()
  let rest = clean.replace(/^EXPLAIN\b/i, '').trimStart()
  let hasAnalyze = false
  let hasWriteOption = false

  while (rest.length > 0) {
    if (rest.startsWith('(')) {
      let depth = 0
      let closeIdx = -1
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '(') depth++
        else if (rest[i] === ')') {
          depth--
          if (depth === 0) {
            closeIdx = i
            break
          }
        }
      }
      if (closeIdx < 0) {
        hasWriteOption = true
        break
      }
      const groupContent = rest.slice(1, closeIdx)
      if (hasFailClosedParenExplainAnalyzeOption(groupContent)) {
        hasAnalyze = true
      }
      if (/\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(groupContent)) {
        hasWriteOption = true
      }
      rest = rest.slice(closeIdx + 1).trimStart()
      continue
    }

    const analyzeOpt = /^ANALY[ZS]E\b/i.exec(rest)
    if (analyzeOpt) {
      hasAnalyze = true
      rest = rest.slice(analyzeOpt[0].length).trimStart()
      continue
    }

    const stdOpt =
      /^(?:VERBOSE|QUERY\s+PLAN|EXTENDED|PARTITIONS|DISTSQL|OPT|TYPES|VEC|AST|SYNTAX|PLAN|PIPELINE|ESTIMATE|TABLE\s+OVERRIDE|CURRENT\s+TRANSACTION|FOR\s+CONNECTION\s+\d+|FORMAT\s*=\s*(?:''|[A-Za-z0-9_]+)|FORMAT\s+(?:''|[A-Za-z0-9_]+))/i.exec(
        rest
      )
    if (stdOpt) {
      rest = rest.slice(stdOpt[0].length).trimStart()
      continue
    }

    const chSettingOpt = /^[A-Za-z_][A-Za-z0-9_]*\s*=\s*(?:''|[A-Za-z0-9_]+)\s*,?/i.exec(rest)
    if (chSettingOpt) {
      rest = rest.slice(chSettingOpt[0].length).trimStart()
      continue
    }
    break
  }

  const targetClean = rest.replace(/^[\s(]+/, '').trim()
  const verbMatch = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(targetClean)
  const verb = verbMatch ? verbMatch[1].toUpperCase() : ''
  const isMutating =
    hasWriteOption ||
    verb === 'DELETE' ||
    verb === 'UPDATE' ||
    verb === 'DROP' ||
    verb === 'TRUNCATE' ||
    verb === 'INSERT' ||
    verb === 'REPLACE' ||
    verb === 'MERGE' ||
    verb === 'ALTER' ||
    verb === 'CREATE' ||
    verb === 'WITH'

  return { hasAnalyze, isMutating }
}

function tokenizeStatementForSafety(sql, dialect) {
  const tokens = []
  const len = sql.length
  const rules = getDialectLexerRules(dialect)
  let depth = 0
  let execCommentDepth = 0
  let i = 0

  while (i < len) {
    const ch = sql[i]

    if (isDashLineCommentStart(sql, i, dialect)) {
      i = scanLineCommentEnd(sql, i, rules.lineCommentStopsAtCr)
      continue
    }

    if (rules.lineCommentSlash && ch === '/' && i + 1 < len && sql[i + 1] === '/') {
      i = scanLineCommentEnd(sql, i, rules.lineCommentStopsAtCr)
      continue
    }

    if (rules.lineCommentHash && ch === '#') {
      i = scanLineCommentEnd(sql, i - 1, rules.lineCommentStopsAtCr)
      continue
    }

    if (execCommentDepth > 0 && ch === '*' && i + 1 < len && sql[i + 1] === '/') {
      execCommentDepth--
      i += 2
      continue
    }

    if (ch === '/' && i + 1 < len && sql[i + 1] === '*') {
      const execLen = matchMysqlExecCommentPrefix(sql, i, dialect)
      if (execLen > 0) {
        execCommentDepth++
        i += execLen
        continue
      }
      i = scanBlockCommentEnd(sql, i, rules.nestedBlockComments)
      continue
    }

    if (isPostgresEscapeStringStart(sql, i, dialect)) {
      i = scanQuotedSegmentEnd(sql, i + 1, "'", true).end
      continue
    }

    const oracleQuote = scanOracleQuoteEnd(sql, i, dialect)
    if (oracleQuote) {
      i = oracleQuote.end
      continue
    }

    if (ch === "'") {
      i = scanQuotedSegmentEnd(sql, i, "'", rules.backslashEscapesSingleQuote).end
      continue
    }

    if (rules.dollarQuoting && ch === '$') {
      const tag = matchDollarQuoteTag(sql, i, rules.dollarQuotingMode === 'tagged')
      if (tag !== null) {
        const closeIdx = sql.indexOf(tag, i + tag.length)
        i = closeIdx >= 0 ? closeIdx + tag.length : len
        continue
      }
    }

    if (ch === '"' || (ch === '`' && rules.backtickIdentifiers)) {
      const allowBs = ch === '"' && rules.backslashEscapesDoubleQuote
      const seg = scanQuotedSegmentEnd(sql, i, ch, allowBs)
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end)
      const unescaped = ch === '`' ? raw.replace(/``/g, '`') : raw.replace(/""/g, '"')
      tokens.push({ text: unescaped, depth, kind: 'quoted' })
      i = seg.end
      continue
    }
    if (rules.bracketIdentifiers !== 'none' && ch === '[') {
      const allowDoubling = rules.bracketIdentifiers === 'doubling'
      const seg = scanBracketIdentEnd(sql, i, allowDoubling)
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end)
      const unescaped = allowDoubling ? raw.replace(/]]/g, ']') : raw
      tokens.push({ text: unescaped, depth, kind: 'quoted' })
      i = seg.end
      continue
    }

    if (ch === '(') {
      tokens.push({ text: ch, depth, kind: 'punct' })
      depth++
      i++
      continue
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1)
      tokens.push({ text: ch, depth, kind: 'punct' })
      i++
      continue
    }

    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && i + 1 < len && sql[i + 1] >= '0' && sql[i + 1] <= '9')
    ) {
      let j = i
      if (ch === '.') {
        j++
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
      } else {
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        if (j < len && sql[j] === '.') {
          j++
          while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        }
      }
      tokens.push({ text: sql.slice(i, j), depth, kind: 'number' })
      i = j
      continue
    }

    if (ch === '.') {
      tokens.push({ text: '.', depth, kind: 'punct' })
      i++
      continue
    }

    if (isIdentStartChar(sql.charCodeAt(i))) {
      let j = i + 1
      while (j < len && isIdentContChar(sql.charCodeAt(j))) {
        j++
      }
      tokens.push({ text: sql.slice(i, j), depth, kind: 'word' })
      i = j
      continue
    }

    i++
  }

  return tokens
}

const DROP_TARGET_MODIFIERS = new Set([
  'TEMPORARY',
  'IF',
  'EXISTS',
  'TABLE',
  'VIEW',
  'MATERIALIZED',
  'DATABASE',
  'SCHEMA',
  'FUNCTION',
  'PROCEDURE',
  'PROC',
  'TRIGGER',
  'SEQUENCE',
  'TYPE',
  'INDEX',
])

const CTE_MAIN_DML_KEYWORDS = new Set(['DELETE', 'UPDATE', 'DROP', 'TRUNCATE', 'MERGE'])
const NO_MODIFIERS = new Set()
const TRUNCATE_TARGET_MODIFIERS = new Set(['TABLE'])
const MERGE_TARGET_MODIFIERS = new Set(['INTO'])

function findTargetAtDepth(tokens, startIdx, targetDepth, modifiers) {
  for (let i = startIdx + 1; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.depth < targetDepth) break
    if (token.depth !== targetDepth || token.kind === 'punct') continue
    const upper = token.text.toUpperCase()
    if (token.kind === 'word' && modifiers.has(upper)) continue
    return token.text
  }
  return undefined
}

function unwrapExplainAnalyzeOffset(tokens, rawText, dialect) {
  const firstWord = tokens[0]?.kind === 'word' ? tokens[0].text.toUpperCase() : ''
  if (firstWord === 'ANALYZE' && dialect === 'mariadb' && tokens.length > 1) {
    let idx = 1
    if (tokens[idx]?.kind === 'word' && tokens[idx].text.toUpperCase() === 'FORMAT') {
      idx++
      // Note: '=' was skipped by safety tokenizer, so next token is format value (or skipped string)
      if (
        idx < tokens.length &&
        tokens[idx].kind === 'word' &&
        !CTE_MAIN_DML_KEYWORDS.has(tokens[idx].text.toUpperCase()) &&
        tokens[idx].text.toUpperCase() !== 'WITH'
      ) {
        idx++
      }
    }
    const nextUpper = tokens[idx]?.kind === 'word' ? tokens[idx].text.toUpperCase() : ''
    if (
      nextUpper === 'DELETE' ||
      nextUpper === 'UPDATE' ||
      nextUpper === 'DROP' ||
      nextUpper === 'TRUNCATE' ||
      nextUpper === 'MERGE' ||
      nextUpper === 'WITH'
    ) {
      return idx
    }
  }
  if (firstWord === 'EXPLAIN') {
    const { hasAnalyze, isMutating } = parseExplainAnalyzeAndMutating(rawText, dialect)
    if (hasAnalyze && isMutating) {
      for (let i = 1; i < tokens.length; i++) {
        if (tokens[i].depth !== 0 || tokens[i].kind !== 'word') continue
        const u = tokens[i].text.toUpperCase()
        if (u === 'WITH' || CTE_MAIN_DML_KEYWORDS.has(u)) {
          return i
        }
      }
    }
  }
  return 0
}

const SCOPE_WHERE_STOP_KEYWORDS = new Set([
  'SELECT',
  'DELETE',
  'UPDATE',
  'DROP',
  'TRUNCATE',
  'INSERT',
  'MERGE',
  'CREATE',
  'ALTER',
  'EXEC',
  'EXECUTE',
  'IF',
  'WHILE',
  'DECLARE',
])

const MSSQL_DML_EVENT_PREDECESSORS = new Set(['ON', 'AFTER', 'FOR', 'OF', 'GRANT', 'REVOKE', 'DENY', 'AS'])
const MSSQL_PERMISSION_STARTERS = new Set(['GRANT', 'REVOKE', 'DENY'])
const MSSQL_STANDALONE_DROP_OBJECTS = new Set([
  'TABLE',
  'DATABASE',
  'SCHEMA',
  'VIEW',
  'PROCEDURE',
  'PROC',
  'FUNCTION',
  'TRIGGER',
  'INDEX',
])

function isMssqlStandaloneDropIndex(tokens, dropIdx) {
  let j = dropIdx + 2
  if (
    tokens[j]?.depth === 0 &&
    tokens[j].kind === 'word' &&
    tokens[j].text.toUpperCase() === 'IF' &&
    tokens[j + 1]?.depth === 0 &&
    tokens[j + 1].kind === 'word' &&
    tokens[j + 1].text.toUpperCase() === 'EXISTS'
  ) {
    j += 2
  }
  if (!tokens[j] || tokens[j].depth !== 0 || tokens[j].kind === 'punct') {
    return false
  }
  let hasDotQualifier = false
  j++
  while (
    tokens[j]?.depth === 0 &&
    tokens[j].kind === 'punct' &&
    tokens[j].text === '.' &&
    tokens[j + 1]?.depth === 0 &&
    tokens[j + 1].kind !== 'punct'
  ) {
    hasDotQualifier = true
    j += 2
  }
  if (hasDotQualifier) {
    return true
  }
  return (
    tokens[j]?.depth === 0 &&
    tokens[j].kind === 'word' &&
    tokens[j].text.toUpperCase() === 'ON'
  )
}

const ORACLE_PLSQL_CHUNK_RE =
  /^(?:DECLARE\b|BEGIN\b|CREATE\s+(?:OR\s+REPLACE\s+)?(?:EDITIONABLE\s+|NONEDITIONABLE\s+)?(?:PROCEDURE|FUNCTION|TRIGGER|PACKAGE(?:\s+BODY)?|TYPE(?:\s+BODY)?)\b)/i

function isPrecededByDot(tokens, idx) {
  return idx > 0 && tokens[idx - 1].kind === 'punct' && tokens[idx - 1].text === '.'
}

function inspectScopeForDangerousDml(tokens, startIdx, scopeDepth, stmtIdx, preview, findings) {
  const mainToken = tokens[startIdx]
  if (!mainToken || mainToken.kind !== 'word') return
  const mainWord = mainToken.text.toUpperCase()

  let hasWhereAtScope = false
  let caseDepth = 0
  for (let i = startIdx + 1; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.depth < scopeDepth) break
    if (t.depth !== scopeDepth || t.kind !== 'word') continue
    if (isPrecededByDot(tokens, i)) continue
    const u = t.text.toUpperCase()
    if (u === 'CASE') {
      caseDepth++
      continue
    }
    if (u === 'END') {
      if (caseDepth > 0) {
        caseDepth--
        continue
      }
      break
    }
    if (u === 'ELSE') {
      if (caseDepth === 0) break
      continue
    }
    if (u === 'WHERE' && caseDepth === 0) {
      hasWhereAtScope = true
      break
    }
    if (caseDepth === 0 && SCOPE_WHERE_STOP_KEYWORDS.has(u)) {
      break
    }
  }

  if (mainWord === 'DELETE') {
    if (!hasWhereAtScope) {
      let target
      for (let i = startIdx + 1; i < tokens.length; i++) {
        const t = tokens[i]
        if (t.depth < scopeDepth) break
        if (t.depth !== scopeDepth || t.kind !== 'word') continue
        if (isPrecededByDot(tokens, i)) continue
        const u = t.text.toUpperCase()
        if (SCOPE_WHERE_STOP_KEYWORDS.has(u) || u === 'END' || u === 'ELSE') break
        if (u === 'FROM') {
          if (
            i + 1 < tokens.length &&
            tokens[i + 1].depth === scopeDepth &&
            tokens[i + 1].kind !== 'punct'
          ) {
            target = tokens[i + 1].text
          }
          break
        }
      }
      if (!target) {
        target = findTargetAtDepth(tokens, startIdx, scopeDepth, NO_MODIFIERS)
      }
      findings.push(
        createSafetyFinding(
          'delete_without_where',
          stmtIdx,
          preview,
          target,
          target ? 'shared.safety.deleteNoWhereTarget' : 'shared.safety.deleteNoWhere',
          target ? { target } : undefined
        )
      )
    }
    return
  }

  if (mainWord === 'UPDATE') {
    if (!hasWhereAtScope) {
      const target = findTargetAtDepth(tokens, startIdx, scopeDepth, NO_MODIFIERS)
      findings.push(
        createSafetyFinding(
          'update_without_where',
          stmtIdx,
          preview,
          target,
          target ? 'shared.safety.updateNoWhereTarget' : 'shared.safety.updateNoWhere',
          target ? { target } : undefined
        )
      )
    }
    return
  }

  if (mainWord === 'DROP') {
    const target = findTargetAtDepth(tokens, startIdx, scopeDepth, DROP_TARGET_MODIFIERS)
    findings.push(
      createSafetyFinding(
        'drop',
        stmtIdx,
        preview,
        target,
        target ? 'shared.safety.dropTarget' : 'shared.safety.dropNoTarget',
        target ? { target } : undefined
      )
    )
    return
  }

  if (mainWord === 'TRUNCATE') {
    const target = findTargetAtDepth(tokens, startIdx, scopeDepth, TRUNCATE_TARGET_MODIFIERS)
    findings.push(
      createSafetyFinding(
        'truncate',
        stmtIdx,
        preview,
        target,
        target ? 'shared.safety.truncateTarget' : 'shared.safety.truncateNoTarget',
        target ? { target } : undefined
      )
    )
    return
  }

  if (mainWord === 'MERGE') {
    const target = findTargetAtDepth(tokens, startIdx, scopeDepth, MERGE_TARGET_MODIFIERS)
    let hasDeleteBranch = false
    for (let i = startIdx + 1; i < tokens.length; i++) {
      const tok = tokens[i]
      if (tok.depth < scopeDepth) break
      if (tok.depth !== scopeDepth || tok.kind !== 'word') continue
      if (isPrecededByDot(tokens, i)) continue
      const u = tok.text.toUpperCase()
      if (u === 'DELETE') {
        hasDeleteBranch = true
        break
      }
    }
    if (hasDeleteBranch) {
      findings.push(
        createSafetyFinding(
          'delete_without_where',
          stmtIdx,
          preview,
          target,
          target ? 'shared.safety.mergeDeleteTarget' : 'shared.safety.mergeDelete',
          target ? { target } : undefined
        )
      )
    }
  }
}

function isRedisDangerousCommand(sql) {
  for (const line of sql.split(/\r?\n/)) {
    const args = tokenizeRedisCommandLine(line)
    if (args.length === 0) continue
    const cmd = args[0].toUpperCase()
    if (cmd === 'FLUSHALL' || cmd === 'FLUSHDB') {
      return true
    }
  }
  return false
}

function decodeJsEscapes(raw) {
  let out = ''
  let i = 0
  while (i < raw.length) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1]
      if (next === 'u') {
        if (raw[i + 2] === '{') {
          const closeBrace = raw.indexOf('}', i + 3)
          const hex = closeBrace > i + 3 ? raw.slice(i + 3, closeBrace) : ''
          if (/^[0-9a-fA-F]{1,6}$/.test(hex)) {
            const cp = parseInt(hex, 16)
            if (cp <= 0x10ffff) {
              out += String.fromCodePoint(cp)
              i = closeBrace + 1
              continue
            }
          }
        } else if (i + 5 < raw.length && /^[0-9a-fA-F]{4}$/.test(raw.slice(i + 2, i + 6))) {
          out += String.fromCharCode(parseInt(raw.slice(i + 2, i + 6), 16))
          i += 6
          continue
        }
      } else if (next === 'x' && i + 3 < raw.length && /^[0-9a-fA-F]{2}$/.test(raw.slice(i + 2, i + 4))) {
        out += String.fromCharCode(parseInt(raw.slice(i + 2, i + 4), 16))
        i += 4
        continue
      } else if (next === 'n') {
        out += '\n'
        i += 2
        continue
      } else if (next === 'r') {
        out += '\r'
        i += 2
        continue
      } else if (next === 't') {
        out += '\t'
        i += 2
        continue
      }
      out += next
      i += 2
      continue
    }
    out += raw[i]
    i++
  }
  return out
}

function tokenizeMongoScript(script) {
  const tokens = []
  let i = 0
  let prevKind = 'start'
  const len = script.length

  while (i < len) {
    const ch = script[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    // Honor leading `-- ` SQL-style comment lines (when at line start and followed by space/EOL),
    // while NEVER treating JS postfix/prefix `--` decrement (`n--; db.users.drop()`) as a comment!
    if (ch === '-' && i + 1 < len && script[i + 1] === '-') {
      let ls = i - 1
      while (ls >= 0 && (script[ls] === ' ' || script[ls] === '\t')) ls--
      const atLineStart = ls < 0 || script[ls] === '\n' || script[ls] === '\r'
      const afterCh = script[i + 2]
      if (atLineStart && (afterCh === undefined || afterCh === ' ' || afterCh === '\t' || afterCh === '\r' || afterCh === '\n')) {
        const nl = script.indexOf('\n', i + 2)
        i = nl < 0 ? len : nl + 1
        continue
      }
    }
    // Handle JS Unicode-escaped identifier starts (e.g. `\u0064rop`)
    if (ch === '\\' && i + 1 < len && script[i + 1] === 'u') {
      let j = i
      while (j < len && (/[A-Za-z0-9_$]/.test(script[j]) || (script[j] === '\\' && script[j + 1] === 'u'))) {
        if (script[j] === '\\' && script[j + 1] === 'u') {
          if (script[j + 2] === '{') {
            const cb = script.indexOf('}', j + 3)
            j = cb > j + 3 ? cb + 1 : j + 2
          } else {
            j += 6
          }
        } else {
          j++
        }
      }
      const raw = script.slice(i, j)
      tokens.push({ kind: 'ident', text: decodeJsEscapes(raw), start: i, end: j })
      prevKind = 'ident'
      i = j
      continue
    }

    const tok = advanceMongoJsToken(script, i, prevKind)
    if (tok.kind === 'ws' || tok.kind === 'comment') {
      i = tok.end
      continue
    }
    if (tok.kind === 'string') {
      const q = script[i]
      const closed = tok.end > i + 1 && script[tok.end - 1] === q
      const rawInner = closed ? script.slice(i + 1, tok.end - 1) : script.slice(i + 1, tok.end)
      tokens.push({
        kind: 'string',
        text: tok.text,
        value: decodeJsEscapes(rawInner),
        closed,
        start: i,
        end: tok.end,
      })
    } else if (tok.kind === 'ident') {
      // Check if ident continues with `\uXXXX`
      let end = tok.end
      while (end < len && script[end] === '\\' && script[end + 1] === 'u') {
        if (script[end + 2] === '{') {
          const cb = script.indexOf('}', end + 3)
          end = cb > end + 3 ? cb + 1 : end + 2
        } else {
          end += 6
        }
        while (end < len && /[A-Za-z0-9_$]/.test(script[end])) end++
      }
      const raw = script.slice(i, end)
      tokens.push({ kind: 'ident', text: decodeJsEscapes(raw), start: i, end })
      prevKind = tok.nextPrevKind
      i = end
      continue
    } else if (tok.kind === 'regex') {
      tokens.push({ kind: 'regex', text: tok.text, start: i, end: tok.end })
    } else if (tok.kind === 'number') {
      tokens.push({ kind: 'number', text: tok.text, start: i, end: tok.end })
    } else {
      tokens.push({ kind: 'punct', text: tok.text, start: i, end: tok.end })
    }
    prevKind = tok.nextPrevKind
    i = tok.end
  }
  return tokens
}

function splitMongoTokensIntoStatements(tokens, source) {
  const groups = []
  let cur = []
  let brace = 0
  let paren = 0
  let bracket = 0
  for (const tok of tokens) {
    if (tok.kind === 'punct') {
      if (tok.text === '{') brace++
      else if (tok.text === '}') brace = Math.max(0, brace - 1)
      else if (tok.text === '(') paren++
      else if (tok.text === ')') paren = Math.max(0, paren - 1)
      else if (tok.text === '[') bracket++
      else if (tok.text === ']') bracket = Math.max(0, bracket - 1)
      else if (tok.text === ';' && brace === 0 && paren === 0 && bracket === 0) {
        if (cur.length > 0) {
          groups.push({
            tokens: cur,
            raw: source.slice(cur[0].start, cur[cur.length - 1].end),
          })
          cur = []
        }
        continue
      }
    }
    cur.push(tok)
  }
  if (cur.length > 0) {
    groups.push({
      tokens: cur,
      raw: source.slice(cur[0].start, cur[cur.length - 1].end),
    })
  }
  return groups
}

function isEmptyJsonObject(val) {
  return (
    val !== null &&
    typeof val === 'object' &&
    !Array.isArray(val) &&
    Object.keys(val).length === 0
  )
}

function inspectMongoJsonCommand(raw, stmtIdx, preview, findings) {
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return false
  }
  const obj = parsed
  if (typeof obj.drop === 'string' && obj.drop.trim()) {
    const dropTarget = obj.drop.trim()
    findings.push(
      createSafetyFinding(
        'drop',
        stmtIdx,
        preview,
        dropTarget,
        'shared.safety.mongoDropCollectionCmd',
        { target: dropTarget }
      )
    )
  }
  if (Object.prototype.hasOwnProperty.call(obj, 'dropDatabase')) {
    findings.push(
      createSafetyFinding(
        'drop',
        stmtIdx,
        preview,
        'database',
        'shared.safety.mongoDropDbCmd'
      )
    )
  }
  if (typeof obj.delete === 'string' && Array.isArray(obj.deletes)) {
    const hasEmptyFilter = obj.deletes.some((entry) => entry && isEmptyJsonObject(entry.q))
    if (hasEmptyFilter) {
      findings.push(
        createSafetyFinding(
          'delete_without_where',
          stmtIdx,
          preview,
          obj.delete,
          'shared.safety.mongoDeleteEmptyFilter',
          { target: obj.delete }
        )
      )
    }
  }
  if (typeof obj.update === 'string' && Array.isArray(obj.updates)) {
    const hasEmptyFilter = obj.updates.some((entry) => entry && isEmptyJsonObject(entry.q))
    if (hasEmptyFilter) {
      findings.push(
        createSafetyFinding(
          'update_without_where',
          stmtIdx,
          preview,
          obj.update,
          'shared.safety.mongoUpdateEmptyFilter',
          { target: obj.update }
        )
      )
    }
  }
  return true
}

function isEmptyFilterArgTokens(argTokens) {
  if (argTokens.length === 0) return true
  return (
    argTokens.length === 2 &&
    argTokens[0].kind === 'punct' &&
    argTokens[0].text === '{' &&
    argTokens[1].kind === 'punct' &&
    argTokens[1].text === '}'
  )
}

function resolveShellTargetName(tokens, memberIdx) {
  if (memberIdx <= 0) return undefined
  const prev = tokens[memberIdx - 1]
  if (prev.kind === 'ident') {
    const parts = [prev.text]
    let cursor = memberIdx - 1
    while (
      cursor >= 2 &&
      tokens[cursor - 1].kind === 'punct' &&
      tokens[cursor - 1].text === '.' &&
      tokens[cursor - 2].kind === 'ident'
    ) {
      const ident = tokens[cursor - 2].text
      if (ident === 'db') break
      parts.unshift(ident)
      cursor -= 2
    }
    return parts.join('.')
  }
  // Handle db["users"].drop() or db['users']["drop"]()
  if (
    prev.kind === 'punct' &&
    prev.text === ']' &&
    memberIdx >= 3 &&
    tokens[memberIdx - 2].kind === 'string' &&
    tokens[memberIdx - 3].kind === 'punct' &&
    tokens[memberIdx - 3].text === '['
  ) {
    return tokens[memberIdx - 2].value
  }
  // Handle db.getCollection("orders").drop() or db.getCollection('orders')
  if (
    prev.kind === 'punct' &&
    prev.text === ')' &&
    memberIdx >= 4 &&
    tokens[memberIdx - 2].kind === 'string' &&
    tokens[memberIdx - 3].kind === 'punct' &&
    tokens[memberIdx - 3].text === '(' &&
    tokens[memberIdx - 4].kind === 'ident' &&
    tokens[memberIdx - 4].text === 'getCollection'
  ) {
    return tokens[memberIdx - 2].value
  }
  return undefined
}

function parseMongoObjectTopLevelProps(objTokens) {
  if (
    !Array.isArray(objTokens) ||
    objTokens.length < 2 ||
    objTokens[0].kind !== 'punct' ||
    objTokens[0].text !== '{' ||
    objTokens[objTokens.length - 1].kind !== 'punct' ||
    objTokens[objTokens.length - 1].text !== '}'
  ) {
    return null
  }
  const props = new Map()
  let i = 1
  const end = objTokens.length - 1
  while (i < end) {
    const keyTok = objTokens[i]
    if (keyTok.kind === 'punct' && keyTok.text === ',') {
      i++
      continue
    }
    if (keyTok.kind !== 'ident' && keyTok.kind !== 'string') break
    const keyName = keyTok.kind === 'string' ? keyTok.value : keyTok.text
    if (i + 1 >= end || objTokens[i + 1].kind !== 'punct' || objTokens[i + 1].text !== ':') {
      break
    }
    const valStart = i + 2
    let j = valStart
    let brace = 0
    let bracket = 0
    let paren = 0
    while (j < end) {
      const t = objTokens[j]
      if (t.kind === 'punct') {
        if (t.text === '{') brace++
        else if (t.text === '}') brace = Math.max(0, brace - 1)
        else if (t.text === '[') bracket++
        else if (t.text === ']') bracket = Math.max(0, bracket - 1)
        else if (t.text === '(') paren++
        else if (t.text === ')') paren = Math.max(0, paren - 1)
        else if (t.text === ',' && brace === 0 && bracket === 0 && paren === 0) {
          break
        }
      }
      j++
    }
    props.set(keyName, objTokens.slice(valStart, j))
    i = j < end && objTokens[j].kind === 'punct' && objTokens[j].text === ',' ? j + 1 : j
  }
  return props
}

function splitMongoArrayTopLevelElements(arrTokens) {
  if (
    !Array.isArray(arrTokens) ||
    arrTokens.length < 2 ||
    arrTokens[0].kind !== 'punct' ||
    arrTokens[0].text !== '[' ||
    arrTokens[arrTokens.length - 1].kind !== 'punct' ||
    arrTokens[arrTokens.length - 1].text !== ']'
  ) {
    return []
  }
  const elements = []
  let cur = []
  let brace = 0
  let bracket = 0
  let paren = 0
  for (let i = 1; i < arrTokens.length - 1; i++) {
    const t = arrTokens[i]
    if (t.kind === 'punct') {
      if (t.text === '{') brace++
      else if (t.text === '}') brace = Math.max(0, brace - 1)
      else if (t.text === '[') bracket++
      else if (t.text === ']') bracket = Math.max(0, bracket - 1)
      else if (t.text === '(') paren++
      else if (t.text === ')') paren = Math.max(0, paren - 1)
      else if (t.text === ',' && brace === 0 && bracket === 0 && paren === 0) {
        if (cur.length > 0) {
          elements.push(cur)
          cur = []
        }
        continue
      }
    }
    cur.push(t)
  }
  if (cur.length > 0) elements.push(cur)
  return elements
}

function readSingleMongoStringValue(valTokens) {
  if (
    Array.isArray(valTokens) &&
    valTokens.length === 1 &&
    valTokens[0].kind === 'string' &&
    typeof valTokens[0].value === 'string'
  ) {
    return valTokens[0].value.trim()
  }
  return ''
}

function inspectMongoCommandObjectTokens(argTokens, stmtIdx, preview, findings) {
  const props = parseMongoObjectTopLevelProps(argTokens)
  if (!props) return false
  const dropTarget = readSingleMongoStringValue(props.get('drop'))
  if (dropTarget) {
    findings.push(
      createSafetyFinding(
        'drop',
        stmtIdx,
        preview,
        dropTarget,
        'shared.safety.mongoDropCollectionCmd',
        { target: dropTarget }
      )
    )
  }
  if (props.has('dropDatabase')) {
    findings.push(
      createSafetyFinding(
        'drop',
        stmtIdx,
        preview,
        'database',
        'shared.safety.mongoDropDbCmd'
      )
    )
  }
  const deleteTarget = readSingleMongoStringValue(props.get('delete'))
  const deletesArr = props.get('deletes')
  if (deleteTarget && deletesArr) {
    const hasEmptyFilter = splitMongoArrayTopLevelElements(deletesArr).some((elTokens) => {
      const entryProps = parseMongoObjectTopLevelProps(elTokens)
      if (!entryProps || !entryProps.has('q')) return false
      return isEmptyFilterArgTokens(entryProps.get('q'))
    })
    if (hasEmptyFilter) {
      findings.push(
        createSafetyFinding(
          'delete_without_where',
          stmtIdx,
          preview,
          deleteTarget,
          'shared.safety.mongoDeleteEmptyFilter',
          { target: deleteTarget }
        )
      )
    }
  }
  const updateTarget = readSingleMongoStringValue(props.get('update'))
  const updatesArr = props.get('updates')
  if (updateTarget && updatesArr) {
    const hasEmptyFilter = splitMongoArrayTopLevelElements(updatesArr).some((elTokens) => {
      const entryProps = parseMongoObjectTopLevelProps(elTokens)
      if (!entryProps || !entryProps.has('q')) return false
      return isEmptyFilterArgTokens(entryProps.get('q'))
    })
    if (hasEmptyFilter) {
      findings.push(
        createSafetyFinding(
          'update_without_where',
          stmtIdx,
          preview,
          updateTarget,
          'shared.safety.mongoUpdateEmptyFilter',
          { target: updateTarget }
        )
      )
    }
  }
  return true
}

function readCallArgTokensList(tokens, openParenIdx) {
  const args = []
  let current = []
  let parenDepth = 1
  let braceDepth = 0
  let bracketDepth = 0
  let closed = false
  for (let i = openParenIdx + 1; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.kind === 'punct') {
      if (t.text === '(') parenDepth++
      else if (t.text === ')') {
        parenDepth--
        if (parenDepth === 0) {
          closed = true
          break
        }
      } else if (t.text === '{') braceDepth++
      else if (t.text === '}') braceDepth = Math.max(0, braceDepth - 1)
      else if (t.text === '[') bracketDepth++
      else if (t.text === ']') bracketDepth = Math.max(0, bracketDepth - 1)
      else if (t.text === ',' && parenDepth === 1 && braceDepth === 0 && bracketDepth === 0) {
        args.push(current)
        current = []
        continue
      }
    }
    current.push(t)
  }
  if (current.length > 0 || args.length > 0) {
    args.push(current)
  }
  return { args, closed }
}

function hasMongoAggregateWriteStageTokens(argTokens) {
  for (let i = 0; i + 1 < argTokens.length; i++) {
    const tok = argTokens[i]
    const next = argTokens[i + 1]
    if (next.kind !== 'punct' || next.text !== ':') continue
    const key = tok.kind === 'string' ? tok.value : tok.kind === 'ident' ? tok.text : ''
    if (key === '$out' || key === '$merge') {
      return key
    }
  }
  return null
}

function analyzeDangerousMongo(sql) {
  const tokens = tokenizeMongoScript(sql)
  const stmts = splitMongoTokensIntoStatements(tokens, sql)
  const findings = []

  for (let stmtIdx = 0; stmtIdx < stmts.length; stmtIdx++) {
    const stmt = stmts[stmtIdx]
    const preview = stmt.raw.replace(/\s+/g, ' ').slice(0, 80)
    const stmtTokens = stmt.tokens

    if (
      stmtTokens.length >= 2 &&
      stmtTokens[0].kind === 'punct' &&
      stmtTokens[0].text === '{' &&
      stmtTokens[stmtTokens.length - 1].kind === 'punct' &&
      stmtTokens[stmtTokens.length - 1].text === '}'
    ) {
      if (inspectMongoJsonCommand(stmt.raw, stmtIdx, preview, findings)) {
        continue
      }
      inspectMongoCommandObjectTokens(stmtTokens, stmtIdx, preview, findings)
      continue
    }

    for (let i = 0; i + 2 < stmtTokens.length; i++) {
      let method = ''
      let openParenIdx = -1
      const memberIdx = i

      if (
        stmtTokens[i].kind === 'punct' &&
        stmtTokens[i].text === '.' &&
        stmtTokens[i + 1].kind === 'ident' &&
        stmtTokens[i + 2].kind === 'punct' &&
        stmtTokens[i + 2].text === '('
      ) {
        method = stmtTokens[i + 1].text
        openParenIdx = i + 2
      } else if (
        i + 3 < stmtTokens.length &&
        stmtTokens[i].kind === 'punct' &&
        stmtTokens[i].text === '[' &&
        stmtTokens[i + 1].kind === 'string' &&
        stmtTokens[i + 2].kind === 'punct' &&
        stmtTokens[i + 2].text === ']' &&
        stmtTokens[i + 3].kind === 'punct' &&
        stmtTokens[i + 3].text === '('
      ) {
        method = stmtTokens[i + 1].value
        openParenIdx = i + 3
      } else {
        continue
      }

      const target = resolveShellTargetName(stmtTokens, memberIdx)
      const { args } = readCallArgTokensList(stmtTokens, openParenIdx)
      const firstArg = args[0] || []

      if (method === 'drop') {
        findings.push(
          createSafetyFinding(
            'drop',
            stmtIdx,
            preview,
            target,
            target ? 'shared.safety.mongoShellDropTarget' : 'shared.safety.mongoShellDrop',
            target ? { target } : undefined
          )
        )
      } else if (method === 'dropDatabase') {
        findings.push(
          createSafetyFinding(
            'drop',
            stmtIdx,
            preview,
            'database',
            'shared.safety.mongoShellDropDb'
          )
        )
      } else if (
        method === 'deleteMany' ||
        method === 'remove' ||
        method === 'deleteOne' ||
        method === 'findOneAndDelete' ||
        method === 'findOneAndRemove'
      ) {
        if (isEmptyFilterArgTokens(firstArg)) {
          findings.push(
            createSafetyFinding(
              'delete_without_where',
              stmtIdx,
              preview,
              target,
              target
                ? 'shared.safety.mongoMethodDeleteTarget'
                : 'shared.safety.mongoMethodDelete',
              target ? { method, target } : { method }
            )
          )
        }
      } else if (method === 'updateMany' || method === 'replaceOne') {
        if (isEmptyFilterArgTokens(firstArg)) {
          findings.push(
            createSafetyFinding(
              'update_without_where',
              stmtIdx,
              preview,
              target,
              target
                ? 'shared.safety.mongoMethodUpdateTarget'
                : 'shared.safety.mongoMethodUpdate',
              target ? { method, target } : { method }
            )
          )
        }
      } else if (method === 'update') {
        const thirdArg = args[2]
        const optsProps = thirdArg ? parseMongoObjectTopLevelProps(thirdArg) : null
        const multiVal = optsProps?.get('multi')
        const isMultiTrue =
          Array.isArray(multiVal) &&
          multiVal.length === 1 &&
          multiVal[0].kind === 'ident' &&
          multiVal[0].text === 'true'
        if (isMultiTrue && isEmptyFilterArgTokens(firstArg)) {
          findings.push(
            createSafetyFinding(
              'update_without_where',
              stmtIdx,
              preview,
              target,
              target
                ? 'shared.safety.mongoUpdateMultiTarget'
                : 'shared.safety.mongoUpdateMulti',
              target ? { target } : undefined
            )
          )
        }
      } else if (method === 'aggregate') {
        const stage = hasMongoAggregateWriteStageTokens(firstArg)
        if (stage) {
          findings.push(
            createSafetyFinding(
              stage === '$out' ? 'truncate' : 'update_without_where',
              stmtIdx,
              preview,
              target,
              target ? 'shared.safety.mongoAggregateTarget' : 'shared.safety.mongoAggregate',
              target ? { stage, target } : { stage }
            )
          )
        }
      } else if (method === 'bulkWrite') {
        for (const opTokens of splitMongoArrayTopLevelElements(firstArg)) {
          const opProps = parseMongoObjectTopLevelProps(opTokens)
          if (!opProps) continue
          for (const delKey of ['deleteMany', 'deleteOne']) {
            const spec = opProps.get(delKey)
            const specProps = spec ? parseMongoObjectTopLevelProps(spec) : null
            if (specProps && specProps.has('filter') && isEmptyFilterArgTokens(specProps.get('filter'))) {
              findings.push(
                createSafetyFinding(
                  'delete_without_where',
                  stmtIdx,
                  preview,
                  target,
                  target
                    ? 'shared.safety.mongoBulkDeleteTarget'
                    : 'shared.safety.mongoBulkDelete',
                  target ? { op: delKey, target } : { op: delKey }
                )
              )
            }
          }
          for (const updKey of ['updateMany', 'updateOne', 'replaceOne']) {
            const spec = opProps.get(updKey)
            const specProps = spec ? parseMongoObjectTopLevelProps(spec) : null
            if (specProps && specProps.has('filter') && isEmptyFilterArgTokens(specProps.get('filter'))) {
              findings.push(
                createSafetyFinding(
                  'update_without_where',
                  stmtIdx,
                  preview,
                  target,
                  target
                    ? 'shared.safety.mongoBulkUpdateTarget'
                    : 'shared.safety.mongoBulkUpdate',
                  target ? { op: updKey, target } : { op: updKey }
                )
              )
            }
          }
        }
      } else if (method === 'runCommand' || method === 'adminCommand') {
        inspectMongoCommandObjectTokens(firstArg, stmtIdx, preview, findings)
      }
    }
  }

  return findings
}

function splitOraclePlSqlInternalStatements(chunk) {
  const parts = []
  const len = chunk.length
  let segStart = 0
  let parenDepth = 0
  let i = 0
  while (i < len) {
    const ch = chunk[i]
    if (ch === '-' && i + 1 < len && chunk[i + 1] === '-') {
      i = scanLineCommentEnd(chunk, i, true)
      continue
    }
    if (ch === '/' && i + 1 < len && chunk[i + 1] === '*') {
      i = scanBlockCommentEnd(chunk, i, false)
      continue
    }
    const oracleQuote = scanOracleQuoteEnd(chunk, i, 'oracle')
    if (oracleQuote) {
      i = oracleQuote.end
      continue
    }
    if (ch === "'" || ch === '"') {
      i = scanQuotedSegmentEnd(chunk, i, ch, false).end
      continue
    }
    if (ch === '(') {
      parenDepth++
      i++
      continue
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1)
      i++
      continue
    }
    if (ch === ';' && parenDepth === 0) {
      const piece = chunk.slice(segStart, i).trim()
      if (piece) parts.push(piece)
      i++
      segStart = i
      continue
    }
    i++
  }
  const tail = chunk.slice(segStart).trim()
  if (tail) parts.push(tail)
  return parts
}

function stripOraclePlSqlStatementPrefix(tokens, startIdx) {
  let idx = startIdx
  while (idx < tokens.length) {
    const tok = tokens[idx]
    if (!tok || tok.depth !== 0 || tok.kind !== 'word') break
    const u = tok.text.toUpperCase()
    if (u === 'BEGIN' || u === 'ELSE' || u === 'LOOP') {
      idx++
      continue
    }
    if (u === 'DECLARE' || u === 'CREATE') {
      let beginIdx = -1
      for (let j = idx + 1; j < tokens.length; j++) {
        if (
          tokens[j].depth === 0 &&
          tokens[j].kind === 'word' &&
          tokens[j].text.toUpperCase() === 'BEGIN'
        ) {
          beginIdx = j
          break
        }
      }
      if (beginIdx >= 0) {
        idx = beginIdx + 1
        continue
      }
      break
    }
    if (u === 'IF' || u === 'ELSIF' || u === 'EXCEPTION' || u === 'WHEN') {
      let thenIdx = -1
      for (let j = idx + 1; j < tokens.length; j++) {
        if (
          tokens[j].depth === 0 &&
          tokens[j].kind === 'word' &&
          tokens[j].text.toUpperCase() === 'THEN'
        ) {
          thenIdx = j
          break
        }
      }
      if (thenIdx >= 0) {
        idx = thenIdx + 1
        continue
      }
      break
    }
    if (u === 'FOR' || u === 'WHILE') {
      let loopIdx = -1
      for (let j = idx + 1; j < tokens.length; j++) {
        if (
          tokens[j].depth === 0 &&
          tokens[j].kind === 'word' &&
          tokens[j].text.toUpperCase() === 'LOOP'
        ) {
          loopIdx = j
          break
        }
      }
      if (loopIdx >= 0) {
        idx = loopIdx + 1
        continue
      }
      break
    }
    break
  }
  return idx
}

function findMssqlTriggerHeaderEnd(tokens, baseOffset, firstWord) {
  if (firstWord !== 'CREATE' && firstWord !== 'ALTER') return -1
  let isTrigger = false
  for (let i = baseOffset + 1; i < Math.min(tokens.length, baseOffset + 5); i++) {
    if (tokens[i].depth === 0 && tokens[i].kind === 'word') {
      const u = tokens[i].text.toUpperCase()
      if (u === 'TRIGGER') {
        isTrigger = true
        break
      }
      if (u !== 'OR' && u !== 'ALTER') break
    }
  }
  if (!isTrigger) return -1
  for (let i = baseOffset + 2; i < tokens.length; i++) {
    if (tokens[i].depth === 0 && tokens[i].kind === 'word' && tokens[i].text.toUpperCase() === 'AS') {
      return i
    }
  }
  return tokens.length
}

/**
 * Analyzes a SQL or NoSQL script for dangerous and destructive operations.
 * Detects DELETE without WHERE, UPDATE without WHERE, DROP, and TRUNCATE,
 * including inside data-modifying CTEs, EXPLAIN ANALYZE DML, MSSQL GO/semicolon-less batches,
 * Oracle `/` / PL/SQL blocks, and MongoDB MQL.
 * Completely immune to false positives inside comments and string literals.
 */
export function analyzeDangerousSql(sql, dialect) {
  if (!sql || typeof sql !== 'string' || !sql.trim()) {
    return []
  }

  if (dialect === 'redis') {
    if (isRedisDangerousCommand(sql)) {
      return [
        createSafetyFinding(
          'truncate',
          0,
          sql.trim().slice(0, 80),
          'redis_database',
          'shared.safety.redisFlush'
        ),
      ]
    }
    return []
  }

  if (dialect === 'mongodb') {
    return analyzeDangerousMongo(sql)
  }

  const stmtEntries = []
  if (dialect === 'mssql') {
    for (const batch of splitMssqlBatches(sql)) {
      for (const s of splitSqlStatements(batch, 'mssql')) {
        stmtEntries.push({ text: s.text, isOraclePlSql: false })
      }
    }
  } else if (dialect === 'oracle') {
    for (const chunk of splitOracleSlashChunks(sql)) {
      const stripped = stripLeadingSqlComments(chunk, 'oracle').trim()
      if (ORACLE_PLSQL_CHUNK_RE.test(stripped)) {
        for (const inner of splitOraclePlSqlInternalStatements(chunk)) {
          stmtEntries.push({ text: inner, isOraclePlSql: true })
        }
      } else {
        for (const s of splitSqlStatements(chunk, 'oracle')) {
          stmtEntries.push({ text: s.text, isOraclePlSql: false })
        }
      }
    }
  } else {
    for (const s of splitSqlStatements(sql, dialect)) {
      stmtEntries.push({ text: s.text, isOraclePlSql: false })
    }
  }

  const findings = []

  for (let stmtIdx = 0; stmtIdx < stmtEntries.length; stmtIdx++) {
    const { text: rawText, isOraclePlSql } = stmtEntries[stmtIdx]
    const preview = rawText.trim().replace(/\s+/g, ' ').slice(0, 80)
    const tokens = tokenizeStatementForSafety(rawText, dialect)

    if (tokens.length === 0) {
      continue
    }

    let baseOffset = unwrapExplainAnalyzeOffset(tokens, rawText, dialect)
    if (isOraclePlSql) {
      baseOffset = stripOraclePlSqlStatementPrefix(tokens, baseOffset)
      if (baseOffset >= tokens.length) continue
    }

    const firstToken = tokens[baseOffset]
    const firstWord = firstToken?.kind === 'word' ? firstToken.text.toUpperCase() : ''
    const inspectedIndices = new Set()

    if (firstWord === 'WITH') {
      let mainIdx = -1
      for (let i = baseOffset + 1; i < tokens.length; i++) {
        const t = tokens[i]
        if (
          t.depth === 0 &&
          t.kind === 'word' &&
          !isPrecededByDot(tokens, i) &&
          CTE_MAIN_DML_KEYWORDS.has(t.text.toUpperCase())
        ) {
          mainIdx = i
          break
        }
        if (
          t.depth === 1 &&
          t.kind === 'word' &&
          (t.text.toUpperCase() === 'DELETE' || t.text.toUpperCase() === 'UPDATE') &&
          tokens[i - 1]?.kind === 'punct' &&
          tokens[i - 1].text === '('
        ) {
          inspectScopeForDangerousDml(tokens, i, 1, stmtIdx, preview, findings)
        }
      }
      if (mainIdx !== -1) {
        inspectedIndices.add(mainIdx)
        inspectScopeForDangerousDml(tokens, mainIdx, 0, stmtIdx, preview, findings)
      }
      if (dialect !== 'mssql') {
        continue
      }
    } else {
      inspectedIndices.add(baseOffset)
      inspectScopeForDangerousDml(tokens, baseOffset, 0, stmtIdx, preview, findings)
    }

    if (dialect === 'mssql') {
      const triggerHeaderEnd = findMssqlTriggerHeaderEnd(tokens, baseOffset, firstWord)
      const isPermissionStmt = MSSQL_PERMISSION_STARTERS.has(firstWord)
      let seenPermissionTargetClause = false
      for (let i = baseOffset + 1; i < tokens.length; i++) {
        if (inspectedIndices.has(i)) continue
        const t = tokens[i]
        if (t.depth !== 0 || t.kind !== 'word') continue
        if (isPrecededByDot(tokens, i)) continue
        const u = t.text.toUpperCase()
        if (isPermissionStmt && u === 'ON') {
          seenPermissionTargetClause = true
          continue
        }
        if (isPermissionStmt && !seenPermissionTargetClause && (u === 'DELETE' || u === 'UPDATE')) {
          continue
        }
        if (!CTE_MAIN_DML_KEYWORDS.has(u)) continue
        if (u === 'DELETE' || u === 'UPDATE') {
          if (triggerHeaderEnd >= 0 && i < triggerHeaderEnd) continue
          const prev = tokens[i - 1]
          if (prev && prev.kind === 'word') {
            const prevUpper = prev.text.toUpperCase()
            if (prevUpper === 'ON') {
              const next1 = tokens[i + 1]
              const next2 = tokens[i + 2]
              const n1 = next1 && next1.kind === 'word' && next1.depth === t.depth ? next1.text.toUpperCase() : ''
              const n2 = next2 && next2.kind === 'word' && next2.depth === t.depth ? next2.text.toUpperCase() : ''
              const isFkAction =
                n1 === 'CASCADE' ||
                (n1 === 'NO' && n2 === 'ACTION') ||
                (n1 === 'SET' && (n2 === 'NULL' || n2 === 'DEFAULT'))
              if (isFkAction) {
                continue
              }
            } else if (MSSQL_DML_EVENT_PREDECESSORS.has(prevUpper)) {
              continue
            }
          }
        }
        if (u === 'DROP' && firstWord === 'ALTER') {
          const nextTok = tokens[i + 1]
          const nextUpper = nextTok && nextTok.kind === 'word' ? nextTok.text.toUpperCase() : ''
          if (!MSSQL_STANDALONE_DROP_OBJECTS.has(nextUpper)) {
            continue
          }
          if (nextUpper === 'INDEX' && !isMssqlStandaloneDropIndex(tokens, i)) {
            continue
          }
        }
        inspectedIndices.add(i)
        inspectScopeForDangerousDml(tokens, i, 0, stmtIdx, preview, findings)
      }
    }
  }

  return findings
}

export const CLOUD_DB_HOST_SUFFIXES = [
  '.supabase.co',
  '.supabase.com',
  '.neon.tech',
  '.cockroachlabs.cloud',
  '.rds.amazonaws.com',
  '.aivencloud.com',
  '.render.com',
  '.railway.app',
  '.rlwy.net',
  '.database.azure.com',
  '.ondigitalocean.com',
  '.tidbcloud.com',
  '.psdb.cloud',
  '.planetscale.com',
  '.upstash.io',
  '.turso.io',
  '.libsql.io',
  '.clickhouse.cloud',
  '.clickhouse.com',
  '.altinity.cloud',
  '.clever-cloud.com',
  '.elephantsql.com',
  '.timescale.com',
  '.xata.sh',
  '.tembo.io',
  '.elastic.cloud',
  '.elastic-cloud.com',
  '.found.io',
  '.es.amazonaws.com',
  '.aoss.amazonaws.com',
  '.bonsaisearch.net',
  '.qbox.io',
  '.searchly.com',
  '.snowflakecomputing.com',
  '.snowflakecomputing.cn',
  '.snowflakecomputing.mil',
  '.databases.neo4j.io',
  '.mongodb.net',
]

export function isCloudDatabaseHost(hostname) {
  const lower = String(hostname || '').trim().toLowerCase()
  if (
    !lower ||
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]'
  ) {
    return false
  }
  return CLOUD_DB_HOST_SUFFIXES.some((suffix) => lower.endsWith(suffix))
}

const PG_TRUTHY_READONLY_VALUES = new Set(['on', 'true', 't', '1', 'yes', 'y'])
const PG_FORBIDDEN_STARTUP_OVERRIDE_GUCS = new Set([
  'session_replication_role',
  'role',
  'local_preload_libraries',
  'session_preload_libraries',
])
const PG_GUC_NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/
const PG_SENSITIVE_STARTUP_GUCS = new Set([
  'default_transaction_read_only',
  'transaction_read_only',
  'session_replication_role',
  'role',
  'local_preload_libraries',
  'session_preload_libraries',
])

const READONLY_CONFLICT_FALLBACK =
  'Read-Only mode conflicts with connection options ({detail}). Remove conflicting options or disable Read-Only mode.'
const READONLY_NON_SELECT_FALLBACK =
  'Runs a non-SELECT statement ({verb}) on a Read-Only connection — client-side checks are defense-in-depth; production use requires a read-only database account.'
const READONLY_FUNCTION_CALL_FALLBACK =
  'Calls SQL function "{fn}" on a Read-Only connection — SQL functions can still have side effects if the database account has write privileges. Production use requires a read-only database account.'

function makeReadOnlyOptionConflict(detail, code = 'READ_ONLY_CONFLICT') {
  const messageKey = 'shared.safety.readOnlyConflictingOptions'
  const messageParams = { detail }
  return {
    ok: false,
    code,
    detail,
    message: translateSafetyMessage(messageKey, messageParams, READONLY_CONFLICT_FALLBACK),
    messageKey,
    messageParams,
  }
}

export const PG_STARTUP_CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

export function hasPostgresControlChars(raw) {
  return typeof raw === 'string' && PG_STARTUP_CONTROL_CHAR_RE.test(raw)
}

/**
 * Splits PostgreSQL `options` startup parameter strings using real PostgreSQL `pg_split_opts`
 * (`src/backend/utils/init/postinit.c`) semantics: splits on ASCII whitespace, treats `\` as an
 * escape for the next character (failing closed on trailing `\`), rejects NUL/control characters,
 * and treats `'`/`"` as ordinary literal characters (no quote-swallowing).
 */
function splitPostgresStartupOptions(rawOptions) {
  const str = String(rawOptions ?? '')
  if (PG_STARTUP_CONTROL_CHAR_RE.test(str)) {
    return { ok: false, detail: 'control characters or NUL byte in startup options' }
  }
  const tokens = []
  let current = ''
  let inToken = false
  const len = str.length
  let i = 0

  while (i < len) {
    const ch = str[i]
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v') {
      if (inToken) {
        tokens.push(current)
        current = ''
        inToken = false
      }
      i++
      continue
    }

    if (ch === '\\') {
      if (i + 1 >= len) {
        return { ok: false, detail: 'trailing backslash in startup options' }
      }
      current += str[i + 1]
      inToken = true
      i += 2
      continue
    }

    current += ch
    inToken = true
    i++
  }

  if (inToken) {
    tokens.push(current)
  }
  return { ok: true, tokens }
}

function checkPostgresGucPair(rawKey, rawVal) {
  const trimmedKey = String(rawKey ?? '').trim()
  if (!trimmedKey || !PG_GUC_NAME_RE.test(trimmedKey)) {
    return makeReadOnlyOptionConflict(`malformed startup option key: ${trimmedKey || '(empty)'}`)
  }
  const key = trimmedKey.toLowerCase().replace(/-/g, '_')
  const valTrim = String(rawVal ?? '').trim()
  const valLower = valTrim.toLowerCase()
  if (key === 'default_transaction_read_only') {
    if (!PG_TRUTHY_READONLY_VALUES.has(valLower)) {
      return makeReadOnlyOptionConflict(`default_transaction_read_only=${valTrim || '(empty)'}`)
    }
  } else if (key === 'transaction_read_only') {
    if (!PG_TRUTHY_READONLY_VALUES.has(valLower)) {
      return makeReadOnlyOptionConflict(`transaction_read_only=${valTrim || '(empty)'}`)
    }
  } else if (PG_FORBIDDEN_STARTUP_OVERRIDE_GUCS.has(key)) {
    return makeReadOnlyOptionConflict(`${key}=${valTrim || '(empty)'}`)
  }
  return { ok: true }
}

function validatePostgresStartupOptionsString(rawOptions) {
  if (typeof rawOptions !== 'string') {
    return { ok: true }
  }
  if (PG_STARTUP_CONTROL_CHAR_RE.test(rawOptions)) {
    return makeReadOnlyOptionConflict('control characters or NUL byte in startup options')
  }
  const trimmed = rawOptions.trim()
  if (!trimmed) {
    return { ok: true }
  }
  const split = splitPostgresStartupOptions(trimmed)
  if (!split.ok) {
    return makeReadOnlyOptionConflict(split.detail)
  }
  const tokens = split.tokens
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok === '-c') {
      if (i + 1 >= tokens.length) {
        return makeReadOnlyOptionConflict('dangling -c startup option')
      }
      const pair = tokens[++i]
      const eqIdx = pair.indexOf('=')
      if (eqIdx <= 0) {
        return makeReadOnlyOptionConflict(`malformed -c option: ${pair}`)
      }
      const res = checkPostgresGucPair(pair.slice(0, eqIdx), pair.slice(eqIdx + 1))
      if (!res.ok) return res
      continue
    }
    if (tok.startsWith('-c') && tok.length > 2) {
      const pair = tok.slice(2)
      const eqIdx = pair.indexOf('=')
      if (eqIdx <= 0) {
        return makeReadOnlyOptionConflict(`malformed -c option: ${tok}`)
      }
      const res = checkPostgresGucPair(pair.slice(0, eqIdx), pair.slice(eqIdx + 1))
      if (!res.ok) return res
      continue
    }
    if (tok.startsWith('--') && tok.length > 2) {
      const rest = tok.slice(2)
      const eqIdx = rest.indexOf('=')
      if (eqIdx <= 0) {
        return makeReadOnlyOptionConflict(
          PG_SENSITIVE_STARTUP_GUCS.has(rest.trim().toLowerCase().replace(/-/g, '_'))
            ? tok
            : `unsupported startup option switch: ${tok}`
        )
      }
      const res = checkPostgresGucPair(rest.slice(0, eqIdx), rest.slice(eqIdx + 1))
      if (!res.ok) return res
      continue
    }
    // Fail closed on bundled/unknown short switches (e.g. `-sc ...`, `-s`) and stray positional tokens
    return makeReadOnlyOptionConflict(`unsupported startup option switch: ${tok}`)
  }
  return { ok: true }
}

function safeDecodeUriComponent(raw) {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '))
  } catch {
    return raw
  }
}

function extractUrlQueryPairs(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return []
  const trimmed = rawUrl.trim()
  const pairs = []
  try {
    const parsed = /^[A-Za-z][A-Za-z0-9+.-]*:/.test(trimmed)
      ? new URL(trimmed)
      : new URL(`http://${trimmed}`)
    for (const [k, v] of parsed.searchParams.entries()) {
      pairs.push([k, v])
    }
    return pairs
  } catch {
    const qIdx = trimmed.indexOf('?')
    if (qIdx < 0) return []
    const hashIdx = trimmed.indexOf('#', qIdx + 1)
    const query = trimmed.slice(qIdx + 1, hashIdx >= 0 ? hashIdx : trimmed.length)
    for (const part of query.split('&')) {
      if (!part) continue
      const eqIdx = part.indexOf('=')
      if (eqIdx < 0) {
        pairs.push([safeDecodeUriComponent(part), ''])
      } else {
        pairs.push([
          safeDecodeUriComponent(part.slice(0, eqIdx)),
          safeDecodeUriComponent(part.slice(eqIdx + 1)),
        ])
      }
    }
    return pairs
  }
}

function extractKeyValuePairsFromOptions(rawOptions) {
  if (typeof rawOptions !== 'string' || !rawOptions.trim()) return []
  const trimmed = rawOptions.trim()
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return Object.entries(parsed).map(([k, v]) => [k, v === undefined || v === null ? '' : String(v)])
      }
    } catch {
      // Fall through to key=value parsing
    }
  }
  const stripped = trimmed.startsWith('?') ? trimmed.slice(1) : trimmed
  const pairs = []
  for (const segment of stripped.split(/[&;,\r\n]+/)) {
    const part = segment.trim()
    if (!part) continue
    const eqIdx = part.indexOf('=')
    if (eqIdx <= 0) continue
    const key = safeDecodeUriComponent(part.slice(0, eqIdx).trim())
    const val = safeDecodeUriComponent(part.slice(eqIdx + 1).trim()).replace(/^['"]|['"]$/g, '')
    pairs.push([key, val])
  }
  return pairs
}

const SQLITE_CONFLICTING_MODES = new Set(['rw', 'rwc', 'memory'])
const NEO4J_CONFLICTING_MODES = new Set(['WRITE', 'READ_WRITE', 'READWRITE'])

/**
 * Validates that connection startup options, URLs, and URI query parameters do not conflict
 * with `profile.readOnly === true`. Fails closed on malformed PostgreSQL startup options.
 */
export function validateReadOnlyProfileOptions(profile) {
  if (!profile || !profile.readOnly) {
    return { ok: true }
  }
  const driver = typeof profile.driver === 'string' ? profile.driver.trim().toLowerCase() : ''

  if (driver === 'postgres' || driver === 'cockroachdb') {
    const optCheck = validatePostgresStartupOptionsString(profile.options)
    if (!optCheck.ok) return optCheck

    for (const [k, v] of extractUrlQueryPairs(profile.url)) {
      const keyNorm = k.trim().toLowerCase().replace(/-/g, '_')
      if (keyNorm === 'options') {
        const urlOptCheck = validatePostgresStartupOptionsString(v)
        if (!urlOptCheck.ok) return urlOptCheck
      } else if (PG_SENSITIVE_STARTUP_GUCS.has(keyNorm)) {
        const gucCheck = checkPostgresGucPair(keyNorm, v)
        if (!gucCheck.ok) return gucCheck
      }
    }
    return { ok: true }
  }

  if (driver === 'clickhouse') {
    const allPairs = [
      ...extractUrlQueryPairs(profile.url),
      ...extractKeyValuePairsFromOptions(profile.options),
    ]
    for (const [k, v] of allPairs) {
      const keyLower = k.trim().toLowerCase()
      const valTrim = String(v ?? '').trim()
      const valLower = valTrim.toLowerCase()
      if (keyLower === 'readonly' && valLower !== '1') {
        return makeReadOnlyOptionConflict(`readonly=${valTrim || '(empty)'}`)
      }
      if (
        keyLower === 'allow_ddl' &&
        valLower !== '' &&
        valLower !== '0' &&
        valLower !== 'false' &&
        valLower !== 'off' &&
        valLower !== 'no'
      ) {
        return makeReadOnlyOptionConflict(`allow_ddl=${valTrim}`)
      }
    }
    return { ok: true }
  }

  if (driver === 'sqlite' || driver === 'libsql') {
    for (const candidate of [profile.filePath, profile.url]) {
      if (typeof candidate !== 'string') continue
      const trimmed = candidate.trim()
      if (!trimmed || trimmed === ':memory:') continue
      if (/^file:/i.test(trimmed)) {
        for (const [k, v] of extractUrlQueryPairs(trimmed)) {
          if (k.trim().toLowerCase() === 'mode') {
            const modeLower = v.trim().toLowerCase()
            if (SQLITE_CONFLICTING_MODES.has(modeLower)) {
              return makeReadOnlyOptionConflict(`mode=${v.trim()}`)
            }
          }
        }
      }
    }
    for (const [k, v] of extractKeyValuePairsFromOptions(profile.options)) {
      if (k.trim().toLowerCase() === 'mode' && SQLITE_CONFLICTING_MODES.has(v.trim().toLowerCase())) {
        return makeReadOnlyOptionConflict(`mode=${v.trim()}`)
      }
    }
    return { ok: true }
  }

  if (driver === 'duckdb') {
    const allPairs = [
      ...extractKeyValuePairsFromOptions(profile.options),
      ...extractUrlQueryPairs(profile.url),
      ...extractUrlQueryPairs(profile.filePath),
    ]
    for (const [k, v] of allPairs) {
      const keyNorm = k.trim().toLowerCase().replace(/-/g, '_')
      if (keyNorm === 'access_mode') {
        const valTrim = String(v ?? '').trim()
        if (valTrim.toUpperCase() !== 'READ_ONLY') {
          return makeReadOnlyOptionConflict(`access_mode=${valTrim || '(empty)'}`)
        }
      }
    }
    return { ok: true }
  }

  // Neo4j and BYOD engines (including generic custom BYOD profiles)
  const genericPairs = [
    ...extractKeyValuePairsFromOptions(profile.options),
    ...extractUrlQueryPairs(profile.url),
  ]
  for (const [k, v] of genericPairs) {
    const keyCompact = k.trim().toLowerCase().replace(/[-_]/g, '')
    const valTrim = String(v ?? '').trim()
    const valUpper = valTrim.toUpperCase()
    if (keyCompact === 'defaultaccessmode' || keyCompact === 'accessmode') {
      if (
        NEO4J_CONFLICTING_MODES.has(valUpper) ||
        (k.trim().toLowerCase().replace(/-/g, '_') === 'access_mode' && valUpper === 'AUTOMATIC')
      ) {
        return makeReadOnlyOptionConflict(`${k.trim()}=${valTrim}`)
      }
    }
  }

  return { ok: true }
}

const NON_SQL_ADVISORY_DIALECTS = new Set(['redis', 'mongodb', 'elasticsearch', 'neo4j'])

const READONLY_ADVISORY_SYNTAX_KEYWORDS = new Set([
  'IN',
  'EXISTS',
  'VALUES',
  'OVER',
  'FILTER',
  'CAST',
  'TRY_CAST',
  'CONVERT',
  'TRY_CONVERT',
  'EXTRACT',
  'SUBSTRING',
  'TRIM',
  'POSITION',
  'OVERLAY',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'NOT',
  'AND',
  'OR',
  'BETWEEN',
  'USING',
  'ON',
  'FROM',
  'JOIN',
  'WHERE',
  'HAVING',
  'GROUP',
  'ORDER',
  'PARTITION',
  'AS',
  'TABLE',
  'LATERAL',
  'ARRAY',
  'ROW',
  'ANY',
  'ALL',
  'SOME',
  'UNNEST',
  'TREAT',
  'XMLELEMENT',
  'XMLATTRIBUTES',
  'JSON_TABLE',
  // Additional SQL structural clause keywords that may precede '(' without invoking a function
  'SELECT',
  'EXPLAIN',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'MINUS',
  'DISTINCT',
  'WITHIN',
  'BY',
  'ROLLUP',
  'CUBE',
  'SETS',
  'WINDOW',
  'LIMIT',
  'OFFSET',
  'FETCH',
  'LIKE',
  'ILIKE',
  'IS',
])

const READONLY_ADVISORY_PURE_FUNCTIONS = new Set([
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'COALESCE',
  'NULLIF',
  'IFNULL',
  'IIF',
  'NVL',
  'NVL2',
  'ISNULL',
  'LOWER',
  'UPPER',
  'LENGTH',
  'CHAR_LENGTH',
  'CHARACTER_LENGTH',
  'OCTET_LENGTH',
  'SUBSTR',
  'LTRIM',
  'RTRIM',
  'LEFT',
  'RIGHT',
  'CONCAT',
  'CONCAT_WS',
  'REPLACE',
  'INSTR',
  'STRPOS',
  'ABS',
  'ROUND',
  'FLOOR',
  'CEIL',
  'CEILING',
  'MOD',
  'POWER',
  'SQRT',
  'SIGN',
  'NOW',
  'CURRENT_DATE',
  'CURRENT_TIME',
  'CURRENT_TIMESTAMP',
  'DATE',
  'TIME',
  'DATETIME',
  'STRFTIME',
  'DATE_TRUNC',
  'DATE_PART',
  'TO_CHAR',
  'TO_DATE',
  'TO_NUMBER',
  'TYPEOF',
  'JSON_EXTRACT',
  'JSON_VALUE',
  'JSON_QUERY',
  'JSON_OBJECT',
  'JSON_ARRAY',
  'JSON_TYPE',
  'JSON_VALID',
  'ROW_NUMBER',
  'RANK',
  'DENSE_RANK',
  'NTILE',
  'LAG',
  'LEAD',
  'FIRST_VALUE',
  'LAST_VALUE',
  'NTH_VALUE',
  'STRING_AGG',
  'GROUP_CONCAT',
  'ARRAY_AGG',
  'JSON_AGG',
  'BOOL_AND',
  'BOOL_OR',
  'GREATEST',
  'LEAST',
  'DECODE',
])

const SQL_TYPE_CAST_NAMES = new Set([
  'VARCHAR',
  'VARCHAR2',
  'NVARCHAR',
  'NVARCHAR2',
  'CHAR',
  'NCHAR',
  'CHARACTER',
  'NUMERIC',
  'DECIMAL',
  'DEC',
  'NUMBER',
  'FLOAT',
  'DOUBLE',
  'INT',
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'TINYINT',
  'BIT',
  'BINARY',
  'VARBINARY',
  'RAW',
  'TIMESTAMP',
  'TIMESTAMPTZ',
  'TIMETZ',
  'TIME',
  'DATETIME',
  'DATETIME2',
  'INTERVAL',
  'FIXEDSTRING',
  'ENUM',
  'SET',
])

const ADVISORY_IDENT_START_RE = /^[\p{L}\p{M}_$]/u
const ADVISORY_IDENT_CONT_RE = /^[\p{L}\p{N}\p{M}_$]/u
const INTERVAL_PRECISION_FIELDS = new Set(['YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND'])
const VARYING_PREFIX_TYPES = new Set(['CHARACTER', 'CHAR', 'NCHAR', 'BIT'])
const TABLE_ALIAS_LEAD_KEYWORDS = new Set(['FROM', 'JOIN', 'LATERAL', 'USING'])

function isAdvisoryIdentStart(sql, idx, rules) {
  const ch = sql[idx]
  if (ch === '#') return !rules.lineCommentHash
  const code = sql.charCodeAt(idx)
  if (isIdentStartChar(code) || code === 36) return true
  if (code < 0x80) return false
  const cp = sql.codePointAt(idx)
  return cp !== undefined && ADVISORY_IDENT_START_RE.test(String.fromCodePoint(cp))
}

function isAdvisoryIdentCont(sql, idx, rules) {
  const ch = sql[idx]
  if (ch === '#') return !rules.lineCommentHash
  const code = sql.charCodeAt(idx)
  if (isIdentContChar(code) || code === 36) return true
  if (code < 0x80) return false
  const cp = sql.codePointAt(idx)
  return cp !== undefined && ADVISORY_IDENT_CONT_RE.test(String.fromCodePoint(cp))
}

function tokenizeSqlForReadOnlyAdvisory(sql, dialect) {
  const tokens = []
  const len = sql.length
  const rules = getDialectLexerRules(dialect)
  let execCommentDepth = 0
  let i = 0

  while (i < len) {
    const ch = sql[i]

    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (isDashLineCommentStart(sql, i, dialect)) {
      i = scanLineCommentEnd(sql, i, rules.lineCommentStopsAtCr)
      continue
    }
    if (rules.lineCommentSlash && ch === '/' && i + 1 < len && sql[i + 1] === '/') {
      i = scanLineCommentEnd(sql, i, rules.lineCommentStopsAtCr)
      continue
    }
    if (rules.lineCommentHash && ch === '#') {
      i = scanLineCommentEnd(sql, i - 1, rules.lineCommentStopsAtCr)
      continue
    }
    if (execCommentDepth > 0 && ch === '*' && i + 1 < len && sql[i + 1] === '/') {
      execCommentDepth--
      i += 2
      continue
    }
    if (ch === '/' && i + 1 < len && sql[i + 1] === '*') {
      const execLen = matchMysqlExecCommentPrefix(sql, i, dialect)
      if (execLen > 0) {
        execCommentDepth++
        i += execLen
        continue
      }
      i = scanBlockCommentEnd(sql, i, rules.nestedBlockComments)
      continue
    }
    if (isPostgresEscapeStringStart(sql, i, dialect)) {
      const seg = scanQuotedSegmentEnd(sql, i + 1, "'", true)
      tokens.push({ kind: 'literal', text: '' })
      i = seg.end
      continue
    }
    if (
      rules.postgresEscapeString &&
      (ch === 'U' || ch === 'u') &&
      i + 2 < len &&
      sql[i + 1] === '&' &&
      sql[i + 2] === '"' &&
      (i === 0 || !isIdentContChar(sql.charCodeAt(i - 1)))
    ) {
      const seg = scanQuotedSegmentEnd(sql, i + 2, '"', false)
      const raw = sql.slice(i + 3, seg.closed ? seg.end - 1 : seg.end)
      tokens.push({
        kind: 'quoted',
        text: raw.replace(/""/g, '"'),
        isUnicodeEscape: true,
      })
      i = seg.end
      continue
    }
    const oracleQuote = scanOracleQuoteEnd(sql, i, dialect)
    if (oracleQuote) {
      tokens.push({ kind: 'literal', text: '' })
      i = oracleQuote.end
      continue
    }
    if (ch === "'") {
      const seg = scanQuotedSegmentEnd(sql, i, "'", rules.backslashEscapesSingleQuote)
      tokens.push({ kind: 'literal', text: '' })
      i = seg.end
      continue
    }
    if (rules.dollarQuoting && ch === '$') {
      const tag = matchDollarQuoteTag(sql, i, rules.dollarQuotingMode === 'tagged')
      if (tag !== null) {
        const closeIdx = sql.indexOf(tag, i + tag.length)
        tokens.push({ kind: 'literal', text: '' })
        i = closeIdx >= 0 ? closeIdx + tag.length : len
        continue
      }
    }
    if (ch === '"' || (ch === '`' && rules.backtickIdentifiers)) {
      const allowBs = ch === '"' && rules.backslashEscapesDoubleQuote
      const seg = scanQuotedSegmentEnd(sql, i, ch, allowBs)
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end)
      const unescaped = ch === '`' ? raw.replace(/``/g, '`') : raw.replace(/""/g, '"')
      const hasDialectEscape = dialect === 'clickhouse' && raw.includes('\\')
      tokens.push({ kind: 'quoted', text: unescaped, hasDialectEscape })
      i = seg.end
      continue
    }
    if (rules.bracketIdentifiers !== 'none' && ch === '[') {
      const allowDoubling = rules.bracketIdentifiers === 'doubling'
      const seg = scanBracketIdentEnd(sql, i, allowDoubling)
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end)
      const unescaped = allowDoubling ? raw.replace(/]]/g, ']') : raw
      tokens.push({ kind: 'quoted', text: unescaped })
      i = seg.end
      continue
    }
    if (ch === ':' && i + 1 < len && sql[i + 1] === ':') {
      tokens.push({ kind: 'punct', text: '::' })
      i += 2
      continue
    }
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && i + 1 < len && sql[i + 1] >= '0' && sql[i + 1] <= '9')
    ) {
      let j = i
      if (ch === '.') {
        j++
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
      } else {
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        if (j < len && sql[j] === '.') {
          j++
          while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        }
      }
      tokens.push({ kind: 'number', text: sql.slice(i, j) })
      i = j
      continue
    }
    if (isAdvisoryIdentStart(sql, i, rules)) {
      const startCp = sql.codePointAt(i)
      let j = i + (startCp !== undefined && startCp > 0xffff ? 2 : 1)
      while (j < len && isAdvisoryIdentCont(sql, j, rules)) {
        const cp = sql.codePointAt(j)
        j += cp !== undefined && cp > 0xffff ? 2 : 1
      }
      tokens.push({ kind: 'word', text: sql.slice(i, j) })
      i = j
      continue
    }
    tokens.push({ kind: 'punct', text: ch })
    i++
  }

  return tokens
}

function isSqlCastTypeName(tokens, identIdx, upperName) {
  const prevTok = identIdx > 0 ? tokens[identIdx - 1] : null
  if (!prevTok || prevTok.kind !== 'word') return false
  const prevUpper = prevTok.text.toUpperCase()
  if (prevUpper === 'AS' && SQL_TYPE_CAST_NAMES.has(upperName)) {
    return true
  }
  // Multi-word types such as `CHARACTER VARYING(100)`, `CHAR VARYING(50)`, `BIT VARYING(8)`
  if (upperName === 'VARYING' && VARYING_PREFIX_TYPES.has(prevUpper)) {
    return true
  }
  // Interval precision qualifiers such as `INTERVAL YEAR(2) TO MONTH` / `INTERVAL DAY(2) TO SECOND(6)`
  if (INTERVAL_PRECISION_FIELDS.has(upperName)) {
    if (prevUpper === 'INTERVAL') {
      return true
    }
    if (prevUpper === 'TO') {
      for (let k = identIdx - 2; k >= Math.max(0, identIdx - 8); k--) {
        if (tokens[k].kind === 'word' && tokens[k].text.toUpperCase() === 'INTERVAL') {
          return true
        }
      }
    }
  }
  return false
}

function isSimpleIdentColumnList(tokens, openParenIdx) {
  if (tokens[openParenIdx]?.kind !== 'punct' || tokens[openParenIdx].text !== '(') {
    return false
  }
  let expectIdent = true
  let identCount = 0
  for (let k = openParenIdx + 1; k < tokens.length; k++) {
    const t = tokens[k]
    if (t.kind === 'punct' && t.text === ')') {
      return !expectIdent && identCount > 0
    }
    if (expectIdent) {
      if (t.kind !== 'word' && t.kind !== 'quoted') return false
      identCount++
      expectIdent = false
    } else {
      if (t.kind !== 'punct' || t.text !== ',') return false
      expectIdent = true
    }
  }
  return false
}

function findMatchingOpenParenTokenIdx(tokens, closeParenIdx) {
  let depth = 0
  for (let k = closeParenIdx; k >= 0; k--) {
    if (tokens[k].kind === 'punct' && tokens[k].text === ')') depth++
    else if (tokens[k].kind === 'punct' && tokens[k].text === '(') {
      depth--
      if (depth === 0) return k
    }
  }
  return -1
}

function isFromJoinTableTarget(tokens, idx) {
  let k = idx
  if (k < 0) return false
  if (tokens[k].kind !== 'word' && tokens[k].kind !== 'quoted') return false
  while (
    k >= 2 &&
    tokens[k - 1].kind === 'punct' &&
    tokens[k - 1].text === '.' &&
    (tokens[k - 2].kind === 'word' || tokens[k - 2].kind === 'quoted')
  ) {
    k -= 2
  }
  const lead = k > 0 ? tokens[k - 1] : null
  if (!lead) return false
  if (lead.kind === 'word' && TABLE_ALIAS_LEAD_KEYWORDS.has(lead.text.toUpperCase())) {
    return true
  }
  return false
}

function isTableAliasColumnList(tokens, identIdx) {
  if (!isSimpleIdentColumnList(tokens, identIdx + 1)) {
    return false
  }
  const prevTok = identIdx > 0 ? tokens[identIdx - 1] : null
  if (!prevTok) return false
  if (prevTok.kind === 'word' && prevTok.text.toUpperCase() === 'AS') {
    const beforeAs = identIdx >= 2 ? tokens[identIdx - 2] : null
    if (!beforeAs) return false
    if (beforeAs.kind === 'punct' && beforeAs.text === ')') {
      return true
    }
    return isFromJoinTableTarget(tokens, identIdx - 2)
  }
  if (prevTok.kind === 'punct' && prevTok.text === ')') {
    const openIdx = findMatchingOpenParenTokenIdx(tokens, identIdx - 1)
    if (openIdx <= 0) return false
    const beforeOpen = tokens[openIdx - 1]
    if (beforeOpen.kind === 'word' && TABLE_ALIAS_LEAD_KEYWORDS.has(beforeOpen.text.toUpperCase())) {
      return true
    }
  }
  return false
}

function isCteColumnListHeader(tokens, identIdx) {
  const prev = tokens[identIdx - 1]
  if (!prev) return false
  const prevIsHeaderLead =
    (prev.kind === 'word' && (prev.text.toUpperCase() === 'WITH' || prev.text.toUpperCase() === 'RECURSIVE')) ||
    (prev.kind === 'punct' && prev.text === ',')
  if (!prevIsHeaderLead) return false
  // Find matching ')' for tokens[identIdx + 1] === '('
  let depth = 0
  let closeIdx = -1
  for (let k = identIdx + 1; k < tokens.length; k++) {
    if (tokens[k].kind === 'punct' && tokens[k].text === '(') depth++
    else if (tokens[k].kind === 'punct' && tokens[k].text === ')') {
      depth--
      if (depth === 0) {
        closeIdx = k
        break
      }
    }
  }
  if (closeIdx < 0) return false
  let nextIdx = closeIdx + 1
  if (tokens[nextIdx]?.kind !== 'word' || tokens[nextIdx].text.toUpperCase() !== 'AS') {
    return false
  }
  nextIdx++
  if (tokens[nextIdx]?.kind === 'word' && tokens[nextIdx].text.toUpperCase() === 'NOT') {
    nextIdx++
  }
  if (tokens[nextIdx]?.kind === 'word' && tokens[nextIdx].text.toUpperCase() === 'MATERIALIZED') {
    nextIdx++
  }
  return tokens[nextIdx]?.kind === 'punct' && tokens[nextIdx].text === '('
}

/**
 * Advisory analyzer for `readOnly: true` connections: flags non-SELECT verbs
 * (`readonly_non_select`) and any schema-qualified or non-allowlisted SQL function call
 * (`readonly_function_call`) so UIs can warn and require explicit user confirmation.
 */
export function analyzeReadOnlyAdvisorySql(sql, dialect, options = {}) {
  if (!sql || typeof sql !== 'string' || !sql.trim()) {
    return []
  }
  const dialectLower = typeof dialect === 'string' ? dialect.trim().toLowerCase() : ''
  if (NON_SQL_ADVISORY_DIALECTS.has(dialectLower)) {
    return []
  }
  const effectiveDialect = dialectLower || undefined
  const skipExplainNonSelect = Boolean(options && options.skipExplainNonSelect)

  const stmtTexts = []
  if (effectiveDialect === 'mssql') {
    for (const batch of splitMssqlBatches(sql)) {
      for (const s of splitSqlStatements(batch, 'mssql')) {
        stmtTexts.push(s.text)
      }
    }
  } else if (effectiveDialect === 'oracle') {
    for (const chunk of splitOracleSlashChunks(sql)) {
      for (const s of splitSqlStatements(chunk, 'oracle')) {
        stmtTexts.push(s.text)
      }
    }
  } else {
    for (const s of splitSqlStatements(sql, effectiveDialect)) {
      stmtTexts.push(s.text)
    }
  }

  const findings = []
  for (let stmtIdx = 0; stmtIdx < stmtTexts.length; stmtIdx++) {
    const rawText = stmtTexts[stmtIdx]
    const preview = rawText.trim().replace(/\s+/g, ' ').slice(0, 80)
    const tokens = tokenizeSqlForReadOnlyAdvisory(rawText, effectiveDialect)
    if (tokens.length === 0) continue

    let firstIdx = 0
    while (
      firstIdx < tokens.length &&
      tokens[firstIdx].kind === 'punct' &&
      tokens[firstIdx].text === '('
    ) {
      firstIdx++
    }
    const firstTok = tokens[firstIdx]
    const leadingVerb = firstTok?.kind === 'word' ? firstTok.text.toUpperCase() : ''
    if (leadingVerb && leadingVerb !== 'SELECT') {
      if (!(skipExplainNonSelect && leadingVerb === 'EXPLAIN')) {
        findings.push(
          createSafetyFinding(
            'readonly_non_select',
            stmtIdx,
            preview,
            leadingVerb,
            'shared.safety.readOnlyNonSelect',
            { verb: leadingVerb },
            READONLY_NON_SELECT_FALLBACK
          )
        )
      }
    }

    const seenFunctions = new Set()
    for (let i = 0; i + 1 < tokens.length; i++) {
      const tok = tokens[i]
      if (tok.kind !== 'word' && tok.kind !== 'quoted') continue
      const nextTok = tokens[i + 1]
      if (!nextTok || nextTok.kind !== 'punct' || nextTok.text !== '(') continue

      const prevTok = i > 0 ? tokens[i - 1] : null
      // Ignore PostgreSQL `expr::TYPE(n)` casts
      if (prevTok && prevTok.kind === 'punct' && prevTok.text === '::') continue

      const qualifierParts = []
      let k = i
      while (
        k >= 2 &&
        tokens[k - 1].kind === 'punct' &&
        tokens[k - 1].text === '.' &&
        (tokens[k - 2].kind === 'word' || tokens[k - 2].kind === 'quoted')
      ) {
        qualifierParts.unshift(tokens[k - 2].text)
        k -= 2
      }
      const isQualified = qualifierParts.length > 0
      const upperName = tok.text.toUpperCase()

      if (!isQualified) {
        if (tok.kind === 'word' && isSqlCastTypeName(tokens, i, upperName)) {
          continue
        }
        if (isTableAliasColumnList(tokens, i)) {
          continue
        }
        if (
          tok.kind === 'word' &&
          upperName === 'TOP' &&
          effectiveDialect === 'mssql' &&
          prevTok &&
          prevTok.kind === 'word' &&
          (prevTok.text.toUpperCase() === 'SELECT' ||
            prevTok.text.toUpperCase() === 'DISTINCT' ||
            prevTok.text.toUpperCase() === 'ALL')
        ) {
          continue
        }
        if (tok.kind === 'word' && leadingVerb === 'WITH' && isCteColumnListHeader(tokens, i)) {
          continue
        }
        if (tok.kind === 'word' && READONLY_ADVISORY_SYNTAX_KEYWORDS.has(upperName)) {
          continue
        }
        if (
          tok.kind === 'word' &&
          !tok.isUnicodeEscape &&
          !tok.hasDialectEscape &&
          READONLY_ADVISORY_PURE_FUNCTIONS.has(upperName)
        ) {
          continue
        }
      }

      const fnDisplayName = isQualified ? `${qualifierParts.join('.')}.${tok.text}` : tok.text
      const dedupeKey = fnDisplayName.toLowerCase()
      if (seenFunctions.has(dedupeKey)) continue
      seenFunctions.add(dedupeKey)

      findings.push(
        createSafetyFinding(
          'readonly_function_call',
          stmtIdx,
          preview,
          fnDisplayName,
          'shared.safety.readOnlyFunctionCall',
          { fn: fnDisplayName },
          READONLY_FUNCTION_CALL_FALLBACK
        )
      )
    }
  }

  return findings
}

const RO_HARD_BLOCK_ALLOWED_VERBS = new Set([
  'SELECT',
  'WITH',
  'VALUES',
  'TABLE',
  'SHOW',
  'DESCRIBE',
  'DESC',
  'EXPLAIN',
  'PRAGMA',
])

const RO_HARD_BLOCK_FOLLOWING_WITH_VERBS = new Set([
  'SELECT',
  'VALUES',
  'TABLE',
  'SHOW',
  'DESCRIBE',
  'DESC',
])

const RO_SQLITE_REPORTING_PRAGMAS = new Set([
  'TABLE_INFO',
  'TABLE_XINFO',
  'TABLE_LIST',
  'INDEX_LIST',
  'INDEX_INFO',
  'INDEX_XINFO',
  'FOREIGN_KEY_LIST',
  'FOREIGN_KEY_CHECK',
  'DATABASE_LIST',
  'COLLATION_LIST',
  'FUNCTION_LIST',
  'MODULE_LIST',
  'PRAGMA_LIST',
  'COMPILE_OPTIONS',
  'INTEGRITY_CHECK',
  'QUICK_CHECK',
  'COLLATE',
])

const RO_SQLITE_BARE_GETTER_PRAGMAS = new Set([
  'USER_VERSION',
  'SCHEMA_VERSION',
  'DATA_VERSION',
  'APPLICATION_ID',
  'PAGE_COUNT',
  'PAGE_SIZE',
  'FREELIST_COUNT',
  'ENCODING',
  'FOREIGN_KEYS',
  'JOURNAL_MODE',
  'CACHE_SIZE',
  'SYNCHRONOUS',
  'AUTO_VACUUM',
  'TEMP_STORE',
  'LOCKING_MODE',
  'READ_UNCOMMITTED',
  'BUSY_TIMEOUT',
  'MAX_PAGE_COUNT',
])

const RO_CTE_MUTATING_RE =
  /\b(?:INSERT|UPDATE|DELETE|REPLACE\s+INTO|UPSERT|MERGE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|ATTACH|DETACH)\b/i

const RO_OUTSIDE_REACH_AND_STATEFUL_FN_RE =
  /\b(?:nextval|setval|set_config|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_switch_wal|pg_create_restore_point|pg_create_logical_replication_slot|pg_create_physical_replication_slot|pg_drop_replication_slot|pg_advisory_lock|pg_advisory_lock_shared|pg_advisory_xact_lock|pg_advisory_xact_lock_shared|pg_try_advisory_lock|pg_try_advisory_lock_shared|pg_try_advisory_xact_lock|pg_try_advisory_xact_lock_shared|pg_advisory_unlock|pg_advisory_unlock_shared|pg_advisory_unlock_all|pg_read_file|pg_read_binary_file|pg_file_write|pg_file_unlink|pg_file_rename|pg_execute_server_program|pg_ls_dir|pg_stat_file|pg_ls_logdir|pg_ls_waldir|pg_ls_tmpdir|pg_ls_archive_statusdir|pg_ls_logicalsnapdir|pg_ls_logicalmapdir|pg_ls_replslotdir|pg_stat_reset|pg_stat_reset_shared|pg_promote|pg_notify|pg_start_backup|pg_stop_backup|pg_backup_start|pg_backup_stop|pg_export_snapshot|pg_log_backend_memory_contexts|pg_background_[a-z0-9_]+|lo_unlink|lo_import|lo_export|lo_create|lo_creat|lo_open|lo_get|lo_put|lo_from_bytea|dblink|dblink_exec|dblink_connect|dblink_connect_u|dblink_send_query|dblink_get_result|load_file|load_extension|sqlite_load_extension)\s*\(/i

const RO_CLICKHOUSE_OUTSIDE_REACH_FN_RE =
  /\b(?:file|fileCluster|url|urlCluster|s3|s3Cluster|hdfs|hdfsCluster|odbc|jdbc|mysql|postgresql|sqlite|mongodb|redis|remote|remoteSecure|input|executable|executablePool|azureBlobStorage|azureBlobStorageCluster|cosn|oss|iceberg|icebergCluster|icebergS3|icebergS3Cluster|icebergAzure|icebergLocal|icebergHDFS|deltaLake|deltaLakeCluster|hudi|cluster|clusterAllReplicas|gcs|hive|paimon|meilisearch)\s*\(/i

const RO_DUCKDB_OUTSIDE_REACH_FN_RE =
  /(?:^|[^A-Za-z0-9_])["`\[]?(?:read_text|read_blob|read_csv(?:_auto)?|read_parquet|read_json(?:_auto|_objects|_objects_auto)?|read_ndjson(?:_auto|_objects)?|parquet_(?:scan|metadata|schema|file_metadata|kv_metadata)|glob|sniff_csv|http_(?:get|post|put|delete|head|patch)|sqlite_(?:scan|attach)|postgres_(?:scan|attach)|mysql_(?:scan|attach)|iceberg_scan|delta_scan)["`\]]?\s*\(/i

const RO_ORACLE_PLSQL_LEAD_RE = /^(?:DECLARE|BEGIN)\b/i

const RO_MSSQL_STARTERS = new Set(['SELECT', 'WITH', 'VALUES', 'DECLARE', 'SET'])
const RO_MSSQL_BLOCKED_KEYWORDS = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'DROP',
  'ALTER',
  'CREATE',
  'TRUNCATE',
  'EXEC',
  'EXECUTE',
  'DBCC',
  'BULK',
  'WRITETEXT',
  'UPDATETEXT',
  'SETUSER',
  'REVERT',
  'KILL',
  'SHUTDOWN',
  'BACKUP',
  'RESTORE',
  'WAITFOR',
  'GRANT',
  'REVOKE',
  'DENY',
  'RECONFIGURE',
  'CHECKPOINT',
  'USE',
  'OPENROWSET',
  'OPENDATASOURCE',
  'OPENQUERY',
  'OPENXML',
  'RECEIVE',
  'COMMIT',
  'ROLLBACK',
  'SAVE',
  'BCP',
  'XP_CMDSHELL',
  'SP_EXECUTESQL',
  'SP_CONFIGURE',
  'SP_OACREATE',
  'GO',
])
const RO_MSSQL_SAFE_SET_TOGGLE_OPTIONS = new Set([
  'NOCOUNT',
  'ARITHABORT',
  'ANSI_NULLS',
  'ANSI_PADDING',
  'ANSI_WARNINGS',
  'CONCAT_NULL_YIELDS_NULL',
  'QUOTED_IDENTIFIER',
  'NUMERIC_ROUNDABORT',
])
const RO_MSSQL_SAFE_SHOWPLAN_OPTIONS = new Set(['SHOWPLAN_ALL', 'SHOWPLAN_TEXT', 'SHOWPLAN_XML'])
const RO_MSSQL_SAFE_SET_VALUE_OPTIONS = new Set(['LOCK_TIMEOUT', 'ROWCOUNT', 'DATEFORMAT', 'LANGUAGE'])

function tokenizeRoMssql(sql) {
  const tokens = []
  const len = sql.length
  let i = 0
  let depth = 0
  let hasUnclosed = false
  while (i < len) {
    const ch = sql[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (ch === '-' && i + 1 < len && sql[i + 1] === '-') {
      i = scanLineCommentEnd(sql, i, true)
      continue
    }
    if (ch === '/' && i + 1 < len && sql[i + 1] === '*') {
      const block = scanBlockCommentWithState(sql, i, true)
      if (!block.closed) hasUnclosed = true
      i = block.end
      continue
    }
    if (
      (ch === 'N' || ch === 'n') &&
      i + 1 < len &&
      sql[i + 1] === "'" &&
      (i === 0 || !isIdentContChar(sql.charCodeAt(i - 1)))
    ) {
      const seg = scanQuotedSegmentEnd(sql, i + 1, "'", false)
      if (!seg.closed) hasUnclosed = true
      tokens.push({ kind: 'string', text: "''", upper: '', depth })
      i = seg.end
      continue
    }
    if (ch === "'") {
      const seg = scanQuotedSegmentEnd(sql, i, "'", false)
      if (!seg.closed) hasUnclosed = true
      tokens.push({ kind: 'string', text: "''", upper: '', depth })
      i = seg.end
      continue
    }
    if (ch === '"') {
      const seg = scanQuotedSegmentEnd(sql, i, '"', false)
      if (!seg.closed) hasUnclosed = true
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end).replace(/""/g, '"')
      tokens.push({ kind: 'quoted', text: raw, upper: raw.toUpperCase(), depth })
      i = seg.end
      continue
    }
    if (ch === '[') {
      const seg = scanBracketIdentEnd(sql, i, true)
      if (!seg.closed) hasUnclosed = true
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end).replace(/\]\]/g, ']')
      tokens.push({ kind: 'quoted', text: raw, upper: raw.toUpperCase(), depth })
      i = seg.end
      continue
    }
    if (ch === '(') {
      tokens.push({ kind: 'punct', text: '(', upper: '(', depth })
      depth++
      i++
      continue
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1)
      tokens.push({ kind: 'punct', text: ')', upper: ')', depth })
      i++
      continue
    }
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && i + 1 < len && sql[i + 1] >= '0' && sql[i + 1] <= '9')
    ) {
      let j = i
      if (ch === '.') {
        j++
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
      } else {
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        if (j < len && sql[j] === '.') {
          j++
          while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        }
      }
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'number', text: raw, upper: raw, depth })
      i = j
      continue
    }
    if (ch === ',' || ch === '.' || ch === '=' || ch === '-') {
      tokens.push({ kind: 'punct', text: ch, upper: ch, depth })
      i++
      continue
    }
    if (ch === '@') {
      let j = i + 1
      if (j < len && sql[j] === '@') j++
      while (j < len && (isIdentContChar(sql.charCodeAt(j)) || sql[j] === '$' || sql[j] === '#')) j++
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'var', text: raw, upper: raw.toUpperCase(), depth })
      i = j
      continue
    }
    if (ch === '#') {
      let j = i + 1
      if (j < len && sql[j] === '#') j++
      while (j < len && (isIdentContChar(sql.charCodeAt(j)) || sql[j] === '$' || sql[j] === '#')) j++
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'temp', text: raw, upper: raw.toUpperCase(), depth })
      i = j
      continue
    }
    if (isIdentStartChar(sql.charCodeAt(i))) {
      let j = i + 1
      while (j < len && (isIdentContChar(sql.charCodeAt(j)) || sql[j] === '$' || sql[j] === '#')) j++
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'word', text: raw, upper: raw.toUpperCase(), depth })
      i = j
      continue
    }
    i++
  }
  return { tokens, hasUnclosed }
}

function isSafeRoMssqlSetStatement(tokens, setIdx) {
  const next = tokens[setIdx + 1]
  if (!next) return false
  if (next.kind === 'var' && !next.text.startsWith('@@')) return true
  if (next.kind !== 'word') return false
  const opt = next.upper
  if (RO_MSSQL_SAFE_SHOWPLAN_OPTIONS.has(opt)) {
    const val = tokens[setIdx + 2]
    return val?.kind === 'word' && (val.upper === 'ON' || val.upper === 'OFF')
  }
  if (opt === 'TRANSACTION') {
    const t2 = tokens[setIdx + 2]
    const t3 = tokens[setIdx + 3]
    const t4 = tokens[setIdx + 4]
    if (
      t2?.kind !== 'word' ||
      t2.upper !== 'ISOLATION' ||
      t3?.kind !== 'word' ||
      t3.upper !== 'LEVEL' ||
      t4?.kind !== 'word'
    ) {
      return false
    }
    if (t4.upper === 'SNAPSHOT' || t4.upper === 'SERIALIZABLE') return true
    const t5 = tokens[setIdx + 5]
    if (t4.upper === 'READ') return t5?.kind === 'word' && (t5.upper === 'UNCOMMITTED' || t5.upper === 'COMMITTED')
    if (t4.upper === 'REPEATABLE') return t5?.kind === 'word' && t5.upper === 'READ'
    return false
  }
  if (RO_MSSQL_SAFE_SET_TOGGLE_OPTIONS.has(opt)) {
    let j = setIdx + 1
    while (tokens[j + 1]?.kind === 'punct' && tokens[j + 1].text === ',') {
      j += 2
      if (tokens[j]?.kind !== 'word' || !RO_MSSQL_SAFE_SET_TOGGLE_OPTIONS.has(tokens[j].upper)) return false
    }
    const toggle = tokens[j + 1]
    return toggle?.kind === 'word' && toggle.upper === 'ON'
  }
  if (RO_MSSQL_SAFE_SET_VALUE_OPTIONS.has(opt)) {
    const val = tokens[setIdx + 2]
    if (!val) return false
    if (val.kind === 'punct' && val.text === '-') return tokens[setIdx + 3]?.kind === 'number'
    return (
      val.kind === 'number' ||
      val.kind === 'word' ||
      val.kind === 'quoted' ||
      val.kind === 'string' ||
      val.kind === 'var'
    )
  }
  return false
}

function isRoMssqlChunkHardBlocked(chunkSql) {
  const { tokens, hasUnclosed } = tokenizeRoMssql(chunkSql)
  if (hasUnclosed) return true
  if (tokens.length === 0) return false
  let firstIdx = 0
  while (firstIdx < tokens.length && tokens[firstIdx].kind === 'punct' && tokens[firstIdx].text === '(') {
    firstIdx++
  }
  if (firstIdx >= tokens.length) return false
  const starter = tokens[firstIdx]
  if (starter.kind !== 'word' || !RO_MSSQL_STARTERS.has(starter.upper)) return true
  let caseDepth = 0
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok.kind !== 'word') continue
    const prev = i > 0 ? tokens[i - 1] : undefined
    if (prev && prev.kind === 'punct' && prev.text === '.') continue
    if (RO_MSSQL_BLOCKED_KEYWORDS.has(tok.upper)) return true
    if (
      tok.upper === 'NEXT' &&
      tokens[i + 1]?.kind === 'word' &&
      tokens[i + 1].upper === 'VALUE' &&
      tokens[i + 2]?.kind === 'word' &&
      tokens[i + 2].upper === 'FOR'
    ) {
      return true
    }
    if (tok.upper === 'CASE') {
      caseDepth++
      continue
    }
    if (tok.upper === 'END') {
      if (caseDepth > 0) {
        caseDepth--
        continue
      }
      if (tokens[i + 1]?.kind === 'word' && tokens[i + 1].upper === 'CONVERSATION') return true
      continue
    }
    if (tok.upper === 'BEGIN') {
      const next = tokens[i + 1]
      if (
        next?.kind === 'word' &&
        (next.upper === 'TRAN' ||
          next.upper === 'TRANSACTION' ||
          next.upper === 'DISTRIBUTED' ||
          next.upper === 'DIALOG' ||
          (next.upper === 'CONVERSATION' &&
            tokens[i + 2]?.kind === 'word' &&
            tokens[i + 2].upper === 'TIMER'))
      ) {
        return true
      }
      continue
    }
    if (tok.upper === 'SEND') {
      const next = tokens[i + 1]
      if (
        next?.kind === 'word' &&
        (next.upper === 'CONVERSATION' ||
          (next.upper === 'ON' && tokens[i + 2]?.kind === 'word' && tokens[i + 2].upper === 'CONVERSATION'))
      ) {
        return true
      }
      continue
    }
    if (tok.upper === 'MOVE' && tokens[i + 1]?.kind === 'word' && tokens[i + 1].upper === 'CONVERSATION') {
      return true
    }
    if (
      (tok.upper === 'DISABLE' || tok.upper === 'ENABLE') &&
      tokens[i + 1]?.kind === 'word' &&
      tokens[i + 1].upper === 'TRIGGER'
    ) {
      return true
    }
    if (tok.upper === 'SELECT') {
      for (let j = i + 1; j < tokens.length; j++) {
        const inner = tokens[j]
        if (inner.depth < tok.depth) break
        if (inner.depth !== tok.depth || inner.kind !== 'word') continue
        const innerPrev = tokens[j - 1]
        if (innerPrev && innerPrev.kind === 'punct' && innerPrev.text === '.') continue
        if (
          inner.upper === 'FROM' ||
          inner.upper === 'SELECT' ||
          inner.upper === 'UNION' ||
          inner.upper === 'INTERSECT' ||
          inner.upper === 'EXCEPT'
        ) {
          break
        }
        if (inner.upper === 'INTO' && j + 1 < tokens.length) return true
      }
    }
    if (tok.depth === 0 && tok.upper === 'SET') {
      if (!isSafeRoMssqlSetStatement(tokens, i)) return true
    }
  }
  return false
}

function findRoMatchingParenIdx(text, openIdx) {
  let depth = 0
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function parseRoExplainOptions(afterExplain, dialect) {
  let rest = afterExplain.trimStart()
  let hasAnalyze = false
  let hasWriteOption = false
  let hasOraclePlanWrite = false
  let sawPlanKeyword = false
  let allowParenOptions = true

  while (rest.length > 0) {
    if (allowParenOptions && rest.startsWith('(')) {
      const closeIdx = findRoMatchingParenIdx(rest, 0)
      if (closeIdx < 0) {
        hasWriteOption = true
        break
      }
      const groupContent = rest.slice(1, closeIdx)
      if (hasFailClosedParenExplainAnalyzeOption(groupContent)) {
        hasAnalyze = true
      }
      if (/\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(groupContent)) {
        hasWriteOption = true
      }
      rest = rest.slice(closeIdx + 1).trimStart()
      allowParenOptions = false
      continue
    }
    const analyzeOpt = /^ANALY[ZS]E\b/i.exec(rest)
    if (analyzeOpt) {
      hasAnalyze = true
      allowParenOptions = false
      rest = rest.slice(analyzeOpt[0].length).trimStart()
      continue
    }
    const stdOpt =
      /^(?:VERBOSE|QUERY\s+PLAN|EXTENDED|PARTITIONS|DISTSQL|OPT|TYPES|VEC|AST|SYNTAX|PLAN|PIPELINE|ESTIMATE|TABLE\s+OVERRIDE|CURRENT\s+TRANSACTION|FOR\s+CONNECTION\s+\d+|FORMAT\s*=\s*(?:''|[A-Za-z0-9_]+)|FORMAT\s+(?:''|[A-Za-z0-9_]+))/i.exec(
        rest
      )
    if (stdOpt) {
      if (/^PLAN$/i.test(stdOpt[0])) sawPlanKeyword = true
      allowParenOptions = false
      rest = rest.slice(stdOpt[0].length).trimStart()
      continue
    }
    const oracleSetOpt =
      /^SET\s+STATEMENT_ID\s*=\s*(?:''|[A-Za-z0-9_]+)?(?=\s*(?:\bINTO\b|\bFOR\b))/i.exec(rest)
    if (oracleSetOpt) {
      if (dialect === 'oracle') hasOraclePlanWrite = true
      allowParenOptions = false
      rest = rest.slice(oracleSetOpt[0].length).trimStart()
      continue
    }
    const oracleIntoOpt = /^INTO\s+(?!OUTFILE\b|DUMPFILE\b)[\s\S]*?(?=\bFOR\b)/i.exec(rest)
    if (oracleIntoOpt) {
      hasOraclePlanWrite = true
      allowParenOptions = false
      rest = rest.slice(oracleIntoOpt[0].length).trimStart()
      continue
    }
    const oracleForOpt = /^FOR\b(?!\s+CONNECTION\b)/i.exec(rest)
    if (oracleForOpt) {
      if (dialect === 'oracle' && sawPlanKeyword) hasOraclePlanWrite = true
      allowParenOptions = false
      rest = rest.slice(oracleForOpt[0].length).trimStart()
      continue
    }
    const chSettingOpt =
      /^[A-Za-z_][A-Za-z0-9_]*\s*=\s*(?:''|[A-Za-z0-9_]+)\s*,?/i.exec(rest)
    if (chSettingOpt) {
      allowParenOptions = false
      rest = rest.slice(chSettingOpt[0].length).trimStart()
      continue
    }
    break
  }

  if (/\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(rest)) {
    hasWriteOption = true
  }
  return { hasAnalyze, hasWriteOption, hasOraclePlanWrite, remainder: rest }
}

function parseRoWithCteStatement(clean) {
  let rest = clean.replace(/^WITH\b/i, '').trimStart()
  if (/^RECURSIVE\b/i.test(rest)) {
    rest = rest.replace(/^RECURSIVE\b/i, '').trimStart()
  }
  const cteBodies = []
  while (rest.length > 0) {
    const nameMatch = /^[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_$\u0080-\uFFFF]*/.exec(rest)
    if (!nameMatch) return null
    rest = rest.slice(nameMatch[0].length).trimStart()
    if (rest.startsWith('(')) {
      const closeColsIdx = findRoMatchingParenIdx(rest, 0)
      if (closeColsIdx < 0) return null
      rest = rest.slice(closeColsIdx + 1).trimStart()
    }
    const asMatch = /^AS\b(?:\s+(?:NOT\s+)?MATERIALIZED\b)?\s*/i.exec(rest)
    if (!asMatch) return null
    rest = rest.slice(asMatch[0].length).trimStart()
    if (!rest.startsWith('(')) return null
    const closeBodyIdx = findRoMatchingParenIdx(rest, 0)
    if (closeBodyIdx < 0) return null
    const body = rest.slice(1, closeBodyIdx).trim()
    if (!body) return null
    cteBodies.push(body)
    rest = rest.slice(closeBodyIdx + 1).trimStart()
    if (rest.startsWith(',')) {
      rest = rest.slice(1).trimStart()
      if (!rest) return null
      continue
    }
    break
  }
  if (cteBodies.length === 0 || !rest) return null
  return { cteBodies, remainder: rest }
}

function isRoSelectMutating(clean, dialect) {
  if (/\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(clean)) return true
  if (/\bINTO\b/i.test(clean)) return true
  if (/\bFOR\s+(?:NO\s+KEY\s+)?UPDATE\b/i.test(clean)) return true
  if (/\bNEXT\s+VALUE\s+FOR\b/i.test(clean)) return true
  if (RO_OUTSIDE_REACH_AND_STATEFUL_FN_RE.test(clean)) return true
  if (
    dialect === 'clickhouse' &&
    (RO_CLICKHOUSE_OUTSIDE_REACH_FN_RE.test(clean) ||
      /\bSETTINGS\b[\s\S]*\b(?:readonly|allow_ddl)\b/i.test(clean))
  ) {
    return true
  }
  if (dialect === 'duckdb' && RO_DUCKDB_OUTSIDE_REACH_FN_RE.test(clean)) {
    return true
  }
  return false
}

function findRoTopLevelSetOpIndex(text) {
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '(') {
      depth++
      continue
    }
    if (ch === ')') {
      if (depth > 0) depth--
      continue
    }
    if (depth === 0) {
      const prev = i > 0 ? text[i - 1] : ' '
      if (!/[A-Za-z0-9_$]/.test(prev) && /^(?:UNION|INTERSECT|EXCEPT|MINUS)\b/i.test(text.slice(i))) {
        return i
      }
    }
  }
  return -1
}

function isRoCleanSingleStatementBlocked(rawClean, failClosedOnUnknown, dialect) {
  const clean = rawClean.trim()
  if (!clean) return failClosedOnUnknown

  if (clean.startsWith('(')) {
    const closeIdx = findRoMatchingParenIdx(clean, 0)
    if (closeIdx < 0) return true
    const inner = clean.slice(1, closeIdx).trim()
    if (!inner || isRoCleanSingleStatementBlocked(inner, failClosedOnUnknown, dialect)) return true
    const after = clean.slice(closeIdx + 1).trim()
    if (!after) return false
    if (/\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(after) || /\bFOR\s+(?:NO\s+KEY\s+)?UPDATE\b/i.test(after)) {
      return true
    }
    const setOpMatch =
      /^(?:UNION(?:\s+(?:ALL|DISTINCT))?|INTERSECT(?:\s+(?:ALL|DISTINCT))?|EXCEPT(?:\s+(?:ALL|DISTINCT))?|MINUS)\b\s*/i.exec(
        after
      )
    if (setOpMatch) {
      const afterSetOp = after.slice(setOpMatch[0].length).trim()
      return !afterSetOp || isRoCleanSingleStatementBlocked(afterSetOp, failClosedOnUnknown, dialect)
    }
    if (/^(?:ORDER\s+BY|LIMIT|OFFSET|FETCH)\b/i.test(after)) {
      if (isRoSelectMutating(after, dialect) || RO_CTE_MUTATING_RE.test(after)) return true
      const topSetOpIdx = findRoTopLevelSetOpIndex(after)
      if (topSetOpIdx >= 0) {
        const setOpTail = after.slice(topSetOpIdx)
        const tailMatch =
          /^(?:UNION(?:\s+(?:ALL|DISTINCT))?|INTERSECT(?:\s+(?:ALL|DISTINCT))?|EXCEPT(?:\s+(?:ALL|DISTINCT))?|MINUS)\b\s*/i.exec(
            setOpTail
          )
        if (!tailMatch) return true
        const afterTail = setOpTail.slice(tailMatch[0].length).trim()
        return !afterTail || isRoCleanSingleStatementBlocked(afterTail, failClosedOnUnknown, dialect)
      }
      return false
    }
    return true
  }

  const firstMatch = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(clean)
  if (!firstMatch) return true
  const verb = firstMatch[1].toUpperCase()
  if (failClosedOnUnknown && !RO_HARD_BLOCK_FOLLOWING_WITH_VERBS.has(verb)) return true
  if (!RO_HARD_BLOCK_ALLOWED_VERBS.has(verb)) return true
  if (verb === 'SHOW' || verb === 'DESCRIBE' || verb === 'DESC') {
    return (
      /\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(clean) ||
      RO_OUTSIDE_REACH_AND_STATEFUL_FN_RE.test(clean) ||
      (dialect === 'clickhouse' && RO_CLICKHOUSE_OUTSIDE_REACH_FN_RE.test(clean)) ||
      (dialect === 'duckdb' && RO_DUCKDB_OUTSIDE_REACH_FN_RE.test(clean))
    )
  }
  if (verb === 'VALUES' || verb === 'TABLE') {
    return (
      /\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(clean) ||
      /\bFOR\s+(?:NO\s+KEY\s+)?UPDATE\b/i.test(clean) ||
      /\bNEXT\s+VALUE\s+FOR\b/i.test(clean) ||
      RO_OUTSIDE_REACH_AND_STATEFUL_FN_RE.test(clean) ||
      (dialect === 'clickhouse' && RO_CLICKHOUSE_OUTSIDE_REACH_FN_RE.test(clean)) ||
      (dialect === 'duckdb' && RO_DUCKDB_OUTSIDE_REACH_FN_RE.test(clean))
    )
  }
  if (verb === 'SELECT') return isRoSelectMutating(clean, dialect)
  if (verb === 'PRAGMA') {
    if (clean.includes('=')) return true
    const pragmaMatch =
      /^PRAGMA\s+(?:[A-Za-z_][A-Za-z0-9_]*\s*\.\s*)?([A-Za-z_][A-Za-z0-9_]*)(\s*\([\s\S]*\))?\s*$/i.exec(
        clean
      )
    if (!pragmaMatch) return true
    const pragmaName = pragmaMatch[1].toUpperCase()
    const hasParens = Boolean(pragmaMatch[2])
    if (RO_SQLITE_REPORTING_PRAGMAS.has(pragmaName)) return false
    if (!hasParens && RO_SQLITE_BARE_GETTER_PRAGMAS.has(pragmaName)) return false
    return true
  }
  if (verb === 'EXPLAIN') {
    const parsed = parseRoExplainOptions(clean.slice(firstMatch[0].length), dialect)
    if (parsed.hasAnalyze || parsed.hasWriteOption || parsed.hasOraclePlanWrite) return true
    return isRoCleanSingleStatementBlocked(parsed.remainder, failClosedOnUnknown, dialect)
  }
  if (verb === 'WITH') {
    if (RO_CTE_MUTATING_RE.test(clean) || /\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i.test(clean)) return true
    const parsedWith = parseRoWithCteStatement(clean)
    if (!parsedWith) return true
    if (parsedWith.cteBodies.some((body) => isRoCleanSingleStatementBlocked(body, false, dialect))) {
      return true
    }
    return isRoCleanSingleStatementBlocked(parsedWith.remainder, true, dialect)
  }
  return true
}

function isRoSingleSqlStatementBlocked(stmtText, dialect) {
  const rules = getDialectLexerRules(dialect)
  const modes = rules.backslashEscapesSingleQuote ? [false, true] : [undefined]
  for (const bsMode of modes) {
    const detail = stripCommentsAndLiteralsDetailed(stmtText, dialect, {
      preserveMysqlExecComments: true,
      literalPlaceholder: " '' ",
      identPlaceholder: ' x ',
      backslashOverride: bsMode,
    })
    if (detail.hasUnclosedQuote || detail.hasUnclosedComment) return true
    // Detect Postgres U&"..." unicode-escaped idents & ClickHouse backslash-escaped idents
    const tokens = tokenizeSqlForReadOnlyAdvisory(stmtText, dialect)
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]
      if (tok.isUnicodeEscape || tok.hasDialectEscape) return true
      if (
        tok.kind === 'quoted' &&
        tokens[i + 1]?.kind === 'punct' &&
        tokens[i + 1].text === '('
      ) {
        const probe = `${tok.text}(`
        if (
          RO_OUTSIDE_REACH_AND_STATEFUL_FN_RE.test(probe) ||
          (dialect === 'clickhouse' && RO_CLICKHOUSE_OUTSIDE_REACH_FN_RE.test(probe)) ||
          (dialect === 'duckdb' && RO_DUCKDB_OUTSIDE_REACH_FN_RE.test(probe))
        ) {
          return true
        }
      }
    }
    const parts = detail.text.includes(';') ? detail.text.split(';') : [detail.text]
    if (parts.some((part) => isRoCleanSingleStatementBlocked(part, false, dialect))) {
      return true
    }
  }
  return false
}

/**
 * Browser-safe SQL read-only hard-block classifier matching worker/Studio `isMutatingStatement`
 * parity so Side Panel avoids showing misleading "Execute Anyway" confirmation modals for SQL
 * statements that the worker will unconditionally reject on `readOnly: true` connections.
 */
export function isSqlReadOnlyHardBlocked(sql, dialect) {
  if (!sql || typeof sql !== 'string' || !sql.trim()) return false
  const d = typeof dialect === 'string' ? dialect.trim().toLowerCase() : ''
  if (NON_SQL_ADVISORY_DIALECTS.has(d)) return false
  const effectiveDialect = d || undefined
  if (hasBareCrInLineComment(sql, effectiveDialect)) return true
  if (effectiveDialect === 'mssql') {
    const batches = splitMssqlBatches(sql)
    if (batches.length === 0) return false
    return batches.some((batch) => {
      const stmts = splitSqlStatements(batch, 'mssql')
      if (stmts.length === 0) return isRoMssqlChunkHardBlocked(batch)
      return stmts.some((s) => isRoMssqlChunkHardBlocked(s.text))
    })
  }
  if (effectiveDialect === 'oracle') {
    const chunks = splitOracleSlashChunks(sql)
    const list = chunks.length > 0 ? chunks : [sql]
    return list.some((chunk) => {
      const lead = stripLeadingSqlComments(chunk, 'oracle').trimStart()
      if (RO_ORACLE_PLSQL_LEAD_RE.test(lead)) return true
      const stmts = splitSqlStatements(chunk, 'oracle')
      if (stmts.length === 0) return isRoSingleSqlStatementBlocked(chunk, 'oracle')
      return stmts.some((s) => isRoSingleSqlStatementBlocked(s.text, 'oracle'))
    })
  }
  const statements = splitSqlStatements(sql, effectiveDialect)
  if (statements.length === 0) {
    return isRoSingleSqlStatementBlocked(sql, effectiveDialect)
  }
  return statements.some((stmt) => isRoSingleSqlStatementBlocked(stmt.text, effectiveDialect))
}
