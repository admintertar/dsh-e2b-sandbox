/** Explicit Host and browser descriptors for the session-scoped background task service. */
import type { InvocationDescriptor, RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { TaskAction, TaskListResult, TaskOutputFrame, TaskResult, TaskSnapshot } from './types.js'
import { PLUGIN_ID } from '../plugin-id.js'

export const taskService = 'e2bSandboxTasks'
const states = new Set(['starting', 'running', 'stopping', 'completed', 'failed', 'timed_out', 'stopped', 'disconnected', 'invalid', 'expired'])
export interface TaskRemote {
  list(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<RemoteResult<TaskListResult>>
  manage(
    sessionId: string, sandboxId: string, selectionId: string, taskRef: string, action: TaskAction,
    input: string, waitTimeoutMs: number, signal: AbortSignal,
  ): Promise<RemoteResult<TaskResult>>
  watch(sessionId: string, sandboxId: string, selectionId: string, taskRef: string, signal: AbortSignal): AsyncIterable<TaskOutputFrame>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxTasks: TaskRemote
  }
}

function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || value.includes('\0')) throw new TypeError('Invalid task identifier')
  return value
}

function taskRef(value: unknown): string {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(identifier(value))) throw new TypeError('Invalid task reference')
  return value as string
}

function parseAction(value: unknown): TaskAction {
  if (value === 'connect' || value === 'wait' || value === 'sendStdin' || value === 'kill') return value
  throw new TypeError('Invalid background task action')
}

function parseInput(value: unknown) {
  if (typeof value !== 'string' || new TextEncoder().encode(value).byteLength > 16_384) throw new TypeError('Invalid stdin data')
  return value
}

function parseWait(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 25_000) throw new TypeError('Invalid wait timeout')
  return value
}

function parseOutput(value: unknown): TaskOutputFrame {
  const frame = value as TaskOutputFrame
  taskRef(frame?.taskRef)
  if (typeof frame.stdout !== 'string' || typeof frame.stderr !== 'string' || frame.stdout.length + frame.stderr.length > 24_000
    || typeof frame.ended !== 'boolean' || typeof frame.historyGap !== 'boolean' || !Number.isSafeInteger(frame.nextSequence) || frame.nextSequence < 0) {
    throw new TypeError('Invalid background output frame')
  }
  return frame
}

function parseTask(value: TaskSnapshot) {
  taskRef(value?.taskRef)
  identifier(value.sandboxId)
  if (value.kind !== 'command' || !states.has(value.status) || typeof value.command !== 'string' || value.command.length > 8192
    || typeof value.stdinEnabled !== 'boolean' || !Number.isFinite(value.elapsedMs) || !Number.isFinite(value.startedAt)
    || !Number.isSafeInteger(value.taskTimeoutMs) || typeof value.sandboxEndAt !== 'string' || typeof value.historyGap !== 'boolean') {
    throw new TypeError('Invalid background task')
  }
}

function parseList(value: unknown): TaskListResult {
  const frame = value as TaskListResult
  if (!Array.isArray(frame?.tasks) || frame.tasks.length > 16 || !Array.isArray(frame.issues)
    || frame.issues.some(issue => typeof issue?.reason !== 'string')) throw new TypeError('Invalid background task list')
  frame.tasks.forEach(parseTask)
  return frame
}

function parseResult(value: unknown): TaskResult {
  const result = value as TaskResult
  parseTask(result?.task)
  if (result.output && parseOutput(result.output).taskRef !== result.task.taskRef) throw new TypeError('Output target changed')
  if (result.waitTimedOut !== undefined && typeof result.waitTimedOut !== 'boolean') throw new TypeError('Invalid task wait result')
  const cleanup = result.cleanup
  if (cleanup && (typeof cleanup.portsVerified !== 'boolean' || !Array.isArray(cleanup.ports) || !Array.isArray(cleanup.others)
    || cleanup.ports.some(item => !Number.isSafeInteger(item.port) || item.port < 1 || item.port > 65535
      || !['closed', 'listening', 'unverified'].includes(item.state))
    || cleanup.others.some(item => !states.has(item.status) || !taskRef(item.taskRef)))) {
    throw new TypeError('Invalid task cleanup result')
  }
  return result
}

function parameter(name: string, typeSymbol: string, parse: (value: unknown) => unknown = identifier): InvocationDescriptor['parameters'][number] {
  return { name, wire: name, source: 'json', codec: { mode: 'strict', typeSymbol, create: () => ({ parse }) } }
}

const selection = [parameter('sessionId', 'SessionId'), parameter('sandboxId', 'string'), parameter('selectionId', 'string')]
const target = [...selection, parameter('taskRef', 'string', taskRef)]
const descriptor = {
  namespace: taskService, service: taskService, invocation: { kind: 'direct' as const }, cancellation: { parameter: 'signal' as const },
}

export const taskDescriptors: InvocationDescriptor[] = [
  {
    ...descriptor, id: PLUGIN_ID + '#e2bSandboxTasks/list', method: 'list', parameters: selection,
    result: { mode: 'strict', typeSymbol: 'TaskListResult', create: () => ({ parse: parseList }), decode: parseList },
  },
  {
    ...descriptor, id: PLUGIN_ID + '#e2bSandboxTasks/manage', method: 'manage',
    parameters: [...target, parameter('action', 'TaskAction', parseAction), parameter('input', 'string', parseInput),
      parameter('waitTimeoutMs', 'number', parseWait)],
    result: { mode: 'strict', typeSymbol: 'TaskResult', create: () => ({ parse: parseResult }), decode: parseResult },
  },
  {
    ...descriptor, id: PLUGIN_ID + '#e2bSandboxTasks/watch', method: 'watch', mode: 'stream', parameters: target,
    result: { mode: 'strict', typeSymbol: 'TaskOutputFrame', create: () => ({ parse: parseOutput }) },
  },
]
