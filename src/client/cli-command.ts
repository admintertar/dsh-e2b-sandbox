import type { PanelSandbox } from '../panel-types.js'

export type CliShell = 'sh' | 'zsh'
export type CliUnavailable = 'paused' | 'expired' | 'deadline' | 'unknown' | 'missing'
export type CliCommand = { command: string, reason?: never } | { command?: never, reason: CliUnavailable }

/** POSIX single quotes preserve every character except NUL, which argv cannot contain. */
export function quoteShell(value: string): string {
  if (value.includes('\0')) throw new TypeError('NUL cannot be represented in a shell argument')
  return "'" + value.replaceAll("'", "'\"'\"'") + "'"
}

/** Read only the public fields, keeping older snapshots without endpoints non-executable. */
export function cliCommand(sandbox: PanelSandbox, shell: CliShell, now = Date.now()): CliCommand {
  if (sandbox.state === 'paused') return { reason: 'paused' }
  if (sandbox.state === 'expired' || sandbox.state === 'deleted') return { reason: 'expired' }
  if (sandbox.state !== 'running') return { reason: 'unknown' }
  const expiry = Date.parse(sandbox.endAt)
  if (!Number.isFinite(expiry) || !Number.isFinite(now)) return { reason: 'unknown' }
  if (expiry <= now) return { reason: 'deadline' }
  const { sandboxId, apiUrl, domain } = sandbox
  if (![sandboxId, apiUrl, domain].every(value => typeof value === 'string' && value.trim() && !value.includes('\0'))) {
    return { reason: 'missing' }
  }
  if (shell !== 'sh' && shell !== 'zsh') return { reason: 'missing' }
  return { command: [
    'export E2B_API_URL=' + quoteShell(apiUrl!),
    'export E2B_DOMAIN=' + quoteShell(domain!),
    'e2b sandbox connect -- ' + quoteShell(sandboxId),
  ].join('\n') }
}
