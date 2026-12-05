// src/worker/connection-identity.ts
// Deterministic physical DB target fingerprinting & safe `.datanoa/<name>.datanoa` filename derivation.

import * as path from 'node:path'
import type { ConnectionProfile } from '../protocol'
import { scrubSensitiveText } from '../shared-sql-safety.js'

const MAX_CONNECTION_TAB_BASENAME_CHARS = 80
const MAX_CONNECTION_NAME_SCAN_CHARS = 512
const OS_ILLEGAL_FILENAME_CHARS_RE = /[<>:"/\\|?*\u0000-\u001F\u007F]+/g
const OS_ILLEGAL_FILENAME_CHAR_TEST_RE = /[<>:"/\\|?*\u0000-\u001F\u007F]/
const WINDOWS_RESERVED_STEM_RE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]|conin\$|conout\$)$/i
const MANAGED_STUDIO_DOC_DIR = '.datanoa'
const MANAGED_STUDIO_DOC_EXT = '.datanoa'

function trimDotsAndWhitespaceLinear(value: string): string {
  let start = 0
  let end = value.length
  while (start < end) {
    const code = value.charCodeAt(start)
    if (code === 0x2e || code <= 0x20 || /\s/.test(value[start])) {
      start += 1
    } else {
      break
    }
  }
  while (end > start) {
    const code = value.charCodeAt(end - 1)
    if (code === 0x2e || code <= 0x20 || /\s/.test(value[end - 1])) {
      end -= 1
    } else {
      break
    }
  }
  return value.slice(start, end)
}

const DEFAULT_PORTS_BY_DRIVER: Partial<Record<string, number>> = {
  postgres: 5432,
  cockroachdb: 26257,
  mysql: 3306,
  mariadb: 3306,
  mssql: 1433,
  oracle: 1521,
  mongodb: 27017,
  redis: 6379,
  clickhouse: 8123,
  elasticsearch: 9200,
  neo4j: 7687,
  cassandra: 9042,
  scylladb: 9042,
  snowflake: 443,
  bigquery: 443,
  couchbase: 8091,
  influxdb: 8086,
}

function normalizeHostToken(rawHost: string): string {
  const lowered = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!lowered || lowered === 'localhost' || lowered === '::1' || lowered === '0.0.0.0') {
    return '127.0.0.1'
  }
  return lowered
}

function parsePositivePort(rawPort: unknown): number {
  if (typeof rawPort === 'number' && Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535) {
    return Math.trunc(rawPort)
  }
  if (typeof rawPort === 'string' && rawPort.trim().length > 0) {
    const parsed = Number(rawPort.trim())
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) {
      return Math.trunc(parsed)
    }
  }
  return 0
}

function normalizePortValue(rawPort: unknown, driver: string): number {
  return parsePositivePort(rawPort) || (DEFAULT_PORTS_BY_DRIVER[driver] ?? 0)
}

function normalizeFilePathToken(rawPath: string): string {
  const trimmed = rawPath.trim()
  if (!trimmed) return ''
  const resolved = path.resolve(trimmed).replace(/\\/g, '/')
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function parseUrlTargetParts(
  rawUrl: string,
  driver: string
): { host: string; port: number; database: string; protocol: string } | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    const protocol = parsed.protocol.replace(/:$/, '').toLowerCase()
    const host = normalizeHostToken(parsed.hostname)
    const port = parsed.port ? normalizePortValue(parsed.port, driver) : normalizePortValue(undefined, driver)
    const rawPath = parsed.pathname.replace(/^\/+/, '')
    let database = rawPath
    try {
      database = decodeURIComponent(rawPath)
    } catch {
      database = rawPath
    }
    return { host, port, database: database.trim(), protocol }
  } catch {
    return null
  }
}

