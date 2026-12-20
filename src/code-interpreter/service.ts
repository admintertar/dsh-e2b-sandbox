import { randomUUID } from 'node:crypto'
import { CodeState, MAX_EXECUTIONS, type CodeScope } from './state.js'
import { codeIssue, CodeFault, fault } from './errors.js'
import { artifactPaths } from './artifacts.js'
import { executeCode } from './execution.js'
import { CODE_LANGUAGES, CODE_WORKSPACE, codeSessionWorkspace, type CodeAccess, type CodeExecution, type CodeRequest, type CodeResolver, type CodeTarget, type OwnedContext } from './types.js'

export class CodeInterpreterService {
  readonly state = new CodeState()
  private readonly lifetime = new AbortController()

  constructor(private readonly resolve: CodeResolver) {}

  private async access(sessionId: string, signal: AbortSignal, target?: CodeTarget) {
    const lifetime = AbortSignal.any([signal, this.lifetime.signal])
    lifetime.throwIfAborted()
    const access = await this.resolve(sessionId, lifetime, target)
    return { access, signal: lifetime, scope: this.state.scope(sessionId, access.connection, access.sandboxId) }
  }

  async snapshot(sessionId: string, signal: AbortSignal, target?: CodeTarget) {
    const { access, scope } = await this.access(sessionId, signal, target)
    return this.state.snapshot(sessionId, { sandboxId: access.sandboxId, selectionId: access.selectionId, templateId: access.templateId }, scope)
  }

  private owned(scope: CodeScope, id: string | undefined): OwnedContext {
    const context = id && scope.contexts.get(id)
    if (!context) fault('invalid', 'Context does not belong to this session and selected sandbox.', 'Refresh contexts and choose a context from the current sandbox.')
    return context
  }

  private idle(context: OwnedContext): void {
    if (context.view.status !== 'ready' && context.view.status !== 'missing') {
      fault('busy', 'This context is busy.', 'Wait for its current operation to finish, then retry.')
    }
  }

