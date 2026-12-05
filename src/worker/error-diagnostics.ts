// src/worker/error-diagnostics.ts
// Structured, credential-scrubbed diagnostic extraction for DB connect, SSH, TLS, schema, data & query errors.

import { scrubDriverErrorText } from '../drivers/common/sql-credentials'
import type {
  ConnectionProfile,
  PluginLogErrorCause,
  PluginLogErrorDetail,
  PluginLogErrorStage,
  PluginLogTlsDetail,
} from '../protocol'
import { scrubConnectionNameForStorage } from '../shared-sql-safety.js'

const MAX_CAUSE_CHAIN_DEPTH = 4
const MAX_FIELD_CHARS = 480
const MAX_MESSAGE_CHARS = 700
const MAX_RAW_SCRUB_INPUT_CHARS = 8192
const MAX_CLASSIFY_MSG_CHARS = 4096
const MAX_STACK_LINES = 10
const MAX_STACK_CHARS = 1000
export const MAX_ERROR_DETAIL_BYTES = 2560
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const SAFE_CODE_RE = /^[A-Za-z0-9_.:-]{1,64}$/
const SAFE_SQL_STATE_RE = /^[A-Za-z0-9]{2,16}$/

export interface DiagnosticErrorContext {
  operation: string
  driver?: string
  connectionId?: string
  connectionName?: string
  target?: string
  durationMs?: number
  sshStage?: string
  sshHop?: string
  /**
   * When true (e.g. `query.run` execution failures), strips raw SQL text, table/column names,
   * and row/constraint values from message/detail/where to preserve Datanoa's zero-SQL query log policy.
   */
  redactSqlContext?: boolean
}

function scrubBoundedText(raw: unknown, maxChars = MAX_FIELD_CHARS): string | undefined {
  if (typeof raw !== 'string') return undefined
  const boundedRaw = raw.length > MAX_RAW_SCRUB_INPUT_CHARS ? raw.slice(0, MAX_RAW_SCRUB_INPUT_CHARS) : raw
  const collapsed = boundedRaw.replace(CONTROL_CHARS_RE, '').replace(/\r?\n+/g, ' ').trim()
  if (!collapsed) return undefined
  const scrubbed = scrubDriverErrorText(scrubConnectionNameForStorage(collapsed))
  if (!scrubbed) return undefined
  return scrubbed.length <= maxChars ? scrubbed : `${scrubbed.slice(0, Math.max(0, maxChars - 3))}...`
}

function scrubBoundedStack(rawStack: unknown): string | undefined {
  if (typeof rawStack !== 'string' || !rawStack.trim()) return undefined
  const boundedStack = rawStack.length > MAX_RAW_SCRUB_INPUT_CHARS ? rawStack.slice(0, MAX_RAW_SCRUB_INPUT_CHARS) : rawStack
  const lines = boundedStack
    .replace(CONTROL_CHARS_RE, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .slice(0, MAX_STACK_LINES)
  if (lines.length === 0) return undefined
  const scrubbedLines = lines.map((line) =>
    scrubDriverErrorText(scrubConnectionNameForStorage(line))
  )
  const joined = scrubbedLines.join('\n')
  if (joined.length <= MAX_STACK_CHARS) return joined
  return `${joined.slice(0, Math.max(0, MAX_STACK_CHARS - 3))}...`
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function readSafeCode(rec: Record<string, unknown> | null, key: string): string | undefined {
  if (!rec) return undefined
  const val = rec[key]
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (trimmed && SAFE_CODE_RE.test(trimmed)) return trimmed
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return String(Math.trunc(val))
  }
  return undefined
}

function readFiniteInt(rec: Record<string, unknown> | null, key: string): number | undefined {
  if (!rec) return undefined
  const val = rec[key]
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val)
  if (typeof val === 'string' && /^-?\d+$/.test(val.trim())) return Number.parseInt(val.trim(), 10)
  return undefined
}

