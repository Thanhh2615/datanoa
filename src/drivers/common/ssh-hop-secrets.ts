// Per-hop SSH keyring secret management and full-chain prefix-closed SSRF guard (C2).

import * as path from 'node:path'
import type {
  ConnectionProfile,
  ConnectionProfileInput,
  SshJumpHopSecret,
  SshJumpHostProfile,
} from '../../protocol'
import { SUPPORTED_DRIVERS } from './connection-uri'
import { getDefaultPortForDriver } from './engine-catalog'
import { getByodDefaultPort, isByodDriverId } from '../driver-manager'

export const MAX_SSH_JUMP_HOPS = 8
export const SSH_HOP_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

const BASE_SECRET_PREFIXES = ['pwd', 'tok', 'sslkey', 'sshpass', 'sshpwd'] as const

export interface SecretsVaultLike {
  get(key: string): Promise<string | null | undefined>
  set(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}

export type ChainSecretReuseTarget =
  | { kind: 'hop'; hopIndex: number }
  | { kind: 'bastion' }

function assertValidHopId(hopId: string): string {
  const trimmed = typeof hopId === 'string' ? hopId.trim() : ''
  if (!SSH_HOP_ID_RE.test(trimmed)) {
    throw new Error(`Invalid SSH jump hopId "${String(hopId)}"`)
  }
  return trimmed
}

function getLegacyHopPasswordSecretKey(connId: string, hopId: string): string {
  return `sshhop_pwd_${connId}_${assertValidHopId(hopId)}`
}

function getLegacyHopPassphraseSecretKey(connId: string, hopId: string): string {
  return `sshhop_pass_${connId}_${assertValidHopId(hopId)}`
}

/**
 * Returns the unambiguous tuple-encoded keyring key for an intermediate SSH jump hop password.
 */
export function getHopPasswordSecretKey(connId: string, hopId: string): string {
  return `sshhop_v2_pwd_${connId.length}_${connId}_${assertValidHopId(hopId)}`
}

/**
 * Returns the unambiguous tuple-encoded keyring key for an intermediate SSH jump hop private-key passphrase.
 */
export function getHopPassphraseSecretKey(connId: string, hopId: string): string {
  return `sshhop_v2_pass_${connId.length}_${connId}_${assertValidHopId(hopId)}`
}

/**
 * Persists or clears per-hop SSH passwords/passphrases in `orca.secrets`.
 */
export async function saveHopSecrets(
  vault: SecretsVaultLike,
  connId: string,
  hopIds: readonly string[],
  secretsMap: Readonly<Record<string, SshJumpHopSecret>> | undefined,
  assertSecureStorage?: () => Promise<void>
): Promise<void> {
  if (!connId || !secretsMap) return
  let checkedStorage = false
  for (const rawHopId of hopIds) {
    const hopId = assertValidHopId(rawHopId)
    const entry = secretsMap[hopId]
    if (!entry) continue
    if (entry.password !== undefined) {
      if (entry.password) {
        if (!checkedStorage && assertSecureStorage) {
          await assertSecureStorage()
          checkedStorage = true
        }
        await vault.set(getHopPasswordSecretKey(connId, hopId), entry.password)
      } else {
        await vault.delete(getHopPasswordSecretKey(connId, hopId))
        await vault.delete(getLegacyHopPasswordSecretKey(connId, hopId))
      }
    }
    if (entry.passphrase !== undefined) {
      if (entry.passphrase) {
        if (!checkedStorage && assertSecureStorage) {
          await assertSecureStorage()
          checkedStorage = true
        }
        await vault.set(getHopPassphraseSecretKey(connId, hopId), entry.passphrase)
      } else {
        await vault.delete(getHopPassphraseSecretKey(connId, hopId))
        await vault.delete(getLegacyHopPassphraseSecretKey(connId, hopId))
      }
    }
  }
}

/**
 * Reads all stored per-hop secrets for the profile's `sshJumpHosts` (with legacy key fallback).
 */
export async function getHopSecrets(
  vault: SecretsVaultLike,
  connId: string,
  jumpHosts: readonly SshJumpHostProfile[] | undefined
): Promise<Record<string, SshJumpHopSecret>> {
  if (!connId || !Array.isArray(jumpHosts) || jumpHosts.length === 0) {
    return {}
  }
  const result: Record<string, SshJumpHopSecret> = {}
  await Promise.all(
    jumpHosts.map(async (hop) => {
      if (!SSH_HOP_ID_RE.test(hop.hopId)) return
      const [v2Pwd, v2Pass] = await Promise.all([
        vault.get(getHopPasswordSecretKey(connId, hop.hopId)),
        vault.get(getHopPassphraseSecretKey(connId, hop.hopId)),
      ])
      const password = v2Pwd ?? (await vault.get(getLegacyHopPasswordSecretKey(connId, hop.hopId)))
      const passphrase =
        v2Pass ?? (await vault.get(getLegacyHopPassphraseSecretKey(connId, hop.hopId)))
      if (password || passphrase) {
        result[hop.hopId] = {
          ...(password ? { password } : {}),
          ...(passphrase ? { passphrase } : {}),
        }
      }
    })
  )
  return result
}

function throwFirstRejected(results: readonly PromiseSettledResult<unknown>[]): void {
  for (const res of results) {
    if (res.status === 'rejected') {
      throw res.reason
    }
  }
}

/**
 * Deletes all per-hop secrets (v2 and legacy `sshhop_pwd_*` / `sshhop_pass_*`) for the specified `hopIds`.
 */
export async function deleteHopSecrets(
  vault: SecretsVaultLike,
  connId: string,
  hopIds: readonly string[] = []
): Promise<void> {
  if (!connId || hopIds.length === 0) return
  const results = await Promise.allSettled(
    hopIds.flatMap((rawHopId) => {
      if (!SSH_HOP_ID_RE.test(rawHopId)) return []
      return [
        vault.delete(getHopPasswordSecretKey(connId, rawHopId)),
        vault.delete(getHopPassphraseSecretKey(connId, rawHopId)),
        vault.delete(getLegacyHopPasswordSecretKey(connId, rawHopId)),
        vault.delete(getLegacyHopPassphraseSecretKey(connId, rawHopId)),
      ]
    })
  )
  throwFirstRejected(results)
}

/**
 * Purges all base connection secrets (`pwd_`, `tok_`, `sslkey_`, `sshpass_`, `sshpwd_`)
 * plus every per-hop secret (`sshhop_v2_*` and legacy `sshhop_*`) for the given `hopIds`.
 * Required because `SecretsApi` does not expose `keys()`.
 */
export async function deleteSecret(
  vault: SecretsVaultLike,
  connId: string,
  hopIds: readonly string[] = []
): Promise<void> {
  if (!connId) return
  const results = await Promise.allSettled([
    ...BASE_SECRET_PREFIXES.map((prefix) => vault.delete(`${prefix}_${connId}`)),
    deleteHopSecrets(vault, connId, hopIds),
  ])
  throwFirstRejected(results)
}

/**
 * Copies per-hop secrets from one connection ID to another when duplicating a connection.
 */
export async function copyHopSecrets(
  vault: SecretsVaultLike,
  sourceConnId: string,
  targetConnId: string,
  hopIds: readonly string[],
  assertSecureStorage?: () => Promise<void>
): Promise<void> {
  if (!sourceConnId || !targetConnId || sourceConnId === targetConnId || hopIds.length === 0) {
    return
  }
  const toWrite: Array<{ key: string; value: string }> = []
  const readResults = await Promise.allSettled(
    hopIds.map(async (rawHopId) => {
      if (!SSH_HOP_ID_RE.test(rawHopId)) return
      const [v2PwdRes, v2PassRes] = await Promise.allSettled([
        vault.get(getHopPasswordSecretKey(sourceConnId, rawHopId)),
        vault.get(getHopPassphraseSecretKey(sourceConnId, rawHopId)),
      ])
      throwFirstRejected([v2PwdRes, v2PassRes])
      const v2Pwd = v2PwdRes.status === 'fulfilled' ? v2PwdRes.value : undefined
      const v2Pass = v2PassRes.status === 'fulfilled' ? v2PassRes.value : undefined
      const [legacyPwdRes, legacyPassRes] = await Promise.allSettled([
        v2Pwd !== null && v2Pwd !== undefined
          ? Promise.resolve(v2Pwd)
          : vault.get(getLegacyHopPasswordSecretKey(sourceConnId, rawHopId)),
        v2Pass !== null && v2Pass !== undefined
          ? Promise.resolve(v2Pass)
          : vault.get(getLegacyHopPassphraseSecretKey(sourceConnId, rawHopId)),
      ])
      throwFirstRejected([legacyPwdRes, legacyPassRes])
      const pwd = legacyPwdRes.status === 'fulfilled' ? legacyPwdRes.value : undefined
      const pass = legacyPassRes.status === 'fulfilled' ? legacyPassRes.value : undefined
      if (pwd) toWrite.push({ key: getHopPasswordSecretKey(targetConnId, rawHopId), value: pwd })
      if (pass) toWrite.push({ key: getHopPassphraseSecretKey(targetConnId, rawHopId), value: pass })
    })
  )
  throwFirstRejected(readResults)
  if (toWrite.length === 0) return
  if (assertSecureStorage) await assertSecureStorage()
  const writeResults = await Promise.allSettled(
    toWrite.map(({ key, value }) => vault.set(key, value))
  )
  throwFirstRejected(writeResults)
}

export function normalizeCanonicalHost(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim().toLowerCase()
  return trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed
}

function normalizePathCompare(rawPath: string): string {
  const resolved = path.resolve(rawPath).replace(/[\\/]+$/, '')
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved || '/'
}

export interface CanonicalDbTarget {
  driver: string
  scheme: string
  host: string
  port: number
  filePath: string
  d1AccountId: string
  rawFallback: string
}

export const HOST_PORT_ONLY_DRIVERS: ReadonlySet<string> = new Set([
  'postgres',
  'cockroachdb',
  'mysql',
  'mariadb',
  'cassandra',
])

function parseSnowflakeAccountOption(
  rawOptions: unknown
): { ok: true; account: string } | { ok: false } {
  if (rawOptions === undefined || rawOptions === null) {
    return { ok: true, account: '' }
  }
  if (typeof rawOptions !== 'string') {
    return { ok: false }
  }
  const trimmed = rawOptions.trim()
  if (!trimmed) {
    return { ok: true, account: '' }
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false }
      }
      const matches: Array<[string, unknown]> = []
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
        if (k.trim().toLowerCase() === 'account') {
          matches.push([k, v])
        }
      }
      if (matches.length === 0) return { ok: true, account: '' }
      if (matches.length > 1) return { ok: false }
      const [key, val] = matches[0]
      if (key !== 'account' || typeof val !== 'string') return { ok: false }
      const normalized = normalizeCanonicalHost(val)
      return normalized ? { ok: true, account: normalized } : { ok: false }
    } catch {
      return { ok: false }
    }
  }

  // Exact quote-aware `,`/`;`/`\n`/`\r` tokenizer matching BYOD `parseKeyValueOrJsonOptions`
  const pairs: string[] = []
  let cur = ''
  let quote = ''
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (quote) {
      cur += ch
      if (ch === quote && trimmed[i - 1] !== '\\') quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      cur += ch
      continue
    }
    if (ch === ',' || ch === ';' || ch === '\n' || ch === '\r') {
      if (cur.trim()) pairs.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  if (quote) return { ok: false }
  if (cur.trim()) pairs.push(cur.trim())

  const accountMatches: Array<{ key: string; val: string }> = []
  for (const part of pairs) {
    const eqIdx = part.indexOf('=')
    if (eqIdx <= 0) continue
    const key = part.slice(0, eqIdx).trim()
    let val = part.slice(eqIdx + 1).trim()
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      if (val.length >= 2) val = val.slice(1, -1)
    } else if (/(?:^|&)account\s*=/i.test(val)) {
      // Fail closed on `&account=` query-style ambiguity
      return { ok: false }
    }
    if (key.toLowerCase() === 'account') {
      accountMatches.push({ key, val })
    }
  }
  if (accountMatches.length === 0) return { ok: true, account: '' }
  if (accountMatches.length > 1) return { ok: false }
  if (accountMatches[0].key !== 'account') return { ok: false }
  const normalized = normalizeCanonicalHost(accountMatches[0].val)
  return normalized ? { ok: true, account: normalized } : { ok: false }
}

