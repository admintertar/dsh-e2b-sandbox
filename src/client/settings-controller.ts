/** The two service profiles share one revision-fenced DSH settings form. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-settings-controller/remote'
import type { CredentialInfo } from '@deepseek-ai/dsh-api-remotes/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SettingsFormModel, settingsNumberField, settingsTextField } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsFieldSpec, SettingsFieldState, SettingsFormScope, SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { PLUGIN_ID } from '../plugin-id.js'
import { credentialRefs, refFields, type CredentialSettings } from '../credential-refs.js'
import { aliyunManagementRefs, isManagementRef } from '../observability/refs.js'

const providers = ['aliyun', 'custom'] as const
type Provider = typeof providers[number]
const fields = {
  aliyun: { apiUrl: 'apiUrl', domain: 'domain', template: 'template', timeoutMs: 'timeoutMs', timeoutAction: 'timeoutAction', autoResume: 'autoResume', projectId: 'projectId', environment: 'environment', cpuCount: 'cpuCount', memoryMB: 'memoryMB', allowInternetAccess: 'allowInternetAccess', allowOut: 'allowOut', denyOut: 'denyOut', apiKey: 'apiKey' },
  custom: { apiUrl: 'customApiUrl', domain: 'customDomain', template: 'customTemplate', timeoutMs: 'customTimeoutMs', timeoutAction: 'customTimeoutAction', autoResume: 'customAutoResume', projectId: 'customProjectId', environment: 'customEnvironment', cpuCount: 'customCpuCount', memoryMB: 'customMemoryMB', allowInternetAccess: 'customAllowInternetAccess', allowOut: 'customAllowOut', denyOut: 'customDenyOut', apiKey: 'customApiKey' },
} as const
type ProfileField = Exclude<keyof typeof fields.aliyun, 'apiKey'>
const managementFields = {
  accessKeyId: 'aliyunManagementAccessKeyId', accessKeySecret: 'aliyunManagementAccessKeySecret',
} as const
type ManagementField = keyof typeof managementFields
const observationFields = ['monitoringTeamId', 'slsProject', 'slsLogstore', 'slsSandboxIdField'] as const
type ObservationField = typeof observationFields[number]

/** The settings document only holds references to DSH credentials. */
export interface E2bConfigView extends CredentialSettings, Partial<Record<ObservationField, string>> {
  provider?: Provider
  apiUrl?: string
  domain?: string
  template?: string
  timeoutMs?: number
  timeoutAction?: 'kill' | 'pause'
  autoResume?: boolean
  projectId?: string
  cpuCount?: number
  memoryMB?: number
  allowInternetAccess?: boolean
  allowOut?: string
  denyOut?: string
  environment?: string
  customApiUrl?: string
  customDomain?: string
  customTemplate?: string
  customTimeoutMs?: number
  customTimeoutAction?: 'kill' | 'pause'
  customAutoResume?: boolean
  customProjectId?: string
  customCpuCount?: number
  customMemoryMB?: number
  customAllowInternetAccess?: boolean
  customAllowOut?: string
  customDenyOut?: string
  customEnvironment?: string
}

export interface E2bSettingsState extends SettingsFormShell, Record<ProfileField, SettingsFieldState> {
  provider: Provider
  apiKey: string
  credentialConfigured: boolean
  credentialWritable: boolean
  canClear: boolean
  observation: Record<ObservationField, SettingsFieldState>
  managementAccessKeyId: string
  managementAccessKeySecret: string
  managementAccessKeyIdConfigured: boolean
  managementAccessKeySecretConfigured: boolean
  managementAccessKeyIdWritable: boolean
  managementAccessKeySecretWritable: boolean
  invalidOther: boolean
  invalidLifecyclePolicy: boolean
}

