import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TaskIdentityError, projectTask, validateRecord, verifySnapshot } from '../src/tasks/identity.js'
import { TaskRegistry } from '../src/tasks/registry.js'
import type { ProcessIdentity, RunnerSnapshot, TaskRecord } from '../src/tasks/types.js'

const directories: string[] = []
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

async function directory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'e2b-task-registry-'))
  directories.push(path)
  return path
}

function record(owner: string, sessionId = 'session-one', overrides: Partial<TaskRecord> = {}): TaskRecord {
  const command = overrides.command ?? 'printf "hello\\n"'
  return {
    version: 1, owner, sessionId, taskId: overrides.taskId ?? randomUUID(), nonce: overrides.nonce ?? randomBytes(32).toString('base64url'),
    connection: overrides.connection ?? digest('connection'), sandboxId: overrides.sandboxId ?? 'sbx-1', command,
    commandDigest: digest(command), requestedCwd: '/workspace', stdinEnabled: true, taskTimeoutMs: 0, kind: 'command',
    startedAt: 100, status: 'running', historyGap: false, ...overrides,
  }
}

function identity(): ProcessIdentity {
  return { pid: 123, bootId: randomUUID(), startTicks: '456', uid: 501, executable: '/usr/bin/node', cmdlineDigest: digest('node task') }
}

function snapshot(input: Partial<RunnerSnapshot> = {}): RunnerSnapshot {
  const command = 'printf "hello\\n"'
  return {
    owner: randomUUID(), sessionId: 'session-one', taskId: randomUUID(), nonce: randomBytes(32).toString('base64url'),
    connection: digest('connection'), sandboxId: 'sbx-1', commandDigest: digest(command), cwd: '/workspace', kind: 'command',
    stdinEnabled: true, taskTimeoutMs: 0, identity: identity(), startedAt: 100, status: 'running',
    stdout: { offset: 0, total: 0, text: '' }, stderr: { offset: 0, total: 0, text: '' }, ...input,
  }
}

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

