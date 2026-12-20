import { describe, expect, it } from 'vitest'
import { browseFilesDescriptor, downloadFileDescriptor } from '../src/panel-wire.js'

const pathCodec = browseFilesDescriptor.parameters[3].codec.create()
const resultCodec = browseFilesDescriptor.result.create()

describe('file panel wire validation', () => {
  it('accepts the workspace root and nested relative paths', () => {
    expect(pathCodec.parse('')).toBe('')
    expect(pathCodec.parse('reports/chart.bin')).toBe('reports/chart.bin')
  })

  it.each(['/etc/passwd', '../secret', 'a/../secret', 'a//b', './a', 'a\\b', 'a\0b', {}, undefined])('rejects unsafe paths at the Remote boundary %s', path => {
    expect(() => pathCodec.parse(path)).toThrow()
  })

  it('keeps empty success and failed listing results distinct', () => {
    expect(resultCodec.parse({ status: 'ok', path: '', entries: [] })).toMatchObject({ status: 'ok' })
    expect(resultCodec.parse({ status: 'error', path: '', entries: [], error: 'permission denied' })).toMatchObject({ status: 'error' })
    expect(() => resultCodec.parse({ status: 'ok', path: '', entries: 'invalid' })).toThrow()
    expect(() => resultCodec.parse({ status: 'ok', path: '', entries: [{ name: 'binary', kind: 'file', size: -1 }] })).toThrow()
  })

  it('validates overwrite tokens and download byte counts', () => {
    const version = downloadFileDescriptor.parameters[5].codec.create()
    expect(version.parse(undefined)).toBeUndefined()
    expect(version.parse('version-one')).toBe('version-one')
    expect(() => version.parse('')).toThrow()
    const downloadResult = downloadFileDescriptor.result.create()
    expect(downloadResult.parse({ status: 'downloaded', sourcePath: 'chart.bin', bytes: 4, files: 1 })).toMatchObject({ bytes: 4 })
    expect(() => downloadResult.parse({ status: 'downloaded', sourcePath: 'chart.bin', bytes: -1 })).toThrow()
    expect(() => downloadResult.parse({ status: 'invalid', sourcePath: 'chart.bin' })).toThrow()
  })
})