function normalizeCanonicalScheme(rawScheme: string, driver: string): string {
  const s = rawScheme.trim().toLowerCase()
  if (s === 'clickhouses:') return 'https:'
  if (s === 'clickhouse:') return 'http:'
  if (s === 'postgresql:' || s === 'postgres:') return 'postgres'
  if (s === 'cockroach:' || s === 'cockroachdb:') return 'cockroachdb'
  if (s === 'sqlserver:' || s === 'mssql:') return 'mssql'
  if (s === 'oracledb:' || s === 'oracle:') return 'oracle'
  if (s === 'mysql:') return 'mysql'
  if (s === 'mariadb:') return 'mariadb'
  if (s === 'mongodb:') return 'mongodb'
  if (s === 'redis:') return 'redis'
  return s || driver
}

function parsePositivePort(raw: unknown): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 65535) {
    return raw
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const num = Number(raw.trim())
    if (Number.isInteger(num) && num >= 1 && num <= 65535) return num
  }
  return 0
}

const ADO_NET_VALUE_CLOSERS: Readonly<Record<string, string>> = { '{': '}', '"': '"', "'": "'" }

export interface AdoNetParseDiagnostics {
  unterminated: boolean
  malformed?: boolean
}

/**
 * Parses an ADO.NET connection string into lower-cased `[key, value]` pairs using the exact state
 * machine of `@tediousjs/connection-string` (shipped in `vendor/mssql.js`):
 * - Skips ALL Unicode whitespace (`!ch.trim()`) before keys and values (and empty `;` between keys).
 * - Honors `==` escaped `=` inside keys (e.g. `Database==="..."` -> key `database=`).
 * - Honors `{...}` (`}}` -> `}`), `"..."` (`""` -> `"`), `'...'` (`''` -> `'`) value quoting,
 *   preserving inner whitespace on quoted values while trimming unquoted values.
 * - Flags `diagnostics.unterminated` / `diagnostics.malformed` on unclosed quotes, trailing non-ws
 *   garbage after a closing quote, or empty keys (`=val`) so security callers fail closed.
 */