export interface E2bSettingsFace {
  hooks: { e2bSettings: SnapshotStore<E2bSettingsState> }
  select(provider: Provider): void
  edit(field: ProfileField | 'apiKey', text: string): void
  reset(field: ProfileField): void
  save(): void
  discard(): void
  clearKey(): void
  editObservation(field: ObservationField, text: string): void
  editManagement(field: ManagementField, text: string): void
  clearManagement(field: ManagementField): void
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
    textField(names.projectId, value => value.length <= 256),
    settingsTextField(names.environment),
    { ...settingsNumberField(names.timeoutMs), parse: text => {
      const value = Number(text)
      return Number.isSafeInteger(value) && value >= 1000 ? { kind: 'set', value } : undefined
    } },
    { ...settingsTextField(names.timeoutAction), parse: text =>
      text === 'kill' || text === 'pause' ? { kind: 'set', value: text } : undefined },
    { field: names.autoResume, format: value => typeof value === 'boolean' ? String(value) : '', parse: text =>
      text === 'true' || text === 'false' ? { kind: 'set', value: text === 'true' } : undefined },
    { ...settingsNumberField(names.cpuCount), parse: text => {
      const value = Number(text)
      return Number.isSafeInteger(value) && value >= 1 ? { kind: 'set', value } : undefined
    } },
    { ...settingsNumberField(names.memoryMB), parse: text => {
      const value = Number(text)
      return Number.isSafeInteger(value) && value >= 1 ? { kind: 'set', value } : undefined
    } },
    { field: names.allowInternetAccess, format: value => typeof value === 'boolean' ? String(value) : '', parse: text =>
      text === 'true' || text === 'false' ? { kind: 'set', value: text === 'true' } : undefined },
    settingsTextField(names.allowOut), settingsTextField(names.denyOut),
  ]
}

/** Keep drafts in DSH's staged form. Only its credential callbacks receive literal keys. */
export class E2bSettingsController {
  private readonly form: SettingsFormModel<E2bConfigView>
  private readonly store: SnapshotStore<E2bSettingsState>
  private readonly unsubscribe: () => void
  private readonly secretRefs = new Map<string, string>()
  private pinRevision?: { before: number, after: number }
  private credentials: Record<string, CredentialInfo> = {}
  private generation = 0
  private clearing = false
  private failed = false
  private disposed = false