describe('host task identity validation', () => {
  it('accepts multiline commands, unlimited timeout, and rejects NUL or digest changes', () => {
    const owner = randomUUID()
    const multiline = record(owner, 'session', { command: 'python3 - <<\'PY\'\nprint(\'ok\')\nPY', taskTimeoutMs: 0 })
    expect(validateRecord(multiline).command).toContain('\n')
    expect(() => validateRecord({ ...multiline, command: 'ok\0bad' })).toThrow(TaskIdentityError)
    expect(() => validateRecord({ ...multiline, commandDigest: digest('other') })).toThrow('digest')
  })

  it('requires complete identity after registration but permits the initial runner snapshot', () => {
    const owner = randomUUID()
    const initial = record(owner)
    const runner = snapshot({ owner, taskId: initial.taskId, nonce: initial.nonce, commandDigest: initial.commandDigest })
    expect(() => verifySnapshot(initial, runner)).not.toThrow()
    const registered = { ...initial, cwd: '/workspace', identity: runner.identity, startedAt: runner.startedAt, sdkCommandDigest: digest('sdk') }
    expect(() => verifySnapshot(registered, { ...runner, sdkCommandDigest: digest('sdk') })).not.toThrow()
    expect(() => verifySnapshot(registered, { ...runner, identity: { ...runner.identity, pid: 124 }, sdkCommandDigest: digest('sdk') })).toThrow(TaskIdentityError)
    expect(() => verifySnapshot(registered, { ...runner, sdkCommandDigest: digest('other') })).toThrow(TaskIdentityError)
  })

  it('rejects malformed output windows and limits public projection to safe fields', () => {
    const owner = randomUUID()
    const initial = record(owner)
    const runner = snapshot({ owner, taskId: initial.taskId, nonce: initial.nonce, commandDigest: initial.commandDigest })
    expect(() => verifySnapshot(initial, { ...runner, stdout: { offset: 4, total: 3, text: '' } })).toThrow(TaskIdentityError)
    const projected = projectTask({ ...initial, cwd: '/workspace', identity: runner.identity }, '2030-01-01T00:00:00.000Z')
    expect(projected).toMatchObject({ taskRef: initial.taskId, pid: runner.identity.pid, cwd: '/workspace' })
    expect(projected).not.toHaveProperty('nonce')
    expect(projected).not.toHaveProperty('connection')
    expect(projected).not.toHaveProperty('identity')
  })

  it('checks every registered process field and rejects foreign task bindings', () => {
    const first = snapshot({ sdkCommandDigest: digest('sdk') })
    const registered = record(first.owner, first.sessionId, {
      taskId: first.taskId, nonce: first.nonce, cwd: first.cwd, identity: first.identity, sdkCommandDigest: first.sdkCommandDigest,
    })
    const mismatches: Partial<RunnerSnapshot>[] = [
      { owner: randomUUID() }, { sessionId: 'foreign' }, { taskId: randomUUID() },
      { nonce: randomBytes(32).toString('base64url') }, { connection: digest('other') }, { sandboxId: 'foreign' },
      { commandDigest: digest('other') }, { cwd: '/elsewhere' }, { stdinEnabled: false }, { taskTimeoutMs: 1 }, { startedAt: 101 },
      ...Object.entries({ pid: 456, bootId: randomUUID(), startTicks: '789', uid: 502, executable: '/bin/sh', cmdlineDigest: digest('different') })
        .map(([field, value]) => ({ identity: { ...first.identity, [field]: value } })),
    ]
    for (const mismatch of mismatches) {
      expect(() => verifySnapshot(registered, { ...first, ...mismatch })).toThrow(TaskIdentityError)
    }
  })

  it('permits missing SDK digest for confirmed terminal history and preserves its result', () => {
    const first = snapshot()
    const task = record(first.owner, first.sessionId, {
      taskId: first.taskId, nonce: first.nonce, cwd: first.cwd, identity: first.identity, sdkCommandDigest: digest('sdk'),
      status: 'completed', endedAt: 200, exitCode: 0,
    })
    expect(() => verifySnapshot(task, { ...first, status: 'completed', endedAt: 200, exitCode: 0 })).not.toThrow()
    expect(() => verifySnapshot({ ...task, status: 'running', endedAt: undefined, exitCode: undefined },
      { ...first, status: 'completed', endedAt: 200, exitCode: 0 })).not.toThrow()
    expect(projectTask(task, '2030-01-01')).toMatchObject({ elapsedMs: 100, exitCode: 0, endedAt: 200 })
    expect(() => validateRecord({ ...task, status: 'invalid', endedAt: undefined })).not.toThrow()
    expect(() => validateRecord({ ...task, status: 'expired', endedAt: undefined })).not.toThrow()
  })

  it('rejects unrecognized record and runner fields, oversized logs, and invalid ports', () => {
    const first = snapshot()
    const task = record(first.owner, first.sessionId, { taskId: first.taskId, nonce: first.nonce })
    expect(() => validateRecord({ ...task, apiKey: 'secret' })).toThrow(TaskIdentityError)
    const invalidSnapshots = [
      { ...first, apiKey: 'secret' },
      { ...first, stdout: { offset: 0, total: 16_385, text: 'a'.repeat(16_385) } },
      { ...first, stderr: { offset: 0, total: 8193, text: 'a'.repeat(8193) } },
      { ...first, stdout: { offset: 0, total: 1, text: '中文' } },
      { ...first, ports: [{ port: 65536, state: 'listening' }] },
      { ...first, portsVerified: 'true' },
    ]
    for (const invalid of invalidSnapshots) expect(() => verifySnapshot(task, invalid as RunnerSnapshot)).toThrow(TaskIdentityError)
    expect(() => verifySnapshot(task, { ...first, stdout: { offset: 9, total: 15, text: '中文' } })).not.toThrow()
  })
})