export function parseMssqlAdoNetKeyValues(
  rawUrl: string,
  diagnostics?: AdoNetParseDiagnostics
): Array<[string, string]> {
  const pairs: Array<[string, string]> = []
  const st: {
    mode: 'key' | 'value'
    started: boolean
    quoteClosed: boolean
    quoted: boolean
    closer: string
    buf: string
    currentKey: string
  } = {
    mode: 'key',
    started: false,
    quoteClosed: false,
    quoted: false,
    closer: '',
    buf: '',
    currentKey: '',
  }

  const flush = (): void => {
    const token = st.quoted ? st.buf : st.buf.trim()
    if (st.mode === 'key') {
      st.currentKey = token.toLowerCase()
      st.mode = 'value'
    } else {
      pairs.push([st.currentKey, token])
      st.currentKey = ''
      st.mode = 'key'
    }
    st.started = false
    st.quoteClosed = false
    st.quoted = false
    st.closer = ''
    st.buf = ''
  }

  for (let p = 0; p < rawUrl.length; p++) {
    const ch = rawUrl.charAt(p)
    const term = st.mode === 'key' ? '=' : ';'
    if (st.quoteClosed) {
      if (ch === term) {
        flush()
      } else if (ch.trim()) {
        if (diagnostics) diagnostics.malformed = true
        return pairs
      }
      continue
    }
    if (!st.started && (!ch.trim() || (st.mode === 'key' && ch === ';'))) {
      continue
    }
    if (!st.started && st.mode === 'value' && Object.prototype.hasOwnProperty.call(ADO_NET_VALUE_CLOSERS, ch)) {
      st.started = true
      st.quoted = true
      st.closer = ADO_NET_VALUE_CLOSERS[ch]
      continue
    }
    st.started = true
    if (st.quoted && ch === st.closer) {
      if (rawUrl.charAt(p + 1) === ch) {
        st.buf += ch
        p++
      } else {
        st.quoteClosed = true
      }
      continue
    }
    if (!st.quoted && ch === term) {
      if (st.mode === 'key' && rawUrl.charAt(p + 1) === ch) {
        st.buf += ch
        p++
      } else {
        if (st.mode === 'key' && st.buf === '') {
          if (diagnostics) diagnostics.malformed = true
          return pairs
        }
        flush()
      }
      continue
    }
    st.buf += ch
  }

  if (st.quoted && !st.quoteClosed) {
    if (diagnostics) {
      diagnostics.unterminated = true
      diagnostics.malformed = true
    }
    return pairs
  }
  if (st.mode === 'value') {
    flush()
  }
  return pairs
}

