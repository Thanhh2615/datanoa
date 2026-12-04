import type { ConnectionProfile, DatabaseDriverType, SslMode } from '../../protocol'
import {
  findCredentialAuthorityAtIndex,
  isCloudDatabaseHost,
  isSensitiveUriParamKey,
} from '../../shared-sql-safety.js'
import { BUILTIN_ENGINE_CATALOG } from './engine-catalog'

export { isCloudDatabaseHost }

export type EngineKind = 'file' | 'sql' | 'kv' | 'http'

export interface EngineMetadata {
  readonly id: DatabaseDriverType
  readonly label: string
  readonly shortLabel: string
  readonly defaultPort: number
  readonly supportsSsl: boolean
  readonly kind: EngineKind
}

export interface ParsedConnectionUri {
  ok: boolean
  profile?: Partial<ConnectionProfile>
  password?: string
  authToken?: string
  placeholderPassword?: boolean
  error?: string
}

export type ConnectionDriverId =
  | DatabaseDriverType
  | 'duckdb'
  | 'snowflake'
  | 'bigquery'
  | 'cassandra'
  | 'elasticsearch'
  | 'neo4j'
  | 'custom'

export interface ParseConnectionUriOptions {
  /** Currently selected engine in UI or inferred from an `.env` key to disambiguate shared schemes. */
  preferredDriver?: string
}

const KNOWN_PREFERRED_DRIVERS: ReadonlySet<string> = new Set([
  'sqlite',
  'postgres',
  'mysql',
  'mariadb',
  'cockroachdb',
  'clickhouse',
  'redis',
  'libsql',
  'd1',
  'mssql',
  'oracle',
  'mongodb',
  'duckdb',
  'snowflake',
  'bigquery',
  'cassandra',
  'elasticsearch',
  'neo4j',
  'custom',
])

const HTTP_CAPABLE_DRIVERS: ReadonlySet<ConnectionDriverId> = new Set([
  'clickhouse',
  'libsql',
  'd1',
  'elasticsearch',
  'snowflake',
  'bigquery',
  'neo4j',
  'custom',
])

const ELASTICSEARCH_CLOUD_SUFFIXES = [
  '.elastic.cloud',
  '.elastic-cloud.com',
  '.found.io',
  '.es.amazonaws.com',
  '.aoss.amazonaws.com',
  '.bonsaisearch.net',
  '.qbox.io',
  '.searchly.com',
] as const

const SNOWFLAKE_CLOUD_SUFFIXES = [
  '.snowflakecomputing.com',
  '.snowflakecomputing.cn',
  '.snowflakecomputing.mil',
] as const

const CLICKHOUSE_CLOUD_SUFFIXES = [
  '.clickhouse.cloud',
  '.clickhouse.com',
  '.altinity.cloud',
] as const

const POSTGRES_ONLY_CLOUD_SUFFIXES = [
  '.supabase.co',
  '.supabase.com',
  '.neon.tech',
  '.timescale.com',
  '.xata.sh',
  '.tembo.io',
  '.elephantsql.com',
] as const

const MYSQL_ONLY_CLOUD_SUFFIXES = [
  '.psdb.cloud',
  '.planetscale.com',
  '.tidbcloud.com',
] as const

const D1_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/
const D1_REST_API_PATH_RE = /^\/client\/v4\/accounts\/([^/]+)\/d1\/database\/([^/]+)(?:\/(?:query|raw))?\/?$/i
const BIGQUERY_REST_PATH_RE = /^\/bigquery\/v\d+\/projects\/([^/]+)(?:\/datasets\/([^/]+))?/i
const LIBSQL_PIPELINE_PATH_RE = /\/v2\/pipeline\/?$/i

function decodeTrimmedPathname(pathname: string): string {
  return decodeUriPart(pathname.replace(/^\/+/, '').replace(/\/+$/, ''))
}

function toProfileTlsFields(tls: ResolvedTlsSettings): Pick<
  Partial<ConnectionProfile>,
  'ssl' | 'sslMode' | 'sslRejectUnauthorized'
> {
  return {
    ssl: tls.ssl,
    ...(tls.sslMode !== undefined ? { sslMode: tls.sslMode } : {}),
    ...(tls.sslRejectUnauthorized !== undefined
      ? { sslRejectUnauthorized: tls.sslRejectUnauthorized }
      : {}),
  }
}

function resolveMssqlEncryptTls(
  baseTls: ResolvedTlsSettings,
  encRaw: string,
  trustRaw: string
): ResolvedTlsSettings {
  const trustYes = trustRaw === 'true' || trustRaw === '1' || trustRaw === 'yes'
  const trustNo = trustRaw === 'false' || trustRaw === '0' || trustRaw === 'no'

  if (encRaw === 'strict') {
    if (trustYes) {
      return {
        ssl: true,
        error: 'MSSQL encrypt=strict (TDS 8.0) cannot be combined with trustServerCertificate=true.',
      }
    }
    return { ssl: true, sslMode: 'strict', sslRejectUnauthorized: true }
  }
  if (encRaw === 'true' || encRaw === '1' || encRaw === 'yes' || encRaw === 'mandatory') {
    if (trustYes) return { ssl: true, sslMode: 'require', sslRejectUnauthorized: false }
    if (trustNo) return { ssl: true, sslMode: 'verify-full', sslRejectUnauthorized: true }
    return { ssl: true }
  }
  if (encRaw === 'false' || encRaw === '0' || encRaw === 'no' || encRaw === 'optional') {
    return { ssl: false, sslMode: 'disable' }
  }
  if (encRaw !== '') {
    return {
      ssl: baseTls.ssl,
      error: `Unsupported MSSQL encrypt value "${encRaw}". Expected true, false, mandatory, optional, or strict.`,
    }
  }
  if (trustNo) {
    return { ssl: true, sslMode: 'verify-full', sslRejectUnauthorized: true }
  }
  return baseTls
}

function splitJdbcSemicolonSegments(input: string): string[] {
  const segments: string[] = []
  let start = 0
  let inBraces = false
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === '{') {
      if (!inBraces) inBraces = true
      continue
    }
    if (ch === '}') {
      if (inBraces) {
        if (input[i + 1] === '}') {
          i++
          continue
        }
        inBraces = false
      }
      continue
    }
    if (ch === ';' && !inBraces) {
      segments.push(input.slice(start, i))
      start = i + 1
    }
  }
  segments.push(input.slice(start))
  return segments
}

function unescapeJdbcBracedValue(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed.slice(1, -1).replace(/\}\}/g, '}')
  }
  return trimmed
}

function normalizePreferredDriver(raw?: string): ConnectionDriverId | undefined {
  if (typeof raw !== 'string') return undefined
  const normalized = raw.trim().toLowerCase()
  return KNOWN_PREFERRED_DRIVERS.has(normalized) ? (normalized as ConnectionDriverId) : undefined
}

function asProfileDriver(driver: ConnectionDriverId): DatabaseDriverType {
  return driver as DatabaseDriverType
}

function hostMatchesSuffix(lowerHost: string, suffixes: readonly string[]): boolean {
  return suffixes.some((suffix) => lowerHost.endsWith(suffix))
}

function isElasticsearchCloudHost(lowerHost: string): boolean {
  return hostMatchesSuffix(lowerHost, ELASTICSEARCH_CLOUD_SUFFIXES)
}

function isSnowflakeCloudHost(lowerHost: string): boolean {
  return hostMatchesSuffix(lowerHost, SNOWFLAKE_CLOUD_SUFFIXES)
}

function isClickHouseCloudHost(lowerHost: string): boolean {
  return hostMatchesSuffix(lowerHost, CLICKHOUSE_CLOUD_SUFFIXES)
}

function isBigQueryHost(lowerHost: string, pathname: string): boolean {
  return (
    lowerHost === 'bigquery.googleapis.com' ||
    (lowerHost === 'www.googleapis.com' && /^\/bigquery\//i.test(pathname))
  )
}

export const ENGINE_CATALOG: readonly EngineMetadata[] = BUILTIN_ENGINE_CATALOG.map(
  (engine) => ({
    id: engine.id,
    label: engine.label,
    shortLabel: engine.shortLabel,
    defaultPort: engine.defaultPort ?? 0,
    supportsSsl: engine.supportsTlsConfig,
    kind:
      engine.transport === 'local-file'
        ? 'file'
        : engine.transport === 'http'
          ? 'http'
          : engine.isSql
            ? 'sql'
            : 'kv',
  })
)

export const SUPPORTED_DRIVERS: readonly DatabaseDriverType[] = ENGINE_CATALOG.map((engine) => engine.id)

export const ENGINE_BY_ID: Readonly<Record<DatabaseDriverType, EngineMetadata>> = Object.fromEntries(
  ENGINE_CATALOG.map((engine) => [engine.id, engine])
) as Readonly<Record<DatabaseDriverType, EngineMetadata>>

/**
 * Looks up static engine metadata for a supported database driver.
 */
export function getEngineMetadata(driver: DatabaseDriverType): EngineMetadata {
  const found = ENGINE_BY_ID[driver]
  if (!found) {
    throw new Error(`Unsupported database driver: ${driver}`)
  }
  return found
}

function decodeUriPart(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
      try {
        return decodeURIComponent(seq)
      } catch {
        return seq.replace(/%[0-7][0-9A-Fa-f]/g, (byte) =>
          String.fromCharCode(parseInt(byte.slice(1), 16))
        )
      }
    })
  }
}

