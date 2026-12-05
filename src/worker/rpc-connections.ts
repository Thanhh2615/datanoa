import { randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { JsonValue, OrcaWorkerApi } from 'orca/worker'
import {
  ACTIVE_CONNECTION_STORAGE_KEY,
  SAVED_CONNECTIONS_STORAGE_KEY,
  SAVED_FOLDER_ORDER_STORAGE_KEY,
  sanitizeJsonPayload,
  type ConnectionProfile,
  type ConnectionProfileInput,
  type PersistedLocalDriverConfig,
  type SshJumpHopSecret,
  type SshJumpHostProfile,
} from '../protocol'
import { CUSTOM_DRIVERS_STORAGE_KEY } from '../shared-constants'
import {
  getConnectionFolderOrderKeys,
  normalizeFolderOrder,
  reconcileFolderOrder,
  reorderConnectionsWithinFolder,
} from '../shared-connection-order.js'
import {
  isCloudDatabaseHost,
  maskConnectionUriSecret,
  validateReadOnlyProfileOptions,
} from '../shared-sql-safety.js'
import {
  isD1HttpLoopbackEndpoint,
  parseConnectionUri,
  SUPPORTED_DRIVERS,
  validateD1EndpointUrl,
  validateLibsqlEndpointUrl,
} from '../drivers/common/connection-uri'
import { getDriverTestRawError } from '../drivers/common/driver'
import { isByodDriverId, type DriverManager } from '../drivers/driver-manager'
import { parseMssqlUrlBoolParam, parseMssqlUrlEncryptParam } from '../drivers/mssql/driver'
import {
  detectWorkspaceEnvConnections,
  discoverWorkspaceSqliteFiles,
  formatByteSize,
  getLocalWorkspaceDirs,
  normalizePathForCompare,
  scanDirectoryForSqliteFiles,
  type DiscoveredSqliteFile,
} from './discovery'
import {
  detectDockerTargetLocality,
  detectWorkspaceDockerComposeConnections,
} from './docker-compose-discovery'
import {
  SSH_HOP_ID_RE,
  canReuseStoredChainSecret,
  deleteHopSecrets as deleteHopSecretsVault,
  getHopPassphraseSecretKey,
  getHopPasswordSecretKey,
  normalizeCanonicalHost,
  parseAdoNetServerEndpoint,
  parseMssqlAdoNetKeyValues,
  resolveCanonicalDbTarget,
  resolveLibsqlEndpointCandidate,
} from '../drivers/common/ssh-hop-secrets'
import type { WorkerSchemaMetadataCache } from './ai-sql-context'
import { buildConnectionTargetSummary } from './error-diagnostics'
import type { ErLayoutStateStore } from './er-layout-state-store'
import type { SessionManager } from './session-manager'
import type { SshHostKeyChallengeStore } from './ssh-host-key-challenge-store'
import type { StudioTabRegistry } from './studio-tab-registry'
import type { TableDisplayStateStore } from './table-display-state-store'
import { isDiagnosticErrorLogged, logStructuredDiagnosticError } from './worker-logs'
import {
  appendActionableTlsErrorHint,
  cleanupConnectionStudioDocsOnDelete,
  clearPersistedSelectedSchema,
  clearUiDataCacheForConnection,
  createHostError,
  createSerializedQueue,
  formatActionableWorkerErrorMessage,
  sanitizeTlsFailure,
  getDefaultByodDriverDirs,
  getUiSessionSnapshot,
  listDirectoryForPicker,
  listWorkspaceScopesForUi,
  migrateConnectionStudioDocsOnRename,
  normalizeOrcaWorkerError,
  normalizeSqliteProfile,
  type StudioOpenIntentStore,
  readHostConfigBackup,
  sanitizeConnectionProfile,
  saveUiSessionSnapshot,
  scaffoldLocalDriverDirectory,
  scrubAndEnhanceWorkerError,
  scrubCredentialsInText,
  writeHostConfigBackupPatch,
  type WorkerRegisterHandler,
} from './worker-utils'

export interface ConnectionHandlersDeps {
  orca: OrcaWorkerApi
  registerHandler: WorkerRegisterHandler
  sessionManager: SessionManager
  driverManager: DriverManager
  schemaCache?: WorkerSchemaMetadataCache
  challengeStore?: SshHostKeyChallengeStore
  tableDisplayStateStore?: TableDisplayStateStore
  erLayoutStateStore?: ErLayoutStateStore
  studioTabRegistry?: StudioTabRegistry
  studioOpenIntents?: StudioOpenIntentStore
}

export interface ConnectionHandlersController {
  clearDetectedCandidates: () => void
}

interface DetectedCandidateSecret {
  kind: 'env' | 'docker'
  rawUri?: string
  rawPassword?: string
  rawUrl?: string
  preferredDriver?: string
  expiresAt: number
}

const DETECTED_CANDIDATE_TTL_MS = 15 * 60 * 1000
const DETECTED_CANDIDATE_MAX = 200

const PASSTHROUGH_TEST_HOST_ERROR_CODES: ReadonlySet<string> = new Set([
  'invalid_params',
  'not_permitted',
  'cancelled',
  'timeout',
])

export type StoredSecretKind = 'db' | 'ssh' | 'sslKey'

const URL_TLS_SECURITY_PARAM_ALIASES: Readonly<Record<string, { canonical: string; isPath: boolean }>> = {
  tlscafile: { canonical: 'tlscafile', isPath: true },
  tlscertificatekeyfile: { canonical: 'tlscertificatekeyfile', isPath: true },
  sslrootcert: { canonical: 'sslrootcert', isPath: true },
  sslcert: { canonical: 'sslcert', isPath: true },
  sslkey: { canonical: 'sslkey', isPath: true },
  ssl_server_cert_dn: { canonical: 'ssl_server_cert_dn', isPath: false },
  sslservercertdn: { canonical: 'ssl_server_cert_dn', isPath: false },
  hostnameincertificate: { canonical: 'hostnameincertificate', isPath: false },
}

const URL_TLS_MODE_PARAM_ALIASES: Readonly<Record<string, string>> = {
  sslmode: 'sslmode',
  'ssl-mode': 'sslmode',
  ssl: 'ssl',
  tls: 'tls',
  encrypt: 'encrypt',
  tlsinsecure: 'tlsinsecure',
  tlsallowinvalidcertificates: 'tlsallowinvalidcertificates',
  tlsallowinvalidhostnames: 'tlsallowinvalidhostnames',
  trustservercertificate: 'trustservercertificate',
}

function getSslModeStrengthRank(mode: string): number {
  const normalized = mode.trim().toLowerCase().replace(/_/g, '-')
  if (normalized === 'disable' || normalized === 'disabled') return 0
  if (normalized === 'allow' || normalized === 'prefer' || normalized === 'preferred') return 1
  if (normalized === 'require' || normalized === 'required') return 2
  if (normalized === 'verify-ca') return 3
  if (normalized === 'verify-full' || normalized === 'verify-identity' || normalized === 'strict') return 4
  return -1
}

interface ParsedProfileTlsParams {
  securityParams: Record<string, string>
  hasDuplicateSecurityParam: boolean
  hasConflictingTlsParams: boolean
  urlHostname: string
  urlRawScheme: string
  urlTlsScheme: boolean
  weakestUrlSslMode: string
  sawAnyUrlTlsDisable: boolean
  sawUrlSslModeDisable: boolean
  sawUrlEncryptDisable: boolean
  sawUrlEncryptEnable: boolean
  sawUrlEncryptStrict: boolean
  sawUrlTlsFlagDisable: boolean
  sawUrlTlsFlagEnable: boolean
  sawUrlTrustServerCertTrue: boolean
  sawUrlMongoAllowInvalidCerts: boolean
  sawUrlMongoAllowInvalidHostnames: boolean
  sawUrlMongoInsecure: boolean
  urlAllowsInvalidCert: boolean
  /** Sorted `key=value` signature of every non-TLS URL/ADO.NET parameter (routing, proxy, auth, unknown). */
  routingParamSignature: string
}

/**
 * ADO.NET identity keys already compared through `resolveCanonicalDbTarget` (server/port) or that only
 * select credentials/catalog on the same verified endpoint. Every other non-TLS key is routing-relevant.
 */
const ADO_NET_IDENTITY_KEYS: ReadonlySet<string> = new Set([
  'server',
  'data source',
  'addr',
  'address',
  'network address',
  'database',
  'initial catalog',
  'user id',
  'uid',
  'user',
  'username',
  'password',
  'pwd',
])

function inspectProfileTlsParams(profile: ConnectionProfileInput): ParsedProfileTlsParams {
  const securityParams: Record<string, string> = {}
  const routingParams: Array<[string, string]> = []
  const seenSecurityKeyCounts = new Map<string, number>()
  let hasDuplicateSecurityParam = false
  let urlHostname = ''
  let urlRawScheme = ''
  let urlTlsScheme = false
  let weakestUrlSslMode = ''
  let weakestUrlSslModeRank = Number.POSITIVE_INFINITY
  let sawAnyUrlTlsDisable = false
  let sawAnyUrlTlsEnable = false
  let sawUrlSslModeDisable = false
  let sawUrlEncryptDisable = false
  let sawUrlEncryptEnable = false
  let sawUrlEncryptStrict = false
  let sawUrlTlsFlagDisable = false
  let sawUrlTlsFlagEnable = false
  let sawUrlTrustServerCertTrue = false
  let sawUrlMongoAllowInvalidCerts = false
  let sawUrlMongoAllowInvalidHostnames = false
  let sawUrlMongoInsecure = false
  let urlAllowsInvalidCert = false

  const driver = typeof profile.driver === 'string' ? profile.driver.trim().toLowerCase() : ''
  const rawUrl = typeof profile.url === 'string' ? profile.url.trim() : ''
  const rawHost = typeof profile.host === 'string' ? profile.host.trim() : ''

  if (
    (rawUrl && (/\(\s*PROTOCOL\s*=\s*TCPS\s*\)/i.test(rawUrl) || /^tcps:\/\//i.test(rawUrl))) ||
    (rawHost && (/\(\s*PROTOCOL\s*=\s*TCPS\s*\)/i.test(rawHost) || /^tcps:\/\//i.test(rawHost)))
  ) {
    urlTlsScheme = true
  }

  const recordModeCandidate = (modeVal: string): void => {
    const rank = getSslModeStrengthRank(modeVal)
    if (rank >= 0 && rank < weakestUrlSslModeRank) {
      weakestUrlSslModeRank = rank
      weakestUrlSslMode = modeVal.trim().toLowerCase().replace(/_/g, '-')
    }
    if (rank === 0) {
      sawAnyUrlTlsDisable = true
      sawUrlSslModeDisable = true
    } else if (rank >= 2) {
      sawAnyUrlTlsEnable = true
    }
  }

  const processParam = (rawKey: string, rawVal: string, isAdoNet = false): void => {
    const key = isAdoNet ? rawKey.trim().toLowerCase() : rawKey.toLowerCase()
    const trimmed = rawVal.trim()
    const val = trimmed.toLowerCase()

    const secMeta = URL_TLS_SECURITY_PARAM_ALIASES[key]
    if (secMeta) {
      const prevCount = seenSecurityKeyCounts.get(secMeta.canonical) ?? 0
      seenSecurityKeyCounts.set(secMeta.canonical, prevCount + 1)
      if (prevCount >= 1) hasDuplicateSecurityParam = true
      if (trimmed) {
        securityParams[secMeta.canonical] = secMeta.isPath
          ? normalizePathForCompare(path.resolve(trimmed))
          : val
      }
      return
    }

    const modeCanonical = URL_TLS_MODE_PARAM_ALIASES[key]
    if (!modeCanonical) {
      // Fail-closed allowlist: every non-TLS parameter (proxyHost, srvServiceName, authMechanism,
      // replicaSet, libpq host/options, unknown keys, ...) must be byte-identical for secret reuse.
      if (!(isAdoNet && ADO_NET_IDENTITY_KEYS.has(key))) {
        routingParams.push([key, rawVal])
      }
      return
    }
    const prevCount = seenSecurityKeyCounts.get(modeCanonical) ?? 0
    seenSecurityKeyCounts.set(modeCanonical, prevCount + 1)
    if (prevCount >= 1) hasDuplicateSecurityParam = true

    if (modeCanonical === 'sslmode') {
      recordModeCandidate(val)
    } else if (modeCanonical === 'encrypt') {
      if (isAdoNet) {
        // Exact @tediousjs/connection-string (`vendor/mssql.js`) precedence:
        // blank -> ignored; `'strict'` -> strict; `false|no|0|optional` -> false; every other
        // non-empty string (including `off`, `disabled`, `' false '`, `foo`) -> true.
        if (trimmed) {
          const rawLower = rawVal.toLowerCase()
          if (rawLower === 'strict') {
            sawAnyUrlTlsEnable = true
            sawUrlEncryptEnable = true
            sawUrlEncryptStrict = true
          } else if (
            rawLower === 'false' ||
            rawLower === 'no' ||
            rawLower === '0' ||
            rawLower === 'optional'
          ) {
            sawAnyUrlTlsDisable = true
            sawUrlEncryptDisable = true
          } else {
            sawAnyUrlTlsEnable = true
            sawUrlEncryptEnable = true
          }
        }
      } else if (driver === 'mssql') {
        // Single source of truth with buildMssqlPoolConfig (`src/drivers/mssql/driver.ts`):
        // unrecognized values (`on`, `off`, `require`, `disable`, ...) return undefined and fall back
        // to `isCloudDatabaseHost(serverHost)`.
        const parsedEncrypt = parseMssqlUrlEncryptParam(rawVal)
        if (parsedEncrypt === 'strict') {
          sawAnyUrlTlsEnable = true
          sawUrlEncryptEnable = true
          sawUrlEncryptStrict = true
        } else if (parsedEncrypt === true) {
          sawAnyUrlTlsEnable = true
          sawUrlEncryptEnable = true
        } else if (parsedEncrypt === false) {
          sawAnyUrlTlsDisable = true
          sawUrlEncryptDisable = true
        }
      } else if (
        val === 'false' ||
        val === '0' ||
        val === 'off' ||
        val === 'no' ||
        val === 'disable' ||
        val === 'disabled' ||
        val === 'optional'
      ) {
        sawAnyUrlTlsDisable = true
        sawUrlEncryptDisable = true
      } else if (val === 'strict') {
        sawAnyUrlTlsEnable = true
        sawUrlEncryptEnable = true
        sawUrlEncryptStrict = true
      } else if (
        val === 'true' ||
        val === '1' ||
        val === 'on' ||
        val === 'yes' ||
        val === 'require' ||
        val === 'required' ||
        val === 'mandatory'
      ) {
        sawAnyUrlTlsEnable = true
        sawUrlEncryptEnable = true
      }
    } else if (modeCanonical === 'ssl' || modeCanonical === 'tls') {
      if (
        val === 'false' ||
        val === '0' ||
        val === 'off' ||
        val === 'no' ||
        val === 'disable' ||
        val === 'disabled' ||
        val === 'optional'
      ) {
        sawAnyUrlTlsDisable = true
        sawUrlTlsFlagDisable = true
      } else if (
        val === 'true' ||
        val === '1' ||
        val === 'on' ||
        val === 'yes' ||
        val === 'require' ||
        val === 'required' ||
        val === 'mandatory' ||
        val === 'strict'
      ) {
        sawAnyUrlTlsEnable = true
        sawUrlTlsFlagEnable = true
      }
    } else if (modeCanonical === 'trustservercertificate') {
      // Exact @tediousjs/connection-string boolean coercion for ADO.NET:
      // `["false","no","0"].includes(s) ? false : !!s` — every other non-empty string enables TSC!
      // For `mssql://` / `sqlserver://` URIs, share `parseMssqlUrlBoolParam` with `buildMssqlPoolConfig`.
      const enablesTsc = isAdoNet
        ? val !== '' && val !== 'false' && val !== 'no' && val !== '0'
        : driver === 'mssql'
          ? parseMssqlUrlBoolParam(rawVal) === true
          : val === 'true' || val === '1' || val === 'yes' || val === 'on'
      if (enablesTsc) {
        urlAllowsInvalidCert = true
        sawUrlTrustServerCertTrue = true
      }
    } else if (modeCanonical === 'tlsinsecure') {
      if (val === 'true' || val === '1' || val === 'yes') {
        urlAllowsInvalidCert = true
        sawUrlMongoAllowInvalidCerts = true
        sawUrlMongoAllowInvalidHostnames = true
        sawUrlMongoInsecure = true
      }
    } else if (modeCanonical === 'tlsallowinvalidcertificates') {
      if (val === 'true' || val === '1' || val === 'yes') {
        urlAllowsInvalidCert = true
        sawUrlMongoAllowInvalidCerts = true
      }
    } else if (modeCanonical === 'tlsallowinvalidhostnames') {
      if (val === 'true' || val === '1' || val === 'yes') {
        urlAllowsInvalidCert = true
        sawUrlMongoAllowInvalidHostnames = true
      }
    }
  }

  const isTlsSchemeProto = (proto: string): boolean =>
    proto === 'https:' ||
    proto === 'rediss:' ||
    proto === 'clickhouses:' ||
    proto === 'neo4j+s:' ||
    proto === 'bolt+s:' ||
    proto === 'mongodb+srv:' ||
    proto === 'tcps:' ||
    proto === 'libsql:' ||
    proto === 'wss:'

  if (rawUrl && /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl)) {
    try {
      const u = new URL(rawUrl)
      urlHostname = u.hostname || ''
      const proto = u.protocol.toLowerCase()
      urlRawScheme = proto
      if (isTlsSchemeProto(proto)) {
        urlTlsScheme = true
      }
      for (const [k, v] of u.searchParams.entries()) {
        processParam(k, v)
      }
    } catch {
      // Fallback for multi-host replica-set URIs (e.g. mongodb://h1:27017,h2:27017/app?tls=true)
      // where WHATWG new URL() throws: extract scheme, primary seed host, and ?query params.
      const schemeIdx = rawUrl.indexOf('://')
      if (schemeIdx > 0) {
        const proto = `${rawUrl.slice(0, schemeIdx).toLowerCase()}:`
        urlRawScheme = proto
        if (isTlsSchemeProto(proto)) {
          urlTlsScheme = true
        }
        const rest = rawUrl.slice(schemeIdx + 3)
        const hashIdx = rest.indexOf('#')
        const beforeHash = hashIdx >= 0 ? rest.slice(0, hashIdx) : rest
        const qIdx = beforeHash.indexOf('?')
        const beforeQuery = qIdx >= 0 ? beforeHash.slice(0, qIdx) : beforeHash
        const queryPart = qIdx >= 0 ? beforeHash.slice(qIdx + 1) : ''
        const slashIdx = beforeQuery.indexOf('/')
        const authority = slashIdx >= 0 ? beforeQuery.slice(0, slashIdx) : beforeQuery
        const atIdx = authority.lastIndexOf('@')
        const hostList = atIdx >= 0 ? authority.slice(atIdx + 1) : authority
        const firstSeed = (hostList.split(',')[0] ?? '').trim()
        if (firstSeed.startsWith('[')) {
          const closeIdx = firstSeed.indexOf(']')
          if (closeIdx > 1) {
            urlHostname = firstSeed.slice(1, closeIdx)
          }
        } else if (firstSeed) {
          urlHostname = firstSeed.split(':')[0] ?? ''
        }
        if (queryPart) {
          for (const [k, v] of new URLSearchParams(queryPart).entries()) {
            processParam(k, v)
          }
        }
      }
    }
  } else if (driver === 'mssql' && rawUrl) {
    const adoDiagnostics = { unterminated: false, malformed: false }
    for (const [k, v] of parseMssqlAdoNetKeyValues(rawUrl, adoDiagnostics)) {
      if (
        !urlHostname &&
        (k === 'server' || k === 'data source' || k === 'addr' || k === 'address' || k === 'network address')
      ) {
        const parsedServer = parseAdoNetServerEndpoint(v)
        if (parsedServer.host) {
          urlHostname = parsedServer.host
        }
      }
      processParam(k, v, true)
    }
    // Fail closed: an unterminated or malformed `{`/`"`/`'` value may hide later TLS/server options.
    if (adoDiagnostics.unterminated || adoDiagnostics.malformed) hasDuplicateSecurityParam = true
  }

  // Structured JSON serialization over sorted `[key, rawValue]` tuples prevents `%0A` / `=` delimiter injection.
  routingParams.sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0
  )

  return {
    securityParams,
    hasDuplicateSecurityParam,
    hasConflictingTlsParams: sawAnyUrlTlsDisable && sawAnyUrlTlsEnable,
    routingParamSignature: JSON.stringify(routingParams),
    urlHostname,
    urlRawScheme,
    urlTlsScheme,
    weakestUrlSslMode,
    sawAnyUrlTlsDisable,
    sawUrlSslModeDisable,
    sawUrlEncryptDisable,
    sawUrlEncryptEnable,
    sawUrlEncryptStrict,
    sawUrlTlsFlagDisable,
    sawUrlTlsFlagEnable,
    sawUrlTrustServerCertTrue,
    sawUrlMongoAllowInvalidCerts,
    sawUrlMongoAllowInvalidHostnames,
    sawUrlMongoInsecure,
    urlAllowsInvalidCert,
  }
}

const CLOUD_AUTO_SSL_DRIVERS: ReadonlySet<string> = new Set([
  'postgres',
  'cockroachdb',
  'mysql',
  'mariadb',
  'mssql',
])

interface EffectiveTlsStrength {
  tlsEnabled: boolean
  verifyLevel: number
  strictCert: boolean
  verifyHostname: boolean
  encryptStrict: boolean
}

const PLAINTEXT_TLS: EffectiveTlsStrength = {
  tlsEnabled: false,
  verifyLevel: 0,
  strictCert: false,
  verifyHostname: false,
  encryptStrict: false,
}

const STRICT_DEFAULT_TLS: EffectiveTlsStrength = {
  tlsEnabled: true,
  verifyLevel: 4,
  strictCert: true,
  verifyHostname: true,
  encryptStrict: false,
}

function resolveEffectiveTlsStrength(
  profile: ConnectionProfileInput,
  inspected?: ParsedProfileTlsParams
): EffectiveTlsStrength {
  const tlsParams = inspected ?? inspectProfileTlsParams(profile)
  const driver = typeof profile.driver === 'string' ? profile.driver.trim().toLowerCase() : ''
  const rawProfileMode =
    typeof profile.sslMode === 'string' ? profile.sslMode.trim().toLowerCase().replace(/_/g, '-') : ''
  const profileExplicitMode = rawProfileMode && rawProfileMode !== 'auto' ? rawProfileMode : ''
  const hasCustomCerts = Boolean(
    (typeof profile.sslCaPath === 'string' && profile.sslCaPath.trim()) ||
      (typeof profile.sslCertPath === 'string' && profile.sslCertPath.trim()) ||
      (typeof profile.sslKeyPath === 'string' && profile.sslKeyPath.trim())
  )
  const hasExplicitRejectUnauthorized =
    profile.sslRejectUnauthorized !== undefined && profile.ssl !== false
  const hasExplicitProfileSni =
    profile.ssl !== false &&
    typeof profile.tlsServername === 'string' &&
    profile.tlsServername.trim().length > 0
  // Mirrors resolveEffectiveTlsOptions(): 'false' | 'object' | 'undefined'
  const tlsOverrideKind: 'false' | 'object' | 'undefined' =
    profileExplicitMode === 'disable' || profileExplicitMode === 'disabled'
      ? 'false'
      : hasCustomCerts ||
          Boolean(profileExplicitMode) ||
          hasExplicitRejectUnauthorized ||
          hasExplicitProfileSni
        ? 'object'
        : 'undefined'

  const rawEffectiveHost =
    (typeof profile.tlsServername === 'string' && profile.tlsServername.trim()) ||
    (typeof profile.host === 'string' && profile.host.trim()) ||
    tlsParams.urlHostname
  const effectiveHost =
    driver === 'mssql' && rawEffectiveHost.includes('\\')
      ? rawEffectiveHost.slice(0, rawEffectiveHost.indexOf('\\')).trim()
      : rawEffectiveHost

  const evalTlsOverrideObject = (opts?: {
    urlAllowsInvalidCert?: boolean
    encryptStrict?: boolean
  }): EffectiveTlsStrength => {
    const allowInvalid = Boolean(opts?.urlAllowsInvalidCert)
    const encryptStrict = Boolean(opts?.encryptStrict)
    if (profileExplicitMode === 'allow' || profileExplicitMode === 'prefer' || profileExplicitMode === 'preferred') {
      const strict = profile.sslRejectUnauthorized !== false && !allowInvalid
      return { tlsEnabled: true, verifyLevel: 1, strictCert: strict, verifyHostname: false, encryptStrict }
    }
    if (profileExplicitMode === 'require' || profileExplicitMode === 'required') {
      const strict = profile.sslRejectUnauthorized === true && !allowInvalid
      return { tlsEnabled: true, verifyLevel: 2, strictCert: strict, verifyHostname: strict, encryptStrict }
    }
    if (profileExplicitMode === 'verify-ca') {
      const strict = !allowInvalid
      return { tlsEnabled: true, verifyLevel: 3, strictCert: strict, verifyHostname: false, encryptStrict }
    }
    if (profileExplicitMode === 'verify-full' || profileExplicitMode === 'verify-identity') {
      const strict = !allowInvalid
      return { tlsEnabled: true, verifyLevel: 4, strictCert: strict, verifyHostname: strict, encryptStrict }
    }
    if (profileExplicitMode === 'strict') {
      const strict = !allowInvalid
      return {
        tlsEnabled: true,
        verifyLevel: 5,
        strictCert: strict,
        verifyHostname: strict,
        encryptStrict: driver === 'mssql' || encryptStrict,
      }
    }
    // Implicit tlsOverride (custom certs / sslRejectUnauthorized / tlsServername without explicit sslMode)
    const strict = profile.sslRejectUnauthorized !== false && !allowInvalid
    return {
      tlsEnabled: true,
      verifyLevel: strict ? (encryptStrict ? 5 : 4) : 2,
      strictCert: strict,
      verifyHostname: strict,
      encryptStrict,
    }
  }

  // 1. Cloudflare D1: forced HTTPS unless explicit http:// loopback emulator
  if (driver === 'd1') {
    if (tlsParams.urlRawScheme === 'http:') return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') return evalTlsOverrideObject()
    // When tlsOverride is undefined/false, D1Session uses fetch('https://...') with strict cert verification.
    return STRICT_DEFAULT_TLS
  }

  // 2. LibSQL: https:// and wss:// always negotiate TLS; libsql:// and host-only downgrade to http:// when ssl===false or sslMode==='disable'
  if (driver === 'libsql') {
    const wantsPlaintext =
      profile.ssl === false || profileExplicitMode === 'disable' || profileExplicitMode === 'disabled'
    const isTls =
      tlsParams.urlRawScheme === 'http:' || tlsParams.urlRawScheme === 'ws:'
        ? false
        : tlsParams.urlRawScheme === 'https:' || tlsParams.urlRawScheme === 'wss:'
          ? true
          : !wantsPlaintext
    if (!isTls) return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') return evalTlsOverrideObject()
    // When tlsOverride is undefined/false, LibsqlSession uses fetch('https://...') with strict cert verification.
    return STRICT_DEFAULT_TLS
  }

  // 3. ClickHouse: normalizeClickHouseBaseUrl + resolveEffectiveTlsOptions exact precedence
  if (driver === 'clickhouse') {
    if (tlsOverrideKind === 'false') return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') return evalTlsOverrideObject()
    if (tlsParams.urlRawScheme === 'https:' || tlsParams.urlRawScheme === 'clickhouses:') {
      return STRICT_DEFAULT_TLS
    }
    if (tlsParams.urlRawScheme === 'http:' || tlsParams.urlRawScheme === 'clickhouse:') {
      return PLAINTEXT_TLS
    }
    return profile.ssl === true ? STRICT_DEFAULT_TLS : PLAINTEXT_TLS
  }

  // 4. MSSQL: buildMssqlPoolConfig exact precedence (honors URL encrypt/trustServerCertificate only when not overridden)
  if (driver === 'mssql') {
    if (tlsOverrideKind === 'false') return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') {
      const isStrict = profileExplicitMode === 'strict' || tlsParams.sawUrlEncryptStrict
      return evalTlsOverrideObject({ encryptStrict: isStrict })
    }
    const encryptStrict =
      (profile.ssl === undefined || profile.ssl === true) && tlsParams.sawUrlEncryptStrict
    const encryptOn =
      profile.ssl !== undefined
        ? Boolean(profile.ssl)
        : tlsParams.sawUrlEncryptDisable
          ? false
          : tlsParams.sawUrlEncryptEnable
            ? true
            : Boolean(effectiveHost) && isCloudDatabaseHost(effectiveHost)
    if (!encryptOn) return PLAINTEXT_TLS
    const strict = !tlsParams.sawUrlTrustServerCertTrue
    return {
      tlsEnabled: true,
      verifyLevel: encryptStrict ? 5 : strict ? 4 : 2,
      strictCert: strict,
      verifyHostname: strict,
      encryptStrict,
    }
  }

  // 5. MongoDB: buildMongoConnectionConfig exact precedence (honors URL tls/ssl/tlsAllowInvalid* only when not overridden)
  if (driver === 'mongodb') {
    if (tlsOverrideKind === 'false') return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') {
      return evalTlsOverrideObject()
    }
    if (profile.ssl === false) return PLAINTEXT_TLS
    const tlsOn =
      profile.ssl === true ||
      (!tlsParams.sawUrlTlsFlagDisable &&
        (tlsParams.urlRawScheme === 'mongodb+srv:' || tlsParams.sawUrlTlsFlagEnable))
    if (!tlsOn) return PLAINTEXT_TLS
    const strictCert = !tlsParams.sawUrlMongoAllowInvalidCerts
    const verifyHostname = strictCert && !tlsParams.sawUrlMongoAllowInvalidHostnames
    return {
      tlsEnabled: true,
      verifyLevel: strictCert && verifyHostname ? 4 : strictCert ? 3 : 2,
      strictCert,
      verifyHostname,
      encryptStrict: false,
    }
  }

  // 6. Oracle: buildOracleConnectionConfig exact precedence (tcps:///(PROTOCOL=TCPS) stays TCPS; ignores URL ?ssl=false)
  if (driver === 'oracle') {
    const wantsTls =
      tlsParams.urlTlsScheme ||
      (tlsOverrideKind !== 'false' && (tlsOverrideKind === 'object' || profile.ssl === true))
    if (!wantsTls) return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') return evalTlsOverrideObject()
    const strict = profile.sslRejectUnauthorized !== false
    return {
      tlsEnabled: true,
      verifyLevel: strict ? 4 : 2,
      strictCert: strict,
      verifyHostname: strict,
      encryptStrict: false,
    }
  }

  // 7. Redis: RedisSession exact precedence (rediss:// + profile.ssl + resolveEffectiveTlsOptions; ignores URL ?ssl=false)
  if (driver === 'redis') {
    if (tlsOverrideKind === 'false') return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') return evalTlsOverrideObject()
    const sslOn =
      profile.ssl !== undefined ? Boolean(profile.ssl) : tlsParams.urlRawScheme === 'rediss:'
    return sslOn ? STRICT_DEFAULT_TLS : PLAINTEXT_TLS
  }

  // 8. Postgres / CockroachDB / MySQL / MariaDB: host/port-only drivers (ignore URL query sslmode/ssl)
  if (CLOUD_AUTO_SSL_DRIVERS.has(driver)) {
    if (tlsOverrideKind === 'false') return PLAINTEXT_TLS
    if (tlsOverrideKind === 'object') return evalTlsOverrideObject()
    const useSsl =
      profile.ssl !== undefined
        ? Boolean(profile.ssl)
        : driver === 'cockroachdb' || (Boolean(effectiveHost) && isCloudDatabaseHost(effectiveHost))
    return useSsl ? STRICT_DEFAULT_TLS : PLAINTEXT_TLS
  }

  // 9. Cassandra BYOD: byod-templates.ts only activates TLS when profile.ssl === true
  if (driver === 'cassandra') {
    if (profile.ssl !== true) return PLAINTEXT_TLS
    const strict = Boolean(profile.sslRejectUnauthorized ?? profileExplicitMode !== 'require')
    const level =
      profileExplicitMode === 'verify-ca'
        ? 3
        : profileExplicitMode === 'require'
          ? 2
          : strict
            ? 4
            : 2
    return {
      tlsEnabled: true,
      verifyLevel: level,
      strictCert: strict,
      verifyHostname: strict && profileExplicitMode !== 'verify-ca',
      encryptStrict: false,
    }
  }

  // 10. Elasticsearch BYOD: byod-templates.ts uses HTTPS whenever url starts with https:// or (!url && profile.ssl)
  if (driver === 'elasticsearch') {
    const useTls =
      tlsParams.urlRawScheme === 'https:' ||
      (!tlsParams.urlRawScheme && profile.ssl === true)
    if (!useTls) return PLAINTEXT_TLS
    const strict = Boolean(profile.sslRejectUnauthorized ?? profileExplicitMode !== 'require')
    return {
      tlsEnabled: true,
      verifyLevel: strict ? 4 : 2,
      strictCert: strict,
      verifyHostname: strict,
      encryptStrict: false,
    }
  }

  // 11. Neo4j BYOD: byod-templates.ts honors explicit neo4j+s/bolt+s (strict) vs neo4j+ssc/bolt+ssc (unverified) vs bolt/neo4j (plaintext)
  if (driver === 'neo4j') {
    if (tlsParams.urlRawScheme === 'neo4j+s:' || tlsParams.urlRawScheme === 'bolt+s:') {
      return STRICT_DEFAULT_TLS
    }
    if (tlsParams.urlRawScheme === 'neo4j+ssc:' || tlsParams.urlRawScheme === 'bolt+ssc:') {
      return {
        tlsEnabled: true,
        verifyLevel: 2,
        strictCert: false,
        verifyHostname: false,
        encryptStrict: false,
      }
    }
    if (tlsParams.urlRawScheme) {
      return PLAINTEXT_TLS
    }
    return profile.ssl === true ? STRICT_DEFAULT_TLS : PLAINTEXT_TLS
  }

  // 12. Always-HTTPS cloud BYOD adapters & local file adapters
  if (driver === 'snowflake' || driver === 'bigquery') {
    return STRICT_DEFAULT_TLS
  }
  if (driver === 'duckdb' || driver === 'sqlite') {
    return PLAINTEXT_TLS
  }

  // 13. Remaining custom BYOD drivers (fail-closed generic TLS strength)
  if (tlsOverrideKind === 'false') return PLAINTEXT_TLS
  if (profile.ssl === false && tlsOverrideKind === 'undefined') return PLAINTEXT_TLS
  if (tlsParams.sawAnyUrlTlsDisable && !profileExplicitMode) return PLAINTEXT_TLS
  if (tlsOverrideKind === 'object') {
    return evalTlsOverrideObject({ urlAllowsInvalidCert: tlsParams.urlAllowsInvalidCert })
  }
  const urlMode = tlsParams.weakestUrlSslMode
  const strict = profile.sslRejectUnauthorized !== false && !tlsParams.urlAllowsInvalidCert
  if (urlMode === 'verify-full' || urlMode === 'verify-identity' || urlMode === 'strict') {
    return { tlsEnabled: true, verifyLevel: urlMode === 'strict' ? 5 : 4, strictCert: strict, verifyHostname: strict, encryptStrict: false }
  }
  if (urlMode === 'verify-ca') {
    return { tlsEnabled: true, verifyLevel: 3, strictCert: strict, verifyHostname: false, encryptStrict: false }
  }
  if (urlMode === 'require' || urlMode === 'required') {
    return { tlsEnabled: true, verifyLevel: 2, strictCert: strict, verifyHostname: strict, encryptStrict: false }
  }
  const genericTlsOn =
    profile.ssl === true || tlsParams.urlTlsScheme || tlsParams.sawUrlTlsFlagEnable
  if (!genericTlsOn) return PLAINTEXT_TLS
  return {
    tlsEnabled: true,
    verifyLevel: strict ? 4 : 2,
    strictCert: strict,
    verifyHostname: strict,
    encryptStrict: false,
  }
}

function normalizeSshTransportSignature(profile: ConnectionProfileInput): string {
  if (!profile.sshEnabled) return ''
  const host = normalizeCanonicalHost(profile.sshHost)
  const port =
    typeof profile.sshPort === 'number' && Number.isInteger(profile.sshPort) && profile.sshPort > 0
      ? profile.sshPort
      : 22
  const hops = Array.isArray(profile.sshJumpHosts)
    ? profile.sshJumpHosts
        .map((hop) => {
          const hHost = normalizeCanonicalHost(hop?.host)
          const hPort =
            typeof hop?.port === 'number' && Number.isInteger(hop.port) && hop.port > 0 ? hop.port : 22
          return `${hHost}:${hPort}`
        })
        .join('>')
    : ''
  return `${host}:${port}|${hops}`
}

/**
 * Pure fail-closed predicate verifying whether a stored OS-keyring secret belonging to `stored`
 * may safely be reused when testing or saving `candidate`. Prevents SSRF secret-oracle exfiltration
 * where a caller mutates host/port/url/driver/sshHost/sslKeyPath while referencing an existing ID,
 * and prevents TLS downgrade where a caller strips TLS/certificate verification while reusing a stored secret.
 */
export function canReuseStoredSecretForTarget(
  stored: ConnectionProfileInput | null | undefined,
  candidate: ConnectionProfileInput | null | undefined,
  kind: StoredSecretKind
): boolean {
  if (!stored || !candidate) return false

  if (kind === 'sslKey') {
    const storedKey = typeof stored.sslKeyPath === 'string' ? stored.sslKeyPath.trim() : ''
    const candKey = typeof candidate.sslKeyPath === 'string' ? candidate.sslKeyPath.trim() : ''
    if (!storedKey || !candKey) return false
    return (
      normalizePathForCompare(path.resolve(storedKey)) ===
      normalizePathForCompare(path.resolve(candKey))
    )
  }

  if (kind === 'ssh') {
    const storedHost = normalizeCanonicalHost(stored.sshHost)
    const candHost = normalizeCanonicalHost(candidate.sshHost)
    if (!storedHost || !candHost || storedHost !== candHost) return false
    const storedPort =
      typeof stored.sshPort === 'number' && Number.isInteger(stored.sshPort) && stored.sshPort > 0
        ? stored.sshPort
        : 22
    const candPort =
      typeof candidate.sshPort === 'number' &&
      Number.isInteger(candidate.sshPort) &&
      candidate.sshPort > 0
        ? candidate.sshPort
        : 22
    if (storedPort !== candPort) return false
    const storedUser = typeof stored.sshUser === 'string' ? stored.sshUser.trim() : ''
    const candUser = typeof candidate.sshUser === 'string' ? candidate.sshUser.trim() : ''
    if (!storedUser || storedUser !== candUser) return false
    const storedMethod = stored.sshAuthMethod ?? 'agent'
    const candMethod = candidate.sshAuthMethod ?? 'agent'
    if (storedMethod !== candMethod) return false
    if (storedMethod === 'key') {
      const storedKeyPath =
        typeof stored.sshPrivateKeyPath === 'string' ? stored.sshPrivateKeyPath.trim() : ''
      const candKeyPath =
        typeof candidate.sshPrivateKeyPath === 'string' ? candidate.sshPrivateKeyPath.trim() : ''
      if (storedKeyPath || candKeyPath) {
        if (!storedKeyPath || !candKeyPath) return false
        if (
          normalizePathForCompare(path.resolve(storedKeyPath)) !==
          normalizePathForCompare(path.resolve(candKeyPath))
        ) {
          return false
        }
      }
    }
    return true
  }

  const a = resolveCanonicalDbTarget(stored)
  const b = resolveCanonicalDbTarget(candidate)
  if (!a || !b) return false
  if (
    a.driver !== b.driver ||
    a.scheme !== b.scheme ||
    a.host !== b.host ||
    a.port !== b.port ||
    a.filePath !== b.filePath ||
    a.d1AccountId !== b.d1AccountId ||
    a.rawFallback !== b.rawFallback
  ) {
    return false
  }
  if (Boolean(stored.sshEnabled) || Boolean(candidate.sshEnabled)) {
    if (Boolean(stored.sshEnabled) !== Boolean(candidate.sshEnabled)) return false
    if (normalizeSshTransportSignature(stored) !== normalizeSshTransportSignature(candidate)) {
      return false
    }
  }
  const storedTlsParams = inspectProfileTlsParams(stored)
  const candTlsParams = inspectProfileTlsParams(candidate)
  if (candTlsParams.hasDuplicateSecurityParam || candTlsParams.hasConflictingTlsParams) return false
  if (storedTlsParams.routingParamSignature !== candTlsParams.routingParamSignature) return false
  if (storedTlsParams.hasDuplicateSecurityParam || storedTlsParams.hasConflictingTlsParams) {
    const storedRawUrl = typeof stored.url === 'string' ? stored.url.trim() : ''
    const candRawUrl = typeof candidate.url === 'string' ? candidate.url.trim() : ''
    const explicitTlsProfileChanged =
      stored.ssl !== candidate.ssl ||
      (stored.sslMode ?? '') !== (candidate.sslMode ?? '') ||
      stored.sslRejectUnauthorized !== candidate.sslRejectUnauthorized ||
      (stored.sslCaPath ?? '').trim() !== (candidate.sslCaPath ?? '').trim() ||
      (stored.sslCertPath ?? '').trim() !== (candidate.sslCertPath ?? '').trim() ||
      (stored.sslKeyPath ?? '').trim() !== (candidate.sslKeyPath ?? '').trim() ||
      (stored.tlsServername ?? '').trim() !== (candidate.tlsServername ?? '').trim()
    if (storedRawUrl !== candRawUrl || explicitTlsProfileChanged) {
      return false
    }
  }
  if (
    (candTlsParams.sawUrlMongoAllowInvalidHostnames && !storedTlsParams.sawUrlMongoAllowInvalidHostnames) ||
    (candTlsParams.sawUrlMongoInsecure && !storedTlsParams.sawUrlMongoInsecure)
  ) {
    return false
  }
  const storedTls = resolveEffectiveTlsStrength(stored, storedTlsParams)
  const candTls = resolveEffectiveTlsStrength(candidate, candTlsParams)
  if (storedTls.tlsEnabled && !candTls.tlsEnabled) return false
  if (candTls.verifyLevel < storedTls.verifyLevel) return false
  if (storedTls.tlsEnabled && storedTls.strictCert && !candTls.strictCert) return false
  if (storedTls.tlsEnabled && storedTls.verifyHostname && !candTls.verifyHostname) return false
  if (storedTls.tlsEnabled && stored.sslRejectUnauthorized !== false && candidate.sslRejectUnauthorized === false) {
    return false
  }
  if (storedTls.encryptStrict && !candTls.encryptStrict) return false
  const storedCa =
    typeof stored.sslCaPath === 'string' && stored.sslCaPath.trim()
      ? normalizePathForCompare(path.resolve(stored.sslCaPath.trim()))
      : ''
  const candCa =
    typeof candidate.sslCaPath === 'string' && candidate.sslCaPath.trim()
      ? normalizePathForCompare(path.resolve(candidate.sslCaPath.trim()))
      : ''
  if (storedCa !== candCa) return false
  const storedSni =
    typeof stored.tlsServername === 'string' ? stored.tlsServername.trim().toLowerCase() : ''
  const candSni =
    typeof candidate.tlsServername === 'string' ? candidate.tlsServername.trim().toLowerCase() : ''
  if (storedSni !== candSni) return false
  const storedUrlTls = storedTlsParams.securityParams
  const candUrlTls = candTlsParams.securityParams
  const tlsKeys = new Set([...Object.keys(storedUrlTls), ...Object.keys(candUrlTls)])
  for (const key of tlsKeys) {
    if ((storedUrlTls[key] ?? '') !== (candUrlTls[key] ?? '')) {
      return false
    }
  }
  return true
}

function collectConnectionSecretKeys(id: string, hopIds: readonly string[]): string[] {
  const keys = new Set<string>([
    `pwd_${id}`,
    `tok_${id}`,
    `sslkey_${id}`,
    `sshpass_${id}`,
    `sshpwd_${id}`,
  ])
  for (const hopId of hopIds) {
    if (!SSH_HOP_ID_RE.test(hopId)) continue
    keys.add(getHopPasswordSecretKey(id, hopId))
    keys.add(getHopPassphraseSecretKey(id, hopId))
    keys.add(`sshhop_pwd_${id}_${hopId}`)
    keys.add(`sshhop_pass_${id}_${hopId}`)
  }
  return Array.from(keys)
}

async function snapshotConnectionSecrets(
  secretsApi: OrcaWorkerApi['secrets'],
  keys: readonly string[]
): Promise<Map<string, string | null>> {
  const snapshot = new Map<string, string | null>()
  for (const key of keys) {
    const rawVal = await secretsApi.get(key)
    snapshot.set(key, typeof rawVal === 'string' ? rawVal : null)
  }
  return snapshot
}

async function restoreConnectionSecrets(
  secretsApi: OrcaWorkerApi['secrets'],
  snapshot: ReadonlyMap<string, string | null>
): Promise<void> {
  await Promise.allSettled(
    Array.from(snapshot.entries()).map(async ([key, prevVal]) => {
      if (prevVal !== null) {
        await secretsApi.set(key, prevVal)
      } else {
        await secretsApi.delete(key)
      }
    })
  )
}

async function restoreConnectionStorage(
  storageApi: OrcaWorkerApi['storage'],
  prevPrimary: JsonValue | null,
  prevLegacy: JsonValue | null
): Promise<void> {
  const restoreOne = async (key: string, prevVal: JsonValue | null): Promise<void> => {
    if (prevVal === null || prevVal === undefined) {
      if (typeof storageApi.delete === 'function') {
        await storageApi.delete(key)
      } else {
        await storageApi.set(key, null as unknown as JsonValue)
      }
    } else {
      await storageApi.set(key, prevVal)
    }
  }
  await Promise.allSettled([
    restoreOne(SAVED_CONNECTIONS_STORAGE_KEY, prevPrimary),
    restoreOne('connections', prevLegacy),
  ])
}

export function registerConnectionHandlers({
  orca,
  registerHandler,
  sessionManager,
  driverManager,
  schemaCache,
  challengeStore,
  tableDisplayStateStore,
  erLayoutStateStore,
  studioTabRegistry,
  studioOpenIntents,
}: ConnectionHandlersDeps): ConnectionHandlersController {
  const connectionsQueue = createSerializedQueue()
  const detectedCandidates = new Map<string, DetectedCandidateSecret>()

  const pruneDetectedCandidates = (now = Date.now()): void => {
    for (const [id, entry] of detectedCandidates.entries()) {
      if (entry.expiresAt <= now) {
        detectedCandidates.delete(id)
      }
    }
    while (detectedCandidates.size > DETECTED_CANDIDATE_MAX) {
      const oldest = detectedCandidates.keys().next().value
      if (oldest === undefined) break
      detectedCandidates.delete(oldest)
    }
  }

  const storeDetectedCandidate = (entry: Omit<DetectedCandidateSecret, 'expiresAt'>): string => {
    const now = Date.now()
    pruneDetectedCandidates(now)
    const id = `cand_${randomUUID()}`
    detectedCandidates.set(id, { ...entry, expiresAt: now + DETECTED_CANDIDATE_TTL_MS })
    pruneDetectedCandidates(now)
    return id
  }

  const getDetectedCandidate = (candidateId: string): DetectedCandidateSecret | undefined => {
    const now = Date.now()
    const entry = detectedCandidates.get(candidateId)
    if (!entry) return undefined
    if (entry.expiresAt <= now) {
      detectedCandidates.delete(candidateId)
      return undefined
    }
    return entry
  }

  const isLiveDesktopHost = Boolean(orca.host && typeof orca.host.call === 'function')
  let folderOrderBackupChecked = false
  if (isLiveDesktopHost) {
    driverManager.setBackupLoader(async () => {
      const backup = await readHostConfigBackup()
      return Array.isArray(backup?.byodConfigs) ? backup.byodConfigs : null
    })
    sessionManager.setConnectionsBackupLoader?.(async () => {
      const backup = await readHostConfigBackup()
      return Array.isArray(backup?.connections) && backup.connections.length > 0
        ? backup.connections
        : null
    })
  }

  registerHandler('connections.list', async (): Promise<ConnectionProfile[]> => {
    await connectionsQueue.waitIdle()
    const stored = await sessionManager.getStoredConnections()
    const cleaned = stored.filter(
      (c) =>
        c &&
        typeof c === 'object' &&
        typeof c.id === 'string' &&
        c.id.length > 0 &&
        !c.id.startsWith('ws_')
    )
    if (cleaned.length !== stored.length) {
      await connectionsQueue.run(async () => {
        const latest = await sessionManager.getStoredConnections()
        const latestCleaned = latest.filter(
          (c) =>
            c &&
            typeof c === 'object' &&
            typeof c.id === 'string' &&
            c.id.length > 0 &&
            !c.id.startsWith('ws_')
        )
        if (latestCleaned.length !== latest.length) {
          await sessionManager.saveStoredConnections(latestCleaned)
        }
      })
    }

    return cleaned.map(sanitizeConnectionProfile)
  })

  registerHandler('connection.save', async (input) => {
    if (!input || !input.profile || !input.profile.driver) {
      throw createHostError('invalid_params', 'Missing profile configuration')
    }
    if (
      !SUPPORTED_DRIVERS.includes(input.profile.driver) &&
      !isByodDriverId(input.profile.driver)
    ) {
      throw createHostError(
        'invalid_params',
        `Unsupported database driver: ${String(input.profile.driver)}`
      )
    }

    if (
      typeof input.profile.filePath === 'string' &&
      (/[\u0000-\u001f\u007f]/.test(input.profile.filePath) ||
        /^[/\\]{2}/.test(input.profile.filePath.trim()))
    ) {
      throw createHostError(
        'invalid_params',
        'Database file path must not contain control characters or target remote UNC/SMB network paths.'
      )
    }
    if (
      input.profile.driver === 'd1' &&
      typeof input.profile.url === 'string' &&
      input.profile.url.trim().length > 0
    ) {
      const checked = validateD1EndpointUrl(input.profile.url)
      if (!checked.ok) {
        throw createHostError('invalid_params', checked.error)
      }
    }

    const libsqlSaveCandidate =
      input.profile.driver === 'libsql' ? resolveLibsqlEndpointCandidate(input.profile) : ''
    if (input.profile.driver === 'libsql' && libsqlSaveCandidate) {
      const checked = validateLibsqlEndpointUrl(libsqlSaveCandidate, {
        hasAuthToken: typeof input.authToken === 'string'
          ? Boolean(input.authToken.trim())
          : Boolean(input.profile.hasAuthToken),
      })
      if (!checked.ok) {
        throw createHostError('invalid_params', checked.error)
      }
    }

    const roCheckRaw = validateReadOnlyProfileOptions(input.profile)
    if (!roCheckRaw.ok) {
      throw createHostError('invalid_params', roCheckRaw.message)
    }

    const normalized = sanitizeConnectionProfile(await normalizeSqliteProfile(input.profile))
    const roCheckNormalized = validateReadOnlyProfileOptions(normalized)
    if (!roCheckNormalized.ok) {
      throw createHostError('invalid_params', roCheckNormalized.message)
    }
    const id =
      normalized.id && !normalized.id.startsWith('ws_')
        ? normalized.id
        : `conn_${normalized.driver}_${randomUUID()}`
    const d1HttpLoopback =
      normalized.driver === 'd1' &&
      typeof normalized.url === 'string' &&
      isD1HttpLoopbackEndpoint(normalized.url)
    const libsqlHttpLoopback =
      normalized.driver === 'libsql' &&
      libsqlSaveCandidate.length > 0 &&
      isD1HttpLoopbackEndpoint(libsqlSaveCandidate)

    const rawProfile = input.profile as unknown as Record<string, unknown>
    const hasOwn = (key: string): boolean => Object.prototype.hasOwnProperty.call(rawProfile, key)
    const sshExplicitlyDisabled =
      input.sshExplicitlyDisabled === true || (hasOwn('sshEnabled') && !input.profile.sshEnabled)

    return await connectionsQueue.run(async () => {
      const runStorageLocked = async <T>(fn: () => Promise<T>): Promise<T> => {
        if (typeof sessionManager.withConnectionStorageLock === 'function') {
          return await sessionManager.withConnectionStorageLock(fn)
        }
        return await fn()
      }

      let previousProfile: ConnectionProfile | undefined
      const executeSaveMutation = async (): Promise<ConnectionProfile[]> => {
        const list = await sessionManager.getStoredConnections()
        const idx = list.findIndex((c) => c.id === id)
        const existing = idx >= 0 ? list[idx] : undefined
        previousProfile = existing ? { ...existing } : undefined
        const sourceProfile = input.sourceConnectionId
          ? list.find((c) => c.id === input.sourceConnectionId)
          : undefined
        const merged: ConnectionProfile = { ...normalized }

        if (existing) {
          if (!hasOwn('folder')) merged.folder = existing.folder
          if (!hasOwn('workspaceScope')) merged.workspaceScope = existing.workspaceScope
          if (input.profile.aiPolicy === null) {
            delete merged.aiPolicy
          } else if (!hasOwn('aiPolicy') || input.profile.aiPolicy === undefined) {
            merged.aiPolicy = existing.aiPolicy
          }
          if (existing.driver === normalized.driver) {
            if (!hasOwn('hasPassword')) merged.hasPassword = existing.hasPassword
            if (!hasOwn('hasAuthToken')) merged.hasAuthToken = existing.hasAuthToken
            if (!hasOwn('sslMode')) merged.sslMode = existing.sslMode
            if (!hasOwn('sslCaPath')) merged.sslCaPath = existing.sslCaPath
            if (!hasOwn('sslCertPath')) merged.sslCertPath = existing.sslCertPath
            if (!hasOwn('sslKeyPath')) merged.sslKeyPath = existing.sslKeyPath
            if (!hasOwn('hasSslKeyPassphrase')) {
              merged.hasSslKeyPassphrase = existing.hasSslKeyPassphrase
            }
            if (!hasOwn('sslRejectUnauthorized')) {
              merged.sslRejectUnauthorized = existing.sslRejectUnauthorized
            }
            if (!hasOwn('tlsServername')) merged.tlsServername = existing.tlsServername
            if (!hasOwn('d1AccountId')) merged.d1AccountId = existing.d1AccountId
            if (!hasOwn('d1DatabaseId')) merged.d1DatabaseId = existing.d1DatabaseId
            if (!hasOwn('sshEnabled')) merged.sshEnabled = existing.sshEnabled
            if (!sshExplicitlyDisabled) {
              if (!hasOwn('sshHost')) merged.sshHost = existing.sshHost
              if (!hasOwn('sshPort')) merged.sshPort = existing.sshPort
              if (!hasOwn('sshUser')) merged.sshUser = existing.sshUser
              if (!hasOwn('sshAuthMethod')) merged.sshAuthMethod = existing.sshAuthMethod
              if (!hasOwn('sshPrivateKeyPath')) merged.sshPrivateKeyPath = existing.sshPrivateKeyPath
              if (!hasOwn('hasSshPassphrase')) merged.hasSshPassphrase = existing.hasSshPassphrase
              if (!hasOwn('hasSshPassword')) merged.hasSshPassword = existing.hasSshPassword
              if (!hasOwn('sshJumpHosts')) merged.sshJumpHosts = existing.sshJumpHosts
            } else {
              delete merged.sshJumpHosts
            }
          }
        } else if (input.profile.aiPolicy === null) {
          delete merged.aiPolicy
        }

        const usesTokenSave = merged.driver === 'libsql' || merged.driver === 'd1'
        const priorTokenProfile = existing ?? sourceProfile
        if (usesTokenSave && input.authToken === undefined &&
            priorTokenProfile?.driver === merged.driver && priorTokenProfile.hasAuthToken === false) {
          merged.hasAuthToken = false
        }
        const allowCopyDb = canReuseStoredSecretForTarget(sourceProfile, merged, 'db')
        const mayReuseStoredToken = input.authToken === undefined && merged.hasAuthToken !== false
        const copyStoredToken = usesTokenSave && allowCopyDb &&
          mayReuseStoredToken && sourceProfile?.hasAuthToken !== false
        if (d1HttpLoopback || libsqlHttpLoopback) {
          const driver = d1HttpLoopback ? 'd1' : 'libsql'
          const hasDeclaredStoredToken = mayReuseStoredToken &&
            [sourceProfile, existing].some((profile) => profile?.driver === driver && profile.hasAuthToken === true)
          const sourceToken = !hasDeclaredStoredToken && copyStoredToken && sourceProfile
            ? await sessionManager.getSecret(sourceProfile.id, driver)
            : undefined
          const useExistingToken = mayReuseStoredToken && !hasDeclaredStoredToken && existing?.hasAuthToken !== false &&
            canReuseStoredSecretForTarget(existing, merged, 'db')
          const effectiveToken = input.authToken ?? (sourceToken ||
            (useExistingToken ? await sessionManager.getSecret(id, driver) : undefined))
          if (hasDeclaredStoredToken || effectiveToken?.trim()) {
            if (d1HttpLoopback) {
              throw createHostError(
                'invalid_params',
                'Cloudflare D1 cannot send an API token over plain HTTP; use an HTTPS endpoint or remove the token for a localhost/loopback emulator.'
              )
            }
            const checked = validateLibsqlEndpointUrl(libsqlSaveCandidate, { hasAuthToken: true })
            if (!checked.ok) throw createHostError('invalid_params', checked.error)
          }
        }

        const incomingHopSecrets = input.sshJumpHopSecrets
        const effectiveHopSecrets: Record<string, SshJumpHopSecret> = {}
        const copyHopIds: string[] = []
        const existingJumpHops = Array.isArray(existing?.sshJumpHosts) ? existing.sshJumpHosts : []
        const existingHopIds = existingJumpHops.map((h) => h.hopId)

        const copyPrefixes: string[] = []
        if (input.sourceConnectionId) {
          const allowCopySslKey = canReuseStoredSecretForTarget(sourceProfile, merged, 'sslKey')
          const allowCopySsh = canReuseStoredChainSecret(sourceProfile, merged, { kind: 'bastion' })

          if (!allowCopyDb) {
            const wantsDbCopy = usesTokenSave
              ? input.authToken === undefined && Boolean(merged.hasAuthToken)
              : input.password === undefined && Boolean(merged.hasPassword)
            if (wantsDbCopy) {
              throw createHostError(
                'not_permitted',
                'Stored credentials cannot be copied after changing the target host, port, URL, or driver. Re-enter credentials before saving.'
              )
            }
          } else {
            if (input.password === undefined) copyPrefixes.push('pwd')
            if (copyStoredToken || (!usesTokenSave && input.authToken === undefined)) copyPrefixes.push('tok')
          }

          const effectiveAllowCopySslKey = allowCopyDb && allowCopySslKey
          const effectiveAllowCopySsh = allowCopyDb && allowCopySsh

          if (!effectiveAllowCopySslKey) {
            if (
              input.sslKeyPassphrase === undefined &&
              Boolean(merged.hasSslKeyPassphrase) &&
              Boolean(merged.sslKeyPath?.trim())
            ) {
              throw createHostError(
                'not_permitted',
                'Stored TLS key passphrase cannot be copied after changing the target endpoint or TLS key path. Re-enter the passphrase before saving.'
              )
            }
          } else if (input.sslKeyPassphrase === undefined) {
            copyPrefixes.push('sslkey')
          }

          if (!effectiveAllowCopySsh) {
            if (
              Boolean(merged.sshEnabled) &&
              ((input.sshPassphrase === undefined && Boolean(merged.hasSshPassphrase)) ||
                (input.sshPassword === undefined && Boolean(merged.hasSshPassword)))
            ) {
              throw createHostError(
                'not_permitted',
                'Stored SSH credentials cannot be copied after changing the target endpoint or SSH host, port, user, or auth method. Re-enter SSH credentials before saving.'
              )
            }
          } else {
            if (input.sshPassphrase === undefined) copyPrefixes.push('sshpass')
            if (input.sshPassword === undefined) copyPrefixes.push('sshpwd')
          }

          if (Array.isArray(merged.sshJumpHosts)) {
            for (let i = 0; i < merged.sshJumpHosts.length; i += 1) {
              const hop = merged.sshJumpHosts[i]
              const supplied = incomingHopSecrets?.[hop.hopId]
              const allowHopCopy =
                allowCopyDb &&
                canReuseStoredChainSecret(sourceProfile, merged, {
                  kind: 'hop',
                  hopIndex: i,
                })
              const needsStoredPwd = supplied?.password === undefined && Boolean(hop.hasPassword)
              const needsStoredPass = supplied?.passphrase === undefined && Boolean(hop.hasPassphrase)
              if (!allowHopCopy && (needsStoredPwd || needsStoredPass)) {
                throw createHostError(
                  'not_permitted',
                  'Stored SSH jump-host credentials cannot be copied after changing the target endpoint or preceding hops. Re-enter jump-host credentials before saving.'
                )
              }
              if (allowHopCopy && (needsStoredPwd || needsStoredPass)) {
                copyHopIds.push(hop.hopId)
              }
            }
          }
        }

        // When updating an existing profile whose target endpoint changed without new credentials,
        // purge stale keyring entries fail-closed so the next connect never leaks secrets to a new host.
        const existingDbTargetChanged = Boolean(
          existing && !canReuseStoredSecretForTarget(existing, merged, 'db')
        )
        const existingSshTargetChanged = Boolean(
          existing &&
            (existing.sshEnabled || merged.sshEnabled) &&
            (existingDbTargetChanged ||
              !canReuseStoredChainSecret(existing, merged, { kind: 'bastion' }))
        )
        const existingSslKeyTargetChanged = Boolean(
          existing &&
            (existing.sslKeyPath || merged.sslKeyPath) &&
            (existingDbTargetChanged || !canReuseStoredSecretForTarget(existing, merged, 'sslKey'))
        )

        const staleHopIdsToPurge: string[] = []
        const nextJumpHosts: SshJumpHostProfile[] | undefined =
          !sshExplicitlyDisabled && Array.isArray(merged.sshJumpHosts)
            ? merged.sshJumpHosts.map((hop, idx) => {
                const supplied = incomingHopSecrets?.[hop.hopId]
                const existingHop = existingJumpHops.find((h) => h.hopId === hop.hopId)
                const hopChainReusable =
                  !existing ||
                  !existingHop ||
                  (!existingDbTargetChanged &&
                    canReuseStoredChainSecret(existing, merged, { kind: 'hop', hopIndex: idx }))

                const effPwd =
                  supplied?.password !== undefined
                    ? supplied.password
                    : !hopChainReusable
                      ? ''
                      : undefined
                const effPass =
                  supplied?.passphrase !== undefined
                    ? supplied.passphrase
                    : !hopChainReusable
                      ? ''
                      : undefined

                if (effPwd !== undefined || effPass !== undefined) {
                  effectiveHopSecrets[hop.hopId] = {
                    ...(effPwd !== undefined ? { password: effPwd } : {}),
                    ...(effPass !== undefined ? { passphrase: effPass } : {}),
                  }
                }

                const nextHasPassword =
                  effPwd !== undefined
                    ? Boolean(effPwd)
                    : Boolean(hop.hasPassword ?? existingHop?.hasPassword)
                const nextHasPassphrase =
                  effPass !== undefined
                    ? Boolean(effPass)
                    : Boolean(hop.hasPassphrase ?? existingHop?.hasPassphrase)

                return {
                  ...hop,
                  ...(nextHasPassword ? { hasPassword: true } : { hasPassword: undefined }),
                  ...(nextHasPassphrase ? { hasPassphrase: true } : { hasPassphrase: undefined }),
                }
              })
            : undefined

        if (existing) {
          const nextHopIdSet = new Set((nextJumpHosts ?? []).map((h) => h.hopId))
          for (const oldHopId of existingHopIds) {
            if (sshExplicitlyDisabled || !nextHopIdSet.has(oldHopId)) {
              staleHopIdsToPurge.push(oldHopId)
            }
          }
        }
        if (nextJumpHosts !== undefined) {
          merged.sshJumpHosts = nextJumpHosts
        }

        const effectivePasswordInput =
          input.password !== undefined
            ? input.password
            : existingDbTargetChanged || (existing && usesTokenSave && existing.driver !== merged.driver)
              ? ''
              : undefined
        const effectiveAuthTokenInput =
          input.authToken !== undefined
            ? input.authToken
            : existingDbTargetChanged || (existing && !usesTokenSave && existing.driver !== merged.driver)
              ? ''
              : undefined
        const effectiveSslKeyPassphraseInput =
          input.sslKeyPassphrase !== undefined
            ? input.sslKeyPassphrase
            : existingSslKeyTargetChanged
              ? ''
              : undefined
        const effectiveSshPassphraseInput =
          input.sshPassphrase !== undefined
            ? input.sshPassphrase
            : existingSshTargetChanged || sshExplicitlyDisabled
              ? ''
              : undefined
        const effectiveSshPasswordInput =
          input.sshPassword !== undefined
            ? input.sshPassword
            : existingSshTargetChanged || sshExplicitlyDisabled
              ? ''
              : undefined

        const hasPassword =
          effectivePasswordInput !== undefined
            ? Boolean(effectivePasswordInput)
            : Boolean(merged.hasPassword)
        const hasAuthToken =
          effectiveAuthTokenInput !== undefined
            ? Boolean(effectiveAuthTokenInput)
            : merged.hasAuthToken
        const hasSslKeyPassphrase =
          effectiveSslKeyPassphraseInput !== undefined
            ? Boolean(effectiveSslKeyPassphraseInput)
            : Boolean(merged.hasSslKeyPassphrase)
        const hasSshPassphrase =
          effectiveSshPassphraseInput !== undefined
            ? Boolean(effectiveSshPassphraseInput)
            : Boolean(merged.hasSshPassphrase)
        const hasSshPassword =
          effectiveSshPasswordInput !== undefined
            ? Boolean(effectiveSshPasswordInput)
            : Boolean(merged.hasSshPassword)

        const profileToSave = sanitizeConnectionProfile({
          ...merged,
          id,
          hasPassword,
          hasAuthToken,
          hasSslKeyPassphrase: hasSslKeyPassphrase || undefined,
          hasSshPassphrase: hasSshPassphrase || undefined,
          hasSshPassword: hasSshPassword || undefined,
        })

        const nextList = list.slice()
        if (idx >= 0) {
          nextList[idx] = profileToSave
        } else {
          nextList.push(profileToSave)
        }

        const nextHopIds = (profileToSave.sshJumpHosts ?? []).map((h) => h.hopId)
        const prevPrimaryStorage = await orca.storage.get(SAVED_CONNECTIONS_STORAGE_KEY)
        const prevLegacyStorage = await orca.storage.get('connections')
        const keepTokenOnRollback = usesTokenSave && effectiveAuthTokenInput === undefined && !copyStoredToken
        const tokenKey = 'tok_' + id
        const rollbackKeys = collectConnectionSecretKeys(
          id, Array.from(new Set([...existingHopIds, ...nextHopIds]))
        ).filter((key) => !keepTokenOnRollback || key !== tokenKey)
        const secretSnapshot = existing
          ? await snapshotConnectionSecrets(orca.secrets, rollbackKeys)
          : new Map<string, string | null>()

        try {
          if (input.sourceConnectionId && copyPrefixes.length > 0) {
            await sessionManager.copySecret(input.sourceConnectionId, id, copyPrefixes)
          }
          if (input.sourceConnectionId && copyHopIds.length > 0 && typeof sessionManager.copyHopSecrets === 'function') {
            await sessionManager.copyHopSecrets(input.sourceConnectionId, id, copyHopIds)
          }
          await sessionManager.saveSecret(id, {
            password: effectivePasswordInput,
            authToken: effectiveAuthTokenInput,
            sslKeyPassphrase: effectiveSslKeyPassphraseInput,
            sshPassphrase: effectiveSshPassphraseInput,
            sshPassword: effectiveSshPasswordInput,
          })
          if (Object.keys(effectiveHopSecrets).length > 0 && typeof sessionManager.saveHopSecrets === 'function') {
            await sessionManager.saveHopSecrets(id, nextHopIds, effectiveHopSecrets)
          }
          await runStorageLocked(async () => {
            await sessionManager.saveStoredConnections(nextList)
            if (staleHopIdsToPurge.length > 0) {
              await deleteHopSecretsVault(orca.secrets, id, staleHopIdsToPurge)
            }
          })
        } catch (saveErr) {
          logStructuredDiagnosticError(orca, {
            source: 'Connection',
            actionLabel: 'Save failed',
            err: saveErr,
            context: {
              operation: 'connection.save',
              connectionId: id,
              connectionName: normalized.name,
              driver: normalized.driver,
              target: buildConnectionTargetSummary(normalized),
            },
          })
          await runStorageLocked(async () => {
            await restoreConnectionStorage(orca.storage, prevPrimaryStorage, prevLegacyStorage)
          })
          if (!existing) {
            if (keepTokenOnRollback) {
              await Promise.allSettled(rollbackKeys.map(async (key) => orca.secrets.delete(key)))
            } else {
              await sessionManager.deleteSecret(id, nextHopIds).catch(() => {})
            }
          } else {
            await restoreConnectionSecrets(orca.secrets, secretSnapshot)
          }
          throw saveErr
        }
        return nextList
      }
      const nextList =
        typeof sessionManager.withConnectionMutation === 'function'
          ? await sessionManager.withConnectionMutation(id, executeSaveMutation)
          : await executeSaveMutation()
      if (isLiveDesktopHost) {
        await writeHostConfigBackupPatch({ connections: nextList.map(sanitizeConnectionProfile) })
      }

      const currentActiveId = await orca.storage.get(ACTIVE_CONNECTION_STORAGE_KEY)
      const activeStillExists =
        typeof currentActiveId === 'string' &&
        currentActiveId.trim().length > 0 &&
        nextList.some((c) => c.id === currentActiveId)
      if (!activeStillExists) {
        await orca.storage.set(ACTIVE_CONNECTION_STORAGE_KEY, id)
      }

      await sessionManager.closeSession(id)
      schemaCache?.invalidateConnection(id)
      await clearPersistedSelectedSchema(orca, id)

      const savedProfile = nextList.find((c) => c.id === id)
      if (studioTabRegistry && previousProfile && savedProfile) {
        await migrateConnectionStudioDocsOnRename(
          orca,
          sessionManager,
          studioTabRegistry,
          studioOpenIntents,
          previousProfile,
          savedProfile
        ).catch(() => {})
      }

      orca.panels.post('connections.changed', { count: nextList.length })
      return { ok: true, id }
    })
  })

  registerHandler('connection.delete', async (input) => {
    if (!input || !input.id) {
      throw createHostError('invalid_params', 'Missing id parameter')
    }

    return await connectionsQueue.run(async () => {
      const runStorageLocked = async <T>(fn: () => Promise<T>): Promise<T> => {
        if (typeof sessionManager.withConnectionStorageLock === 'function') {
          return await sessionManager.withConnectionStorageLock(fn)
        }
        return await fn()
      }
      let deletedProfileName: string | undefined
      let existedBeforeDelete = false
      const executeDeleteMutation = async (): Promise<ConnectionProfile[]> => {
        const list = await sessionManager.getStoredConnections()
        const existingTarget = list.find((c) => c.id === input.id)
        existedBeforeDelete = Boolean(existingTarget)
        deletedProfileName = existingTarget?.name
        const hopIds = (existingTarget?.sshJumpHosts ?? []).map((h) => h.hopId)
        const updated = list.filter((c) => c.id !== input.id)
        const prevPrimaryStorage = await orca.storage.get(SAVED_CONNECTIONS_STORAGE_KEY)
        const prevLegacyStorage = await orca.storage.get('connections')
        const secretSnapshot = await snapshotConnectionSecrets(
          orca.secrets,
          collectConnectionSecretKeys(input.id, hopIds)
        )
        try {
          // Delete secrets (including per-hop keyring entries) BEFORE removing profile metadata
          await sessionManager.deleteSecret(input.id, hopIds)
          await runStorageLocked(async () => {
            await sessionManager.saveStoredConnections(updated)
          })
          return updated
        } catch (delErr) {
          logStructuredDiagnosticError(orca, {
            source: 'Connection',
            actionLabel: 'Delete failed',
            err: delErr,
            context: {
              operation: 'connection.delete',
              connectionId: input.id,
              connectionName: deletedProfileName,
              driver: existingTarget?.driver,
              target: buildConnectionTargetSummary(existingTarget),
            },
          })
          await runStorageLocked(async () => {
            await restoreConnectionStorage(orca.storage, prevPrimaryStorage, prevLegacyStorage)
          })
          await restoreConnectionSecrets(orca.secrets, secretSnapshot)
          throw delErr
        }
      }
      const updated =
        typeof sessionManager.withConnectionMutation === 'function'
          ? await sessionManager.withConnectionMutation(input.id, executeDeleteMutation)
          : await executeDeleteMutation()
      if (isLiveDesktopHost) {
        await writeHostConfigBackupPatch({ connections: updated.map(sanitizeConnectionProfile) })
      }
      await sessionManager.closeSession(input.id)
      schemaCache?.invalidateConnection(input.id)
      await clearPersistedSelectedSchema(orca, input.id)
      await clearUiDataCacheForConnection(input.id)
      await tableDisplayStateStore?.deleteByConnection(input.id).catch(() => {})
      await erLayoutStateStore?.deleteByConnection(input.id).catch(() => {})
      if (
        studioTabRegistry &&
        (existedBeforeDelete ||
          studioTabRegistry.findLiveTabsByConnectionAcrossWorkspaces(input.id).length > 0)
      ) {
        await cleanupConnectionStudioDocsOnDelete(
          orca,
          studioTabRegistry,
          input.id,
          deletedProfileName
        ).catch(() => {})
      }

      const validUpdated = updated.filter(
        (c) => c && typeof c.id === 'string' && c.id.length > 0 && !c.id.startsWith('ws_')
      )
      const currentActiveId = await orca.storage.get(ACTIVE_CONNECTION_STORAGE_KEY)
      const activeStillValid =
        typeof currentActiveId === 'string' &&
        validUpdated.some((c) => c.id === currentActiveId)
      if (currentActiveId === input.id || !activeStillValid) {
        const nextActiveId = validUpdated[0]?.id
        if (nextActiveId) {
          await orca.storage.set(ACTIVE_CONNECTION_STORAGE_KEY, nextActiveId)
        } else {
          await orca.storage.delete(ACTIVE_CONNECTION_STORAGE_KEY)
        }
      }

      orca.panels.post('connections.changed', { count: updated.length })
      return { ok: true }
    })
  })

  registerHandler('connections.reorder', async (input) => {
    const rawOrderedIds = input?.orderedIds
    if (!Array.isArray(rawOrderedIds) || rawOrderedIds.length === 0) {
      throw createHostError('invalid_params', 'orderedIds must be a non-empty array of connection IDs')
    }
    if (rawOrderedIds.length > 1000) {
      throw createHostError('invalid_params', 'orderedIds exceeds maximum allowed size (1000)')
    }
    if (input?.folder !== undefined && typeof input.folder !== 'string') {
      throw createHostError('invalid_params', 'folder must be a string when provided')
    }

    return await connectionsQueue.run(async () => {
      const stored = await sessionManager.getStoredConnections()
      const cleaned = stored.filter(
        (c) =>
          c &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          c.id.length > 0 &&
          !c.id.startsWith('ws_')
      )
      const reordered = reorderConnectionsWithinFolder(cleaned, input.folder, rawOrderedIds)
      if (!reordered.ok) {
        throw createHostError(
          'invalid_params',
          reordered.error || 'Failed to reorder connections within folder'
        )
      }
      const sanitizedNext = reordered.connections.map(sanitizeConnectionProfile)
      if (!reordered.changed) {
        return { ok: true, changed: false, connections: sanitizedNext }
      }
      await sessionManager.saveStoredConnections(sanitizedNext)
      if (isLiveDesktopHost) {
        await writeHostConfigBackupPatch({ connections: sanitizedNext })
      }
      orca.panels.post('connections.changed', { count: sanitizedNext.length })
      return { ok: true, changed: true, connections: sanitizedNext }
    })
  })

  registerHandler('folders.order.get', async () => {
    await connectionsQueue.waitIdle()
    let folderOrder = normalizeFolderOrder(await orca.storage.get(SAVED_FOLDER_ORDER_STORAGE_KEY))
    if (folderOrder.length === 0 && isLiveDesktopHost && !folderOrderBackupChecked) {
      folderOrder = await connectionsQueue.run(async () => {
        const latest = normalizeFolderOrder(await orca.storage.get(SAVED_FOLDER_ORDER_STORAGE_KEY))
        if (latest.length > 0 || folderOrderBackupChecked) {
          folderOrderBackupChecked = true
          return latest
        }
        folderOrderBackupChecked = true
        const backup = await readHostConfigBackup()
        const backupOrder = normalizeFolderOrder(backup?.folderOrder)
        if (backupOrder.length > 0) {
          await orca.storage.set(SAVED_FOLDER_ORDER_STORAGE_KEY, backupOrder)
          return backupOrder
        }
        return latest
      })
    }
    return { folderOrder }
  })

  registerHandler('folders.reorder', async (input) => {
    const rawOrderedFolders = input?.orderedFolders
    if (!Array.isArray(rawOrderedFolders) || rawOrderedFolders.length === 0) {
      throw createHostError(
        'invalid_params',
        'orderedFolders must be a non-empty array of folder names'
      )
    }
    if (rawOrderedFolders.length > 500) {
      throw createHostError(
        'invalid_params',
        'orderedFolders exceeds maximum allowed size (500)'
      )
    }
    for (const item of rawOrderedFolders) {
      if (typeof item !== 'string' || item.trim().length === 0) {
        throw createHostError(
          'invalid_params',
          'orderedFolders must contain non-empty string folder names'
        )
      }
    }

    return await connectionsQueue.run(async () => {
      const stored = await sessionManager.getStoredConnections()
      const cleaned = stored.filter(
        (c) =>
          c &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          c.id.length > 0 &&
          !c.id.startsWith('ws_')
      )
      const currentFolderNames = getConnectionFolderOrderKeys(cleaned)
      const existingOrder = normalizeFolderOrder(
        await orca.storage.get(SAVED_FOLDER_ORDER_STORAGE_KEY)
      )
      const reconciled = reconcileFolderOrder(existingOrder, rawOrderedFolders, currentFolderNames)
      if (!reconciled.ok) {
        throw createHostError(
          'invalid_params',
          reconciled.error || 'Failed to reorder folders'
        )
      }
      if (!reconciled.changed) {
        return { ok: true, changed: false, folderOrder: reconciled.folderOrder }
      }
      await orca.storage.set(SAVED_FOLDER_ORDER_STORAGE_KEY, reconciled.folderOrder)
      folderOrderBackupChecked = true
      if (isLiveDesktopHost) {
        await writeHostConfigBackupPatch({ folderOrder: reconciled.folderOrder })
      }
      orca.panels.post('connections.changed', { count: cleaned.length })
      return { ok: true, changed: true, folderOrder: reconciled.folderOrder }
    })
  })

  registerHandler('connection.test', async (input, ctx) => {
    if (!input?.profile?.driver) {
      throw createHostError('invalid_params', 'Driver must be specified')
    }
    if (
      !SUPPORTED_DRIVERS.includes(input.profile.driver) &&
      !isByodDriverId(input.profile.driver)
    ) {
      throw createHostError(
        'invalid_params',
        `Unsupported database driver: ${String(input.profile.driver)}`
      )
    }

    if (
      typeof input.profile.filePath === 'string' &&
      (/[\u0000-\u001f\u007f]/.test(input.profile.filePath) ||
        /^[/\\]{2}/.test(input.profile.filePath.trim()))
    ) {
      throw createHostError(
        'invalid_params',
        'Database file path must not contain control characters or target remote UNC/SMB network paths.'
      )
    }

    const roCheckRaw = validateReadOnlyProfileOptions(input.profile)
    if (!roCheckRaw.ok) {
      throw createHostError('invalid_params', roCheckRaw.message)
    }

    const normalized = sanitizeConnectionProfile(await normalizeSqliteProfile(input.profile))
    const roCheckNormalized = validateReadOnlyProfileOptions(normalized)
    if (!roCheckNormalized.ok) {
      throw createHostError('invalid_params', roCheckNormalized.message)
    }
    if (
      normalized.driver === 'd1' &&
      typeof normalized.url === 'string' &&
      normalized.url.trim().length > 0
    ) {
      const checked = validateD1EndpointUrl(normalized.url)
      if (!checked.ok) {
        throw createHostError('invalid_params', checked.error)
      }
    }
    const usesToken = normalized.driver === 'libsql' || normalized.driver === 'd1'
    let secret = usesToken ? input.authToken : input.password
    if (normalized.driver === 'libsql') {
      const libsqlTestCandidate = resolveLibsqlEndpointCandidate(normalized)
      if (libsqlTestCandidate) {
        const checked = validateLibsqlEndpointUrl(libsqlTestCandidate, {
          hasAuthToken: Boolean(
            (typeof secret === 'string' && secret.trim().length > 0) || normalized.hasAuthToken
          ),
        })
        if (!checked.ok) {
          throw createHostError('invalid_params', checked.error)
        }
      }
    }
    const secretLookupId =
      normalized.id &&
      !normalized.id.startsWith('ws_') &&
      !normalized.id.startsWith('conn_test_')
        ? normalized.id
        : input.sourceConnectionId
    if (secretLookupId) await connectionsQueue.waitIdle()
    const testedRevision = secretLookupId
      ? sessionManager.getMcpProfileRevision?.(secretLookupId)
      : undefined
    const storedProfile =
      secretLookupId && typeof sessionManager.findProfile === 'function'
        ? await sessionManager.findProfile(secretLookupId)
        : null
    const allowDbSecret = canReuseStoredSecretForTarget(storedProfile, normalized, 'db')
    const allowSslKeySecret = canReuseStoredSecretForTarget(storedProfile, normalized, 'sslKey')
    const allowSshSecret = canReuseStoredSecretForTarget(storedProfile, normalized, 'ssh')

    const requestHasToken = normalized.hasAuthToken
    const requestHasPassword = normalized.hasPassword === true
    const storedHasToken = storedProfile?.hasAuthToken
    const storedHasPassword = storedProfile?.hasPassword

    let requireStoredSecret = false
    let mayReadStoredSecret = false
    if (usesToken) {
      if (requestHasToken === false) {
        requireStoredSecret = false
        mayReadStoredSecret = false
      } else if (requestHasToken === true) {
        requireStoredSecret = true
        mayReadStoredSecret = storedProfile ? storedHasToken !== false : false
      } else if (!storedProfile || storedHasToken === false) {
        requireStoredSecret = false
        mayReadStoredSecret = false
      } else {
        requireStoredSecret = storedHasToken === true
        mayReadStoredSecret = true
      }
    } else if (requestHasPassword) {
      requireStoredSecret = true
      mayReadStoredSecret = storedProfile ? storedHasPassword !== false : false
    }

    if (secret === undefined && secretLookupId && (requireStoredSecret || mayReadStoredSecret)) {
      if (mayReadStoredSecret && allowDbSecret) {
        try {
          secret = await sessionManager.getSecret(secretLookupId, normalized.driver)
        } catch {
          throw createHostError(
            'unavailable',
            'Stored database credential is unavailable'
          )
        }
        if (!secret && requireStoredSecret) {
          throw createHostError('not_found', 'Stored database credential is missing')
        }
      } else if (requireStoredSecret) {
        if (storedProfile && !allowDbSecret) {
          throw createHostError(
            'not_permitted',
            'Stored credentials cannot be reused after changing the target host, port, URL, or driver. Re-enter credentials to test this connection.'
          )
        }
        throw createHostError('not_found', 'Stored database credential is missing')
      }
    }

    if (normalized.driver === 'libsql') {
      const libsqlTestCandidate = resolveLibsqlEndpointCandidate(normalized)
      if (libsqlTestCandidate) {
        const checked = validateLibsqlEndpointUrl(libsqlTestCandidate, {
          hasAuthToken: Boolean(
            (typeof secret === 'string' && secret.trim().length > 0) || normalized.hasAuthToken
          ),
        })
        if (!checked.ok) {
          throw createHostError('invalid_params', checked.error)
        }
      }
    }

    const effectiveAllowSslKey = allowDbSecret && allowSslKeySecret
    const effectiveAllowSsh =
      allowDbSecret &&
      allowSshSecret &&
      (!storedProfile || canReuseStoredChainSecret(storedProfile, normalized, { kind: 'bastion' }))

    if (
      secretLookupId &&
      input.sslKeyPassphrase === undefined &&
      Boolean(normalized.hasSslKeyPassphrase) &&
      Boolean(normalized.sslKeyPath?.trim()) &&
      !effectiveAllowSslKey
    ) {
      throw createHostError(
        'not_permitted',
        'Stored TLS key passphrase cannot be reused after changing the target endpoint or TLS key path. Re-enter the passphrase to test this connection.'
      )
    }

    if (
      secretLookupId &&
      Boolean(normalized.sshEnabled) &&
      !effectiveAllowSsh &&
      ((input.sshPassphrase === undefined && Boolean(normalized.hasSshPassphrase)) ||
        (input.sshPassword === undefined && Boolean(normalized.hasSshPassword)))
    ) {
      throw createHostError(
        'not_permitted',
        'Stored SSH credentials cannot be reused after changing the target endpoint or SSH host, port, user, or auth method. Re-enter SSH credentials to test this connection.'
      )
    }

    const testJumpHops = Array.isArray(normalized.sshJumpHosts) ? normalized.sshJumpHosts : []
    const incomingTestHopSecrets = input.sshJumpHopSecrets
    const reusableHopProfiles: SshJumpHostProfile[] = []
    if (secretLookupId && normalized.sshEnabled && testJumpHops.length > 0) {
      for (let i = 0; i < testJumpHops.length; i += 1) {
        const hop = testJumpHops[i]
        const supplied = incomingTestHopSecrets?.[hop.hopId]
        const needsStoredPwd = supplied?.password === undefined && Boolean(hop.hasPassword)
        const needsStoredPass = supplied?.passphrase === undefined && Boolean(hop.hasPassphrase)
        if (needsStoredPwd || needsStoredPass) {
          const allowHop =
            allowDbSecret &&
            canReuseStoredChainSecret(storedProfile, normalized, {
              kind: 'hop',
              hopIndex: i,
            })
          if (!allowHop) {
            throw createHostError(
              'not_permitted',
              'Stored SSH jump-host credentials cannot be reused after changing the target endpoint or preceding hops. Re-enter jump-host credentials to test this connection.'
            )
          }
          reusableHopProfiles.push(hop)
        }
      }
    }

    const storedSecrets =
      secretLookupId && (effectiveAllowSslKey || effectiveAllowSsh)
        ? await sessionManager.getExtendedSecrets(secretLookupId)
        : {}
    const storedHopSecrets =
      secretLookupId &&
      reusableHopProfiles.length > 0 &&
      typeof sessionManager.getHopSecrets === 'function'
        ? await sessionManager.getHopSecrets(secretLookupId, reusableHopProfiles)
        : {}
    const mergedHopSecrets: Record<string, SshJumpHopSecret> = {}
    for (const hop of testJumpHops) {
      const fromStore = storedHopSecrets[hop.hopId]
      const fromInput = incomingTestHopSecrets?.[hop.hopId]
      const password = fromInput?.password ?? fromStore?.password
      const passphrase = fromInput?.passphrase ?? fromStore?.passphrase
      if (password || passphrase) {
        mergedHopSecrets[hop.hopId] = {
          ...(password ? { password } : {}),
          ...(passphrase ? { passphrase } : {}),
        }
      }
    }
    const allowStoredExtended = Boolean(input.sourceConnectionId)
    const extraSecrets = {
      sslKeyPassphrase:
        input.sslKeyPassphrase ??
        (effectiveAllowSslKey && (allowStoredExtended || normalized.hasSslKeyPassphrase)
          ? storedSecrets.sslKeyPassphrase
          : undefined),
      sshPassphrase:
        input.sshPassphrase ??
        (effectiveAllowSsh && (allowStoredExtended || normalized.hasSshPassphrase)
          ? storedSecrets.sshPassphrase
          : undefined),
      sshPassword:
        input.sshPassword ??
        (effectiveAllowSsh && (allowStoredExtended || normalized.hasSshPassword)
          ? storedSecrets.sshPassword
          : undefined),
      ...(Object.keys(mergedHopSecrets).length > 0 ? { sshJumpHopSecrets: mergedHopSecrets } : {}),
      ...(typeof input.sshRetryToken === 'string' && input.sshRetryToken.trim()
        ? { sshRetryToken: input.sshRetryToken.trim() }
        : {}),
      ...(ctx?.panel?.id ? { panelId: ctx.panel.id } : {}),
    }
    if (secretLookupId && testedRevision !== undefined &&
        sessionManager.getMcpProfileRevision(secretLookupId) !== testedRevision) {
      throw createHostError('conflict', 'Connection changed while preparing the test. Retry the test.')
    }
    const testStartedAt = Date.now()
    try {
      const result = await sessionManager.testConnection(normalized, secret, extraSecrets)
      if (!result.ok) {
        const rawCause = getDriverTestRawError(result)
        const safeMsg =
          typeof result.message === 'string'
            ? appendActionableTlsErrorHint(scrubCredentialsInText(result.message))
            : 'Connection test failed'
        if (!isDiagnosticErrorLogged(rawCause)) {
          logStructuredDiagnosticError(orca, {
            source: 'Connection',
            actionLabel: 'Test failed',
            err: rawCause ?? new Error(safeMsg),
            context: {
              operation: 'connection.test',
              connectionId: normalized.id || undefined,
              connectionName: normalized.name || undefined,
              driver: normalized.driver,
              target: buildConnectionTargetSummary(normalized),
              durationMs: Date.now() - testStartedAt,
            },
          })
        }
        return typeof result.message === 'string'
          ? {
              ...result,
              message: safeMsg,
            }
          : result
      }
      return result
    } catch (err: unknown) {
      const errCode =
        err && typeof err === 'object' && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined
      if (typeof errCode === 'string' && PASSTHROUGH_TEST_HOST_ERROR_CODES.has(errCode)) {
        const cleanedErr = scrubAndEnhanceWorkerError(err)
        if (errCode !== 'cancelled') {
          logStructuredDiagnosticError(orca, {
            source: 'Connection',
            actionLabel: 'Test failed',
            err,
            context: {
              operation: 'connection.test',
              connectionId: normalized.id || undefined,
              connectionName: normalized.name || undefined,
              driver: normalized.driver,
              target: buildConnectionTargetSummary(normalized),
              durationMs: Date.now() - testStartedAt,
            },
          })
        }
        throw cleanedErr
      }
      const tlsFailure =
        err && typeof err === 'object' && 'tlsFailure' in err
          ? sanitizeTlsFailure((err as { tlsFailure?: unknown }).tlsFailure)
          : undefined
      const rawMsg = err instanceof Error ? err.message : String(err)
      const safeMsg = formatActionableWorkerErrorMessage(rawMsg || 'Connection test failed', err)
      logStructuredDiagnosticError(orca, {
        source: 'Connection',
        actionLabel: 'Test failed',
        err,
        context: {
          operation: 'connection.test',
          connectionId: normalized.id || undefined,
          connectionName: normalized.name || undefined,
          driver: normalized.driver,
          target: buildConnectionTargetSummary(normalized),
          durationMs: Date.now() - testStartedAt,
        },
      })
      return {
        ok: false,
        message: safeMsg,
        ...(tlsFailure ? { tlsFailure } : {}),
      }
    }
  })

  registerHandler('connection.credentialStatus', async (input) => {
    const connectionId = typeof input?.connectionId === 'string' ? input.connectionId.trim() : ''
    if (!connectionId || connectionId.startsWith('ws_')) {
      throw createHostError('invalid_params', 'connectionId parameter is required')
    }
    const profile = await sessionManager.findProfile(connectionId)
    if (!profile) {
      throw createHostError('not_found', 'Connection not found')
    }
    const usesToken = profile.driver === 'libsql' || profile.driver === 'd1'
    const required = usesToken ? profile.hasAuthToken === true : profile.hasPassword === true
    if (!required) {
      return { status: 'not_required' as const }
    }
    try {
      const secret = await sessionManager.getSecret(connectionId, profile.driver)
      return { status: secret ? ('present' as const) : ('missing' as const) }
    } catch {
      return { status: 'unavailable' as const }
    }
  })

  if (challengeStore) {
    registerHandler('ssh.hostKey.resolve', async (input) => {
      if (!input || typeof input.challengeId !== 'string' || !input.challengeId.trim()) {
        throw createHostError('invalid_params', 'challengeId parameter is required')
      }
      const res = await challengeStore.resolve({
        challengeId: input.challengeId,
        decision: input.decision,
      })
      try {
        orca.panels?.post?.(
          'ssh.hostKeyResolved',
          sanitizeJsonPayload({
            challengeId: input.challengeId.trim(),
            decision: res.decision,
          })
        )
      } catch {
        // Ignore broadcast failure in minimal hosts
      }
      return {
        ok: res.ok,
        decision: res.decision,
        ...(res.savedPath ? { savedPath: res.savedPath } : {}),
        ...(res.challenge ? { challenge: sanitizeJsonPayload(res.challenge) } : {}),
        ...(res.retryToken ? { retryToken: res.retryToken } : {}),
      }
    })
  }

  registerHandler('connection.parseUri', async (input) => {
    const preferredDriver =
      typeof input?.preferredDriver === 'string' && input.preferredDriver.trim().length > 0
        ? input.preferredDriver.trim()
        : undefined
    const candidateId = typeof input?.candidateId === 'string' ? input.candidateId.trim() : ''
    if (candidateId) {
      const candidate = getDetectedCandidate(candidateId)
      if (!candidate) {
        return {
          ok: false,
          error: 'Detected connection candidate expired. Run Auto-Detect again.',
        }
      }
      const rawTarget = candidate.rawUri ?? candidate.rawUrl ?? ''
      const effectivePreferred = candidate.preferredDriver || preferredDriver
      return parseConnectionUri(
        rawTarget,
        effectivePreferred ? { preferredDriver: effectivePreferred } : undefined
      )
    }
    const rawUri = typeof input?.uri === 'string' ? input.uri : ''
    return parseConnectionUri(rawUri, preferredDriver ? { preferredDriver } : undefined)
  })

  registerHandler('sqlite.scanFolder', async (input) => {
    const stored = await sessionManager.getStoredConnections()
    const rawFolder = input?.folderPath?.trim()
    let items: DiscoveredSqliteFile[] = []
    if (rawFolder) {
      try {
        let targetDir = rawFolder
        try {
          const stat = await fs.promises.stat(rawFolder)
          if (stat.isFile()) {
            targetDir = path.dirname(rawFolder)
          }
        } catch {
          // Keep rawFolder as directory candidate
        }
        items = await scanDirectoryForSqliteFiles(targetDir, stored)
      } catch {
        items = []
      }
    } else {
      items = await discoverWorkspaceSqliteFiles(orca, stored)
    }

    return {
      files: items.map((d) => ({
        name: d.name.replace(/\s*\(Workspace\)$/, ''),
        filePath: d.filePath,
        sizeBytes: d.sizeBytes ?? 0,
        sizeLabel: d.sizeLabel || formatByteSize(d.sizeBytes ?? 0),
      })),
    }
  })

  registerHandler('workspace.detectConnections', async (input) => {
    pruneDetectedCandidates()
    const stored = await sessionManager.getStoredConnections()
    const rawFolder = input?.folderPath?.trim()
    let targetDirs: string[] = []
    let sqliteFilesPromise: Promise<DiscoveredSqliteFile[]>

    if (rawFolder) {
      let targetDir = rawFolder
      try {
        const stat = await fs.promises.stat(rawFolder)
        if (stat.isFile()) {
          targetDir = path.dirname(rawFolder)
        }
      } catch {
        // Keep rawFolder
      }
      targetDirs = [targetDir]
      sqliteFilesPromise = scanDirectoryForSqliteFiles(targetDir, stored, { maxDurationMs: 750 })
    } else {
      targetDirs = await getLocalWorkspaceDirs(orca)
      sqliteFilesPromise = discoverWorkspaceSqliteFiles(orca, stored, { maxDurationMs: 750 })
    }

    const [envConnections, items, dockerComposeConnections] = await Promise.all([
      detectWorkspaceEnvConnections(targetDirs),
      sqliteFilesPromise,
      detectWorkspaceDockerComposeConnections(targetDirs, {
        onlyMatchedWorkspaces: Boolean(rawFolder),
      }),
    ])

    const maskedEnvConnections = envConnections.map((item) => {
      const candidateId = storeDetectedCandidate({
        kind: 'env',
        rawUri: item.uri,
        preferredDriver: item.driver,
      })
      return {
        ...item,
        candidateId,
        uri: maskConnectionUriSecret(item.uri),
      }
    })

    const maskedDockerComposeConnections = dockerComposeConnections.map((item) => {
      const hasPassword = Boolean(item.password)
      const candidateId = storeDetectedCandidate({
        kind: 'docker',
        rawPassword: item.password,
        rawUrl: item.url,
        preferredDriver: item.driver,
      })
      return {
        ...item,
        candidateId,
        password: undefined,
        hasPassword,
        url: item.url ? maskConnectionUriSecret(item.url) : undefined,
      }
    })

    const folderScoped = Boolean(rawFolder)
    const dockerLocality = detectDockerTargetLocality()
    const detectResult = {
      sqliteFiles: items.map((d) => ({
        name: d.name.replace(/\s*\(Workspace\)$/, ''),
        filePath: d.filePath,
        sizeBytes: d.sizeBytes ?? 0,
        sizeLabel: d.sizeLabel || formatByteSize(d.sizeBytes ?? 0),
      })),
      envConnections: maskedEnvConnections,
      dockerComposeConnections: maskedDockerComposeConnections,
      scannedDirs: targetDirs,
      folderScoped,
      dockerIsLocal: dockerLocality.isLocal,
      dockerScopeLabel: dockerLocality.contextLabel,
    }
    return detectResult
  })

  registerHandler('workspace.resolveDetectedCandidate', async (input) => {
    const candidateId = typeof input?.candidateId === 'string' ? input.candidateId.trim() : ''
    if (!candidateId) {
      return { ok: false }
    }
    const candidate = getDetectedCandidate(candidateId)
    if (!candidate) {
      return { ok: false }
    }
    if (candidate.kind === 'env' && candidate.rawUri) {
      const parsed = parseConnectionUri(
        candidate.rawUri,
        candidate.preferredDriver ? { preferredDriver: candidate.preferredDriver } : undefined
      )
      return {
        ok: parsed.ok,
        parsed,
        password: parsed.password,
        authToken: parsed.authToken,
        url: parsed.profile?.url,
      }
    }
    const parsed = candidate.rawUrl
      ? parseConnectionUri(
          candidate.rawUrl,
          candidate.preferredDriver ? { preferredDriver: candidate.preferredDriver } : undefined
        )
      : undefined
    return {
      ok: true,
      parsed,
      password: candidate.rawPassword ?? parsed?.password,
      authToken: parsed?.authToken,
      url: candidate.rawUrl,
    }
  })

  const syncByodConfigsToBackup = async (): Promise<void> => {
    if (!isLiveDesktopHost) return
    try {
      const raw = await orca.storage.get(CUSTOM_DRIVERS_STORAGE_KEY)
      if (Array.isArray(raw)) {
        await writeHostConfigBackupPatch({
          byodConfigs: raw as unknown as PersistedLocalDriverConfig[],
        })
      }
    } catch {
      // Ignore backup write failure
    }
  }

  registerHandler('drivers.list', async () => {
    return { drivers: await driverManager.listDrivers() }
  })

  registerHandler('drivers.inspectLocal', async (input) => {
    if (!input?.driverId || !input?.localPath) {
      throw createHostError('invalid_params', 'driverId and localPath are required')
    }
    try {
      return await driverManager.inspectLocalDriver({
        driverId: input.driverId,
        localPath: input.localPath,
      })
    } catch (err: unknown) {
      throw normalizeOrcaWorkerError(err)
    }
  })

  registerHandler('drivers.configureLocal', async (input) => {
    if (!input?.driverId || !input?.localPath) {
      throw createHostError('invalid_params', 'driverId and localPath are required')
    }
    let item
    try {
      item = await driverManager.configureLocalDriver({
        driverId: input.driverId,
        localPath: input.localPath,
        name: input.name,
        trustedSha256: input.trustedSha256,
      })
    } catch (err: unknown) {
      throw normalizeOrcaWorkerError(err)
    }
    await sessionManager.closeSessionsByDriver(input.driverId)
    await syncByodConfigsToBackup()
    return { ok: true, item }
  })

  registerHandler('drivers.verify', async (input) => {
    if (!input?.driverId) {
      throw createHostError('invalid_params', 'driverId is required')
    }
    try {
      const res = await driverManager.verifyLocalDriver(input.driverId, {
        trustedSha256: input.trustedSha256,
      })
      if (!res.ok || res.sha256Changed) {
        await sessionManager.closeSessionsByDriver(input.driverId)
      }
      await syncByodConfigsToBackup()
      return res
    } catch (err: unknown) {
      throw normalizeOrcaWorkerError(err)
    }
  })

  registerHandler('drivers.removeLocal', async (input) => {
    if (!input?.driverId) {
      throw createHostError('invalid_params', 'driverId is required')
    }
    try {
      const res = await driverManager.removeLocalDriver(input.driverId)
      await sessionManager.closeSessionsByDriver(input.driverId)
      await syncByodConfigsToBackup()
      return res
    } catch (err: unknown) {
      throw normalizeOrcaWorkerError(err)
    }
  })

  registerHandler('drivers.defaultPaths', async () => {
    return getDefaultByodDriverDirs()
  })

  registerHandler('drivers.setupLocal', async (input) => {
    if (!input?.driverId || !input?.localPath) {
      throw createHostError('invalid_params', 'driverId and localPath are required')
    }
    try {
      const setupRes = await scaffoldLocalDriverDirectory({
        driverId: input.driverId,
        localPath: input.localPath,
      })
      const inspect = await driverManager.inspectLocalDriver({
        driverId: input.driverId,
        localPath: setupRes.dirPath,
      })
      let item = undefined
      const realSetupEntry = await fs.promises
        .realpath(setupRes.entryPath)
        .catch(() => setupRes.entryPath)
      const canAutoTrust =
        input.autoTrust !== false &&
        setupRes.wroteCanonicalEntry &&
        inspect.ok &&
        inspect.resolvedEntry === realSetupEntry &&
        inspect.sha256 === setupRes.canonicalSha256
      if (canAutoTrust) {
        try {
          item = await driverManager.configureLocalDriver({
            driverId: input.driverId,
            localPath: setupRes.dirPath,
            trustedSha256: inspect.sha256,
          })
          await sessionManager.closeSessionsByDriver(input.driverId)
          await syncByodConfigsToBackup()
        } catch {
          // Leave pending for manual Trust & Verify until npm package is installed
        }
      }
      return {
        ok: true,
        dirPath: setupRes.dirPath,
        entryPath: setupRes.entryPath,
        wroteCanonicalEntry: setupRes.wroteCanonicalEntry,
        installPackage: setupRes.installPackage,
        inspect,
        item,
      }
    } catch (err: unknown) {
      throw normalizeOrcaWorkerError(err)
    }
  })

  registerHandler('fs.listDir', async (input) => {
    const workspaceDirs = await getLocalWorkspaceDirs(orca).catch(() => [])
    return await listDirectoryForPicker(input || {}, workspaceDirs)
  })

  registerHandler('workspace.listScopes', async () => {
    return await listWorkspaceScopesForUi(orca)
  })

  registerHandler('ui.getSessionSnapshot', async (input) => {
    const surface = input?.surface === 'studio' ? 'studio' : 'panel'
    return await getUiSessionSnapshot(orca, surface, input?.scopeKey)
  })

  registerHandler('ui.saveSessionSnapshot', async (input) => {
    const surface = input?.surface === 'studio' ? 'studio' : 'panel'
    return await saveUiSessionSnapshot(orca, surface, {
      scopeKey: input?.scopeKey,
      viewState: input?.viewState,
      dataCache: input?.dataCache,
    })
  })

  return {
    clearDetectedCandidates: () => {
      detectedCandidates.clear()
    },
  }
}
