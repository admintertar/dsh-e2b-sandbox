import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, link, lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { TaskIdentityError, validateRecord } from './identity.js'
import type { ProcessIdentity, TaskRecord } from './types.js'

const OWNER_FILE = 'owner.json'
const TASK_FILE = /^task-([0-9a-f-]+)\.json$/u
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const MAX_TASKS = 128
const MAX_SESSION_TASKS = 16
const MAX_RECORD_BYTES = 128 * 1024
const MAX_OWNER_BYTES = 1024
const DIRECTORY_WRITES = new Map<string, Promise<void>>()
const RECLAIMABLE_STATES = new Set<TaskRecord['status']>(['completed', 'failed', 'stopped', 'timed_out'])

export interface RegistryIssue {
  reason: 'missing' | 'corrupt' | 'foreign_owner' | 'limit_exceeded'
  taskId?: string
}

export interface RegistryScan {
  records: TaskRecord[]
  issues: RegistryIssue[]
}

function expanded(path: string): string {
  if (path === '~') return homedir()
  return path.startsWith('~/') ? join(homedir(), path.slice(2)) : path
}

function defaultDirectory(): string {
  const configured = process.env.DSH_HOME
  const base = configured?.trim() ? expanded(configured) : join(homedir(), '.dsh')
  return resolve(base, 'state', 'dsh-e2b-sandbox', 'tasks')
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT'
}

function safeOwner(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TaskIdentityError('Corrupt task registry owner')
  const data = value as Record<string, unknown>
  if (Object.keys(data).length !== 2 || data.version !== 1 || typeof data.owner !== 'string' || !UUID.test(data.owner)) {
    throw new TaskIdentityError('Corrupt task registry owner')
  }
  return data.owner
}

/** Persist Host-owned task identities without following task-file symlinks. */
export class TaskRegistry {
  readonly directory: string
  private ownerPromise?: Promise<string>
  private knownOwner?: string

  constructor(directory?: string) {
    this.directory = resolve(expanded(directory ?? defaultDirectory()))
  }

  owner(): Promise<string> {
    if (this.ownerPromise) return this.ownerPromise
    this.ownerPromise = this.initializeOwner().finally(() => {
      this.ownerPromise = undefined
    })
    return this.ownerPromise
  }

  async list(sessionId: string): Promise<TaskRecord[]> {
    return (await this.scan(sessionId)).records
  }

  async scan(sessionId: string): Promise<RegistryScan> {
    let owner: string
    try {
      owner = await this.owner()
    } catch (error) {
      if (!(error instanceof TaskIdentityError)) throw error
      const reason = error.message.includes('owner is missing') ? 'missing' : 'corrupt'
      const directory = await lstat(this.directory).catch(readError => isMissing(readError) ? undefined : Promise.reject(readError))
      if (!directory?.isDirectory() || directory.isSymbolicLink()) return { records: [], issues: [{ reason: 'corrupt' }] }
      const names = (await readdir(this.directory)).filter(name => name.startsWith('task-') && name.endsWith('.json'))
      const issues: RegistryIssue[] = names.slice(0, MAX_TASKS)
        .map<RegistryIssue>(name => {
          const match = TASK_FILE.exec(name)
          return match && UUID.test(match[1]) ? { reason, taskId: match[1] } : { reason: 'corrupt' }
        })
      if (names.length > MAX_TASKS) issues.push({ reason: 'limit_exceeded' })
      return { records: [], issues: issues.length ? issues : [{ reason }] }
    }
    const names = await readdir(this.directory)
    const candidates = names.filter(name => name !== OWNER_FILE && name.startsWith('task-') && name.endsWith('.json'))
    const issues: RegistryIssue[] = []
    const records: TaskRecord[] = []
    if (candidates.length > MAX_TASKS) issues.push({ reason: 'limit_exceeded' })
    for (const name of candidates.slice(0, MAX_TASKS)) {
      const match = TASK_FILE.exec(name)
      const taskId = match?.[1]
      if (!taskId || !UUID.test(taskId)) {
        issues.push({ reason: 'corrupt' })
        continue
      }
      try {
        const record = await this.readRecord(join(this.directory, name))
        if (!record) {
          issues.push({ reason: 'missing', taskId })
          continue
        }
        if (record.taskId !== taskId) {
          issues.push({ reason: 'corrupt', taskId })
          continue
        }
        if (record.owner !== owner) {
          issues.push({ reason: 'foreign_owner', taskId })
          continue
        }
        if (record.sessionId === sessionId) records.push(record)
      } catch {
        issues.push({ reason: 'corrupt', taskId })
      }
    }
    records.sort((left, right) => right.startedAt - left.startedAt || left.taskId.localeCompare(right.taskId))
    if (records.length > MAX_SESSION_TASKS) {
      issues.push({ reason: 'limit_exceeded' })
      records.length = MAX_SESSION_TASKS
    }
    return { records, issues }
  }