function parsePort(portStr: string, fallbackPort: number): number | null {
  if (!portStr) return fallbackPort
  const parsed = Number(portStr)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return null
  }
  return parsed
}

export interface ResolvedTlsSettings {
  ssl: boolean
  sslMode?: SslMode
  sslRejectUnauthorized?: boolean
  error?: string
}

export function resolveTlsSettings(
  params: URLSearchParams,
  defaultSsl: boolean
): ResolvedTlsSettings {
  const rawSslMode = (params.get('sslmode') || params.get('ssl-mode') || '').trim()
  const sslMode = rawSslMode.toLowerCase()
  if (
    sslMode === 'disable' ||
    sslMode === 'disabled' ||
    sslMode === 'false' ||
    sslMode === '0' ||
    sslMode === 'off' ||
    sslMode === 'no'
  ) {
    return { ssl: false, sslMode: 'disable' }
  }
  if (sslMode === 'verify-full' || sslMode === 'verify_identity') {
    return { ssl: true, sslMode: 'verify-full', sslRejectUnauthorized: true }
  }
  if (sslMode === 'verify-ca' || sslMode === 'verify_ca') {
    return { ssl: true, sslMode: 'verify-ca', sslRejectUnauthorized: true }
  }
  if (sslMode === 'require' || sslMode === 'required') {
    return { ssl: true, sslMode: 'require', sslRejectUnauthorized: false }
  }
  if (sslMode === 'prefer') {
    return { ssl: true }
  }
  if (sslMode === 'allow') {
    return { ssl: defaultSsl }
  }
  if (sslMode.length > 0) {
    return {
      ssl: true,
      sslMode: 'verify-full',
      sslRejectUnauthorized: true,
      error: `Unsupported sslmode: ${rawSslMode}`,
    }
  }

  for (const key of ['tls', 'ssl', 'secure']) {
    const raw = params.get(key)
    if (raw === null) continue
    const trimmedRaw = raw.trim()
    if (trimmedRaw.startsWith('{')) {
      try {
        const parsedJson = JSON.parse(trimmedRaw) as unknown
        if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
          const rec = parsedJson as Record<string, unknown>
          if (rec.rejectUnauthorized === true) {
            return { ssl: true, sslMode: 'verify-full', sslRejectUnauthorized: true }
          }
          if (rec.rejectUnauthorized === false) {
            return { ssl: true, sslMode: 'require', sslRejectUnauthorized: false }
          }
        }
        return { ssl: true }
      } catch {
        return { ssl: true }
      }
    }
    const normalized = trimmedRaw.toLowerCase()
    if (
      normalized === 'false' ||
      normalized === '0' ||
      normalized === 'disable' ||
      normalized === 'disabled' ||
      normalized === 'off' ||
      normalized === 'no'
    ) {
      return { ssl: false }
    }
    if (normalized.length > 0) return { ssl: true }
  }

  return { ssl: defaultSsl }
}

export function isSupabaseHost(hostname: string): boolean {
  return /\.supabase\.(?:co|com)$/i.test((hostname || '').trim())
}

export function isSupabaseDirectHost(hostname: string): boolean {
  return /^db\.([a-z0-9-]+)\.supabase\.co$/i.test((hostname || '').trim())
}

const PLACEHOLDER_PASSWORD_RE =
  /^\[?(?:YOUR[-_]?DATABASE[-_]?PASSWORD|YOUR[-_]?PASSWORD|PASSWORD|<PASSWORD>)\]?$/i

interface StandardUrlResult {
  url: URL
  placeholderPassword: boolean
  authoritySeedList?: string
}

function safeParseUrl(candidate: string): URL | null {
  try {
    return new URL(candidate)
  } catch {
    return null
  }
}

