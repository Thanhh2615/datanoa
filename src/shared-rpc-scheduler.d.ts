// TypeScript declarations for src/shared-rpc-scheduler.js

export type RpcPriority = 'bypass' | 'foreground' | 'background'

export interface RpcScheduleOptions {
  method?: string
  priority?: RpcPriority
  signal?: AbortSignal
  timeoutMs?: number
  maxRetries?: number
}

export interface PanelRpcSchedulerConfig {
  maxConcurrent?: number
  initialMaxConcurrent?: number
  bootYieldMicrotasks?: number
  maxBackgroundConcurrent?: number
  maxRateLimitRetries?: number
  baseBackoffMs?: number
  maxBackoffMs?: number
}

export interface PanelRpcScheduler {
  schedule<T>(fn: () => Promise<T> | T, opts?: RpcScheduleOptions): Promise<T>
  reset(): void
  dispose(): void
}

export interface SessionSnapshotCoalescer {
  enqueue(patch: Record<string, unknown>): void
  flushSync(): void
  reset(): void
}

export function isRetryableRpcMethod(methodName: string): boolean
export function isPanelRateLimitError(err: unknown): boolean
export function isUnsupportedRpcMethodError(err: unknown): boolean
export function inferDefaultRpcPriority(methodName: string): RpcPriority
export function createPanelRpcScheduler(config?: PanelRpcSchedulerConfig): PanelRpcScheduler
export function createSessionSnapshotCoalescer(
  sendFn: (patch: Record<string, unknown>, meta?: { sync: boolean; seq: number }) => Promise<unknown> | void
): SessionSnapshotCoalescer
export function readCoalescedOrcaSettings(
  settingsApi: { get?: (key?: string) => unknown } | null | undefined,
  keys: readonly string[],
  scheduleFn?: <T>(fn: () => Promise<T> | T, opts?: RpcScheduleOptions) => Promise<T>
): Promise<Record<string, unknown>>
