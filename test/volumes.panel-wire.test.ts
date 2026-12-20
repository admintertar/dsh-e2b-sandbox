import { expect, it } from 'vitest'
import { mountVolumeDescriptor } from '../src/panel-wire.js'

const decode = mountVolumeDescriptor.result.decode as (value: unknown) => unknown

it('accepts a typed conflict state returned by the mount remote', () => {
  expect(decode({ ok: false, state: { status: 'conflict', updatedAt: 10,
    conflict: { kind: 'non-empty', message: 'confirm', confirmationId: 'confirm-1' } } })).toMatchObject({ ok: false })
})

it('rejects malformed mount state before the panel consumes it', () => {
  expect(() => decode({ ok: true, state: { status: 'unknown', updatedAt: 10 } })).toThrow(/Invalid volume mount state/)
  expect(() => decode({ ok: true, state: { status: 'mounted', updatedAt: 10,
    mount: { name: 'workspace', path: '/mnt/workspace', accessMode: 'execute' } } })).toThrow(/Invalid volume mount record/)
})
