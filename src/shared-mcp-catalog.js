// src/shared-mcp-catalog.js
// Pure browser+node ESM helpers for Local MCP tool catalog, profile filtering/grouping, and client config snippets.

export const MCP_TOOL_CATALOG = Object.freeze([
  Object.freeze({
    name: 'list_connections',
    category: 'catalog',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.listConnections',
  }),
  Object.freeze({
    name: 'list_databases',
    category: 'catalog',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.listDatabases',
  }),
  Object.freeze({
    name: 'list_schemas',
    category: 'catalog',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.listSchemas',
  }),
  Object.freeze({
    name: 'list_objects',
    category: 'catalog',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.listObjects',
  }),
  Object.freeze({
    name: 'describe_object',
    category: 'catalog',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.describeObject',
  }),
  Object.freeze({
    name: 'get_table_ddl',
    category: 'catalog',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.getTableDdl',
  }),
  Object.freeze({
    name: 'browse_table',
    category: 'read',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.browseTable',
  }),
  Object.freeze({
    name: 'count_rows',
    category: 'read',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.countRows',
  }),
  Object.freeze({
    name: 'explain_query',
    category: 'read',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.explainQuery',
  }),
  Object.freeze({
    name: 'read_sql',
    category: 'read',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.readSql',
  }),
  Object.freeze({
    name: 'write_sql',
    category: 'write',
    mode: 'write',
    requiresApproval: true,
    descKey: 'shared.mcp.tool.writeSql',
  }),
  Object.freeze({
    name: 'read_nosql',
    category: 'read',
    mode: 'read',
    requiresApproval: false,
    descKey: 'shared.mcp.tool.readNosql',
  }),
  Object.freeze({
    name: 'write_nosql',
    category: 'write',
    mode: 'write',
    requiresApproval: true,
    descKey: 'shared.mcp.tool.writeNosql',
  }),
])

export const MCP_SUPPORTED_ENGINE_LIST = Object.freeze([
  Object.freeze({ id: 'postgres', label: 'PostgreSQL' }),
  Object.freeze({ id: 'cockroachdb', label: 'CockroachDB' }),
  Object.freeze({ id: 'mysql', label: 'MySQL' }),
  Object.freeze({ id: 'mariadb', label: 'MariaDB' }),
  Object.freeze({ id: 'mssql', label: 'SQL Server' }),
  Object.freeze({ id: 'oracle', label: 'Oracle' }),
  Object.freeze({ id: 'clickhouse', label: 'ClickHouse' }),
  Object.freeze({ id: 'sqlite', label: 'SQLite' }),
  Object.freeze({ id: 'libsql', label: 'LibSQL / Turso' }),
  Object.freeze({ id: 'd1', label: 'Cloudflare D1' }),
  Object.freeze({ id: 'mongodb', label: 'MongoDB' }),
  Object.freeze({ id: 'redis', label: 'Redis' }),
])

export const MCP_UNSUPPORTED_ENGINE_LIST = Object.freeze([
  Object.freeze({ id: 'duckdb', label: 'DuckDB' }),
  Object.freeze({ id: 'snowflake', label: 'Snowflake' }),
  Object.freeze({ id: 'bigquery', label: 'BigQuery' }),
  Object.freeze({ id: 'cassandra', label: 'Cassandra' }),
  Object.freeze({ id: 'elasticsearch', label: 'Elasticsearch' }),
  Object.freeze({ id: 'neo4j', label: 'Neo4j' }),
  Object.freeze({ id: 'custom', labelKey: 'panel.mcp.engineCustomAdapter' }),
])

const SUPPORTED_ENGINE_ID_SET = new Set(MCP_SUPPORTED_ENGINE_LIST.map((entry) => entry.id))

const UNSUPPORTED_REASON_HINT_KEYS = Object.freeze({
  workspace_scope: 'panel.mcp.unsupportedWorkspaceHint',
  ssh: 'panel.mcp.unsupportedSshHint',
  options: 'panel.mcp.unsupportedOptionsHint',
  engine: 'panel.mcp.unsupportedEngineHint',
  config: 'panel.mcp.unsupportedEngineConfigHint',
})