function parseMongoUrlTargetParts(
  rawUrl: string
): { protocol: string; hostsKey: string; database: string } | null {
  const trimmed = rawUrl.trim()
  const match = /^(mongodb(?:\+srv)?):\/\/([^/?#]+)(?:\/([^?#]*))?/i.exec(trimmed)
  if (!match) return null
  const protocol = match[1].toLowerCase()
  const authority = match[2]
  const atIdx = authority.lastIndexOf('@')
  const hostListRaw = atIdx >= 0 ? authority.slice(atIdx + 1) : authority
  const defaultPort = protocol === 'mongodb+srv' ? 0 : 27017
  const normalizedHosts = hostListRaw
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const bracketMatch = /^\[([^\]]+)\](?::(\d+))?$/.exec(segment)
      if (bracketMatch) {
        const h = normalizeHostToken(bracketMatch[1])
        const p = bracketMatch[2] ? normalizePortValue(bracketMatch[2], 'mongodb') : defaultPort
        return p > 0 ? `${h}:${p}` : h
      }
      const colonIdx = segment.lastIndexOf(':')
      const rawHost = colonIdx >= 0 ? segment.slice(0, colonIdx) : segment
      const rawPort = colonIdx >= 0 ? segment.slice(colonIdx + 1) : undefined
      const h = normalizeHostToken(rawHost)
      const p = rawPort ? normalizePortValue(rawPort, 'mongodb') : defaultPort
      return p > 0 ? `${h}:${p}` : h
    })
    .filter(Boolean)
    .sort()
  if (normalizedHosts.length === 0) return null
  const rawDbSegment = (match[3] || '').replace(/^\/+/, '')
  let decodedDb = rawDbSegment
  try {
    decodedDb = decodeURIComponent(rawDbSegment)
  } catch {
    decodedDb = rawDbSegment
  }
  const database = decodedDb.trim().toLowerCase()
  return { protocol, hostsKey: normalizedHosts.join(','), database }
}

function normalizeSshTunnelFingerprint(profile: Partial<ConnectionProfile>): string {
  if (!profile.sshEnabled) return ''
  const parts: string[] = []
  const jumps = Array.isArray(profile.sshJumpHosts) ? profile.sshJumpHosts : []
  for (const hop of jumps) {
    if (!hop || typeof hop.host !== 'string' || !hop.host.trim()) continue
    const hopPort =
      typeof hop.port === 'number' && Number.isFinite(hop.port) && hop.port > 0 ? Math.trunc(hop.port) : 22
    parts.push(`${normalizeHostToken(hop.host)}:${hopPort}`)
  }
  if (typeof profile.sshHost === 'string' && profile.sshHost.trim()) {
    const sshPort =
      typeof profile.sshPort === 'number' && Number.isFinite(profile.sshPort) && profile.sshPort > 0
        ? Math.trunc(profile.sshPort)
        : 22
    parts.push(`${normalizeHostToken(profile.sshHost)}:${sshPort}`)
  }
  return parts.length > 0 ? `|ssh=${parts.join('>')}` : ''
}

/**
 * Computes a deterministic, credential-free physical DB target fingerprint used to prevent opening
 * two Studio tabs pointing to the exact same physical database in the same workspace.
 */
