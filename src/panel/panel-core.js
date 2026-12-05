/**
 * src/panel/panel-core.js
 *
 * Pure, stateless Side Panel helpers shared by src/panel/panel.html and unit/E2E tests:
 * - Engine metadata & dialect capability sets
 * - Dialect-aware SQL lexing, statement splitting, formatting & data export
 * - Visual Table Structure Designer validators & migration SQL generator
 * - Privacy-safe Feedback / Bug Report Markdown & GitHub Issue URL builders
 */

import {
  parseDelimitedClipboard as sharedParseDelimitedClipboard,
  planGridPaste as sharedPlanGridPaste,
  sanitizeDiagnosticErrorText as sharedSanitizeDiagnosticErrorText,
} from '../shared-grid-paste.js'
import {
  FORBIDDEN_SUBQUERY_VERBS,
  KNOWN_SQL_DEFAULT_KEYWORDS,
  analyzeSqliteTriggerReferences as sharedAnalyzeSqliteTriggerReferences,
  buildDialectCountQuery as sharedBuildDialectCountQuery,
  buildDialectQueryTemplate as sharedBuildDialectQueryTemplate,
  buildDialectSelectPreview as sharedBuildDialectSelectPreview,
  buildDialectTableRef as sharedBuildDialectTableRef,
  containsDdlStatement as sharedContainsDdlStatement,
  findStatementAtOffset as sharedFindStatementAtOffset,
  findTopLevelPostgresCastIndex as sharedFindTopLevelPostgresCastIndex,
  formatSql as sharedFormatSql,
  formatSqlLiteral as sharedFormatSqlLiteral,
  formatSqliteDefaultExpression as sharedFormatSqliteDefaultExpression,
  hasBalancedParens as sharedHasBalancedParens,
  isIdentContChar as sharedIsIdentContChar,
  isIdentStartChar as sharedIsIdentStartChar,
  isNumericOrBooleanTypeName as sharedIsNumericOrBooleanTypeName,
  isSqliteNonConstantDefault as sharedIsSqliteNonConstantDefault,
  matchDollarQuoteTag as sharedMatchDollarQuoteTag,
  normalizeDialectDefaultExpression as sharedNormalizeDialectDefaultExpression,
  normalizeSqlDefaultExpression as sharedNormalizeSqlDefaultExpression,
  quoteIdentForDialect as sharedQuoteIdentForDialect,
  scanQuotedSegmentEnd as sharedScanQuotedSegmentEnd,
  splitSqlStatements as sharedSplitSqlStatements,
  stripLeadingSqlComments as sharedStripLeadingSqlComments,
  validateColumnTypeSpec as sharedValidateColumnTypeSpec,
} from '../shared-sql-core.js'
import {
  analyzeDangerousSql,
  maskConnectionUriSecret,
  scrubSensitiveText,
} from '../shared-sql-safety.js'
import { formatRelativeTime as sharedFormatRelativeTime, t } from '../shared-i18n.js'
import { isStructureEditableDriver } from '../shared-driver-capabilities.js'
import { estimateColumnTypeBadgeChars } from '../shared-table-display.js'

export { analyzeDangerousSql, maskConnectionUriSecret }

export const DATANOA_VERSION = '1.4.1'
export const DATANOA_GITHUB_ISSUES_URL = 'https://github.com/Thanhh2615/datanoa/issues/new'

export const ENGINES = [
  { id: 'sqlite', label: 'SQLite', defaultPort: 0, supportsSsl: false, defaultDb: 'main.db', defaultUser: '' },
  { id: 'postgres', label: 'Postgres', defaultPort: 5432, supportsSsl: true, defaultDb: 'postgres', defaultUser: 'postgres' },
  { id: 'mysql', label: 'MySQL', defaultPort: 3306, supportsSsl: true, defaultDb: 'mysql', defaultUser: 'root' },
  { id: 'mariadb', label: 'MariaDB', defaultPort: 3306, supportsSsl: true, defaultDb: 'mysql', defaultUser: 'root' },
  { id: 'cockroachdb', label: 'Cockroach', defaultPort: 26257, supportsSsl: true, defaultDb: 'defaultdb', defaultUser: 'root' },
  { id: 'clickhouse', label: 'ClickHouse', defaultPort: 8123, supportsSsl: true, defaultDb: 'default', defaultUser: 'default' },
  { id: 'redis', label: 'Redis', defaultPort: 6379, supportsSsl: true, defaultDb: '0', defaultUser: '' },
  { id: 'libsql', label: 'LibSQL', defaultPort: 443, supportsSsl: true, defaultDb: 'turso', defaultUser: '' },
  { id: 'd1', label: 'Cloudflare D1', defaultPort: 443, supportsSsl: true, defaultDb: 'main', defaultUser: '', studioOnly: true },
  { id: 'mssql', label: 'SQL Server', defaultPort: 1433, supportsSsl: true, defaultDb: 'master', defaultUser: 'sa' },
  { id: 'oracle', label: 'Oracle', defaultPort: 1521, supportsSsl: true, defaultDb: 'FREEPDB1', defaultUser: 'system' },
  { id: 'mongodb', label: 'MongoDB', defaultPort: 27017, supportsSsl: true, defaultDb: 'admin', defaultUser: 'admin' },
  { id: 'duckdb', label: 'DuckDB', defaultPort: 0, supportsSsl: false, defaultDb: 'analytics.duckdb', defaultUser: '' },
  { id: 'snowflake', label: 'Snowflake', defaultPort: 443, supportsSsl: true, defaultDb: 'SNOWFLAKE_SAMPLE_DATA', defaultUser: 'admin' },
  { id: 'bigquery', label: 'BigQuery', defaultPort: 443, supportsSsl: true, defaultDb: 'default', defaultUser: '' },
  { id: 'cassandra', label: 'Cassandra', defaultPort: 9042, supportsSsl: true, defaultDb: 'system', defaultUser: 'cassandra' },
  { id: 'elasticsearch', label: 'Elasticsearch', defaultPort: 9200, supportsSsl: true, defaultDb: '_all', defaultUser: 'elastic' },
  { id: 'neo4j', label: 'Neo4j', defaultPort: 7687, supportsSsl: true, defaultDb: 'neo4j', defaultUser: 'neo4j' },
  { id: 'custom', label: 'Custom BYOD', defaultPort: 5432, supportsSsl: true, defaultDb: 'default', defaultUser: 'admin' },
]

export const ENGINE_BY_ID = Object.fromEntries(ENGINES.map((e) => [e.id, e]))

export const BACKTICK_DRIVERS = new Set(['mysql', 'mariadb', 'clickhouse', 'bigquery', 'neo4j'])
export const MYSQL_EXEC_DRIVERS = new Set(['mysql', 'mariadb'])
export const BACKSLASH_ESCAPE_DRIVERS = new Set(['mysql', 'mariadb', 'clickhouse'])
export const HASH_COMMENT_DRIVERS = new Set(['mysql', 'mariadb', 'clickhouse'])
export const PANEL_DDL_VERBS = new Set(['CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'RENAME', 'ATTACH', 'DETACH'])

export const PANEL_REFERENTIAL_ACTIONS = [
  'NO ACTION',
  'CASCADE',
  'SET NULL',
  'RESTRICT',
  'SET DEFAULT',
]
export const PANEL_REF_ACTIONS = new Set(PANEL_REFERENTIAL_ACTIONS)
const SAFE_SQLITE_COLLATE_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
const VALID_SQLITE_ON_CONFLICT = new Set(['ROLLBACK', 'ABORT', 'FAIL', 'IGNORE', 'REPLACE'])
const SQLITE_SERVER_FK_CHECK_SQL =
  "SELECT json_extract('{}', '__datanoa_fk_violation__') FROM pragma_foreign_key_check LIMIT 1;"

function sanitizeSqliteCollate(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed || trimmed.toUpperCase() === 'BINARY') return undefined
  return SAFE_SQLITE_COLLATE_RE.test(trimmed) ? trimmed : undefined
}

function sanitizeSqliteOnConflict(raw) {
  const upper = String(raw || '').trim().toUpperCase()
  return VALID_SQLITE_ON_CONFLICT.has(upper) ? upper : undefined
}

export const PANEL_COL_TYPES = [
  'VARCHAR(255)',
  'VARCHAR',
  'TEXT',
  'INTEGER',
  'INT4',
  'BIGINT',
  'INT8',
  'NUMERIC(10,2)',
  'NUMERIC',
  'REAL',
  'BOOLEAN',
  'BOOL',
  'TIMESTAMPTZ',
  'TIMESTAMP',
  'DATETIME',
  'DATE',
  'JSONB',
  'JSON',
  'UUID',
  'BYTEA',
  'BLOB',
]

export const PANEL_TYPE_SUGGESTIONS_BY_DRIVER = {
  sqlite: [
    'INTEGER', 'TEXT', 'REAL', 'BLOB', 'NUMERIC', 'BOOLEAN', 'DATETIME', 'DATE', 'JSON', 'VARCHAR(255)',
  ],
  libsql: [
    'INTEGER', 'TEXT', 'REAL', 'BLOB', 'NUMERIC', 'BOOLEAN', 'DATETIME', 'DATE', 'JSON', 'VARCHAR(255)',
  ],
  d1: [
    'INTEGER', 'TEXT', 'REAL', 'BLOB', 'NUMERIC', 'BOOLEAN', 'DATETIME', 'DATE', 'JSON', 'VARCHAR(255)',
  ],
  postgres: [
    'BIGINT', 'INTEGER', 'INT4', 'INT8', 'TEXT', 'VARCHAR(255)', 'BOOLEAN', 'NUMERIC(10,2)',
    'DOUBLE PRECISION', 'TIMESTAMPTZ', 'TIMESTAMP', 'DATE', 'UUID', 'JSONB', 'JSON', 'BYTEA',
  ],
  cockroachdb: [
    'INT8', 'INT4', 'STRING', 'TEXT', 'VARCHAR(255)', 'BOOL', 'DECIMAL(10,2)',
    'FLOAT8', 'TIMESTAMPTZ', 'TIMESTAMP', 'DATE', 'UUID', 'JSONB', 'BYTES',
  ],
  mysql: [
    'BIGINT', 'INT', 'VARCHAR(255)', 'TEXT', 'TINYINT(1)', 'BOOLEAN', 'DECIMAL(10,2)',
    'DOUBLE', 'DATETIME', 'TIMESTAMP', 'DATE', 'JSON', 'CHAR(36)', 'BLOB',
  ],
  mariadb: [
    'BIGINT', 'INT', 'VARCHAR(255)', 'TEXT', 'TINYINT(1)', 'BOOLEAN', 'DECIMAL(10,2)',
    'DOUBLE', 'DATETIME', 'TIMESTAMP', 'DATE', 'JSON', 'UUID', 'BLOB',
  ],
  clickhouse: [
    'UInt64', 'Int64', 'Int32', 'String', 'LowCardinality(String)', 'Float64',
    'Decimal(10, 2)', 'Bool', 'DateTime', 'DateTime64(3)', 'Date', 'UUID', 'Nullable(String)',
  ],
  mssql: [
    'INT', 'BIGINT', 'SMALLINT', 'TINYINT', 'BIT', 'DECIMAL(18,2)', 'FLOAT',
    'NVARCHAR(255)', 'NVARCHAR(MAX)', 'VARCHAR(255)', 'DATE', 'DATETIME2', 'DATETIMEOFFSET',
    'UNIQUEIDENTIFIER', 'VARBINARY(MAX)', 'JSON',
  ],
  oracle: [
    'NUMBER(10)', 'NUMBER(19)', 'NUMBER(10,2)', 'BINARY_DOUBLE',
    'VARCHAR2(255)', 'NVARCHAR2(255)', 'CLOB', 'DATE', 'TIMESTAMP',
    'TIMESTAMP WITH TIME ZONE', 'RAW(16)', 'BLOB', 'JSON',
  ],
  redis: ['STRING', 'HASH', 'LIST', 'SET', 'ZSET', 'STREAM', 'JSON'],
}

export const KNOWN_SQL_DEFAULTS_RE = KNOWN_SQL_DEFAULT_KEYWORDS
export const FORBIDDEN_DEFAULT_TOKENS_RE = /[;\r\n\0#]|--|\/\*|\*\//
export const FORBIDDEN_SUBQUERY_RE = FORBIDDEN_SUBQUERY_VERBS

// ============================================================================
// Pure Serialization, Color & Formatting Utilities
// ============================================================================

export function sanitizeJson(val, seen = new WeakSet()) {
  if (val === undefined || val === null) return null
  if (typeof val === 'boolean' || typeof val === 'string') return val
  if (typeof val === 'number') return Number.isFinite(val) ? val : null
  if (typeof val === 'bigint') return String(val)
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString()
  if (typeof val === 'function' || typeof val === 'symbol') return null
  if (typeof val === 'object') {
    if (seen.has(val)) return null
    seen.add(val)
    try {
      if (Array.isArray(val)) {
        return val.map((item) => sanitizeJson(item, seen))
      }
      const out = {}
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined && typeof v !== 'function' && typeof v !== 'symbol') {
          out[k] = sanitizeJson(v, seen)
        }
      }
      return out
    } finally {
      seen.delete(val)
    }
  }
  return null
}

export function srgbLin(c) {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export const EXACT_DECIMAL_MAX_EXPONENT = 400
const EXACT_DECIMAL_RE = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/

function normalizeExactDecimal(mantissa, scale) {
  if (mantissa === 0n) return { mantissa: 0n, scale: 0 }
  let m = mantissa
  let s = scale
  while (s > 0 && m % 10n === 0n) {
    m /= 10n
    s--
  }
  return { mantissa: m, scale: s }
}

export function parseExactDecimal(value) {
  if (typeof value === 'bigint') {
    const absStr = value < 0n ? (-value).toString() : value.toString()
    if (absStr.length > EXACT_DECIMAL_MAX_EXPONENT + 1) return null
    return { mantissa: value, scale: 0 }
  }
  let raw
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    raw = value === 0 ? '0' : String(value)
  } else if (typeof value === 'string') {
    raw = value.trim()
    if (!raw) return null
  } else {
    return null
  }
  const m = EXACT_DECIMAL_RE.exec(raw)
  if (!m) return null
  const sign = m[1] === '-' ? -1n : 1n
  const intPart = m[2] ?? ''
  const fracPart = m[3] ?? m[4] ?? ''
  const expStr = m[5]
  let exp = 0
  if (expStr !== undefined) {
    const parsedExp = Number(expStr)
    if (!Number.isSafeInteger(parsedExp) || Math.abs(parsedExp) > EXACT_DECIMAL_MAX_EXPONENT) {
      return null
    }
    exp = parsedExp
  }
  const combined = `${intPart}${fracPart}`
  const trimmedLeading = combined.replace(/^0+/, '')
  if (!trimmedLeading) return { mantissa: 0n, scale: 0 }
  const rawScale = fracPart.length - exp
  if (rawScale < 0) {
    const zerosToAppend = -rawScale
    if (
      zerosToAppend > EXACT_DECIMAL_MAX_EXPONENT ||
      trimmedLeading.length + zerosToAppend > EXACT_DECIMAL_MAX_EXPONENT * 2
    ) {
      return null
    }
    return { mantissa: sign * BigInt(trimmedLeading) * 10n ** BigInt(zerosToAppend), scale: 0 }
  }
  if (rawScale > EXACT_DECIMAL_MAX_EXPONENT * 2) return null
  return normalizeExactDecimal(sign * BigInt(trimmedLeading), rawScale)
}

