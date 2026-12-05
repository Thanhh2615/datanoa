import type { PluginLogEntry, PluginLogsUpdatedEvent } from './protocol.js'

export interface OpenSharedPluginLogsModalOptions {
  rpc: <T = unknown>(
    name: string,
    input?: Record<string, unknown>,
    options?: { signal?: AbortSignal; timeoutMs?: number }
  ) => Promise<T>
  onSubscribeUpdated?: (
    handler: (ev: PluginLogsUpdatedEvent) => void
  ) => (() => void) | { dispose?: () => void } | undefined
  onViewed?: (summary: { latestSeq: number; errorCount: number; warnCount: number }) => void
  copyText?: (text: string) => Promise<boolean> | boolean
  mountModal?: (
    modalEl: HTMLElement,
    canClose?: () => boolean,
    onDismiss?: () => void
  ) => HTMLElement | null
  closeModal?: () => void
}

export interface LogsBadgeController {
  onUpdated: (summary: Partial<PluginLogsUpdatedEvent> | null | undefined) => void
  markViewed: (summary?: { latestSeq?: number; errorCount?: number; warnCount?: number }) => void
  setOpen: (open: boolean) => void
}

export declare function createLogsIconSvg(size?: number): SVGSVGElement
export declare function createLogsBadgeController(
  getDotEl: HTMLElement | null | (() => HTMLElement | null)
): LogsBadgeController
export declare function formatPluginLogTimestamp(ts: number): string
export declare function formatPluginLogEntryPlainText(entry: PluginLogEntry): string
export declare function formatPluginLogsPlainText(entries: readonly PluginLogEntry[]): string
export declare function openSharedPluginLogsModal(
  options: OpenSharedPluginLogsModalOptions
): Promise<void>