function isValidAuthoritySeedItem(rawHostPort: string): boolean {
  const m =
    /^(\[[0-9a-fA-F:%.]+\]|[A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?)(?::(\d{1,5}))?$/.exec(
      rawHostPort
    )
  if (!m) return false
  if (/^\d+$/.test(m[1])) return false
  if (m[2]) {
    const port = Number(m[2])
    if (port < 1 || port > 65535) return false
  }
  return true
}

export function splitCommaSeedAuthority(hostAndRest: string): {
  primaryHostAndRest: string
  authoritySeedList?: string
} {
  const delimIdx = hostAndRest.search(/[/?#]/)
  const rawAuthority = delimIdx >= 0 ? hostAndRest.slice(0, delimIdx) : hostAndRest
  if (!rawAuthority.includes(',')) {
    return { primaryHostAndRest: hostAndRest }
  }
  const items = rawAuthority.split(',')
  if (items.length < 2 || !items.every(isValidAuthoritySeedItem)) {
    return { primaryHostAndRest: hostAndRest }
  }
  const suffix = delimIdx >= 0 ? hostAndRest.slice(delimIdx) : ''
  return {
    primaryHostAndRest: `${items[0]}${suffix}`,
    authoritySeedList: rawAuthority,
  }
}

function replaceAuthorityHostPreservingPath(
  scrubbedUrlString: string,
  authoritySeedList?: string
): string {
  if (!authoritySeedList) return scrubbedUrlString
  const schemeEnd = scrubbedUrlString.indexOf('://')
  const afterScheme = scrubbedUrlString.slice(schemeEnd + 3)
  const delimIdx = afterScheme.search(/[/?#]/)
  const suffix = delimIdx >= 0 ? afterScheme.slice(delimIdx) : ''
  return `${scrubbedUrlString.slice(0, schemeEnd + 3)}${authoritySeedList}${suffix}`
}

function buildPasswordNormalizedUrl(
  prefix: string,
  rawPass: string,
  hostAndRest: string
): StandardUrlResult | null {
  const { primaryHostAndRest, authoritySeedList } = splitCommaSeedAuthority(hostAndRest)
  const trimmedPass = rawPass.trim()
  if (!trimmedPass || PLACEHOLDER_PASSWORD_RE.test(trimmedPass)) {
    const parsed = safeParseUrl(`${prefix}@${primaryHostAndRest}`)
    return parsed
      ? { url: parsed, placeholderPassword: true, ...(authoritySeedList ? { authoritySeedList } : {}) }
      : null
  }
  const parsed = safeParseUrl(
    `${prefix}:${encodeURIComponent(decodeUriPart(rawPass))}@${primaryHostAndRest}`
  )
  return parsed
    ? { url: parsed, placeholderPassword: false, ...(authoritySeedList ? { authoritySeedList } : {}) }
    : null
}

function normalizeRawUriInput(rawUri: string): string {
  let value = rawUri.trim()
  const envAssign = /^[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.+)$/.exec(value)
  if (envAssign && envAssign[1]) {
    const rhs = envAssign[1].trim()
    if (
      /^["']?(?:jdbc:[a-zA-Z][a-zA-Z0-9+.-]*:(?:\/\/|thin:)|[a-zA-Z][a-zA-Z0-9+.-]*:\/\/|(?:sqlite|sqlite3|duckdb|file):)/i.test(
        rhs
      )
    ) {
      value = rhs
    }
  }
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim()
  }
  return value
}

function recoverAuthorityUrl(rawUri: string): StandardUrlResult | null {
  const schemeEnd = rawUri.indexOf('://')
  if (schemeEnd <= 0) return null

  const schemePrefix = rawUri.slice(0, schemeEnd + 3)
  const body = rawUri.slice(schemeEnd + 3)
  const delimIdx = body.search(/[:/?#@[\]]/)
  if (delimIdx < 0 || body[delimIdx] !== ':') return null

  const atIdx = findCredentialAuthorityAtIndex(schemePrefix, body, delimIdx)
  if (atIdx <= delimIdx) return null

  return buildPasswordNormalizedUrl(
    `${schemePrefix}${body.slice(0, delimIdx)}`,
    body.slice(delimIdx + 1, atIdx),
    body.slice(atIdx + 1)
  )
}

function recoverCommaSeedAuthorityUrl(rawUri: string): StandardUrlResult | null {
  const m =
    /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)(?:([^:/?#\s@[\]]*)@)?([^/?#\s@]+(?:,[^/?#\s@]+)+)(.*)$/.exec(
      rawUri
    )
  if (!m) return null
  const { primaryHostAndRest, authoritySeedList } = splitCommaSeedAuthority(`${m[3]}${m[4]}`)
  if (!authoritySeedList) return null
  const prefix = m[2] !== undefined ? `${m[1]}${m[2]}@` : m[1]
  const parsed = safeParseUrl(`${prefix}${primaryHostAndRest}`)
  return parsed ? { url: parsed, placeholderPassword: false, authoritySeedList } : null
}

function shouldAttemptAuthorityRecovery(direct: URL, rawUri: string): boolean {
  if (
    (direct.protocol === 'mongodb:' ||
      direct.protocol === 'mongodb+srv:' ||
      direct.protocol === 'cassandra:' ||
      direct.protocol === 'cassandras:' ||
      direct.protocol === 'scylla:' ||
      direct.protocol === 'cql:') &&
    direct.hostname.includes(',')
  ) {
    return true
  }
  if (direct.hostname.startsWith('[')) {
    return false
  }
  const hasAtInSuffix = (direct.pathname + direct.search + direct.hash).includes('@')
  if (!hasAtInSuffix) return false
  if (direct.password.length > 0) {
    return true
  }
  const hasColonBeforeDelim = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^:/?#\s@[\]]*:/.test(rawUri)
  return hasColonBeforeDelim
}

function parseStandardUrl(rawUri: string): StandardUrlResult | null {
  // Always normalize bracketed userinfo passwords BEFORE calling new URL(), because inputs
  // without '#' (e.g. postgres://user:[MyPass]@host) parse cleanly in WHATWG URL and would
  // otherwise keep literal '[' and ']' inside url.password.
  const bracketMatch =
    /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^:/?#\s@[\]]*):\[([^\]]*)\]@(.+)$/.exec(rawUri)
  if (bracketMatch) {
    const normalized = buildPasswordNormalizedUrl(
      bracketMatch[1],
      bracketMatch[2],
      bracketMatch[3]
    )
    if (normalized) return normalized
  }

  const direct = safeParseUrl(rawUri)
  if (direct && !shouldAttemptAuthorityRecovery(direct, rawUri)) {
    return { url: direct, placeholderPassword: false }
  }

  // Recover URIs whose unencoded '/', '#' or '?' in password truncated the authority or confused new URL()
  const recovered = recoverAuthorityUrl(rawUri)
  if (recovered) {
    if (
      direct &&
      direct.password.length > 0 &&
      recovered.url.host === direct.host &&
      recovered.url.pathname === direct.pathname
    ) {
      return { url: direct, placeholderPassword: false }
    }
    return recovered
  }

  const commaRecovered = recoverCommaSeedAuthorityUrl(rawUri)
  if (commaRecovered) {
    return commaRecovered
  }

  return direct ? { url: direct, placeholderPassword: false } : null
}

function resolveUriPassword(
  rawPassword: string | undefined,
  placeholderFromUrl: boolean
): { password?: string; placeholderPassword: boolean } {
  const isPlaceholder =
    placeholderFromUrl || (rawPassword ? PLACEHOLDER_PASSWORD_RE.test(rawPassword.trim()) : false)
  return {
    password: rawPassword && !isPlaceholder ? rawPassword : undefined,
    placeholderPassword: isPlaceholder,
  }
}

function buildSuccessResult(
  profile: Partial<ConnectionProfile>,
  options?: { user?: string; password?: string; authToken?: string; placeholderPassword?: boolean }
): ParsedConnectionUri {
  if (options?.user !== undefined) profile.user = options.user
  if (options?.password !== undefined) profile.hasPassword = true
  if (options?.authToken !== undefined) profile.hasAuthToken = true

  const result: ParsedConnectionUri = { ok: true, profile }
  if (options?.password !== undefined) result.password = options.password
  if (options?.authToken !== undefined) result.authToken = options.authToken
  if (options?.placeholderPassword) result.placeholderPassword = true
  return result
}

function buildHttpOrigin(protocol: 'http' | 'https', hostname: string, port: number): string {
  const isStandardPort = (protocol === 'http' && port === 80) || (protocol === 'https' && port === 443)
  return isStandardPort ? `${protocol}://${hostname}` : `${protocol}://${hostname}:${port}`
}

interface SqlUriSpec {
  readonly driver: DatabaseDriverType
  readonly defaultPort: number
  readonly defaultDatabase: string
  readonly defaultSsl: boolean
}

const SQL_URI_SPECS: Readonly<Record<string, SqlUriSpec>> = {
  postgres: { driver: 'postgres', defaultPort: 5432, defaultDatabase: 'postgres', defaultSsl: false },
  postgresql: { driver: 'postgres', defaultPort: 5432, defaultDatabase: 'postgres', defaultSsl: false },
  pg: { driver: 'postgres', defaultPort: 5432, defaultDatabase: 'postgres', defaultSsl: false },
  cockroachdb: { driver: 'cockroachdb', defaultPort: 26257, defaultDatabase: 'defaultdb', defaultSsl: true },
  cockroach: { driver: 'cockroachdb', defaultPort: 26257, defaultDatabase: 'defaultdb', defaultSsl: true },
  mysql: { driver: 'mysql', defaultPort: 3306, defaultDatabase: '', defaultSsl: false },
  mysql2: { driver: 'mysql', defaultPort: 3306, defaultDatabase: '', defaultSsl: false },
  mariadb: { driver: 'mariadb', defaultPort: 3306, defaultDatabase: '', defaultSsl: false },
  mssql: { driver: 'mssql', defaultPort: 1433, defaultDatabase: 'master', defaultSsl: false },
  sqlserver: { driver: 'mssql', defaultPort: 1433, defaultDatabase: 'master', defaultSsl: false },
  oracle: { driver: 'oracle', defaultPort: 1521, defaultDatabase: 'FREEPDB1', defaultSsl: false },
  oracledb: { driver: 'oracle', defaultPort: 1521, defaultDatabase: 'FREEPDB1', defaultSsl: false },
  mongodb: { driver: 'mongodb', defaultPort: 27017, defaultDatabase: 'admin', defaultSsl: false },
  'mongodb+srv': { driver: 'mongodb', defaultPort: 27017, defaultDatabase: 'admin', defaultSsl: true },
}

function resolveSharedSqlSpec(
  scheme: string,
  url: URL,
  baseSpec: SqlUriSpec,
  preferredDriver?: ConnectionDriverId
): SqlUriSpec {
  const lowerHost = url.hostname.toLowerCase()
  if (scheme === 'postgres' || scheme === 'postgresql' || scheme === 'pg') {
    const isPostgresOnlyCloud = hostMatchesSuffix(lowerHost, POSTGRES_ONLY_CLOUD_SUFFIXES)
    const isCockroachSignal =
      lowerHost.endsWith('.cockroachlabs.cloud') ||
      url.port === '26257' ||
      (preferredDriver === 'cockroachdb' && !isPostgresOnlyCloud)
    if (isCockroachSignal) {
      return SQL_URI_SPECS.cockroachdb
    }
  }
  if (scheme === 'mysql' || scheme === 'mysql2') {
    const isMysqlOnlyCloud = hostMatchesSuffix(lowerHost, MYSQL_ONLY_CLOUD_SUFFIXES)
    if (preferredDriver === 'mariadb' && !isMysqlOnlyCloud) {
      return SQL_URI_SPECS.mariadb
    }
  }
  return baseSpec
}

function parseSqlNetworkUri(
  url: URL,
  spec: SqlUriSpec,
  placeholderFromUrl = false,
  authoritySeedList?: string
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, spec.driver)
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const port = parsePort(url.port, spec.defaultPort)
  if (port === null) {
    return { ok: false, error: `Invalid port in ${spec.driver} connection URI.` }
  }

  const rawDb = decodeTrimmedPathname(url.pathname)
  if (spec.driver === 'oracle') {
    const oracleIdentRe = /^[A-Za-z0-9_.$#-]{1,128}$/
    if (/[\s()=/\\\u0000-\u001f\u007f]/.test(url.hostname)) {
      return { ok: false, error: 'Invalid host in Oracle connection URI.' }
    }
    const rawSid = (url.searchParams.get('sid') || '').trim()
    const rawServiceName = (url.searchParams.get('serviceName') || '').trim()
    const rawService = (url.searchParams.get('service') || '').trim()
    for (const [label, value] of [
      ['SID', rawSid],
      ['serviceName', rawServiceName],
      ['service', rawService],
      ['service name', rawDb],
    ] as const) {
      if (value && !oracleIdentRe.test(value)) {
        return {
          ok: false,
          error: `Invalid Oracle ${label} in connection URI: must match /^[A-Za-z0-9_.$#-]{1,128}$/.`,
        }
      }
    }
  }
  const hasOracleQueryTarget =
    spec.driver === 'oracle' &&
    ['sid', 'serviceName', 'service'].some((key) =>
      Boolean((url.searchParams.get(key) || '').trim())
    )
  const database = rawDb || (hasOracleQueryTarget ? '' : spec.defaultDatabase)
  const user = url.username ? decodeUriPart(url.username) : undefined
  const rawPassword = url.password ? decodeUriPart(url.password) : undefined
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)
  const defaultSsl = spec.defaultSsl || isCloudDatabaseHost(url.hostname)
  let tls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (tls.error) {
    return { ok: false, error: tls.error }
  }
  if (
    spec.driver === 'mssql' &&
    tls.sslMode === undefined &&
    !url.searchParams.has('ssl') &&
    !url.searchParams.has('tls')
  ) {
    const encRaw = (url.searchParams.get('encrypt') || '').trim().toLowerCase()
    const trustRaw = (url.searchParams.get('trustServerCertificate') || '').trim().toLowerCase()
    tls = resolveMssqlEncryptTls(tls, encRaw, trustRaw)
    if (tls.error) {
      return { ok: false, error: tls.error }
    }
  }
  const rawOptions = url.searchParams.get('options')
  const options = rawOptions && rawOptions.trim().length > 0 ? rawOptions.trim() : undefined
  const hasOracleUrlParams =
    spec.driver === 'oracle' &&
    ['schema', 'sid', 'serviceName', 'service', 'ssl_server_cert_dn', 'sslServerCertDN'].some(
      (key) => url.searchParams.has(key)
    )
  const networkUrl =
    spec.driver === 'mongodb' || hasOracleUrlParams
      ? scrubParsedStandardUrl(url, authoritySeedList)
      : undefined

  return buildSuccessResult(
    {
      driver: spec.driver,
      name: url.hostname,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
      ...(networkUrl ? { url: networkUrl } : {}),
      ...(options ? { options } : {}),
    },
    { user, password, placeholderPassword }
  )
}

function parseRedisUri(
  url: URL,
  scheme: string,
  placeholderFromUrl = false
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'redis')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const port = parsePort(url.port, 6379)
  if (port === null) {
    return { ok: false, error: 'Invalid port in redis connection URI.' }
  }

  const rawDbSegment = decodeTrimmedPathname(url.pathname)
  const dbCandidate = rawDbSegment || (url.searchParams.get('db') ?? '')
  let redisDb = 0
  if (dbCandidate.length > 0) {
    if (!/^\d+$/.test(dbCandidate)) {
      return { ok: false, error: `Invalid Redis database index: '${dbCandidate}'. Expected 0..15.` }
    }
    const parsedDb = Number(dbCandidate)
    if (parsedDb < 0 || parsedDb > 15) {
      return { ok: false, error: `Redis database index '${dbCandidate}' out of range (0..15).` }
    }
    redisDb = parsedDb
  }

  const defaultSsl =
    scheme === 'rediss' || scheme === 'valkeys' || isCloudDatabaseHost(url.hostname)
  const tls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (tls.error) {
    return { ok: false, error: tls.error }
  }
  const user = url.username ? decodeUriPart(url.username) : undefined
  const queryPassword = url.searchParams.get('password') || undefined
  const rawPassword = url.password ? decodeUriPart(url.password) : queryPassword
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: 'redis',
      name: url.hostname,
      host: url.hostname,
      port,
      database: String(redisDb),
      redisDb,
      ...toProfileTlsFields(tls),
    },
    { user, password, placeholderPassword }
  )
}

type ClickHouseScheme =
  | 'clickhouse'
  | 'clickhouses'
  | 'clickhouse+http'
  | 'clickhouse+https'
  | 'http'
  | 'https'

const CLICKHOUSE_DEFAULT_PORTS: Readonly<Record<ClickHouseScheme, number>> = {
  clickhouse: 8123,
  clickhouses: 8443,
  'clickhouse+http': 8123,
  'clickhouse+https': 8443,
  http: 80,
  https: 443,
}

function parseClickHouseUri(
  url: URL,
  scheme: ClickHouseScheme,
  placeholderFromUrl = false
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'ClickHouse')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const isPlainHttp = scheme === 'http' || scheme === 'clickhouse+http'
  const defaultSsl =
    scheme === 'https' ||
    scheme === 'clickhouses' ||
    scheme === 'clickhouse+https' ||
    (!isPlainHttp && isCloudDatabaseHost(url.hostname))
  const chTls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (chTls.error) {
    return { ok: false, error: chTls.error }
  }
  const { ssl } = chTls
  const port = parsePort(url.port, CLICKHOUSE_DEFAULT_PORTS[scheme])
  if (port === null) {
    return { ok: false, error: 'Invalid port in ClickHouse connection URI.' }
  }

  const normalizedUrl = buildHttpOrigin(ssl ? 'https' : 'http', url.hostname, port)
  const pathDb = decodeTrimmedPathname(url.pathname)
  const database = pathDb || url.searchParams.get('database') || 'default'
  const user = url.username ? decodeUriPart(url.username) : (url.searchParams.get('user') || undefined)
  const rawPassword = url.password
    ? decodeUriPart(url.password)
    : (url.searchParams.get('password') || undefined)
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: 'clickhouse',
      name: url.hostname,
      url: normalizedUrl,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(chTls),
    },
    { user, password, placeholderPassword }
  )
}

