import type { DatabaseDriverType } from './protocol'
import type { I18nKey } from './shared-i18n'

export type DangerousSqlKind =
  | 'delete_without_where'
  | 'update_without_where'
  | 'drop'
  | 'truncate'
  | 'readonly_non_select'
  | 'readonly_function_call'

export type ReadOnlyAdvisorySqlKind =
  | 'readonly_non_select'
  | 'readonly_function_call'

export interface DangerousSqlFinding {
  kind: DangerousSqlKind
  statementIndex: number
  statementPreview: string
  target?: string
  message: string
  messageKey?: I18nKey
  messageParams?: Record<string, string | number | boolean | null | undefined>
}

export interface ReadOnlyAdvisorySqlFinding extends DangerousSqlFinding {
  kind: ReadOnlyAdvisorySqlKind
  messageKey: I18nKey
}

export interface ReadOnlyProfileValidationInput {
  driver?: string
  readOnly?: boolean
  options?: string
  url?: string
  filePath?: string
}

export type ReadOnlyProfileValidationResult =
  | { ok: true }
  | {
      ok: false
      code: string
      detail: string
      message: string
      messageKey: I18nKey
      messageParams: Record<string, string>
    }

export interface AnalyzeReadOnlyAdvisoryOptions {
  skipExplainNonSelect?: boolean
}

export interface ScrubSensitiveTextOptions {
  stripOpaqueFragment?: boolean
  stripAllFragments?: boolean
}

export interface SecretValueSpan {
  skip: boolean
  end: number
}

export declare function isSensitiveUriParamKey(rawKey: string): boolean
export declare function findCredentialAuthorityAtIndex(
  schemePrefix: string,
  body: string,
  colonIdx: number
): number
export declare function maskConnectionUriSecret(rawUri: string): string
export type LibsqlUrlKind = 'empty' | 'network' | 'foreign' | 'file' | 'schemeless'
export interface LibsqlUrlClassification {
  kind: LibsqlUrlKind
  trimmed: string
  target: string
}
export declare function classifyLibsqlUrl(raw: unknown): LibsqlUrlClassification
export declare function finalizeScrubbedLibsqlUrl(
  libsql: LibsqlUrlClassification,
  scrubbed: string
): string
export declare function scrubLibsqlUrl(
  raw: unknown,
  scrubNetworkUrl?: (networkUrl: string) => string
): string
export declare function sanitizeLibsqlFormUrlAndName(rawUrl: unknown): {
  cleanUrl: string
  defaultName: string
}
export declare function scrubNetworkFormUrl(rawUrl: unknown): string
export declare function scanSecretValueSpan(
  input: string,
  startIdx: number,
  mode?: 'query' | 'ado' | 'mongo'
): SecretValueSpan
export declare function scrubSensitiveText(
  input: string,
  options?: ScrubSensitiveTextOptions
): string
export declare function tokenizeRedisCommandLine(
  line: string,
  options?: { strict?: boolean }
): string[]
export declare function detectRedisCredentialCommand(script: string): boolean
export declare function containsSensitiveSqlText(raw: string): boolean
export declare function scrubSqlPreviewForStorage(raw: string): string
export declare function scrubErrorValueForStorage<T>(value: T): T
export declare function sanitizeSqlResultForStorage<T>(result: T): T
export declare function scrubConnectionNameForStorage(raw: unknown): string
export declare function hasPostgresControlChars(raw: unknown): boolean
export declare function hasFailClosedParenExplainAnalyzeOption(groupContent: string): boolean
export declare function analyzeDangerousSql(
  sql: string,
  dialect: DatabaseDriverType | (string & {})
): DangerousSqlFinding[]
export declare function validateReadOnlyProfileOptions(
  profile: ReadOnlyProfileValidationInput | null | undefined
): ReadOnlyProfileValidationResult
export declare function analyzeReadOnlyAdvisorySql(
  sql: string,
  dialect?: string,
  options?: AnalyzeReadOnlyAdvisoryOptions
): ReadOnlyAdvisorySqlFinding[]
export declare function isSqlReadOnlyHardBlocked(
  sql: string,
  dialect?: string
): boolean
export declare const CLOUD_DB_HOST_SUFFIXES: readonly string[]
export declare function isCloudDatabaseHost(hostname: string): boolean
