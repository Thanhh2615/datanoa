import {
  getDialectLexerRules, hasBareCrInLineComment, isPostgresEscapeStringStart, matchDollarQuoteTag, matchMysqlExecCommentPrefix,
  scanBlockCommentEnd, scanBracketIdentEnd, scanLineCommentEnd, scanOracleQuoteEnd,
  scanQuotedSegmentEnd, splitMssqlBatches, splitOracleSlashChunks,
  splitSqlStatements, stripCommentsAndLiteralsDetailed, stripLeadingSqlComments,
} from '../../shared-sql-core.js'
import { analyzeDangerousSql } from '../../shared-sql-safety.js'

export type McpSqlDialect =
  | 'postgres' | 'cockroachdb' | 'mysql' | 'mariadb' | 'mssql' | 'oracle'
  | 'clickhouse' | 'sqlite' | 'libsql' | 'd1'

type Failure = { ok: false; code: 'INVALID_SQL' | 'QUERY_BLOCKED'; reason: string }
type Token = { kind: 'word' | 'identifier' | 'literal' | 'number' | 'symbol'; value: string; depth: number }

const lexerOptions = {
  preserveMysqlExecComments: true,
  literalPlaceholder: ' __STR__ ',
  identPlaceholder: ' __ID__ ',
}
const readKinds = new Set(['SELECT', 'WITH', 'VALUES', 'TABLE', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN'])
const mutatingWords = new Set(
  ('INSERT UPDATE DELETE MERGE UPSERT CREATE ALTER DROP TRUNCATE RENAME GRANT REVOKE EXEC EXECUTE CALL COPY LOAD ' +
   'IMPORT EXPORT VACUUM REINDEX CLUSTER LOCK UNLOCK BEGIN START COMMIT ROLLBACK SAVEPOINT RELEASE PREPARE DEALLOCATE ' +
   'LISTEN NOTIFY ATTACH DETACH KILL SHUTDOWN INSTALL UNINSTALL').split(' '),
)
const mssqlReadBlockedWords = new Set(
  ('DBCC RECONFIGURE BACKUP RESTORE SETUSER DISABLE ENABLE PRINT RAISERROR THROW WAITFOR WRITETEXT UPDATETEXT ' +
   'READTEXT BULK OPENROWSET OPENDATASOURCE OPENQUERY OPENXML USE CHECKPOINT DENY REVERT RECEIVE ' +
   'WHILE CONTINUE GOTO DECLARE IF').split(' '),
)
const writeControls = new Set(
  ('BEGIN START COMMIT ROLLBACK SAVEPOINT RELEASE SHUTDOWN KILL SYSTEM INSTALL UNINSTALL ' +
   'LOCK UNLOCK PREPARE ABORT ' +
   'DECLARE EXEC EXECUTE CALL DO COPY LOAD ATTACH DETACH').split(' '),
)
const openingOnlyWriteControls = new Set(
  ('RESET DISCARD DEALLOCATE LISTEN NOTIFY FLUSH PURGE BINLOG HANDLER XA').split(' '),
)
const allowedWriteOpeningVerbs = new Set(
  ('INSERT UPDATE DELETE MERGE REPLACE UPSERT CREATE ALTER DROP TRUNCATE RENAME GRANT REVOKE COMMENT WITH SELECT').split(' '),
)
const mssqlDangerousProcs = new Set(
  ('SP_EXECUTESQL SP_CONFIGURE SP_OACREATE SP_OAMETHOD SP_ADDEXTENDEDPROC SP_EXECUTE_EXTERNAL_SCRIPT ' +
   'XP_CMDSHELL XP_REGREAD XP_REGWRITE XP_DIRTREE XP_FILEEXIST XP_SUBDIRS XP_FIXEDDRIVES').split(' '),
)
const mssqlWriteBlockedWords = new Set(
  ('DBCC RECONFIGURE BACKUP RESTORE SETUSER REVERT DISABLE ENABLE PRINT RAISERROR THROW WAITFOR ' +
   'WRITETEXT UPDATETEXT READTEXT BULK OPENROWSET OPENDATASOURCE OPENQUERY OPENXML CHECKPOINT USE DENY RECEIVE ' +
   'WHILE CONTINUE GOTO').split(' '),
)
const topLevelWriteVerbs = new Set(
  ('INSERT UPDATE DELETE MERGE CREATE ALTER DROP TRUNCATE RENAME GRANT REVOKE').split(' '),
)
const stateChangingFunctions = new Set(
  ('nextval setval set_config pg_advisory_lock pg_advisory_lock_shared pg_try_advisory_lock pg_try_advisory_lock_shared ' +
   'pg_advisory_xact_lock pg_advisory_xact_lock_shared pg_try_advisory_xact_lock pg_try_advisory_xact_lock_shared ' +
   'pg_advisory_unlock pg_advisory_unlock_shared pg_advisory_unlock_all ' +
   'pg_notify pg_switch_wal pg_create_restore_point pg_start_backup pg_stop_backup pg_backup_start pg_backup_stop ' +
   'pg_create_physical_replication_slot pg_create_logical_replication_slot pg_drop_replication_slot ' +
   'pg_copy_physical_replication_slot pg_copy_logical_replication_slot ' +
   'pg_replication_slot_advance pg_logical_slot_get_changes pg_logical_slot_get_binary_changes pg_logical_emit_message ' +
   'pg_stat_reset pg_stat_reset_shared pg_stat_reset_single_table_counters pg_stat_reset_single_function_counters pg_stat_reset_slru ' +
   'pg_sync_replication_slots pg_log_standby_snapshot pg_wal_replay_pause pg_wal_replay_resume ' +
   'pg_promote get_lock release_lock release_all_locks').split(' '),
)
/** Read-only members of the otherwise state-changing `pg_replication_origin_*` family (fail-closed allowlist). */
const readOnlyPgReplicationOriginFunctions = new Set([
  'pg_replication_origin_oid', 'pg_replication_origin_progress',
  'pg_replication_origin_session_is_setup', 'pg_replication_origin_session_progress',
])

function isPostgresStateChangingFunction(name: string): boolean {
  if (name.startsWith('pg_replication_origin_')) return !readOnlyPgReplicationOriginFunctions.has(name)
  return name.startsWith('pg_background_') ||
    name.startsWith('pg_stat_reset') ||
    (name.startsWith('pg_copy_') && name.endsWith('_replication_slot'))
}

const postgresOutside = new Set(
  ('pg_read_file pg_read_binary_file pg_file_write pg_file_unlink pg_file_rename pg_file_sync ' +
   'pg_ls_dir pg_ls_logdir pg_ls_waldir pg_ls_tmpdir pg_ls_archive_statusdir ' +
   'pg_ls_logicalsnapdir pg_ls_logicalmapdir pg_ls_replslotdir pg_stat_file pg_execute_server_program ' +
   'dblink dblink_exec dblink_connect dblink_connect_u dblink_send_query dblink_get_result ' +
   'lo_import lo_export lo_get lo_put lo_from_bytea lo_create lo_creat lo_open lo_truncate lo_truncate64 lowrite lo_unlink ' +
   'pg_terminate_backend pg_cancel_backend pg_reload_conf pg_rotate_logfile pg_sleep pg_sleep_for pg_sleep_until ' +
   'pg_log_backend_memory_contexts pg_export_snapshot ' +
   'query_to_xml query_to_xmlschema query_to_xml_and_xmlschema ' +
   'table_to_xml table_to_xmlschema table_to_xml_and_xmlschema ' +
   'database_to_xml database_to_xmlschema database_to_xml_and_xmlschema ' +
   'brin_summarize_new_values gin_clean_pending_list force_panic').split(' '),
)
const mysqlOutside = new Set(['load_file', 'sleep', 'benchmark', 'get_lock', 'release_lock', 'release_all_locks'])
const sqliteOutside = new Set(['load_extension', 'sqlite_load_extension', 'fts3_tokenizer', 'edit', 'readfile', 'writefile'])
const mssqlOutside = new Set([
  'openrowset', 'opendatasource', 'openquery', 'openxml', 'sp_execute_external_script',
  'fn_xe_file_target_read_file', 'fn_get_audit_file', 'fn_trace_gettable', 'fn_dump_dblog',
])
const clickhouseOutside = new Set(
  ('url urlcluster remote remotesecure s3 s3cluster hdfs hdfscluster file filecluster jdbc odbc mysql postgresql ' +
   'sqlite mongodb redis azureblobstorage azureblobstoragecluster cosn oss executable executablepool ' +
   'iceberg icebergcluster icebergs3 icebergs3cluster icebergazure icebergazurecluster iceberglocal iceberghdfs ' +
   'iceberghdfscluster deltalake deltalakecluster hudi cluster clusterallreplicas gcs hive paimon ' +
   'meilisearch sleep sleepeachrow').split(' '),
)
const oracleOutside = new Set(
  ('utl_file utl_http utl_tcp utl_smtp utl_inaddr dbms_lob dbms_pipe dbms_sql dbms_scheduler dbms_job ' +
   'dbms_sys_sql dbms_xmlgen dbms_xmlquery dbms_xmlstore dbms_ldap dbms_ldap_utl dbms_session ' +
   'dbms_lock dbms_utility dbms_java ctx_ddl httpuritype uritype dburitype xdburitype').split(' '),
)
const outsideFunctions: Record<McpSqlDialect, ReadonlySet<string>> = {
  postgres: postgresOutside, cockroachdb: postgresOutside, mysql: mysqlOutside, mariadb: mysqlOutside,
  mssql: mssqlOutside, oracle: oracleOutside, clickhouse: clickhouseOutside,
  sqlite: sqliteOutside, libsql: sqliteOutside, d1: sqliteOutside,
}
const safePragmas = new Set([
  'table_info', 'table_xinfo', 'table_list', 'index_list', 'index_info', 'index_xinfo', 'foreign_key_list',
  'database_list', 'collation_list',
])

function invalid(reason: string): Failure {
  return { ok: false, code: 'INVALID_SQL', reason }
}

function blocked(reason: string): Failure {
  return { ok: false, code: 'QUERY_BLOCKED', reason }
}

function hasAmbiguousMysqlComment(sql: string, dialect: 'mysql' | 'mariadb'): boolean {
  const segments = /--|#|\/\*|['"\x60]/g
  for (let match = segments.exec(sql); match; match = segments.exec(sql)) {
    const { 0: marker, index } = match
    if (marker === '--' && /^[^\x00-\x20\x7f]/.test(sql.slice(index + 2, index + 3))) return true
    if (marker === '--' || marker === '#') {
      segments.lastIndex = scanLineCommentEnd(sql, index + (marker === '#' ? -1 : 0), false)
    } else if (marker === '/*') {
      if (matchMysqlExecCommentPrefix(sql, index, dialect) > 0) return true
      const end = scanBlockCommentEnd(sql, index, false)
      if (sql[index + 2] === '+') {
        const hintBody = sql.slice(index + 3, Math.max(index + 3, end - 2))
        if (/\b(?:SET_VAR|MAX_EXECUTION_TIME|RESOURCE_GROUP)\b/i.test(hintBody)) return true
      }
      segments.lastIndex = end
    } else {
      segments.lastIndex = scanQuotedSegmentEnd(sql, index, marker, marker !== '\x60').end
    }
  }
  return false
}

function splitAndValidateSingleStatement(sql: string, dialect: McpSqlDialect): Failure | { ok: true; sql: string } {
  if (hasBareCrInLineComment(sql, dialect)) {
    return blocked('Bare carriage return inside line comment is restricted')
  }
  const stripped = stripCommentsAndLiteralsDetailed(sql, dialect, lexerOptions)
  if (stripped.hasUnclosedQuote || stripped.hasUnclosedComment) return invalid('Unclosed string literal or comment')
  if (!stripped.text.replace(/[;\s]/g, '') || sql.includes('\0')) return invalid('A SQL statement is required')
  if (dialect === 'mysql' || dialect === 'mariadb') {
    const alternate = stripCommentsAndLiteralsDetailed(sql, dialect, { ...lexerOptions, backslashOverride: false })
    if (alternate.hasUnclosedQuote || alternate.hasUnclosedComment || alternate.text !== stripped.text) {
      return blocked('SQL depends on the session quoting mode')
    }
    if (hasAmbiguousMysqlComment(sql, dialect)) return blocked('Ambiguous or executable MySQL comment')
    if (/\bDELIMITER\b/i.test(stripped.text) && /^\s*DELIMITER\b/im.test(stripped.text)) {
      return blocked('SQL client directives are restricted')
    }
  }
  const chunks = dialect === 'mssql' ? splitMssqlBatches(sql)
    : dialect === 'oracle' ? splitOracleSlashChunks(sql) : [sql]
  if (chunks.length !== 1 || (dialect === 'mssql' && chunks[0] !== sql.trim())) {
    return blocked('Only one SQL statement is allowed')
  }
  const statements = splitSqlStatements(chunks[0], dialect)
  if (!statements.length) return invalid('A SQL statement is required')
  if (statements.length !== 1) return blocked('Only one SQL statement is allowed')
  const singleSql = stripLeadingSqlComments(statements[0].text, dialect)
  return singleSql.trim() ? { ok: true, sql: singleSql.trim() } : invalid('A SQL statement is required')
}

function readQuotedToken(text: string, start: number, dialect: McpSqlDialect, rules: ReturnType<typeof getDialectLexerRules>) {
  if (isPostgresEscapeStringStart(text, start, dialect)) {
    return { end: scanQuotedSegmentEnd(text, start + 1, "'", true).end, kind: 'literal' } as const
  }
  const oracleQuote = scanOracleQuoteEnd(text, start, dialect)
  if (oracleQuote) return { end: oracleQuote.end, kind: 'literal' } as const
  const ch = text[start]
  if (ch === '$' && rules.dollarQuoting) {
    const tag = matchDollarQuoteTag(text, start)
    if (tag !== null) {
      const close = text.indexOf(tag, start + tag.length)
      return { end: close < 0 ? text.length : close + tag.length, kind: 'literal' } as const
    }
  }
  if (ch === "'") {
    return { end: scanQuotedSegmentEnd(text, start, ch, rules.backslashEscapesSingleQuote).end, kind: 'literal' } as const
  }
  if (ch === '[' && rules.bracketIdentifiers !== 'none') {
    return { end: scanBracketIdentEnd(text, start, rules.bracketIdentifiers === 'doubling').end, kind: 'identifier', delimiter: ']' } as const
  }
  if (ch === '"' || (ch === '\x60' && rules.backtickIdentifiers)) {
    return {
      end: scanQuotedSegmentEnd(text, start, ch, ch === '"' && rules.backslashEscapesDoubleQuote).end,
      kind: 'identifier', delimiter: ch,
    } as const
  }
}

function inspectTokens(text: string, dialect: McpSqlDialect): Token[] {
  const rules = getDialectLexerRules(dialect)
  const tokens: Token[] = []
  const numberRe = /(?:0x[0-9a-f]+|\d+(?:\.\d*)?(?:e[+-]?\d+)?)/iy
  const leadingDotNumberRe = /\.\d+(?:e[+-]?\d+)?/iy
  const word = /[\p{L}\p{N}\p{M}_$]+/uy
  let depth = 0
  for (let i = 0; i < text.length;) {
    const ch = text[i]
    if (/\s/u.test(ch)) {
      i++
      continue
    }
    if (rules.postgresEscapeString && /^u&"$/i.test(text.slice(i, i + 3))) {
      tokens.push({ kind: 'symbol', value: 'U&', depth })
      i += 2
      continue
    }
    const quoted = readQuotedToken(text, i, dialect, rules)
    if (quoted) {
      const value = quoted.kind === 'literal' ? '' : text.slice(i + 1, quoted.end - 1)
        .replaceAll(quoted.delimiter.repeat(2), quoted.delimiter).toUpperCase()
      tokens.push({ kind: quoted.kind, value, depth })
      i = quoted.end
      continue
    }
    if (ch >= '0' && ch <= '9') {
      numberRe.lastIndex = i
      const numMatch = numberRe.exec(text)
      if (numMatch) {
        tokens.push({ kind: 'number', value: numMatch[0].toUpperCase(), depth })
        i = numberRe.lastIndex
        continue
      }
    }
    if (ch === '.' && i + 1 < text.length && text[i + 1] >= '0' && text[i + 1] <= '9') {
      const prevKind = tokens[tokens.length - 1]?.kind
      if (prevKind !== 'word' && prevKind !== 'identifier') {
        leadingDotNumberRe.lastIndex = i
        const dotNum = leadingDotNumberRe.exec(text)
        if (dotNum) {
          tokens.push({ kind: 'number', value: dotNum[0].toUpperCase(), depth })
          i = leadingDotNumberRe.lastIndex
          continue
        }
      }
    }
    word.lastIndex = i
    const match = word.exec(text)
    if (match) {
      tokens.push({ kind: 'word', value: match[0].toUpperCase(), depth })
      i = word.lastIndex
      continue
    }
    if (ch === ')') depth--
    tokens.push({ kind: 'symbol', value: ch, depth })
    if (ch === '(') depth++
    i++
  }
  return tokens
}

function wordAt(tokens: Token[], index: number): string | undefined {
  const token = tokens[index]
  return token?.kind === 'word' ? token.value : undefined
}

function isSymbol(token: Token | undefined, symbol: string): boolean {
  return token?.kind === 'symbol' && token.value === symbol
}

function isQualifiedMember(tokens: Token[], index: number): boolean {
  if (!isSymbol(tokens[index - 1], '.')) return false
  const qualifier = tokens[index - 2]
  return qualifier?.kind === 'identifier' || qualifier?.kind === 'word'
}

const aliasTerminators = new Set([
  'FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET',
  'UNION', 'INTERSECT', 'EXCEPT', 'WINDOW', 'QUALIFY',
])
/** T-SQL only: LIMIT/OFFSET/WINDOW/QUALIFY are not reserved there and are valid cursor/alias names. */
const mssqlAliasTerminators = new Set([
  'FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'UNION', 'INTERSECT', 'EXCEPT',
])

function isBenignAliasTerminator(token: Token | undefined, dialect?: McpSqlDialect): boolean {
  if (!token) return true
  if (token.kind === 'symbol') return token.value === ',' || token.value === ')'
  const terminators = dialect === 'mssql' ? mssqlAliasTerminators : aliasTerminators
  return token.kind === 'word' && terminators.has(token.value)
}

/** `CREATE [OR ALTER] | ALTER  PROC[EDURE] | TRIGGER | FUNCTION ...` — a T-SQL module body follows `AS`. */
function isMssqlModuleDefinition(tokens: Token[], opening: number, operation: string): boolean {
  if (operation !== 'CREATE' && operation !== 'ALTER') return false
  const objectIdx = wordAt(tokens, opening + 1) === 'OR' && wordAt(tokens, opening + 2) === 'ALTER'
    ? opening + 3
    : opening + 1
  const objectKind = wordAt(tokens, objectIdx)
  return objectKind === 'PROCEDURE' || objectKind === 'PROC' || objectKind === 'TRIGGER' || objectKind === 'FUNCTION'
}

function skipOracleDbLink(tokens: Token[], start: number): number {
  let j = start
  const tok = tokens[j]
  if (!tok) return j
  if (tok.kind === 'word' && tok.value.startsWith('@')) {
    j++
  } else if (isSymbol(tok, '@') && (tokens[j + 1]?.kind === 'word' || tokens[j + 1]?.kind === 'identifier')) {
    j += 2
  } else {
    return j
  }
  while (isSymbol(tokens[j], '.') && (tokens[j + 1]?.kind === 'word' || tokens[j + 1]?.kind === 'identifier')) {
    j += 2
  }
  return j
}

function inspectFunctionCalls(tokens: Token[], match: (name: string, qualified: boolean) => boolean): boolean {
  return tokens.some((token, i) => {
    if (token.kind !== 'word' && token.kind !== 'identifier') return false
    const directCallPos = skipOracleDbLink(tokens, i + 1)
    if (isSymbol(tokens[directCallPos], '(')) return match(token.value.toLowerCase(), false)
    if (!isSymbol(tokens[i + 1], '.')) return false
    const member = tokens[i + 2]
    if (member?.kind !== 'word' && member?.kind !== 'identifier') return false
    const memberCallPos = skipOracleDbLink(tokens, i + 3)
    return isSymbol(tokens[memberCallPos], '(') && match(token.value.toLowerCase(), true)
  })
}

const cockroachOutsideWords = new Set(['EXPORT', 'BACKUP', 'RESTORE', 'IMPORT', 'CHANGEFEED'])

function reachesOutsideDatabase(tokens: Token[], dialect: McpSqlDialect): boolean {
  const outside = outsideFunctions[dialect]
  if (inspectFunctionCalls(tokens, (name, qualified) => {
    if ((dialect === 'postgres' || dialect === 'cockroachdb') && name.startsWith('pg_background_')) {
      return true
    }
    if (qualified) return dialect === 'oracle' && outside.has(name)
    return outside.has(name) || (dialect === 'mssql' && /^(?:xp_|sp_oa)/.test(name))
  })) return true
  return tokens.some((token, i) => {
    const word = wordAt(tokens, i)
    const next = wordAt(tokens, i + 1)
    if (dialect === 'oracle') {
      if (isSymbol(token, '@') && (tokens[i + 1]?.kind === 'word' || tokens[i + 1]?.kind === 'identifier')) {
        return true
      }
      return (token.kind === 'word' || token.kind === 'identifier') && outside.has(token.value.toLowerCase()) &&
        isSymbol(tokens[i + 1], '.') && (tokens[i + 2]?.kind === 'word' || tokens[i + 2]?.kind === 'identifier')
    }
    if (dialect === 'mssql') {
      return word === 'WAITFOR' ||
        ((token.kind === 'word' || token.kind === 'identifier') && /^(?:XP_|SP_OA|SP_EXECUTE_EXTERNAL_SCRIPT$)/.test(token.value))
    }
    if (dialect === 'sqlite' || dialect === 'libsql' || dialect === 'd1') {
      return word === 'VACUUM' && tokens.slice(i + 1).some((_, offset) => wordAt(tokens, i + 1 + offset) === 'INTO')
    }
    if (dialect === 'cockroachdb') {
      return Boolean(word && !isQualifiedMember(tokens, i) && cockroachOutsideWords.has(word))
    }
    if (dialect === 'clickhouse') {
      if (word && !isQualifiedMember(tokens, i) && (word === 'BACKUP' || word === 'RESTORE')) return true
      return (word === 'INTO' && (next === 'OUTFILE' || next === 'DUMPFILE')) || (word === 'LOAD' && next === 'DATA')
    }
    if (dialect !== 'mysql' && dialect !== 'mariadb') return false
    return (word === 'INTO' && (next === 'OUTFILE' || next === 'DUMPFILE')) ||
      (word === 'LOAD' && next === 'DATA')
  })
}

function inspectStatement(sql: string, dialect: McpSqlDialect) {
  return inspectTokens(stripCommentsAndLiteralsDetailed(sql, dialect, { preserveLiterals: true }).text, dialect)
}

function isRestrictedSyntax(token: Token, dialect: McpSqlDialect): boolean {
  return isSymbol(token, ';') || isSymbol(token, 'U&') ||
    (dialect === 'clickhouse' && token.kind === 'identifier' && token.value.includes('\\'))
}

function firstVerbIndex(tokens: Token[]): number {
  const first = tokens.findIndex((token) => !isSymbol(token, '('))
  return first === -1 ? tokens.length : first
}

function isSafePragma(tokens: Token[], dialect: McpSqlDialect): boolean {
  if (dialect !== 'sqlite' && dialect !== 'libsql' && dialect !== 'd1') return false
  const nameIndex = isSymbol(tokens[2], '.') ? 3 : 1
  const name = tokens[nameIndex]
  const schema = tokens[1]
  if (!name || (name.kind !== 'identifier' && name.kind !== 'word') || !safePragmas.has(name.value.toLowerCase()) ||
    (nameIndex === 3 && schema?.kind !== 'identifier' && schema?.kind !== 'word')) return false
  const tail = tokens.slice(nameIndex + 1)
  if (tail.length === 0) return true
  return name.value !== 'DATABASE_LIST' && name.value !== 'COLLATION_LIST' && tail.length === 3 &&
    isSymbol(tail[0], '(') && isSymbol(tail[2], ')') && tail[1].kind !== 'symbol'
}

const explainOptions = new Set([
  'ANALYZE', 'ANALYSE', 'VERBOSE', 'QUERY', 'PLAN', 'FOR', 'EXTENDED', 'PARTITIONS',
  'FORMAT', 'JSON', 'TREE', 'TRADITIONAL', 'TEXT', 'SYNTAX', 'AST', 'PIPELINE', 'ESTIMATE', 'QUERY_TREE',
])

function explainTarget(tokens: Token[], opening: number): { index: number; analyze: boolean } {
  let index = opening + 1
  let analyze = false
  const optionGroup = isSymbol(tokens[index], '(') && !readKinds.has(wordAt(tokens, index + 1) ?? '')
  if (optionGroup) {
    const end = tokens.findIndex((token, i) => i > index && token.depth === tokens[index].depth && isSymbol(token, ')'))
    if (end < 0) return { index: tokens.length, analyze: false }
    analyze = tokens.slice(index + 1, end).some(({ kind, value }) =>
      (kind === 'word' || kind === 'identifier') && /^ANALY[ZS]E$/.test(value))
    index = end + 1
  }
  while (index < tokens.length && (
    explainOptions.has(wordAt(tokens, index) ?? '') || isSymbol(tokens[index], '=') || isSymbol(tokens[index], '(')
  )) {
    analyze ||= /^ANALY[ZS]E$/.test(wordAt(tokens, index) ?? '')
    index++
  }
  return { index, analyze }
}

function isMssqlServiceBrokerToken(tokens: Token[], i: number): boolean {
  const word = wordAt(tokens, i)
  if (!word) return false
  const next = wordAt(tokens, i + 1)
  if (word === 'RECEIVE') return true
  if (word === 'SEND') {
    return next === 'CONVERSATION' || (next === 'ON' && wordAt(tokens, i + 2) === 'CONVERSATION')
  }
  if (word === 'END' || word === 'MOVE') {
    return next === 'CONVERSATION'
  }
  if (word === 'GET') {
    return next === 'CONVERSATION' && wordAt(tokens, i + 2) === 'GROUP'
  }
  return false
}

function isMssqlBlockedStatementToken(tokens: Token[], i: number): boolean {
  if (isMssqlServiceBrokerToken(tokens, i)) return true
  const word = wordAt(tokens, i)
  if (!word) return false
  const next = wordAt(tokens, i + 1)
  const next2 = wordAt(tokens, i + 2)
  const next3 = wordAt(tokens, i + 3)
  if (word === 'SAVE') {
    return next === 'TRAN' || next === 'TRANSACTION'
  }
  if (word === 'ADD') {
    return (
      next === 'SIGNATURE' ||
      (next === 'COUNTER' && next2 === 'SIGNATURE') ||
      (next === 'SENSITIVITY' && next2 === 'CLASSIFICATION')
    )
  }
  if (word === 'OPEN' || word === 'CLOSE') {
    return (
      (next === 'SYMMETRIC' && next2 === 'KEY') ||
      (next === 'MASTER' && next2 === 'KEY') ||
      (next === 'ALL' && next2 === 'SYMMETRIC' && next3 === 'KEYS')
    )
  }
  return false
}

function isMutatingReadToken(tokens: Token[], i: number, dialect: McpSqlDialect): boolean {
  const token = tokens[i]
  const qualified = isQualifiedMember(tokens, i)
  if (qualified && (token?.kind === 'word' || token?.kind === 'identifier') && token.value === 'NEXTVAL') {
    return true
  }
  const word = wordAt(tokens, i)
  if (!word) return false
  const next = wordAt(tokens, i + 1)
  const prevWord = wordAt(tokens, i - 1)
  if (mutatingWords.has(word) || word === 'INTO') return true
  if (word === 'NEXT' && next === 'VALUE' && wordAt(tokens, i + 2) === 'FOR') return true
  if (dialect === 'mssql' && (/^(?:UPDLOCK|XLOCK|TABLOCKX)$/.test(word) ||
    (!qualified && (mssqlReadBlockedWords.has(word) || isMssqlBlockedStatementToken(tokens, i))))) return true
  if (dialect === 'clickhouse' && word === 'SETTINGS') {
    return !qualified && !(prevWord === 'AS' && isBenignAliasTerminator(tokens[i + 1]))
  }
  if (word === 'REPLACE') return next === 'INTO'
  if (word === 'SET') {
    if (dialect === 'mssql') return !qualified
    return (
      next === 'TRANSACTION' ||
      next === 'SESSION' ||
      next === 'GLOBAL' ||
      next === 'PERSIST' ||
      next === 'PERSIST_ONLY' ||
      next === 'AUTOCOMMIT' ||
      (isSymbol(tokens[i + 1], '@') && isSymbol(tokens[i + 2], '@'))
    )
  }
  if (word === 'FOR') return next === 'SHARE' || (next === 'KEY' && wordAt(tokens, i + 2) === 'SHARE')
  return word === 'DO' && (isSymbol(tokens[i - 1], '(') || isSymbol(tokens[i - 1], ';'))
}

/**
 * Reserved keywords (in every supported dialect) that can never be a bare alias or column name, so a
 * `(` right after them is always an operand/subquery position. Non-reserved T-SQL words
 * (`NEXT`, `FIRST`, `OFFSET`, `USING`, `APPLY`, `LIMIT`, ...) are deliberately absent: they are only
 * accepted through `isGrammaticalContextualIntroducer`.
 */
const subqueryIntroducerWords = new Set([
  'SELECT', 'DISTINCT', 'ALL', 'TOP', 'FROM', 'JOIN',
  'WHERE', 'AND', 'OR', 'NOT', 'IN', 'EXISTS', 'ANY', 'SOME', 'HAVING',
  'ON', 'WHEN', 'THEN', 'ELSE', 'CASE', 'BETWEEN', 'LIKE', 'BY',
  'SET', 'VALUES', 'RETURN', 'OVER', 'COLLATE',
])

const subqueryIntroducerSymbols = new Set([
  '(', ',', '=', '<', '>', '!', '+', '-', '*', '/', '%', '&', '|', '^', '~', ':',
])

function findMatchingCloseParen(tokens: Token[], openParenIdx: number): number {
  const depth = tokens[openParenIdx]?.depth ?? 0
  for (let i = openParenIdx + 1; i < tokens.length; i++) {
    if (tokens[i].depth === depth && isSymbol(tokens[i], ')')) return i
  }
  return -1
}

function hasEarlierWordPairAtDepth(tokens: Token[], before: number, first: string, second: string | null): boolean {
  const depth = tokens[before]?.depth ?? 0
  for (let i = before - 1; i >= 0; i--) {
    const token = tokens[i]
    if (token.depth < depth) return false
    if (token.depth !== depth || wordAt(tokens, i) !== first) continue
    if (second === null || wordAt(tokens, i + 1) === second) return true
  }
  return false
}

/**
 * Strict grammatical predicate for non-reserved T-SQL words that may legally introduce a subquery
 * operand. Anything that does not match the exact production (including `AS <word>` aliases and bare
 * column references) is treated as a statement boundary, i.e. a stacked batch.
 */
function isGrammaticalContextualIntroducer(tokens: Token[], wordIdx: number, openParenIdx: number): boolean {
  const word = wordAt(tokens, wordIdx)
  const prev = wordAt(tokens, wordIdx - 1)
  if (prev === 'AS' || isQualifiedMember(tokens, wordIdx)) return false
  const closeIdx = findMatchingCloseParen(tokens, openParenIdx)
  const afterClose = closeIdx >= 0 ? wordAt(tokens, closeIdx + 1) : undefined
  const rowsAfter = afterClose === 'ROWS' || afterClose === 'ROW'
  if (word === 'NEXT' || word === 'FIRST') return prev === 'FETCH' && rowsAfter
  if (word === 'OFFSET') return rowsAfter && hasEarlierWordPairAtDepth(tokens, wordIdx, 'ORDER', 'BY')
  if (word === 'APPLY') return prev === 'CROSS' || prev === 'OUTER'
  if (word === 'USING') return hasEarlierWordPairAtDepth(tokens, wordIdx, 'MERGE', null)
  return false
}

function isSetOperatorBefore(tokens: Token[], index: number): boolean {
  const previous = wordAt(tokens, index - 1)
  const operator = previous === 'ALL' || previous === 'DISTINCT' ? wordAt(tokens, index - 2) : previous
  return operator === 'UNION' || operator === 'INTERSECT' || operator === 'EXCEPT'
}

function findLeadingParenAtDepth(tokens: Token[], index: number, targetDepth: number): number {
  let cursor = index - 1
  let sawParen = false
  while (cursor >= 0 && isSymbol(tokens[cursor], '(')) {
    sawParen = true
    if (tokens[cursor].depth === targetDepth) return cursor
    cursor--
  }
  return sawParen ? -1 : -1
}

const functionArgContinuationSymbols = new Set([
  ',', '=', '<', '>', '!', '+', '-', '*', '/', '%', '&', '|', '^',
])
const functionArgContinuationWords = new Set([
  'AS', 'AND', 'OR', 'IS', 'IN', 'NOT', 'LIKE', 'BETWEEN',
])

/**
 * Allows a scalar subquery as the first argument of a function/CAST call (`COALESCE((SELECT 1), 0)`,
 * `ISNULL((SELECT ...), 0)`, `CAST((SELECT 1) AS INT)`, `IIF((SELECT ...) > 0, 1, 0)`) without ever
 * opening a stacked double-paren batch bypass (`SELECT 1 AS limit\n((SELECT ...))`): a stacked T-SQL
 * parenthesized batch can never have `,`, `AS`, or an expression operator between inner `)` and outer `)`.
 */
function isFunctionCallSubqueryArg(
  tokens: Token[],
  openParenIdx: number,
  selectIdx: number,
): boolean {
  if (openParenIdx <= 0 || openParenIdx >= selectIdx - 1) return false
  const fnTok = tokens[openParenIdx - 1]
  if (!fnTok || (fnTok.kind !== 'word' && fnTok.kind !== 'identifier')) return false
  if (wordAt(tokens, openParenIdx - 2) === 'AS') return false
  const outerDepth = tokens[openParenIdx].depth
  let curClose = findMatchingCloseParen(tokens, selectIdx - 1)
  if (curClose < 0) return false
  while (
    curClose + 1 < tokens.length &&
    isSymbol(tokens[curClose + 1], ')') &&
    tokens[curClose + 1].depth > outerDepth
  ) {
    curClose++
  }
  const afterInner = tokens[curClose + 1]
  if (!afterInner || afterInner.depth <= outerDepth) return false
  if (afterInner.kind === 'symbol') return functionArgContinuationSymbols.has(afterInner.value)
  return afterInner.kind === 'word' && functionArgContinuationWords.has(afterInner.value)
}

function isLegitimateSubqueryParenPrefix(
  tokens: Token[],
  openParenIdx: number,
  allowAsForCteOrView: boolean,
  selectIdx?: number,
): boolean {
  if (openParenIdx <= 0) return false
  const prevTok = tokens[openParenIdx - 1]
  if (!prevTok) return false
  if (prevTok.kind === 'symbol') return subqueryIntroducerSymbols.has(prevTok.value)
  if (prevTok.kind === 'word') {
    if (subqueryIntroducerWords.has(prevTok.value)) return true
    if (prevTok.value === 'AS' && allowAsForCteOrView) return true
    if (isGrammaticalContextualIntroducer(tokens, openParenIdx - 1, openParenIdx)) return true
  }
  return selectIdx !== undefined && isFunctionCallSubqueryArg(tokens, openParenIdx, selectIdx)
}

function containsMssqlReadBatch(tokens: Token[], opening: number): boolean {
  const openingWord = wordAt(tokens, opening)
  const baseDepth = 0
  const openingParenIdx =
    tokens[opening].depth > baseDepth ? findLeadingParenAtDepth(tokens, opening, baseDepth) : -1
  let sawSelect = false
  for (let index = opening; index < tokens.length; index++) {
    const token = tokens[index]
    if (wordAt(tokens, index) !== 'SELECT') continue
    if (token.depth === baseDepth) {
      const repeated = sawSelect && !isSetOperatorBefore(tokens, index)
      sawSelect = true
      if (repeated) return true
      continue
    }
    const openParenIdx = findLeadingParenAtDepth(tokens, index, baseDepth)
    if (openParenIdx < 0) continue
    if (openParenIdx === openingParenIdx) {
      sawSelect = true
      continue
    }
    if (isSetOperatorBefore(tokens, openParenIdx)) {
      sawSelect = true
      continue
    }
    if (isLegitimateSubqueryParenPrefix(tokens, openParenIdx, openingWord === 'WITH' && !sawSelect, index)) {
      continue
    }
    return true
  }
  return false
}

export function gateReadSql(
  sql: string, dialect: McpSqlDialect, options?: { allowExplainAnalyze?: boolean },
): Failure | { ok: true; sql: string; statementKind: string } {
  const statement = splitAndValidateSingleStatement(sql, dialect)
  if (!statement.ok) return statement
  const tokens = inspectStatement(statement.sql, dialect)
  const opening = firstVerbIndex(tokens)
  const statementKind = wordAt(tokens, opening)
  if (statementKind === 'PRAGMA' && isSafePragma(tokens.slice(opening), dialect)) return { ...statement, statementKind }
  if (!statementKind || !readKinds.has(statementKind)) return blocked('Only read-only SQL is allowed')
  if (dialect === 'oracle' && statementKind === 'EXPLAIN') {
    return blocked('Use explain_query for Oracle EXPLAIN PLAN statements')
  }
  const target = statementKind === 'EXPLAIN' ? explainTarget(tokens, opening) : { index: opening, analyze: false }
  if (target.analyze && options?.allowExplainAnalyze !== true) return blocked('EXPLAIN ANALYZE requires explicit opt-in')
  const inner = wordAt(tokens, target.index)
  if (!inner || !readKinds.has(inner) || (inner === 'EXPLAIN' && target.index !== opening) ||
    tokens.some((token, i) => isRestrictedSyntax(token, dialect) || isMutatingReadToken(tokens, i, dialect)) ||
    (dialect === 'mssql' && containsMssqlReadBatch(tokens, target.index)) ||
    reachesOutsideDatabase(tokens, dialect) || inspectFunctionCalls(tokens, (name) =>
      stateChangingFunctions.has(name) ||
      ((dialect === 'postgres' || dialect === 'cockroachdb') && isPostgresStateChangingFunction(name)))) {
    return blocked('The query contains a restricted SQL operation')
  }
  return { ...statement, statementKind }
}

function isFkReferentialAction(tokens: Token[], i: number): boolean {
  const next = wordAt(tokens, i + 1)
  if (next === 'CASCADE') return true
  if (next === 'NO' && wordAt(tokens, i + 2) === 'ACTION') return true
  if (next === 'SET') {
    const target = wordAt(tokens, i + 2)
    return target === 'NULL' || target === 'DEFAULT'
  }
  return false
}

function containsRestrictedWriteToken(
  tokens: Token[], opening: number, operation: string, dialect: McpSqlDialect,
): boolean {
  const openingDepth = tokens[opening]?.depth ?? 0
  let sawCteTarget = false
  let cteTargetVerb: string | null = null
  let sawWithSelectInto = false
  let sawUpdateSet = false
  let sawValues = false
  let sawInsertSelect = false
  let sawAlterDbSet = false
  let sawAlterTableSet = false
  let sawAlterIndexSet = false
  const isViewDefinition =
    (operation === 'CREATE' &&
      (wordAt(tokens, opening + 1) === 'VIEW' ||
        (wordAt(tokens, opening + 1) === 'OR' &&
          wordAt(tokens, opening + 2) === 'ALTER' &&
          wordAt(tokens, opening + 3) === 'VIEW'))) ||
    (operation === 'ALTER' && wordAt(tokens, opening + 1) === 'VIEW')
  const isMssqlModule = dialect === 'mssql' && isMssqlModuleDefinition(tokens, opening, operation)
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const prevWord = wordAt(tokens, i - 1)
    if (
      dialect === 'mssql' &&
      (token.kind === 'word' || token.kind === 'identifier') &&
      (mssqlDangerousProcs.has(token.value) ||
        /^(?:SP_|XP_)/.test(token.value) ||
        (/^MS_/.test(token.value) &&
          (i === opening ||
            prevWord === 'AS' ||
            prevWord === 'EXEC' ||
            prevWord === 'EXECUTE' ||
            (isSymbol(tokens[i - 1], '.') &&
              (tokens[i - 2]?.value === 'SYS' || tokens[i - 2]?.value === 'DBO')))))
    ) {
      return true
    }
    const word = wordAt(tokens, i)
    if (!word) continue
    if (isQualifiedMember(tokens, i)) continue
    const next = wordAt(tokens, i + 1)
    if ((dialect === 'sqlite' || dialect === 'libsql' || dialect === 'd1') && word === 'PRAGMA') {
      if (i !== opening || !isSafePragma(tokens.slice(opening), dialect)) return true
    }
    if (word === 'DO') {
      if (i === opening || isSymbol(tokens[i - 1], '(') || isSymbol(tokens[i - 1], ';')) return true
    } else if (word === 'END') {
      if (i === opening || next === 'TRANSACTION' || next === 'WORK') return true
    } else if (writeControls.has(word)) {
      return true
    } else if (openingOnlyWriteControls.has(word)) {
      const mssqlStackedDeallocate =
        dialect === 'mssql' &&
        word === 'DEALLOCATE' &&
        token.depth === openingDepth &&
        !isSymbol(tokens[i + 1], '=') &&
        !isSymbol(tokens[i - 1], '=') &&
        !isSymbol(tokens[i - 1], ',') &&
        prevWord !== 'SET' &&
        !(prevWord === 'AS' && !isMssqlModule && isBenignAliasTerminator(tokens[i + 1], dialect))
      if (i === opening || mssqlStackedDeallocate) return true
    }
    if (word === 'SET') {
      const colAssignment = isSymbol(tokens[i + 2], '=')
      const isSysVarAssign = isSymbol(tokens[i + 1], '@') && isSymbol(tokens[i + 2], '@')
      const restrictedSetTarget =
        isSysVarAssign ||
        ((next === 'TRANSACTION' ||
          next === 'SESSION' ||
          next === 'GLOBAL' ||
          next === 'PERSIST' ||
          next === 'PERSIST_ONLY') &&
          !colAssignment) ||
        (operation === 'SET' && next === 'AUTOCOMMIT')
      if (restrictedSetTarget) return true
      if (operation === 'SET') {
        return true
      } else if (token.depth === openingDepth) {
        const alterDbSetAllowed =
          operation === 'ALTER' && wordAt(tokens, opening + 1) === 'DATABASE' && !sawAlterDbSet && i === opening + 3
        const alterTableSetAllowed =
          operation === 'ALTER' && wordAt(tokens, opening + 1) === 'TABLE' && !sawAlterTableSet && isSymbol(tokens[i + 1], '(')
        const alterIndexSetAllowed =
          operation === 'ALTER' && wordAt(tokens, opening + 1) === 'INDEX' && !sawAlterIndexSet && isSymbol(tokens[i + 1], '(')
        const alterSetAllowed = operation === 'ALTER' && (
          dialect !== 'mssql' ||
          alterDbSetAllowed ||
          alterTableSetAllowed ||
          alterIndexSetAllowed
        )
        const fkSetAction =
          (prevWord === 'DELETE' || prevWord === 'UPDATE') &&
          wordAt(tokens, i - 2) === 'ON' &&
          (next === 'NULL' || next === 'DEFAULT')
        const allowedClause = (operation === 'UPDATE' && !sawUpdateSet && prevWord !== 'WHERE') ||
          (operation === 'WITH' && cteTargetVerb === 'UPDATE' && !sawUpdateSet && prevWord !== 'WHERE') ||
          ((operation === 'MERGE' || (operation === 'WITH' && cteTargetVerb === 'MERGE')) && prevWord === 'UPDATE') ||
          alterSetAllowed ||
          fkSetAction
        if (allowedClause) {
          if (operation === 'UPDATE' || (operation === 'WITH' && cteTargetVerb === 'UPDATE')) sawUpdateSet = true
          if (alterDbSetAllowed) sawAlterDbSet = true
          if (alterTableSetAllowed) sawAlterTableSet = true
          if (alterIndexSetAllowed) sawAlterIndexSet = true
        } else if (dialect === 'mssql') {
          return true
        }
      }
    }
    if (dialect === 'mssql') {
      if (mssqlWriteBlockedWords.has(word) || isMssqlBlockedStatementToken(tokens, i)) return true
      if (word === 'SELECT' && token.depth > openingDepth) {
        const openParenIdx = findLeadingParenAtDepth(tokens, i, openingDepth)
        if (openParenIdx >= 0) {
          const insertParenSelect =
            (operation === 'INSERT' || (operation === 'WITH' && cteTargetVerb === 'INSERT')) &&
            !sawValues &&
            !sawInsertSelect
          const viewParenSelect = wordAt(tokens, openParenIdx - 1) === 'AS' && isViewDefinition
          if (isSetOperatorBefore(tokens, openParenIdx)) {
            continue
          }
          if (insertParenSelect) {
            sawInsertSelect = true
            continue
          }
          if (
            isLegitimateSubqueryParenPrefix(
              tokens,
              openParenIdx,
              (operation === 'WITH' && !sawCteTarget) || viewParenSelect,
              i
            )
          ) {
            continue
          }
          return true
        }
      }
      if (token.depth === openingDepth && i > opening) {
        if (word === 'VALUES') sawValues = true
        if (topLevelWriteVerbs.has(word)) {
          const validAlterTableSubclause =
            operation === 'ALTER' &&
            wordAt(tokens, opening + 1) === 'TABLE' &&
            ((word === 'ALTER' && next === 'COLUMN') ||
              (word === 'DROP' &&
                (next === 'COLUMN' ||
                  next === 'CONSTRAINT' ||
                  next === 'PERIOD')))
          const validCreateOrAlter =
            operation === 'CREATE' && i === opening + 2 && prevWord === 'OR' && word === 'ALTER'
          const validFkAction =
            (operation === 'CREATE' || operation === 'ALTER') &&
            wordAt(tokens, opening + 1) === 'TABLE' &&
            prevWord === 'ON' &&
            (word === 'DELETE' || word === 'UPDATE') &&
            isFkReferentialAction(tokens, i)
          if (operation === 'WITH' && !sawCteTarget &&
            (word === 'INSERT' || word === 'UPDATE' || word === 'DELETE' || word === 'MERGE')) {
            sawCteTarget = true
            cteTargetVerb = word
          } else if (((operation === 'MERGE' || (operation === 'WITH' && cteTargetVerb === 'MERGE')) &&
              prevWord === 'THEN' && (word === 'UPDATE' || word === 'INSERT' || word === 'DELETE')) ||
            validAlterTableSubclause ||
            validCreateOrAlter ||
            validFkAction ||
            (prevWord === 'DO' && word === 'UPDATE')) {
            continue
          } else {
            return true
          }
        } else if (word === 'SELECT') {
          const prev2 = wordAt(tokens, i - 2)
          const setOp = prevWord === 'UNION' || prevWord === 'INTERSECT' || prevWord === 'EXCEPT' ||
            ((prevWord === 'ALL' || prevWord === 'DISTINCT') && (prev2 === 'UNION' || prev2 === 'INTERSECT' || prev2 === 'EXCEPT'))
          const insertSelect =
            (operation === 'INSERT' || (operation === 'WITH' && cteTargetVerb === 'INSERT')) &&
            !sawValues &&
            !sawInsertSelect
          const viewSelect =
            prevWord === 'AS' &&
            ((operation === 'CREATE' &&
              (wordAt(tokens, opening + 1) === 'VIEW' ||
                (wordAt(tokens, opening + 1) === 'OR' &&
                  wordAt(tokens, opening + 2) === 'ALTER' &&
                  wordAt(tokens, opening + 3) === 'VIEW'))) ||
              (operation === 'ALTER' && wordAt(tokens, opening + 1) === 'VIEW'))
          const withSelectInto =
            operation === 'WITH' &&
            !sawCteTarget &&
            !sawWithSelectInto &&
            hasTopLevelIntoBeforeNextStatement(tokens, i, openingDepth)
          if (insertSelect) {
            sawInsertSelect = true
          } else if (withSelectInto) {
            sawWithSelectInto = true
            sawCteTarget = true
            cteTargetVerb = 'SELECT'
          } else if (!setOp && !viewSelect) {
            return true
          }
        }
      }
    }
  }
  return false
}

function hasTopLevelIntoBeforeNextStatement(tokens: Token[], selectIdx: number, openingDepth: number): boolean {
  for (let j = selectIdx + 1; j < tokens.length; j++) {
    if (tokens[j].depth !== openingDepth) continue
    const w = wordAt(tokens, j)
    if (w === 'INTO') return true
    if (w === 'SELECT' || (w && topLevelWriteVerbs.has(w))) return false
  }
  return false
}

function isDestructiveWrite(tokens: Token[]): boolean {
  return tokens.some((token, i) => {
    if (token.kind !== 'word') return false
    if (token.value === 'DROP' || token.value === 'TRUNCATE') return true
    if (token.value !== 'DELETE' && token.value !== 'UPDATE') return false
    const prev = wordAt(tokens, i - 1)
    if (prev === 'FOR' || prev === 'DO' || (prev === 'ON' && isFkReferentialAction(tokens, i))) return false
    for (let j = i + 1; j < tokens.length && tokens[j].depth >= token.depth; j++) {
      if (tokens[j].depth !== token.depth) continue
      if (wordAt(tokens, j) === 'RETURNING') break
      if (wordAt(tokens, j) === 'WHERE') return false
    }
    return true
  })
}

const cteWriteVerbs = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE', 'UPSERT', 'REPLACE'])

function isValidWithWriteStatement(
  tokens: Token[],
  opening: number,
  openingDepth: number,
): boolean {
  let i = opening + 1
  if (wordAt(tokens, i) === 'RECURSIVE') i++
  let sawCte = false
  let hasDataModifyingCte = false
  while (i < tokens.length) {
    const nameTok = tokens[i]
    if (!nameTok || (nameTok.kind !== 'word' && nameTok.kind !== 'identifier')) return false
    i++
    if (isSymbol(tokens[i], '(')) {
      const colInnerDepth = tokens[i].depth + 1
      i++
      while (i < tokens.length && tokens[i].depth >= colInnerDepth) i++
      if (!isSymbol(tokens[i], ')')) return false
      i++
    }
    if (wordAt(tokens, i) !== 'AS') return false
    i++
    if (wordAt(tokens, i) === 'NOT' && wordAt(tokens, i + 1) === 'MATERIALIZED') {
      i += 2
    } else if (wordAt(tokens, i) === 'MATERIALIZED') {
      i += 1
    }
    if (!isSymbol(tokens[i], '(')) return false
    const bodyInnerDepth = tokens[i].depth + 1
    i++
    while (i < tokens.length && tokens[i].depth >= bodyInnerDepth) {
      if (tokens[i].depth === bodyInnerDepth) {
        const w = wordAt(tokens, i)
        if (w && cteWriteVerbs.has(w)) {
          const prev = wordAt(tokens, i - 1)
          if (prev !== 'FOR' && prev !== 'DO' && !(prev === 'ON' && isFkReferentialAction(tokens, i))) {
            hasDataModifyingCte = true
          }
        }
      }
      i++
    }
    if (!isSymbol(tokens[i], ')')) return false
    i++
    sawCte = true
    if (isSymbol(tokens[i], ',')) {
      i++
      continue
    }
    break
  }
  if (!sawCte) return false
  const mainVerb = wordAt(tokens, i)
  if (!mainVerb || tokens[i]?.depth !== openingDepth) return false
  if (cteWriteVerbs.has(mainVerb)) return true
  if (mainVerb === 'SELECT') {
    if (hasDataModifyingCte) return true
    return tokens.some(
      (t, idx) => idx > i && t.depth === openingDepth && wordAt(tokens, idx) === 'INTO',
    )
  }
  return false
}

export function gateWriteSql(
  sql: string, dialect: McpSqlDialect,
): Failure | { ok: true; sql: string; isDestructive: boolean; operation: string } {
  const statement = splitAndValidateSingleStatement(sql, dialect)
  if (!statement.ok) return statement
  const tokens = inspectStatement(statement.sql, dialect)
  const opening = firstVerbIndex(tokens)
  const operation = wordAt(tokens, opening)
  if (!operation) return invalid('A SQL statement is required')
  if (containsRestrictedWriteToken(tokens, opening, operation, dialect) ||
    reachesOutsideDatabase(tokens, dialect) || tokens.some((token) => isRestrictedSyntax(token, dialect))) {
    return blocked('The statement contains a restricted SQL operation')
  }
  if (operation === 'EXPLAIN' || gateReadSql(statement.sql, dialect, { allowExplainAnalyze: true }).ok) {
    return invalid('Use read_sql or explain_query for read-only statements')
  }
  if (!allowedWriteOpeningVerbs.has(operation)) {
    return blocked('The statement operation is not allowed for write_sql')
  }
  const openingDepth = tokens[opening]?.depth ?? 0
  if (operation === 'SELECT') {
    const hasTopLevelInto = tokens.some(
      (t, idx) => idx > opening && t.depth === openingDepth && wordAt(tokens, idx) === 'INTO'
    )
    if (!hasTopLevelInto) {
      return blocked('SELECT statements without INTO are not allowed for write_sql')
    }
  }
  if (operation === 'WITH' && !isValidWithWriteStatement(tokens, opening, openingDepth)) {
    return blocked('WITH statements must target INSERT, UPDATE, DELETE, or MERGE in write_sql')
  }
  return {
    ...statement, operation,
    isDestructive: analyzeDangerousSql(statement.sql, dialect).length > 0 || isDestructiveWrite(tokens),
  }
}
