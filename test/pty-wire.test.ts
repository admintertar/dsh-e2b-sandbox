import { expect, it } from 'vitest'
import { decodePtyBytes, encodePtyBytes, ptyDescriptors } from '../src/pty-wire.js'

it('round-trips arbitrary PTY bytes without UTF-8 conversion', () => {
  const bytes = Uint8Array.from([0, 0xe4, 0xbd, 0xa0, 0x1b, 0x5b, 0x33, 0x31, 0x6d, 0xff])
  expect(Array.from(decodePtyBytes(encodePtyBytes(bytes)))).toEqual(Array.from(bytes))
})

it('strictly validates PTY takeover, dimensions, and stream frames', () => {
  const lease = ptyDescriptors.find(item => item.method === 'acquireInput')!
  expect(lease.parameters[3].codec.create().parse(undefined)).toBe(false)
  expect(lease.parameters[3].codec.create().parse(true)).toBe(true)
  expect(() => lease.parameters[3].codec.create().parse('yes')).toThrow()
  const resize = ptyDescriptors.find(item => item.method === 'resize')!
  expect(resize.parameters[2].codec.create().parse(80)).toBe(80)
  expect(() => resize.parameters[2].codec.create().parse(0)).toThrow()
  const watch = ptyDescriptors.find(item => item.method === 'watch')!
  expect(watch.result.create().parse({ sessionId: 's', ptyId: 'p', sequence: 1, kind: 'heartbeat' })).toMatchObject({ kind: 'heartbeat' })
  expect(() => watch.result.create().parse({ sessionId: 's', ptyId: 'p', sequence: 1, kind: 'bad' })).toThrow()
})