export function addExactDecimal(a, b) {
  if (a.scale === b.scale) {
    return normalizeExactDecimal(a.mantissa + b.mantissa, a.scale)
  }
  if (a.scale > b.scale) {
    return normalizeExactDecimal(a.mantissa + b.mantissa * 10n ** BigInt(a.scale - b.scale), a.scale)
  }
  return normalizeExactDecimal(a.mantissa * 10n ** BigInt(b.scale - a.scale) + b.mantissa, b.scale)
}

export function compareExactDecimal(a, b) {
  let ma = a.mantissa
  let mb = b.mantissa
  if (a.scale > b.scale) mb *= 10n ** BigInt(a.scale - b.scale)
  else if (b.scale > a.scale) ma *= 10n ** BigInt(b.scale - a.scale)
  if (ma < mb) return -1
  if (ma > mb) return 1
  return 0
}

export function formatExactDecimal(val) {
  const norm = normalizeExactDecimal(val.mantissa, val.scale)
  if (norm.mantissa === 0n) return '0'
  const neg = norm.mantissa < 0n
  const digits = (neg ? -norm.mantissa : norm.mantissa).toString()
  if (norm.scale === 0) return neg ? `-${digits}` : digits
  if (digits.length <= norm.scale) {
    return `${neg ? '-' : ''}0.${'0'.repeat(norm.scale - digits.length)}${digits}`
  }
  const splitIdx = digits.length - norm.scale
  return `${neg ? '-' : ''}${digits.slice(0, splitIdx)}.${digits.slice(splitIdx)}`
}

export function formatExactAverage(sum, count, maxExtraDecimals = 4) {
  if (!Number.isSafeInteger(count) || count <= 0) return '0'
  if (sum.mantissa === 0n) return '0'
  const divisor = BigInt(count)
  const neg = sum.mantissa < 0n
  const absMantissa = neg ? -sum.mantissa : sum.mantissa
  const baseScale = Math.max(sum.scale, maxExtraDecimals)
  const tryAtScale = (targetScale) => {
    const extraScale = targetScale - sum.scale
    const scaledNum = extraScale > 0 ? absMantissa * 10n ** BigInt(extraScale) : absMantissa
    const quotient = scaledNum / divisor
    const remainder = scaledNum % divisor
    const rounded = remainder * 2n >= divisor ? quotient + 1n : quotient
    if (rounded === 0n) return { text: '0', isZero: true }
    return {
      text: formatExactDecimal({ mantissa: neg ? -rounded : rounded, scale: targetScale }),
      isZero: false,
    }
  }
  const first = tryAtScale(baseScale)
  if (!first.isZero) return first.text
  for (const probeScale of [baseScale + 4, baseScale + 8, Math.min(EXACT_DECIMAL_MAX_EXPONENT, baseScale + 16)]) {
    const attempt = tryAtScale(probeScale)
    if (!attempt.isZero) return attempt.text
  }
  const approx = Number(formatExactDecimal(sum)) / count
  return Number.isFinite(approx) && approx !== 0 ? approx.toPrecision(4) : first.text
}

function buildPanelSortKey(v) {
  if (typeof v === 'boolean') return { rank: 0, boolVal: v ? 1 : 0 }
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return { rank: 1, numSubRank: 3 }
    if (v === Number.NEGATIVE_INFINITY) return { rank: 1, numSubRank: 0 }
    if (v === Number.POSITIVE_INFINITY) return { rank: 1, numSubRank: 2 }
    const dec = parseExactDecimal(v)
    if (dec !== null) return { rank: 1, numSubRank: 1, decVal: dec }
  }
  if (typeof v === 'bigint') {
    const dec = parseExactDecimal(v)
    if (dec !== null) return { rank: 1, numSubRank: 1, decVal: dec }
    const s = v.toString()
    return { rank: 2, strLower: s, strRaw: s }
  }
  if (typeof v === 'string') {
    const trimmed = v.trim()
    if (trimmed !== '') {
      const dec = parseExactDecimal(trimmed)
      if (dec !== null) return { rank: 1, numSubRank: 1, decVal: dec }
    }
    return { rank: 2, strLower: v.toLowerCase(), strRaw: v }
  }
  let objStr
  if (v instanceof Date) {
    objStr = Number.isNaN(v.getTime()) ? 'Invalid Date' : v.toISOString()
  } else {
    try {
      objStr = JSON.stringify(v) ?? String(v)
    } catch {
      objStr = String(v)
    }
  }
  return { rank: 3, strLower: objStr.toLowerCase(), strRaw: objStr }
}

export function comparePanelCellValues(va, vb, dir = 1) {
  const factor = dir < 0 ? -1 : 1
  const aNull = va === null || va === undefined
  const bNull = vb === null || vb === undefined
  if (aNull && bNull) return 0
  if (aNull) return 1
  if (bNull) return -1
  if (Object.is(va, vb)) return 0
  const ka = buildPanelSortKey(va)
  const kb = buildPanelSortKey(vb)
  if (ka.rank !== kb.rank) return (ka.rank - kb.rank) * factor
  if (ka.rank === 0) return (ka.boolVal - kb.boolVal) * factor
  if (ka.rank === 1) {
    if (ka.numSubRank !== kb.numSubRank) return (ka.numSubRank - kb.numSubRank) * factor
    if (ka.numSubRank === 1 && ka.decVal && kb.decVal) {
      return compareExactDecimal(ka.decVal, kb.decVal) * factor
    }
    return 0
  }
  if (ka.strLower < kb.strLower) return -1 * factor
  if (ka.strLower > kb.strLower) return 1 * factor
  if (ka.strRaw < kb.strRaw) return -1 * factor
  if (ka.strRaw > kb.strRaw) return 1 * factor
  return 0
}

export function formatAggNum(n) {
  if (typeof n === 'string' && n.trim() !== '') {
    const dec = parseExactDecimal(n)
    if (dec !== null) return formatExactDecimal(dec)
  }
  const num = Number(n)
  if (Number.isNaN(num)) return '0'
  if (!Number.isFinite(num)) return num > 0 ? 'Infinity' : '-Infinity'
  if (num === 0) return '0'
  if (Number.isInteger(num)) return String(num)
  if (Math.abs(num) < 1e-4) {
    return num.toPrecision(4).replace(/\.?0+(?=e|$)/, '')
  }
  return Number(num.toFixed(4)).toString()
}

export function formatRelativeTime(ts, nowMs = Date.now()) {
  const num = Number(ts)
  if (!Number.isFinite(num) || num <= 0) return ''
  const diffSec = Math.max(0, Math.floor((nowMs - num) / 1000))
  if (diffSec < 15) return t('common.justNow')
  return sharedFormatRelativeTime(num, nowMs, 'narrow')
}

export function compactPathLabel(fullPath) {
  const parts = String(fullPath || '').split(/[\\/]/).filter(Boolean)
  if (parts.length <= 4) return String(fullPath || '').replace(/\\/g, '/')
  return `.../${parts.slice(-4).join('/')}`
}

// ============================================================================
// Pure Dialect SQL Lexer, Quoting, Formatter & Data Exporters
// ============================================================================

export function quoteIdent(ident, driver) {
  return sharedQuoteIdentForDialect(String(ident), driver || 'postgres')
}

export function quoteTableRef(tableName, schemaName, driver) {
  return sharedBuildDialectTableRef(driver || 'postgres', schemaName, tableName)
}

export const isIdentStart = sharedIsIdentStartChar
export const isIdentCont = sharedIsIdentContChar
export const matchDollarTag = sharedMatchDollarQuoteTag

export function scanQuotedEnd(sql, start, qChar, allowBackslash) {
  return sharedScanQuotedSegmentEnd(sql, start, qChar, allowBackslash).end
}

export function splitSqlStatements(script, driver) {
  return sharedSplitSqlStatements(String(script ?? ''), driver || 'postgres')
}

export function stripLeadingSqlComments(stmt, driver) {
  return sharedStripLeadingSqlComments(String(stmt ?? ''), driver)
}

export function panelContainsDdlStatement(sql, driver) {
  if (!sql || driver === 'redis') return false
  return sharedContainsDdlStatement(sql, driver)
}

export function findStatementAtCaret(script, offset, driver) {
  return sharedFindStatementAtOffset(script, offset, driver || 'postgres') || String(script || '').trim()
}

export const findStatementAtOffset = findStatementAtCaret

export function formatSqlLiteral(val, driver) {
  return sharedFormatSqlLiteral(val, driver || 'postgres')
}

export function buildPanelExportData({
  columns,
  rows,
  format,
  tableName,
  schema,
  driver,
  primaryKeys,
  sourceRows,
  sanitizeSpreadsheetFormulas = false,
}) {
  const colNames = columns.map((c) => (typeof c === 'string' ? c : c.name))
  if (colNames.length === 0) return ''
  const qTable = quoteTableRef(tableName || 'table_name', schema, driver || 'postgres')
  const readCell = (row, colIdx) => {
    if (Array.isArray(row)) return row[colIdx]
    const key = colNames[colIdx]
    return row && typeof row === 'object' && Object.prototype.hasOwnProperty.call(row, key)
      ? row[key]
      : undefined
  }

  if (format === 'sql-insert') {
    const qCols = colNames.map((c) => quoteIdent(c, driver)).join(', ')
    return rows
      .map(
        (row) =>
          `INSERT INTO ${qTable} (${qCols}) VALUES (${colNames
            .map((_, ci) => formatSqlLiteral(readCell(row, ci), driver))
            .join(', ')});`
      )
      .join('\n')
  }
  if (format === 'sql-update') {
    const hasExplicitPk = Array.isArray(primaryKeys) && primaryKeys.length > 0
    const pkCols = hasExplicitPk ? primaryKeys : [colNames[0]]
    const pkSet = new Set(pkCols)
    const nonPkIndices = colNames.map((c, ci) => (!pkSet.has(c) ? ci : -1)).filter((ci) => ci >= 0)
    const setIndices = nonPkIndices.length > 0 ? nonPkIndices : colNames.map((_, ci) => ci)
    const statements = rows
      .map((row, ri) => {
        const srcRow = Array.isArray(sourceRows) ? sourceRows[ri] : null
        const sets = setIndices
          .map((ci) => `${quoteIdent(colNames[ci], driver)} = ${formatSqlLiteral(readCell(row, ci), driver)}`)
          .join(', ')
        const wheres = pkCols
          .map((pk) => {
            const pkIdx = colNames.indexOf(pk)
            let v
            if (
              srcRow &&
              typeof srcRow === 'object' &&
              !Array.isArray(srcRow) &&
              Object.prototype.hasOwnProperty.call(srcRow, pk)
            ) {
              v = srcRow[pk]
            } else if (pkIdx >= 0) {
              v = readCell(row, pkIdx)
            } else if (
              row &&
              typeof row === 'object' &&
              !Array.isArray(row) &&
              Object.prototype.hasOwnProperty.call(row, pk)
            ) {
              v = row[pk]
            } else {
              v = null
            }
            return v == null
              ? `${quoteIdent(pk, driver)} IS NULL`
              : `${quoteIdent(pk, driver)} = ${formatSqlLiteral(v, driver)}`
          })
          .join(' AND ')
        return String(driver || '').trim().toLowerCase() === 'clickhouse'
          ? `ALTER TABLE ${qTable} UPDATE ${sets} WHERE ${wheres};`
          : `UPDATE ${qTable} SET ${sets} WHERE ${wheres};`
      })
      .join('\n')
    if (!hasExplicitPk) {
      return `-- WARNING: Table has no primary key; matching first column.\n${statements}`
    }
    return statements
  }
  const uniqueKeys = []
  const usedKeys = new Set()
  for (const name of colNames) {
    if (!usedKeys.has(name)) {
      usedKeys.add(name)
      uniqueKeys.push(name)
    } else {
      let n = 2
      while (usedKeys.has(`${name}_${n}`)) n++
      const candidate = `${name}_${n}`
      usedKeys.add(candidate)
      uniqueKeys.push(candidate)
    }
  }
  const projectRow = (row) => {
    const out = {}
    for (let ci = 0; ci < colNames.length; ci++) {
      const key = uniqueKeys[ci]
      const v = readCell(row, ci)
      const val = v === undefined ? null : v
      if (key === '__proto__') {
        Object.defineProperty(out, key, {
          value: val,
          enumerable: true,
          writable: true,
          configurable: true,
        })
      } else {
        out[key] = val
      }
    }
    return out
  }
  if (format === 'json') return JSON.stringify(rows.map(projectRow), null, 2)
  if (format === 'ndjson') return rows.map((r) => JSON.stringify(projectRow(r))).join('\n')
  if (format === 'csv' || format === 'tsv') {
    const delim = format === 'csv' ? ',' : '\t'
    const esc = (rawText) => {
      const text =
        sanitizeSpreadsheetFormulas && /^[\t\r\n ]*[=+\-@]/.test(rawText)
          ? `'${rawText}`
          : rawText
      return text.includes(delim) || text.includes('"') || text.includes('\n') || text.includes('\r')
        ? `"${text.replace(/"/g, '""')}"`
        : text
    }
    const head = colNames.map(esc).join(delim)
    const body = rows.map((row) =>
      colNames
        .map((_, ci) => {
          const v = readCell(row, ci)
          return esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
        })
        .join(delim)
    )
    return [head, ...body].join('\n')
  }
  if (format === 'markdown') {
    const escMd = (text) =>
      text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\\/g, '\\\\')
        .replace(/\|/g, '\\|')
        .replace(/\r\n|\r|\n/g, '<br>')
    const head = `| ${colNames.map(escMd).join(' | ')} |`
    const sep = `| ${colNames.map(() => '---').join(' | ')} |`
    const body = rows.map(
      (row) =>
        `| ${colNames
          .map((_, ci) => {
            const v = readCell(row, ci)
            return escMd(v == null ? 'NULL' : typeof v === 'object' ? JSON.stringify(v) : String(v))
          })
          .join(' | ')} |`
    )
    return [head, sep, ...body].join('\n')
  }
  return ''
}

export const formatExportData = buildPanelExportData