function extractTlsDetail(rec: Record<string, unknown> | null): PluginLogTlsDetail | undefined {
  const tls = asRecord(rec?.tlsFailure)
  if (!tls) return undefined
  const kind = scrubBoundedText(tls.kind, 64) || 'unknown'
  const summary = scrubBoundedText(tls.summary, 320) || 'TLS verification failed'
  const result: PluginLogTlsDetail = { kind, summary }
  const code = readSafeCode(tls, 'code')
  if (code) result.code = code
  const detail = scrubBoundedText(tls.detail, 360)
  if (detail) result.detail = detail
  const subject = scrubBoundedText(tls.certificateSubject, 200)
  if (subject) result.certificateSubject = subject
  const issuer = scrubBoundedText(tls.certificateIssuer, 200)
  if (issuer) result.certificateIssuer = issuer
  const fingerprint = scrubBoundedText(tls.fingerprintSha256, 128)
  if (fingerprint) result.fingerprintSha256 = fingerprint
  const remedy = scrubBoundedText(tls.remedy, 320)
  if (remedy) result.remedy = remedy
  return result
}

function collectNestedCauses(root: unknown, redactSqlContext: boolean): PluginLogErrorCause[] {
  const causes: PluginLogErrorCause[] = []
  const seen = new WeakSet<object>()
  const queue: unknown[] = []

  const enqueue = (candidate: unknown): void => {
    if (!candidate || typeof candidate !== 'object') return
    if (seen.has(candidate)) return
    seen.add(candidate)
    queue.push(candidate)
  }

  if (root && typeof root === 'object') {
    seen.add(root)
    const rec = root as Record<string, unknown>
    enqueue(rec.cause)
    enqueue(rec.originalError)
    if (Array.isArray(rec.precedingErrors)) {
      for (const item of rec.precedingErrors) enqueue(item)
    }
    if (Array.isArray(rec.errors)) {
      for (const item of rec.errors) enqueue(item)
    }
    const reasonRec = asRecord(rec.reason)
    if (reasonRec) {
      enqueue(reasonRec.error)
    }
  }

  while (queue.length > 0 && causes.length < MAX_CAUSE_CHAIN_DEPTH) {
    const item = queue.shift()
    const rec = asRecord(item)
    if (!rec) continue
    const code = readSafeCode(rec, 'code') || readSafeCode(rec, 'codeName') || readSafeCode(rec, 'errorNum')
    const errno = readFiniteInt(rec, 'errno') ?? readFiniteInt(rec, 'errcode') ?? readFiniteInt(rec, 'number')
    const syscall = scrubBoundedText(rec.syscall, 48)
    const address = scrubBoundedText(rec.address, 128)
    const port = readFiniteInt(rec, 'port')
    const name = scrubBoundedText(rec.name, 64)
    const rawMsg = redactSqlContext
      ? (code || syscall || name || 'Underlying error')
      : (scrubBoundedText(rec.message, 320) || scrubBoundedText(rec.sqlMessage, 320) || scrubBoundedText(rec.errstr, 320) || '')

    if (rawMsg || code || errno !== undefined || syscall) {
      const causeEntry: PluginLogErrorCause = {
        message: rawMsg || code || 'Nested error',
      }
      if (name && name !== 'Error') causeEntry.name = name
      if (code) causeEntry.code = code
      if (errno !== undefined) causeEntry.errno = errno
      if (syscall) causeEntry.syscall = syscall
      if (address) causeEntry.address = address
      if (port !== undefined && port > 0 && port <= 65535) causeEntry.port = port
      causes.push(causeEntry)
    }

    enqueue(rec.cause)
    enqueue(rec.originalError)
    if (Array.isArray(rec.errors)) {
      for (const child of rec.errors) enqueue(child)
    }
  }

  return causes
}

