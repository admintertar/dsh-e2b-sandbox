import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { probeScript } from '../src/tasks/probe-script.js'
import { runnerScript } from '../src/tasks/runner-script.js'

function spec(command: string, timeout: number) {
  return {
    version: 1 as const, owner: randomUUID(), sessionId: randomUUID(), taskId: randomUUID(),
    nonce: Buffer.from('01234567890123456789012345678901').toString('base64url'),
    connection: 'a'.repeat(64), sandboxId: 'sandbox-test', command,
    commandDigest: createHash('sha256').update(command).digest('hex'), stdinEnabled: false,
    taskTimeoutMs: timeout, kind: 'command' as const,
  }
}

function run(script: string, value: unknown) {
  const encoded = Buffer.from(JSON.stringify(value)).toString('base64url')
  const source = Buffer.from(script).toString('base64')
  return spawnSync('python3', ['-c', 'import base64;exec(base64.b64decode(\'' + source + '\'))', encoded], {
    encoding: 'utf8', timeout: 10_000,
  })
}

it('keeps the embedded runner and probe valid Python', () => {
  for (const [name, script] of [['runner', runnerScript], ['probe', probeScript]]) {
    const result = spawnSync('python3', ['-c', 'import sys;compile(sys.stdin.read(),sys.argv[1],"exec")', name], {
      input: script, encoding: 'utf8',
    })
    expect(result.status, result.stderr).toBe(0)
  }
})

it('records bounded UTF-8 output and a terminal exit result', () => {
  const value = spec("printf '你好\\n'", 3000)
  const result = run(runnerScript, value)
  if (!existsSync('/proc/self/stat')) {
    expect(result.status).toBe(2)
    expect(result.stdout).toContain('identity:')
    return
  }
  expect(result.status, result.stderr).toBe(0)
  const path = join('/tmp/dsh-e2b-tasks', value.taskId, 'state.json')
  const state = JSON.parse(readFileSync(path, 'utf8'))
  expect(state.status).toBe('completed')
  expect(state.exitCode).toBe(0)
  expect(state.stdout.text).toContain('你好')
  expect(Buffer.byteLength(state.stdout.text)).toBe(state.stdout.total - state.stdout.offset)
  rmSync(join('/tmp/dsh-e2b-tasks', value.taskId), { recursive: true, force: true })
})

it('enforces an independent runner timeout', () => {
  const value = spec('sleep 2', 100)
  const result = run(runnerScript, value)
  if (!existsSync('/proc/self/stat')) {
    expect(result.status).toBe(2)
    expect(result.stdout).toContain('identity:')
    return
  }
  expect(result.status, result.stderr).toBe(0)
  const path = join('/tmp/dsh-e2b-tasks', value.taskId, 'state.json')
  const state = JSON.parse(readFileSync(path, 'utf8'))
  expect(state.status).toBe('timed_out')
  expect(state.endedAt).toBeTypeOf('number')
  expect(state.exitCode).toBeTypeOf('number')
  rmSync(join('/tmp/dsh-e2b-tasks', value.taskId), { recursive: true, force: true })
})