  constructor(private readonly ctx: Context, private readonly scope: SettingsFormScope<E2bConfigView>) {
    // Clearing a key can persist its implicit name while other edits are staged.
    // Advance the form's revision fence only across that exact internal write.
    const formScope: SettingsFormScope<E2bConfigView> = {
      getSnapshot: () => scope.getSnapshot(),
      subscribe: listener => scope.subscribe(listener),
      mutate: (ops, revision) => {
        const pin = this.pinRevision
        return scope.mutate(ops, pin && revision === pin.before ? pin.after : revision)
      },
    }
    this.form = new SettingsFormModel(formScope, [
      settingsTextField('provider'), ...providers.flatMap(profileSpecs), ...observationFields.map(name => settingsTextField(name)),
    ], [
      ...providers.map(provider => ({
        field: fields[provider].apiKey,
        write: async (secret: string) => {
          // A concurrent settings refresh must never redirect a key to another reference.
          const ref = this.secretRefs.get(provider)
          if (!ref || !await this.pinReference(provider, ref)) return false
          const response = await ctx.remote.credentials.set(ref, secret)
          if (response.ok) await this.refresh()
          return response.ok
        },
      })),
      ...(['accessKeyId', 'accessKeySecret'] as const).map(field => ({
        field: managementFields[field],
        write: async (secret: string) => {
          const ref = aliyunManagementRefs[field]
          if (this.secretRefs.get(managementFields[field]) !== ref || !this.credentials[ref]?.writable) return false
          const response = await ctx.remote.credentials.set(ref, secret)
          if (response.ok) await this.refresh()
          return response.ok
        },
      })),
    ])
    this.store = this.form.bind(() => this.project())
    this.unsubscribe = scope.subscribe(() => { void this.refresh() })
    ctx.effect(() => ctx.remote.$on('credentials/reference-updated', (ref: string) => {
      if (this.candidates().includes(ref)) void this.refresh()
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
        if (field === 'timeoutAction' && text === 'kill') {
          actions.edit(fields[provider].autoResume, 'false')
        }
      },
      reset: field => {
        const names = fields[this.provider()]
        actions.resetField(names[field])
        if (field === 'timeoutAction') actions.resetField(names.autoResume)
      },
      save: () => {
        if (this.project().invalid || this.clearing) return
        this.failed = false
        void this.form.save().then(() => {
          if (!this.form.shell().failed) this.pinRevision = undefined
        })
      },
      discard: () => {
        actions.discard()
        this.pinRevision = undefined
        this.secretRefs.clear()
        this.failed = false
        void this.refresh()
      },
      clearKey: () => { void this.clearKey() },
      editObservation: (field, text) => actions.edit(field, text),
      editManagement: (field, text) => {
        const configField = managementFields[field]
        this.failed = false
        this.secretRefs.set(configField, aliyunManagementRefs[field])
        actions.edit(configField, text)
      },
      clearManagement: field => { void this.clearManagement(field) },
    }
  }

  dispose(): void {
    this.disposed = true
    this.unsubscribe()
    this.form.dispose()
  }

  private provider(): Provider { return this.form.field('provider').text === 'custom' ? 'custom' : 'aliyun' }

  private candidates(): string[] {
    const settings = this.scope.getSnapshot().value ?? {}
    return [
      ...providers.flatMap(provider => Object.values(credentialRefs(provider, settings))),
      ...Object.values(aliyunManagementRefs),
    ].filter(validRef)
  }

  private ref(provider: Provider): string {
    const { apiKeyRef, legacyApiKeyRef } = credentialRefs(provider, this.scope.getSnapshot().value ?? {})
    if (legacyApiKeyRef && !this.credentials[apiKeyRef]?.configured && this.credentials[legacyApiKeyRef]?.configured) {
      return legacyApiKeyRef
    }
    return apiKeyRef
  }

  /** Persist the chosen name before writing or clearing. An old credential must never
   * reappear after clearing the new one, even after a Host restart. */
  private async pinReference(provider: Provider, ref: string): Promise<boolean> {
    const { value, writable, revision } = this.scope.getSnapshot()
    if (isManagementRef(ref) || !value || !writable || this.disposed || ref !== this.ref(provider)) return false
    if (ref === this.ref(provider === 'aliyun' ? 'custom' : 'aliyun')) return false
    const field = refFields[provider]
    if (value[field] !== undefined) return value[field] === ref
    const saved = await this.scope.mutate([{ op: 'set', path: [field], value: ref }], revision)
    const next = this.scope.getSnapshot()
    if (!saved || this.disposed || next.value?.[field] !== ref) return false
    if (this.clearing && revision !== undefined && next.revision === revision + 1) {
      const before = this.pinRevision?.after === revision ? this.pinRevision.before : revision
      this.pinRevision = { before, after: next.revision }
    }
    return true
  }

  /** Ignore out-of-order replies and only expose metadata matching the displayed reference. */
  private async refresh(): Promise<void> {
    if (this.disposed) return
    const generation = ++this.generation
    const refs = this.candidates()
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
      const ref = this.ref(state.provider)
      if (!await this.pinReference(state.provider, ref)) { this.failed = true; return }
      const result = await this.ctx.remote.credentials.unset(ref)
      if (!result.ok) { this.failed = true; return }
      this.form.actions().edit(fields[state.provider].apiKey, '')
      this.secretRefs.delete(state.provider)
      await this.refresh()
    } catch { this.failed = true } finally {
      this.clearing = false
      this.store.set(this.project())
    }
  }

