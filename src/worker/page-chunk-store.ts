import { randomUUID } from 'node:crypto'
import {
  sanitizeJsonPayload,
  type TableBrowseChunkResult,
  type TableBrowseResult,
} from '../protocol'
import { compactCellValue, createHostError } from './worker-utils'

export const MAX_PAGE_IPC_CHUNK_BYTES = 820_000
export const MAX_BUFFERED_PAGE_CHUNK_BYTES = 32 * 1024 * 1024
export const MAX_ACTIVE_PAGE_CHUNK_TRANSFERS = 8
export const PAGE_CHUNK_TRANSFER_TTL_MS = 30_000

const ROW_COMPACT_CHAR_TIERS = [8192, 4096, 2048, 1024, 512, 256, 128, 64, 32] as const
const CHUNK_ENVELOPE_SAFETY_BYTES = 1024

interface StoredChunkTransfer {
  transferId: string
  connectionId: string
  scopeKey: string
  panelId: string
  createdAt: number
  chunkCount: number
  cellTruncated: boolean
  truncatedAfterLastChunk: boolean
  chunks: Array<Record<string, unknown>[] | null>
  chunkBytes: number[]
  remainingBytes: number
  remainingChunks: number
}

interface BrowseScope {
  connectionId: string
  panelId: string
}

function browseScopeKey({ panelId, connectionId }: BrowseScope): string {
  return JSON.stringify([panelId, connectionId])
}

export interface PageChunkStoreOptions {
  maxChunkBytes?: number
  maxBufferedBytes?: number
  maxTransfers?: number
  ttlMs?: number
  now?: () => number
}

function compactRowToBudget(
  row: Record<string, unknown>,
  maxRowBytes: number,
  exemptPrimaryKeys: ReadonlySet<string>
): { row: Record<string, unknown>; bytes: number; truncated: boolean } {
  let candidate = row
  let bytes = Buffer.byteLength(JSON.stringify(candidate), 'utf8')
  if (bytes <= maxRowBytes) {
    return { row: candidate, bytes, truncated: false }
  }

  let truncated = false
  for (const maxChars of ROW_COMPACT_CHAR_TIERS) {
    let changed = false
    const nextRow: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(row)) {
      if (exemptPrimaryKeys.has(key)) {
        nextRow[key] = val
        continue
      }
      const compacted = compactCellValue(val, maxChars)
      if (compacted.changed) changed = true
      nextRow[key] = compacted.value
    }
    if (!changed) continue
    truncated = true
    candidate = nextRow
    bytes = Buffer.byteLength(JSON.stringify(candidate), 'utf8')
    if (bytes <= maxRowBytes) {
      return { row: candidate, bytes, truncated }
    }
  }

  // Last-resort safeguard for ultra-wide rows that still exceed maxRowBytes after 32-char compaction:
  // replace largest non-PK fields with a short marker so downstream IPC stays strictly <= limit while keeping PKs intact.
  const pruned: Record<string, unknown> = { ...candidate }
  const nonPkBySize = Object.entries(pruned)
    .filter(([k]) => !exemptPrimaryKeys.has(k))
    .map(([k, v]) => ({ key: k, size: Buffer.byteLength(JSON.stringify(v ?? null), 'utf8') }))
    .sort((a, b) => b.size - a.size)

  for (const item of nonPkBySize) {
    if (bytes <= maxRowBytes) break
    pruned[item.key] = '… [truncated]'
    truncated = true
    bytes = Buffer.byteLength(JSON.stringify(pruned), 'utf8')
  }
  if (bytes > maxRowBytes) {
    for (const item of nonPkBySize) {
      if (bytes <= maxRowBytes) break
      delete pruned[item.key]
      truncated = true
      bytes = Buffer.byteLength(JSON.stringify(pruned), 'utf8')
    }
  }

  return { row: pruned, bytes, truncated }
}

