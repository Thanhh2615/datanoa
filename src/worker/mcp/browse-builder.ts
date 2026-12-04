import { sanitizeFilterClause } from '../../drivers/common/sql-lexer'
import { quoteIdentifier, quoteQualifiedTable } from '../../drivers/common/update-builder'
import { gateReadSql, type McpSqlDialect } from './statement-gate'
import { McpToolError } from './transport'

interface TableQuery {
  dialect: McpSqlDialect
  database?: string
  schema?: string
  table: string
  where?: string
}

export interface McpBrowseOrder {
  column: string
  direction?: 'ASC' | 'DESC'
}

interface BrowseQuery extends TableQuery {
  columns?: string[]
  orderBy?: string | McpBrowseOrder[]
  limit?: number
  offset?: number
}

const schemaDialects = new Set(['postgres', 'cockroachdb', 'oracle', 'mssql'])
const singleSchemaDialects = new Set(['sqlite', 'libsql', 'd1'])
const identifierPattern = /^[^\u0000-\u001f\u007f]{1,256}$/u
const orderPattern = /^([\p{L}_][\p{L}\p{N}\p{M}_$]*)(?:\s+(ASC|DESC))?$/iu

function checkedIdentifier(value: string): string {
  if (!identifierPattern.test(value) || !value.trim()) {
    throw new McpToolError('INVALID_PARAMS', 'A valid identifier is required')
  }
  return value
}

function tableReference({ dialect, database, schema, table }: TableQuery): string {
  const name = checkedIdentifier(table)
  if (singleSchemaDialects.has(dialect)) {
    if (schema !== undefined && schema.toLowerCase() !== 'main') {
      throw new McpToolError('INVALID_PARAMS', 'Select the main schema for this adapter')
    }
    return quoteQualifiedTable(name, schema === undefined ? undefined : checkedIdentifier(schema), dialect)
  }
  const qualifier = schemaDialects.has(dialect) ? schema : database ?? schema
  if (dialect === 'mssql' && database !== undefined) {
    const prefix = quoteIdentifier(checkedIdentifier(database), dialect)
    return prefix + (schema === undefined ? '..' + quoteIdentifier(name, dialect) : '.' + quoteQualifiedTable(name, checkedIdentifier(schema), dialect))
  }
  return quoteQualifiedTable(name, qualifier === undefined ? undefined : checkedIdentifier(qualifier), dialect)
}

function filterSql(where: string | undefined, dialect: McpSqlDialect): string {
  try {
    const filter = sanitizeFilterClause(where, dialect)
    return filter ? ' WHERE (' + filter + ')' : ''
  } catch {
    throw new McpToolError('INVALID_PARAMS', 'Invalid table filter')
  }
}

/**
 * Builds an ORDER BY clause from caller-supplied columns.
 * Offset pagination is only guaranteed deterministic when `orderBy` includes
 * unique/primary-key columns; MSSQL's `ORDER BY (SELECT NULL)` fallback satisfies
 * OFFSET/FETCH syntax only and is documented as non-stable in `browse_table`.
 */
function orderSql(orderBy: BrowseQuery['orderBy'], dialect: McpSqlDialect): string {
  const entries = typeof orderBy === 'string' ? orderBy.split(',').map((part) => {
    const match = orderPattern.exec(part.trim())
    if (!match) throw new McpToolError('INVALID_PARAMS', 'Invalid sort column or direction')
    return { column: match[1], direction: match[2]?.toUpperCase() }
  }) : orderBy ?? []
  const items = entries.map(({ column, direction = 'ASC' }) => {
    if (direction !== 'ASC' && direction !== 'DESC') throw new McpToolError('INVALID_PARAMS', 'Invalid sort direction')
    return quoteIdentifier(checkedIdentifier(column), dialect) + ' ' + direction
  })
  if (items.length) return ' ORDER BY ' + items.join(', ')
  return dialect === 'mssql' ? ' ORDER BY (SELECT NULL)' : ''
}

function validateReadQuery(sql: string, dialect: McpSqlDialect): string {
  const checked = gateReadSql(sql, dialect)
  if (!checked.ok) throw new McpToolError(checked.code, checked.reason)
  return checked.sql
}

export function buildBrowseTableQuery(params: BrowseQuery): string {
  const limit = params.limit === undefined ? 100 : Number(params.limit)
  const offset = params.offset === undefined ? 0 : Number(params.offset)
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    throw new McpToolError('INVALID_PARAMS', 'Limit must be an integer between 1 and 1000')
  }
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new McpToolError('INVALID_PARAMS', 'Offset must be a non-negative integer')
  }
  const { dialect, columns, where, orderBy } = params
  const projection = columns?.length ? columns.map((name) => quoteIdentifier(checkedIdentifier(name), dialect)).join(', ') : '*'
  const pagination = dialect === 'mssql' || dialect === 'oracle'
    ? ' OFFSET ' + offset + ' ROWS FETCH NEXT ' + limit + ' ROWS ONLY'
    : ' LIMIT ' + limit + ' OFFSET ' + offset
  return validateReadQuery('SELECT ' + projection + ' FROM ' + tableReference(params) +
    filterSql(where, dialect) + orderSql(orderBy, dialect) + pagination, dialect)
}

export function buildCountRowsQuery(params: TableQuery): string {
  return validateReadQuery('SELECT COUNT(*) AS row_count FROM ' + tableReference(params) +
    filterSql(params.where, params.dialect), params.dialect)
}
