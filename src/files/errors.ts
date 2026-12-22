/** Keep recovery-relevant file errors while distinguishing sandbox lifecycle failures. */
export function fileError(error: unknown): string {
  const value = error as { code?: unknown; name?: unknown; message?: unknown } | null
  const identity = String(value?.code ?? '') + ' ' + String(value?.name ?? '')
  const message = typeof value?.message === 'string' ? value.message : ''
  if (/sandbox.*(?:not.?found|expired|paused|unavailable)|(?:expired|paused).*sandbox/iu.test(identity + ' ' + message)) {
    return 'sandbox is paused, expired, or unavailable'
  }
  if (/enoent|not_found|notfound/iu.test(identity)) return 'path does not exist in the sandbox'
  if (/eacces|eperm|permission|access_denied/iu.test(identity + ' ' + message)) return 'permission denied while reading the path'
  if (/timeout/iu.test(identity)) return 'file operation timed out; check the sandbox and retry'
  if (/abort/iu.test(identity)) return 'cancellation requested; check the destination before retrying'
  if (/preview|already exists|confirmation|upload|symbolic|symlink|unsafe|traversal|escape|workspace|destination|changed during download|safety limit|archive path/iu.test(message)) return message
  return 'file operation failed; retry after checking the sandbox and workspace'
}
