export type UploadLocks = Map<string, Promise<void>>

/** Serialize writes to one sandbox so file tools cannot race uploads. */
export async function withUploadLock<T>(locks: UploadLocks, sandboxId: string, action: () => Promise<T>): Promise<T> {
  const previous = locks.get(sandboxId) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>(resolve => { release = resolve })
  locks.set(sandboxId, current)
  await previous
  try {
    return await action()
  } finally {
    release()
    if (locks.get(sandboxId) === current) locks.delete(sandboxId)
  }
}
