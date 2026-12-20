import { randomUUID } from 'node:crypto'

export type PtyState = 'connecting' | 'connected' | 'disconnected' | 'exited' | 'paused' | 'expired' | 'invalid'
export type PtyFrameKind = 'data' | 'heartbeat' | 'status' | 'closed'
export type PtyLeaseOwner = 'agent' | 'user' | string
export type PtyFailureCode =
  | 'lease-held' | 'lease-invalid' | 'invalid-selection' | 'invalid-state'
  | 'sandbox-paused' | 'sandbox-expired' | 'credential-revoked' | 'pty-exited'
export type PtyUnavailableCode = 'sandbox-paused' | 'sandbox-expired' | 'invalid-selection'

export function sandboxPtyFailure(state: string): PtyUnavailableCode | undefined {
  if (state === 'paused') return 'sandbox-paused'
  if (state === 'expired' || state === 'deleted') return 'sandbox-expired'
  if (state !== 'running') return 'invalid-selection'
}

export interface PtyIdentity {
  readonly sessionId: string
  readonly connection: string
  readonly sandboxId: string
  readonly selectionId: string
  readonly pid: number
  readonly cwd: string
}

export interface PtyLease {
  readonly token: string
  readonly owner: PtyLeaseOwner
  readonly generation: number
  readonly issuedAt: number
  readonly expiresAt?: number
}

export type InputLease = PtyLease

export interface LeaseView {
  readonly owner: PtyLeaseOwner
  readonly generation: number
  readonly issuedAt: number
  readonly expiresAt?: number
}

export interface PtyFrame {
  readonly identity: PtyIdentity
  readonly sequence: number
  readonly kind: PtyFrameKind
  readonly data?: Uint8Array
  readonly state?: PtyState
  readonly reason?: string
  readonly lease?: LeaseView
  readonly leaseGeneration: number
}

export interface PtySnapshot {
  readonly identity: PtyIdentity
  readonly state: PtyState
  readonly sequence: number
  readonly leaseGeneration: number
  readonly reason?: string
  readonly lease?: LeaseView
}

export type PtyResult<T> = { readonly ok: true; readonly value: T } | {
  readonly ok: false
  readonly code: PtyFailureCode
  readonly reason: string
}

export type PtyFrameListener = (frame: PtyFrame) => void

const transitions: Record<PtyState, readonly PtyState[]> = {
  connecting: ['connected', 'disconnected', 'paused', 'expired', 'invalid', 'exited'],
  connected: ['disconnected', 'paused', 'expired', 'invalid', 'exited'],
  disconnected: ['connecting', 'connected', 'paused', 'expired', 'invalid', 'exited'],
  paused: ['connecting', 'connected', 'disconnected', 'expired', 'invalid', 'exited'],
  expired: [],
  invalid: [],
  exited: [],
}

export function samePtyIdentity(left: PtyIdentity, right: PtyIdentity): boolean {
  return left.sessionId === right.sessionId
    && left.connection === right.connection
    && left.sandboxId === right.sandboxId
    && left.selectionId === right.selectionId
    && left.pid === right.pid
    && left.cwd === right.cwd
}

function copyIdentity(identity: PtyIdentity): PtyIdentity { return { ...identity } }
function copyBytes(data: Uint8Array): Uint8Array { return new Uint8Array(data) }

function stateFailure(state: PtyState): PtyFailureCode {
  if (state === 'paused') return 'sandbox-paused'
  if (state === 'expired') return 'sandbox-expired'
  if (state === 'invalid') return 'credential-revoked'
  if (state === 'exited') return 'pty-exited'
  return 'invalid-state'
}

/** Pure PTY state and lease machine. Provider calls remain outside this class. */
export class PtyCore {
  private readonly identityValue: PtyIdentity
  private currentState: PtyState = 'connecting'
  private currentReason: string | undefined
  private currentSequence = 0
  private leaseValue: PtyLease | undefined
  private generation = 0
  private finalFrame: PtyFrame | undefined
  private readonly listeners = new Set<PtyFrameListener>()

