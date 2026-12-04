import type { DatabaseDriverType } from './protocol'

export interface SqlStatementSlice {
  text: string
  start: number
  end: number
}

export interface IsolatedAiSqlStatement {
  text: string
  stmtPrefix: string
  stmtSuffix: string
  spanStart: number
  spanEnd: number
  relCursor: number
  cursorOffsetInSpan: number
  lineCount: number
  hasPrecedingStatements: boolean
  terminatedBySemicolon: boolean
  semiEnd: number
  cursorAfterSemicolon: boolean
  isFreshStatementAfterSemicolon: boolean
  precedingErroredSlice: {
    text: string
    spanStart: number
    spanEnd: number
    semiEnd: number
  } | null
}

export interface DialectLexerRule {
  readonly lineCommentDash: boolean
  readonly lineCommentHash: boolean
  readonly lineCommentSlash: boolean
  readonly lineCommentStopsAtCr: boolean
  readonly nestedBlockComments: boolean
  readonly backslashEscapesSingleQuote: boolean
  readonly backslashEscapesDoubleQuote: boolean
  readonly dollarQuoting: boolean
  readonly dollarQuotingMode: 'none' | 'double-only' | 'tagged'
  readonly postgresEscapeString: boolean
  readonly oracleQQuote: boolean
  readonly mysqlExecComments: boolean
  readonly mysqlDelimiter: boolean
  readonly bracketIdentifiers: 'none' | 'no-doubling' | 'doubling'
  readonly backtickIdentifiers: boolean
  readonly doubleQuoteIdentifiers: boolean
  readonly compoundRoutineBegin: boolean
}

export type DialectLexerKey = DatabaseDriverType | 'snowflake' | 'bigquery' | 'cassandra' | 'duckdb'

export declare const DIALECT_LEXER_RULES: Readonly<Record<DialectLexerKey, DialectLexerRule>>
export declare function getDialectLexerRules(dialect?: DatabaseDriverType | (string & {})): DialectLexerRule
export declare function usesBackslashAndHash(dialect?: DatabaseDriverType): boolean
export declare function supportsNestedBlockComments(dialect?: DatabaseDriverType): boolean
export declare function supportsDollarQuoting(dialect?: DatabaseDriverType): boolean
export declare function supportsBracketIdentifiers(dialect?: DatabaseDriverType): boolean
export declare function supportsSlashLineComments(dialect?: DatabaseDriverType): boolean
export declare function scanBracketIdentEnd(
  sql: string,
  start: number,
  allowDoubling?: boolean
): { end: number; closed: boolean }
export interface MongoJsToken {
  kind: 'ws' | 'comment' | 'string' | 'regex' | 'punct' | 'ident' | 'number' | 'op'
  end: number
  text: string
  nextPrevKind: string
}
export declare function advanceMongoJsToken(
  text: string,
  index: number,
  prevKind: string
): MongoJsToken
export declare function matchMysqlExecCommentPrefix(
  sql: string,
  index: number,
  dialect?: DialectLexerKey
): number
export declare function isPostgresEscapeStringStart(
  sql: string,
  index: number,
  dialect?: DialectLexerKey
): boolean
export declare function isDashLineCommentStart(
  sql: string,
  index: number,
  dialect?: DialectLexerKey
): boolean
export declare function quoteIdentForDialect(ident: string, dialect: DatabaseDriverType): string
export declare function quoteTableReference(tableName: string, dialect: DatabaseDriverType): string
export declare function normalizeJsonValue(value: unknown): unknown
export declare function formatSqlBinaryLiteral(hex: string, dialect: DatabaseDriverType): string
export declare function formatSqlLiteral(value: unknown, dialect: DatabaseDriverType): string
export declare function isIdentStartChar(code: number): boolean
export declare function isIdentContChar(code: number): boolean
export declare function matchDollarQuoteTag(
  sql: string,
  index: number,
  allowTagged?: boolean
): string | null
export declare function scanOracleQuoteEnd(
  sql: string,
  index: number,
  dialect?: DialectLexerKey
): { end: number; closed: boolean } | null
export declare function scanQuotedSegmentEnd(
  sql: string,
  start: number,
  quoteChar: string,
  allowBackslashEscape: boolean
): { end: number; closed: boolean }
export declare function scanLineCommentEnd(
  sql: string,
  start: number,
  stopAtCr?: boolean
): number
export declare function hasBareCrInLineComment(
  sql: string,
  dialect?: DialectLexerKey
): boolean
export declare function scanBlockCommentWithState(
  sql: string,
  start: number,
  nested?: boolean
): { end: number; closed: boolean }
export declare function scanBlockCommentEnd(sql: string, start: number, nested?: boolean): number
export declare function splitMssqlBatches(script: string): string[]
export declare function matchMssqlShowplanDirective(
  sql: string,
  phase?: 'ON' | 'OFF'
): 'SHOWPLAN_ALL' | 'SHOWPLAN_TEXT' | 'SHOWPLAN_XML' | null
export declare function isMssqlShowplanBatchHead(sql: string): boolean
export declare function splitExplainTargetStatements(
  sql: string,
  dialect?: DatabaseDriverType
): string[]
export declare function splitOracleSlashChunks(script: string): string[]
export declare function splitSqlStatements(
  script: string,
  dialect?: DialectLexerKey
): SqlStatementSlice[]
export declare function findStatementAtOffset(
  script: string,
  offset: number,
  dialect?: DatabaseDriverType
): string
export declare function isolateActiveSqlStatement(
  prefix: string,
  suffix: string,
  dialect?: DatabaseDriverType
): IsolatedAiSqlStatement