export function formatSelectionAsOutput(
  columns,
  rows,
  coords,
  format,
  includeHeaders,
  tableName,
  schema,
  driver,
  primaryKeys
) {
  if (!coords.length) return ''
  const rowSet = Array.from(new Set(coords.map((p) => p.r))).sort((a, b) => a - b)
  const colSet = Array.from(new Set(coords.map((p) => p.c))).sort((a, b) => a - b)
  const coordKeySet = new Set(coords.map((p) => `${p.r}:${p.c}`))
  const selCols = colSet.map((ci) => columns[ci]).filter(Boolean)
  const colNames = selCols.map((c) => (typeof c === 'string' ? c : c.name))
  const readVal = (r, c) => {
    const row = rows[r]
    if (!row) return null
    if (Array.isArray(row)) return row[c]
    const col = columns[c]
    const colName = typeof col === 'string' ? col : col?.name
    return colName ? row[colName] : null
  }
  if (format === 'sql-in') {
    const vals = []
    const seen = new Set()
    let hasNull = false
    for (const p of coords) {
      if (!columns[p.c]) continue
      const v = readVal(p.r, p.c)
      if (v === null || v === undefined) {
        hasNull = true
        continue
      }
      const lit = formatSqlLiteral(v, driver)
      if (!seen.has(lit)) {
        seen.add(lit)
        vals.push(lit)
      }
    }
    const firstCol = colNames[0] ? quoteIdent(colNames[0], driver) : ''
    if (colNames.length === 1 && firstCol) {
      if (vals.length > 0 && hasNull) return `(${firstCol} IN (${vals.join(', ')}) OR ${firstCol} IS NULL)`
      if (vals.length > 0) return `${firstCol} IN (${vals.join(', ')})`
      return hasNull ? `${firstCol} IS NULL` : ''
    }
    if (vals.length > 0) return `(${vals.join(', ')})`
    return hasNull ? '(NULL)' : ''
  }
  if (format === 'tsv') {
    const escTsv = (text) =>
      text.includes('\t') || text.includes('"') || text.includes('\n') || text.includes('\r')
        ? `"${text.replace(/"/g, '""')}"`
        : text
    const isSinglePlainCell = !includeHeaders && rowSet.length === 1 && colSet.length === 1
    const lines = []
    if (includeHeaders) lines.push(colNames.map(escTsv).join('\t'))
    for (const r of rowSet) {
      const cells = colSet.map((c) => {
        if (!coordKeySet.has(`${r}:${c}`)) return ''
        const v = readVal(r, c)
        if (v === null || v === undefined) return ''
        const str = typeof v === 'object' ? JSON.stringify(v) : String(v)
        return isSinglePlainCell ? str : escTsv(str)
      })
      lines.push(cells.join('\t'))
    }
    return lines.join('\n')
  }
  const projectedRows = rowSet.map((r) =>
    colSet.map((c) => (coordKeySet.has(`${r}:${c}`) ? readVal(r, c) : null))
  )
  const sourceRows = rowSet.map((r) => rows[r])
  return buildPanelExportData({
    columns: selCols,
    rows: projectedRows,
    sourceRows,
    format,
    tableName: tableName || 'table_name',
    schema,
    driver,
    primaryKeys,
  })
}

export function formatPanelSql(sql, driver) {
  const d = typeof driver === 'string' ? driver.trim().toLowerCase() : 'postgres'
  if (d === 'redis' || d === 'mongodb' || d === 'neo4j' || d === 'custom') {
    return String(sql || '')
  }
  return sharedFormatSql(String(sql || ''), d || 'postgres')
}

export const parsePanelDelimitedText = sharedParseDelimitedClipboard
export const parseDelimitedClipboard = parsePanelDelimitedText
export const planPanelGridPaste = sharedPlanGridPaste

export function normalizeCellRange(r1, c1, r2, c2) {
  return {
    r1: Math.min(r1, r2),
    c1: Math.min(c1, c2),
    r2: Math.max(r1, r2),
    c2: Math.max(c1, c2),
  }
}

export function subtractCellFromRange(range, r, c) {
  if (r < range.r1 || r > range.r2 || c < range.c1 || c > range.c2) return [range]
  const out = []
  if (range.r1 <= r - 1) out.push({ r1: range.r1, c1: range.c1, r2: r - 1, c2: range.c2 })
  if (r + 1 <= range.r2) out.push({ r1: r + 1, c1: range.c1, r2: range.r2, c2: range.c2 })
  if (range.c1 <= c - 1) out.push({ r1: r, c1: range.c1, r2: r, c2: c - 1 })
  if (c + 1 <= range.c2) out.push({ r1: r, c1: c + 1, r2: r, c2: range.c2 })
  return out
}

export function subtractRowFromRange(range, r) {
  if (r < range.r1 || r > range.r2) return [range]
  const out = []
  if (range.r1 <= r - 1) out.push({ r1: range.r1, c1: range.c1, r2: r - 1, c2: range.c2 })
  if (r + 1 <= range.r2) out.push({ r1: r + 1, c1: range.c1, r2: range.r2, c2: range.c2 })
  return out
}

export function subtractColFromRange(range, c) {
  if (c < range.c1 || c > range.c2) return [range]
  const out = []
  if (range.c1 <= c - 1) out.push({ r1: range.r1, c1: range.c1, r2: range.r2, c2: c - 1 })
  if (c + 1 <= range.c2) out.push({ r1: range.r1, c1: c + 1, r2: range.r2, c2: range.c2 })
  return out
}

export function isNumericSqlType(colType) {
  return /\b(?:INT|INTEGER|BIGINT|SMALLINT|TINYINT|MEDIUMINT|INT2|INT4|INT8|UINT8|UINT16|UINT32|UINT64|FLOAT4|FLOAT8|REAL|FLOAT|DOUBLE|DECIMAL|NUMERIC|NUMBER|SERIAL|BIGSERIAL|SMALLSERIAL)\b/i.test(
    String(colType || '')
  )
}

export function isBooleanSqlType(colType) {
  return /\b(?:BOOL|BOOLEAN)\b/i.test(String(colType || ''))
}

export function isEmptyAsNullNonTextSqlType(colType) {
  return /\b(?:DATE|TIME|TIMESTAMP|TIMESTAMPTZ|DATETIME|YEAR|UUID|GUID|JSON|JSONB|INET|CIDR|MACADDR|BYTEA|BLOB|BINARY|VARBINARY|INTERVAL)\b/i.test(
    String(colType || '')
  )
}

export function coerceTypedCellInput(typed, originalValue, colType, nullable = true, options = {}) {
  const rawStr = String(typed ?? '')
  const trimmed = rawStr.trim()
  const isNumericCol = typeof originalValue === 'number' || isNumericSqlType(colType)
  const isBoolCol = typeof originalValue === 'boolean' || isBooleanSqlType(colType)
  const isOtherNonTextCol = isEmptyAsNullNonTextSqlType(colType)

  if (trimmed === '' && (isNumericCol || isBoolCol || isOtherNonTextCol)) {
    return null
  }
  if (trimmed.toUpperCase() === 'NULL' && nullable !== false) {
    if (options.allowNullKeyword || isNumericCol || isBoolCol || isOtherNonTextCol) {
      return null
    }
  }
  if (isBoolCol) {
    if (/^true$/i.test(trimmed)) return true
    if (/^false$/i.test(trimmed)) return false
  }
  if (isNumericCol) {
    if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed)
      if (trimmed.includes('.')) {
        const decDigits = trimmed.replace(/^[+-]?0+(?=\d)/, '').replace('.', '')
        if (decDigits.length > 15) return trimmed
        if (Number.isFinite(num)) return num
      } else if (Number.isSafeInteger(num)) {
        return num
      } else {
        return trimmed
      }
    }
  }
  return rawStr
}

export function computeInitialColumnWidths(columns, rows) {
  const sample = rows.slice(0, 25)
  return columns.map((col) => {
    const typeChars = estimateColumnTypeBadgeChars(col.type)
    const headerLen = col.name.length + (col.isPrimaryKey ? 5 : 0) + typeChars + 2
    let maxLen = headerLen
    for (const entry of sample) {
      const val = entry.data[col.name]
      let textLen = 4
      if (val !== null && val !== undefined) {
        const str = typeof val === 'object' ? JSON.stringify(val) : String(val)
        textLen = str.length
      }
      if (textLen > maxLen) maxLen = textLen
    }
    const px = Math.round(Math.min(40, Math.max(7, maxLen)) * 7.4 + 26)
    return Math.max(84, Math.min(280, px))
  })
}

export function computeVirtualRange(scrollTop, viewportH, totalRows, rowHeightPx = 26, overscanRows = 10) {
  if (totalRows <= 0) return { start: 0, end: 0 }
  const effH = viewportH > 0 ? viewportH : 420
  const firstVisible = Math.max(0, Math.floor(Math.max(0, scrollTop - rowHeightPx) / rowHeightPx))
  const visibleCount = Math.max(1, Math.ceil(effH / rowHeightPx) + 1)
  const start = Math.max(0, firstVisible - overscanRows)
  const end = Math.min(totalRows, firstVisible + visibleCount + overscanRows)
  return { start, end }
}

export function buildDdlFallback(details, driver) {
  const qTable = quoteTableRef(details.name, details.schema, driver)
  const cols = Array.isArray(details.columns) ? details.columns : []
  const pks =
    details.primaryKey?.length > 0
      ? details.primaryKey
      : cols.filter((c) => c.isPrimaryKey).map((c) => c.name)
  const lines = cols.map((c) => {
    const t = (c.nativeType || c.type || 'TEXT').trim()
    const parts = [quoteIdent(c.name, driver), t]
    if (!c.nullable) parts.push('NOT NULL')
    if (c.defaultValue !== null && c.defaultValue !== undefined && c.defaultValue !== '') {
      let defStr = String(c.defaultValue).trim()
      if (defStr && (driver === 'sqlite' || driver === 'libsql' || driver === 'd1')) {
        try {
          defStr = sharedFormatSqliteDefaultExpression(defStr)
        } catch {
          // Keep raw introspected expression if fallback DDL contains non-standard tokens
        }
      }
      if (defStr) parts.push(`DEFAULT ${defStr}`)
    }
    return `  ${parts.join(' ')}`
  })
  if (pks.length > 0) {
    lines.push(`  PRIMARY KEY (${pks.map((p) => quoteIdent(p, driver)).join(', ')})`)
  }
  for (const fk of details.foreignKeys || []) {
    lines.push(
      `  FOREIGN KEY (${quoteIdent(fk.column, driver)}) REFERENCES ${quoteIdent(fk.referencedTable, driver)} (${quoteIdent(fk.referencedColumn, driver)})`
    )
  }
  return lines.length > 0 ? `CREATE TABLE ${qTable} (\n${lines.join(',\n')}\n);` : `CREATE TABLE ${qTable} ();`
}

export function skipSqlToken(str, i) {
  const ch = str[i]
  const next = str[i + 1]
  if (ch === '-' && next === '-') {
    let j = i + 2
    while (j < str.length && str[j] !== '\n') j++
    return j
  }
  if (ch === '/' && next === '*') {
    const end = str.indexOf('*/', i + 2)
    return end >= 0 ? end + 2 : str.length
  }
  if (ch === "'" || ch === '"' || ch === '`') {
    let j = i + 1
    while (j < str.length) {
      if (ch === "'" && str[j] === '\\') { j += 2; continue }
      if (str[j] === ch) {
        if (str[j + 1] === ch) { j += 2; continue }
        return j + 1
      }
      j++
    }
    return str.length
  }
  return -1
}

export function formatDdlForDisplay(ddl) {
  const raw = String(ddl || '').trim()
  if (!raw || !/^\s*CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\b/i.test(raw)) return raw

  let openIdx = -1
  let closeIdx = -1
  let depth = 0
  for (let i = 0; i < raw.length;) {
    const skipped = skipSqlToken(raw, i)
    if (skipped > i) { i = skipped; continue }
    const ch = raw[i]
    if (ch === '(') {
      if (depth === 0 && openIdx < 0) openIdx = i
      depth++
    } else if (ch === ')' && openIdx >= 0) {
      depth--
      if (depth === 0) { closeIdx = i; break }
    }
    i++
  }
  if (openIdx < 0 || closeIdx <= openIdx) return raw

  const inside = raw.slice(openIdx + 1, closeIdx)
  if (inside.includes('\n') && !inside.split('\n').some((l) => l.length > 120)) return raw

  const parts = []
  let segStart = 0
  depth = 0
  for (let i = 0; i < inside.length;) {
    const skipped = skipSqlToken(inside, i)
    if (skipped > i) { i = skipped; continue }
    const ch = inside[i]
    if (ch === '(') depth++
    else if (ch === ')' && depth > 0) depth--
    else if (ch === ',' && depth === 0) {
      const item = inside.slice(segStart, i).trim()
      if (item) parts.push(item)
      segStart = i + 1
    }
    i++
  }
  const tail = inside.slice(segStart).trim()
  if (tail) parts.push(tail)
  if (parts.length === 0) return raw

  const prefix = raw.slice(0, openIdx + 1).trimEnd()
  const suffix = raw.slice(closeIdx).trimStart()
  return `${prefix}\n  ${parts.join(',\n  ')}\n${suffix}`
}

export function buildCreateTableSql(tableName, cols, driver, schema) {
  if (driver === 'redis' || driver === 'mongodb') {
    throw new Error(t('panel.core.errCreateUnsupported', { driver }))
  }
  const cleanName = String(tableName || '').trim()
  if (!cleanName) throw new Error(t('panel.core.errTableRequired'))
  if (FORBIDDEN_DEFAULT_TOKENS_RE.test(cleanName)) throw new Error(t('panel.core.errTableInvalidChars'))
  if (!Array.isArray(cols) || cols.length === 0) throw new Error(t('panel.core.errMinOneCol'))
  const seen = new Set()
  const pkCols = []
  const colLines = []
  for (const col of cols) {
    const cn = String(col.name || '').trim()
    if (!cn) throw new Error(t('panel.core.errColEmpty'))
    if (FORBIDDEN_DEFAULT_TOKENS_RE.test(cn)) throw new Error(t('panel.core.errColInvalidChars', { col: cn }))
    const key = cn.toLowerCase()
    if (seen.has(key)) throw new Error(t('panel.core.errColDuplicate', { col: cn }))
    seen.add(key)
    const ct = validatePanelTypeSpec(col.dataType)
    if (col.isPrimaryKey) pkCols.push(cn)
    let line = `${quoteIdent(cn, driver)} ${ct}`
    const defVal = String(col.defaultValue || '').trim()
    const normalizedCreateDef = defVal ? normalizePanelDefaultExpr(defVal, ct, driver) : ''
    const defClause = normalizedCreateDef ? ` DEFAULT ${normalizedCreateDef}` : ''
    if (driver === 'oracle') {
      if (defClause) line += defClause
      if (!col.nullable && !col.isPrimaryKey) line += ' NOT NULL'
    } else {
      if (!col.nullable && !col.isPrimaryKey) line += ' NOT NULL'
      if (defClause) line += defClause
    }
    colLines.push(line)
  }
  if (driver !== 'clickhouse') {
    if (pkCols.length === 1) {
      const idx = cols.findIndex((c) => c.isPrimaryKey)
      if (idx >= 0) colLines[idx] += ' PRIMARY KEY'
    } else if (pkCols.length > 1) {
      colLines.push(`PRIMARY KEY (${pkCols.map((p) => quoteIdent(p, driver)).join(', ')})`)
    }
  }
  const qTable = quoteTableRef(cleanName, schema, driver)
  if (driver === 'clickhouse') {
    const orderBy = pkCols.length > 0 ? `(${pkCols.map((p) => quoteIdent(p, driver)).join(', ')})` : 'tuple()'
    return `CREATE TABLE ${qTable} (\n  ${colLines.join(',\n  ')}\n) ENGINE = MergeTree()\nORDER BY ${orderBy};`
  }
  return `CREATE TABLE ${qTable} (\n  ${colLines.join(',\n  ')}\n);`
}