  async read(taskId: string, sessionId: string): Promise<TaskRecord | undefined> {
    if (!UUID.test(taskId)) throw new TaskIdentityError('Invalid task ID')
    const owner = await this.owner()
    const record = await this.readRecord(join(this.directory, 'task-' + taskId + '.json'))
    if (!record) return undefined
    if (record.taskId !== taskId || record.owner !== owner) throw new TaskIdentityError('Task registry record cannot be verified')
    return record.sessionId === sessionId ? record : undefined
  }

  async save(value: TaskRecord): Promise<void> {
    const record = validateRecord(value)
    return this.serialize(async () => {
      const owner = await this.owner()
      if (record.owner !== owner) throw new TaskIdentityError('Task record belongs to another Host')
      const target = join(this.directory, 'task-' + record.taskId + '.json')
      const existing = await this.readRecord(target)
      if (existing && (existing.owner !== owner || existing.sessionId !== record.sessionId)) {
        throw new TaskIdentityError('Task ID is already bound to another session')
      }
      if (existing) {
        const bindings: (keyof TaskRecord)[] = ['owner', 'sessionId', 'taskId', 'nonce', 'connection', 'sandboxId',
          'command', 'commandDigest', 'requestedCwd', 'stdinEnabled', 'taskTimeoutMs', 'kind']
        if (bindings.some(key => existing[key] !== record[key])) throw new TaskIdentityError('Task binding cannot be replaced')
        if (existing.launchPid !== undefined && (existing.launchPid !== record.launchPid
          || existing.sdkCommandDigest !== record.sdkCommandDigest)) {
          throw new TaskIdentityError('SDK launch identity cannot be replaced')
        }
        if (existing.identity && (existing.cwd !== record.cwd || existing.startedAt !== record.startedAt
          || Object.entries(existing.identity).some(([field, value]) => record.identity?.[field as keyof ProcessIdentity] !== value)
          || existing.sdkCommandDigest !== record.sdkCommandDigest)) {
          throw new TaskIdentityError('Registered process identity cannot be replaced')
        }
      } else {
        await this.makeRoom(record)
      }
      await this.writeAtomic(target, JSON.stringify(record))
    })
  }

  remove(taskId: string): Promise<void> {
    return this.serialize(async () => {
      if (!UUID.test(taskId)) throw new TaskIdentityError('Invalid task ID')
      const owner = await this.owner()
      const target = join(this.directory, 'task-' + taskId + '.json')
      const record = await this.readRecord(target)
      if (!record) return
      if (record.taskId !== taskId || record.owner !== owner) {
        throw new TaskIdentityError('Task registry record cannot be verified')
      }
      await this.assertRegularFile(target, MAX_RECORD_BYTES)
      await unlink(target)
      await this.syncDirectory()
    })
  }

