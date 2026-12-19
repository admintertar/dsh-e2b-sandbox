/** Supported local shells use the same POSIX single-quote escaping rules. */
export type CliShell = 'sh' | 'zsh'

export interface CliConnectionTarget {
  apiUrl: string
  domain: string
  sandboxId: string
}

/** Quote one literal value for assignment or as one POSIX shell argument. */
export function quotePosix(value: string): string {
  return "'" + value.replace(/'/gu, "'\"'\"'") + "'"
}

export function connectionCommand(target: CliConnectionTarget, shell: CliShell): string {
  if (shell !== 'sh' && shell !== 'zsh') throw new TypeError('Unsupported local shell')
  return [
    'export E2B_API_URL=' + quotePosix(target.apiUrl),
    'export E2B_DOMAIN=' + quotePosix(target.domain),
    'e2b sandbox connect ' + quotePosix(target.sandboxId),
  ].join('\n')
}

/** Return false when the host refuses clipboard access so the UI can select the text. */
export async function copyText(
  text: string, write: (value: string) => Promise<boolean>,
): Promise<boolean> {
  try { return await write(text) }
  catch { return false }
}
