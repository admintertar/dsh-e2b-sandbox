/** The two service profiles share one revision-fenced DSH settings form. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-settings-controller/remote'
import type { CredentialInfo } from '@deepseek-ai/dsh-api-remotes/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SettingsFormModel, settingsNumberField, settingsTextField } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsFieldSpec, SettingsFieldState, SettingsFormScope, SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { PLUGIN_ID } from '../plugin-id.js'

const providers = ['aliyun', 'custom'] as const
type Provider = typeof providers[number]
const fields = {
  aliyun: { apiUrl: 'apiUrl', domain: 'domain', template: 'template', timeoutMs: 'timeoutMs', apiKeyRef: 'apiKeyRef', apiKey: 'apiKey' },
  custom: { apiUrl: 'customApiUrl', domain: 'customDomain', template: 'customTemplate', timeoutMs: 'customTimeoutMs', apiKeyRef: 'customApiKeyRef', apiKey: 'customApiKey' },
} as const
type ProfileField = Exclude<keyof typeof fields.aliyun, 'apiKey'>

/** The settings document only holds references to DSH credentials. */
export interface E2bConfigView {
  provider?: Provider
  apiUrl?: string
  domain?: string
  template?: string
  timeoutMs?: number
  apiKeyRef?: string
  customApiUrl?: string
  customDomain?: string
  customTemplate?: string
  customTimeoutMs?: number
  customApiKeyRef?: string
}

export interface E2bSettingsState extends SettingsFormShell, Record<ProfileField, SettingsFieldState> {
  provider: Provider
  apiKey: string
  credentialConfigured: boolean
  credentialWritable: boolean
  canClear: boolean
  invalidOther: boolean
}

export interface E2bSettingsFace {
  hooks: { e2bSettings: SnapshotStore<E2bSettingsState> }
  select(provider: Provider): void
  edit(field: ProfileField | 'apiKey', text: string): void
  reset(field: ProfileField): void
  save(): void
  discard(): void
  clearKey(): void
}

const validRef = (text: string) => /^[A-Za-z_][A-Za-z0-9_]*$/u.test(text)
function validUrl(text: string): boolean {
  try {
    const url = new URL(text)
    return /^https?:$/u.test(url.protocol) && !url.username && !url.password && !url.hash && !url.search
  } catch { return false }
}

function textField(field: string, valid: (value: string) => boolean): SettingsFieldSpec {
  return { ...settingsTextField(field), parse: text => {
    const value = text.trim()
    return value && valid(value) ? { kind: 'set', value } : undefined
  } }
}

/** Separate field names let DSH keep edits to both profiles until Save or Discard. */
function profileSpecs(provider: Provider): SettingsFieldSpec[] {
  const names = fields[provider]
  return [
    textField(names.apiUrl, validUrl),
    textField(names.domain, domain => domain.length <= 253 && domain.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))),
    textField(names.template, () => true),
    textField(names.apiKeyRef, validRef),
    { ...settingsNumberField(names.timeoutMs), parse: text => {
      const value = Number(text)
      return Number.isSafeInteger(value) && value >= 1000 ? { kind: 'set', value } : undefined
    } },
  ]
}

/** Keep drafts in DSH's staged form. Only its credential callbacks receive literal keys. */
export class E2bSettingsController {
  private readonly form: SettingsFormModel<E2bConfigView>
  private readonly store: SnapshotStore<E2bSettingsState>
  private readonly unsubscribe: () => void
  private readonly secretRefs = new Map<Provider, string>()
  private credentials: Record<string, CredentialInfo> = {}
  private generation = 0
  private clearing = false
  private failed = false
  private disposed = false

  constructor(private readonly ctx: Context, private readonly scope: SettingsFormScope<E2bConfigView>) {
    this.form = new SettingsFormModel(scope, [settingsTextField('provider'), ...providers.flatMap(profileSpecs)],
      providers.map(provider => ({
        field: fields[provider].apiKey,
        write: async (secret: string) => {
          // A concurrent settings refresh must never redirect a key to another reference.
          const ref = this.secretRefs.get(provider)
          if (!ref || ref !== this.savedRef(provider) || this.disposed) return false
          const response = await ctx.remote.credentials.set(ref, secret)
          if (response.ok) await this.refresh()
          return response.ok
        },
      })))
    this.store = this.form.bind(() => this.project())
    this.unsubscribe = scope.subscribe(() => { void this.refresh() })
    ctx.effect(() => ctx.remote.$on('credentials/reference-updated', (ref: string) => {
      if (providers.some(provider => this.ref(provider) === ref)) void this.refresh()
    }), `${PLUGIN_ID}: credential updates`)
    void this.refresh()
  }

