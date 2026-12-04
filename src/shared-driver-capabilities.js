// src/shared-driver-capabilities.js
// Pure engine editability capability notices shared by Side Panel and Fullscreen Studio.

/** Engines with full Data Grid, Structure Designer, DML/DDL, Import, and Transaction support. */
export const FULL_EDIT_DRIVERS = new Set([
  'sqlite',
  'postgres',
  'mysql',
  'mariadb',
  'cockroachdb',
  'mssql',
  'oracle',
])

/** Engines whose tables support visual SQL Structure Designer & ALTER TABLE migrations. */
export const STRUCTURE_EDITABLE_DRIVERS = new Set([
  ...FULL_EDIT_DRIVERS,
  'libsql',
  'd1',
  'clickhouse',
])

/** Supported local BYOD adapter driver IDs. */
export const BYOD_DRIVERS = new Set([
  'duckdb',
  'snowflake',
  'bigquery',
  'cassandra',
  'elasticsearch',
  'neo4j',
  'custom',
])

const BUILTIN_DRIVERS = new Set([
  ...FULL_EDIT_DRIVERS,
  'libsql',
  'd1',
  'clickhouse',
  'mongodb',
  'redis',
])

const KNOWN_CAPABILITY_DRIVERS = new Set([...BUILTIN_DRIVERS, ...BYOD_DRIVERS])

const NO_CREATE_OBJECT_DRIVERS = new Set([
  'redis',
  'elasticsearch',
  'neo4j',
  'cassandra',
  'bigquery',
  'custom',
])

const NO_TRUNCATE_DROP_DRIVERS = new Set(['redis', 'elasticsearch', 'neo4j', 'custom'])
const NO_EXPLAIN_DRIVERS = new Set(['cassandra', 'bigquery', 'custom'])
const NO_FORMAT_SQL_DRIVERS = new Set(['redis', 'mongodb', 'neo4j', 'custom'])
const NO_SQL_WRITE_EXPORT_DRIVERS = new Set([
  'redis',
  'mongodb',
  'elasticsearch',
  'neo4j',
  'custom',
])
const NO_SQL_LITERAL_COPY_DRIVERS = new Set(['redis', 'mongodb', 'neo4j', 'custom'])
const NO_TRANSACTION_DRIVERS = new Set([
  'redis',
  'mongodb',
  'clickhouse',
  'd1',
  'libsql',
  'duckdb',
  'snowflake',
  'neo4j',
  'cassandra',
  'bigquery',
  'elasticsearch',
  'custom',
])
const OMIT_SCHEMA_PREFIX_DRIVERS = new Set(['elasticsearch', 'neo4j', 'mongodb', 'redis'])
const READ_ONLY_ENGINE_DRIVERS = new Set(['elasticsearch', 'custom'])

/**
 * Returns base engine capabilities and contextual effective action booleans
 * across all 19 built-in and local BYOD database drivers.
 */
