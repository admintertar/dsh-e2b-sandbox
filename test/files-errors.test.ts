import { describe, expect, it } from 'vitest'
import { fileError } from '../src/files/errors.js'

describe('file operation error messages', () => {
  it.each([
    [{ name: 'SandboxNotFoundError' }, /sandbox is paused, expired, or unavailable/u],
    [{ name: 'NotFoundError', message: 'Sandbox not found' }, /sandbox is paused, expired, or unavailable/u],
    [{ code: 'ENOENT' }, /path does not exist/u],
    [{ name: 'NotFoundError', message: 'file missing' }, /path does not exist/u],
    [{ code: 'EACCES' }, /permission denied/u],
    [new Error('permission denied'), /permission denied/u],
    [{ name: 'TimeoutError' }, /timed out/u],
    [{ name: 'AbortError' }, /cancellation requested/u],
    [new Error('sandbox file changed during download: chart.bin'), /changed during download/u],
    [new Error('download destination changed; compare again'), /destination changed/u],
    [new Error('unexpected internal error'), /file operation failed/u],
  ])('reports a recoverable message for %s', (error, expected) => {
    expect(fileError(error)).toMatch(expected)
  })
})
