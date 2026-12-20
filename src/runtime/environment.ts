/** Resolve non-secret preset values and DSH credential references into Host-only envs. */
import { credentialRef, type CredentialProvider } from '@deepseek-ai/dsh-credentials'
import { isManagementRef } from '../observability/refs.js'
import { PLUGIN_ID } from '../plugin-id.js'

export async function resolvePresetEnvironment(
  provider: CredentialProvider, specification: string | undefined, signal: AbortSignal,
): Promise<Record<string, string>> {
  const entries = (specification ?? '').split(String.fromCharCode(10)).map(line => line.trim()).filter(Boolean)
  const environment: Record<string, string> = {}
  for (const entry of entries) {
    const separator = entry.indexOf('=')
    const name = separator > 0 ? entry.slice(0, separator).trim() : ''
    const value = separator > 0 ? entry.slice(separator + 1) : ''
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(name) || Object.hasOwn(environment, name)) {
      throw new Error(PLUGIN_ID + ': environment preset has an invalid or duplicate variable name')
    }
    if (value.startsWith('@credential:')) {
      const reference = value.slice('@credential:'.length).trim()
      if (isManagementRef(reference)) throw new Error(PLUGIN_ID + ': management credentials cannot be used as environment variables')
      const credential = await provider.resolve(credentialRef(reference))
      signal.throwIfAborted()
      if (!credential?.value) throw new Error(PLUGIN_ID + ': environment credential ' + reference + ' is not configured')
      environment[name] = credential.value
    } else {
      if (value.includes(String.fromCharCode(0))) throw new Error(PLUGIN_ID + ': environment values cannot contain NUL characters')
      environment[name] = value
    }
  }
  return environment
}