export declare function isSqlClauseColumnContext(
  before: string,
  dialect?: DatabaseDriverType
): boolean

export type SqlExecutionMode = 'caret' | 'all' | 'explain'

export interface SqlSelectionRange {
  from: number
  to: number
  head?: number
  empty?: boolean
}

export interface SqlExecutionRange {
  from: number
  to: number
  sql: string
  originalSlice: string
}

export interface SqlReplaceTarget {
  from: number
  to: number
  originalSlice?: string
  fallbackSql?: string
  statementIndex?: number
  totalStatements?: number
  preserveOtherStatements?: boolean
}

export interface SqlReplacementEdit {
  from: number
  to: number
  insert: string
}

export declare function resolveSqlExecutionSpan(
  docText: string,
  selection?: SqlSelectionRange | null,
  mode?: SqlExecutionMode,
  dialect?: DatabaseDriverType
): SqlExecutionRange | null

export declare function resolveSqlReplacementSpan(
  docText: string,
  target: SqlReplaceTarget | null | undefined,
  nextSql: string,
  dialect?: DatabaseDriverType
): SqlReplacementEdit | null

export declare function remapSqlTargetRange<T extends { from: number; to: number } | null | undefined>(
  target: T,
  editFrom: number,
  editTo: number,
  insertLen: number
): T
export declare function stripLeadingSqlComments(
  sql: string,
  dialect?: DialectLexerKey
): string
export interface StripCommentsDetailedOptions {
  preserveMysqlExecComments?: boolean
  preserveLiterals?: boolean
  literalPlaceholder?: string
  identPlaceholder?: string
  backslashOverride?: boolean
}
export interface StripCommentsDetailedResult {
  text: string
  hasUnclosedQuote: boolean
  hasUnclosedComment: boolean
  endsInLineComment: boolean
}
export declare function stripCommentsAndLiteralsDetailed(
  sql: string,
  dialect?: DialectLexerKey,
  options?: StripCommentsDetailedOptions
): StripCommentsDetailedResult
export declare function stripCommentsAndLiterals(
  sql: string,
  dialect?: DialectLexerKey,
  preserveMysqlExecComments?: boolean
): string
export declare function stripSqlCommentsOnly(
  sql: string,
  dialect?: DatabaseDriverType
): string
export declare function containsDdlStatement(
  sql: string,
  dialect?: DatabaseDriverType
): boolean

export declare const KNOWN_SQL_DEFAULT_KEYWORDS: RegExp
export declare const FORBIDDEN_DEFAULT_TOKENS: RegExp
export declare const FORBIDDEN_SUBQUERY_VERBS: RegExp

export declare function findTopLevelPostgresCastIndex(input: string): number
export declare function hasBalancedParens(input: string, singleOuterGroupOnly?: boolean): boolean
export declare function isNumericOrBooleanTypeName(dataType: string): boolean
export declare function normalizeSqlDefaultExpression(
  rawDefault: string,
  dataType?: string
): string
export declare function isSqliteNonConstantDefault(rawDefault: string): boolean
export declare function formatSqliteDefaultExpression(rawExpr: string): string
export declare function normalizeDialectDefaultExpression(
  rawDefault: string,
  dataType?: string,
  dialect?: DatabaseDriverType
): string
export declare function validateColumnTypeSpec(rawType: string): string
export declare function formatSql(sql: string, dialect?: DatabaseDriverType): string

export interface SqliteTriggerReferenceAnalysis {
  referencesOrigTableInBody: boolean
  onTargetTable: string | null
  onTargetMatchesOrigTable: boolean
  referencedIdents: string[]
}

export declare function analyzeSqliteTriggerReferences(
  triggerSql: string,
  origTable: string,
  identCandidates?: readonly string[]
): SqliteTriggerReferenceAnalysis

export interface DialectTemplateColumn {
  name: string
  type?: string
  nativeType?: string
  isPrimaryKey?: boolean
  isAutoIncrement?: boolean
}

export declare function buildDialectTableRef(
  dialect: DatabaseDriverType | (string & {}) | undefined,
  schema: string | undefined,
  table: string
): string

export declare function buildDialectSelectPreview(
  dialect: DatabaseDriverType | (string & {}) | undefined,
  schema: string | undefined,
  table: string,
  limit?: number,
  whereClause?: string
): string

export declare function buildDialectCountQuery(
  dialect: DatabaseDriverType | (string & {}) | undefined,
  schema: string | undefined,
  table: string
): string

export declare function buildDialectQueryTemplate(
  kind: 'select' | 'insert' | 'update' | (string & {}),
  dialect: DatabaseDriverType | (string & {}) | undefined,
  schema: string | undefined,
  table: string,
  columns?: readonly DialectTemplateColumn[],
  primaryKey?: readonly string[]
): string
