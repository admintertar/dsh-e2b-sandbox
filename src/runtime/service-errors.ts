/** Keep provider activation, authorization, unsupported APIs and transient failures distinct. */
import { PLUGIN_ID } from '../plugin-id.js'
import { isMissingSandbox } from './metadata.js'

export type ServiceFailureKind = 'not-enabled' | 'unauthorized' | 'unsupported' | 'temporary'

export function serviceFailure(error: unknown, redact: (error: unknown) => Error, operation: string): Error {
  const safe = redact(error)
  // The SDK maps connect 404s to SandboxNotFoundError without a statusCode.
  if (isMissingSandbox(error)) return safe
  const status = (error as { statusCode?: number; status?: number } | null)?.statusCode
    ?? (error as { status?: number } | null)?.status
  const message = safe.message
  let kind: ServiceFailureKind
  if (/not enabled|not opened|not activated|未开通|未启用|未激活/iu.test(message)) kind = 'not-enabled'
  else if (status === 401 || status === 403) kind = 'unauthorized'
  else if (status === 405 || status === 501 || (status === 400 && /not supported|unsupported|not implemented/iu.test(message))) kind = 'unsupported'
  else if (status === 429 || status === 408 || (status !== undefined && status >= 500) || status === undefined) kind = 'temporary'
  else return safe
  const label = {
    'not-enabled': 'service feature is not enabled',
    unauthorized: 'service authorization is missing or insufficient',
    unsupported: 'service backend does not support this operation',
    temporary: 'service operation failed temporarily',
  }[kind]
  const result = new Error(PLUGIN_ID + ': ' + label + ' while ' + operation + ': ' + message)
  result.name = kind
  return result
}
