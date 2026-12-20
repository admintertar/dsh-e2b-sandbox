import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CodeSnapshot, CodeAction, CodeExecution } from './types.js'
import { PLUGIN_ID } from '../plugin-id.js'

export const codeService = 'e2bCodeInterpreter'
export interface CodeRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<CodeSnapshot>
  manage(sessionId: string, sandboxId: string, selectionId: string, action: CodeAction, contextId: string | undefined, name: string | undefined, language: string | undefined, signal: AbortSignal): Promise<RemoteResult<CodeSnapshot>>
  run(sessionId: string, sandboxId: string, selectionId: string, contextId: string, code: string, executionId: string, artifacts: string[], signal: AbortSignal): Promise<RemoteResult<CodeExecution>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap { e2bCodeInterpreter: CodeRemote }
}

function codec(typeSymbol: string, parse: (value: unknown) => unknown = value => {
  if (typeof value !== 'string' || !value || value.length > 64_000) throw new TypeError('Invalid code interpreter string')
  return value
}) { return { mode: 'strict' as const, typeSymbol, create: () => ({ parse }) } }
function parameter(name: string, acceptsUndefined = false) {
  return { name, wire: name, source: 'json' as const, ...(acceptsUndefined ? { acceptsUndefined: true as const } : {}), codec: codec('string') }
}
function descriptor(name: string, parameters: InvocationDescriptor['parameters'], streaming = false): InvocationDescriptor {
  return {
    id: PLUGIN_ID + '#' + codeService + '/' + name, service: codeService, namespace: codeService,
    method: name, ...(streaming ? { mode: 'stream' as const } : {}), invocation: { kind: 'direct' }, parameters,
    cancellation: { parameter: 'signal' },
    result: {
      mode: 'strict', typeSymbol: name === 'run' ? 'CodeExecution' : 'CodeSnapshot',
      create: () => ({ parse: (value: unknown) => {
        if (!value || typeof value !== 'object') throw new TypeError('Invalid code interpreter response')
        return value
      } }),
    },
  }
}
const session = { ...parameter('sessionId'), codec: codec('SessionId', value => {
  if (typeof value !== 'string' || !value || value.length > 256) throw new TypeError('Invalid DSH session ID')
  return value as SessionId
}) }
const target = [parameter('sandboxId'), parameter('selectionId')]
export const codeDescriptors = [
  descriptor('watch', [session], true),
  descriptor('manage', [session, ...target,
    { ...parameter('action'), codec: codec('CodeAction', value => {
      if (value !== 'create' && value !== 'restart' && value !== 'release' && value !== 'refresh') throw new TypeError('Invalid context operation')
      return value
    }) }, parameter('contextId', true), parameter('name', true), parameter('language', true),
  ]),
  descriptor('run', [session, ...target,
    parameter('contextId'), parameter('code'), parameter('executionId'),
    { name: 'artifacts', wire: 'artifacts', source: 'json', codec: { mode: 'strict', typeSymbol: 'string[]', create: () => ({ parse: (value: unknown) => {
      if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new TypeError('Invalid artifact paths')
      return value
    } }) } },
  ]),
] as const