function classifyErrorStage(
  detail: Partial<PluginLogErrorDetail>,
  rawMsgLower: string,
  operation: string
): PluginLogErrorStage {
  const allCodes = [
    detail.code,
    detail.sqlState,
    ...(detail.causes?.map((c) => c.code) ?? []),
  ]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .map((v) => v.toLowerCase())

  const hasCode = (predicate: (c: string) => boolean): boolean => allCodes.some(predicate)

  if (detail.sshStage || detail.sshHop || operation.startsWith('ssh') || /\bssh\b|tunnel|jump host|host key/i.test(rawMsgLower)) {
    return 'ssh'
  }
  if (
    detail.tls ||
    hasCode((c) => c.includes('cert') || c.includes('tls') || c.includes('ssl') || c === 'unable_to_verify_leaf_signature') ||
    /\b(tls|ssl|certificate|self[- ]signed|handshake|alpn|x509)\b/i.test(rawMsgLower)
  ) {
    return 'tls'
  }
  if (
    hasCode((c) => c === 'enotfound' || c === 'eai_again' || c === 'eai_noname') ||
    /\b(enotfound|getaddrinfo|eai_again|dns|could not resolve host|name or service not known)\b/i.test(rawMsgLower)
  ) {
    return 'dns'
  }
  if (
    hasCode((c) => c === 'etimedout' || c === 'timeout' || c === 'und_err_connect_timeout' || c === 'esocket' || c.includes('timedout')) ||
    /\b(etimedout|timed out|timeout|connect timeout|handshake inactivity timeout)\b/i.test(rawMsgLower)
  ) {
    return 'timeout'
  }
  if (
    hasCode((c) =>
      c === 'econnrefused' ||
      c === 'econnreset' ||
      c === 'ehostunreach' ||
      c === 'enetunreach' ||
      c === 'epipe' ||
      c === 'econn' ||
      c === 'und_err_socket' ||
      c === 'njs-500'
    ) ||
    /\b(econnrefused|econnreset|ehostunreach|enetunreach|connection refused|socket hang up|connection terminated unexpectedly|server closed the connection|fetch failed)\b/i.test(rawMsgLower)
  ) {
    return 'network'
  }
  if (
    detail.httpStatus === 401 ||
    detail.httpStatus === 403 ||
    hasCode((c) =>
      c === '28p01' ||
      c === '28000' ||
      c === 'er_access_denied_error' ||
      c === 'er_dbaccess_denied_error' ||
      c === 'elogin' ||
      c === 'ora-01017' ||
      c === 'ora-01045' ||
      c === 'noauth' ||
      c === 'wrongpass' ||
      c === 'not_permitted'
    ) ||
    detail.errno === 1045 ||
    detail.errno === 1044 ||
    detail.errno === 1017 ||
    detail.errno === 18456 ||
    /\b(password authentication failed|access denied|login failed|invalid password|wrongpass|noauth|authentication failed|unauthorized|missing password|missing auth token|secret[^.\n]{0,80}not found)\b/i.test(rawMsgLower)
  ) {
    return 'auth'
  }
  if (
    hasCode((c) =>
      c === '3d000' ||
      c === 'er_bad_db_error' ||
      c === 'sqlite_cantopen' ||
      c === 'sqlite_notadb' ||
      c === 'sqlite_busy' ||
      c === 'ora-12514' ||
      c === 'ora-12541'
    ) ||
    detail.errno === 1049 ||
    /\b(database [^.\n]{1,120} does not exist|unknown database|unable to open database file|not a database|service[^.\n]{0,80}not currently known)\b/i.test(rawMsgLower)
  ) {
    return 'database'
  }
  if (/\b(driver|byod|module not found|cannot find module|unsupported driver)\b/i.test(rawMsgLower)) {
    return 'driver'
  }
  if (/\b(invalid url|invalid host|invalid port|missing required|workspace_required|configuration)\b/i.test(rawMsgLower)) {
    return 'config'
  }
  if (operation.startsWith('query')) {
    return 'query'
  }
  return 'unknown'
}