export function buildCreateObjectCommand(tableName, cols, driver, schema) {
  if (driver === 'mongodb') {
    const cleanName = String(tableName || '').trim()
    if (!cleanName) throw new Error(t('panel.core.errCollectionRequired'))
    if (FORBIDDEN_DEFAULT_TOKENS_RE.test(cleanName)) throw new Error(t('panel.core.errCollectionInvalidChars'))
    return `db.createCollection(${JSON.stringify(cleanName)});`
  }
  return buildCreateTableSql(tableName, cols, driver, schema)
}

export function buildTruncateOrDropSql(action, obj, driver) {
  if (driver === 'mongodb') {
    const cleanName = String(obj?.name || '').trim()
    if (!cleanName) throw new Error(t('panel.core.errCollectionRequired'))
    const colCall = `db.getCollection(${JSON.stringify(cleanName)})`
    return action === 'truncate' ? `${colCall}.deleteMany({});` : `${colCall}.drop();`
  }
  const qTable = quoteTableRef(obj.name, obj.schema, driver)
  if (action === 'truncate') {
    if (driver === 'sqlite' || driver === 'libsql' || driver === 'd1') {
      return `DELETE FROM ${qTable};`
    }
    return `TRUNCATE TABLE ${qTable};`
  }
  return obj.kind === 'view' ? `DROP VIEW ${qTable};` : `DROP TABLE ${qTable};`
}

// ============================================================================
// Pure Visual Structure Designer Validators & Migration SQL Builders
// ============================================================================

export const findPanelTopLevelCastIdx = sharedFindTopLevelPostgresCastIndex
export const panelHasBalancedParens = sharedHasBalancedParens
export const isPanelNumericOrBoolType = sharedIsNumericOrBooleanTypeName
export const validatePanelTypeSpec = sharedValidateColumnTypeSpec
export function normalizePanelDefaultExpr(rawDefault, dataType = 'TEXT', driver) {
  return driver
    ? sharedNormalizeDialectDefaultExpression(rawDefault, dataType, driver)
    : sharedNormalizeSqlDefaultExpression(rawDefault, dataType)
}

export function createPanelStructDraft(details) {
  const columns = (details.columns || []).map((c, idx) => {
    const defVal = c.defaultValue !== undefined && c.defaultValue !== null ? String(c.defaultValue) : ''
    const cleanCollate = sanitizeSqliteCollate(c.collate)
    return {
      id: `pcol_${idx}_${c.name}`,
      originalName: c.name,
      name: c.name,
      dataType: c.nativeType || c.type || 'TEXT',
      nullable: c.nullable !== false,
      defaultValue: defVal,
      isPrimaryKey: Boolean(c.isPrimaryKey),
      isAutoIncrement: Boolean(c.isAutoIncrement),
      isGenerated: Boolean(c.isGenerated),
      ...(c.generatedExpression !== undefined ? { generatedExpression: String(c.generatedExpression) } : {}),
      ...(c.generatedStorage === 'STORED' || c.generatedStorage === 'VIRTUAL'
        ? { generatedStorage: c.generatedStorage }
        : {}),
      ...(cleanCollate ? { collate: cleanCollate } : {}),
      status: 'existing',
      originalDataType: c.nativeType || c.type || 'TEXT',
      originalNullable: c.nullable !== false,
      originalDefaultValue: defVal,
      originalIsPrimaryKey: Boolean(c.isPrimaryKey),
    }
  })
  const colIdByName = new Map(columns.map((c) => [c.name, c.id]))
  return {
    originalTableName: details.name,
    tableName: details.name,
    schema: details.schema,
    columns,
    indexes: (details.indexes || []).map((idxInfo, idx) => {
      const rawSpecs =
        Array.isArray(idxInfo.columnSpecs) && idxInfo.columnSpecs.length > 0
          ? idxInfo.columnSpecs
          : (idxInfo.columns || []).map((cn) => ({ name: cn }))
      const columnSpecs = rawSpecs
        .filter((s) => s && typeof s.name === 'string' && s.name.trim())
        .map((s) => {
          const nm = s.name.trim()
          const spCollate = sanitizeSqliteCollate(s.collate)
          return {
            name: nm,
            colId: colIdByName.get(nm) || null,
            ...(spCollate ? { collate: spCollate } : {}),
            ...(s.desc ? { desc: true } : {}),
          }
        })
      const onConflict = sanitizeSqliteOnConflict(idxInfo.onConflict)
      return {
        id: `pidx_${idx}_${idxInfo.name}`,
        originalName: idxInfo.name,
        name: idxInfo.name,
        columns: [...(idxInfo.columns || [])],
        columnRefs: (idxInfo.columns || []).map((cn) => ({
          colId: colIdByName.get(cn) || null,
          fallbackName: cn,
        })),
        columnSpecs,
        ...(onConflict ? { onConflict } : {}),
        ...(idxInfo.whereClause !== undefined ? { whereClause: String(idxInfo.whereClause) } : {}),
        ...(idxInfo.partial !== undefined ? { partial: Boolean(idxInfo.partial) } : {}),
        ...(idxInfo.isExpression !== undefined ? { isExpression: Boolean(idxInfo.isExpression) } : {}),
        unique: Boolean(idxInfo.isUnique ?? idxInfo.unique),
        isPrimary: Boolean(idxInfo.isPrimary),
        origin: idxInfo.origin,
        status: 'existing',
      }
    }),
    foreignKeys: (details.foreignKeys || []).map((fk, idx) => ({
      id: `pfk_${idx}_${fk.column}_${fk.referencedTable || fk.foreignTable || ''}`,
      constraintName: fk.constraintName || `fk_${details.name}_${fk.column}`,
      columnId: colIdByName.get(fk.column) || null,
      column: fk.column,
      foreignTable: fk.referencedTable || fk.foreignTable || '',
      foreignColumn: fk.referencedColumn || fk.foreignColumn || 'id',
      onDelete: (fk.onDelete || 'NO ACTION').toUpperCase(),
      onUpdate: (fk.onUpdate || 'NO ACTION').toUpperCase(),
      status: 'existing',
    })),
    triggers: Array.isArray(details.triggers)
      ? details.triggers
          .filter((t) => t && typeof t.sql === 'string' && t.sql.trim())
          .map((t) => ({ name: String(t.name || '').trim(), sql: String(t.sql).trim() }))
      : [],
    inboundForeignKeys: Array.isArray(details.inboundForeignKeys)
      ? details.inboundForeignKeys
          .filter((fk) => fk && typeof fk.fromTable === 'string' && fk.fromTable.trim())
          .map((fk) => ({
            fromTable: String(fk.fromTable).trim(),
            fromColumn: String(fk.fromColumn || '').trim(),
            toColumn: String(fk.toColumn || '').trim(),
            ...(fk.onDelete ? { onDelete: String(fk.onDelete).trim().toUpperCase() } : {}),
            ...(fk.onUpdate ? { onUpdate: String(fk.onUpdate).trim().toUpperCase() } : {}),
          }))
      : [],
    checkConstraints: Array.isArray(details.checkConstraints)
      ? details.checkConstraints.map((c) => String(c || '').trim()).filter(Boolean)
      : [],
    strict: Boolean(details.strict),
    withoutRowid: Boolean(details.withoutRowid),
  }
}

export const createPanelMigrationDraft = createPanelStructDraft

export function getIndexColNames(draft, idx) {
  if (!draft || !idx) return []
  if (Array.isArray(idx.columnRefs)) {
    const colById = new Map(draft.columns.map((c) => [c.id, c]))
    const names = []
    for (const ref of idx.columnRefs) {
      if (ref.colId) {
        const c = colById.get(ref.colId)
        if (c) {
          const nm = String(c.status === 'deleted' ? c.originalName || c.name : c.name || '').trim()
          if (nm) names.push(nm)
        }
      } else if (ref.fallbackName) {
        names.push(ref.fallbackName)
      }
    }
    return names
  }
  return (idx.columns || []).filter(Boolean)
}

export function getActiveIndexColNames(draft, idx) {
  if (!draft || !idx) return []
  const activeCols = (draft.columns || []).filter((c) => c.status !== 'deleted')
  const renameMap = new Map()
  const activeByLower = new Map()
  for (const c of activeCols) {
    const cur = String(c.name || '').trim()
    if (!cur) continue
    activeByLower.set(cur.toLowerCase(), cur)
    if (c.originalName) {
      renameMap.set(String(c.originalName).trim().toLowerCase(), cur)
    }
    renameMap.set(cur.toLowerCase(), cur)
  }
  if (Array.isArray(idx.columnRefs)) {
    const activeColById = new Map(activeCols.map((c) => [c.id, c]))
    const names = []
    for (const ref of idx.columnRefs) {
      if (ref.colId) {
        const c = activeColById.get(ref.colId)
        const nm = c ? String(c.name || '').trim() : ''
        if (nm) names.push(nm)
      } else if (ref.fallbackName) {
        const mapped =
          renameMap.get(String(ref.fallbackName).trim().toLowerCase()) ||
          activeByLower.get(String(ref.fallbackName).trim().toLowerCase())
        if (mapped) names.push(mapped)
      }
    }
    return names
  }
  const out = []
  for (const rawCol of idx.columns || []) {
    const key = String(rawCol || '').trim().toLowerCase()
    const mapped = renameMap.get(key) || activeByLower.get(key)
    if (mapped) out.push(mapped)
  }
  return out
}

function tokenizeSqlTriggerHeader(sql) {
  const tokens = []
  const len = sql.length
  let i = 0
  while (i < len) {
    const ch = sql[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (ch === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i + 2)
      i = nl === -1 ? len : nl + 1
      continue
    }
    if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2)
      i = end === -1 ? len : end + 2
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const start = i
      const q = ch
      i++
      let unquoted = ''
      while (i < len) {
        if (sql[i] === q) {
          if (sql[i + 1] === q) {
            unquoted += q
            i += 2
            continue
          }
          i++
          break
        }
        unquoted += sql[i]
        i++
      }
      tokens.push({
        kind: q === "'" ? 'string' : 'ident',
        text: sql.slice(start, i),
        unquoted,
        start,
        end: i,
      })
      continue
    }
    if (ch === '[') {
      const start = i
      i++
      let unquoted = ''
      while (i < len) {
        if (sql[i] === ']') {
          if (sql[i + 1] === ']') {
            unquoted += ']'
            i += 2
            continue
          }
          i++
          break
        }
        unquoted += sql[i]
        i++
      }
      tokens.push({ kind: 'ident', text: sql.slice(start, i), unquoted, start, end: i })
      continue
    }
    if (isIdentStart(sql.charCodeAt(i))) {
      const start = i
      i++
      while (i < len && isIdentCont(sql.charCodeAt(i))) i++
      const text = sql.slice(start, i)
      if (text.toUpperCase() === 'BEGIN') break
      tokens.push({ kind: 'word', text, unquoted: text, start, end: i })
      continue
    }
    tokens.push({ kind: 'punct', text: ch, unquoted: ch, start: i, end: i + 1 })
    i++
  }
  return tokens
}

function rewriteSqliteTriggerTableTarget(rawSql, origTable, finalTable, driver) {
  const sql = String(rawSql || '').trim().replace(/;+\s*$/, '')
  if (!sql) return ''
  if (origTable && finalTable && origTable !== finalTable) {
    const tokens = tokenizeSqlTriggerHeader(sql)
    const origLower = origTable.toLowerCase()
    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx]
      if (tok.kind !== 'word' || tok.unquoted.toUpperCase() !== 'ON') continue
      const next = tokens[idx + 1]
      if (!next || (next.kind !== 'word' && next.kind !== 'ident')) continue
      let targetTok = next
      let afterIdx = idx + 2
      if (tokens[idx + 2]?.text === '.' && (tokens[idx + 3]?.kind === 'word' || tokens[idx + 3]?.kind === 'ident')) {
        targetTok = tokens[idx + 3]
        afterIdx = idx + 4
      }
      const afterTok = tokens[afterIdx]
      const validFollow =
        !afterTok ||
        (afterTok.kind === 'word' && /^(?:FOR|WHEN|BEGIN)$/i.test(afterTok.unquoted))
      if (validFollow && targetTok.unquoted.toLowerCase() === origLower) {
        const rewritten = `${sql.slice(0, targetTok.start)}${quoteIdent(finalTable, driver)}${sql.slice(targetTok.end)}`
        return `${rewritten};`
      }
    }
  }
  return `${sql};`
}

export function getFkColName(draft, fk) {
  if (!draft || !fk) return ''
  if (fk.columnId) {
    const c = draft.columns.find((col) => col.id === fk.columnId)
    if (c) return String(c.status === 'deleted' ? c.originalName || c.name : c.name || '').trim()
  }
  return String(fk.column || '').trim()
}

function arePanelDefaultsEquivalent(origDef, curDef, curType, driver) {
  const cleanOrig = String(origDef || '').trim()
  const cleanCur = String(curDef || '').trim()
  if (cleanOrig === cleanCur) return true
  if (!cleanCur) return false
  try {
    const normCur = normalizePanelDefaultExpr(cleanCur, curType, driver)
    if (normCur === cleanOrig) return true
    if (cleanOrig) {
      return normCur === normalizePanelDefaultExpr(cleanOrig, curType, driver)
    }
  } catch {}
  return false
}

export function isPanelColDirty(col, driver) {
  if (col.status !== 'existing') return true
  const origType = (col.originalDataType || 'TEXT').trim().toUpperCase()
  const curType = (col.dataType || 'TEXT').trim().toUpperCase()
  const origDef = (col.originalDefaultValue || '').trim()
  const curDef = (col.defaultValue || '').trim()
  const defEq = arePanelDefaultsEquivalent(origDef, curDef, curType, driver)
  return (
    col.name.trim() !== (col.originalName || '').trim() ||
    origType !== curType ||
    Boolean(col.nullable) !== Boolean(col.originalNullable) ||
    Boolean(col.isPrimaryKey) !== Boolean(col.originalIsPrimaryKey) ||
    !defEq
  )
}

