import { describe, expect, it } from 'vitest'
import { binaryInputBytes } from '../src/client/pty-input.ts'

describe('xterm binary input', () => {
  it('preserves each byte represented by the binary event string', () => {
    expect(Array.from(binaryInputBytes(String.fromCharCode(0, 1, 127, 128, 255))))
      .toEqual([0, 1, 127, 128, 255])
  })
})
