/** Convert xterm's binary event string to the raw bytes it represents. */
export function binaryInputBytes(value: string): Uint8Array {
  return Uint8Array.from(value, character => character.charCodeAt(0) & 0xff)
}