export function getDriverCapabilities(driver, opts = {}) {
  const d = typeof driver === 'string' ? driver.trim().toLowerCase() : ''
  const isKnown = d.length > 0 && KNOWN_CAPABILITY_DRIVERS.has(d)
  const readOnly = Boolean(opts && opts.readOnly)
  const rawKind =
    opts && typeof opts.objectKind === 'string' ? opts.objectKind.trim().toLowerCase() : ''
  const kind = rawKind || 'table'
  const isTable = kind === 'table' || kind === 'collection'
  const isView = kind === 'view' || kind === 'materialized_view'

  const supportsGridEdit = isKnown && BUILTIN_DRIVERS.has(d)
  const supportsStructureEdit = isKnown && STRUCTURE_EDITABLE_DRIVERS.has(d)
  const supportsCreateObject = isKnown && !NO_CREATE_OBJECT_DRIVERS.has(d)
  const supportsImport = isKnown && BUILTIN_DRIVERS.has(d) && d !== 'redis'
  const supportsExportSchemaDdl = isKnown && BUILTIN_DRIVERS.has(d) && d !== 'redis'
  const supportsTruncate = isKnown && !NO_TRUNCATE_DROP_DRIVERS.has(d)
  const supportsDrop = isKnown && !NO_TRUNCATE_DROP_DRIVERS.has(d)
  const supportsWriteConsole = isKnown && !READ_ONLY_ENGINE_DRIVERS.has(d)
  const supportsExplain = isKnown && !NO_EXPLAIN_DRIVERS.has(d)
  const supportsFormatSql = isKnown && !NO_FORMAT_SQL_DRIVERS.has(d)
  const supportsSqlWriteExport = isKnown && !NO_SQL_WRITE_EXPORT_DRIVERS.has(d)
  const supportsSqlLiteralCopy = isKnown && !NO_SQL_LITERAL_COPY_DRIVERS.has(d)
  const supportsTransactions = isKnown && !NO_TRANSACTION_DRIVERS.has(d)
  const omitSchemaPrefix = OMIT_SCHEMA_PREFIX_DRIVERS.has(d)
  const isReadOnlyEngine = READ_ONLY_ENGINE_DRIVERS.has(d)

  return Object.freeze({
    supportsGridEdit,
    supportsStructureEdit,
    supportsCreateObject,
    supportsImport,
    supportsExportSchemaDdl,
    supportsTruncate,
    supportsDrop,
    supportsWriteConsole,
    supportsExplain,
    supportsFormatSql,
    supportsSqlWriteExport,
    supportsSqlLiteralCopy,
    supportsTransactions,
    omitSchemaPrefix,
    isReadOnlyEngine,
    canEditGrid: !readOnly && isTable && supportsGridEdit,
    canEditStructure: !readOnly && isTable && supportsStructureEdit,
    canCreateObject: !readOnly && supportsCreateObject,
    canImport: !readOnly && isTable && supportsImport,
    canExportSchemaDdl: supportsExportSchemaDdl,
    canTruncate: !readOnly && isTable && supportsTruncate,
    canDrop: !readOnly && (isTable || isView) && supportsDrop,
    canGenerateWriteQuery: !readOnly && isTable && supportsWriteConsole,
    canExplain: supportsExplain,
    canFormatSql: supportsFormatSql,
    canUseTransactions: !readOnly && supportsTransactions,
  })
}

/**
 * Returns whether the given driver supports visual SQL Structure Designer edits.
 */
export function isStructureEditableDriver(driver) {
  const key = typeof driver === 'string' ? driver.trim().toLowerCase() : ''
  return key.length > 0 && STRUCTURE_EDITABLE_DRIVERS.has(key)
}

const BYOD_SQL_CONSOLE_ONLY = Object.freeze({
  tone: 'info',
  titleKey: 'shared.driverCap.byodConsoleOnlyTitle',
  detailKey: 'shared.driverCap.byodConsoleOnlyDetail',
  detailParams: Object.freeze({ queryLang: 'SQL' }),
})

const ENGINE_CAPABILITY_MAP = Object.freeze({
  libsql: Object.freeze({
    tone: 'info',
    titleKey: 'shared.driverCap.noManualTxTitle',
    detailKey: 'shared.driverCap.noManualTxDetail',
  }),
  d1: Object.freeze({
    tone: 'info',
    titleKey: 'shared.driverCap.noManualTxTitle',
    detailKey: 'shared.driverCap.noManualTxDetail',
  }),
  clickhouse: Object.freeze({
    tone: 'info',
    titleKey: 'shared.driverCap.partialEditTitle',
    detailKey: 'shared.driverCap.clickhouseDetail',
  }),
  mongodb: Object.freeze({
    tone: 'info',
    titleKey: 'shared.driverCap.mongoTitle',
    detailKey: 'shared.driverCap.mongoDetail',
  }),
  redis: Object.freeze({
    tone: 'warn',
    titleKey: 'shared.driverCap.redisTitle',
    detailKey: 'shared.driverCap.redisDetail',
  }),
  duckdb: BYOD_SQL_CONSOLE_ONLY,
  snowflake: BYOD_SQL_CONSOLE_ONLY,
  bigquery: BYOD_SQL_CONSOLE_ONLY,
  cassandra: Object.freeze({
    tone: 'info',
    titleKey: 'shared.driverCap.byodConsoleOnlyTitle',
    detailKey: 'shared.driverCap.byodConsoleOnlyDetail',
    detailParams: Object.freeze({ queryLang: 'CQL' }),
  }),
  neo4j: Object.freeze({
    tone: 'info',
    titleKey: 'shared.driverCap.byodConsoleOnlyTitle',
    detailKey: 'shared.driverCap.byodConsoleOnlyDetail',
    detailParams: Object.freeze({ queryLang: 'Cypher' }),
  }),
  elasticsearch: Object.freeze({
    tone: 'warn',
    titleKey: 'shared.driverCap.byodReadOnlyTitle',
    detailKey: 'shared.driverCap.byodReadOnlyDetail',
  }),
  custom: Object.freeze({
    tone: 'neutral',
    titleKey: 'shared.driverCap.byodCustomTitle',
    detailKey: 'shared.driverCap.byodCustomDetail',
  }),
})

