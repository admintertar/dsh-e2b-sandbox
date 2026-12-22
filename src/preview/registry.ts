import { randomUUID } from 'node:crypto'

export interface PreviewSelection {
  sessionId: string
  sandboxId: string
  selectionId: string
}

export interface PreviewBinding extends PreviewSelection {
  connection: string
  taskRef: string
  port: number
  publicTraffic: boolean
}

export interface PreviewRoute {
  routeId: string
  binding: PreviewBinding
}

export class PreviewAuthorizationError extends Error {
  constructor() { super('Preview authorization denied') }
}

export function validateTarget(target: PreviewBinding): void {
  for (const value of [target.sessionId, target.sandboxId, target.selectionId, target.connection]) {
    if (typeof value !== 'string' || !value.trim() || value.length > 512 || /[\u0000-\u001f\u007f]/u.test(value)) {
      throw new TypeError('Invalid preview binding')
    }
  }
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(target.taskRef)) {
    throw new TypeError('Invalid preview binding')
  }
  if (!Number.isSafeInteger(target.port) || target.port < 1 || target.port > 65535 || target.port === 49983) {
    throw new TypeError('Invalid preview port')
  }
  if (typeof target.publicTraffic !== 'boolean') throw new TypeError('Invalid preview binding')
}

/** Host-only opaque routes bind every request to one selected task and explicit port. */
export class PreviewRegistry {
  private readonly routes = new Map<string, PreviewBinding>()

  register(binding: PreviewBinding): PreviewRoute {
    validateTarget(binding)
    const count = [...this.routes.values()].filter(item => item.sessionId === binding.sessionId).length
    if (count >= 32) throw new Error('Preview limit reached')
    const routeId = randomUUID()
    const value = { ...binding }
    this.routes.set(routeId, value)
    return { routeId, binding: value }
  }

  resolve(routeId: string, expected: PreviewBinding): PreviewRoute | undefined {
    const binding = this.routes.get(routeId)
    if (!binding || !sameBinding(binding, expected)) return undefined
    return { routeId, binding: { ...binding } }
  }

  get(routeId: string): PreviewBinding | undefined {
    const route = this.routes.get(routeId)
    return route ? { ...route.binding } : undefined
  }

  close(routeId: string, owner: Pick<PreviewSelection, 'sessionId' | 'selectionId'>): boolean {
    const binding = this.routes.get(routeId)
    if (!binding || binding.sessionId !== owner.sessionId || binding.selectionId !== owner.selectionId) return false
    return this.routes.delete(routeId)
  }

  invalidateSession(sessionId: string): void {
    for (const [routeId, binding] of this.routes) if (binding.sessionId === sessionId) this.routes.delete(routeId)
  }

  invalidateSelection(sessionId: string, selectionId: string): void {
    for (const [routeId, binding] of this.routes) {
      if (binding.sessionId === sessionId && binding.selectionId !== selectionId) this.routes.delete(routeId)
    }
  }

  invalidateConnection(connection: string): void {
    for (const [routeId, binding] of this.routes) if (binding.connection === connection) this.routes.delete(routeId)
  }

  clear(): void { this.routes.clear() }
}

export function previewPath(routeId: string, path: string): string | undefined {
  if (!/^[a-f0-9-]{36}$/u.test(routeId) || typeof path !== 'string' || path.length > 4096) return undefined
  try {
    const rawPath = path.split('?', 1)[0]
    const decoded = decodeURIComponent(rawPath)
    if (/[\u0000-\u001f\u007f]/u.test(decoded) || decoded.startsWith('//') || decoded.includes('\\')
      || decoded.split('/').some(part => part === '..' || part === '.')) return undefined
    const url = new URL(path, 'http://preview.invalid')
    if (url.origin !== 'http://preview.invalid' || url.username || url.password || url.pathname.includes('\\')) return undefined
    return url.pathname.startsWith('/') ? url.pathname : `/${url.pathname}`
  } catch {
    return undefined
  }
}

function sameBinding(left: PreviewBinding, right: PreviewBinding): boolean {
  return left.sessionId === right.sessionId && left.sandboxId === right.sandboxId
    && left.selectionId === right.selectionId && left.connection === right.connection
    && left.taskRef === right.taskRef && left.port === right.port && left.publicTraffic === right.publicTraffic
}
