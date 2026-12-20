export interface SnapshotCopyResult { sandboxId?: string; error?: string }

/** Attempt both copies independently so one service failure does not hide the other result. */
export async function createSnapshotCopies<T extends { sandboxId: string }>(
  create: () => Promise<T>,
  redact: (error: unknown) => Error,
): Promise<SnapshotCopyResult[]> {
  return Promise.all([0, 1].map(async () => {
    try { return { sandboxId: (await create()).sandboxId } }
    catch (error) { return { error: redact(error).message } }
  }))
}
