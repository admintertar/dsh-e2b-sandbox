import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectionCommand, copyText, quotePosix, type CliShell } from '../src/client/cli-command.ts'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('CLI connection command', () => {
  it('quotes spaces, quotes, expansions, separators and command substitutions as literal values', () => {
    const value = 'space here ' + "'quoted'; $(touch /tmp/e2b-cli-injected) \"$HOME\" && echo unsafe"
    expect(quotePosix(value)).toContain("'\"'\"'")
    expect(execFileSync('/bin/sh', ['-c', 'printf %s ' + quotePosix(value)], { encoding: 'utf8' })).toBe(value)
  })

  it.each(['sh', 'zsh'] as const)('preserves exported endpoint values and the complete ID for %s output', (shell: CliShell) => {
    const directory = mkdtempSync(join(tmpdir(), 'e2b-cli-command-'))
    temporaryDirectories.push(directory)
    const bin = join(directory, 'bin')
    const capture = join(directory, 'capture')
    const output = join(directory, 'injected')
    mkdirSync(bin)

    for (const program of ['npm', 'e2b']) {
      const stub = join(bin, program)
      const body = program === 'npm'
        ? '#!/bin/sh\nexit 0\n'
        : "#!/bin/sh\nprintf '%s\\0' \"$E2B_API_URL\" \"$E2B_DOMAIN\" \"$@\" > \"$CAPTURE\"\n"
      writeFileSync(stub, body)
      chmodSync(stub, 0o755)
    }

    const apiUrl = 'https://api.cn-shenzhen.sandbox.aliyuncs.com'
    const domain = 'cn-shenzhen.sandbox.aliyuncs.com'
    const sandboxId = 'sbx complete ' + "'quoted'; $(touch " + output + ") \"$HOME\""
    const command = connectionCommand({ apiUrl, domain, sandboxId }, shell)
    const executable = shell === 'zsh' ? '/bin/zsh' : '/bin/sh'
    if (!existsSync(executable)) {
      if (shell === 'sh') throw new Error('POSIX sh is required for CLI command verification')
      expect(command).toContain("export E2B_API_URL='" + apiUrl + "'")
      expect(command).toContain("export E2B_DOMAIN='" + domain + "'")
      expect(command).toContain('e2b sandbox connect ' + quotePosix(sandboxId))
      return
    }
    execFileSync(executable, ['-c', command + '\n'], {
      env: { ...process.env, PATH: bin + ':' + (process.env.PATH ?? ''), CAPTURE: capture },
      stdio: 'pipe',
    })

    const values = readFileSync(capture).toString('utf8').split('\0').filter(Boolean)
    expect(values).toEqual([apiUrl, domain, 'sandbox', 'connect', sandboxId])
    expect(command).toContain("export E2B_API_URL='" + apiUrl + "'")
    expect(command).toContain("export E2B_DOMAIN='" + domain + "'")
    expect(command).toContain('e2b sandbox connect ' + quotePosix(sandboxId))
    expect(command).not.toContain('npm install')
    expect(command).not.toContain('E2B_API_KEY')
    expect(command).not.toContain('Authorization')
    expect(command).not.toContain('trafficAccessToken')
    expect(() => readFileSync(output)).toThrow()
  })

  it('reports clipboard success, rejection and false results for the exact current command', async () => {
    const command = connectionCommand({ apiUrl: 'https://api.example', domain: 'sandbox.example', sandboxId: 'sbx-full' }, 'sh')
    const accepted = vi.fn(async (value: string) => value === command)
    await expect(copyText(command, accepted)).resolves.toBe(true)
    expect(accepted).toHaveBeenCalledWith(command)
    await expect(copyText(command, async () => false)).resolves.toBe(false)
    await expect(copyText(command, async () => { throw new Error('clipboard denied') })).resolves.toBe(false)
  })

  it('rejects unimplemented shell targets', () => {
    expect(() => connectionCommand({ apiUrl: 'https://api.example', domain: 'sandbox.example', sandboxId: 'sbx' }, 'pwsh' as CliShell)).toThrow('Unsupported local shell')
  })
})