function buildActionableRemedy(detail: PluginLogErrorDetail): string | undefined {
  if (detail.tls?.remedy) return detail.tls.remedy
  const code = (detail.code || detail.causes?.[0]?.code || '').toUpperCase()
  const sqlState = (detail.sqlState || '').toUpperCase()

  switch (detail.stage) {
    case 'dns':
      return 'Host name could not be resolved. Verify the Host/URL spelling, DNS, or VPN connection.'
    case 'network':
      if (code === 'ECONNREFUSED') {
        const endpoint = detail.address && detail.port ? `${detail.address}:${detail.port}` : detail.target || 'target host/port'
        return `Connection refused at ${endpoint}. Verify the database service is running, listening on that port, and reachable (or enable SSH tunnel).`
      }
      return 'Network socket failed before the database responded. Check host/port, firewall rules, VPN, or SSH tunnel.'
    case 'timeout':
      return 'Connection timed out. Check firewall/security group rules, network latency, VPN, or whether the target port silently drops packets.'
    case 'ssh':
      return 'SSH tunnel setup failed. Verify SSH host/port, username, authentication method (key/passphrase/agent/password), and jump host reachability.'
    case 'tls':
      return 'TLS/SSL handshake failed. Check SSL Mode (disable/require/verify-ca/verify-full), CA certificate path, or server hostname.'
    case 'auth':
      return 'Database rejected authentication. Verify username, password/token, auth plugin (e.g. SCRAM/caching_sha2_password), and host permissions.'
    case 'database':
      if (code === '3D000' || sqlState === '3D000' || code === 'ER_BAD_DB_ERROR' || detail.errno === 1049) {
        return 'Target database name does not exist on the server. Verify the Database field (case-sensitive on PostgreSQL).'
      }
      if (code === 'SQLITE_CANTOPEN') {
        return 'SQLite file could not be opened. Verify the file path exists and the OS user has read/write permissions.'
      }
      return 'Database server rejected the target database or resource. Check database/service name and permissions.'
    case 'driver':
      return 'Database driver could not be loaded or initialized. Check driver bundle/configuration.'
    default:
      return undefined
  }
}

/**
 * Builds a credential-free target string for connection logs (e.g. `db.prod:5432/orders via ssh://bastion:22`).
 */
export function buildConnectionTargetSummary(profile: Partial<ConnectionProfile> | null | undefined): string | undefined {
  if (!profile) return undefined
  let base = ''
  if (profile.driver === 'sqlite') {
    base = profile.filePath || profile.database || ''
  } else if (profile.driver === 'd1') {
    const acct = profile.d1AccountId || '?'
    const db = profile.d1DatabaseId || profile.database || '?'
    base = `d1://${acct}/${db}`
  } else if (profile.url && profile.url.trim()) {
    base = profile.url.trim()
  } else if (profile.host && profile.host.trim()) {
    const portPart = typeof profile.port === 'number' && Number.isFinite(profile.port) ? `:${Math.trunc(profile.port)}` : ''
    const dbPart =
      profile.driver === 'redis'
        ? `/db${typeof profile.redisDb === 'number' ? Math.trunc(profile.redisDb) : 0}`
        : profile.database
          ? `/${profile.database}`
          : ''
    base = `${profile.host.trim()}${portPart}${dbPart}`
  } else if (profile.filePath) {
    base = profile.filePath
  } else if (profile.database) {
    base = profile.database
  }

  if (profile.sshEnabled && profile.sshHost) {
    const sshPort = typeof profile.sshPort === 'number' && Number.isFinite(profile.sshPort) ? Math.trunc(profile.sshPort) : 22
    const hops = Array.isArray(profile.sshJumpHosts) ? profile.sshJumpHosts.length : 0
    const hopNote = hops > 0 ? ` (+${hops} jump)` : ''
    base = base
      ? `${base} via ssh://${profile.sshHost}:${sshPort}${hopNote}`
      : `ssh://${profile.sshHost}:${sshPort}${hopNote}`
  }

  return scrubBoundedText(base, 260)
}

/**
 * Extracts structured, credential-scrubbed diagnostic metadata from any driver/SSH/TLS/network/worker error.
 */