export function parseAdoNetServerEndpoint(rawServer: string): {
  host: string
  port: number
  instanceName: string
} {
  let s = rawServer.trim().replace(/^(?:tcp|np|lpc):/i, '').trim()
  if (!s) return { host: '', port: 0, instanceName: '' }
  let port = 0
  const commaIdx = s.lastIndexOf(',')
  if (commaIdx > 0) {
    const maybePort = parsePositivePort(s.slice(commaIdx + 1))
    if (maybePort > 0) {
      port = maybePort
      s = s.slice(0, commaIdx).trim()
    }
  }
  let instanceName = ''
  const slashIdx = s.indexOf('\\')
  if (slashIdx > 0) {
    instanceName = s.slice(slashIdx + 1).trim().toLowerCase()
    s = s.slice(0, slashIdx).trim()
  }
  const host = normalizeCanonicalHost(s)
  return { host, port, instanceName }
}

function extractOracleRawConnectHosts(rawConnect: string): string[] {
  const hosts: string[] = []
  const tnsHostRe = /\(\s*HOST\s*=\s*([^)\s]+)\s*\)/gi
  let m: RegExpExecArray | null
  while ((m = tnsHostRe.exec(rawConnect)) !== null) {
    const h = normalizeCanonicalHost(m[1])
    if (h) hosts.push(h)
  }
  if (hosts.length > 0) return hosts
  const stripped = rawConnect.trim().replace(/^\/\//, '')
  const slashIdx = stripped.indexOf('/')
  const authority = slashIdx >= 0 ? stripped.slice(0, slashIdx) : stripped
  const bracketMatch = /^\[([^\]]+)\](?::(\d+))?$/.exec(authority)
  if (bracketMatch) {
    const h = normalizeCanonicalHost(bracketMatch[1])
    if (h) hosts.push(h)
    return hosts
  }
  const colonIdx = authority.lastIndexOf(':')
  const hostPart = colonIdx >= 0 ? authority.slice(0, colonIdx) : authority
  const h = normalizeCanonicalHost(hostPart)
  if (h) hosts.push(h)
  return hosts
}