// Highlight protocol endpoints, constraints, and timers across localized overview prose.
const MCP_INLINE_TOKEN_RE = /(?:\b(?:127\.0\.0\.1|POST\s+\/mcp|Bearer|Workspace[- ]Scope|Global|SSH|BYOD|HTTPS|ClickHouse|UNC|[Ll]ocalhost|SQL\/NoSQL)\b|1[–-]65535|0[–-]15|\b45\s?(?:giây\b|s\b|秒|초)|\b12(?![0-9A-Za-z.,]))/g

const DEFAULT_GROUP_KEY = '__default__'
const DEFAULT_ENDPOINT_URL = 'http://127.0.0.1:38337/mcp'

/**
 * Filter MCP profile rows by case-insensitive substring match on name, folder, or driver.
 */
export function filterMcpProfiles(profiles, query) {
  if (!Array.isArray(profiles) || profiles.length === 0) return []
  const normalized = typeof query === 'string' ? query.trim().toLowerCase() : ''
  if (!normalized) return profiles.slice()
  return profiles.filter((profile) => {
    if (!profile || typeof profile !== 'object') return false
    const name = typeof profile.name === 'string' ? profile.name.toLowerCase() : ''
    const folder = typeof profile.folder === 'string' ? profile.folder.toLowerCase() : ''
    const driver = typeof profile.driver === 'string' ? profile.driver.toLowerCase() : ''
    return name.includes(normalized) || folder.includes(normalized) || driver.includes(normalized)
  })
}

/**
 * Group MCP profile rows by trimmed folder name, matching Explorer ordering:
 * named folders sorted alphabetically (case-insensitive), followed by ungrouped items.
 * Original profile order is preserved within each group.
 */
export function groupMcpProfilesByFolder(profiles) {
  if (!Array.isArray(profiles) || profiles.length === 0) return []
  const byFolder = new Map()
  const ungrouped = []

  for (const profile of profiles) {
    if (!profile || typeof profile !== 'object') continue
    const folder = typeof profile.folder === 'string' ? profile.folder.trim() : ''
    if (!folder) {
      ungrouped.push(profile)
      continue
    }
    let bucket = byFolder.get(folder)
    if (!bucket) {
      bucket = []
      byFolder.set(folder, bucket)
    }
    bucket.push(profile)
  }

  const folderNames = Array.from(byFolder.keys()).sort((a, b) => {
    const cmp = a.localeCompare(b, undefined, { sensitivity: 'base' })
    return cmp !== 0 ? cmp : a.localeCompare(b)
  })

  const groups = folderNames.map((folder) => ({
    key: folder === DEFAULT_GROUP_KEY || folder.startsWith('folder:') ? `folder:${folder}` : folder,
    folder,
    isDefault: false,
    profiles: byFolder.get(folder),
  }))

  if (ungrouped.length > 0) {
    groups.push({
      key: DEFAULT_GROUP_KEY,
      folder: '',
      isDefault: true,
      profiles: ungrouped,
    })
  }

  return groups
}

/**
 * Build formatted mcpServers JSON client configuration snippet for Datanoa Local MCP.
 */
export function buildMcpClientConfigJson(endpointUrl, token = '') {
  const url = typeof endpointUrl === 'string' && endpointUrl.trim().length > 0
    ? endpointUrl.trim()
    : DEFAULT_ENDPOINT_URL
  const cleanToken = typeof token === 'string' ? token.trim() : ''
  // i18n-ignore: HTTP Authorization Bearer token header format
  const authorization = cleanToken ? `Bearer ${cleanToken}` : 'Bearer <YOUR_MCP_TOKEN>'
  return JSON.stringify(
    {
      mcpServers: {
        datanoa: {
          type: 'http',
          url,
          headers: {
            Authorization: authorization,
          },
        },
      },
    },
    null,
    2
  )
}

/**
 * Return whether a driver ID belongs to the 12 built-in MCP-eligible database engines.
 */
