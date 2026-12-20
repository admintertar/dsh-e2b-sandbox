import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { ProcessInfo, Sandbox } from 'e2b'
import { expect, it, vi } from 'vitest'
import { TaskProcess } from '../src/tasks/process.js'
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
  const receipt = JSON.parse(result.stdout)
  expect(receipt).toMatchObject({ status: 'running', taskId: value.taskId, identity: state.identity, stdout: { text: '' } })
  expect(state.status).toBe('completed')
  expect(state.exitCode).toBe(0)
  expect(state.stdout.text).toContain('你好')
  expect(Buffer.byteLength(state.stdout.text)).toBe(state.stdout.total - state.stdout.offset)
  rmSync(join('/tmp/dsh-e2b-tasks', value.taskId), { recursive: true, force: true })
})

it.skipIf(!existsSync('/proc/self/stat'))('separates current listeners from historical cleanup ports', () => {
  const value = spec(`python3 -c 'import socket,time
s = socket.socket()
s.bind(("127.0.0.1", 0))
s.listen()
print(s.getsockname()[1], flush=True)
time.sleep(0.6)
s.close()
time.sleep(0.6)'`, 4000)
  const folder = join('/tmp/dsh-e2b-tasks', value.taskId)
  // Capture actual published ticks as well as the final state.
  const script = runnerScript.replace('            save(folder, state)', [
    '            save(folder, state)',
    '            with open(folder + "/ticks", "a") as log:',
    '                print(json.dumps(state), file=log)',
  ].join('\n'))
  try {
    const result = run(script, value)
    expect(result.status, result.stderr).toBe(0)
    const ticks = readFileSync(join(folder, 'ticks'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
    const final = ticks.at(-1)
    const port = Number(final.stdout.text.trim())
    const listening = ticks.findIndex(tick => tick.status === 'running' && tick.portsVerified && tick.ports[0]?.port === port)
    expect(listening).toBeGreaterThan(0)
    expect(ticks.slice(listening + 1)).toContainEqual(expect.objectContaining({ status: 'running', portsVerified: true, ports: [] }))
    expect(final.status).toBe('completed')
    expect(final.ports).toEqual([{
      port, state: final.portsVerified ? 'closed' : 'unverified',
    }])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

it.skipIf(!existsSync('/proc/self/stat'))('publishes the identity even if the template lacks TCP tables', () => {
  const value = spec('printf ready', 3000)
  const folder = join('/tmp/dsh-e2b-tasks', value.taskId)
  try {
    const result = run(runnerScript.replace('/proc/net/', '/proc/net/unavailable/'), value)
    expect(result.status, result.stderr).toBe(0)
    const receipt = JSON.parse(result.stdout)
    expect(receipt).toMatchObject({ taskId: value.taskId, status: 'running' })
    const state = JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8'))
    expect(state).toMatchObject({ identity: receipt.identity, exitCode: 0, portsVerified: false, stdout: { text: 'ready' } })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

it.skipIf(!existsSync('/proc/self/stat'))('ignores an inaccessible unrelated proc entry while checking task ports', () => {
  const value = spec('sleep 0.3; printf ready', 3000)
  const folder = join('/tmp/dsh-e2b-tasks', value.taskId)
  const scanMarker = join(folder, 'unrelated-process-scanned')
  const unrelated = spawn('sleep', ['5'], { stdio: 'ignore' })
  const injectedProcess = [
    'import builtins',
    'original_getpgid, original_open = os.getpgid, open',
    'unrelated_pid = ' + unrelated.pid,
    'scan_marker = ' + JSON.stringify(scanMarker),
    'def injected_getpgid(pid):',
    '    if pid == unrelated_pid:',
    "        with original_open(scan_marker, 'w', encoding='utf-8') as marker: marker.write('seen')",
    '    return original_getpgid(pid)',
    'def injected_open(path, *args, **kwargs):',
    "    if path == '/proc/%d/stat' % unrelated_pid: raise PermissionError('inaccessible unrelated PID')",
    '    return original_open(path, *args, **kwargs)',
    'os.getpgid, builtins.open = injected_getpgid, injected_open',
  ].join('\n')
  const script = runnerScript.replace('try:\n    main()', injectedProcess + '\ntry:\n    main()')
  try {
    const result = run(script, value)
    expect(result.status, result.stderr).toBe(0)
    expect(readFileSync(scanMarker, 'utf8')).toBe('seen')
    const state = JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8'))
    expect(state).toMatchObject({ status: 'completed', exitCode: 0, ports: [], portsVerified: true })
  } finally {
    unrelated.kill('SIGKILL')
    rmSync(folder, { recursive: true, force: true })
  }
})

function launchFixture(stdinEnabled = false) {
  const task = { ...spec('sleep 125', 180_000), stdinEnabled }
  const identity = { pid: 132, uid: 1000, startTicks: '42', bootId: randomUUID(),
    executable: '/usr/bin/python3', cmdlineDigest: 'b'.repeat(64) }
  const empty = { text: '', offset: 0, total: 0 }
  const { version, command, ...binding } = task
  const snapshot = { ...binding, cwd: '/home/user', status: 'running', startedAt: 100, identity, stdout: empty, stderr: empty }
  const handle = { pid: identity.pid, stdout: JSON.stringify(snapshot) + '\n', disconnect: vi.fn() }
  const processes: ProcessInfo[] = []
  const list = vi.fn(async () => processes)
  const run = vi.fn(async (command: string, options: { background?: boolean, envs: Record<string, string> }) => {
    if (!options.background) return { stdout: JSON.stringify(snapshot), stderr: '' }
    processes.push({ pid: identity.pid, cmd: '/bin/bash', args: ['-l', '-c', command], envs: options.envs })
    return handle
  })
  const adapter = new TaskProcess({ sandboxId: task.sandboxId, commands: { run, list } } as unknown as Sandbox)
  return { adapter, task, handle, snapshot, processes, list, run, signal: new AbortController().signal }
}

it('binds the receipt before detaching, without depending on the first SDK listing', async () => {
  const { adapter, task, handle, list, run, signal } = launchFixture()
  const line = handle.stdout
  handle.stdout = line.slice(0, 24)
  setTimeout(() => { handle.stdout = line }, 5)
  const started = await adapter.start(task, signal)
  expect(started.snapshot).toMatchObject({ taskId: task.taskId, status: 'running', identity: { pid: handle.pid } })
  expect(run).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ background: true, timeoutMs: 0 }))
  expect(list).not.toHaveBeenCalled()
  expect(handle.disconnect).toHaveBeenCalledOnce()
})

it('rejects a receipt from another runner, releasing the SDK subscription', async () => {
  const { adapter, task, handle, signal } = launchFixture()
  handle.pid++
  await expect(adapter.start(task, signal)).rejects.toThrow(/PID/)
  expect(handle.disconnect).toHaveBeenCalledOnce()
})

it('preserves the SDK binding for a delayed receipt and blocks control before verification', async () => {
  const { adapter, task, handle, processes, run, signal } = launchFixture()
  handle.stdout = ''
  const started = await adapter.start(task, signal)
  expect(started.snapshot).toBeUndefined()
  expect(handle.disconnect).toHaveBeenCalledOnce()
  const pending = { ...task, ...started, startedAt: 1, status: 'starting' as const, historyGap: true }
  await expect(adapter.inspect(pending, 'kill', undefined, signal)).rejects.toThrow(/verified/)
  expect(run).toHaveBeenCalledOnce()
  const delayedProcess = processes.pop()!
  run.mockResolvedValueOnce({ stdout: JSON.stringify({ error: 'Runner has not published its first snapshot yet' }), stderr: '' })
  await expect(adapter.inspect(pending, 'snapshot', undefined, signal)).rejects.toMatchObject({
    name: 'Error', message: 'Runner has not published its first snapshot yet',
  })
  const request = helperRequest(run.mock.lastCall![0])
  expect(request).toMatchObject({ starting: true, allowLive: false, pid: handle.pid, action: 'snapshot' })
  processes.push(delayedProcess)
  const snapshot = await adapter.inspect(pending, 'snapshot', undefined, signal)
  expect(snapshot.identity.pid).toBe(handle.pid)
  processes[0].pid++
  await expect(adapter.inspect(pending, 'snapshot', undefined, signal)).rejects.toThrow(/PID/)
  expect(run).toHaveBeenCalledTimes(3)
})

function helperRequest(command: string) {
  const encoded = command.match(/'([A-Za-z0-9_-]+)'$/u)?.[1]
  if (!encoded) throw new Error('Missing helper request')
  return JSON.parse(Buffer.from(encoded, 'base64url').toString())
}

it.each(['kill', 'stdin'] as const)('reads a confirmed exit when the SDK row disappears before %s', async operation => {
  const { adapter, task, snapshot, processes, run, signal } = launchFixture(true)
  const started = await adapter.start(task, signal)
  const record = { ...task, launchPid: started.launchPid, sdkCommandDigest: started.sdkCommandDigest,
    identity: snapshot.identity, cwd: snapshot.cwd, startedAt: snapshot.startedAt,
    status: 'running' as const, historyGap: false }
  processes.length = 0
  run.mockResolvedValueOnce({ stdout: JSON.stringify({ ...snapshot, status: 'completed', endedAt: 200, exitCode: 0 }), stderr: '' })
  const result = await adapter.inspect(record, operation, 'answer\n', signal)
  expect(result).toMatchObject({ status: 'completed', exitCode: 0, identity: snapshot.identity })
  expect(helperRequest(run.mock.lastCall![0])).toMatchObject({ action: 'snapshot', allowLive: false })
})

it('keeps a launched task retryable while both the SDK listing and first snapshot are delayed', () => {
  const task = spec('sleep 125', 180_000)
  const missingRoot = '/tmp/dsh-e2b-missing-' + task.taskId
  const result = run(probeScript.replace("'/tmp/dsh-e2b-tasks'", JSON.stringify(missingRoot)), {
    spec: task, pid: 132, starting: true, allowLive: false, action: 'snapshot',
  })
  expect(result.status, result.stderr).toBe(2)
  expect(JSON.parse(result.stdout)).toEqual({ error: 'Runner has not published its first snapshot yet' })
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