export function resolveLibsqlEndpointCandidate(profile: ConnectionProfileInput): string {
  let raw = typeof profile.url === 'string' ? profile.url.trim() : ''
  const wantsPlaintext = profile.ssl === false || profile.sslMode === 'disable'
  const preferredProto = wantsPlaintext ? 'http' : 'https'
  if (!raw && typeof profile.host === 'string' && profile.host.trim().length > 0) {
    const host = profile.host.trim()
    const isDefaultPort =
      !profile.port ||
      (preferredProto === 'https' && profile.port === 443) ||
      (preferredProto === 'http' && profile.port === 80)
    raw = isDefaultPort
      ? `${preferredProto}://${host}`
      : `${preferredProto}://${host}:${profile.port}`
  }
  if (!raw) return ''
  if (/^libsql:\/\//i.test(raw) && wantsPlaintext) {
    return raw.replace(/^libsql:\/\//i, 'http://')
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    return `${preferredProto}://${raw}`
  }
  return raw
}

/**
 * Single source of truth for canonical DB target resolution across `canReuseStoredSecretForTarget`
 * and `canReuseStoredChainSecret`, matching every driver's real `url` vs `host`/`port` precedence
 * and failing closed (`null`) whenever both are populated with conflicting targets.
 */
export function resolveCanonicalDbTarget(profile: ConnectionProfileInput): CanonicalDbTarget | null {
  const driver = typeof profile.driver === 'string' ? profile.driver.trim().toLowerCase() : ''
  if (!driver) return null

  const defaultPort = isByodDriverId(driver)
    ? getByodDefaultPort(driver)
    : (SUPPORTED_DRIVERS as readonly string[]).includes(driver)
      ? getDefaultPortForDriver(driver as ConnectionProfile['driver'])
      : 0

  if (driver === 'sqlite' || driver === 'duckdb') {
    const rawFile = (profile.filePath || profile.database || '').trim()
    const filePath =
      rawFile.length === 0
        ? ''
        : rawFile === ':memory:'
          ? ':memory:'
          : normalizePathCompare(rawFile)
    return {
      driver,
      scheme: 'file',
      host: '',
      port: 0,
      filePath,
      d1AccountId: '',
      rawFallback: '',
    }
  }

  if (driver === 'd1') {
    const rawUrl = typeof profile.url === 'string' ? profile.url.trim() : ''
    const d1AccountId = (profile.d1AccountId || '').trim()
    if (rawUrl) {
      try {
        const u = new URL(rawUrl)
        const port = u.port ? Number(u.port) : u.protocol === 'https:' ? 443 : 80
        return {
          driver,
          scheme: u.protocol.toLowerCase(),
          host: normalizeCanonicalHost(u.hostname),
          port: Number.isInteger(port) && port > 0 ? port : 443,
          filePath: '',
          d1AccountId,
          rawFallback: u.pathname.replace(/\/+$/, ''),
        }
      } catch {
        return null
      }
    }
    return {
      driver,
      scheme: 'https:',
      host: 'api.cloudflare.com',
      port: 443,
      filePath: '',
      d1AccountId,
      rawFallback: '',
    }
  }

  if (driver === 'libsql') {
    const wantsPlaintext = profile.ssl === false || profile.sslMode === 'disable'
    const candidateUrl = resolveLibsqlEndpointCandidate(profile)
    if (!candidateUrl) {
      return {
        driver,
        scheme: wantsPlaintext ? 'http:' : 'https:',
        host: normalizeCanonicalHost(profile.host),
        port:
          typeof profile.port === 'number' && Number.isInteger(profile.port) && profile.port > 0
            ? profile.port
            : wantsPlaintext
              ? 80
              : 443,
        filePath: '',
        d1AccountId: '',
        rawFallback: '',
      }
    }
    try {
      const u = new URL(candidateUrl)
      const proto = u.protocol.toLowerCase()
      const port = u.port
        ? Number(u.port)
        : proto === 'http:' || proto === 'ws:'
          ? 80
          : 443
      return {
        driver,
        scheme: proto,
        host: normalizeCanonicalHost(u.hostname),
        port: Number.isInteger(port) && port > 0 ? port : 443,
        filePath: '',
        d1AccountId: '',
        rawFallback: u.pathname.replace(/\/+$/, ''),
      }
    } catch {
      return null
    }
  }

  const rawUrl = typeof profile.url === 'string' ? profile.url.trim() : ''
  const rawHost = typeof profile.host === 'string' ? profile.host.trim() : ''
  const explicitHost = normalizeCanonicalHost(rawHost)
  const explicitPort = parsePositivePort(profile.port)
  const hasUriScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl)

  if (driver === 'snowflake') {
    const optAccountRes = parseSnowflakeAccountOption(profile.options)
    if (!optAccountRes.ok) return null
    const effectiveAccount = optAccountRes.account || explicitHost
    if (!effectiveAccount) return null
    return {
      driver,
      scheme: 'snowflake',
      host: effectiveAccount,
      port: explicitPort || defaultPort || 443,
      filePath: '',
      d1AccountId: '',
      rawFallback: '',
    }
  }

  if (HOST_PORT_ONLY_DRIVERS.has(driver)) {
    const effectiveHost = explicitHost || 'localhost'
    const effectivePort = explicitPort || defaultPort
    if (rawUrl) {
      if (!hasUriScheme) return null
      try {
        const u = new URL(rawUrl)
        const urlHost = normalizeCanonicalHost(u.hostname)
        const urlPort = u.port ? parsePositivePort(u.port) : defaultPort
        if (!urlHost || urlPort <= 0) return null
        if (urlHost !== effectiveHost || urlPort !== effectivePort) return null
      } catch {
        return null
      }
    }
    return {
      driver,
      scheme: driver,
      host: effectiveHost,
      port: effectivePort,
      filePath: '',
      d1AccountId: '',
      rawFallback: '',
    }
  }

  if (driver === 'mssql') {
    if (!rawUrl) {
      return {
        driver,
        scheme: 'mssql',
        host: explicitHost || 'localhost',
        port: explicitPort || defaultPort,
        filePath: '',
        d1AccountId: '',
        rawFallback: '',
      }
    }
    if (hasUriScheme) {
      try {
        const u = new URL(rawUrl)
        const urlHost = normalizeCanonicalHost(u.hostname)
        const urlPort = u.port ? parsePositivePort(u.port) : defaultPort
        if (u.port && urlPort <= 0) return null
        if (explicitHost && urlHost && explicitHost !== urlHost) return null
        if (explicitPort && urlPort > 0 && explicitPort !== urlPort) return null
        return {
          driver,
          scheme: normalizeCanonicalScheme(u.protocol.toLowerCase(), driver),
          host: explicitHost || urlHost || 'localhost',
          port: explicitPort || urlPort || defaultPort,
          filePath: '',
          d1AccountId: '',
          rawFallback: '',
        }
      } catch {
        return null
      }
    }
    const adoDiag = { unterminated: false, malformed: false }
    const adoPairs = parseMssqlAdoNetKeyValues(rawUrl, adoDiag)
    if (adoDiag.unterminated || adoDiag.malformed) return null
    const serverEntries = adoPairs.filter(
      ([k]) =>
        k === 'server' ||
        k === 'data source' ||
        k === 'addr' ||
        k === 'address' ||
        k === 'network address'
    )
    if (serverEntries.length > 1) return null
    const parsedServer = serverEntries.length === 1 ? parseAdoNetServerEndpoint(serverEntries[0][1]) : null
    if (parsedServer && parsedServer.host) {
      if (explicitHost && explicitHost !== parsedServer.host) return null
      if (explicitPort && parsedServer.port > 0 && explicitPort !== parsedServer.port) return null
      return {
        driver,
        scheme: 'mssql',
        host: explicitHost || parsedServer.host,
        port: explicitPort || parsedServer.port || defaultPort,
        filePath: '',
        d1AccountId: '',
        rawFallback: parsedServer.instanceName,
      }
    }
    if (explicitHost) return null
    return {
      driver,
      scheme: 'raw',
      host: '',
      port: explicitPort || defaultPort,
      filePath: '',
      d1AccountId: '',
      rawFallback: rawUrl.replace(/\s+/g, ' ').trim().toLowerCase(),
    }
  }

  if (driver === 'redis') {
    if (!rawUrl) {
      return {
        driver,
        scheme: profile.ssl ? 'rediss:' : 'redis',
        host: explicitHost || 'localhost',
        port: explicitPort || defaultPort,
        filePath: '',
        d1AccountId: '',
        rawFallback: '',
      }
    }
    if (!hasUriScheme) return null
    try {
      const u = new URL(rawUrl)
      const urlHost = normalizeCanonicalHost(u.hostname)
      const urlPort = u.port ? parsePositivePort(u.port) : defaultPort
      if (u.port && urlPort <= 0) return null
      if (explicitHost && urlHost && explicitHost !== urlHost) return null
      if (explicitPort && urlPort > 0 && explicitPort !== urlPort) return null
      return {
        driver,
        scheme: normalizeCanonicalScheme(u.protocol.toLowerCase(), driver),
        host: explicitHost || urlHost || 'localhost',
        port: explicitPort || urlPort || defaultPort,
        filePath: '',
        d1AccountId: '',
        rawFallback: '',
      }
    } catch {
      return null
    }
  }

  if (driver === 'oracle') {
    if (!rawUrl) {
      const hostIsTcps =
        /\(\s*PROTOCOL\s*=\s*TCPS\s*\)/i.test(rawHost) || /^tcps:\/\//i.test(rawHost)
      return {
        driver,
        scheme: hostIsTcps ? 'tcps:' : 'oracle',
        host: explicitHost || 'localhost',
        port: explicitPort || defaultPort,
        filePath: '',
        d1AccountId: '',
        rawFallback: '',
      }
    }
    if (hasUriScheme) {
      try {
        const u = new URL(rawUrl)
        const urlHost = normalizeCanonicalHost(u.hostname)
        const urlPort = u.port ? parsePositivePort(u.port) : defaultPort
        if (u.port && urlPort <= 0) return null
        if (explicitHost && urlHost && explicitHost !== urlHost) return null
        if (explicitPort && urlPort > 0 && explicitPort !== urlPort) return null
        return {
          driver,
          scheme: normalizeCanonicalScheme(u.protocol.toLowerCase(), driver),
          host: explicitHost || urlHost || 'localhost',
          port: explicitPort || urlPort || defaultPort,
          filePath: '',
          d1AccountId: '',
          rawFallback: '',
        }
      } catch {
        return null
      }
    }
    if (explicitHost) {
      const rawHosts = extractOracleRawConnectHosts(rawUrl)
      if (rawHosts.length === 0 || !rawHosts.every((h) => h === explicitHost)) {
        return null
      }
    }
    return {
      driver,
      scheme: 'raw',
      host: explicitHost,
      port: explicitPort || defaultPort,
      filePath: '',
      d1AccountId: '',
      rawFallback: rawUrl.replace(/\s+/g, ' ').trim().toLowerCase(),
    }
  }

  // MongoDB with SSH enabled forwards the SSH tunnel to `urlHost:urlPort` (matching SessionManager.resolveSshTunnelTarget)
  // unless explicit host/port overrides conflict (fail closed on conflict, empty host, or multi-host comma list).
  if (driver === 'mongodb' && profile.sshEnabled && rawUrl && /^mongodb:\/\//i.test(rawUrl)) {
    try {
      const u = new URL(rawUrl)
      const schemeIdx = rawUrl.indexOf('://')
      const rest = rawUrl.slice(schemeIdx + 3)
      const delimIdx = rest.search(/[/?#]/)
      const rawAuth = delimIdx >= 0 ? rest.slice(0, delimIdx) : rest
      const atIdx = rawAuth.lastIndexOf('@')
      const hostList = (atIdx >= 0 ? rawAuth.slice(atIdx + 1) : rawAuth).toLowerCase()
      if (hostList.includes(',')) return null
      const urlHost = normalizeCanonicalHost(u.hostname)
      if (!urlHost) return null
      const urlPort = u.port ? parsePositivePort(u.port) : defaultPort
      if (urlPort <= 0) return null
      if (explicitHost && explicitHost !== urlHost) return null
      if (explicitPort && explicitPort !== urlPort) return null
      return {
        driver,
        scheme: 'mongodb',
        host: explicitHost || urlHost || '127.0.0.1',
        port: explicitPort || urlPort || defaultPort,
        filePath: '',
        d1AccountId: '',
        rawFallback: '',
      }
    } catch {
      return null
    }
  }

  if (rawUrl) {
    if (hasUriScheme) {
      try {
        const u = new URL(rawUrl)
        const rawScheme = u.protocol.toLowerCase()
        const scheme = normalizeCanonicalScheme(rawScheme, driver)
        const fallbackPort =
          rawScheme === 'https:'
            ? 443
            : rawScheme === 'http:'
              ? 80
              : rawScheme === 'clickhouses:'
                ? 8443
                : defaultPort
        const parsedPort = u.port ? Number(u.port) : fallbackPort
        const schemeIdx = rawUrl.indexOf('://')
        const rest = rawUrl.slice(schemeIdx + 3)
        const delimIdx = rest.search(/[/?#]/)
        const rawAuth = delimIdx >= 0 ? rest.slice(0, delimIdx) : rest
        const atIdx = rawAuth.lastIndexOf('@')
        const hostList = (atIdx >= 0 ? rawAuth.slice(atIdx + 1) : rawAuth).toLowerCase()
        const urlPathFallback =
          driver === 'elasticsearch' || driver === 'custom'
            ? u.pathname.replace(/\/+$/, '')
            : ''
        return {
          driver,
          scheme,
          host: hostList.includes(',') ? hostList : normalizeCanonicalHost(u.hostname),
          port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : fallbackPort,
          filePath: '',
          d1AccountId: '',
          rawFallback: urlPathFallback,
        }
      } catch {
        return {
          driver,
          scheme: 'raw',
          host: '',
          port: 0,
          filePath: '',
          d1AccountId: '',
          rawFallback: rawUrl.toLowerCase(),
        }
      }
    }
    return {
      driver,
      scheme: 'raw',
      host: explicitHost,
      port: explicitPort || defaultPort,
      filePath: '',
      d1AccountId: '',
      rawFallback: rawUrl.replace(/\s+/g, ' ').trim().toLowerCase(),
    }
  }

  const host = explicitHost || 'localhost'
  const port =
    explicitPort ||
    (driver === 'clickhouse' && profile.ssl ? 8443 : defaultPort)
  const scheme =
    driver === 'clickhouse' || driver === 'elasticsearch' || driver === 'custom'
      ? profile.ssl
        ? 'https:'
        : 'http:'
      : driver === 'neo4j'
        ? profile.ssl
          ? 'neo4j+s:'
          : 'bolt:'
        : driver
  return {
    driver,
    scheme,
    host,
    port,
    filePath: '',
    d1AccountId: '',
    rawFallback: '',
  }
}

function normalizeJumpHopForCompare(hop: SshJumpHostProfile): {
  hopId: string
  host: string
  port: number
  user: string
  authMethod: string
  privateKeyPath: string
} | null {
  const hopId = typeof hop.hopId === 'string' ? hop.hopId.trim() : ''
  const host = normalizeCanonicalHost(hop.host)
  const user = typeof hop.user === 'string' ? hop.user.trim() : ''
  if (!SSH_HOP_ID_RE.test(hopId) || !host || !user) return null
  const port =
    typeof hop.port === 'number' && Number.isInteger(hop.port) && hop.port >= 1 && hop.port <= 65535
      ? hop.port
      : 22
  const authMethod = hop.authMethod ?? 'agent'
  const rawKeyPath = typeof hop.privateKeyPath === 'string' ? hop.privateKeyPath.trim() : ''
  const privateKeyPath = authMethod === 'key' && rawKeyPath ? normalizePathCompare(rawKeyPath) : ''
  return { hopId, host, port, user, authMethod, privateKeyPath }
}

function jumpHopsEqual(a: SshJumpHostProfile, b: SshJumpHostProfile): boolean {
  const na = normalizeJumpHopForCompare(a)
  const nb = normalizeJumpHopForCompare(b)
  if (!na || !nb) return false
  return (
    na.hopId === nb.hopId &&
    na.host === nb.host &&
    na.port === nb.port &&
    na.user === nb.user &&
    na.authMethod === nb.authMethod &&
    na.privateKeyPath === nb.privateKeyPath
  )
}

function canonicalDbTargetKey(profile: ConnectionProfileInput): string | null {
  const target = resolveCanonicalDbTarget(profile)
  if (!target) return null
  return `${target.driver}|${target.scheme}|${target.host}|${target.port}|${target.filePath}|${target.d1AccountId}|${target.rawFallback}`
}

function finalBastionMatches(stored: ConnectionProfile, candidate: ConnectionProfile): boolean {
  const sh = normalizeCanonicalHost(stored.sshHost)
  const ch = normalizeCanonicalHost(candidate.sshHost)
  if (!sh || sh !== ch) return false
  const sp =
    typeof stored.sshPort === 'number' && Number.isInteger(stored.sshPort) && stored.sshPort > 0
      ? stored.sshPort
      : 22
  const cp =
    typeof candidate.sshPort === 'number' && Number.isInteger(candidate.sshPort) && candidate.sshPort > 0
      ? candidate.sshPort
      : 22
  if (sp !== cp) return false
  const su = typeof stored.sshUser === 'string' ? stored.sshUser.trim() : ''
  const cu = typeof candidate.sshUser === 'string' ? candidate.sshUser.trim() : ''
  if (!su || su !== cu) return false
  const sm = stored.sshAuthMethod ?? 'agent'
  const cm = candidate.sshAuthMethod ?? 'agent'
  if (sm !== cm) return false
  if (sm === 'key') {
    const sk = typeof stored.sshPrivateKeyPath === 'string' ? stored.sshPrivateKeyPath.trim() : ''
    const ck = typeof candidate.sshPrivateKeyPath === 'string' ? candidate.sshPrivateKeyPath.trim() : ''
    if (sk || ck) {
      if (!sk || !ck || normalizePathCompare(sk) !== normalizePathCompare(ck)) return false
    }
  }
  return true
}

/**
 * Full-chain prefix-closed SSRF guard:
 * Reusing stored credentials for `hopIndex` requires matching DB target AND matching hops `0..hopIndex`.
 * Reusing stored credentials for the final bastion requires matching DB target, all jump hops `0..K-1`,
 * AND matching final bastion endpoint/auth.
 */
export function canReuseStoredChainSecret(
  stored: ConnectionProfile | null | undefined,
  candidate: ConnectionProfile | null | undefined,
  target: ChainSecretReuseTarget
): boolean {
  if (!stored || !candidate) return false
  const dbA = canonicalDbTargetKey(stored)
  const dbB = canonicalDbTargetKey(candidate)
  if (!dbA || !dbB || dbA !== dbB) return false

  const storedHops = Array.isArray(stored.sshJumpHosts) ? stored.sshJumpHosts : []
  const candHops = Array.isArray(candidate.sshJumpHosts) ? candidate.sshJumpHosts : []

  if (target.kind === 'hop') {
    const idx = target.hopIndex
    if (!Number.isInteger(idx) || idx < 0) return false
    if (idx >= storedHops.length || idx >= candHops.length) return false
    for (let i = 0; i <= idx; i++) {
      if (!jumpHopsEqual(storedHops[i], candHops[i])) {
        return false
      }
    }
    return true
  }

  if (storedHops.length !== candHops.length) return false
  for (let i = 0; i < storedHops.length; i++) {
    if (!jumpHopsEqual(storedHops[i], candHops[i])) {
      return false
    }
  }
  return finalBastionMatches(stored, candidate)
}

export interface ResolvedChainRuntimeSecrets {
  jumpHops: Array<{ password?: string; passphrase?: string }>
  bastion: { password?: string; passphrase?: string }
}

/**
 * Strictly isolates per-hop secrets from the final bastion secret:
 * jump hops NEVER receive final bastion credentials.
 */
export function resolveChainRuntimeSecrets(
  profile: ConnectionProfile,
  bastionSecrets?: { sshPassword?: string; sshPassphrase?: string },
  hopSecrets?: Readonly<Record<string, SshJumpHopSecret>>
): ResolvedChainRuntimeSecrets {
  const jumpHops = (profile.sshJumpHosts ?? []).map((hop) => {
    const entry = hopSecrets?.[hop.hopId]
    return {
      password: entry?.password || undefined,
      passphrase: entry?.passphrase || undefined,
    }
  })
  return {
    jumpHops,
    bastion: {
      password: bastionSecrets?.sshPassword || undefined,
      passphrase: bastionSecrets?.sshPassphrase || undefined,
    },
  }
}

/**
 * Collects all non-empty secrets across every hop in the chain for error scrubbing.
 */
export function collectAllChainSecretStrings(
  bastionSecrets?: { sshPassword?: string; sshPassphrase?: string },
  hopSecrets?: Readonly<Record<string, SshJumpHopSecret>>
): string[] {
  const out = new Set<string>()
  if (bastionSecrets?.sshPassword) out.add(bastionSecrets.sshPassword)
  if (bastionSecrets?.sshPassphrase) out.add(bastionSecrets.sshPassphrase)
  if (hopSecrets) {
    for (const entry of Object.values(hopSecrets)) {
      if (entry?.password) out.add(entry.password)
      if (entry?.passphrase) out.add(entry.passphrase)
    }
  }
  return Array.from(out).sort((a, b) => b.length - a.length)
}

/**
 * Scrubs all SSH chain secrets from error/diagnostic text.
 */
export function scrubChainSecrets(text: string, secrets: readonly string[]): string {
  let out = text
  for (const secret of secrets) {
    if (secret.length > 0 && out.includes(secret)) {
      out = out.split(secret).join('[REDACTED]')
    }
  }
  return out
}
