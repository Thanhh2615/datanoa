import type { McpProfileSummary } from './shared-mcp-catalog.js'

export interface McpClientSummary {
  id: string
  label: string
  profileIds?: string[]
  createdAt?: number
}

export interface McpSettingsSnapshot {
  enabled?: boolean
  port?: number
  autoApproveWrites?: boolean
  status?: 'off' | 'listening' | 'error' | string
  endpoint?: string | null
  profiles?: McpProfileSummary[]
  clients?: McpClientSummary[]
}

export interface McpApprovalClaim {
  id: string
  clientLabel?: string
  profileId?: string
  profileName?: string
  mode?: 'read' | 'write' | string
  preview?: string
}

export type McpRpcFn = <T = unknown>(
  name: string,
  input?: Record<string, unknown>,
  options?: { signal?: AbortSignal; timeoutMs?: number }
) => Promise<T>

export interface OpenSharedMcpSettingsModalOptions {
  rpc: McpRpcFn
  copyText?: (text: string) => Promise<boolean> | boolean
  mountModal?: (
    modalEl: HTMLElement,
    canClose?: () => boolean,
    onDismiss?: () => void
  ) => HTMLElement | null
  closeModal?: () => void
  onStatusUpdated?: (snapshot: McpSettingsSnapshot) => void
}

export interface OpenSharedMcpApprovalModalOptions {
  rpc: McpRpcFn
  approval: McpApprovalClaim
  mountModal?: (
    modalEl: HTMLElement,
    canClose?: () => boolean,
    onDismiss?: () => void
  ) => HTMLElement | null
  closeModal?: () => void
}

export interface SharedMcpApprovalHandle {
  readonly approvalId: string
  close: (options?: { resolveDeny?: boolean }) => void
}

export declare function createMcpServerIconSvg(size?: number): SVGSVGElement
export declare function openSharedMcpSettingsModal(
  options: OpenSharedMcpSettingsModalOptions
): Promise<void>
export declare function openSharedMcpApprovalModal(
  options: OpenSharedMcpApprovalModalOptions
): SharedMcpApprovalHandle | null
