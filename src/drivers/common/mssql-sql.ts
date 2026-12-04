// src/drivers/common/mssql-sql.ts
// Pure T-SQL batch splitting, Read-Only guard, and semicolon-less TX-control analysis.
// Imports ONLY shared-sql-core.js (zero vendor/mssql.js dependency for cold-boot Perf #1).

import {
  isIdentContChar,
  isIdentStartChar,
  scanBlockCommentWithState,
  scanBracketIdentEnd,
  scanLineCommentEnd,
  scanQuotedSegmentEnd,
  splitMssqlBatches,
  splitSqlStatements,
} from '../../shared-sql-core.js'
import { isSqlReadOnlyHardBlocked } from '../../shared-sql-safety.js'

export { splitMssqlBatches }

type MssqlTokenKind = 'word' | 'quoted' | 'var' | 'number' | 'string' | 'punct' | 'temp'

interface MssqlGuardToken {
  kind: MssqlTokenKind
  text: string
  upper: string
  depth: number
}

const MSSQL_STMT_START_KEYWORDS = new Set([
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'WITH',
  'DECLARE',
  'SET',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'SAVE',
  'IF',
  'WHILE',
  'EXEC',
  'EXECUTE',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'PRINT',
  'RETURN',
  'THROW',
  'RAISERROR',
  'USE',
  'DBCC',
])

function tokenizeMssqlForGuard(sql: string): {
  tokens: MssqlGuardToken[]
  hasUnclosed: boolean
} {
  const tokens: MssqlGuardToken[] = []
  const len = sql.length
  let depth = 0
  let i = 0
  let hasUnclosed = false

  while (i < len) {
    const ch = sql[i]

    if (/\s/.test(ch)) {
      i++
      continue
    }

    if (ch === '-' && i + 1 < len && sql[i + 1] === '-') {
      i = scanLineCommentEnd(sql, i, true)
      continue
    }

    if (ch === '/' && i + 1 < len && sql[i + 1] === '*') {
      const block = scanBlockCommentWithState(sql, i, true)
      if (!block.closed) {
        hasUnclosed = true
      }
      i = block.end
      continue
    }

    if (
      (ch === 'N' || ch === 'n') &&
      i + 1 < len &&
      sql[i + 1] === "'" &&
      (i === 0 || !isIdentContChar(sql.charCodeAt(i - 1)))
    ) {
      const seg = scanQuotedSegmentEnd(sql, i + 1, "'", false)
      if (!seg.closed) hasUnclosed = true
      tokens.push({ kind: 'string', text: "''", upper: '', depth })
      i = seg.end
      continue
    }

    if (ch === "'") {
      const seg = scanQuotedSegmentEnd(sql, i, "'", false)
      if (!seg.closed) hasUnclosed = true
      tokens.push({ kind: 'string', text: "''", upper: '', depth })
      i = seg.end
      continue
    }

    if (ch === '"') {
      const seg = scanQuotedSegmentEnd(sql, i, '"', false)
      if (!seg.closed) hasUnclosed = true
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end).replace(/""/g, '"')
      tokens.push({ kind: 'quoted', text: raw, upper: raw.toUpperCase(), depth })
      i = seg.end
      continue
    }

    if (ch === '[') {
      const seg = scanBracketIdentEnd(sql, i, true)
      if (!seg.closed) hasUnclosed = true
      const raw = sql.slice(i + 1, seg.closed ? seg.end - 1 : seg.end).replace(/]]/g, ']')
      tokens.push({ kind: 'quoted', text: raw, upper: raw.toUpperCase(), depth })
      i = seg.end
      continue
    }

    if (ch === '(') {
      tokens.push({ kind: 'punct', text: '(', upper: '(', depth })
      depth++
      i++
      continue
    }

    if (ch === ')') {
      depth = Math.max(0, depth - 1)
      tokens.push({ kind: 'punct', text: ')', upper: ')', depth })
      i++
      continue
    }

    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && i + 1 < len && sql[i + 1] >= '0' && sql[i + 1] <= '9')
    ) {
      let j = i
      if (ch === '.') {
        j++
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
      } else {
        while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        if (j < len && sql[j] === '.') {
          j++
          while (j < len && sql[j] >= '0' && sql[j] <= '9') j++
        }
      }
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'number', text: raw, upper: raw, depth })
      i = j
      continue
    }

    if (ch === '.' || ch === ',' || ch === '=' || ch === '-') {
      tokens.push({ kind: 'punct', text: ch, upper: ch, depth })
      i++
      continue
    }

    if (ch === '@') {
      let j = i + 1
      if (j < len && sql[j] === '@') j++
      while (j < len && (isIdentContChar(sql.charCodeAt(j)) || sql[j] === '$' || sql[j] === '#')) {
        j++
      }
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'var', text: raw, upper: raw.toUpperCase(), depth })
      i = j
      continue
    }

    if (ch === '#') {
      let j = i + 1
      if (j < len && sql[j] === '#') j++
      while (j < len && (isIdentContChar(sql.charCodeAt(j)) || sql[j] === '$' || sql[j] === '#')) {
        j++
      }
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'temp', text: raw, upper: raw.toUpperCase(), depth })
      i = j
      continue
    }

    if (isIdentStartChar(sql.charCodeAt(i))) {
      let j = i + 1
      while (j < len && (isIdentContChar(sql.charCodeAt(j)) || sql[j] === '$' || sql[j] === '#')) {
        j++
      }
      const raw = sql.slice(i, j)
      tokens.push({ kind: 'word', text: raw, upper: raw.toUpperCase(), depth })
      i = j
      continue
    }

    i++
  }

  return { tokens, hasUnclosed }
}