function parseLibsqlUri(url: URL): ParsedConnectionUri {
  if (!url.hostname) {
    return { ok: false, error: 'Missing host in LibSQL connection URI.' }
  }

  const proto = url.protocol.toLowerCase()
  const defaultSsl =
    proto !== 'http:' && proto !== 'ws:' && proto !== 'libsql+http:' && proto !== 'libsql+ws:'
  const libTls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (libTls.error) {
    return { ok: false, error: libTls.error }
  }
  const { ssl } = libTls
  const port = parsePort(url.port, ssl ? 443 : 80)
  if (port === null) {
    return { ok: false, error: 'Invalid port in LibSQL connection URI.' }
  }

  const cleanPath = url.pathname && url.pathname !== '/' ? url.pathname.replace(/\/+$/, '') : ''
  const normalizedUrl = `${buildHttpOrigin(ssl ? 'https' : 'http', url.hostname, port)}${cleanPath}`
  const pathDb = decodeUriPart(url.pathname.replace(/^\/+/, '').replace(/\/+$/, ''))
  const database = pathDb || url.hostname
  const authTokenRaw =
    url.searchParams.get('authToken') ??
    url.searchParams.get('auth_token') ??
    url.searchParams.get('jwt')
  const authToken = authTokenRaw && authTokenRaw.length > 0 ? authTokenRaw : undefined
  const validated = validateLibsqlEndpointUrl(normalizedUrl, {
    hasAuthToken: Boolean(authToken),
  })
  if (!validated.ok) {
    return { ok: false, error: validated.error }
  }

  return buildSuccessResult(
    {
      driver: 'libsql',
      name: url.hostname,
      url: normalizedUrl,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(libTls),
    },
    { authToken }
  )
}

const D1_ENDPOINT_CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/
export const SENSITIVE_URL_QUERY_PARAM_RE =
  /^(?:(?:.*[-_])?(?:token|pass(?:word|wd|phrase)?|pwd|secret|api[-_]?key|apikey|key|jwt|bearer|credentials?|auth[-_]?token|authtoken|authorization|sig(?:nature)?)|(?:auth|access|refresh|id|api|client|session|private|secret|signing|encryption)[_-]?(?:token|key|secret|pass(?:word|wd|phrase)?|pwd)|.*(?:pass(?:word|wd|phrase)|secret|token|apikey|privatekey))$/i

function isD1LoopbackHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase()
  if (host === 'localhost' || host === '[::1]' || host === '::1') return true
  if (!/^127(?:\.\d{1,3}){3}$/.test(host)) return false
  return host.split('.').every((part) => Number(part) <= 255)
}

export function isD1HttpLoopbackEndpoint(rawUrl: string): boolean {
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' && isD1LoopbackHostname(parsed.hostname)
  } catch {
    return false
  }
}

export function validateD1EndpointUrl(
  rawUrl: string,
  options?: { hasAuthToken?: boolean }
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { ok: false, error: 'Cloudflare D1 endpoint URL cannot be empty.' }
  }
  if (D1_ENDPOINT_CONTROL_CHARS_RE.test(trimmed)) {
    return { ok: false, error: 'Cloudflare D1 endpoint URL must not contain control characters.' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'Cloudflare D1 endpoint URL is not a valid absolute URL.' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      error: `Unsupported Cloudflare D1 endpoint scheme "${parsed.protocol}" — only http(s) is allowed.`,
    }
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error:
        'Cloudflare D1 endpoint URL must not contain embedded credentials; store the API token in Secrets.',
    }
  }
  for (const key of parsed.searchParams.keys()) {
    if (isSensitiveUriParamKey(key)) {
      return {
        ok: false,
        error: `Cloudflare D1 endpoint URL must not include credential query parameter "${key}"; store the API token in Secrets.`,
      }
    }
  }
  if (parsed.protocol === 'http:') {
    if (!isD1LoopbackHostname(parsed.hostname)) {
      return {
        ok: false,
        error:
          'Cloudflare D1 endpoint URL must use HTTPS; plain HTTP is only allowed for localhost, 127.0.0.0/8, or [::1].',
      }
    }
    if (options?.hasAuthToken) {
      return {
        ok: false,
        error:
          'Cloudflare D1 endpoint URL cannot send an API token over plain HTTP; use HTTPS or remove the token for localhost/loopback emulators.',
      }
    }
  }
  return { ok: true, url: trimmed }
}

export function validateLibsqlEndpointUrl(
  rawUrl: string,
  options?: { hasAuthToken?: boolean }
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { ok: false, error: 'LibSQL endpoint URL cannot be empty.' }
  }
  if (D1_ENDPOINT_CONTROL_CHARS_RE.test(trimmed)) {
    return { ok: false, error: 'LibSQL endpoint URL must not contain control characters.' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'LibSQL endpoint URL is not a valid absolute URL.' }
  }
  if (
    parsed.protocol !== 'https:' &&
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'libsql:'
  ) {
    return {
      ok: false,
      error: `Unsupported LibSQL endpoint scheme "${parsed.protocol}" — only https, libsql, or loopback http is allowed.`,
    }
  }
  if (!parsed.hostname) {
    return { ok: false, error: 'LibSQL endpoint URL must include a valid host.' }
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error:
        'LibSQL endpoint URL must not contain embedded credentials; store the auth token in Secrets.',
    }
  }
  for (const key of parsed.searchParams.keys()) {
    if (isSensitiveUriParamKey(key)) {
      return {
        ok: false,
        error: `LibSQL endpoint URL must not include credential query parameter "${key}"; store the auth token in Secrets.`,
      }
    }
  }
  if (parsed.protocol === 'http:') {
    if (!isD1LoopbackHostname(parsed.hostname)) {
      return {
        ok: false,
        error:
          'LibSQL endpoint URL must use HTTPS (or libsql://); plain HTTP is only allowed for localhost, 127.0.0.0/8, or [::1].',
      }
    }
    if (options?.hasAuthToken) {
      return {
        ok: false,
        error:
          'LibSQL endpoint URL cannot send an auth token over plain HTTP; use HTTPS or remove the token for localhost/loopback emulators.',
      }
    }
  }
  return { ok: true, url: trimmed }
}

