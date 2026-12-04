import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { clearTimeout, setTimeout } from 'node:timers'

const MAX_GRANTS = 32
const MAX_PROFILES_PER_GRANT = 256
const MAX_PREVIEW_BYTES = 128 * 1024
const CLAIM_TIMEOUT_MS = 2_000
const APPROVAL_TIMEOUT_MS = 45_000
const APPROVAL_COOLDOWN_MS = 60_000
const GLOBAL_PROMPT_INTERVAL_MS = 2_000
const GLOBAL_DENIAL_INTERVAL_MS = 5_000

const IDENTIFIER = /^[a-zA-Z0-9_-]{1,128}$/
const DIGEST = /^[0-9a-f]{64}$/
const TOKEN = /^[a-zA-Z0-9_-]{43}$/
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u

export interface McpClientGrant {
  readonly id: string
  readonly label: string
  readonly digest: string
  readonly profileIds: readonly string[]
}

export interface McpAccessOptions {
  onPending(id: string): void
  onClosed(id: string): void
  isCurrentProfile(profileId: string, revision: number): boolean
  now?: () => number
}

export interface McpAccessRequest {
  readonly clientId: string
  readonly authenticatedSubject?: string
  readonly profileId: string
  readonly revision: number
  readonly access: 'blocked' | 'readOnly' | 'readWrite'
  readonly profileReadOnly: boolean
  readonly mode: 'read' | 'write'
  readonly destructive?: boolean
  readonly autoApproveWrites?: boolean
  readonly preview: string
  readonly signal?: AbortSignal
}

export interface McpApproval {
  readonly id: string
  readonly clientId: string
  readonly clientLabel: string
  readonly profileId: string
  readonly mode: McpAccessRequest['mode']
  readonly preview: string
}

export interface McpAccessLease {
  assertCurrent(): void
  consumeForDispatch(): void
  isDispatched(): boolean
}

export type McpAccessErrorCode =
  | 'invalid_grants'
  | 'ACCESS_DENIED'
  | 'forbidden'
  | 'stale_authorization'
  | 'aborted'
  | 'approval_busy'
  | 'approval_cooldown'
  | 'approval_denied'
  | 'approval_expired'
  | 'approval_unavailable'
  | 'authorization_consumed'

export class McpAccessError extends Error {
  constructor(readonly code: McpAccessErrorCode) {
    super(code)
    this.name = 'McpAccessError'
  }
}

interface InstalledGrant {
  readonly record: McpClientGrant
  readonly digest: Buffer
  readonly subject: string
  readonly profiles: ReadonlySet<string>
}

interface PendingApproval {
  readonly prompt: McpApproval
  readonly assertCurrent: () => void
  readonly resolve: () => void
  readonly reject: (error: McpAccessError) => void
  readonly signal?: AbortSignal
  readonly abort: () => void
  panelId: string | null
  deadline: number
  timer?: ReturnType<typeof setTimeout>
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest()
}

function isGrantLabel(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 80 &&
    value.trim() === value && !CONTROL_CHARACTER.test(value)
}

function validProfileIds(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length > MAX_PROFILES_PER_GRANT) return null
  const values: string[] = []
  const seen = new Set<string>()
  for (const value of input) {
    if (typeof value !== 'string' || !IDENTIFIER.test(value) || seen.has(value)) return null
    seen.add(value)
    values.push(value)
  }
  return values.sort()
}

function readGrant(input: unknown): McpClientGrant | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null
  if (Object.keys(input).length !== 4 || !Object.hasOwn(input, 'id') ||
    !Object.hasOwn(input, 'label') || !Object.hasOwn(input, 'digest') ||
    !Object.hasOwn(input, 'profileIds')) return null
  if (!('id' in input) || typeof input.id !== 'string' || !IDENTIFIER.test(input.id) ||
    !('label' in input) || !isGrantLabel(input.label) ||
    !('digest' in input) || typeof input.digest !== 'string' || !DIGEST.test(input.digest) ||
    !('profileIds' in input)) return null

  const profileIds = validProfileIds(input.profileIds)
  return profileIds === null ? null : {
    id: input.id,
    label: input.label,
    digest: input.digest,
    profileIds,
  }
}

export function createMcpGrant(label: string, profileIds: readonly string[]): {
  token: string
  grant: McpClientGrant
} {
  const normalizedLabel = typeof label === 'string' ? label.trim() : ''
  const normalizedProfiles = validProfileIds(profileIds)
  if (!isGrantLabel(normalizedLabel) || normalizedProfiles === null) {
    throw new McpAccessError('invalid_grants')
  }

  const token = randomBytes(32).toString('base64url')
  return {
    token,
    grant: {
      id: randomUUID(),
      label: normalizedLabel,
      digest: hashToken(token).toString('hex'),
      profileIds: normalizedProfiles,
    },
  }
}