/**
 * Fail-closed Read-Only guard for SQL Server (T-SQL), delegating directly to the
 * shared single-source-of-truth classifier in `shared-sql-safety.js` to guarantee
 * exact worker/Studio/Panel parity across GO batches, nested comments, and SET directives.
 */
export function isMssqlReadOnlyBlocked(sql: string): boolean {
  return isSqlReadOnlyHardBlocked(sql, 'mssql')
}

/**
 * Detects T-SQL transaction-control and outer transaction-ending commands across
 * `GO` batches and semicolon-less statements while distinguishing `ROLLBACK TRAN <savepoint>`
 * from outer `ROLLBACK [TRAN[SACTION]|WORK]`.
 */
export function hasMssqlSemicolonlessTxControl(sql: string): {
  hasTxControl: boolean
  hasTxEnd: boolean
} {
  let hasTxControl = false
  let hasTxEnd = false

  const batches = splitMssqlBatches(sql)
  for (const batch of batches) {
    const stmts = splitSqlStatements(batch, 'mssql')
    const list = stmts.length > 0 ? stmts.map((s) => s.text) : [batch]
    for (const stmt of list) {
      const { tokens } = tokenizeMssqlForGuard(stmt)
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i]
        if (tok.depth !== 0 || tok.kind !== 'word') continue
        const prev = i > 0 ? tokens[i - 1] : undefined
        if (prev && prev.kind === 'punct' && prev.text === '.') continue

        if (tok.upper === 'BEGIN') {
          const next = tokens[i + 1]
          if (
            next?.kind === 'word' &&
            (next.upper === 'TRAN' || next.upper === 'TRANSACTION' || next.upper === 'DISTRIBUTED')
          ) {
            hasTxControl = true
          }
          continue
        }

        if (tok.upper === 'COMMIT') {
          hasTxControl = true
          hasTxEnd = true
          continue
        }

        if (tok.upper === 'ROLLBACK') {
          const next = tokens[i + 1]
          if (next?.kind === 'word' && (next.upper === 'TRAN' || next.upper === 'TRANSACTION')) {
            const afterTran = tokens[i + 2]
            const isSavepointRollback =
              afterTran !== undefined &&
              (afterTran.kind === 'quoted' ||
                afterTran.kind === 'var' ||
                (afterTran.kind === 'word' && !MSSQL_STMT_START_KEYWORDS.has(afterTran.upper)))
            if (!isSavepointRollback) {
              hasTxControl = true
              hasTxEnd = true
            }
          } else {
            hasTxControl = true
            hasTxEnd = true
          }
          continue
        }

        if (tok.upper === 'SET') {
          const next = tokens[i + 1]
          if (next?.kind === 'word' && next.upper === 'IMPLICIT_TRANSACTIONS') {
            hasTxControl = true
          }
        }
      }
    }
  }

  return { hasTxControl, hasTxEnd }
}