function scrubQueryOrHashPairs(segment: string): string {
  return segment
    .split('&')
    .filter((pair) => {
      const eqIdx = pair.indexOf('=')
      if (eqIdx <= 0) return true
      const rawKey = pair.slice(0, eqIdx).trim()
      return !isSensitiveUriParamKey(rawKey)
    })
    .join('&')
}

function scrubParsedStandardUrl(parsed: URL, authoritySeedList?: string): string {
  const clone = new URL(parsed.toString())
  clone.username = ''
  clone.password = ''
  if (clone.search.length > 1) {
    const cleanedSearch = scrubQueryOrHashPairs(clone.search.slice(1))
    clone.search = cleanedSearch ? `?${cleanedSearch}` : ''
  }
  if (clone.hash.length > 1) {
    const rawFrag = clone.hash.slice(1)
    const qIdx = rawFrag.indexOf('?')
    let cleanedFrag: string
    if (qIdx >= 0) {
      const prefix = scrubQueryOrHashPairs(rawFrag.slice(0, qIdx))
      const tail = scrubQueryOrHashPairs(rawFrag.slice(qIdx + 1))
      cleanedFrag = tail ? `${prefix}?${tail}` : prefix
    } else {
      cleanedFrag = scrubQueryOrHashPairs(rawFrag)
    }
    clone.hash = cleanedFrag ? `#${cleanedFrag}` : ''
  }
  return replaceAuthorityHostPreservingPath(clone.toString(), authoritySeedList)
}

export function scrubUrlCredentials(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim()
  if (!trimmed) return undefined
  const recovered = parseStandardUrl(trimmed)
  if (!recovered) return undefined
  return scrubParsedStandardUrl(recovered.url, recovered.authoritySeedList)
}

function parseD1Uri(
  url: URL,
  scheme: 'd1' | 'd1+http' | 'd1+https' = 'd1'
): ParsedConnectionUri {
  const accountId = decodeUriPart(url.hostname)
  const databaseId = decodeTrimmedPathname(url.pathname)
  if (!accountId) {
    return { ok: false, error: 'Cloudflare D1 URI must include an account ID (d1://account/database).' }
  }
  if (!databaseId) {
    return { ok: false, error: 'Cloudflare D1 URI must include a database ID (d1://account/database).' }
  }
  if (!D1_ID_RE.test(accountId) || !D1_ID_RE.test(databaseId)) {
    return {
      ok: false,
      error: 'Cloudflare D1 Account ID and Database ID may only contain letters, digits, "-" and "_".',
    }
  }
  const tokenRaw =
    url.searchParams.get('token') ??
    url.searchParams.get('authToken') ??
    url.searchParams.get('auth_token')
  const authToken = tokenRaw && tokenRaw.length > 0 ? tokenRaw : undefined
  const endpoint = (url.searchParams.get('endpoint') ?? '').trim()
  const profile: Partial<ConnectionProfile> = {
    driver: 'd1',
    name: databaseId,
    database: databaseId,
    d1AccountId: accountId,
    d1DatabaseId: databaseId,
    ssl: scheme !== 'd1+http',
  }
  if (endpoint) {
    const validated = validateD1EndpointUrl(endpoint, {
      hasAuthToken: Boolean(authToken && authToken.trim().length > 0),
    })
    if (!validated.ok) {
      return { ok: false, error: validated.error }
    }
    profile.url = validated.url
    profile.ssl = validated.url.startsWith('https:')
  }
  return buildSuccessResult(profile, { authToken })
}

function parseD1HttpUri(url: URL): ParsedConnectionUri {
  if (!url.hostname) {
    return { ok: false, error: 'Missing host in Cloudflare D1 endpoint URL.' }
  }
  const pathMatch = D1_REST_API_PATH_RE.exec(url.pathname)
  const accountId = pathMatch
    ? decodeUriPart(pathMatch[1])
    : (url.searchParams.get('accountId') || url.searchParams.get('account_id') || '').trim()
  const databaseId = pathMatch
    ? decodeUriPart(pathMatch[2])
    : (
        url.searchParams.get('databaseId') ||
        url.searchParams.get('database_id') ||
        url.searchParams.get('database') ||
        ''
      ).trim()
  if (
    (pathMatch && (!D1_ID_RE.test(accountId) || !D1_ID_RE.test(databaseId))) ||
    (accountId && !D1_ID_RE.test(accountId)) ||
    (databaseId && !D1_ID_RE.test(databaseId))
  ) {
    return {
      ok: false,
      error: 'Cloudflare D1 Account ID and Database ID may only contain letters, digits, "-" and "_".',
    }
  }
  const tokenRaw =
    url.searchParams.get('token') ??
    url.searchParams.get('authToken') ??
    url.searchParams.get('auth_token') ??
    url.searchParams.get('api_token') ??
    url.searchParams.get('apiToken')
  const authToken = tokenRaw && tokenRaw.length > 0 ? tokenRaw : undefined

  const cleanClone = new URL(url.toString())
  cleanClone.username = ''
  cleanClone.password = ''
  if (pathMatch) {
    cleanClone.pathname = `/client/v4/accounts/${accountId}/d1/database/${databaseId}`
    cleanClone.search = ''
    cleanClone.hash = ''
  }
  const scrubbedUrl = scrubParsedStandardUrl(cleanClone).replace(/\/+$/, '')
  const validated = validateD1EndpointUrl(scrubbedUrl, {
    hasAuthToken: Boolean(authToken && authToken.trim().length > 0),
  })
  if (!validated.ok) {
    return { ok: false, error: validated.error }
  }

  const profile: Partial<ConnectionProfile> = {
    driver: 'd1',
    name: databaseId || url.hostname,
    database: databaseId || 'main',
    url: validated.url,
    ssl: url.protocol === 'https:',
    ...(accountId ? { d1AccountId: accountId } : {}),
    ...(databaseId ? { d1DatabaseId: databaseId } : {}),
  }
  return buildSuccessResult(profile, { authToken })
}

type ElasticsearchScheme =
  | 'elasticsearch'
  | 'elasticsearch+http'
  | 'elasticsearch+https'
  | 'es'
  | 'es+http'
  | 'es+https'
  | 'opensearch'
  | 'opensearch+http'
  | 'opensearch+https'
  | 'http'
  | 'https'

const ELASTICSEARCH_EXPLICIT_SCHEMES: ReadonlySet<string> = new Set([
  'elasticsearch',
  'elasticsearch+http',
  'elasticsearch+https',
  'es',
  'es+http',
  'es+https',
  'opensearch',
  'opensearch+http',
  'opensearch+https',
])

function parseElasticsearchUri(
  url: URL,
  scheme: ElasticsearchScheme,
  placeholderFromUrl = false
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'Elasticsearch')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const isPlainHttp = scheme === 'http' || scheme.endsWith('+http')
  const isHttps = scheme === 'https' || scheme.endsWith('+https')
  const isCloudHost = isElasticsearchCloudHost(url.hostname.toLowerCase())
  const defaultSsl = isHttps || url.port === '9243' || (!isPlainHttp && isCloudHost)
  const tls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (tls.error) {
    return { ok: false, error: tls.error }
  }

  const lowerHost = url.hostname.toLowerCase()
  const cloudDefaultPort =
    lowerHost.endsWith('.elastic-cloud.com') || lowerHost.endsWith('.found.io') ? 9243 : 443
  const fallbackPort =
    scheme === 'https'
      ? 443
      : scheme === 'http'
        ? 80
        : isHttps
          ? 9243
          : tls.ssl && isCloudHost
            ? cloudDefaultPort
            : 9200
  const port = parsePort(url.port, fallbackPort)
  if (port === null) {
    return { ok: false, error: 'Invalid port in Elasticsearch connection URI.' }
  }

  const cleanPath = url.pathname && url.pathname !== '/' ? url.pathname.replace(/\/+$/, '') : ''
  const normalizedUrl = `${buildHttpOrigin(tls.ssl ? 'https' : 'http', url.hostname, port)}${cleanPath}`
  const indexParam = (url.searchParams.get('index') || '').trim()
  const database = indexParam || '_all'
  const user = url.username ? decodeUriPart(url.username) : undefined
  const apiKeyParam =
    url.searchParams.get('apiKey') || url.searchParams.get('api_key') || undefined
  const rawPassword = url.password ? decodeUriPart(url.password) : apiKeyParam
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: asProfileDriver('elasticsearch'),
      name: url.hostname,
      url: normalizedUrl,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
    },
    { user, password, placeholderPassword }
  )
}

