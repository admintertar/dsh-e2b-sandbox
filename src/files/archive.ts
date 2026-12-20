import { gzipSync } from 'node:zlib'
import type { ArchiveEntry } from './types.js'

const BLOCK_BYTES = 512

function writeText(header: Buffer, offset: number, width: number, value: string): void {
  header.write(value, offset, width, 'utf8')
}

function writeOctal(header: Buffer, offset: number, width: number, value: number): void {
  header.write(value.toString(8).padStart(width - 1, '0') + '\0', offset, width, 'ascii')
}

function putPath(header: Buffer, path: string): void {
  const direct = Buffer.byteLength(path, 'utf8') <= 100
  if (direct) {
    writeText(header, 0, 100, path)
    return
  }
  const separator = path.lastIndexOf('/', path.endsWith('/') ? path.length - 2 : path.length - 1)
  const prefix = separator < 0 ? '' : path.slice(0, separator)
  const name = separator < 0 ? path : path.slice(separator + 1)
  if (Buffer.byteLength(prefix, 'utf8') > 155 || Buffer.byteLength(name, 'utf8') > 100) {
    throw new Error(`archive path exceeds the supported TAR path length: ${path}`)
  }
  writeText(header, 0, 100, name)
  writeText(header, 345, 155, prefix)
}

function makeHeader(entry: ArchiveEntry): Buffer {
  const path = entry.kind === 'directory' ? `${entry.path.replace(/\/+$/u, '')}/` : entry.path
  const header = Buffer.alloc(BLOCK_BYTES)
  putPath(header, path)
  writeOctal(header, 100, 8, entry.mode & 0o7777)
  writeOctal(header, 108, 8, 0)
  writeOctal(header, 116, 8, 0)
  writeOctal(header, 124, 12, entry.bytes?.byteLength ?? 0)
  writeOctal(header, 136, 12, Math.floor((entry.modifiedAt?.getTime() ?? 0) / 1000))
  header.fill(0x20, 148, 156)
  header[156] = entry.kind === 'directory' ? 0x35 : 0x30
  writeText(header, 257, 6, 'ustar\0')
  writeText(header, 263, 2, '00')
  writeText(header, 265, 32, entry.owner.slice(0, 32))
  writeText(header, 297, 32, entry.group.slice(0, 32))
  const checksum = header.reduce((sum, byte) => sum + byte, 0)
  writeText(header, 148, 6, checksum.toString(8).padStart(6, '0'))
  header[154] = 0
  header[155] = 0x20
  return header
}

/** Build a gzip TAR archive that carries relative paths and regular-file metadata. */
export function createArchive(entries: readonly ArchiveEntry[]): Uint8Array {
  const chunks: Buffer[] = []
  for (const entry of entries) {
    if (!entry.path || /[\x00\\]/u.test(entry.path) || /^[a-z]:/iu.test(entry.path) || entry.path.startsWith('/') || entry.path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('archive contains an unsafe relative path')
    }
    const header = makeHeader(entry)
    chunks.push(header)
    if (entry.bytes?.byteLength) {
      const data = Buffer.from(entry.bytes.buffer, entry.bytes.byteOffset, entry.bytes.byteLength)
      chunks.push(data)
      const padding = (BLOCK_BYTES - data.byteLength % BLOCK_BYTES) % BLOCK_BYTES
      if (padding) chunks.push(Buffer.alloc(padding))
    }
  }
  chunks.push(Buffer.alloc(BLOCK_BYTES * 2))
  return gzipSync(Buffer.concat(chunks))
}