export function computePhysicalTargetKey(profile: Partial<ConnectionProfile> | null | undefined): string {
  if (!profile || typeof profile.driver !== 'string' || !profile.driver.trim()) return ''
  const driver = profile.driver.trim().toLowerCase()
  const sshSuffix = normalizeSshTunnelFingerprint(profile)

  if (driver === 'sqlite' || driver === 'duckdb') {
    const fileToken = normalizeFilePathToken(profile.filePath || profile.database || '')
    return fileToken ? `${driver}|file=${fileToken}` : ''
  }

  if (driver === 'd1') {
    const accountId = (profile.d1AccountId || '').trim().toLowerCase()
    const dbId = (profile.d1DatabaseId || profile.database || '').trim().toLowerCase()
    return accountId || dbId ? `d1|acct=${accountId}|db=${dbId}` : ''
  }

  if (driver === 'libsql') {
    const urlStr = (profile.url || '').trim()
    if (urlStr) {
      if (/^file:/i.test(urlStr)) {
        const filePath = urlStr.replace(/^file:(\/\/)?/i, '')
        return `libsql|file=${normalizeFilePathToken(filePath)}`
      }
      const parsed = parseUrlTargetParts(urlStr, driver)
      if (parsed) {
        return `libsql|${parsed.protocol}|${parsed.host}:${parsed.port}/${parsed.database}${sshSuffix}`
      }
      const scrubbedRaw = scrubSensitiveText(
        urlStr
          .replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@?#\s]+@/i, '$1')
          .replace(/[?#][\s\S]*$/, ''),
        { stripOpaqueFragment: true }
      ).toLowerCase()
      return `libsql|raw=${scrubbedRaw}${sshSuffix}`
    }
    const fileToken = normalizeFilePathToken(profile.filePath || profile.database || '')
    return fileToken ? `libsql|file=${fileToken}` : ''
  }

  const parsedUrl = typeof profile.url === 'string' && profile.url.trim()
    ? parseUrlTargetParts(profile.url, driver)
    : null

  const host =
    typeof profile.host === 'string' && profile.host.trim()
      ? normalizeHostToken(profile.host)
      : parsedUrl?.host || (driver === 'redis' || driver === 'postgres' || driver === 'mysql' || driver === 'mariadb' ? '127.0.0.1' : '')
  const port = parsePositivePort(profile.port) || parsedUrl?.port || normalizePortValue(undefined, driver)

  if (driver === 'redis') {
    const redisDb =
      typeof profile.redisDb === 'number' && Number.isFinite(profile.redisDb)
        ? Math.max(0, Math.min(15, Math.trunc(profile.redisDb)))
        : parsedUrl?.database && /^\d+$/.test(parsedUrl.database)
          ? Math.max(0, Math.min(15, Math.trunc(Number(parsedUrl.database))))
          : 0
    return host ? `redis|${host}:${port}/db=${redisDb}${sshSuffix}` : ''
  }

  if (driver === 'mongodb') {
    const mongoUrl =
      typeof profile.url === 'string' && profile.url.trim()
        ? parseMongoUrlTargetParts(profile.url)
        : null
    const dbName = (profile.database || mongoUrl?.database || parsedUrl?.database || '')
      .trim()
      .toLowerCase()
    if (mongoUrl) {
      return `mongodb|${mongoUrl.protocol}|${mongoUrl.hostsKey}/${dbName}${sshSuffix}`
    }
    if (parsedUrl) {
      return `mongodb|${parsedUrl.protocol}|${parsedUrl.host}:${parsedUrl.port}/${dbName}${sshSuffix}`
    }
    return host ? `mongodb|${host}:${port}/${dbName}${sshSuffix}` : ''
  }

  const dbName = (profile.database || parsedUrl?.database || '').trim()
  const normalizedDb =
    driver === 'mssql' || driver === 'mysql' || driver === 'mariadb' || driver === 'oracle'
      ? dbName.toLowerCase()
      : dbName
  if (!host && !normalizedDb) {
    if (profile.filePath) {
      return `${driver}|file=${normalizeFilePathToken(profile.filePath)}`
    }
    return ''
  }
  return `${driver}|${host}:${port}/${normalizedDb}${sshSuffix}`
}

/**
 * Sanitizes a connection display name into a readable, cross-platform safe `.datanoa` basename.
 * Preserves Unicode letters (including Vietnamese diacritics) and spaces while blocking OS-illegal
 * characters, path traversal, trailing dots/spaces, and Windows reserved device names.
 */
export function sanitizeConnectionTabBaseName(
  rawName: unknown,
  fallbackId?: string,
  maxChars = MAX_CONNECTION_TAB_BASENAME_CHARS
): string {
  const input = typeof rawName === 'string' ? rawName.slice(0, MAX_CONNECTION_NAME_SCAN_CHARS) : ''
  let cleaned = trimDotsAndWhitespaceLinear(
    input
      .normalize('NFC')
      .replace(OS_ILLEGAL_FILENAME_CHARS_RE, ' ')
      .replace(/\s+/g, ' ')
  )

  // Strip redundant `.datanoa` suffix if user literally named the connection `foo.datanoa`.
  if (cleaned.toLowerCase().endsWith(MANAGED_STUDIO_DOC_EXT)) {
    cleaned = trimDotsAndWhitespaceLinear(cleaned.slice(0, -MANAGED_STUDIO_DOC_EXT.length))
  }

  const effectiveCap = Math.max(8, Math.min(MAX_CONNECTION_TAB_BASENAME_CHARS, Math.trunc(maxChars)))
  if (cleaned.length > effectiveCap) {
    cleaned = trimDotsAndWhitespaceLinear(cleaned.slice(0, effectiveCap))
  }

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    const fallbackSuffix = typeof fallbackId === 'string' && fallbackId.trim()
      ? fallbackId.replace(/[^A-Za-z0-9_-]/g, '').slice(-8)
      : 'connection'
    cleaned = `Connection ${fallbackSuffix || 'studio'}`
  }

  // Check Windows reserved DOS device stem (including prefix before first dot, e.g. `CON.prod`)
  // AFTER truncation & trailing-dot trim so `"CON....x"` cannot truncate back down to `"CON"`.
  const firstDotIdx = cleaned.indexOf('.')
  const stem = (firstDotIdx >= 0 ? cleaned.slice(0, firstDotIdx) : cleaned).trim()
  if (WINDOWS_RESERVED_STEM_RE.test(stem)) {
    const suffix = ' DB'
    const prefixBase = firstDotIdx >= 0
      ? `${stem}${suffix}${cleaned.slice(firstDotIdx)}`
      : `${cleaned}${suffix}`
    cleaned =
      prefixBase.length <= effectiveCap
        ? prefixBase
        : `${stem}${suffix}`.slice(0, effectiveCap)
  }

  return trimDotsAndWhitespaceLinear(cleaned) || 'studio'
}

function cleanDisambiguationToken(suffixToken: string): string {
  return (
    trimDotsAndWhitespaceLinear(
      suffixToken.replace(OS_ILLEGAL_FILENAME_CHARS_RE, ' ').replace(/\s+/g, ' ')
    ).slice(0, 24) || 'dup'
  )
}

function appendDisambiguationSuffix(
  baseName: string,
  suffixToken: string,
  fallbackId?: string
): string {
  const cleanToken = cleanDisambiguationToken(suffixToken)
  const suffix = ` (${cleanToken})`
  const maxBaseLen = Math.max(8, MAX_CONNECTION_TAB_BASENAME_CHARS - suffix.length)
  const trimmedBase = sanitizeConnectionTabBaseName(baseName, fallbackId, maxBaseLen)
  return sanitizeConnectionTabBaseName(`${trimmedBase}${suffix}`, fallbackId)
}

export function buildManagedStudioDocRelPath(baseName: string): string {
  const safeBase = sanitizeConnectionTabBaseName(baseName)
  return `${MANAGED_STUDIO_DOC_DIR}/${safeBase}${MANAGED_STUDIO_DOC_EXT}`
}

/**
 * Checks whether a managed `.datanoa/<name>.datanoa` path still matches the connection profile's
 * current sanitized display name (either exact match or a valid disambiguated `<name> (<suffix>)`
 * produced by `resolveUniqueManagedDocRelPath`, including names truncated to fit the 80-char cap).
 * Single source of truth used by `openStudioDocumentInOrca`, `studio.registerTab`, and `studio.heartbeatTab`.
 */
export function doesManagedDocPathMatchProfile(
  docPath: string,
  profile: Pick<ConnectionProfile, 'id' | 'name'> &
    Partial<Pick<ConnectionProfile, 'driver' | 'database' | 'port'>>
): boolean {
  const normalized = normalizeManagedStudioDocPath(docPath)
  if (!normalized) return false
  const baseName = sanitizeConnectionTabBaseName(profile.name, profile.id)
  const expectedBase = baseName.toLowerCase()
  const actualBase = path.basename(normalized, MANAGED_STUDIO_DOC_EXT).toLowerCase()
  if (actualBase === expectedBase) return true

  const suffixMatch = /\s\(([^()]{1,24})\)$/.exec(actualBase)
  if (!suffixMatch) return false
  const token = suffixMatch[1]
  const isNumericCollision = /^(?:[2-9]|[1-9]\d)$/.test(token)
  const shortId = ((profile.id || 'dup').replace(/[^A-Za-z0-9]/g, '').slice(-8) || 'dup').toLowerCase()
  const hintToken =
    typeof profile.driver === 'string' && profile.driver.trim()
      ? cleanDisambiguationToken(buildConnectionDisambiguationHint(profile)).toLowerCase()
      : ''
  if (!isNumericCollision && token !== shortId && (!hintToken || token !== hintToken)) {
    return false
  }
  return appendDisambiguationSuffix(baseName, token, profile.id).toLowerCase() === actualBase
}

/**
 * Validates that a relative path is a flat managed `.datanoa/<filename>.datanoa` document
 * with zero traversal segments, subdirectories, or illegal characters.
 */
export function normalizeManagedStudioDocPath(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '')
  if (!trimmed.toLowerCase().startsWith(`${MANAGED_STUDIO_DOC_DIR}/`)) return ''
  const fileName = trimmed.slice(MANAGED_STUDIO_DOC_DIR.length + 1)
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('\0')) {
    return ''
  }
  if (fileName === '.' || fileName === '..' || fileName.startsWith('..')) return ''
  if (!fileName.toLowerCase().endsWith(MANAGED_STUDIO_DOC_EXT)) return ''
  if (fileName.length <= MANAGED_STUDIO_DOC_EXT.length) return ''
  if (OS_ILLEGAL_FILENAME_CHAR_TEST_RE.test(fileName)) return ''
  return `${MANAGED_STUDIO_DOC_DIR}/${fileName}`
}

