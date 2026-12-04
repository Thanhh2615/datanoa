import { truncateUtf8Bytes, type McpDriverSqlResult } from '../../drivers/common/driver'

export { truncateUtf8Bytes }

const MAX_BINARY_BYTES = 64 * 1024
const MAX_CELL_BYTES = 64 * 1024
const MAX_RESPONSE_BYTES = 512 * 1024

export interface McpJsonState {
  truncated: boolean
}

export function mcpJsonValue(
  value: unknown,
  ancestors = new Set<object>(),
  state?: McpJsonState,
): unknown {
  if (typeof value === 'bigint') {
    const number = Number(value)
    return Number.isSafeInteger(number) ? number : value.toString()
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null
  if (value instanceof Uint8Array) {
    if (value.byteLength > MAX_BINARY_BYTES && state) state.truncated = true
    return '\\x' + Buffer.from(value.subarray(0, MAX_BINARY_BYTES)).toString('hex')
  }
  if (typeof value === 'string') {
    const clipped = truncateUtf8Bytes(value, MAX_CELL_BYTES)
    if (clipped.length < value.length && state) state.truncated = true
    return clipped
  }
  if (value === null || typeof value === 'boolean') return value
  if (typeof value !== 'object' || ancestors.size >= 24 || ancestors.has(value)) {
    if (typeof value === 'object' && state) state.truncated = true
    return null
  }
  ancestors.add(value)
  try {
    if (Array.isArray(value)) return value.map((cell: unknown) => mcpJsonValue(cell, ancestors, state))
    return Object.fromEntries(Object.entries(value).map(([key, cell]) => [key, mcpJsonValue(cell, ancestors, state)]))
  } finally {
    ancestors.delete(value)
  }
}

export function formatMcpSqlResult(result: McpDriverSqlResult, maxRows: number) {
  const rows: unknown[][] = []
  const state: McpJsonState = { truncated: false }
  let bytes = Buffer.byteLength(JSON.stringify(result.columns))
  for (const raw of result.rows.slice(0, maxRows)) {
    const row = raw.map((cell) => mcpJsonValue(cell, undefined, state))
    bytes += Buffer.byteLength(JSON.stringify(row)) + 1
    if (bytes > MAX_RESPONSE_BYTES) {
      state.truncated = true
      break
    }
    rows.push(row)
  }
  return { columns: result.columns, rows, rowCount: rows.length,
    truncated: result.truncated === true || state.truncated || result.rows.length > rows.length }
}

export function mcpCatalogPage<T>(items: readonly T[], offset: number, limit: number) {
  return { items: items.slice(offset, offset + limit), hasMore: offset + limit < items.length }
}