const UNSAFE_HOST_RE =
  /[\u0000-\u001f\u007f\s"'<>\\;,]|%(?:[01][0-9a-fA-F]|20|22|27|3[cCeE]|5[cC]|7[fF])/
const UNSAFE_OPTION_VAL_RE = /[\u0000-\u001f\u007f,;"'=]/

function validateParsedHostname(hostname: string, label: string): string | null {
  if (!hostname) {
    return `Missing host in ${label} connection URI.`
  }
  if (UNSAFE_HOST_RE.test(hostname)) {
    return `Invalid host in ${label} connection URI.`
  }
  return null
}

function formatKeyValueOptions(
  entries: readonly [string, string | undefined][],
  label: string
): { ok: true; value?: string } | { ok: false; error: string } {
  const parts: string[] = []
  for (const [key, rawVal] of entries) {
    const val = (rawVal || '').trim()
    if (!val) continue
    if (UNSAFE_OPTION_VAL_RE.test(val)) {
      return {
        ok: false,
        error: `Invalid ${label} option "${key}": contains disallowed delimiter or control characters.`,
      }
    }
    parts.push(`${key}=${val}`)
  }
  return { ok: true, value: parts.length > 0 ? parts.join(',') : undefined }
}

function parseSnowflakeUri(url: URL, placeholderFromUrl = false): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'Snowflake')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const port = parsePort(url.port, 443)
  if (port === null) {
    return { ok: false, error: 'Invalid port in Snowflake connection URI.' }
  }

  const tls = resolveTlsSettings(url.searchParams, url.protocol !== 'http:')
  if (tls.error) {
    return { ok: false, error: tls.error }
  }

  const pathSegments = url.pathname
    .split('/')
    .map((seg) => decodeUriPart(seg).trim())
    .filter(Boolean)
  const database =
    pathSegments[0] ||
    (url.searchParams.get('database') || url.searchParams.get('db') || '').trim()
  const schema = pathSegments[1] || (url.searchParams.get('schema') || '').trim() || undefined
  const hostAccount = url.hostname.replace(/\.snowflakecomputing\.(?:com|cn|mil)$/i, '')
  const account = (url.searchParams.get('account') || '').trim() || hostAccount
  const warehouse = (url.searchParams.get('warehouse') || '').trim() || undefined
  const role = (url.searchParams.get('role') || '').trim() || undefined
  const authenticator = (url.searchParams.get('authenticator') || '').trim() || undefined
  const optionsRes = formatKeyValueOptions(
    [
      ['account', account],
      ['warehouse', warehouse],
      ['schema', schema],
      ['role', role],
      ['authenticator', authenticator],
    ],
    'Snowflake'
  )
  if (!optionsRes.ok) {
    return { ok: false, error: optionsRes.error }
  }
  const options = optionsRes.value

  const user = url.username
    ? decodeUriPart(url.username)
    : (url.searchParams.get('user') || url.searchParams.get('username') || undefined)
  const rawPassword = url.password
    ? decodeUriPart(url.password)
    : (url.searchParams.get('password') || undefined)
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: asProfileDriver('snowflake'),
      name: account || url.hostname,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
      ...(options ? { options } : {}),
    },
    { user, password, placeholderPassword }
  )
}

function parseBigQueryUri(url: URL): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'BigQuery')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const port = parsePort(url.port, url.protocol === 'http:' ? 80 : 443)
  if (port === null) {
    return { ok: false, error: 'Invalid port in BigQuery connection URI.' }
  }

  const tls = resolveTlsSettings(url.searchParams, url.protocol !== 'http:')
  if (tls.error) {
    return { ok: false, error: tls.error }
  }

  const restMatch = BIGQUERY_REST_PATH_RE.exec(url.pathname)
  const isBqScheme = url.protocol.toLowerCase() === 'bigquery:'
  const pathSegments = url.pathname
    .split('/')
    .map((seg) => decodeUriPart(seg).trim())
    .filter(Boolean)

  const projectId =
    (url.searchParams.get('projectId') || url.searchParams.get('project') || '').trim() ||
    (restMatch ? decodeUriPart(restMatch[1]) : '') ||
    (isBqScheme ? decodeUriPart(url.hostname) : '')
  const dataset =
    (url.searchParams.get('dataset') || '').trim() ||
    (restMatch && restMatch[2] ? decodeUriPart(restMatch[2]) : '') ||
    (isBqScheme ? pathSegments[0] || '' : '') ||
    'default'
  const location = (url.searchParams.get('location') || '').trim() || undefined
  // Never accept local filesystem keyFilename paths from URIs (must be configured manually)
  const optionsRes = formatKeyValueOptions(
    [
      ['projectId', projectId || undefined],
      ['location', location],
    ],
    'BigQuery'
  )
  if (!optionsRes.ok) {
    return { ok: false, error: optionsRes.error }
  }
  const options = optionsRes.value

  const host = projectId || url.hostname
  return buildSuccessResult({
    driver: asProfileDriver('bigquery'),
    name: host,
    host,
    port,
    database: dataset,
    ...toProfileTlsFields(tls),
    ...(options ? { options } : {}),
  })
}

function parseCassandraUri(
  url: URL,
  scheme: string,
  placeholderFromUrl = false,
  authoritySeedList?: string
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'Cassandra')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const port = parsePort(url.port, 9042)
  if (port === null) {
    return { ok: false, error: 'Invalid port in Cassandra connection URI.' }
  }

  const defaultSsl = scheme === 'cassandras' || isCloudDatabaseHost(url.hostname)
  const tls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (tls.error) {
    return { ok: false, error: tls.error }
  }

  const contactPoints = authoritySeedList
    ? authoritySeedList
        .split(',')
        .map((entry) => entry.replace(/:\d{1,5}$/, '').trim())
        .filter(Boolean)
        .join(',')
    : url.hostname
  const pathKeyspace = decodeTrimmedPathname(url.pathname)
  const database = pathKeyspace || (url.searchParams.get('keyspace') || '').trim()
  const localDataCenter = (
    url.searchParams.get('localDataCenter') ||
    url.searchParams.get('dc') ||
    url.searchParams.get('datacenter') ||
    ''
  ).trim()
  const optionsRes = formatKeyValueOptions(
    [['localDataCenter', localDataCenter || undefined]],
    'Cassandra'
  )
  if (!optionsRes.ok) {
    return { ok: false, error: optionsRes.error }
  }
  const options = optionsRes.value
  const user = url.username ? decodeUriPart(url.username) : undefined
  const rawPassword = url.password ? decodeUriPart(url.password) : undefined
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: asProfileDriver('cassandra'),
      name: url.hostname,
      host: contactPoints || url.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
      ...(options ? { options } : {}),
    },
    { user, password, placeholderPassword }
  )
}

const NEO4J_EXPLICIT_SCHEMES: ReadonlySet<string> = new Set([
  'neo4j',
  'neo4j+s',
  'neo4j+ssc',
  'bolt',
  'bolt+s',
  'bolt+ssc',
])

function parseNeo4jUri(
  url: URL,
  scheme: string,
  placeholderFromUrl = false
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'Neo4j')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const lowerHost = url.hostname.toLowerCase()
  const isAura = lowerHost.endsWith('.databases.neo4j.io')
  const isSsc = scheme === 'neo4j+ssc' || scheme === 'bolt+ssc'
  const isSecureBolt = scheme === 'neo4j+s' || scheme === 'bolt+s' || isSsc
  const isHttp = scheme === 'http' || scheme === 'https'
  const rawPort = parsePort(url.port, isHttp ? (scheme === 'https' ? 443 : 80) : 7687)
  if (rawPort === null) {
    return { ok: false, error: 'Invalid port in Neo4j connection URI.' }
  }
  // Neo4j JS driver connects over Bolt/Neo4j routing (default 7687), never HTTP browser ports 80/443/7474/7473
  const isHttpBrowserPort =
    isHttp && (isAura || !url.port || rawPort === 80 || rawPort === 443 || rawPort === 7474 || rawPort === 7473)
  const port = isHttpBrowserPort ? 7687 : rawPort

  const defaultSsl = isSecureBolt || scheme === 'https' || isAura
  let tls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (tls.error) {
    return { ok: false, error: tls.error }
  }
  if (isSsc && tls.sslMode === undefined && tls.sslRejectUnauthorized === undefined) {
    tls = { ssl: true, sslMode: 'require', sslRejectUnauthorized: false }
  }

  const family = scheme.startsWith('bolt') || (isHttp && !isAura) ? 'bolt' : 'neo4j'
  const effectiveScheme = !tls.ssl
    ? family
    : tls.sslRejectUnauthorized === false || (isSsc && tls.sslRejectUnauthorized !== true)
      ? `${family}+ssc`
      : `${family}+s`
  const normalizedUrl = `${effectiveScheme}://${url.hostname}:${port}`
  const pathDb = decodeTrimmedPathname(url.pathname)
  const database = pathDb || (url.searchParams.get('database') || '').trim() || 'neo4j'
  const user = url.username ? decodeUriPart(url.username) : undefined
  const rawPassword = url.password ? decodeUriPart(url.password) : undefined
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: asProfileDriver('neo4j'),
      name: url.hostname,
      url: normalizedUrl,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
    },
    { user, password, placeholderPassword }
  )
}