export class PageChunkStore {
  private readonly maxChunkBytes: number
  private readonly maxBufferedBytes: number
  private readonly maxTransfers: number
  private readonly ttlMs: number
  private readonly now: () => number
  private readonly transfers = new Map<string, StoredChunkTransfer>()
  private readonly scopeToTransferId = new Map<string, string>()
  private readonly latestScopeGeneration = new Map<string, { connectionId: string; generation: number }>()
  private nextBrowseGeneration = 0
  private totalBufferedBytes = 0
  private reaperTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: PageChunkStoreOptions = {}) {
    this.maxChunkBytes = Math.max(16_384, options.maxChunkBytes ?? MAX_PAGE_IPC_CHUNK_BYTES)
    this.maxBufferedBytes = Math.max(
      this.maxChunkBytes,
      options.maxBufferedBytes ?? MAX_BUFFERED_PAGE_CHUNK_BYTES
    )
    this.maxTransfers = Math.max(1, options.maxTransfers ?? MAX_ACTIVE_PAGE_CHUNK_TRANSFERS)
    this.ttlMs = Math.max(1_000, options.ttlMs ?? PAGE_CHUNK_TRANSFER_TTL_MS)
    this.now = options.now ?? Date.now
  }

  public get activeTransferCount(): number {
    this.pruneExpired()
    return this.transfers.size
  }

  public get bufferedBytes(): number {
    this.pruneExpired()
    return this.totalBufferedBytes
  }

  public beginBrowseRequest(scope: BrowseScope): number {
    if (!scope.panelId) return 0
    const scopeKey = browseScopeKey(scope)
    const generation = ++this.nextBrowseGeneration
    this.latestScopeGeneration.set(scopeKey, {
      connectionId: scope.connectionId,
      generation,
    })
    return generation
  }

  public prepareBrowseResult(
    rawResult: TableBrowseResult,
    scope: BrowseScope & { requestGeneration?: number }
  ): TableBrowseResult {
    this.pruneExpired()
    const sanitized = sanitizeJsonPayload(rawResult)
    if (!scope.panelId) {
      return sanitized
    }

    const scopeKey = browseScopeKey(scope)
    if (typeof scope.requestGeneration === 'number' && scope.requestGeneration > 0) {
      const latest = this.latestScopeGeneration.get(scopeKey)
      if (!latest || latest.generation !== scope.requestGeneration) {
        return sanitized
      }
    } else {
      const generation = ++this.nextBrowseGeneration
      this.latestScopeGeneration.set(scopeKey, {
        connectionId: scope.connectionId,
        generation,
      })
    }

    if (!Array.isArray(sanitized.rows) || sanitized.rows.length === 0) {
      this.deleteByScope(scopeKey)
      return sanitized
    }

    this.deleteByScope(scopeKey)

    let fullJson: string
    try {
      fullJson = JSON.stringify(sanitized)
    } catch {
      return sanitized
    }
    if (Buffer.byteLength(fullJson, 'utf8') <= this.maxChunkBytes) {
      return sanitized
    }

    const firstEnvelopeBytes = Buffer.byteLength(
      JSON.stringify({
        ...sanitized,
        rows: [],
        truncated: true,
        chunkTransfer: {
          transferId: '00000000-0000-0000-0000-000000000000',
          chunkIndex: 0,
          chunkCount: 9999,
          totalPageRows: sanitized.rows.length,
          deliveredRows: sanitized.rows.length,
          cellTruncated: true,
        },
      }),
      'utf8'
    )
    const followUpEnvelopeBytes = Buffer.byteLength(
      JSON.stringify({
        transferId: '00000000-0000-0000-0000-000000000000',
        chunkIndex: 9999,
        chunkCount: 9999,
        rows: [],
        done: true,
        cellTruncated: true,
        truncated: true,
      }),
      'utf8'
    )

    const firstChunkRowBudget = this.maxChunkBytes - firstEnvelopeBytes - CHUNK_ENVELOPE_SAFETY_BYTES
    const followUpRowBudget = this.maxChunkBytes - followUpEnvelopeBytes - CHUNK_ENVELOPE_SAFETY_BYTES
    if (firstChunkRowBudget < 2048 || followUpRowBudget < 2048) {
      return sanitized
    }

    const pkExempt = new Set<string>(
      Array.isArray(sanitized.primaryKey)
        ? sanitized.primaryKey.filter((k): k is string => typeof k === 'string' && k.length > 0)
        : []
    )

    const chunks: Record<string, unknown>[][] = []
    const chunkByteSizes: number[] = []
    let currentRows: Record<string, unknown>[] = []
    let currentBytes = 0
    let currentBudget = firstChunkRowBudget
    let cellTruncated = Boolean(sanitized.truncated)

    for (const rawRow of sanitized.rows) {
      const rowBudget = chunks.length === 0 ? firstChunkRowBudget : followUpRowBudget
      const fitted = compactRowToBudget(rawRow, rowBudget, pkExempt)
      if (fitted.truncated) {
        cellTruncated = true
      }

      const separatorBytes = currentRows.length > 0 ? 1 : 0
      if (currentRows.length > 0 && currentBytes + separatorBytes + fitted.bytes > currentBudget) {
        chunks.push(currentRows)
        chunkByteSizes.push(currentBytes)
        currentRows = [fitted.row]
        currentBytes = fitted.bytes
        currentBudget = followUpRowBudget
      } else {
        currentRows.push(fitted.row)
        currentBytes += separatorBytes + fitted.bytes
      }
    }
    if (currentRows.length > 0) {
      chunks.push(currentRows)
      chunkByteSizes.push(currentBytes)
    }

    if (chunks.length <= 1) {
      return {
        ...sanitized,
        rows: chunks[0] ?? [],
        ...(cellTruncated ? { truncated: true } : {}),
      }
    }

    // Bound buffered memory for follow-up chunks [1..N-1]
    const bufferedChunks: Array<Record<string, unknown>[] | null> = [null]
    const bufferedChunkBytes: number[] = [0]
    let bufferedBytesForTransfer = 0
    let bufferedRowCount = chunks[0].length
    let truncatedAfterLastChunk = cellTruncated

    for (let i = 1; i < chunks.length; i++) {
      const size = chunkByteSizes[i] ?? 0
      if (bufferedBytesForTransfer + size > this.maxBufferedBytes) {
        truncatedAfterLastChunk = true
        break
      }
      bufferedChunks.push(chunks[i])
      bufferedChunkBytes.push(size)
      bufferedBytesForTransfer += size
      bufferedRowCount += chunks[i].length
    }

    if (bufferedChunks.length <= 1) {
      return {
        ...sanitized,
        rows: chunks[0],
        truncated: true,
      }
    }

    this.evictToMakeRoom(bufferedBytesForTransfer)

    const transferId = randomUUID()
    const entry: StoredChunkTransfer = {
      transferId,
      connectionId: scope.connectionId,
      scopeKey,
      panelId: scope.panelId,
      createdAt: this.now(),
      chunkCount: bufferedChunks.length,
      cellTruncated,
      truncatedAfterLastChunk,
      chunks: bufferedChunks,
      chunkBytes: bufferedChunkBytes,
      remainingBytes: bufferedBytesForTransfer,
      remainingChunks: bufferedChunks.length - 1,
    }
    this.transfers.set(transferId, entry)
    this.scopeToTransferId.set(scopeKey, transferId)
    this.totalBufferedBytes += bufferedBytesForTransfer
    this.scheduleReaper()

    return {
      ...sanitized,
      rows: chunks[0],
      // Partial payload until caller finishes pulling remaining chunks
      truncated: true,
      chunkTransfer: {
        transferId,
        chunkIndex: 0,
        chunkCount: bufferedChunks.length,
        totalPageRows: bufferedRowCount,
        deliveredRows: chunks[0].length,
        cellTruncated,
      },
    }
  }

  public takeChunk(input: {
    transferId: string
    chunkIndex: number
    panelId: string
  }): TableBrowseChunkResult {
    this.pruneExpired()
    if (!input.panelId) {
      throw createHostError('forbidden', 'Panel identity is required to read page chunks')
    }
    if (!input.transferId || typeof input.transferId !== 'string') {
      throw createHostError('invalid_params', 'transferId parameter is required')
    }
    const entry = this.transfers.get(input.transferId)
    if (!entry) {
      throw createHostError('not_found', 'Page chunk transfer expired or not found')
    }
    if (entry.panelId !== input.panelId) {
      throw createHostError('forbidden', 'Page chunk transfer belongs to another panel')
    }
    const idx = Math.floor(Number(input.chunkIndex))
    if (!Number.isFinite(idx) || idx < 1 || idx >= entry.chunkCount) {
      throw createHostError('invalid_params', 'Invalid chunkIndex parameter')
    }
    const rows = entry.chunks[idx]
    if (!rows) {
      throw createHostError('not_found', 'Page chunk was already consumed')
    }

    const bytes = entry.chunkBytes[idx] ?? 0
    entry.chunks[idx] = null
    entry.chunkBytes[idx] = 0
    entry.remainingBytes = Math.max(0, entry.remainingBytes - bytes)
    entry.remainingChunks = Math.max(0, entry.remainingChunks - 1)
    this.totalBufferedBytes = Math.max(0, this.totalBufferedBytes - bytes)

    const done = entry.remainingChunks === 0
    const result: TableBrowseChunkResult = {
      transferId: entry.transferId,
      chunkIndex: idx,
      chunkCount: entry.chunkCount,
      rows,
      done,
      cellTruncated: entry.cellTruncated,
      ...(done && entry.truncatedAfterLastChunk ? { truncated: true } : {}),
    }

    if (done) {
      this.deleteEntry(entry)
    }
    return result
  }

  public releaseTransfer(transferId: string, panelId: string): boolean {
    this.pruneExpired()
    if (!panelId) return false
    const entry = this.transfers.get(transferId)
    if (!entry || entry.panelId !== panelId) return false
    this.deleteEntry(entry)
    return true
  }

  public releaseByConnection(connectionId: string): number {
    if (!connectionId) return 0
    for (const [scopeKey, meta] of Array.from(this.latestScopeGeneration.entries())) {
      if (meta.connectionId === connectionId) {
        this.latestScopeGeneration.delete(scopeKey)
      }
    }
    if (this.transfers.size === 0) return 0
    let removed = 0
    for (const entry of Array.from(this.transfers.values())) {
      if (entry.connectionId === connectionId) {
        this.deleteEntry(entry)
        removed += 1
      }
    }
    return removed
  }

  public clear(): void {
    this.clearReaper()
    this.transfers.clear()
    this.scopeToTransferId.clear()
    this.latestScopeGeneration.clear()
    this.totalBufferedBytes = 0
  }

  private scheduleReaper(): void {
    if (this.reaperTimer !== null || this.transfers.size === 0) return
    let oldestCreatedAt = Number.POSITIVE_INFINITY
    for (const entry of this.transfers.values()) {
      if (entry.createdAt < oldestCreatedAt) oldestCreatedAt = entry.createdAt
    }
    if (!Number.isFinite(oldestCreatedAt)) return
    const delayMs = Math.max(50, oldestCreatedAt + this.ttlMs - this.now() + 25)
    this.reaperTimer = setTimeout(() => {
      this.reaperTimer = null
      this.pruneExpired()
      if (this.transfers.size > 0) {
        this.scheduleReaper()
      }
    }, delayMs)
    if (typeof this.reaperTimer.unref === 'function') {
      this.reaperTimer.unref()
    }
  }

  private clearReaper(): void {
    if (this.reaperTimer !== null) {
      clearTimeout(this.reaperTimer)
      this.reaperTimer = null
    }
  }

  private pruneExpired(): void {
    if (this.transfers.size === 0) {
      this.clearReaper()
      return
    }
    const cutoff = this.now() - this.ttlMs
    for (const entry of Array.from(this.transfers.values())) {
      if (entry.createdAt <= cutoff) {
        this.deleteEntry(entry)
      }
    }
    if (this.transfers.size === 0) {
      this.clearReaper()
    }
  }

  private evictToMakeRoom(incomingBytes: number): void {
    while (
      this.transfers.size > 0 &&
      (this.transfers.size >= this.maxTransfers ||
        this.totalBufferedBytes + incomingBytes > this.maxBufferedBytes)
    ) {
      const oldest = this.transfers.values().next().value
      if (!oldest) break
      this.deleteEntry(oldest)
    }
  }

  private deleteByScope(scopeKey: string): void {
    const prevId = this.scopeToTransferId.get(scopeKey)
    if (!prevId) return
    const entry = this.transfers.get(prevId)
    if (entry) {
      this.deleteEntry(entry)
    } else {
      this.scopeToTransferId.delete(scopeKey)
    }
  }

  private deleteEntry(entry: StoredChunkTransfer): void {
    this.transfers.delete(entry.transferId)
    if (this.scopeToTransferId.get(entry.scopeKey) === entry.transferId) {
      this.scopeToTransferId.delete(entry.scopeKey)
    }
    this.totalBufferedBytes = Math.max(0, this.totalBufferedBytes - entry.remainingBytes)
    if (this.transfers.size === 0) {
      this.clearReaper()
    }
  }
}