export function isMcpSupportedEngineId(driver) {
  const id = String(driver || '').trim().toLowerCase()
  return SUPPORTED_ENGINE_ID_SET.has(id)
}

/**
 * Resolve the pinpoint i18n hint key explaining why a connection is ineligible for Local MCP.
 */
export function resolveMcpUnsupportedHintKey(profile) {
  const code = typeof profile?.unsupportedReasonCode === 'string'
    ? profile.unsupportedReasonCode.trim()
    : ''
  if (code && Object.hasOwn(UNSUPPORTED_REASON_HINT_KEYS, code)) {
    return UNSUPPORTED_REASON_HINT_KEYS[code]
  }
  return isMcpSupportedEngineId(profile?.driver)
    ? 'panel.mcp.unsupportedConfigHint'
    : 'panel.mcp.unsupportedEngineHint'
}

/**
 * Split localized overview text into safe DOM-renderable plain, lead-label, and inline-token segments.
 */
export function tokenizeMcpHighlightSegments(text) {
  const source = typeof text === 'string' ? text : String(text ?? '')
  if (!source) return []

  const segments = []
  let bodyStart = 0

  // Lead label before ":" / "：" (avoiding URL schemes like https:// and host:port patterns).
  for (let i = 0; i < source.length && i < 72; i += 1) {
    const ch = source[i]
    if (ch !== ':' && ch !== '：') continue
    const next = source[i + 1] || ''
    if (ch === ':' && (next === '/' || /\d/.test(next))) continue
    const before = source.slice(0, i)
    if (/[.\n]/.test(before)) break
    segments.push({ text: source.slice(0, i + 1), kind: 'strong' })
    bodyStart = i + 1
    break
  }

  const remainder = source.slice(bodyStart)
  if (!remainder) return segments

  MCP_INLINE_TOKEN_RE.lastIndex = 0
  let cursor = 0
  let match = MCP_INLINE_TOKEN_RE.exec(remainder)
  while (match) {
    if (match.index > cursor) {
      segments.push({ text: remainder.slice(cursor, match.index), kind: 'plain' })
    }
    segments.push({ text: match[0], kind: 'code' })
    cursor = match.index + match[0].length
    match = MCP_INLINE_TOKEN_RE.exec(remainder)
  }

  if (cursor < remainder.length) {
    segments.push({ text: remainder.slice(cursor), kind: 'plain' })
  }

  return segments
}

const MCP_ACCESS_VALUES = ['blocked', 'readOnly', 'readWrite']
const MCP_MIN_PORT = 1024
const MCP_MAX_PORT = 65535

export function normalizeStatusKind(rawStatus) {
  const value = String(rawStatus || '').trim().toLowerCase()
  if (value === 'listening' || value === 'running' || value === 'active') return 'listening'
  if (value === 'error' || value === 'failed') return 'error'
  return 'off'
}

export function parseValidPort(rawValue) {
  const trimmed = String(rawValue ?? '').trim()
  if (!/^\d+$/.test(trimmed)) return null
  const num = Number(trimmed)
  return Number.isInteger(num) && num >= MCP_MIN_PORT && num <= MCP_MAX_PORT ? num : null
}

export function extractHostPort(endpoint, fallbackPort) {
  const fallback = `127.0.0.1:${fallbackPort}`
  if (!endpoint) return fallback
  try {
    const parsed = new URL(String(endpoint))
    return parsed.host || fallback
  } catch {
    return fallback
  }
}

export function isProfileEligibleForClient(profile) {
  if (!profile || profile.supported === false) return false
  const writable = profile.writable !== false
  const rawAccess = MCP_ACCESS_VALUES.includes(profile.access) ? profile.access : 'blocked'
  const access = !writable && rawAccess === 'readWrite' ? 'readOnly' : rawAccess
  return access !== 'blocked'
}

export function getEligibleClientProfiles(items, searchQuery) {
  const source = searchQuery ? filterMcpProfiles(items, searchQuery) : items
  return source.filter((p) => isProfileEligibleForClient(p))
}
