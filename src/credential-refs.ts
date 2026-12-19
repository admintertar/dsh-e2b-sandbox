/** Existing explicit settings take precedence over both generations of defaults. */
export interface CredentialSettings {
  apiKeyRef?: string
  customApiKeyRef?: string
}

export const refFields = { aliyun: 'apiKeyRef', custom: 'customApiKeyRef' } as const
const defaults = { aliyun: 'ali_e2b_api_key', custom: 'custom_e2b_api_key' }
const legacy = { aliyun: 'DSH_E2B_API_KEY', custom: 'DSH_E2B_CUSTOM_API_KEY' }

/** Only look up a legacy default for a profile without an explicit reference.
 * A previous manual override may already claim the other profile's default. */
export function credentialRefs(provider: keyof typeof refFields, settings: CredentialSettings) {
  const explicit = settings[refFields[provider]]
  if (explicit !== undefined) return { apiKeyRef: explicit }
  const other = settings[refFields[provider === 'aliyun' ? 'custom' : 'aliyun']]
  if (other === defaults[provider]) return { apiKeyRef: legacy[provider] }
  if (other === legacy[provider]) return { apiKeyRef: defaults[provider] }
  return { apiKeyRef: defaults[provider], legacyApiKeyRef: legacy[provider] }
}