  private async clearManagement(field: ManagementField): Promise<void> {
    const ref = aliyunManagementRefs[field]
    const info = this.credentials[ref]
    if (this.provider() !== 'aliyun' || !this.form.shell().writable || this.form.shell().saving || !info?.configured || !info.writable || this.clearing) return
    this.clearing = true
    this.failed = false
    this.store.set(this.project())
    try {
      const response = await this.ctx.remote.credentials.unset(ref)
      if (!response.ok) { this.failed = true; return }
      this.form.actions().edit(managementFields[field], '')
      this.secretRefs.delete(managementFields[field])
      await this.refresh()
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
    const managementId = this.credentials[aliyunManagementRefs.accessKeyId]
    const managementSecret = this.credentials[aliyunManagementRefs.accessKeySecret]
    const duplicateRef = isManagementRef(ref) || ref === this.ref(provider === 'custom' ? 'aliyun' : 'custom')
    const other = fields[provider === 'custom' ? 'aliyun' : 'custom']
    const aliyunDomain = this.form.field('domain').text.trim().toLowerCase()
    const aliyunUrl = this.form.field('apiUrl').text.trim().toLowerCase().replace(/\/$/u, '')
    const mismatch = !/^[a-z0-9-]+\.sandbox\.aliyuncs\.com$/u.test(aliyunDomain)
      || aliyunUrl !== 'https://api.' + aliyunDomain
    const invalidOtherPolicy = (this.form.field(other.timeoutAction).text || 'kill') === 'kill'
      && this.form.field(other.autoResume).text === 'true'
    const invalidOther = invalidOtherPolicy || (provider === 'custom' && mismatch)
      || Object.values(other).some(name => this.form.field(name).invalid)
    const apiUrl = this.form.field(names.apiUrl)
    const domain = this.form.field(names.domain)
    const invalidSecret = providers.some(profile => {
      const key = this.form.field(fields[profile].apiKey).text
      return key !== '' && (!key.trim() || this.secretRefs.get(profile) !== this.ref(profile) || !this.credentials[this.ref(profile)]?.writable)
    })
    const invalidManagementSecret = (['accessKeyId', 'accessKeySecret'] as const).some(field => {
      const formField = managementFields[field]
      const ref = aliyunManagementRefs[field]
      return this.form.field(formField).text !== ''
        && (this.secretRefs.get(formField) !== ref || !this.credentials[ref]?.writable)
    })
    const timeoutAction = this.form.field(names.timeoutAction)
    const autoResume = this.form.field(names.autoResume)
    const invalidLifecyclePolicy = (timeoutAction.text || 'kill') === 'kill' && autoResume.text === 'true'
    return {
      ...shell, provider, invalidOther, invalidLifecyclePolicy,
      invalid: shell.invalid || duplicateRef || invalidSecret || invalidManagementSecret || mismatch || invalidLifecyclePolicy || invalidOtherPolicy,
      failed: shell.failed || this.failed,
      saving: shell.saving || this.clearing,
      apiUrl: { ...apiUrl, invalid: apiUrl.invalid || (provider === 'aliyun' && mismatch) },
      domain: { ...domain, invalid: domain.invalid || (provider === 'aliyun' && mismatch) },
      template: this.form.field(names.template), timeoutMs: this.form.field(names.timeoutMs),
      projectId: this.form.field(names.projectId), cpuCount: this.form.field(names.cpuCount),
      memoryMB: this.form.field(names.memoryMB), allowInternetAccess: this.form.field(names.allowInternetAccess),
      allowOut: this.form.field(names.allowOut), denyOut: this.form.field(names.denyOut),
      environment: this.form.field(names.environment),
      timeoutAction, autoResume,
      apiKey: this.form.field(names.apiKey).text,
      credentialConfigured: credential?.configured ?? false,
      credentialWritable: !duplicateRef && (credential?.writable ?? false),
      canClear: shell.writable && !duplicateRef && !!credential?.writable && !!credential.configured,
      observation: {
        monitoringTeamId: this.form.field('monitoringTeamId'), slsProject: this.form.field('slsProject'),
        slsLogstore: this.form.field('slsLogstore'), slsSandboxIdField: this.form.field('slsSandboxIdField'),
      },
      managementAccessKeyId: this.form.field(managementFields.accessKeyId).text,
      managementAccessKeySecret: this.form.field(managementFields.accessKeySecret).text,
      managementAccessKeyIdConfigured: managementId?.configured ?? false,
      managementAccessKeySecretConfigured: managementSecret?.configured ?? false,
      managementAccessKeyIdWritable: managementId?.writable ?? false,
      managementAccessKeySecretWritable: managementSecret?.writable ?? false,
    }
  }
}