describe('host task registry', () => {
  it('creates one owner atomically and keeps it across concurrent instances', async () => {
    const path = await directory()
    const [first, second] = await Promise.all([new TaskRegistry(path).owner(), new TaskRegistry(path).owner()])
    expect(first).toMatch(/^[0-9a-f-]{36}$/u)
    expect(second).toBe(first)
    const ownerText = await readFile(join(path, 'owner.json'), 'utf8')
    expect(JSON.parse(ownerText)).toEqual({ version: 1, owner: first })
    if (process.platform !== 'win32') {
      expect((await stat(path)).mode & 0o777).toBe(0o700)
      expect((await stat(join(path, 'owner.json'))).mode & 0o777).toBe(0o600)
    }
  })

  it('saves, reads, lists and removes only records for the requested session', async () => {
    const registry = new TaskRegistry(await directory())
    const owner = await registry.owner()
    const first = record(owner, 'one')
    const second = record(owner, 'two')
    await registry.save(first)
    await registry.save(second)
    expect(await registry.read(first.taskId, 'one')).toEqual(first)
    expect(await registry.read(second.taskId, 'one')).toBeUndefined()
    expect(await registry.list('one')).toEqual([first])
    if (process.platform !== 'win32') expect((await stat(join(registry.directory, 'task-' + first.taskId + '.json'))).mode & 0o777).toBe(0o600)
    await registry.remove(first.taskId)
    expect(await registry.read(first.taskId, 'one')).toBeUndefined()
  })

  it('reports corrupt records and refuses symlink control', async () => {
    const path = await directory()
    const registry = new TaskRegistry(path)
    const owner = await registry.owner()
    const valid = record(owner)
    await writeFile(join(path, 'task-' + valid.taskId + '.json'), '{bad json')
    const scan = await registry.scan(valid.sessionId)
    expect(scan.records).toEqual([])
    expect(scan.issues).toContainEqual({ reason: 'corrupt', taskId: valid.taskId })
    const target = join(path, 'task-' + valid.taskId + '.json')
    await rm(target)
    const outside = join(path, 'outside.json')
    await writeFile(outside, JSON.stringify(valid))
    await symlink(outside, target)
    await expect(registry.read(valid.taskId, valid.sessionId)).rejects.toThrow(TaskIdentityError)
  })

  it('does not invent a new owner when task history remains after owner loss', async () => {
    const path = await directory()
    const foreignOwner = randomUUID()
    const task = record(foreignOwner)
    await writeFile(join(path, 'task-' + task.taskId + '.json'), JSON.stringify(task))
    const registry = new TaskRegistry(path)
    await expect(registry.owner()).rejects.toThrow(/owner is missing/u)
    const scan = await registry.scan(task.sessionId)
    expect(scan.records).toEqual([])
    expect(scan.issues).toContainEqual({ reason: 'missing', taskId: task.taskId })
  })

  it('detects owner removal and replacement after initialization', async () => {
    const path = await directory()
    const registry = new TaskRegistry(path)
    const owner = await registry.owner()
    const task = record(owner)
    await registry.save(task)
    await rm(join(path, 'owner.json'))
    await expect(registry.read(task.taskId, task.sessionId)).rejects.toThrow(/owner is missing/u)
    expect((await registry.scan(task.sessionId)).issues).toContainEqual({ reason: 'missing', taskId: task.taskId })
    await writeFile(join(path, 'owner.json'), JSON.stringify({ version: 1, owner: randomUUID() }))
    await expect(registry.owner()).rejects.toThrow(/owner changed/u)
  })

  it('does not follow a registry-directory or owner symlink', async () => {
    const base = await directory()
    const target = join(base, 'target')
    await mkdir(target)
    const linked = join(base, 'linked')
    await symlink(target, linked)
    await expect(new TaskRegistry(linked).owner()).rejects.toThrow(TaskIdentityError)
    const externalOwner = join(base, 'external-owner.json')
    await writeFile(externalOwner, JSON.stringify({ version: 1, owner: randomUUID() }))
    await symlink(externalOwner, join(target, 'owner.json'))
    await expect(new TaskRegistry(target).owner()).rejects.toThrow(TaskIdentityError)
  })

  it('uses the DSH home convention including blank and tilde values', () => {
    vi.stubEnv('DSH_HOME', '   ')
    expect(new TaskRegistry().directory).toBe(join(homedir(), '.dsh', 'state', 'dsh-e2b-sandbox', 'tasks'))
    vi.stubEnv('DSH_HOME', '~/.dsh-test')
    expect(new TaskRegistry().directory).toBe(join(homedir(), '.dsh-test', 'state', 'dsh-e2b-sandbox', 'tasks'))
  })

  it('reclaims the oldest confirmed terminal tasks while retaining active tasks', async () => {
    const path = await directory()
    const registry = new TaskRegistry(path)
    const owner = await registry.owner()
    const tasks = Array.from({ length: 16 }, (_, index) => record(owner, 'same', {
      startedAt: index + 1, status: 'completed', endedAt: index + 100, exitCode: 0,
    }))
    for (const task of tasks) await registry.save(task)
    const replacement = record(owner, 'same', { startedAt: 200 })
    await registry.save(replacement)
    expect(await registry.read(tasks[0].taskId, 'same')).toBeUndefined()
    expect(await registry.read(replacement.taskId, 'same')).toEqual(replacement)
    expect(await registry.list('same')).toHaveLength(16)
    expect((await readdir(path)).filter(name => name.endsWith('.tmp'))).toEqual([])
  })

  it('rejects a seventeenth active task and prevents rebinding an existing task ID', async () => {
    const registry = new TaskRegistry(await directory())
    const owner = await registry.owner()
    const tasks = Array.from({ length: 16 }, () => record(owner, 'same'))
    await Promise.all(tasks.map(task => registry.save(task)))
    await expect(registry.save(record(owner, 'same'))).rejects.toThrow(/limit/u)
    await expect(registry.save({ ...tasks[0], nonce: randomBytes(32).toString('base64url') })).rejects.toThrow(/binding/u)
    expect(await registry.read(tasks[0].taskId, 'same')).toEqual(tasks[0])
  })

  it('reclaims confirmed global history and enforces the active global limit', async () => {
    const path = await directory()
    const registry = new TaskRegistry(path)
    const owner = await registry.owner()
    const tasks = Array.from({ length: 128 }, (_, index) => record(owner, 'session-' + Math.floor(index / 16), {
      startedAt: index + 1, ...(index === 0 ? { status: 'completed', endedAt: 200, exitCode: 0 } : {}),
    }))
    await Promise.all(tasks.map(task => writeFile(join(path, 'task-' + task.taskId + '.json'), JSON.stringify(task))))
    const replacement = record(owner, 'extra', { startedAt: 300 })
    await registry.save(replacement)
    expect(await registry.read(tasks[0].taskId, tasks[0].sessionId)).toBeUndefined()
    expect(await registry.read(replacement.taskId, 'extra')).toEqual(replacement)
    await expect(registry.save(record(owner, 'another'))).rejects.toThrow(/limit/u)
  })

  it('keeps task JSON atomic during updates and prevents registered process rebinding', async () => {
    const path = await directory()
    const registry = new TaskRegistry(path)
    const task = record(await registry.owner(), 'session', { identity: identity(), cwd: '/workspace', sdkCommandDigest: digest('sdk') })
    await registry.save(task)
    const changes = Array.from({ length: 5 }, (_, index) => registry.save({ ...task, historyGap: Boolean(index % 2) }))
    const reads = Array.from({ length: 20 }, async () => {
      const current = JSON.parse(await readFile(join(path, 'task-' + task.taskId + '.json'), 'utf8'))
      expect(current.taskId).toBe(task.taskId)
    })
    await Promise.all([...changes, ...reads])
    await expect(registry.save({ ...task, identity: { ...task.identity!, pid: 999 } })).rejects.toThrow(/identity/u)
    expect((await readdir(path)).filter(name => name.endsWith('.tmp'))).toEqual([])
  })

  it('rejects oversized and unsafe registry files', async () => {
    const path = await directory()
    const registry = new TaskRegistry(path)
    const owner = await registry.owner()
    const task = record(owner)
    const file = join(path, 'task-' + task.taskId + '.json')
    await writeFile(file, JSON.stringify(task))
    await chmod(file, 0o644)
    expect(await registry.read(task.taskId, task.sessionId)).toEqual(task)
    await writeFile(file, 'x'.repeat(129 * 1024))
    await expect(registry.read(task.taskId, task.sessionId)).rejects.toThrow(TaskIdentityError)
  })
})
