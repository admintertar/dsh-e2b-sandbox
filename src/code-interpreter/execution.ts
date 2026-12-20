import type { Sandbox, Result } from '@e2b/code-interpreter'
import { randomUUID } from 'node:crypto'
import { codeIssue } from './errors.js'
import { inspectArtifact } from './artifacts.js'
import { appendLog, MAX_CODE_TEXT } from './state.js'
import { CODE_WORKSPACE, type CodeAccess, type CodeExecution, type CodeResult, type OwnedContext } from './types.js'

export function projectResult(result: Result, execution: CodeExecution): CodeResult | undefined {
  const projected = {
    ...(result.text === undefined ? {} : { text: result.text.slice(0, MAX_CODE_TEXT) }),
    ...(result.json === undefined ? {} : { json: result.json.slice(0, MAX_CODE_TEXT) }),
    ...(result.data === undefined ? {} : { data: result.data }),
    formats: result.formats(),
  }
  const used = JSON.stringify(execution.results).length
  if (JSON.stringify(projected).length + used > MAX_CODE_TEXT || execution.results.length >= 32) {
    execution.truncated = true
    return
  }
  // Rich HTML and JavaScript representations remain inert format names.
  return structuredClone(projected)
}

/** Keep the same explicit SDK context after execution errors and transport failures. */
export async function executeCode(
  client: Sandbox, access: CodeAccess, owned: OwnedContext, execution: CodeExecution,
  paths: readonly string[], signal: AbortSignal, publish: () => void,
): Promise<void> {
  const live = () => { signal.throwIfAborted(); publish() }
  try {
    await access.assert()
    const result = await client.runCode(execution.code, {
      context: owned.sdk, timeoutMs: 60_000, requestTimeoutMs: 25_000,
      onStdout: output => { signal.throwIfAborted(); appendLog(execution, 'stdout', output.line); live() },
      onStderr: output => { signal.throwIfAborted(); appendLog(execution, 'stderr', output.line); live() },
      onResult: value => {
        signal.throwIfAborted()
        const projected = projectResult(value, execution)
        if (projected) execution.results.push(projected)
        live()
      },
      onError: error => {
        signal.throwIfAborted()
        execution.error = { kind: 'execution', message: (error.name + ': ' + error.value).slice(0, MAX_CODE_TEXT), hint: 'Correct the code and run it again in this context, or restart this context to clear variables.' }
        execution.traceback = error.traceback.slice(0, MAX_CODE_TEXT)
        live()
      },
    })
    await access.assert()
    // Callbacks are the normal SDK entry point. Preserve returned-only results from compatible adapters.
    if (!execution.logs.length) {
      appendLog(execution, 'stdout', result.logs.stdout.join(''))
      appendLog(execution, 'stderr', result.logs.stderr.join(''))
    }
    if (!execution.results.length) {
      for (const value of result.results) {
        const projected = projectResult(value, execution)
        if (projected) execution.results.push(projected)
      }
    }
    if (result.error && !execution.error) {
      execution.error = { kind: 'execution', message: (result.error.name + ': ' + result.error.value).slice(0, MAX_CODE_TEXT), hint: 'Correct the code and retry in the retained context.' }
      execution.traceback = result.error.traceback.slice(0, MAX_CODE_TEXT)
    }
    execution.status = execution.error ? 'failed' : 'done'
    const detected = [...paths]
    for (const value of result.results) {
      if (!value.png || value.png.length > 12_000_000) continue
      try {
        await access.assert()
        const prefix = 'data:image/png;base64,'
        const base64 = value.png.startsWith(prefix) ? value.png.slice(prefix.length) : value.png
        const bytes = Buffer.from(base64, 'base64')
        if (!bytes.length || bytes.length > 8_000_000) continue
        const path = CODE_WORKSPACE + '/chart-' + randomUUID() + '.png'
        await access.sandbox.files.write(path, new Uint8Array(bytes).buffer, { signal })
        detected.push(path)
      } catch (error) {
        signal.throwIfAborted()
        execution.warnings.push('Could not save chart image: ' + access.redact(error).message.slice(0, 1000))
      }
    }
    for (const path of new Set(detected)) {
      try { execution.artifacts.push(await inspectArtifact(access, path, signal)) }
      catch (error) {
        signal.throwIfAborted()
        execution.warnings.push('Artifact unavailable: ' + access.redact(error).message.slice(0, 1000))
      }
    }
    await access.assert()
  } catch (error) {
    execution.status = signal.aborted ? 'canceled' : 'failed'
    if (!signal.aborted) execution.error = codeIssue(access.redact(error))
  } finally {
    execution.endedAt = Date.now()
    owned.view.status = 'ready'
    publish()
  }
}
