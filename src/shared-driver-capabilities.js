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