  private async initializeOwner(): Promise<string> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const info = await lstat(this.directory)
    if (info.isSymbolicLink() || !info.isDirectory()) throw new TaskIdentityError('Unsafe task registry directory')
    await chmod(this.directory, 0o700)
    const existing = await this.readOwner()
    if (existing) {
      if (this.knownOwner && existing !== this.knownOwner) throw new TaskIdentityError('Task registry owner changed')
      this.knownOwner = existing
      return existing
    }
    const names = await readdir(this.directory)
    if (this.knownOwner || names.some(name => name.startsWith('task-') && name.endsWith('.json'))) {
      throw new TaskIdentityError('Task history exists but its Host owner is missing')
    }
    const owner = randomUUID()
    const temporary = join(this.directory, '.owner-' + randomUUID() + '.tmp')
    await this.createSecureFile(temporary, JSON.stringify({ version: 1, owner }))
    try {
      try {
        await link(temporary, join(this.directory, OWNER_FILE))
        await this.syncDirectory()
        this.knownOwner = owner
        return owner
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== 'EEXIST') throw error
        const winner = await this.readOwner()
        if (!winner) throw new TaskIdentityError('Task registry owner initialization raced')
        this.knownOwner = winner
        return winner
      }
    } finally {
      await unlink(temporary).catch(() => undefined)
    }
  }

  private async readOwner(): Promise<string | undefined> {
    const value = await this.readJson(join(this.directory, OWNER_FILE), MAX_OWNER_BYTES)
    return value === undefined ? undefined : safeOwner(value)
  }

  private async readRecord(path: string): Promise<TaskRecord | undefined> {
    const value = await this.readJson(path, MAX_RECORD_BYTES)
    return value === undefined ? undefined : validateRecord(value)
  }

  private async readJson(path: string, maximum: number): Promise<unknown> {
    const info = await lstat(path).catch(error => isMissing(error) ? undefined : Promise.reject(error))
    if (!info) return undefined
    if (info.isSymbolicLink() || !info.isFile() || info.size > maximum) {
      throw new TaskIdentityError('Unsafe or oversized task registry file')
    }
    const noFollow = constants.O_NOFOLLOW ?? 0
    const handle = await open(path, constants.O_RDONLY | noFollow)
    try {
      const current = await handle.stat()
      const user = process.getuid?.()
      if (!current.isFile() || current.size > maximum || (user !== undefined && current.uid !== user)) {
        throw new TaskIdentityError('Unsafe or oversized task registry file')
      }
      await handle.chmod(0o600)
      const text = await handle.readFile({ encoding: 'utf8' })
      try { return JSON.parse(text) as unknown } catch { throw new TaskIdentityError('Corrupt task registry JSON') }
    } finally {
      await handle.close()
    }
  }

  private async assertRegularFile(path: string, maximum: number): Promise<void> {
    const info = await lstat(path)
    if (info.isSymbolicLink() || !info.isFile() || info.size > maximum) {
      throw new TaskIdentityError('Unsafe task registry file')
    }
  }

  private async createSecureFile(path: string, text: string): Promise<void> {
    const handle = await open(path, 'wx', 0o600)
    try {
      await handle.chmod(0o600)
      await handle.writeFile(text, 'utf8')
      await handle.sync()
    } catch (error) {
      await unlink(path).catch(() => undefined)
      throw error
    } finally {
      await handle.close()
    }
  }

  private async makeRoom(record: TaskRecord): Promise<void> {
    const names = (await readdir(this.directory)).filter(name => name.startsWith('task-') && name.endsWith('.json'))
    const records: TaskRecord[] = []
    for (const name of names.slice(0, MAX_TASKS)) {
      const current = await this.readRecord(join(this.directory, name)).catch(() => undefined)
      if (current?.owner === record.owner && name === 'task-' + current.taskId + '.json') records.push(current)
    }
    const completed = records.filter(candidate => RECLAIMABLE_STATES.has(candidate.status))
      .sort((left, right) => (left.endedAt ?? left.startedAt) - (right.endedAt ?? right.startedAt))
    const inSession = records.filter(candidate => candidate.sessionId === record.sessionId)
    let remaining = names.length
    let sessionCount = inSession.length
    for (const candidate of completed) {
      const sameSession = candidate.sessionId === record.sessionId
      if (remaining < MAX_TASKS && (sessionCount < MAX_SESSION_TASKS || !sameSession)) continue
      await unlink(join(this.directory, 'task-' + candidate.taskId + '.json'))
      remaining--
      if (sameSession) sessionCount--
    }
    if (remaining >= MAX_TASKS) throw new TaskIdentityError('Task registry has reached its active task limit')
    if (sessionCount >= MAX_SESSION_TASKS) throw new TaskIdentityError('Session task registry has reached its active task limit')
  }

  private async writeAtomic(target: string, text: string): Promise<void> {
    if (Buffer.byteLength(text, 'utf8') > MAX_RECORD_BYTES) throw new TaskIdentityError('Task record is too large')
    const temporary = join(this.directory, '.task-' + randomUUID() + '.tmp')
    await this.createSecureFile(temporary, text)
    try {
      await this.assertRegularFileOrMissing(target)
      await rename(temporary, target)
      await this.syncDirectory()
    } finally {
      await unlink(temporary).catch(() => undefined)
    }
  }

  private async assertRegularFileOrMissing(path: string): Promise<void> {
    const info = await lstat(path).catch(error => isMissing(error) ? undefined : Promise.reject(error))
    if (info && (info.isSymbolicLink() || !info.isFile())) throw new TaskIdentityError('Unsafe task registry file')
  }

  private async syncDirectory(): Promise<void> {
    if (process.platform === 'win32') return
    const handle = await open(this.directory, constants.O_RDONLY)
    try { await handle.sync() } finally { await handle.close() }
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const previous = DIRECTORY_WRITES.get(this.directory) ?? Promise.resolve()
    const current = previous.then(operation, operation)
    const settled = current.then(() => undefined, () => undefined)
    DIRECTORY_WRITES.set(this.directory, settled)
    void settled.then(() => {
      if (DIRECTORY_WRITES.get(this.directory) === settled) DIRECTORY_WRITES.delete(this.directory)
    })
    return current
  }
}