function parseCustomHttpUri(
  url: URL,
  scheme: 'http' | 'https',
  placeholderFromUrl = false
): ParsedConnectionUri {
  const hostErr = validateParsedHostname(url.hostname, 'HTTP')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }

  const defaultSsl = scheme === 'https'
  const tls = resolveTlsSettings(url.searchParams, defaultSsl)
  if (tls.error) {
    return { ok: false, error: tls.error }
  }
  const port = parsePort(url.port, scheme === 'https' ? 443 : 80)
  if (port === null) {
    return { ok: false, error: 'Invalid port in connection URI.' }
  }

  const cleanPath = url.pathname && url.pathname !== '/' ? url.pathname.replace(/\/+$/, '') : ''
  const normalizedUrl = `${buildHttpOrigin(tls.ssl ? 'https' : 'http', url.hostname, port)}${cleanPath}`
  const pathDb = decodeTrimmedPathname(url.pathname)
  const database = (url.searchParams.get('database') || '').trim() || pathDb || 'default'
  const user = url.username ? decodeUriPart(url.username) : undefined
  const rawPassword = url.password
    ? decodeUriPart(url.password)
    : (url.searchParams.get('password') || undefined)
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, placeholderFromUrl)

  return buildSuccessResult(
    {
      driver: asProfileDriver('custom'),
      name: url.hostname,
      url: normalizedUrl,
      host: url.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
    },
    { user, password, placeholderPassword }
  )
}

function parseJdbcSqlServerUri(rawJdbc: string): ParsedConnectionUri {
  const withoutPrefix = rawJdbc.slice('jdbc:sqlserver://'.length)
  if (!withoutPrefix.includes(';')) {
    return parseConnectionUri(`mssql://${withoutPrefix}`)
  }

  const segments = splitJdbcSemicolonSegments(withoutPrefix)
  const hostPortRaw = (segments[0] || '').trim()
  if (!hostPortRaw) {
    return { ok: false, error: 'Missing host in mssql connection URI.' }
  }

  const params = new URLSearchParams()
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i].trim()
    if (!seg) continue
    const eqIdx = seg.indexOf('=')
    if (eqIdx <= 0) continue
    const key = seg.slice(0, eqIdx).trim()
    const val = unescapeJdbcBracedValue(seg.slice(eqIdx + 1))
    if (key) params.set(key, val)
  }

  const hostUrl = safeParseUrl(`mssql://${hostPortRaw}`)
  if (!hostUrl || !hostUrl.hostname) {
    return { ok: false, error: 'Malformed mssql connection URI.' }
  }
  const hostErr = validateParsedHostname(hostUrl.hostname, 'mssql')
  if (hostErr) {
    return { ok: false, error: hostErr }
  }
  const port = parsePort(hostUrl.port, 1433)
  if (port === null) {
    return { ok: false, error: 'Invalid port in mssql connection URI.' }
  }

  const getParamCI = (...names: string[]): string | undefined => {
    for (const [k, v] of params.entries()) {
      const lower = k.toLowerCase()
      if (names.includes(lower)) return v
    }
    return undefined
  }

  const database = getParamCI('databasename', 'database') || 'master'
  const user = getParamCI('user', 'username', 'uid') || undefined
  const rawPassword = getParamCI('password', 'pwd') || undefined
  const { password, placeholderPassword } = resolveUriPassword(rawPassword, false)

  const tlsParams = new URLSearchParams()
  const sslModeParam = getParamCI('sslmode', 'ssl-mode')
  if (sslModeParam !== undefined) tlsParams.set('sslmode', sslModeParam)
  const encRaw = (getParamCI('encrypt') || '').trim().toLowerCase()
  const trustRaw = (getParamCI('trustservercertificate') || '').trim().toLowerCase()
  let tls = resolveTlsSettings(tlsParams, isCloudDatabaseHost(hostUrl.hostname))
  if (tls.error) {
    return { ok: false, error: tls.error }
  }
  if (tls.sslMode === undefined) {
    tls = resolveMssqlEncryptTls(tls, encRaw, trustRaw)
    if (tls.error) {
      return { ok: false, error: tls.error }
    }
  }

  return buildSuccessResult(
    {
      driver: 'mssql',
      name: hostUrl.hostname,
      host: hostUrl.hostname,
      port,
      database,
      ...toProfileTlsFields(tls),
    },
    { user, password, placeholderPassword }
  )
}

function normalizeOracleJdbcThinUri(rawUri: string): string | null {
  if (!/^jdbc:oracle:thin:/i.test(rawUri)) return null
  const rest = rawUri.slice('jdbc:oracle:thin:'.length)
  const qIdx = rest.indexOf('?')
  const hIdx = rest.indexOf('#')
  const splitIdx =
    qIdx >= 0 && hIdx >= 0 ? Math.min(qIdx, hIdx) : qIdx >= 0 ? qIdx : hIdx >= 0 ? hIdx : rest.length
  const beforeQuery = rest.slice(0, splitIdx)
  const suffix = rest.slice(splitIdx)

  const encodeOracleThinAuth = (credPart: string): string | null => {
    if (!credPart) return ''
    const slashIdx = credPart.indexOf('/')
    if (slashIdx <= 0) return null
    const user = credPart.slice(0, slashIdx)
    const pass = credPart.slice(slashIdx + 1)
    if (/[\s:@]/.test(user)) return null
    return `${encodeURIComponent(user)}:${encodeURIComponent(pass)}@`
  }

  const doubleSlashIdx = beforeQuery.indexOf('//')
  if (doubleSlashIdx >= 0) {
    const prefix = beforeQuery.slice(0, doubleSlashIdx)
    const credPart = prefix.replace(/@{1,2}$/, '')
    const auth = encodeOracleThinAuth(credPart)
    if (auth === null) return null
    const target = `${beforeQuery.slice(doubleSlashIdx + 2)}${suffix}`
    return `oracle://${auth}${target}`
  }

  const lastAt = beforeQuery.lastIndexOf('@')
  if (lastAt >= 0) {
    const credPart = beforeQuery.slice(0, lastAt)
    const hostTarget = beforeQuery.slice(lastAt + 1)
    if (!hostTarget || hostTarget.startsWith('(')) return null
    const auth = encodeOracleThinAuth(credPart)
    if (auth === null) return null

    const sidMatch = /^(\[[^\]]+\]|[^:/\s()]+):(\d+):([^:/\s()]+)$/.exec(hostTarget)
    if (sidMatch) {
      const hashPos = suffix.indexOf('#')
      const queryOnly = hashPos >= 0 ? suffix.slice(0, hashPos) : suffix
      const hashOnly = hashPos >= 0 ? suffix.slice(hashPos) : ''
      const existingParams = queryOnly.startsWith('?') ? queryOnly.slice(1) : ''
      const sidParam = `sid=${encodeURIComponent(sidMatch[3])}`
      const fullQuery = existingParams ? `?${sidParam}&${existingParams}` : `?${sidParam}`
      return `oracle://${auth}${sidMatch[1]}:${sidMatch[2]}/${fullQuery}${hashOnly}`
    }

    const svcMatch = /^(\[[^\]]+\]|[^:/\s()]+):(\d+)\/([^/\s]+)$/.exec(hostTarget)
    if (svcMatch) {
      return `oracle://${auth}${svcMatch[1]}:${svcMatch[2]}/${svcMatch[3]}${suffix}`
    }
  }

  return null
}

function normalizeJdbcPrefix(rawUri: string): { normalized: string; handled?: ParsedConnectionUri } {
  if (!/^jdbc:/i.test(rawUri)) {
    return { normalized: rawUri }
  }
  if (/^jdbc:sqlserver:\/\//i.test(rawUri)) {
    return { normalized: rawUri, handled: parseJdbcSqlServerUri(rawUri) }
  }
  const normalizedOracle = normalizeOracleJdbcThinUri(rawUri)
  if (normalizedOracle) {
    return { normalized: normalizedOracle }
  }
  const stripped = rawUri.slice('jdbc:'.length)
  if (/^ch:\/\//i.test(stripped)) {
    return { normalized: `clickhouse://${stripped.slice('ch://'.length)}` }
  }
  return { normalized: stripped }
}

