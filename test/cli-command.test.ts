import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import type { PanelSandbox } from '../src/panel-types.js'
import { cliCommand, quoteShell } from '../src/client/cli-command.js'

const now = Date.parse('2026-12-20T01:00:00Z')
const sandbox: PanelSandbox = {
  sandboxId: 'sbx-complete-000000000009999999', state: 'running', provider: 'aliyun', templateId: 'base',
  apiUrl: 'https://api.cn-shenzhen.sandbox.aliyuncs.com', domain: 'cn-shenzhen.sandbox.aliyuncs.com',
  endAt: '2026-12-20T02:00:00Z',
}
const backtick = String.fromCharCode(96)

describe('public CLI command', () => {
  it('includes the full selected ID and both endpoints while ignoring private fields', () => {
    const input = { ...sandbox, apiKey: 'fake-private-value', envdAccessToken: 'fake-envd-token', headers: { Authorization: 'fake-header' } }
    const { command } = cliCommand(input, 'sh', now)
    expect(command).toBe([
      "export E2B_API_URL='https://api.cn-shenzhen.sandbox.aliyuncs.com'",
      "export E2B_DOMAIN='cn-shenzhen.sandbox.aliyuncs.com'",
      "e2b sandbox connect -- 'sbx-complete-000000000009999999'",
    ].join('\n'))
    expect(command).not.toMatch(/fake-|apiKey|envdAccessToken|Authorization|E2B_API_KEY/)
    const custom = { ...sandbox, provider: 'custom', sandboxId: 'sbx-other', apiUrl: 'https://api.example.test/v1', domain: 'example.test' }
    expect(cliCommand(custom, 'zsh', now).command).toContain("E2B_API_URL='https://api.example.test/v1'")
    expect(cliCommand(custom, 'sh', now).command).toContain("connect -- 'sbx-other'")
    expect(cliCommand(custom, 'sh', now).command).not.toContain(sandbox.domain)
  })

  it.each([
    [{ state: 'paused', endAt: '' }, 'paused'],
    [{ state: 'expired' }, 'expired'], [{ state: 'deleted' }, 'expired'],
    [{ state: 'unknown' }, 'unknown'], [{ endAt: '' }, 'unknown'],
    [{ endAt: new Date(now).toISOString() }, 'deadline'],
    [{ endAt: new Date(now - 1).toISOString() }, 'deadline'],
    [{ apiUrl: undefined }, 'missing'], [{ domain: '' }, 'missing'], [{ sandboxId: '  ' }, 'missing'],
    [{ sandboxId: 'a\0b' }, 'missing'], [{ apiUrl: 'a\0b' }, 'missing'], [{ domain: 'a\0b' }, 'missing'],
  ] as const)('withholds commands for %o', (update, reason) => {
    expect(cliCommand({ ...sandbox, ...update }, 'sh', now)).toEqual({ reason })
  })

  it('rejects NUL in shell arguments', () => {
    expect(() => quoteShell('\0')).toThrow(/NUL/)
  })
})

// zsh is available on macOS. Box installs zsh for this Issue's explicitly supported shell.
describe.each(['sh', 'zsh'] as const)('%s quoting', shell => {
  it.each(['', 'space and\ttab', "single'quote", 'double"quote', 'line1\nline2\n',
    '$(echo injected); ' + backtick + 'echo injected' + backtick + ' & | > < * ? [abc] ~ \\ $HOME !',
    '-leading-option', '中文📦'])('%j round-trips exactly', value => {
    const script = "printf '%s' " + quoteShell(value)
    expect(execFileSync(shell, ['-f', '-c', script], { encoding: 'utf8' })).toBe(value)
  })

  it('pastes as a complete script with literal environment values and one target argument', () => {
    const value = "space 'quote\"\n$(echo injected); " + backtick + 'echo injected' + backtick + ' \\ $HOME !'
    const input = { ...sandbox, apiUrl: 'https://example.test/' + value, domain: value, sandboxId: '-' + value }
    const result = cliCommand(input, shell, now)
    const stub = "e2b() { printf '%s\\000' \"$E2B_API_URL\" \"$E2B_DOMAIN\" \"$@\"; }\n"
    const output = execFileSync(shell, ['-f', '-c', stub + result.command], { encoding: 'utf8' })
    expect(output.split('\0')).toEqual([input.apiUrl, input.domain, 'sandbox', 'connect', '--', input.sandboxId, ''])
  })
})