  async manage(sessionId: string, request: CodeRequest, signal: AbortSignal, allowed = () => true) {
    const { access, scope } = await this.access(sessionId, signal, request)
    const assert = async () => {
      if (!allowed()) fault('permission', 'Session access was revoked.', 'Reconnect with permission to this DSH session.')
      await access.assert()
    }
    await assert()
    const client = await access.connect()
    await assert()
    try {
      if (request.action === 'create') {
        if (scope.creating) fault('busy', 'A context is being created.', 'Wait and refresh contexts.')
        const name = request.name?.trim()
        const language = request.language ?? 'python'
        if (!name || name.length > 80 || !CODE_LANGUAGES.includes(language as typeof CODE_LANGUAGES[number])) {
          fault('invalid', 'Provide a context name (1–80 characters) and Python, JavaScript or TypeScript.', 'Choose the desired language and enter a context name.')
        }
        if ([...scope.contexts.values()].some(item => item.view.name === name)) fault('invalid', 'A context with this name already exists.', 'Choose another name or reuse the existing context ID.')
        if (scope.contexts.size >= 32) fault('invalid', 'This session already owns 32 contexts in this sandbox.', 'Release an unused context first.')
        scope.creating = true
        try {
          await assert()
          const cwd = codeSessionWorkspace(sessionId)
          for (const path of [CODE_WORKSPACE, CODE_WORKSPACE + '/.dsh-code', cwd]) {
            if (!await access.sandbox.files.exists(path, { signal })) {
              await access.sandbox.files.makeDir(path, { signal })
            }
          }
          await assert()
          const sdk = await client.createCodeContext({ language, cwd, requestTimeoutMs: 25_000 })
          try { await assert() }
          catch (error) { await client.removeCodeContext(sdk).catch(() => undefined); throw error }
          if (!sdk.id || sdk.language !== language || sdk.cwd !== cwd) {
            await client.removeCodeContext(sdk).catch(() => undefined)
            fault('invalid', 'Interpreter returned an unexpected context.', 'Refresh the sandbox and verify its interpreter template.')
          }
          const id = randomUUID()
          scope.contexts.set(id, { sdk, view: { id, name, language, cwd: sdk.cwd, status: 'ready' } })
          scope.languages.set(language, 'verified')
        } catch (error) {
          if (codeIssue(error).kind === 'language') scope.languages.set(language, 'unavailable')
          throw error
        } finally { scope.creating = false }
      } else if (request.action === 'refresh') {
        const contexts = await client.listCodeContexts()
        await assert()
        const owned = contexts.filter(item => item.cwd === codeSessionWorkspace(sessionId))
        const ids = new Set(owned.map(item => item.id))
        for (const owned of scope.contexts.values()) {
          if (owned.view.status === 'ready' || owned.view.status === 'missing') owned.view.status = ids.has(owned.sdk.id) ? 'ready' : 'missing'
        }
        for (const sdk of owned) {
          if ([...scope.contexts.values()].some(item => item.sdk.id === sdk.id)) continue
          const id = randomUUID()
          scope.contexts.set(id, { sdk, view: { id, name: 'context-' + sdk.id.slice(0, 8), language: sdk.language, cwd: sdk.cwd, status: 'ready' } })
          scope.languages.set(sdk.language, 'verified')
        }
      } else {
        const owned = this.owned(scope, request.contextId)
        this.idle(owned)
        const previous = owned.view.status
        owned.view.status = request.action === 'restart' ? 'restarting' : 'releasing'
        this.state.publish(sessionId)
        try {
          await assert()
          if (request.action === 'restart') await client.restartCodeContext(owned.sdk)
          else if (request.action === 'release') await client.removeCodeContext(owned.sdk)
          else fault('invalid', 'Unknown context operation.', 'Refresh the contexts panel.')
          // Record completed side effects even if the UI disconnected while awaiting the SDK.
          if (request.action === 'release') scope.contexts.delete(owned.view.id)
          else owned.view.status = 'ready'
          await assert()
        } catch (error) {
          owned.view.status = previous
          throw error
        }
      }
    } catch (error) {
      if (error instanceof CodeFault) throw error
      throw new CodeFault(codeIssue(access.redact(error)))
    } finally { this.state.publish(sessionId) }
    return this.snapshot(sessionId, signal, request)
  }

  async run(sessionId: string, target: CodeTarget, contextId: string, code: string, id: string, paths: readonly string[], signal: AbortSignal): Promise<CodeExecution> {
    const artifacts = artifactPaths(paths)
    if (!code.trim() || code.length > 64_000) fault('invalid', 'Code must contain 1–64000 characters.', 'Split large code into cells using the same context ID.')
    const { access, scope, signal: lifetime } = await this.access(sessionId, signal, target)
    const owned = this.owned(scope, contextId)
    this.idle(owned)
    if (owned.view.status === 'missing') fault('invalid', 'This context is missing from the interpreter.', 'Release it and create a new context.')
    owned.view.status = 'running'
    const execution: CodeExecution = {
      id, sandboxId: access.sandboxId, contextId, contextName: owned.view.name, language: owned.view.language,
      code, status: 'running', startedAt: Date.now(), logs: [], results: [], artifacts: [], warnings: [], truncated: false,
    }
    scope.executions.push(execution)
    while (scope.executions.length > MAX_EXECUTIONS) {
      const index = scope.executions.findIndex(item => item.status !== 'running')
      if (index < 0) break
      scope.executions.splice(index, 1)
    }
    this.state.publish(sessionId)
    try {
      const client = await access.connect()
      await executeCode(client, access, owned, execution, artifacts, lifetime, () => this.state.publish(sessionId))
    } catch (error) {
      owned.view.status = 'ready'
      execution.status = lifetime.aborted ? 'canceled' : 'failed'
      execution.endedAt = Date.now()
      if (!lifetime.aborted) execution.error = codeIssue(access.redact(error))
      this.state.publish(sessionId)
    }
    lifetime.throwIfAborted()
    return structuredClone(execution)
  }

  forget(sessionId: string): void { this.state.forget(sessionId) }
  dispose(): void { this.lifetime.abort(); this.state.dispose() }
}
