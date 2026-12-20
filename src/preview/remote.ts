/** Session-bound preview routes expose opaque references, never E2B endpoint credentials. */
import { randomUUID } from 'node:crypto'
import type { Sandbox } from 'e2b'
import type { TaskStatus } from '../tasks/types.js'
import { PreviewAuthorizationError, PreviewRegistry, type PreviewBinding } from './registry.js'

export type PreviewStatus = 'starting' | 'not_listening' | 'ready' | 'stopped' | 'expired'
  | 'unavailable' | 'denied' | 'unverified'

export interface PreviewSnapshot {
  routeId: string
  sandboxId: string
  taskRef: string
  port: number
  access: 'public' | 'protected'
  status: PreviewStatus
  publicUrl?: string
}

export interface PreviewTaskState {
  status: TaskStatus
  ports: { port: number, state: string }[]
  portsVerified: boolean
}

export interface PreviewContext {
  sandbox: Sandbox
  sessionId: string
  sandboxId: string
  selectionId: string
  connection: string
  allowPublicTraffic: boolean
  endAt: string
  isCurrent(): boolean
}

export type ResolvePreview = (sessionId: string, signal: AbortSignal) => Promise<PreviewContext>
export type ReadTaskPorts = (sessionId: string, taskRef: string, selectionId: string, signal: AbortSignal,
  allowed?: () => boolean) => Promise<PreviewTaskState>

/** Owned by the Host runtime, with a new authorization check for each registration and read. */
export class PreviewService {
  private readonly registry = new PreviewRegistry()

  constructor(private readonly resolve: ResolvePreview, private readonly readPorts: ReadTaskPorts) {}

  async register(
    sessionId: string, sandboxId: string, selectionId: string, taskRef: string, port: number,
    signal: AbortSignal, allowed: () => boolean,
  ): Promise<PreviewSnapshot> {
    const context = await this.context(sessionId, sandboxId, selectionId, signal, allowed)
    const binding: PreviewBinding = { sessionId, sandboxId, selectionId, connection: context.connection,
      taskRef, port, publicTraffic: context.allowPublicTraffic }
    const task = await this.readPorts(sessionId, taskRef, selectionId, signal, allowed)
    this.assertCurrent(context, signal, allowed)
    const status = previewStatus(task, port, context.endAt)
    if (status !== 'ready') return project('', binding, status)
    const route = this.registry.register(binding)
    return project(route.routeId, binding, status, context.sandbox)
  }

  async current(routeId: string, expected: PreviewBinding, signal: AbortSignal, allowed: () => boolean) {
    const context = await this.context(expected.sessionId, expected.sandboxId, expected.selectionId, signal, allowed)
    const route = this.registry.resolve(routeId, expected)
    if (!route || route.binding.connection !== context.connection) return undefined
    this.assertCurrent(context, signal, allowed)
    return route.binding
  }

  async ports(binding: PreviewBinding, signal: AbortSignal, allowed: () => boolean): Promise<PreviewTaskState> {
    const context = await this.context(binding.sessionId, binding.sandboxId, binding.selectionId, signal, allowed)
    if (context.connection !== binding.connection || context.allowPublicTraffic !== binding.publicTraffic) {
      throw new Error('Preview connection or access scope changed')
    }
    const task = await this.readPorts(binding.sessionId, binding.taskRef, binding.selectionId, signal, allowed)
    this.assertCurrent(context, signal, allowed)
    return task
  }

  close(routeId: string, sessionId: string, selectionId: string): boolean {
    return this.registry.close(routeId, { sessionId, selectionId })
  }

  invalidateSession(sessionId: string): void { this.registry.invalidateSession(sessionId) }
  invalidateSelection(sessionId: string, selectionId: string): void { this.registry.invalidateSelection(sessionId, selectionId) }
  invalidateConnection(connection: string): void { this.registry.invalidateConnection(connection) }
  dispose(): void { this.registry.clear() }

  private async context(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal, allowed: () => boolean) {
    signal.throwIfAborted()
    if (!allowed()) throw new PreviewAuthorizationError()
    const value = await this.resolve(sessionId, signal)
    this.assertCurrent(value, signal, allowed)
    if (value.sessionId !== sessionId || value.sandboxId !== sandboxId || value.selectionId !== selectionId) {
      throw new Error('Preview selection changed')
    }
    return value
  }

  private assertCurrent(context: PreviewContext, signal: AbortSignal, allowed: () => boolean) {
    signal.throwIfAborted()
    if (!allowed()) throw new PreviewAuthorizationError()
    if (!context.isCurrent()) throw new Error('Preview selection or connection changed')
  }
}

/** A port is ready only after its owning runner reports a verified current listener. */
export function previewStatus(task: PreviewTaskState, port: number, endAt: string): PreviewStatus {
  if (task.status === 'expired' || Date.parse(endAt) <= Date.now()) return 'expired'
  if (task.status === 'starting') return 'starting'
  if (task.status === 'completed' || task.status === 'failed' || task.status === 'timed_out'
    || task.status === 'stopping' || task.status === 'stopped') return 'stopped'
  if (task.status !== 'running' || !task.portsVerified) return 'unverified'
  return task.ports.some(item => item.port === port && item.state === 'listening') ? 'ready' : 'not_listening'
}

function project(routeId: string, binding: PreviewBinding, status: PreviewStatus, sandbox?: Sandbox): PreviewSnapshot {
  return {
    routeId, sandboxId: binding.sandboxId, taskRef: binding.taskRef, port: binding.port,
    access: binding.publicTraffic ? 'public' : 'protected', status,
    ...(status === 'ready' && binding.publicTraffic && sandbox ? { publicUrl: sandbox.getHost(binding.port) } : {}),
  }
}