/**
 * Returns localized capability notice keys for constrained or BYOD engines,
 * or null for full-edit SQL engines.
 */
export function getDriverCapabilityNotice(driver) {
  const key = typeof driver === 'string' ? driver.trim().toLowerCase() : ''
  if (!key || FULL_EDIT_DRIVERS.has(key)) return null
  return ENGINE_CAPABILITY_MAP[key] ?? null
}

const BYOD_CONSOLE_SCHEMA_ENGINES = Object.freeze({
  duckdb: Object.freeze({ engine: 'DuckDB', queryLang: 'SQL' }),
  snowflake: Object.freeze({ engine: 'Snowflake', queryLang: 'SQL' }),
  bigquery: Object.freeze({ engine: 'BigQuery', queryLang: 'SQL' }),
  cassandra: Object.freeze({ engine: 'Cassandra', queryLang: 'CQL' }),
})

/**
 * Returns localized read-only notice metadata for the Schema / Structure section
 * when schema editing is unavailable, or null when Structure Designer is editable.
 */
export function getSchemaReadOnlyNotice({ driver, kind, readOnly } = {}) {
  if (readOnly === true) {
    return Object.freeze({
      tone: 'warn',
      titleKey: 'shared.schemaReadOnly.connReadOnlyTitle',
      detailKey: 'shared.schemaReadOnly.connReadOnlyDetail',
    })
  }

  const normalizedKind = typeof kind === 'string' ? kind.trim().toLowerCase() : ''
  if (normalizedKind === 'materialized_view') {
    return Object.freeze({
      tone: 'info',
      titleKey: 'shared.schemaReadOnly.materializedViewTitle',
      detailKey: 'shared.schemaReadOnly.materializedViewDetail',
    })
  }
  if (normalizedKind === 'view') {
    return Object.freeze({
      tone: 'info',
      titleKey: 'shared.schemaReadOnly.viewTitle',
      detailKey: 'shared.schemaReadOnly.viewDetail',
    })
  }

  const normalizedDriver = typeof driver === 'string' ? driver.trim().toLowerCase() : ''
  if (isStructureEditableDriver(normalizedDriver)) {
    return null
  }

  if (normalizedDriver === 'mongodb') {
    return Object.freeze({
      tone: 'info',
      titleKey: 'shared.schemaReadOnly.mongodbTitle',
      detailKey: 'shared.schemaReadOnly.mongodbDetail',
    })
  }
  if (normalizedDriver === 'redis') {
    return Object.freeze({
      tone: 'warn',
      titleKey: 'shared.schemaReadOnly.redisTitle',
      detailKey: 'shared.schemaReadOnly.redisDetail',
    })
  }
  if (normalizedDriver === 'elasticsearch') {
    return Object.freeze({
      tone: 'warn',
      titleKey: 'shared.schemaReadOnly.elasticsearchTitle',
      detailKey: 'shared.schemaReadOnly.elasticsearchDetail',
    })
  }
  if (normalizedDriver === 'neo4j') {
    return Object.freeze({
      tone: 'info',
      titleKey: 'shared.schemaReadOnly.neo4jTitle',
      detailKey: 'shared.schemaReadOnly.neo4jDetail',
    })
  }

  const byodMeta = BYOD_CONSOLE_SCHEMA_ENGINES[normalizedDriver]
  if (byodMeta) {
    return Object.freeze({
      tone: 'info',
      titleKey: 'shared.schemaReadOnly.byodConsoleTitle',
      detailKey: 'shared.schemaReadOnly.byodConsoleDetail',
      titleParams: Object.freeze({ engine: byodMeta.engine }),
      detailParams: Object.freeze({ queryLang: byodMeta.queryLang }),
    })
  }

  return Object.freeze({
    tone: 'neutral',
    titleKey: 'shared.schemaReadOnly.byodCustomTitle',
    detailKey: 'shared.schemaReadOnly.byodCustomDetail',
  })
}