function resolveHttpUriDriver(
  url: URL,
  preferredDriver?: ConnectionDriverId
): ConnectionDriverId | null {
  const lowerHost = url.hostname.toLowerCase()
  const hasHttpPreference = Boolean(preferredDriver && HTTP_CAPABLE_DRIVERS.has(preferredDriver))

  // Tier 1: Unambiguous cloud provider domains, protocol paths, and engine-specific ports
  if (lowerHost === 'api.cloudflare.com' && D1_REST_API_PATH_RE.test(url.pathname)) {
    return 'd1'
  }
  if (isElasticsearchCloudHost(lowerHost)) {
    return 'elasticsearch'
  }
  if (isSnowflakeCloudHost(lowerHost)) {
    return 'snowflake'
  }
  if (isBigQueryHost(lowerHost, url.pathname)) {
    return 'bigquery'
  }
  if (lowerHost.endsWith('.databases.neo4j.io')) {
    return 'neo4j'
  }
  if (
    lowerHost.endsWith('.turso.io') ||
    lowerHost.endsWith('.libsql.io') ||
    LIBSQL_PIPELINE_PATH_RE.test(url.pathname)
  ) {
    return 'libsql'
  }
  if (isClickHouseCloudHost(lowerHost)) {
    return 'clickhouse'
  }

  if (url.port === '8123') {
    return 'clickhouse'
  }
  if (preferredDriver !== 'custom') {
    if (url.port === '9200' || url.port === '9243') {
      return 'elasticsearch'
    }
    if (url.port === '7474' || url.port === '7473') {
      return 'neo4j'
    }
  }

  // Tier 2: Honor an explicitly selected HTTP-capable engine instead of guessing another engine
  if (hasHttpPreference && preferredDriver) {
    return preferredDriver
  }

  // Tier 3: Secondary parameter / alt-HTTPS port signals when no HTTP engine was pre-selected
  if (
    url.searchParams.has('apiKey') ||
    url.searchParams.has('api_key') ||
    url.searchParams.has('cloud_id') ||
    url.searchParams.has('cloudId')
  ) {
    return 'elasticsearch'
  }
  if (
    url.searchParams.has('authToken') ||
    url.searchParams.has('auth_token') ||
    url.searchParams.has('jwt')
  ) {
    return 'libsql'
  }
  if (
    url.port === '8443' ||
    url.searchParams.has('default_format') ||
    url.searchParams.has('output_format_json_quote_denormals') ||
    url.searchParams.has('query_id') ||
    url.searchParams.has('max_execution_time')
  ) {
    return 'clickhouse'
  }

  // Fail closed: never silently hijack an ambiguous HTTP(S) URL into ClickHouse
  return null
}

function extractBasename(filePath: string): string {
  if (filePath === ':memory:') return ':memory:'
  const normalized = filePath.replace(/\\/g, '/').replace(/\/+$/, '')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : normalized
}

function parseLocalFileDbUri(
  rawUri: string,
  scheme: 'sqlite' | 'sqlite3' | 'duckdb' | 'file',
  preferredDriver?: ConnectionDriverId
): ParsedConnectionUri {
  const withoutHash = rawUri.split('#', 1)[0]
  const qIdx = withoutHash.indexOf('?')
  const pathPart = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash
  const queryPart = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : ''
  const searchParams = new URLSearchParams(queryPart)

  let rawTarget = pathPart.replace(/^(?:sqlite3?|duckdb|file):(?:\/\/)?/i, '')
  if (/^localhost\//i.test(rawTarget)) {
    rawTarget = rawTarget.slice('localhost'.length)
  }

  let filePath = decodeUriPart(rawTarget)
  if (/^\/[A-Za-z]:[/\\]/.test(filePath)) {
    filePath = filePath.slice(1)
  }

  const label = scheme === 'duckdb' || preferredDriver === 'duckdb' ? 'DuckDB' : 'SQLite'
  if (/[\u0000-\u001f\u007f]/.test(filePath)) {
    return { ok: false, error: `${label} URI file path must not contain control characters.` }
  }
  if (/^[/\\]{2}/.test(filePath)) {
    return { ok: false, error: `${label} URI cannot target remote UNC/SMB or device paths.` }
  }
  if (!filePath || filePath === '/') {
    return { ok: false, error: `${label} URI is missing a file path.` }
  }

  const database = extractBasename(filePath)
  if (!database) {
    return { ok: false, error: `${label} URI must point to a database file or :memory:.` }
  }

  const lowerPath = filePath.toLowerCase()
  const isDuckDbExt = lowerPath.endsWith('.duckdb') || lowerPath.endsWith('.ddb')
  const isSqliteExt =
    lowerPath.endsWith('.sqlite') || lowerPath.endsWith('.sqlite3') || lowerPath.endsWith('.db3')
  const driver: ConnectionDriverId =
    scheme === 'duckdb'
      ? 'duckdb'
      : scheme === 'file' && (isDuckDbExt || (preferredDriver === 'duckdb' && !isSqliteExt))
        ? 'duckdb'
        : 'sqlite'

  const profile: Partial<ConnectionProfile> = {
    driver: asProfileDriver(driver),
    name: database,
    database,
    filePath,
  }
  if (searchParams.get('mode')?.toLowerCase() === 'ro') {
    profile.readOnly = true
  }

  return { ok: true, profile }
}

/**
 * Parses a database connection URI across supported Datanoa engines into a partial ConnectionProfile and credentials.
 */
export function parseConnectionUri(
  rawUri: string,
  options?: ParseConnectionUriOptions
): ParsedConnectionUri {
  if (typeof rawUri !== 'string' || rawUri.trim().length === 0) {
    return { ok: false, error: 'Connection URI cannot be empty.' }
  }

  const preferredDriver = normalizePreferredDriver(options?.preferredDriver)
  const rawNormalized = normalizeRawUriInput(rawUri)
  const jdbcCheck = normalizeJdbcPrefix(rawNormalized)
  if (jdbcCheck.handled) {
    return jdbcCheck.handled
  }
  const trimmed = jdbcCheck.normalized
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed)
  if (!schemeMatch) {
    return { ok: false, error: 'Connection URI must start with a valid scheme (e.g. postgres://).' }
  }

  const scheme = schemeMatch[1].toLowerCase()
  if (scheme === 'sqlite' || scheme === 'sqlite3' || scheme === 'duckdb' || scheme === 'file') {
    return parseLocalFileDbUri(trimmed, scheme, preferredDriver)
  }

  const parsedUrl = parseStandardUrl(trimmed)
  if (!parsedUrl) {
    return { ok: false, error: `Malformed ${scheme} connection URI.` }
  }
  const { url, placeholderPassword, authoritySeedList } = parsedUrl

  const baseSqlSpec = SQL_URI_SPECS[scheme]
  if (baseSqlSpec) {
    const resolvedSpec = resolveSharedSqlSpec(scheme, url, baseSqlSpec, preferredDriver)
    return parseSqlNetworkUri(url, resolvedSpec, placeholderPassword, authoritySeedList)
  }

  if (scheme === 'redis' || scheme === 'rediss' || scheme === 'valkey' || scheme === 'valkeys') {
    return parseRedisUri(url, scheme, placeholderPassword)
  }

  if (
    scheme === 'libsql' ||
    scheme === 'libsql+http' ||
    scheme === 'libsql+https' ||
    scheme === 'libsql+ws' ||
    scheme === 'libsql+wss'
  ) {
    return parseLibsqlUri(url)
  }

  if (scheme === 'ws' || scheme === 'wss') {
    const lowerHost = url.hostname.toLowerCase()
    if (
      lowerHost.endsWith('.turso.io') ||
      lowerHost.endsWith('.libsql.io') ||
      LIBSQL_PIPELINE_PATH_RE.test(url.pathname) ||
      preferredDriver === 'libsql'
    ) {
      return parseLibsqlUri(url)
    }
    return { ok: false, error: `Unsupported connection URI scheme: ${scheme}` }
  }

  if (scheme === 'd1' || scheme === 'd1+http' || scheme === 'd1+https') {
    return parseD1Uri(url, scheme)
  }

  if (
    scheme === 'clickhouse' ||
    scheme === 'clickhouses' ||
    scheme === 'clickhouse+http' ||
    scheme === 'clickhouse+https'
  ) {
    return parseClickHouseUri(url, scheme, placeholderPassword)
  }

  if (ELASTICSEARCH_EXPLICIT_SCHEMES.has(scheme)) {
    return parseElasticsearchUri(url, scheme as ElasticsearchScheme, placeholderPassword)
  }

  if (scheme === 'snowflake') {
    return parseSnowflakeUri(url, placeholderPassword)
  }

  if (scheme === 'bigquery') {
    return parseBigQueryUri(url)
  }

  if (
    scheme === 'cassandra' ||
    scheme === 'cassandras' ||
    scheme === 'scylla' ||
    scheme === 'cql'
  ) {
    return parseCassandraUri(url, scheme, placeholderPassword, authoritySeedList)
  }

  if (NEO4J_EXPLICIT_SCHEMES.has(scheme)) {
    return parseNeo4jUri(url, scheme, placeholderPassword)
  }

  if (scheme === 'http' || scheme === 'https') {
    const detectedHttpDriver = resolveHttpUriDriver(url, preferredDriver)
    switch (detectedHttpDriver) {
      case 'd1':
        return parseD1HttpUri(url)
      case 'elasticsearch':
        return parseElasticsearchUri(url, scheme, placeholderPassword)
      case 'snowflake':
        return parseSnowflakeUri(url, placeholderPassword)
      case 'bigquery':
        return parseBigQueryUri(url)
      case 'neo4j':
        return parseNeo4jUri(url, scheme, placeholderPassword)
      case 'libsql':
        return parseLibsqlUri(url)
      case 'clickhouse':
        return parseClickHouseUri(url, scheme, placeholderPassword)
      case 'custom':
        return parseCustomHttpUri(url, scheme, placeholderPassword)
      default:
        return {
          ok: false,
          error:
            'Ambiguous HTTP(S) connection URI — select the target engine (Elasticsearch, ClickHouse, LibSQL, Snowflake, BigQuery, Cloudflare D1, Neo4j, or Custom) first, or use an explicit scheme such as elasticsearch:// or clickhouse://.',
        }
    }
  }

  return { ok: false, error: `Unsupported connection URI scheme: ${scheme}` }
}