export function countPanelStructChanges(draft, driver) {
  if (!draft) return 0
  let count = 0
  if (draft.tableName.trim() && draft.tableName.trim() !== draft.originalTableName.trim()) {
    count++
  }
  for (const c of draft.columns) {
    if (c.status === 'existing') {
      const origDef = String(c.originalDefaultValue || '').trim()
      const curDef = String(c.defaultValue || '').trim()
      const origType = String(c.originalDataType || 'TEXT').trim().toUpperCase()
      const curType = String(c.dataType || 'TEXT').trim().toUpperCase()
      const isUntouchedExistingDef = curDef === origDef && curType === origType
      const defEq = arePanelDefaultsEquivalent(origDef, curDef, curType, driver)
      let isDirty = false
      try {
        const origSpec = validatePanelTypeSpec(c.originalDataType || 'TEXT').toUpperCase()
        const curSpec = validatePanelTypeSpec(c.dataType).toUpperCase()
        isDirty =
          c.name.trim() !== (c.originalName || '').trim() ||
          origSpec !== curSpec ||
          Boolean(c.nullable) !== Boolean(c.originalNullable) ||
          Boolean(c.isPrimaryKey) !== Boolean(c.originalIsPrimaryKey) ||
          (!isUntouchedExistingDef && !defEq)
      } catch {
        isDirty = true
      }
      if (isDirty) count++
    } else if (c.status === 'new' || c.status === 'deleted') {
      count++
    }
  }
  for (const idx of draft.indexes) {
    if (idx.status === 'new' || idx.status === 'deleted') count++
  }
  for (const fk of draft.foreignKeys) {
    if (fk.status === 'new' || fk.status === 'deleted') count++
  }
  return count
}

function isDeclaredSqliteUniqueIndex(idx) {
  return Boolean(
    idx &&
      !idx.isPrimary &&
      (idx.origin === 'u' || (idx.unique && /^sqlite_autoindex_/i.test(String(idx.name || ''))))
  )
}

function resolvePanelIndexColumnSpecs(draft, idx) {
  if (!draft || !idx) return { activeSpecs: [], originalCount: 0, missingCols: [] }
  const activeCols = (draft.columns || []).filter((c) => c.status !== 'deleted')
  const activeColById = new Map(activeCols.map((c) => [c.id, c]))
  const allColById = new Map((draft.columns || []).map((c) => [c.id, c]))
  const renameMap = new Map()
  const activeByLower = new Map()
  const droppedLowerSet = new Set()
  for (const c of draft.columns || []) {
    if (c.status === 'deleted') {
      const droppedName = String(c.originalName || c.name || '').trim()
      if (droppedName) droppedLowerSet.add(droppedName.toLowerCase())
      continue
    }
    const cur = String(c.name || '').trim()
    if (!cur) continue
    activeByLower.set(cur.toLowerCase(), cur)
    if (c.originalName) {
      renameMap.set(String(c.originalName).trim().toLowerCase(), cur)
    }
    renameMap.set(cur.toLowerCase(), cur)
  }

  const rawEntries =
    Array.isArray(idx.columnSpecs) && idx.columnSpecs.length > 0
      ? idx.columnSpecs.map((s) => ({
          name: String(s?.name || '').trim(),
          colId: s?.colId || null,
          collate: sanitizeSqliteCollate(s?.collate),
          desc: Boolean(s?.desc),
        }))
      : Array.isArray(idx.columnRefs) && idx.columnRefs.length > 0
        ? idx.columnRefs.map((ref) => ({
            name: String(ref?.fallbackName || '').trim(),
            colId: ref?.colId || null,
            collate: undefined,
            desc: false,
          }))
        : (idx.columns || []).map((cn) => ({
            name: String(cn || '').trim(),
            colId: null,
            collate: undefined,
            desc: false,
          }))

  const activeSpecs = []
  const missingCols = []
  let originalCount = 0
  for (const entry of rawEntries) {
    if (!entry.name && !entry.colId) continue
    originalCount++
    let resolvedName = null
    if (entry.colId) {
      const activeC = activeColById.get(entry.colId)
      if (activeC && String(activeC.name || '').trim()) {
        resolvedName = String(activeC.name).trim()
      } else {
        const origC = allColById.get(entry.colId)
        missingCols.push(String(origC?.originalName || origC?.name || entry.name || '(column)').trim())
      }
    } else {
      const key = entry.name.toLowerCase()
      const mapped = renameMap.get(key) || activeByLower.get(key)
      if (mapped) {
        resolvedName = mapped
      } else if (droppedLowerSet.has(key) || entry.name) {
        missingCols.push(entry.name)
      }
    }
    if (resolvedName) {
      activeSpecs.push({
        name: resolvedName,
        ...(entry.collate ? { collate: entry.collate } : {}),
        ...(entry.desc ? { desc: true } : {}),
      })
    }
  }
  return { activeSpecs, originalCount, missingCols }
}

function formatPanelIndexColSpec(spec, driver) {
  let out = quoteIdent(spec.name, driver)
  const colCollate = sanitizeSqliteCollate(spec.collate)
  if (colCollate) out += ` COLLATE ${colCollate}`
  if (spec.desc) out += ' DESC'
  return out
}

function findPanelReferencedSqliteColumns(exprSql, candidateCols) {
  if (!exprSql || !candidateCols || candidateCols.size === 0) return []
  const found = []
  const seen = new Set()
  const record = (rawIdent) => {
    const key = String(rawIdent || '').trim().toLowerCase()
    const canonical = candidateCols.get(key)
    if (canonical && !seen.has(key)) {
      seen.add(key)
      found.push(canonical)
    }
  }
  const len = exprSql.length
  let i = 0
  while (i < len) {
    const ch = exprSql[i]
    if (ch === '-' && i + 1 < len && exprSql[i + 1] === '-') {
      const nl = exprSql.indexOf('\n', i + 2)
      i = nl >= 0 ? nl + 1 : len
      continue
    }
    if (ch === '/' && i + 1 < len && exprSql[i + 1] === '*') {
      const end = exprSql.indexOf('*/', i + 2)
      i = end >= 0 ? end + 2 : len
      continue
    }
    if (ch === "'") {
      i = sharedScanQuotedSegmentEnd(exprSql, i, "'", false).end
      continue
    }
    if (ch === '"' || ch === '`') {
      const seg = sharedScanQuotedSegmentEnd(exprSql, i, ch, false)
      const inner = exprSql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end)
      record(ch === '"' ? inner.replace(/""/g, '"') : inner.replace(/``/g, '`'))
      i = seg.end
      continue
    }
    if (ch === '[') {
      const closeBracket = exprSql.indexOf(']', i + 1)
      const end = closeBracket < 0 ? len : closeBracket + 1
      record(exprSql.slice(i + 1, closeBracket < 0 ? len : closeBracket))
      i = end
      continue
    }
    if (sharedIsIdentStartChar(exprSql.charCodeAt(i))) {
      let end = i + 1
      while (end < len && sharedIsIdentContChar(exprSql.charCodeAt(end))) end++
      record(exprSql.slice(i, end))
      i = end
      continue
    }
    i++
  }
  return found
}

function findPanelSqliteRebuildBlockers(draft, driver, isRebuild = requiresPanelSqliteRebuild(draft)) {
  const blockers = []
  if (!(driver === 'sqlite' || driver === 'libsql' || driver === 'd1')) return blockers

  const origTbl = String(draft.originalTableName || '').trim()
  const nextTbl = String(draft.tableName || origTbl).trim()
  const activeCols = (draft.columns || []).filter((c) => c.status !== 'deleted')

  if (isRebuild && driver === 'd1') {
    const origLower = origTbl.toLowerCase()
    const deletedSelfRefCols = new Set(
      (draft.foreignKeys || [])
        .filter(
          (fk) =>
            fk.status === 'deleted' &&
            String(fk.foreignTable || '').trim().toLowerCase() === origLower
        )
        .map((fk) => String(getFkColName(draft, fk) || fk.column || '').trim().toLowerCase())
        .filter(Boolean)
    )
    const externalInbound = (draft.inboundForeignKeys || []).filter(
      (fk) => String(fk.fromTable || '').trim().toLowerCase() !== origLower
    )
    const activeSelfRefCols = new Map()
    for (const fk of draft.foreignKeys || []) {
      if (
        fk.status !== 'deleted' &&
        String(fk.foreignTable || '').trim().toLowerCase() === origLower
      ) {
        const col = String(getFkColName(draft, fk) || fk.column || '').trim()
        if (col) activeSelfRefCols.set(col.toLowerCase(), `${origTbl}.${col}`)
      }
    }
    for (const fk of draft.inboundForeignKeys || []) {
      if (String(fk.fromTable || '').trim().toLowerCase() !== origLower) continue
      const col = String(fk.fromColumn || '').trim()
      if (col && !deletedSelfRefCols.has(col.toLowerCase())) {
        activeSelfRefCols.set(col.toLowerCase(), `${origTbl}.${col}`)
      }
    }
    const blockingRefs = [
      ...externalInbound.map((fk) => `${fk.fromTable}${fk.fromColumn ? `.${fk.fromColumn}` : ''}`),
      ...Array.from(activeSelfRefCols.values()),
    ]
    if (blockingRefs.length > 0) {
      const errKey =
        externalInbound.length > 0 && activeSelfRefCols.size > 0
          ? 'panel.core.errD1RebuildBothFks'
          : activeSelfRefCols.size > 0
            ? 'panel.core.errD1RebuildSelfFks'
            : 'panel.core.errD1RebuildInboundFks'
      blockers.push(
        t(errKey, {
          table: origTbl,
          refs: blockingRefs.join(', '),
        })
      )
    }
  }

  for (const idx of draft.indexes || []) {
    const isUniqueConstraint = isDeclaredSqliteUniqueIndex(idx)
    if (idx.status === 'deleted' || idx.isPrimary || (!idx.unique && !isUniqueConstraint)) continue
    const resolved = resolvePanelIndexColumnSpecs(draft, idx)
    if (resolved.originalCount >= 2 && resolved.missingCols.length > 0) {
      const kindLabel = isUniqueConstraint ? 'constraint' : 'index'
      blockers.push(
        t('panel.core.errUniqueNarrow', {
          kind: kindLabel,
          name: idx.name || 'UNIQUE',
          cols: resolved.missingCols.join(', '),
        })
      )
    }
  }

  const changedColMap = new Map()
  for (const col of draft.columns || []) {
    const origCol = String(col.originalName || col.name || '').trim()
    if (!origCol) continue
    if (col.status === 'deleted') {
      changedColMap.set(origCol.toLowerCase(), origCol)
    } else if (col.status === 'existing') {
      const cur = String(col.name || '').trim()
      if (cur && (cur.toLowerCase() !== origCol.toLowerCase() || cur !== origCol)) {
        changedColMap.set(origCol.toLowerCase(), origCol)
      }
    }
  }

  if (Array.isArray(draft.triggers) && draft.triggers.length > 0) {
    const mutatedCols = Array.from(changedColMap.values())
    const tableRenamed = Boolean(nextTbl && origTbl && nextTbl !== origTbl)
    for (const trg of draft.triggers) {
      if (!trg || typeof trg.sql !== 'string' || !trg.sql.trim()) continue
      const trgName = String(trg.name || 'trigger').trim()
      const analysis = sharedAnalyzeSqliteTriggerReferences(trg.sql, origTbl, mutatedCols)
      if (analysis.referencedIdents.length > 0) {
        blockers.push(
          t('panel.core.errTriggerCols', {
            name: trgName,
            cols: analysis.referencedIdents.join(', '),
          })
        )
      } else if (tableRenamed && (!isRebuild || analysis.referencesOrigTableInBody || !analysis.onTargetMatchesOrigTable)) {
        blockers.push(
          !isRebuild
            ? t('panel.core.errTriggerRenameNoRebuild', { name: trgName, from: origTbl, to: nextTbl })
            : t('panel.core.errTriggerRenameRebuild', { name: trgName, from: origTbl })
        )
      }
    }
  }

  if (isRebuild) {
    for (const col of activeCols) {
      if (!col.isGenerated) continue
      const expr = String(col.generatedExpression || '').trim()
      if (!expr) {
        blockers.push(t('panel.core.errGeneratedMissingExpr', { col: col.name }))
        continue
      }
      const refs = findPanelReferencedSqliteColumns(expr, changedColMap)
      if (refs.length > 0) {
        blockers.push(
          t('panel.core.errGeneratedColRefs', { col: col.name, cols: refs.join(', ') })
        )
      }
    }

    if (Array.isArray(draft.checkConstraints) && changedColMap.size > 0) {
      for (const chk of draft.checkConstraints) {
        const trimmedChk = String(chk || '').trim()
        if (!trimmedChk) continue
        const refs = findPanelReferencedSqliteColumns(trimmedChk, changedColMap)
        if (refs.length > 0) {
          blockers.push(
            t('panel.core.errCheckRefs', { expr: trimmedChk, cols: refs.join(', ') })
          )
        }
      }
    }

    for (const idx of draft.indexes || []) {
      if (idx.status === 'deleted' || idx.isPrimary) continue
      if (idx.isExpression) {
        blockers.push(t('panel.core.errExprIndexRebuild', { name: idx.name }))
        continue
      }
      if (idx.partial) {
        const whereSql = String(idx.whereClause || '').trim()
        if (!whereSql) {
          blockers.push(t('panel.core.errPartialIndexRebuild', { name: idx.name }))
          continue
        }
        const refs = findPanelReferencedSqliteColumns(whereSql, changedColMap)
        if (refs.length > 0) {
          blockers.push(
            t('panel.core.errPartialIndexRefs', { name: idx.name, cols: refs.join(', ') })
          )
        }
      }
    }
  }

  return blockers
}

export function requiresPanelSqliteRebuild(draft) {
  const hasDefChange = draft.columns.some((col) => {
    if (col.status !== 'existing') return false
    const origType = (col.originalDataType || 'TEXT').trim().toUpperCase()
    const curType = (col.dataType || 'TEXT').trim().toUpperCase()
    const origDef = (col.originalDefaultValue || '').trim()
    const curDef = (col.defaultValue || '').trim()
    let defEq = origDef === curDef
    if (!defEq && curDef) {
      try { defEq = normalizePanelDefaultExpr(curDef, curType) === origDef } catch {}
    }
    return (
      origType !== curType ||
      Boolean(col.nullable) !== Boolean(col.originalNullable) ||
      Boolean(col.isPrimaryKey) !== Boolean(col.originalIsPrimaryKey) ||
      !defEq
    )
  })
  const droppedIds = new Set(draft.columns.filter((c) => c.status === 'deleted').map((c) => c.id))
  const droppedSet = new Set(
    draft.columns
      .filter((c) => c.status === 'deleted')
      .map((c) => (c.originalName || c.name).trim())
      .filter(Boolean)
  )
  const hasNewPk = draft.columns.some(
    (c) =>
      c.status === 'new' &&
      (c.isPrimaryKey ||
        c.isAutoIncrement ||
        c.isGenerated ||
        sharedIsSqliteNonConstantDefault(c.defaultValue || ''))
  )
  const hasDropPk = draft.columns.some((c) => c.status === 'deleted' && c.originalIsPrimaryKey)
  const hasDropIdxCol = draft.indexes.some((i) => {
    if (i.status === 'deleted') return false
    if (Array.isArray(i.columnRefs)) {
      return i.columnRefs.some((ref) => (ref.colId ? droppedIds.has(ref.colId) : droppedSet.has(ref.fallbackName)))
    }
    return (i.columns || []).some((cn) => droppedSet.has(cn))
  })
  const hasDroppedDeclaredUnique = (draft.indexes || []).some(
    (i) => i.status === 'deleted' && isDeclaredSqliteUniqueIndex(i)
  )
  const hasFkChg = draft.foreignKeys.some((fk) => fk.status === 'new' || fk.status === 'deleted')
  return hasDefChange || hasNewPk || hasDropPk || hasDropIdxCol || hasDroppedDeclaredUnique || hasFkChg
}

