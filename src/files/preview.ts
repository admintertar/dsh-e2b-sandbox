import type { Sandbox } from 'e2b'
import { readArtifact } from './download.js'
import type { FilePreview } from './types.js'

export function plainText(bytes: Uint8Array): string | undefined {
  try {
    const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (!/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(value)) return value
  } catch { /* Binary data has no text preview. */ }
}

export async function previewFile(sandbox: Sandbox, path: string, signal: AbortSignal): Promise<FilePreview> {
  const { bytes } = await readArtifact(sandbox, path, signal, 4 * 1024 * 1024, false)
  const data = Buffer.from(bytes)
  const signature = data.subarray(0, 12).toString('hex')
  let mime: string | undefined
  if (signature.startsWith('89504e470d0a1a0a')) mime = 'png'
  else if (signature.startsWith('ffd8ff')) mime = 'jpeg'
  else if (/^47494638(37|39)61/u.test(signature)) mime = 'gif'
  else if (/^52494646.{8}57454250/u.test(signature)) mime = 'webp'
  if (mime) return { kind: 'image', content: 'data:image/' + mime + ';base64,' + data.toString('base64') }
  const content = plainText(bytes)
  if (content === undefined) return { kind: 'error', message: 'Binary file. Download to view.' }
  return { kind: 'text', content: content.length > 65536 ? content.slice(0, 65536) + '\n…' : content }
}