export function extractDiagnosticErrorDetail(
  err: unknown,
  context: DiagnosticErrorContext
): PluginLogErrorDetail {
  const redactSql = context.redactSqlContext === true
  const rec = asRecord(err)
  const rawMessageFull =
    err instanceof Error
      ? err.message
      : typeof rec?.message === 'string'
        ? rec.message
        : typeof err === 'string'
          ? err
          : String(err ?? '')
  const rawMsgLower = rawMessageFull.slice(0, MAX_CLASSIFY_MSG_CHARS).toLowerCase()

  const causes = collectNestedCauses(err, redactSql)
  const firstCause = causes[0]

  const code =
    readSafeCode(rec, 'code') ||
    readSafeCode(rec, 'codeName') ||
    (rec?.errorNum !== undefined ? `ORA-${String(rec.errorNum).padStart(5, '0')}` : undefined) ||
    firstCause?.code

  const rawSqlState = typeof rec?.sqlState === 'string' ? rec.sqlState.trim() : ''
  const sqlState = rawSqlState && SAFE_SQL_STATE_RE.test(rawSqlState) ? rawSqlState : undefined

  const errno =
    readFiniteInt(rec, 'errno') ??
    readFiniteInt(rec, 'errcode') ??
    readFiniteInt(rec, 'errorNum') ??
    readFiniteInt(rec, 'number') ??
    firstCause?.errno

  const syscall = scrubBoundedText(rec?.syscall, 48) || firstCause?.syscall
  const address = scrubBoundedText(rec?.address, 128) || firstCause?.address
  const port = readFiniteInt(rec, 'port') ?? firstCause?.port
  const httpStatus = readFiniteInt(rec, 'status') ?? readFiniteInt(rec, 'statusCode')
  const severity = scrubBoundedText(rec?.severity, 32) || (readFiniteInt(rec, 'class') !== undefined ? `class ${readFiniteInt(rec, 'class')}` : undefined)
  const position =
    typeof rec?.position === 'string' || typeof rec?.position === 'number'
      ? scrubBoundedText(String(rec.position), 32)
      : readFiniteInt(rec, 'lineNumber') !== undefined
        ? `line ${readFiniteInt(rec, 'lineNumber')}`
        : undefined

  const tls = extractTlsDetail(rec)
  const sshStage =
    scrubBoundedText(context.sshStage, 64) ||
    (typeof rec?.level === 'string' && rec.level.startsWith('client-') ? scrubBoundedText(rec.level, 64) : undefined)
  const sshHop = scrubBoundedText(context.sshHop, 160)

  const detail: PluginLogErrorDetail = {
    stage: 'unknown',
    operation: scrubBoundedText(context.operation, 64),
  }

  if (context.target) detail.target = scrubBoundedText(context.target, 260)
  if (context.driver) detail.driver = scrubBoundedText(context.driver, 48)
  if (context.connectionId) detail.connectionId = scrubBoundedText(context.connectionId, 128)
  if (context.connectionName) detail.connectionName = scrubBoundedText(context.connectionName, 128)
  if (typeof context.durationMs === 'number' && Number.isFinite(context.durationMs) && context.durationMs >= 0) {
    detail.durationMs = Math.trunc(context.durationMs)
  }

  if (!redactSql) {
    const rawMsg = scrubBoundedText(rawMessageFull, MAX_MESSAGE_CHARS)
    if (rawMsg) detail.rawMessage = rawMsg
    const pgDetail = scrubBoundedText(rec?.detail, MAX_FIELD_CHARS)
    if (pgDetail) detail.detail = pgDetail
    const pgHint = scrubBoundedText(rec?.hint, MAX_FIELD_CHARS)
    if (pgHint) detail.hint = pgHint
    const pgWhere = scrubBoundedText(rec?.where, MAX_FIELD_CHARS)
    if (pgWhere) detail.where = pgWhere
  }

  if (code) detail.code = code
  if (errno !== undefined) detail.errno = errno
  if (sqlState && sqlState !== code) detail.sqlState = sqlState
  if (severity) detail.severity = severity
  if (position) detail.position = position
  if (syscall) detail.syscall = syscall
  if (address) detail.address = address
  if (port !== undefined && port > 0 && port <= 65535) detail.port = port
  if (httpStatus !== undefined && httpStatus >= 100 && httpStatus <= 599) detail.httpStatus = httpStatus
  if (sshStage) detail.sshStage = sshStage
  if (sshHop) detail.sshHop = sshHop
  if (tls) detail.tls = tls
  if (causes.length > 0) detail.causes = causes

  detail.stage = classifyErrorStage(detail, rawMsgLower, context.operation)
  const remedy = buildActionableRemedy(detail)
  if (remedy) detail.remedy = remedy

  if (!redactSql) {
    const stack = scrubBoundedStack(err instanceof Error ? err.stack : rec?.stack)
    if (stack) detail.stack = stack
  }

  return sanitizeAndBoundErrorDetail(detail)
}