function hasSameGrant(grant: InstalledGrant, record: McpClientGrant): boolean {
  return grant.record.label === record.label && grant.record.digest === record.digest &&
    grant.profiles.size === record.profileIds.length &&
    record.profileIds.every((id) => grant.profiles.has(id))
}

function scopeKey(clientId: string, profileId: string): string {
  return clientId + ':' + profileId
}

export class McpAccess {
  private grants = new Map<string, InstalledGrant>()
  private readonly profiles = new Map<string, symbol>()
  private readonly cooldowns = new Map<string, number>()
  private pending: PendingApproval | null = null
  private nextPromptAt = 0
  private disposed = false
  private readonly now: () => number

  constructor(private readonly options: McpAccessOptions) {
    this.now = options.now ?? (() => performance.now())
  }

  replaceGrants(input: unknown): void {
    if (this.disposed) throw new McpAccessError('stale_authorization')
    try {
      this.grants = this.buildGrants(input)
    } catch {
      this.grants.clear()
      this.profiles.clear()
      this.finishApproval('stale_authorization')
      throw new McpAccessError('invalid_grants')
    }

    for (const profileId of this.profiles.keys()) {
      if (![...this.grants.values()].some((grant) => grant.profiles.has(profileId))) {
        this.profiles.delete(profileId)
      }
    }
    if (this.pending) this.findPending(this.pending.prompt.id)
  }

  private buildGrants(input: unknown): Map<string, InstalledGrant> {
    if (!Array.isArray(input) || input.length > MAX_GRANTS) {
      throw new McpAccessError('invalid_grants')
    }

    const next = new Map<string, InstalledGrant>()
    const digests = new Set<string>()
    for (const value of input) {
      const record = readGrant(value)
      if (record === null || next.has(record.id) || digests.has(record.digest)) {
        throw new McpAccessError('invalid_grants')
      }
      digests.add(record.digest)
      const previous = this.grants.get(record.id)
      next.set(record.id, previous && hasSameGrant(previous, record) ? previous : {
        record,
        digest: Buffer.from(record.digest, 'hex'),
        subject: randomUUID(),
        profiles: new Set(record.profileIds),
      })
    }
    return next
  }

  authenticate(token: string): string | null {
    return this.matchGrant(token)?.record.id ?? null
  }

  authenticateRequest(token: string): string | null {
    return this.matchGrant(token)?.subject ?? null
  }

  resolveAuthenticatedRequest(subject: string): string | null {
    for (const grant of this.grants.values()) {
      if (grant.subject === subject) return grant.record.id
    }
    return null
  }

  private matchGrant(token: string): InstalledGrant | null {
    if (this.disposed || typeof token !== 'string' || !TOKEN.test(token)) return null

    const digest = hashToken(token)
    let match: InstalledGrant | null = null
    for (const grant of this.grants.values()) {
      if (timingSafeEqual(grant.digest, digest)) match = grant
    }
    return match
  }

  hasGrant(clientId: string, profileId: string): boolean {
    return this.grants.get(clientId)?.profiles.has(profileId) === true
  }

  async authorize(input: McpAccessRequest): Promise<McpAccessLease> {
    const { clientId, authenticatedSubject, profileId, revision, access, profileReadOnly, mode, preview, destructive, signal } = input
    const grant = this.grants.get(clientId)
    if (authenticatedSubject !== undefined && grant?.subject !== authenticatedSubject) {
      throw new McpAccessError('stale_authorization')
    }
    if (!grant?.profiles.has(profileId) || !Number.isSafeInteger(revision) || revision < 0 ||
      (access !== 'blocked' && access !== 'readOnly' && access !== 'readWrite') ||
      (mode !== 'read' && mode !== 'write') ||
      typeof preview !== 'string' || preview.length === 0 ||
      Buffer.byteLength(preview, 'utf8') > MAX_PREVIEW_BYTES) {
      throw new McpAccessError('forbidden')
    }
    if (mode === 'write' && (access !== 'readWrite' || profileReadOnly !== false)) throw new McpAccessError('ACCESS_DENIED')
    if (access === 'blocked') throw new McpAccessError('forbidden')

    const profileLease = this.profiles.get(profileId) ?? Symbol()
    this.profiles.set(profileId, profileLease)
    const assertCurrent = (): void => {
      if (signal?.aborted) throw new McpAccessError('aborted')
      if (this.disposed || this.grants.get(clientId) !== grant ||
        this.profiles.get(profileId) !== profileLease ||
        this.options.isCurrentProfile(profileId, revision) !== true) {
        throw new McpAccessError('stale_authorization')
      }
    }
    assertCurrent()

    if (mode === 'write' && input.autoApproveWrites !== true) {
      await this.requestApproval({
        id: randomUUID(), clientId, clientLabel: grant.record.label, profileId, mode,
        preview: destructive === true ? '[DESTRUCTIVE] ' + preview : preview,
      }, assertCurrent, signal)
      assertCurrent()
    }

    let consumed = false
    return {
      assertCurrent,
      consumeForDispatch: () => {
        assertCurrent()
        if (consumed) throw new McpAccessError('authorization_consumed')
        consumed = true
      },
      isDispatched: () => consumed,
    }
  }

