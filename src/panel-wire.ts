/** Shared Remote descriptor. Both bundles use the same endpoint and cancellation contract. */
import type { InvocationDescriptor } from '@deepseek-ai/dsh-typert-protocol'
import type { PanelSnapshot } from './panel.js'
import { PLUGIN_ID } from './plugin-id.js'

export const panelService = 'e2bSandboxPanel'
export interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxPanel: PanelRemote
  }
}

/** Validate the resource used by the Gateway's session access check. */
function sessionId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing session ID')
  return value
}

/** Reject incomplete frames before they reach the panel observer. */
export function parseSnapshot(value: unknown): PanelSnapshot {
  const frame = value as PanelSnapshot
  if (!frame || !Number.isSafeInteger(frame.version) || !Array.isArray(frame.activities)
    || (frame.sandbox !== null && typeof frame.sandbox?.sandboxId !== 'string')) {
    throw new TypeError('Invalid E2B panel snapshot')
  }
  sessionId(frame.sessionId)
  return frame
}

export const panelDescriptor: InvocationDescriptor = {
  id: PLUGIN_ID + '#e2bSandboxPanel/watch', service: panelService, namespace: panelService,
  method: 'watch', mode: 'stream', invocation: { kind: 'direct' },
  parameters: [{
    name: 'sessionId', wire: 'sessionId', source: 'json',
    codec: { mode: 'strict', typeSymbol: 'SessionId', create: () => ({ parse: sessionId }) },
  }],
  cancellation: { parameter: 'signal' },
  result: { mode: 'strict', typeSymbol: 'PanelSnapshot', create: () => ({ parse: parseSnapshot }) },
}
