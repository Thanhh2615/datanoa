export type McpToolCategory = 'catalog' | 'read' | 'write'
export type McpToolMode = 'read' | 'write'

export interface McpToolCatalogEntry {
  readonly name: string
  readonly category: McpToolCategory
  readonly mode: McpToolMode
  readonly requiresApproval: boolean
  readonly descKey: string
}

export type McpUnsupportedReasonCode =
  | 'workspace_scope'
  | 'ssh'
  | 'options'
  | 'engine'
  | 'config'

export interface McpEngineCatalogEntry {
  readonly id: string
  readonly label?: string
  readonly labelKey?: string
}

export interface McpHighlightSegment {
  text: string
  kind: 'plain' | 'strong' | 'code'
}

export interface McpProfileSummary {
  id: string
  name: string
  driver: string
  folder?: string
  access?: 'blocked' | 'readOnly' | 'readWrite'
  supported?: boolean
  writable?: boolean
  unsupportedReasonCode?: McpUnsupportedReasonCode
  unsupportedReason?: string
}

export declare const MCP_SUPPORTED_ENGINE_LIST: readonly McpEngineCatalogEntry[]
export declare const MCP_UNSUPPORTED_ENGINE_LIST: readonly McpEngineCatalogEntry[]
export declare function isMcpSupportedEngineId(driver: string | null | undefined): boolean
export declare function resolveMcpUnsupportedHintKey(
  profile: Partial<McpProfileSummary> | null | undefined
): string
export declare function tokenizeMcpHighlightSegments(text: string): McpHighlightSegment[]

export interface McpProfileFolderGroup<T extends McpProfileSummary = McpProfileSummary> {
  key: string
  folder: string
  isDefault: boolean
  profiles: T[]
}

export declare const MCP_TOOL_CATALOG: readonly McpToolCatalogEntry[]

export declare function filterMcpProfiles<T extends McpProfileSummary>(
  profiles: readonly T[],
  query: string
): T[]

export declare function groupMcpProfilesByFolder<T extends McpProfileSummary>(
  profiles: readonly T[]
): McpProfileFolderGroup<T>[]

export declare function buildMcpClientConfigJson(
  endpointUrl: string,
  token?: string
): string

export declare function normalizeStatusKind(rawStatus: unknown): 'listening' | 'error' | 'off'
export declare function parseValidPort(rawValue: unknown): number | null
export declare function extractHostPort(endpoint: unknown, fallbackPort: number | string): string
export declare function isProfileEligibleForClient(
  profile: Partial<McpProfileSummary> | null | undefined
): boolean
export declare function getEligibleClientProfiles<T extends McpProfileSummary>(
  items: readonly T[],
  searchQuery?: string
): T[]