/**
 * Scrubs all string fields in a `PluginLogErrorDetail` and enforces the hard 2.5 KiB UTF-8 ceiling
 * so 400 worst-case structured log entries always fit safely under Orca's IPC response limit.
 */
export function sanitizeAndBoundErrorDetail(input: PluginLogErrorDetail): PluginLogErrorDetail {
  const out: PluginLogErrorDetail = {
    stage: input.stage || 'unknown',
  }
  const setText = (key: keyof PluginLogErrorDetail, val: unknown, maxChars: number): void => {
    const clean = scrubBoundedText(val, maxChars)
    if (clean) {
      ;(out as unknown as Record<string, unknown>)[key] = clean
    }
  }
  setText('operation', input.operation, 64)
  setText('target', input.target, 260)
  setText('driver', input.driver, 48)
  setText('connectionId', input.connectionId, 128)
  setText('connectionName', input.connectionName, 128)
  if (typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs >= 0) {
    out.durationMs = Math.trunc(input.durationMs)
  }
  setText('rawMessage', input.rawMessage, MAX_MESSAGE_CHARS)
  setText('code', input.code, 64)
  if (typeof input.errno === 'number' && Number.isFinite(input.errno)) out.errno = Math.trunc(input.errno)
  setText('sqlState', input.sqlState, 16)
  setText('severity', input.severity, 32)
  setText('detail', input.detail, MAX_FIELD_CHARS)
  setText('hint', input.hint, MAX_FIELD_CHARS)
  setText('where', input.where, MAX_FIELD_CHARS)
  setText('position', input.position, 32)
  setText('syscall', input.syscall, 48)
  setText('address', input.address, 128)
  if (typeof input.port === 'number' && Number.isFinite(input.port) && input.port > 0 && input.port <= 65535) {
    out.port = Math.trunc(input.port)
  }
  if (typeof input.httpStatus === 'number' && Number.isFinite(input.httpStatus)) {
    out.httpStatus = Math.trunc(input.httpStatus)
  }
  setText('sshStage', input.sshStage, 64)
  setText('sshHop', input.sshHop, 160)
  setText('remedy', input.remedy, 320)

  if (input.tls && typeof input.tls === 'object') {
    const tlsClean: PluginLogTlsDetail = {
      kind: scrubBoundedText(input.tls.kind, 64) || 'unknown',
      summary: scrubBoundedText(input.tls.summary, 320) || 'TLS verification failed',
    }
    const tlsCode = scrubBoundedText(input.tls.code, 64)
    if (tlsCode) tlsClean.code = tlsCode
    const tlsDetail = scrubBoundedText(input.tls.detail, 320)
    if (tlsDetail) tlsClean.detail = tlsDetail
    const subj = scrubBoundedText(input.tls.certificateSubject, 180)
    if (subj) tlsClean.certificateSubject = subj
    const iss = scrubBoundedText(input.tls.certificateIssuer, 180)
    if (iss) tlsClean.certificateIssuer = iss
    const fp = scrubBoundedText(input.tls.fingerprintSha256, 128)
    if (fp) tlsClean.fingerprintSha256 = fp
    const rem = scrubBoundedText(input.tls.remedy, 260)
    if (rem) tlsClean.remedy = rem
    out.tls = tlsClean
  }

  if (Array.isArray(input.causes) && input.causes.length > 0) {
    const cleanCauses: PluginLogErrorCause[] = []
    for (const c of input.causes.slice(0, MAX_CAUSE_CHAIN_DEPTH)) {
      if (!c || typeof c !== 'object') continue
      const msg = scrubBoundedText(c.message, 260)
      if (!msg) continue
      const entry: PluginLogErrorCause = { message: msg }
      const name = scrubBoundedText(c.name, 64)
      if (name) entry.name = name
      const code = scrubBoundedText(c.code, 64)
      if (code) entry.code = code
      if (typeof c.errno === 'number' && Number.isFinite(c.errno)) entry.errno = Math.trunc(c.errno)
      const sys = scrubBoundedText(c.syscall, 48)
      if (sys) entry.syscall = sys
      const addr = scrubBoundedText(c.address, 128)
      if (addr) entry.address = addr
      if (typeof c.port === 'number' && Number.isFinite(c.port) && c.port > 0 && c.port <= 65535) {
        entry.port = Math.trunc(c.port)
      }
      cleanCauses.push(entry)
    }
    if (cleanCauses.length > 0) out.causes = cleanCauses
  }

  const stack = scrubBoundedStack(input.stack)
  if (stack) out.stack = stack

  const byteLen = (): number => Buffer.byteLength(JSON.stringify(out), 'utf8')
  if (byteLen() > MAX_ERROR_DETAIL_BYTES && out.stack) {
    out.stack = out.stack.slice(0, 360)
    if (byteLen() > MAX_ERROR_DETAIL_BYTES) delete out.stack
  }
  if (byteLen() > MAX_ERROR_DETAIL_BYTES && out.causes && out.causes.length > 2) {
    out.causes = out.causes.slice(0, 2)
  }
  if (byteLen() > MAX_ERROR_DETAIL_BYTES) {
    delete out.where
    delete out.hint
    if (out.detail && out.detail.length > 200) out.detail = `${out.detail.slice(0, 197)}...`
  }
  if (byteLen() > MAX_ERROR_DETAIL_BYTES && out.causes) {
    delete out.causes
  }
  if (byteLen() > MAX_ERROR_DETAIL_BYTES && out.rawMessage && out.rawMessage.length > 240) {
    out.rawMessage = `${out.rawMessage.slice(0, 237)}...`
  }
  if (byteLen() > MAX_ERROR_DETAIL_BYTES) {
    delete out.detail
  }
  return out
}

/**
 * Formats a concise, single-line summary for both `WorkerLogBuffer` row headline and Orca's `rawOrca.log`.
 */
export function formatDiagnosticSummaryLine(
  source: string,
  actionLabel: string,
  detail: PluginLogErrorDetail
): string {
  const tags: string[] = []
  if (detail.connectionName) tags.push(detail.connectionName)
  if (detail.driver) tags.push(detail.driver)
  if (detail.stage && detail.stage !== 'unknown') tags.push(detail.stage)
  if (detail.code) tags.push(`code=${detail.code}`)
  if (detail.sqlState && detail.sqlState !== detail.code) tags.push(`sqlState=${detail.sqlState}`)
  if (detail.errno !== undefined) tags.push(`errno=${detail.errno}`)
  if (detail.target) tags.push(`target=${detail.target}`)
  if (detail.durationMs !== undefined) tags.push(`${detail.durationMs}ms`)

  const prefix = `[${source}] ${actionLabel}${tags.length > 0 ? ` (${tags.join(', ')})` : ''}`
  const tail = detail.rawMessage || detail.tls?.summary || detail.causes?.[0]?.message || ''
  return tail ? `${prefix}: ${tail}` : prefix
}