  constructor(identity: PtyIdentity) {
    if (!Number.isSafeInteger(identity.pid) || identity.pid < 1) throw new TypeError('Invalid PTY PID')
    if (!identity.sessionId || !identity.connection || !identity.sandboxId || !identity.selectionId || !identity.cwd) {
      throw new TypeError('Incomplete PTY identity')
    }
    this.identityValue = copyIdentity(identity)
  }

  get identity(): PtyIdentity { return copyIdentity(this.identityValue) }
  get state(): PtyState { return this.currentState }
  get sequence(): number { return this.currentSequence }
  get isTerminal(): boolean { return this.currentState === 'exited' || this.currentState === 'expired' || this.currentState === 'invalid' }
  get closedFrame(): PtyFrame | undefined { return this.finalFrame }

  snapshot(now = Date.now()): PtySnapshot {
    this.expireLease(now)
    const lease = this.leaseValue
    return {
      identity: this.identity,
      state: this.currentState,
      sequence: this.currentSequence,
      leaseGeneration: this.generation,
      ...(this.currentReason ? { reason: this.currentReason } : {}),
      ...(lease ? {
        lease: {
          owner: lease.owner, generation: lease.generation, issuedAt: lease.issuedAt,
          ...(lease.expiresAt === undefined ? {} : { expiresAt: lease.expiresAt }),
        },
      } : {}),
    }
  }