  inject(): E2bSettingsFace {
    const actions = this.form.actions()
    return {
      hooks: { e2bSettings: this.store },
      select: provider => actions.edit('provider', provider),
      edit: (field, text) => {
        const provider = this.provider()
        this.failed = false
        if (field === 'apiKey') this.secretRefs.set(provider, this.ref(provider))
        actions.edit(fields[provider][field], text)
        if (field === 'apiKeyRef') this.referenceChanged(provider)
      },
      reset: field => {
        const provider = this.provider()
        actions.resetField(fields[provider][field])
        if (field === 'apiKeyRef') this.referenceChanged(provider)
      },
      save: () => {
        if (this.project().invalid || this.clearing) return
        this.failed = false
        void this.form.save()
      },
      discard: () => {
        actions.discard()
        this.secretRefs.clear()
        this.failed = false
        void this.refresh()
      },
      clearKey: () => { void this.clearKey() },
    }
  }

  dispose(): void {
    this.disposed = true
    this.unsubscribe()
    this.form.dispose()
  }

  private provider(): Provider { return this.form.field('provider').text === 'custom' ? 'custom' : 'aliyun' }
  private ref(provider: Provider): string { return this.form.field(fields[provider].apiKeyRef).text.trim() }
  private savedRef(provider: Provider) { return this.scope.getSnapshot().value?.[fields[provider].apiKeyRef] }

  private referenceChanged(provider: Provider): void {
    this.form.actions().edit(fields[provider].apiKey, '')
    this.secretRefs.delete(provider)
    void this.refresh()
  }

  /** Ignore out-of-order replies and only expose metadata matching the displayed reference. */
  private async refresh(): Promise<void> {
    if (this.disposed) return
    const generation = ++this.generation
    const refs = providers.map(provider => this.ref(provider)).filter(validRef)
    let credentials: Record<string, CredentialInfo> = {}
    try {
      if (refs.length) {
        const response = await this.ctx.remote.credentials.describe([...new Set(refs)])
        if (response.ok) credentials = response.value
      }
    } catch { /* A failed lookup leaves the secret fields read-only. */ }
    if (this.disposed || generation !== this.generation) return
    this.credentials = credentials
    this.store.set(this.project())
  }

  private async clearKey(): Promise<void> {
    const state = this.project()
    if (!state.canClear || state.saving) return
    this.clearing = true
    this.failed = false
    this.store.set(this.project())
    try {
      const result = await this.ctx.remote.credentials.unset(this.ref(state.provider))
      if (!result.ok) this.failed = true
      else this.referenceChanged(state.provider)
    } catch { this.failed = true } finally {
      this.clearing = false
      this.store.set(this.project())
    }
  }

  private project(): E2bSettingsState {
    const shell = this.form.shell()
    const provider = this.provider()
    const names = fields[provider]
    const ref = this.ref(provider)
    const credential = this.credentials[ref]
    const duplicateRef = ref === this.ref(provider === 'custom' ? 'aliyun' : 'custom')
    const apiKeyRef = this.form.field(names.apiKeyRef)
    const other = fields[provider === 'custom' ? 'aliyun' : 'custom']
    const aliyunDomain = this.form.field('domain').text.trim().toLowerCase()
    const aliyunUrl = this.form.field('apiUrl').text.trim().toLowerCase().replace(/\/$/u, '')
    const mismatch = !/^[a-z0-9-]+\.sandbox\.aliyuncs\.com$/u.test(aliyunDomain)
      || aliyunUrl !== 'https://api.' + aliyunDomain
    const invalidOther = (provider === 'custom' && mismatch) || Object.values(other).some(name => this.form.field(name).invalid)
    const apiUrl = this.form.field(names.apiUrl)
    const domain = this.form.field(names.domain)
    const invalidSecret = providers.some(profile => {
      const key = this.form.field(fields[profile].apiKey).text
      return key !== '' && (!key.trim() || this.secretRefs.get(profile) !== this.ref(profile) || !this.credentials[this.ref(profile)]?.writable)
    })
    return {
      ...shell, provider, invalidOther,
      invalid: shell.invalid || duplicateRef || invalidSecret || mismatch,
      failed: shell.failed || this.failed,
      saving: shell.saving || this.clearing,
      apiUrl: { ...apiUrl, invalid: apiUrl.invalid || (provider === 'aliyun' && mismatch) },
      domain: { ...domain, invalid: domain.invalid || (provider === 'aliyun' && mismatch) },
      template: this.form.field(names.template), timeoutMs: this.form.field(names.timeoutMs),
      apiKeyRef: { ...apiKeyRef, invalid: apiKeyRef.invalid || duplicateRef },
      apiKey: this.form.field(names.apiKey).text,
      credentialConfigured: credential?.configured ?? false,
      credentialWritable: !duplicateRef && (credential?.writable ?? false),
      canClear: shell.writable && !duplicateRef && !!credential?.writable && !!credential.configured && ref === this.savedRef(provider),
    }
  }
}