/**
 * Derives a short disambiguation hint for colliding connection names (e.g. `postgres-5432` or `db-2`).
 */
export function buildConnectionDisambiguationHint(profile: Partial<ConnectionProfile>): string {
  const driver = typeof profile.driver === 'string' ? profile.driver.trim().toLowerCase() : 'db'
  if (profile.database && profile.database.trim()) {
    const dbPart = sanitizeConnectionTabBaseName(profile.database.trim()).slice(0, 20)
    if (dbPart) return `${driver}-${dbPart}`
  }
  if (typeof profile.port === 'number' && Number.isFinite(profile.port) && profile.port > 0) {
    return `${driver}-${Math.trunc(profile.port)}`
  }
  if (typeof profile.id === 'string' && profile.id.trim().length > 0) {
    return `${driver}-${profile.id.replace(/[^A-Za-z0-9]/g, '').slice(-6)}`
  }
  return driver
}

/**
 * Resolves a unique `.datanoa/<name>.datanoa` relative path for `profile`, checking an occupancy
 * callback (return `true` if `candidateRelPath` is already owned by a *different* connectionId).
 */
export function resolveUniqueManagedDocRelPath(
  profile: Partial<ConnectionProfile>,
  isOwnedByAnotherConnection: (candidateRelPath: string) => boolean
): string {
  const baseName = sanitizeConnectionTabBaseName(profile.name, profile.id)
  const primary = buildManagedStudioDocRelPath(baseName)
  if (!isOwnedByAnotherConnection(primary)) {
    return primary
  }

  const hint = buildConnectionDisambiguationHint(profile)
  const hintedBase = appendDisambiguationSuffix(baseName, hint, profile.id)
  const hinted = buildManagedStudioDocRelPath(hintedBase)
  if (!isOwnedByAnotherConnection(hinted)) {
    return hinted
  }

  for (let idx = 2; idx <= 99; idx += 1) {
    const numberedBase = appendDisambiguationSuffix(baseName, String(idx), profile.id)
    const numbered = buildManagedStudioDocRelPath(numberedBase)
    if (!isOwnedByAnotherConnection(numbered)) {
      return numbered
    }
  }

  const shortId = (profile.id || 'dup').replace(/[^A-Za-z0-9]/g, '').slice(-8) || 'dup'
  return buildManagedStudioDocRelPath(appendDisambiguationSuffix(baseName, shortId, profile.id))
}