export function buildPanelMigrationSql(draft, driver) {
  if (!draft || !isStructureEditableDriver(driver || 'sqlite')) return []
  const count = countPanelStructChanges(draft, driver)
  if (count === 0) return []
  const origTable = draft.originalTableName.trim()
  const finalTable = (draft.tableName || origTable).trim()
  if (!origTable || !finalTable) throw new Error(t('panel.core.errTableRequired'))

  const activeColsCheck = draft.columns.filter((c) => c.status !== 'deleted')
  if (activeColsCheck.length === 0) throw new Error(t('panel.core.errMinActiveCol'))
  const seenActive = new Set()
  for (const c of activeColsCheck) {
    const cn = String(c.name || '').trim()
    if (!cn) throw new Error(t('panel.core.errColEmpty'))
    if (seenActive.has(cn.toLowerCase())) throw new Error(t('panel.core.errColDuplicate', { col: cn }))
    seenActive.add(cn.toLowerCase())
  }

  const isSqliteFamily = driver === 'sqlite' || driver === 'libsql' || driver === 'd1'
  const isSqliteRebuild = isSqliteFamily && requiresPanelSqliteRebuild(draft)
  if (isSqliteFamily) {
    const blockers = findPanelSqliteRebuildBlockers(draft, driver, isSqliteRebuild)
    if (blockers.length > 0) {
      throw new Error(blockers[0])
    }
  }

  if (isSqliteRebuild) {
    const activeCols = activeColsCheck
    const pkCols = activeCols.filter((c) => c.isPrimaryKey)
    const singlePk = pkCols.length === 1
    const colDefs = []

    for (const col of activeCols) {
      const cn = col.name.trim()
      const ct = validatePanelTypeSpec(col.dataType)
      if (col.isGenerated) {
        const genExpr = String(col.generatedExpression || '').trim()
        const genStorage = col.generatedStorage === 'STORED' ? 'STORED' : 'VIRTUAL'
        let line = `${quoteIdent(cn, driver)} ${ct} GENERATED ALWAYS AS (${genExpr}) ${genStorage}`
        if (!col.nullable) line += ' NOT NULL'
        const colCollate = sanitizeSqliteCollate(col.collate)
        if (colCollate) line += ` COLLATE ${colCollate}`
        colDefs.push(line)
        continue
      }
      let line = `${quoteIdent(cn, driver)} ${ct}`
      if (singlePk && col.isPrimaryKey) {
        line += ' PRIMARY KEY'
        if (col.isAutoIncrement && /INT/i.test(ct)) line += ' AUTOINCREMENT'
      }
      if (!col.nullable && !(singlePk && col.isPrimaryKey)) line += ' NOT NULL'
      const defVal = String(col.defaultValue || '').trim()
      const origDef = String(col.originalDefaultValue || '').trim()
      const isUntouchedExistingDef =
        col.status === 'existing' &&
        defVal === origDef &&
        (!sharedIsNumericOrBooleanTypeName(ct) || !/^'.*'$/.test(defVal))
      if (defVal) {
        const resolvedDef = isUntouchedExistingDef
          ? sharedFormatSqliteDefaultExpression(defVal)
          : sharedFormatSqliteDefaultExpression(normalizePanelDefaultExpr(defVal, ct))
        line += ` DEFAULT ${resolvedDef}`
      }
      const colCollate = sanitizeSqliteCollate(col.collate)
      if (colCollate) line += ` COLLATE ${colCollate}`
      colDefs.push(line)
    }

    if (pkCols.length > 1) {
      colDefs.push(`PRIMARY KEY (${pkCols.map((c) => quoteIdent(c.name.trim(), driver)).join(', ')})`)
    }

    const seenUniqueSigs = new Set()
    if (singlePk && pkCols[0]) {
      seenUniqueSigs.add(pkCols[0].name.trim().toLowerCase())
    } else if (pkCols.length > 1) {
      seenUniqueSigs.add(pkCols.map((c) => c.name.trim().toLowerCase()).join('\u0000'))
    }
    for (const idx of draft.indexes || []) {
      if (idx.status === 'deleted' || !isDeclaredSqliteUniqueIndex(idx)) continue
      const { activeSpecs } = resolvePanelIndexColumnSpecs(draft, idx)
      if (activeSpecs.length === 0) continue
      const sig = activeSpecs
        .map((s) => `${s.name.toLowerCase()}|${(s.collate || '').toUpperCase()}|${s.desc ? 'D' : 'A'}`)
        .join('\u0000')
      if (seenUniqueSigs.has(sig)) continue
      seenUniqueSigs.add(sig)
      const onConflict = sanitizeSqliteOnConflict(idx.onConflict)
      const conflictClause = onConflict ? ` ON CONFLICT ${onConflict}` : ''
      colDefs.push(
        `UNIQUE (${activeSpecs.map((s) => formatPanelIndexColSpec(s, driver)).join(', ')})${conflictClause}`
      )
    }

    for (const fk of draft.foreignKeys.filter((f) => f.status !== 'deleted')) {
      const col = getFkColName(draft, fk)
      const refTbl = String(fk.foreignTable || '').trim()
      const refCol = String(fk.foreignColumn || '').trim()
      if (!col || !refTbl || !refCol) throw new Error(t('panel.core.errFkMissingParts'))
      const fkName =
        String(fk.constraintName || '').trim() || `fk_${finalTable}_${col}_${refTbl}`.replace(/[^A-Za-z0-9_]/g, '_')
      const onDeleteNorm = PANEL_REF_ACTIONS.has(String(fk.onDelete || '').toUpperCase())
        ? String(fk.onDelete).toUpperCase()
        : 'NO ACTION'
      const onDel = onDeleteNorm !== 'NO ACTION' ? ` ON DELETE ${onDeleteNorm}` : ''
      colDefs.push(
        `CONSTRAINT ${quoteIdent(fkName, driver)} FOREIGN KEY (${quoteIdent(col, driver)}) REFERENCES ${quoteIdent(refTbl, driver)} (${quoteIdent(refCol, driver)})${onDel}`
      )
    }

    for (const chk of Array.isArray(draft.checkConstraints) ? draft.checkConstraints : []) {
      const trimmedChk = String(chk || '').trim()
      if (trimmedChk) {
        colDefs.push(
          /^(?:CONSTRAINT\s+.+\s+)?CHECK\s*\(/i.test(trimmedChk) ? trimmedChk : `CHECK (${trimmedChk})`
        )
      }
    }

    const tmpName = `__datanoa_new_${origTable.replace(/[^A-Za-z0-9_]/g, '_')}`
    const qOrig = quoteTableRef(origTable, draft.schema, driver)
    const qTmp = quoteTableRef(tmpName, draft.schema, driver)
    const qFinalIdent = quoteIdent(finalTable, driver)
    const qFinalFull = quoteTableRef(finalTable, draft.schema, driver)
    const tableOptList = [
      draft.withoutRowid ? 'WITHOUT ROWID' : '',
      draft.strict ? 'STRICT' : '',
    ].filter(Boolean)
    const tableOptSuffix = tableOptList.length > 0 ? ` ${tableOptList.join(', ')}` : ''
    const createTmpSql = `CREATE TABLE ${qTmp} (\n  ${colDefs.join(',\n  ')}\n)${tableOptSuffix};`
    const stmts =
      driver === 'd1'
        ? [
            'PRAGMA defer_foreign_keys = ON;',
            createTmpSql,
          ]
        : [
            'PRAGMA foreign_keys = OFF;',
            'BEGIN IMMEDIATE;',
            'PRAGMA defer_foreign_keys = ON;',
            createTmpSql,
          ]

    const surviving = activeCols.filter((c) => c.status === 'existing' && c.originalName && !c.isGenerated)
    if (surviving.length > 0) {
      const targetList = surviving.map((c) => quoteIdent(c.name.trim(), driver)).join(', ')
      const srcList = surviving
        .map((c) => {
          const qOld = quoteIdent(c.originalName.trim(), driver)
          const defVal = String(c.defaultValue || '').trim()
          if (!c.nullable && c.originalNullable && defVal) {
            const isUntouchedCoalesceDef =
              defVal === String(c.originalDefaultValue || '').trim() &&
              (!sharedIsNumericOrBooleanTypeName(c.dataType) || !/^'.*'$/.test(defVal))
            const coalesceDef = isUntouchedCoalesceDef
              ? sharedFormatSqliteDefaultExpression(defVal)
              : sharedFormatSqliteDefaultExpression(normalizePanelDefaultExpr(defVal, c.dataType))
            return `COALESCE(${qOld}, ${coalesceDef})`
          }
          return qOld
        })
        .join(', ')
      stmts.push(`INSERT INTO ${qTmp} (${targetList}) SELECT ${srcList} FROM ${qOrig};`)
    }

    stmts.push(`DROP TABLE ${qOrig};`)
    stmts.push(`ALTER TABLE ${qTmp} RENAME TO ${qFinalIdent};`)

    for (const idx of draft.indexes.filter(
      (i) => i.status !== 'deleted' && !i.isPrimary && !isDeclaredSqliteUniqueIndex(i)
    )) {
      const { activeSpecs } = resolvePanelIndexColumnSpecs(draft, idx)
      if (activeSpecs.length === 0) continue
      const idxName =
        String(idx.name || '').trim() ||
        `idx_${finalTable}_${activeSpecs.map((s) => s.name).join('_')}`.replace(/[^A-Za-z0-9_]/g, '_')
      const uniqKw = idx.unique ? 'UNIQUE ' : ''
      const whereClause =
        idx.partial && String(idx.whereClause || '').trim()
          ? ` WHERE ${String(idx.whereClause).trim()}`
          : ''
      stmts.push(
        `CREATE ${uniqKw}INDEX IF NOT EXISTS ${quoteTableRef(idxName, draft.schema, driver)} ON ${qFinalIdent} (${activeSpecs
          .map((s) => formatPanelIndexColSpec(s, driver))
          .join(', ')})${whereClause};`
      )
    }

    for (const trg of Array.isArray(draft.triggers) ? draft.triggers : []) {
      if (!trg || typeof trg.sql !== 'string' || !trg.sql.trim()) continue
      const trgSql = rewriteSqliteTriggerTableTarget(trg.sql, origTable, finalTable, driver)
      if (trgSql) stmts.push(trgSql)
    }

    stmts.push(SQLITE_SERVER_FK_CHECK_SQL)
    if (driver !== 'd1') {
      stmts.push('COMMIT;')
      stmts.push('PRAGMA foreign_keys = ON;')
    }
    return stmts
  }

  const stmts = []
  const curTbl = origTable
  const qCur = () => quoteTableRef(curTbl, draft.schema, driver)
  const escapeSqlLit = (s) => String(s || '').replace(/'/g, "''")
  let mssqlDfVarSeq = 0

  for (const fk of draft.foreignKeys) {
    if (fk.status === 'deleted' && fk.constraintName) {
      stmts.push(
        driver === 'mysql' || driver === 'mariadb'
          ? `ALTER TABLE ${qCur()} DROP FOREIGN KEY ${quoteIdent(fk.constraintName, driver)};`
          : `ALTER TABLE ${qCur()} DROP CONSTRAINT ${quoteIdent(fk.constraintName, driver)};`
      )
    }
  }

  for (const idx of draft.indexes) {
    if (idx.status === 'deleted' && (idx.originalName || idx.name)) {
      const rawIdxName = idx.originalName || idx.name
      const qIdx = quoteIdent(rawIdxName, driver)
      const qIdxQualified = quoteTableRef(rawIdxName, draft.schema, driver)
      stmts.push(
        driver === 'mysql' || driver === 'mariadb' || driver === 'mssql'
          ? `DROP INDEX ${qIdx} ON ${qCur()};`
          : driver === 'clickhouse'
            ? `ALTER TABLE ${qCur()} DROP INDEX ${qIdx};`
            : `DROP INDEX ${qIdxQualified};`
      )
    }
  }

  const emitMssqlDropDefault = (colName, constraintName) => {
    const cleanConstraint = typeof constraintName === 'string' ? constraintName.trim() : ''
    if (cleanConstraint) {
      stmts.push(`ALTER TABLE ${qCur()} DROP CONSTRAINT ${quoteIdent(cleanConstraint, driver)};`)
      return
    }
    const dfVar = `@df_${++mssqlDfVarSeq}`
    const objRef = escapeSqlLit(qCur())
    const colLit = escapeSqlLit(colName)
    stmts.push(
      `DECLARE ${dfVar} NVARCHAR(258); SELECT ${dfVar} = QUOTENAME(dc.name) FROM sys.default_constraints AS dc INNER JOIN sys.columns AS c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id WHERE dc.parent_object_id = OBJECT_ID(N'${objRef}') AND c.name = N'${colLit}'; IF ${dfVar} IS NOT NULL EXEC(N'ALTER TABLE ${objRef} DROP CONSTRAINT ' + ${dfVar} + N';');`
    )
  }

  const pkMembershipChanged = draft.columns.some(
    (col) =>
      (col.status === 'new' && col.isPrimaryKey) ||
      (col.status === 'deleted' && col.originalIsPrimaryKey) ||
      (col.status === 'existing' && Boolean(col.isPrimaryKey) !== Boolean(col.originalIsPrimaryKey))
  )
  const hadOrigPk = draft.columns.some((c) => c.status !== 'new' && c.originalIsPrimaryKey)

  if (pkMembershipChanged && driver === 'clickhouse') {
    throw new Error(t('panel.core.errClickHousePkModify'))
  }

  // Drop existing Primary Key BEFORE dropping columns (avoids MSSQL Msg 5074 / Oracle ORA-12991)
  if (pkMembershipChanged && hadOrigPk) {
    if (driver === 'postgres' || driver === 'cockroachdb') {
      const pkConstraint = draft.indexes.find((i) => i.isPrimary)?.name || `${curTbl}_pkey`
      stmts.push(`ALTER TABLE ${qCur()} DROP CONSTRAINT IF EXISTS ${quoteIdent(pkConstraint, driver)};`)
    } else if (driver === 'mysql' || driver === 'mariadb') {
      stmts.push(`ALTER TABLE ${qCur()} DROP PRIMARY KEY;`)
    } else if (driver === 'mssql') {
      const pkConstraint = draft.indexes.find((i) => i.isPrimary)?.name || `PK_${curTbl}`
      stmts.push(`ALTER TABLE ${qCur()} DROP CONSTRAINT ${quoteIdent(pkConstraint, driver)};`)
    } else if (driver === 'oracle') {
      const pkConstraint = draft.indexes.find((i) => i.isPrimary)?.name
      stmts.push(
        pkConstraint
          ? `ALTER TABLE ${qCur()} DROP CONSTRAINT ${quoteIdent(pkConstraint, driver)};`
          : `ALTER TABLE ${qCur()} DROP PRIMARY KEY;`
      )
    }
  }

  for (const col of draft.columns) {
    if (col.status === 'deleted' && (col.originalName || col.name)) {
      const droppedColName = (col.originalName || col.name).trim()
      if (driver === 'mssql' && String(col.originalDefaultValue || '').trim()) {
        emitMssqlDropDefault(droppedColName, col.defaultConstraintName)
      }
      stmts.push(`ALTER TABLE ${qCur()} DROP COLUMN ${quoteIdent(droppedColName, driver)};`)
    }
  }

  for (const col of draft.columns) {
    if (col.status !== 'existing') continue
    const oldName = (col.originalName || col.name).trim()
    const newName = col.name.trim()
    if (!newName) throw new Error(t('panel.core.errColEmpty'))
    if (oldName !== newName) {
      if (driver === 'mssql') {
        const prefix = draft.schema
          ? `${quoteIdent(draft.schema, driver)}.${quoteIdent(curTbl, driver)}`
          : quoteIdent(curTbl, driver)
        stmts.push(
          `EXEC sp_rename '${escapeSqlLit(`${prefix}.${quoteIdent(oldName, driver)}`)}', '${escapeSqlLit(newName)}', 'COLUMN';`
        )
      } else {
        stmts.push(`ALTER TABLE ${qCur()} RENAME COLUMN ${quoteIdent(oldName, driver)} TO ${quoteIdent(newName, driver)};`)
      }
    }
    const origType = (col.originalDataType || 'TEXT').trim().toUpperCase()
    const curType = validatePanelTypeSpec(col.dataType).toUpperCase()
    const origDef = (col.originalDefaultValue || '').trim()
    const curDef = (col.defaultValue || '').trim()
    const defEq = arePanelDefaultsEquivalent(origDef, curDef, curType, driver)
    if (origType !== curType || Boolean(col.nullable) !== Boolean(col.originalNullable) || !defEq) {
      const qCol = quoteIdent(newName, driver)
      if (driver === 'postgres' || driver === 'cockroachdb') {
        const cls = []
        if (origType !== curType) cls.push(`ALTER COLUMN ${qCol} TYPE ${validatePanelTypeSpec(col.dataType)}`)
        if (Boolean(col.nullable) !== Boolean(col.originalNullable)) {
          cls.push(`ALTER COLUMN ${qCol} ${col.nullable ? 'DROP NOT NULL' : 'SET NOT NULL'}`)
        }
        if (!defEq) {
          cls.push(
            curDef
              ? `ALTER COLUMN ${qCol} SET DEFAULT ${normalizePanelDefaultExpr(curDef, curType, driver)}`
              : `ALTER COLUMN ${qCol} DROP DEFAULT`
          )
        }
        if (cls.length) stmts.push(`ALTER TABLE ${qCur()} ${cls.join(', ')};`)
      } else if (driver === 'mysql' || driver === 'mariadb') {
        const isAutoInc = Boolean(col.isAutoIncrement)
        const nullCls = col.nullable === false || isAutoInc ? ' NOT NULL' : ' NULL'
        const defCls = isAutoInc
          ? ''
          : curDef
            ? ` DEFAULT ${normalizePanelDefaultExpr(curDef, curType, driver)}`
            : col.nullable !== false
              ? ' DEFAULT NULL'
              : ''
        const autoIncCls = isAutoInc ? ' AUTO_INCREMENT' : ''
        stmts.push(`ALTER TABLE ${qCur()} MODIFY COLUMN ${qCol} ${validatePanelTypeSpec(col.dataType)}${nullCls}${defCls}${autoIncCls};`)
      } else if (driver === 'mssql') {
        const altersColDef = origType !== curType || Boolean(col.nullable) !== Boolean(col.originalNullable)
        const shouldDropDefault = Boolean(origDef) && (!defEq || altersColDef)
        const defaultToAdd = !defEq ? curDef : altersColDef && origDef ? origDef : ''
        if (shouldDropDefault) {
          emitMssqlDropDefault(newName, col.defaultConstraintName)
        }
        if (altersColDef) {
          const nullCls = col.nullable === false ? ' NOT NULL' : ' NULL'
          stmts.push(`ALTER TABLE ${qCur()} ALTER COLUMN ${qCol} ${validatePanelTypeSpec(col.dataType)}${nullCls};`)
        }
        if (defaultToAdd) {
          stmts.push(`ALTER TABLE ${qCur()} ADD DEFAULT ${normalizePanelDefaultExpr(defaultToAdd, curType, driver)} FOR ${qCol};`)
        }
      } else if (driver === 'oracle') {
        const parts = [qCol]
        if (origType !== curType) parts.push(validatePanelTypeSpec(col.dataType))
        if (!defEq) {
          parts.push(
            curDef
              ? `DEFAULT ${normalizePanelDefaultExpr(curDef, curType, driver)}`
              : 'DEFAULT NULL'
          )
        }
        if (Boolean(col.nullable) !== Boolean(col.originalNullable)) {
          parts.push(col.nullable === false ? 'NOT NULL' : 'NULL')
        }
        stmts.push(`ALTER TABLE ${qCur()} MODIFY (${parts.join(' ')});`)
      } else if (driver === 'clickhouse') {
        if (!defEq && !curDef && origDef) {
          if (origType !== curType) {
            stmts.push(`ALTER TABLE ${qCur()} MODIFY COLUMN ${qCol} ${validatePanelTypeSpec(col.dataType)};`)
          }
          stmts.push(`ALTER TABLE ${qCur()} MODIFY COLUMN ${qCol} REMOVE DEFAULT;`)
        } else {
          const defCls = curDef
            ? ` DEFAULT ${normalizePanelDefaultExpr(curDef, curType, driver)}`
            : ''
          stmts.push(`ALTER TABLE ${qCur()} MODIFY COLUMN ${qCol} ${validatePanelTypeSpec(col.dataType)}${defCls};`)
        }
      }
    }
  }

  for (const col of draft.columns) {
    if (col.status !== 'new') continue
    const cn = col.name.trim()
    const ct = validatePanelTypeSpec(col.dataType)
    const qCol = quoteIdent(cn, driver)
    const defVal = String(col.defaultValue || '').trim()
    const normalizedAddDef = defVal ? normalizePanelDefaultExpr(defVal, ct, driver) : ''
    let defCls = normalizedAddDef ? ` DEFAULT ${normalizedAddDef}` : ''
    if (!defCls && col.nullable === false && isSqliteFamily) {
      defCls = /INT|REAL|FLOAT|NUMERIC|DECIMAL|BOOL/i.test(ct) ? ' DEFAULT 0' : " DEFAULT ''"
    }
    if (driver === 'mssql') {
      stmts.push(`ALTER TABLE ${qCur()} ADD ${qCol} ${ct}${col.nullable === false ? ' NOT NULL' : ''}${defCls};`)
    } else if (driver === 'oracle') {
      stmts.push(`ALTER TABLE ${qCur()} ADD (${qCol} ${ct}${defCls}${col.nullable === false ? ' NOT NULL' : ''});`)
    } else {
      stmts.push(`ALTER TABLE ${qCur()} ADD COLUMN ${qCol} ${ct}${col.nullable === false ? ' NOT NULL' : ''}${defCls};`)
    }
  }

  if (pkMembershipChanged) {
    const nextPkCols = activeColsCheck.filter((c) => c.isPrimaryKey).map((c) => quoteIdent(c.name.trim(), driver))
    if (nextPkCols.length) {
      stmts.push(`ALTER TABLE ${qCur()} ADD PRIMARY KEY (${nextPkCols.join(', ')});`)
    }
  }

  for (const idx of draft.indexes) {
    if (idx.status !== 'new') continue
    const cols = getActiveIndexColNames(draft, idx)
    if (!cols.length) throw new Error(t('panel.core.errIndexMinCol'))
    const idxName =
      String(idx.name || '').trim() || `idx_${curTbl}_${cols.join('_')}`.replace(/[^A-Za-z0-9_]/g, '_')
    if (driver === 'clickhouse') {
      stmts.push(
        `ALTER TABLE ${qCur()} ADD INDEX ${quoteIdent(idxName, driver)} (${cols
          .map((c) => quoteIdent(c, driver))
          .join(', ')}) TYPE minmax GRANULARITY 1;`
      )
    } else {
      const idxTarget = isSqliteFamily
        ? quoteTableRef(idxName, draft.schema, driver)
        : quoteIdent(idxName, driver)
      const onTableTarget = isSqliteFamily ? quoteIdent(curTbl, driver) : qCur()
      stmts.push(
        `CREATE ${idx.unique ? 'UNIQUE ' : ''}INDEX ${idxTarget} ON ${onTableTarget} (${cols
          .map((c) => quoteIdent(c, driver))
          .join(', ')});`
      )
    }
  }

  for (const fk of draft.foreignKeys) {
    if (fk.status !== 'new') continue
    const col = getFkColName(draft, fk)
    const refTbl = String(fk.foreignTable || '').trim()
    const refCol = String(fk.foreignColumn || '').trim()
    if (!col || !refTbl || !refCol) throw new Error(t('panel.core.errFkMissingParts'))
    const fkName =
      String(fk.constraintName || '').trim() || `fk_${curTbl}_${col}_${refTbl}`.replace(/[^A-Za-z0-9_]/g, '_')
    const onDeleteNorm = PANEL_REF_ACTIONS.has(String(fk.onDelete || '').toUpperCase())
      ? String(fk.onDelete).toUpperCase()
      : 'NO ACTION'
    const onDel = onDeleteNorm !== 'NO ACTION' ? ` ON DELETE ${onDeleteNorm}` : ''
    stmts.push(
      `ALTER TABLE ${qCur()} ADD CONSTRAINT ${quoteIdent(fkName, driver)} FOREIGN KEY (${quoteIdent(col, driver)}) REFERENCES ${quoteTableRef(refTbl, draft.schema, driver)} (${quoteIdent(refCol, driver)})${onDel};`
    )
  }

  if (finalTable !== curTbl) {
    if (driver === 'mysql' || driver === 'mariadb' || driver === 'clickhouse') {
      stmts.push(`RENAME TABLE ${qCur()} TO ${quoteTableRef(finalTable, draft.schema, driver)};`)
    } else if (driver === 'mssql') {
      stmts.push(`EXEC sp_rename '${escapeSqlLit(qCur())}', '${escapeSqlLit(finalTable)}';`)
    } else if (
      (driver === 'sqlite' || driver === 'libsql' || driver === 'd1') &&
      finalTable.toLowerCase() === curTbl.toLowerCase()
    ) {
      const tmpRename =
        curTbl.toLowerCase() === '__datanoa_case_rename_tmp'
          ? '__datanoa_case_rename_tmp_2'
          : '__datanoa_case_rename_tmp'
      stmts.push(`ALTER TABLE ${qCur()} RENAME TO ${quoteIdent(tmpRename, driver)};`)
      stmts.push(`ALTER TABLE ${quoteTableRef(tmpRename, draft.schema, driver)} RENAME TO ${quoteIdent(finalTable, driver)};`)
    } else {
      stmts.push(`ALTER TABLE ${qCur()} RENAME TO ${quoteIdent(finalTable, driver)};`)
    }
  }

  return stmts
}

export function validatePanelStructDraft(draft, driver, knownTableNames = []) {
  const errors = []
  const warnings = []
  const diffs = []
  if (!draft) return { valid: false, errors: [], warnings: [], diffs: [], statements: [] }
  if (!isStructureEditableDriver(driver || 'sqlite')) {
    return {
      valid: false,
      errors: [t('panel.core.errMigrationUnsupported', { driver })],
      warnings: [],
      diffs: [],
      statements: [],
    }
  }

  const origTbl = String(draft.originalTableName || '').trim()
  const nextTbl = String(draft.tableName || '').trim()
  if (!nextTbl) errors.push(t('panel.core.errTableNameEmpty'))
  else if (FORBIDDEN_DEFAULT_TOKENS_RE.test(nextTbl) || nextTbl.includes('\0')) {
    errors.push(t('panel.core.errTableInvalidChars'))
  } else if (nextTbl !== origTbl) {
    diffs.push(t('panel.core.diffRenameTable', { from: origTbl, to: nextTbl }))
    warnings.push(t('panel.core.warnRenameTable', { from: origTbl, to: nextTbl }))
  }

  const activeCols = draft.columns.filter((c) => c.status !== 'deleted')
  if (activeCols.length === 0) errors.push(t('panel.core.errMinActiveColStruct'))

  const seenCols = new Map()
  for (const col of draft.columns) {
    const cn = String(col.name || '').trim()
    if (col.status === 'deleted') {
      const tgt = (col.originalName || cn).trim()
      diffs.push(t('panel.core.diffDropCol', { col: tgt }))
      warnings.push(t('panel.core.warnDropCol', { col: tgt }))
      continue
    }
    if (!cn) errors.push(t('panel.core.errColEmpty'))
    else if (FORBIDDEN_DEFAULT_TOKENS_RE.test(cn)) errors.push(t('panel.core.errColInvalidSqlChars', { col: cn }))
    else {
      const key = cn.toLowerCase()
      const cCount = (seenCols.get(key) || 0) + 1
      seenCols.set(key, cCount)
      if (cCount === 2) errors.push(t('panel.core.errColDuplicate', { col: cn }))
    }
    try { validatePanelTypeSpec(col.dataType) } catch (err) { errors.push(err?.message || t('panel.core.errInvalidColType')) }
    const rawDef = String(col.defaultValue || '').trim()
    const origDef = String(col.originalDefaultValue || '').trim()
    const isUntouchedExistingDef =
      col.status === 'existing' &&
      rawDef === origDef &&
      String(col.dataType || '').trim().toUpperCase() === String(col.originalDataType || '').trim().toUpperCase()
    if (rawDef && !isUntouchedExistingDef) {
      try { normalizePanelDefaultExpr(rawDef, col.dataType, driver) } catch (err) { errors.push(err?.message || t('panel.core.errInvalidDefault')) }
    }
    if (col.status === 'new') {
      diffs.push(
        t('panel.core.diffAddCol', {
          col: cn || t('panel.struct.unnamed'),
          type: col.dataType,
          notNull: col.nullable ? '' : ' NOT NULL',
          defaultExpr: rawDef ? ` DEFAULT ${rawDef}` : '',
        })
      )
    } else if (isPanelColDirty(col, driver)) {
      diffs.push(t('panel.core.diffModifyCol', { col: cn || col.originalName }))
    }
  }

  const activeSet = new Set(activeCols.map((c) => c.name.trim()).filter(Boolean))
  const activeColById = new Map(activeCols.map((c) => [c.id, c]))
  const seenIdx = new Map()
  for (const idx of draft.indexes) {
    const idxName = String(idx.name || '').trim()
    if (idx.status === 'deleted') {
      diffs.push(t('panel.core.diffDropIdx', { name: idx.originalName || idx.name }))
      warnings.push(t('panel.core.warnDropIdx', { name: idx.originalName || idx.name }))
      continue
    }
    const iCount = (seenIdx.get(idxName.toLowerCase()) || 0) + 1
    seenIdx.set(idxName.toLowerCase(), iCount)
    if (idx.status === 'new') {
      if (!idxName) errors.push(t('panel.core.errNewIdxEmpty'))
      else if (iCount === 2) errors.push(t('panel.core.errDupIdx', { name: idxName }))
      const idxCols = getIndexColNames(draft, idx)
      if (idxCols.length === 0) {
        errors.push(t('panel.core.errIdxMinCol'))
      } else {
        const missingCols = []
        if (Array.isArray(idx.columnRefs)) {
          for (const ref of idx.columnRefs) {
            if (ref.colId) {
              const activeC = activeColById.get(ref.colId)
              if (!activeC || !String(activeC.name || '').trim()) {
                const origC = draft.columns.find((c) => c.id === ref.colId)
                missingCols.push(String(origC?.originalName || origC?.name || ref.fallbackName || t('panel.struct.unnamed')).trim())
              }
            } else if (!activeSet.has(ref.fallbackName)) {
              missingCols.push(ref.fallbackName)
            }
          }
        } else {
          for (const c of idxCols) {
            if (!activeSet.has(c)) missingCols.push(c)
          }
        }
        if (missingCols.length) {
          errors.push(t('panel.core.errIdxMissingCols', { name: idxName, cols: missingCols.join(', ') }))
        }
      }
      diffs.push(
        t('panel.core.diffCreateIdx', {
          unique: idx.unique ? 'UNIQUE ' : '',
          name: idx.name,
          cols: idxCols.join(', '),
        })
      )
    }
  }

  const connTables = new Set((Array.isArray(knownTableNames) ? knownTableNames : []).map((n) => String(n).toLowerCase()))
  for (const fk of draft.foreignKeys) {
    const col = getFkColName(draft, fk)
    if (fk.status === 'deleted') {
      diffs.push(t('panel.core.diffDropFk', { name: fk.constraintName || col }))
      warnings.push(t('panel.core.warnDropFk', { name: fk.constraintName || col }))
    } else if (fk.status === 'new') {
      const refTbl = String(fk.foreignTable || '').trim()
      const refCol = String(fk.foreignColumn || '').trim()
      const fkColActive = fk.columnId ? activeColById.get(fk.columnId) : null
      const colValid = fk.columnId
        ? Boolean(fkColActive && String(fkColActive.name || '').trim())
        : Boolean(col && activeSet.has(col))
      if (!col || !colValid) errors.push(t('panel.core.errFkLocalMissing', { col: col || t('common.none') }))
      if (!refTbl) errors.push(t('panel.core.errFkTargetTableReq'))
      else if (connTables.size > 0 && !connTables.has(refTbl.toLowerCase())) {
        errors.push(t('panel.core.errFkTargetTableNotFound', { table: refTbl }))
      }
      if (!refCol) errors.push(t('panel.core.errFkTargetColReq'))
      if (driver === 'clickhouse') errors.push(t('panel.core.errClickHouseNoFk'))
      diffs.push(t('panel.core.diffAddFk', { col, refTable: refTbl, refCol }))
    }
  }

  const isSqliteFamily = driver === 'sqlite' || driver === 'libsql' || driver === 'd1'
  const hasStructChanges = countPanelStructChanges(draft, driver) > 0
  const isSqliteRebuild = isSqliteFamily && hasStructChanges && requiresPanelSqliteRebuild(draft)

  if (isSqliteFamily && hasStructChanges) {
    for (const blocker of findPanelSqliteRebuildBlockers(draft, driver, isSqliteRebuild)) {
      errors.push(blocker)
    }
  }

  if (isSqliteRebuild) {
    if (driver === 'd1') {
      warnings.push(t('panel.core.warnD1Rebuild'))
    } else {
      warnings.push(t('panel.core.warnSqliteRebuild'))
    }
  }

  let statements = []
  if (errors.length === 0 && diffs.length > 0) {
    try { statements = buildPanelMigrationSql(draft, driver) } catch (err) { errors.push(err?.message || String(err)) }
  }
  return { valid: errors.length === 0 && diffs.length > 0, errors, warnings, diffs, statements }
}

export const validatePanelMigrationDraft = validatePanelStructDraft

// ============================================================================
// Pure Privacy-Safe Feedback & GitHub Issue Report Builders
// ============================================================================

export function sanitizeFeedbackError(rawError) {
  return sharedSanitizeDiagnosticErrorText(rawError, { stripControlChars: true, ellipsis: true })
}

export function buildPanelFeedbackMarkdown({
  kind = 'bug',
  title = '',
  description = '',
  driver = '',
  tab = 'explorer',
  readOnly = false,
  orcaApi = '',
  platform = '',
  lastError = '',
  version = DATANOA_VERSION,
} = {}) {
  const normalizedKind = kind === 'feature' ? 'feature' : 'bug'
  const cleanTitle = String(title || '').trim()
  const cleanDesc = String(description || '').trim()
  const engineEntry = driver ? ENGINE_BY_ID[driver] : null
  const engineLabel = engineEntry ? `${engineEntry.label} (${engineEntry.id})` : driver ? String(driver) : 'None'
  const tabLabel = String(tab || 'explorer')
  const roLabel = readOnly ? 'Yes' : 'No'
  const apiLabel = String(orcaApi || 'v1').trim()
  const platformLabel = String(platform || 'unknown').trim()
  const safeErr = sanitizeFeedbackError(lastError)

  const lines = []
  if (cleanTitle) {
    lines.push(`## ${normalizedKind === 'feature' ? 'Feature Request' : 'Bug Report'}: ${cleanTitle}`, '')
  }
  lines.push(normalizedKind === 'feature' ? '### Proposal / Use Case' : '### Summary & Steps to Reproduce')
  lines.push(
    cleanDesc ||
      (normalizedKind === 'feature'
        ? '_Describe the workflow, feature, or UI improvement you would like to see._'
        : '_Describe what happened, what you expected, and how to reproduce the issue._')
  )
  lines.push('')
  lines.push('### Environment (Privacy-Safe)')
  lines.push(`- **Plugin:** Datanoa v${version}`)
  lines.push(`- **Orca API:** ${apiLabel}`)
  lines.push('- **Surface:** Side Panel')
  lines.push(`- **Active Engine:** ${engineLabel}`)
  lines.push(`- **Active Tab:** ${tabLabel}`)
  lines.push(`- **Read-Only:** ${roLabel}`)
  lines.push(`- **Platform:** ${platformLabel}`)

  if (normalizedKind === 'bug' && safeErr) {
    lines.push('')
    lines.push('### Last Sanitized Error')
    lines.push('```text')
    lines.push(safeErr)
    lines.push('```')
  }

  return lines.join('\n')
}

export function buildGithubIssueUrl({ kind = 'bug', title = '', markdownBody = '' } = {}) {
  const normalizedKind = kind === 'feature' ? 'feature' : 'bug'
  const prefix = normalizedKind === 'feature' ? '[Feature]: ' : '[Bug]: '
  const cleanTitle = String(title || '').trim()
  const finalTitle = cleanTitle
    ? /^\[(?:bug|feature)\]:/i.test(cleanTitle)
      ? cleanTitle
      : `${prefix}${cleanTitle}`
    : prefix

  const params = new URLSearchParams()
  params.set('template', normalizedKind === 'feature' ? 'feature_request.yml' : 'bug_report.yml')
  params.set('labels', normalizedKind === 'feature' ? 'enhancement' : 'bug')
  params.set('title', finalTitle)
  const trimmedBody = String(markdownBody || '').trim()
  if (trimmedBody) {
    const safeBody =
      trimmedBody.length > 3500
        ? `${trimmedBody.slice(0, 3450)}\n\n...(truncated — click "Copy Report" in Datanoa for full diagnostics)`
        : trimmedBody
    params.set('body', safeBody)
  }
  return `${DATANOA_GITHUB_ISSUES_URL}?${params.toString()}`
}

export function buildSelectPreviewQuery(driver, tableName, schemaName, whereClause = '') {
  return sharedBuildDialectSelectPreview(driver || 'sqlite', schemaName, tableName, 100, whereClause)
}

export function buildCountQueryForDialect(driver, schemaName, tableName) {
  return sharedBuildDialectCountQuery(driver || 'sqlite', schemaName, tableName)
}

export function buildQueryTemplateForDialect(kind, driver, schemaName, tableName, columns, primaryKey) {
  return sharedBuildDialectQueryTemplate(kind, driver || 'sqlite', schemaName, tableName, columns, primaryKey)
}

export function buildInitialCreateTableDraftColumns(driver) {
  const idType = driver === 'oracle' ? 'NUMBER(10)' : driver === 'mssql' ? 'INT' : 'INTEGER'
  const textType =
    driver === 'oracle' ? 'VARCHAR2(255)' : driver === 'mssql' ? 'NVARCHAR(255)' : 'TEXT'
  return [
    { name: 'id', dataType: idType, isPrimaryKey: true, nullable: false, defaultValue: '' },
    { name: 'name', dataType: textType, isPrimaryKey: false, nullable: false, defaultValue: '' },
  ]
}

export function scrubClientUrlCredentials(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  return scrubSensitiveText(trimmed, {
    stripOpaqueFragment: true,
    stripAllFragments: false,
  })
}

export function getPanelCreateTableRowAriaLabels(idx) {
  const n = idx + 1
  return {
    name: t('panel.modals.colRowNameAria', { n }),
    type: t('panel.modals.colRowTypeAria', { n }),
    typeToggle: t('panel.modals.colRowTypeToggleAria', { n }),
    primaryKey: t('panel.modals.colRowPkAria', { n }),
    nullable: t('panel.modals.colRowNullAria', { n }),
    defaultValue: t('panel.modals.colRowDefaultAria', { n }),
    remove: t('panel.modals.colRowRemoveAria', { n }),
  }
}

export function resolvePanelFormDriver(candidate, fallback = 'sqlite') {
  const validFallback =
    typeof fallback === 'string' && ENGINE_BY_ID[fallback] && !ENGINE_BY_ID[fallback].studioOnly
      ? fallback
      : 'sqlite'
  if (typeof candidate !== 'string') return validFallback
  const entry = ENGINE_BY_ID[candidate]
  return entry && !entry.studioOnly ? candidate : validFallback
}

/**
 * Detects whether an error message describes an actionable TLS/CA configuration error
 * where opening the connection editor's TLS section can remediate it.
 */
export function isActionableTlsErrorMessage(message) {
  const s = String(message || '').toLowerCase()
  if (!s) return false
  return (
    s.includes('tls.ca_requires_verify') ||
    s.includes('ca_requires_verify') ||
    s.includes('verify-ca') ||
    s.includes('verify-full') ||
    s.includes('self_signed_cert') ||
    s.includes('self-signed certificate') ||
    s.includes('depth_zero_self_signed_cert') ||
    s.includes('unable_to_verify_leaf_signature') ||
    s.includes('unable to verify the first certificate') ||
    s.includes('unable to get local issuer certificate') ||
    s.includes('err_tls_cert_altname_invalid') ||
    s.includes('hostname/ip does not match') ||
    s.includes('cert_has_expired') ||
    s.includes('certificate has expired') ||
    s.includes('certificate verify failed') ||
    s.includes('custom ca')
  )
}

/**
 * Formats a connection-scoped message so users always see which database connection failed.
 */
export function formatConnectionScopedMessage(conn, rawMessage, fallback) {
  const resolvedFallback = fallback ?? t('panel.core.connErrorFallback')
  const msg = String(rawMessage || '').trim() || resolvedFallback
  const name = typeof conn?.name === 'string' ? conn.name.trim() : ''
  if (!name) return msg
  const driverLabel =
    typeof conn?.driver === 'string' && conn.driver.trim()
      ? ENGINE_BY_ID[conn.driver]?.label || conn.driver.trim()
      : ''
  const label = driverLabel ? `${name} (${driverLabel})` : name
  if (
    msg.startsWith(`${label}: `) ||
    msg.startsWith(`${label} ·`) ||
    (!driverLabel && (msg.startsWith(`${name}: `) || msg.startsWith(`${name} ·`)))
  ) {
    return msg
  }
  return `${label}: ${msg}`
}

/**
 * Formats a concise global banner summary when one or more connections fail schema loading.
 */
export function summarizeSchemaErrors(connections, schemaErrors, latestConnId) {
  const errMap = schemaErrors && typeof schemaErrors === 'object' ? schemaErrors : {}
  const connById = new Map(
    (Array.isArray(connections) ? connections : [])
      .filter((c) => c && typeof c.id === 'string')
      .map((c) => [c.id, c])
  )
  const entries = Object.entries(errMap).filter(
    ([cid, msg]) => connById.has(cid) && typeof msg === 'string' && msg.trim().length > 0
  )
  if (entries.length === 0) return null
  const preferredEntry =
    (latestConnId && entries.find(([cid]) => cid === latestConnId)) || entries[entries.length - 1]
  const [targetId, targetMsg] = preferredEntry
  const targetConn = connById.get(targetId)
  const inspectFallback = t('panel.core.inspectSchemaFallback')
  const rawError = String(targetMsg || '').trim() || inspectFallback
  if (entries.length === 1) {
    return {
      connectionId: targetId,
      rawError,
      text: formatConnectionScopedMessage(targetConn, rawError, inspectFallback),
      failingIds: [targetId],
      retryLabel: t('common.retry'),
      editLabel: isActionableTlsErrorMessage(rawError)
        ? t('panel.core.changeEncryption')
        : t('common.edit'),
      tlsRemedy: isActionableTlsErrorMessage(rawError),
    }
  }
  const MAX_DISPLAY_NAMES = 2
  const truncateName = (raw) => {
    const s = String(raw || '').trim()
    return s.length > 24 ? `${s.slice(0, 23)}…` : s
  }
  const allNames = entries.map(([cid]) => truncateName(connById.get(cid)?.name || cid))
  const shownNames = allNames.slice(0, MAX_DISPLAY_NAMES)
  const remaining = allNames.length - shownNames.length
  const namesSummary =
    remaining > 0
      ? `${shownNames.join(', ')}, ${t('panel.core.moreNames', { count: remaining })}`
      : shownNames.join(', ')
  const targetName = targetConn?.name || targetId
  const shortTarget = targetName.length > 16 ? `${targetName.slice(0, 15)}…` : targetName
  return {
    connectionId: targetId,
    rawError,
    text: t('panel.core.multiConnSchemaFailed', {
      count: entries.length,
      names: namesSummary,
      firstError: formatConnectionScopedMessage(targetConn, rawError, inspectFallback),
    }),
    failingIds: entries.map(([cid]) => cid),
    retryLabel: t('panel.core.retryAll'),
    editLabel: t('panel.core.editNamed', { name: shortTarget }),
    tlsRemedy: isActionableTlsErrorMessage(rawError),
  }
}

export {
  createPanelConsoleTabsManager,
  computePanelSqlCompletions,
  encodePanelTableSelectValue,
  decodePanelTableSelectValue,
} from './panel-sql-tabs.js'