  claim(id: string, panelId: string): McpApproval | null {
    const pending = this.findPending(id)
    if (!pending || typeof panelId !== 'string' || panelId.length === 0 || panelId.length > 128 ||
      CONTROL_CHARACTER.test(panelId) || (pending.panelId !== null && pending.panelId !== panelId)) {
      return null
    }

    if (pending.panelId === null) {
      pending.panelId = panelId
      this.scheduleExpiry(pending, APPROVAL_TIMEOUT_MS)
    }
    return { ...pending.prompt }
  }

  resolve(id: string, panelId: string, approved: boolean): boolean {
    const pending = this.findPending(id)
    if (!pending || pending.panelId === null || pending.panelId !== panelId ||
      typeof approved !== 'boolean') return false
    this.finishApproval(approved ? undefined : 'approval_denied')
    return true
  }

  invalidateProfile(profileId: string): void {
    this.profiles.delete(profileId)
    if (this.pending?.prompt.profileId === profileId) this.finishApproval('stale_authorization')
  }

  dispose(): void {
    this.disposed = true
    this.grants.clear()
    this.profiles.clear()
    this.cooldowns.clear()
    this.finishApproval('stale_authorization')
  }

  private requestApproval(
    prompt: McpApproval,
    assertCurrent: () => void,
    signal?: AbortSignal
  ): Promise<void> {
    if (this.pending) throw new McpAccessError('approval_busy')

    const now = this.now()
    for (const [key, until] of this.cooldowns) {
      if (until <= now) this.cooldowns.delete(key)
    }
    const key = scopeKey(prompt.clientId, prompt.profileId)
    if (this.nextPromptAt > now || this.cooldowns.has(key)) {
      throw new McpAccessError('approval_cooldown')
    }
    this.nextPromptAt = now + GLOBAL_PROMPT_INTERVAL_MS

    return new Promise<void>((resolve, reject) => {
      const pending: PendingApproval = {
        prompt, assertCurrent, resolve, reject, signal, panelId: null, deadline: now,
        abort: () => this.finishApproval('aborted'),
      }
      this.pending = pending
      signal?.addEventListener('abort', pending.abort, { once: true })
      if (signal?.aborted) {
        this.finishApproval('aborted')
        return
      }
      this.scheduleExpiry(pending, CLAIM_TIMEOUT_MS)
      try {
        this.options.onPending(prompt.id)
      } catch {
        if (this.pending === pending) this.finishApproval('approval_unavailable')
      }
    })
  }

  private scheduleExpiry(pending: PendingApproval, delay: number): void {
    clearTimeout(pending.timer)
    pending.deadline = this.now() + delay
    pending.timer = setTimeout(() => {
      if (this.pending === pending) this.finishApproval('approval_expired')
    }, delay)
    pending.timer.unref()
  }

  private findPending(id: string): PendingApproval | null {
    const pending = this.pending
    if (!pending || pending.prompt.id !== id) return null
    if (this.now() >= pending.deadline) {
      this.finishApproval('approval_expired')
      return null
    }
    try {
      pending.assertCurrent()
      return pending
    } catch (error) {
      this.finishApproval(error instanceof McpAccessError ? error.code : 'stale_authorization')
      return null
    }
  }

  private finishApproval(error?: McpAccessErrorCode): void {
    const pending = this.pending
    if (!pending) return
    this.pending = null
    clearTimeout(pending.timer)
    pending.signal?.removeEventListener('abort', pending.abort)

    if (error === 'approval_denied' || error === 'approval_expired' || error === 'approval_unavailable') {
      const { clientId, profileId } = pending.prompt
      const now = this.now()
      this.cooldowns.set(scopeKey(clientId, profileId), now + APPROVAL_COOLDOWN_MS)
      this.nextPromptAt = Math.max(this.nextPromptAt, now + GLOBAL_DENIAL_INTERVAL_MS)
    }
    if (error) pending.reject(new McpAccessError(error))
    else pending.resolve()

    try {
      this.options.onClosed(pending.prompt.id)
    } catch {
      // The prompt is settled even if the panel has already closed.
    }
  }
}