  subscribe(listener: PtyFrameListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  transition(next: PtyState, reason?: string): PtyResult<PtyFrame> {
    if (next !== this.currentState && !transitions[this.currentState].includes(next)) {
      return { ok: false, code: 'invalid-state', reason: 'Cannot move PTY from ' + this.currentState + ' to ' + next }
    }
    this.currentState = next
    this.currentReason = reason
    if (next !== 'exited' && next !== 'expired' && next !== 'invalid') this.finalFrame = undefined
    if (next !== 'connected') this.revokeLease()
    return { ok: true, value: this.publish('status', undefined, next, reason) }
  }

  markConnected(): PtyResult<PtyFrame> { return this.transition('connected') }
  markDisconnected(reason = 'connection closed'): PtyResult<PtyFrame> { return this.transition('disconnected', reason) }
  markPaused(reason = 'sandbox paused'): PtyResult<PtyFrame> { return this.transition('paused', reason) }
  markExpired(reason = 'sandbox expired'): PtyResult<PtyFrame> { return this.transition('expired', reason) }
  markInvalid(reason = 'PTY identity is no longer valid'): PtyResult<PtyFrame> { return this.transition('invalid', reason) }
  markExited(reason = 'PTY exited'): PtyResult<PtyFrame> { return this.transition('exited', reason) }
  close(reason = 'output stream closed'): PtyFrame {
    if (this.finalFrame) return this.finalFrame
    if (!this.isTerminal && this.currentState !== 'paused') {
      this.currentState = 'disconnected'
      this.currentReason = reason
    }
    this.revokeLease()
    this.finalFrame = this.publish('closed', undefined, this.currentState, reason)
    return this.finalFrame
  }

  emitSnapshot(): PtyFrame { return this.publish('status', undefined, this.currentState, this.currentReason) }

  appendData(data: Uint8Array): PtyResult<PtyFrame> { return this.emitData(data) }

  emitData(data: Uint8Array): PtyResult<PtyFrame> {
    if (this.currentState !== 'connected') {
      return { ok: false, code: stateFailure(this.currentState), reason: this.currentReason ?? 'PTY is ' + this.currentState }
    }
    return { ok: true, value: this.publish('data', data) }
  }

  emitHeartbeat(): PtyFrame { return this.publish('heartbeat') }

  acquireInput(owner: PtyLeaseOwner, now = Date.now(), ttlMs = 0, takeover = false): PtyResult<PtyLease> {
    if (!owner) return { ok: false, code: 'lease-invalid', reason: 'Input owner is required' }
    const state = this.writeFailure()
    if (state) return state
    if (!Number.isFinite(ttlMs) || ttlMs < 0) return { ok: false, code: 'lease-invalid', reason: 'Invalid lease duration' }
    this.expireLease(now)
    if (this.leaseValue && !takeover) {
      return { ok: false, code: 'lease-held', reason: 'PTY input is controlled by another owner' }
    }
    this.generation += 1
    const lease: PtyLease = {
      token: randomUUID(), owner, generation: this.generation, issuedAt: now,
      ...(ttlMs > 0 ? { expiresAt: now + ttlMs } : {}),
    }
    this.leaseValue = lease
    this.publish('status', undefined, this.currentState)
    return { ok: true, value: lease }
  }

  takeoverInput(owner: PtyLeaseOwner, now = Date.now(), ttlMs = 0): PtyResult<PtyLease> {
    return this.acquireInput(owner, now, ttlMs, true)
  }

  releaseInput(token: string): PtyResult<void> {
    if (!this.leaseValue || this.leaseValue.token !== token) {
      return { ok: false, code: 'lease-invalid', reason: 'Input lease is no longer current' }
    }
    this.revokeLease()
    this.publish('status', undefined, this.currentState)
    return { ok: true, value: undefined }
  }

  revokeInput(): void {
    if (!this.leaseValue) return
    this.revokeLease()
    this.publish('status', undefined, this.currentState)
  }

  validateInput(token: string, identity = this.identityValue, now = Date.now()): PtyResult<PtyLease> {
    const identityResult = this.validateIdentity(identity)
    if (!identityResult.ok) return identityResult
    const state = this.writeFailure()
    if (state) return state
    this.expireLease(now)
    if (!this.leaseValue || this.leaseValue.token !== token) {
      return { ok: false, code: 'lease-invalid', reason: 'Input lease is no longer current' }
    }
    return { ok: true, value: this.leaseValue }
  }

  validateIdentity(identity: PtyIdentity): PtyResult<void> {
    return samePtyIdentity(identity, this.identityValue)
      ? { ok: true, value: undefined }
      : { ok: false, code: 'invalid-selection', reason: 'PTY selection or identity changed' }
  }

  private writeFailure(): PtyResult<never> | undefined {
    if (this.currentState === 'connected') return
    return { ok: false, code: stateFailure(this.currentState), reason: this.currentReason ?? 'PTY is ' + this.currentState }
  }

  private expireLease(now: number): void {
    if (this.leaseValue?.expiresAt !== undefined && this.leaseValue.expiresAt <= now) {
      this.revokeLease()
      this.publish('status', undefined, this.currentState)
    }
  }

  private revokeLease(): void {
    if (!this.leaseValue) return
    this.leaseValue = undefined
    this.generation += 1
  }

  private publish(kind: PtyFrameKind, data?: Uint8Array, state?: PtyState, reason?: string): PtyFrame {
    const lease = this.leaseValue
    const frame: PtyFrame = {
      identity: this.identity,
      sequence: ++this.currentSequence,
      kind,
      ...(data === undefined ? {} : { data: copyBytes(data) }),
      ...(state === undefined ? {} : { state }),
      ...(reason === undefined ? {} : { reason }),
      leaseGeneration: this.generation,
      ...(lease ? { lease: { owner: lease.owner, generation: lease.generation, issuedAt: lease.issuedAt, ...(lease.expiresAt === undefined ? {} : { expiresAt: lease.expiresAt }) } } : {}),
    }
    for (const listener of [...this.listeners]) {
      try { listener(frame) } catch { /* A disconnected output subscriber cannot break the PTY. */ }
    }
    return frame
  }
}
