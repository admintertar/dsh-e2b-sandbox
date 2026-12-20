/** Resolve the current Host credential and scope SDK handles to that connection. */
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { E2B } from 'e2b'
import { validateConfig, type ResolvedConfig } from '../config.js'
import { PLUGIN_ID } from '../plugin-id.js'
import type { VolumeHttpRequest } from '../volumes/types.js'

/**
 * Return an error that cannot expose the API key captured by the SDK client.
 * E2B normally omits authentication headers from error messages, but custom
 * compatible services may echo request details in an error response.
 */
function sanitizeError(error: unknown, secret: string): Error {
  const text = (value: unknown) => String(value).split(secret).join('[redacted]')
  if (error instanceof Error) {
    const safe = new Error(text(error.message))
    safe.name = text(error.name)
    if (error.stack) safe.stack = text(error.stack)
    return safe
  }
  return new Error(text(error))
}

/** Resolve credentials on every call so changing or clearing a key also invalidates cached handles. */
export async function resolveDeployment(
  ctx: Pick<Context, 'credentials'>, config: () => ResolvedConfig, signal: AbortSignal, assertActive: () => void,
) {
  assertActive()
  const settings = validateConfig(config())
  const { apiUrl, domain, legacyApiKeyRef } = settings
  let apiKeyRef = settings.apiKeyRef
  let key = await ctx.credentials.resolve(credentialRef(apiKeyRef))
  if (!key?.value && legacyApiKeyRef) {
    assertActive()
    apiKeyRef = legacyApiKeyRef
    key = await ctx.credentials.resolve(credentialRef(apiKeyRef))
  }
  assertActive()
  if (!key?.value) throw new Error(`${PLUGIN_ID}: configure the API key in DSH settings`)
  const connection = createHash('sha256').update(JSON.stringify([apiUrl, domain, apiKeyRef, key.value])).digest('hex')
  return {
    connection,
    settings,
    client: new E2B({ apiKey: key.value, apiUrl, domain }),
    request: (input: Parameters<VolumeHttpRequest>[0]): ReturnType<VolumeHttpRequest> => {
      const base = apiUrl.endsWith('/') ? apiUrl : apiUrl + '/'
      return fetch(new URL(input.path.replace(/^\//u, ''), base), {
        method: input.method, signal: input.signal,
        headers: { 'X-API-Key': key.value, 'Content-Type': 'application/json' },
        body: JSON.stringify(input.body),
      }).then(async response => ({
        status: response.status,
        body: (await response.text()).split(key.value).join('[redacted]'),
      }))
    },
    redact: (error: unknown) => {
      signal.throwIfAborted()
      return sanitizeError(error, key.value)
    },
  }
}
