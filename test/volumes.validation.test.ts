import { describe, expect, it } from 'vitest'
import { buildCreateVolumeMounts, isPathOverlap, validateVolumeMount, validateVolumePath } from '../src/volumes/validation.js'

const base = { provider: 'aliyun' as const, name: 'workspace', path: '/mnt/workspace', accessMode: 'readWrite' as const }

describe('volume mount validation', () => {
  it('builds the SDK map without sending named-mount options', () => {
    expect(buildCreateVolumeMounts(base, true)).toEqual({ '/mnt/workspace': 'workspace' })
  })

  it.each(['/mnt/../data', '/mnt//data', '/mnt/.cache', '/bin/tools', '/', 'relative'])('rejects unsafe mount path %s', path => {
    expect(validateVolumePath(path)).toBeTypeOf('string')
  })

  it('rejects overlapping and duplicate mounts', () => {
    const existing = [{ name: 'old', path: '/mnt' }]
    expect(validateVolumeMount(base, existing)?.kind).toBe('path')
    expect(validateVolumeMount({ ...base, name: 'old', path: '/mnt' }, existing)?.kind).toBe('duplicate')
    expect(isPathOverlap('/mnt/data', '/mnt')).toBe(true)
    expect(isPathOverlap('/mnt/data', '/home')).toBe(false)
  })

  it('requires a one-time confirmation for a non-empty directory', () => {
    const conflict = validateVolumeMount(base, [], true)
    expect(conflict).toMatchObject({ kind: 'non-empty', path: base.path })
    expect(conflict?.confirmationId).toEqual(expect.any(String))
    expect(validateVolumeMount({ ...base, allowNonEmpty: true }, [], true)?.kind).toBe('non-empty')
    expect(validateVolumeMount(base, [], true, true)).toBeUndefined()
  })

  it('requires a readable probe file inside read-only mounts', () => {
    expect(validateVolumeMount({ ...base, accessMode: 'readOnly' })?.message).toMatch(/known file/)
    expect(validateVolumeMount({ ...base, accessMode: 'readOnly', readProbePath: '/mnt/workspace/seed.txt' })).toBeUndefined()
    expect(validateVolumeMount({ ...base, accessMode: 'readOnly', readProbePath: '/home/seed.txt' })?.kind).toBe('unsupported')
  })

  it('does not let a custom provider build an Alibaba payload', () => {
    expect(() => buildCreateVolumeMounts({ ...base, provider: 'custom' })).toThrow(/Alibaba Cloud/)
  })
})
