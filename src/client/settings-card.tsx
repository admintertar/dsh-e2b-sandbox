/** E2B configuration card built from shared DSH settings primitives. */

import { useCallback } from 'react'
import { Button, SegmentedControl, SettingsForm, SettingsSecretField, SettingsValueField } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { E2bSettingsFace } from './settings-controller.ts'

type Props = PropsRuntime<'settings.section'> & PropsLocale<'settings.e2bSandbox'> & InjectFace<E2bSettingsFace>

/** Render the E2B settings form for the active service profile. */
export function E2bSettingsCard(props: Props) {
  const state = props.useE2bSettings(snapshot => snapshot)
  const editUrl = useCallback((value: string) => { props.edit('apiUrl', value) }, [props.edit])
  const editDomain = useCallback((value: string) => { props.edit('domain', value) }, [props.edit])
  const editTemplate = useCallback((value: string) => { props.edit('template', value) }, [props.edit])
  const editTimeout = useCallback((value: string) => { props.edit('timeoutMs', value) }, [props.edit])
  const editTimeoutAction = useCallback((value: string) => { props.edit('timeoutAction', value) }, [props.edit])
  const editAutoResume = useCallback((value: string) => { props.edit('autoResume', value) }, [props.edit])
  const editKey = useCallback((value: string) => { props.edit('apiKey', value) }, [props.edit])
  const editManagementAccessKeyId = useCallback((value: string) => { props.editManagement('accessKeyId', value) }, [props.editManagement])
  const editManagementAccessKeySecret = useCallback((value: string) => { props.editManagement('accessKeySecret', value) }, [props.editManagement])
  const custom = state.provider === 'custom'
  const disabled = !state.writable || state.saving
  return (
    <SettingsForm state={state} labels={{
      unavailable: props.t('unavailable'), readOnly: props.t('readOnly'), saveFailed: props.t('saveFailed'),
      save: props.t('save'), saving: props.t('saving'),
    }} onSave={props.save} onDiscard={props.discard}>
      <SegmentedControl id="e2b-provider" value={state.provider} label={props.t('provider')} disabled={disabled}
        options={[{ value: 'aliyun', label: props.t('aliyun') }, { value: 'custom', label: props.t('custom') }]}
        onChange={props.select} />
      {state.invalidOther && <p role="status">{props.t('invalidOther')}</p>}
      {state.invalidLifecyclePolicy && <p role="alert">{props.t('invalidLifecyclePolicy')}</p>}
      <div key={state.provider} role="tabpanel" aria-labelledby={'e2b-provider-' + state.provider}
        id={'e2b-provider-' + state.provider + '-panel'} style={{ display: 'grid', gap: 16, minWidth: 0 }}>
        <SettingsValueField id="e2b-api-url" label={props.t('apiUrl')} hint={props.t(custom ? 'customUrlHint' : 'apiUrlHint')} invalidLabel={props.t(custom ? 'invalidEndpoint' : 'invalidRegion')}
          overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.apiUrl} onEdit={editUrl} onReset={() => props.reset('apiUrl')} />
        <SettingsValueField id="e2b-domain" label={props.t('domain')} hint={props.t(custom ? 'customDomainHint' : 'domainHint')} invalidLabel={props.t(custom ? 'invalidEndpoint' : 'invalidRegion')}
          overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.domain} onEdit={editDomain} onReset={() => props.reset('domain')} />
        <SettingsValueField id="e2b-template" label={props.t('template')} hint={props.t(custom ? 'customTemplateHint' : 'templateHint')} invalidLabel={props.t(custom ? 'customTemplateHint' : 'templateHint')}
          overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.template} onEdit={editTemplate} onReset={() => props.reset('template')} />
        {!custom && <SettingsValueField id="e2b-project-id" label={props.t('projectId')} hint={props.t('projectIdHint')} invalidLabel={props.t('invalidProjectId')}
          overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.projectId} onEdit={value => props.edit('projectId', value)} onReset={() => props.reset('projectId')} />}
        {!custom && <>
          <label htmlFor="e2b-environment">{props.t('environment')}</label>
          <textarea id="e2b-environment" rows={4} value={state.environment.text} disabled={disabled}
            placeholder={props.t('environmentHint')} onChange={event => props.edit('environment', event.currentTarget.value)} />
          <SettingsValueField id="e2b-cpu-count" label={props.t('cpuCount')} hint={props.t('sizeHint')} numeric invalidLabel={props.t('invalidSize')}
            overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.cpuCount} onEdit={value => props.edit('cpuCount', value)} onReset={() => props.reset('cpuCount')} />
          <SettingsValueField id="e2b-memory-mb" label={props.t('memoryMB')} hint={props.t('sizeHint')} numeric invalidLabel={props.t('invalidSize')}
            overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.memoryMB} onEdit={value => props.edit('memoryMB', value)} onReset={() => props.reset('memoryMB')} />
          <label htmlFor="e2b-internet-access" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input id="e2b-internet-access" type="checkbox" checked={state.allowInternetAccess.text === 'true'} disabled={disabled}
              onChange={event => props.edit('allowInternetAccess', String(event.currentTarget.checked))} />
            <span>{props.t('allowInternetAccess')}</span>
          </label>
          <SettingsValueField id="e2b-allow-out" label={props.t('allowOut')} hint={props.t('networkTargetsHint')} invalidLabel={props.t('networkTargetsHint')}
            overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.allowOut} onEdit={value => props.edit('allowOut', value)} onReset={() => props.reset('allowOut')} />
          <SettingsValueField id="e2b-deny-out" label={props.t('denyOut')} hint={props.t('networkTargetsHint')} invalidLabel={props.t('networkTargetsHint')}
            overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.denyOut} onEdit={value => props.edit('denyOut', value)} onReset={() => props.reset('denyOut')} />
        </>}
        {custom && <p role="status">{props.t('customCapabilitiesUnknown')}</p>}
        <SettingsValueField id="e2b-timeout" label={props.t('timeoutMs')} hint={props.t('timeoutHint')} numeric invalidLabel={props.t('invalidTimeout')}
          overriddenLabel={props.t('overridden')} resetLabel={props.t('reset')} disabled={disabled} {...state.timeoutMs} onEdit={editTimeout} onReset={() => props.reset('timeoutMs')} />
        <SegmentedControl id="e2b-timeout-action" value={state.timeoutAction.text || 'kill'} label={props.t('timeoutAction')} disabled={disabled}
          options={[{ value: 'kill', label: props.t('timeoutKill') }, { value: 'pause', label: props.t('timeoutPause') }]} onChange={editTimeoutAction} />
        <label htmlFor="e2b-auto-resume" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input id="e2b-auto-resume" type="checkbox" checked={state.autoResume.text === 'true'}
            disabled={disabled || state.timeoutAction.text !== 'pause'} onChange={event => editAutoResume(String(event.currentTarget.checked))} />
          <span>{props.t('autoResume')}</span>
        </label>
        <p>{props.t('timeoutActionHint')} {props.t('autoResumeHint')}</p>
        <SettingsSecretField id="e2b-api-key" label={props.t('apiKey')} hint={props.t('apiKeyHint')} text={state.apiKey} disabled={disabled || !state.credentialWritable}
          configured={state.credentialConfigured} stateLabel={props.t(state.credentialConfigured ? 'apiKeySet' : 'apiKeyUnset')} onEdit={editKey} />
        {state.credentialConfigured
          ? <Button variant="outline" size="sm" disabled={disabled || !state.canClear} onClick={props.clearKey}>{props.t('clearKey')}</Button>
          : null}
        {!custom && <fieldset style={{ display: 'grid', gap: 10, minWidth: 0 }}>
          <legend>{props.t('managementCredentialTitle')}</legend>
          {(['monitoringTeamId', 'slsProject', 'slsLogstore'] as const).map(field => <label key={field} style={{ display: 'grid', gap: 4 }}>
            {props.t(field)}
            <input value={state.observation[field].text} disabled={disabled} onChange={event => props.editObservation(field, event.currentTarget.value)} />
          </label>)}
          <label>{props.t('slsSandboxIdField')}
            <select value={state.observation.slsSandboxIdField.text} disabled={disabled}
              onChange={event => props.editObservation('slsSandboxIdField', event.currentTarget.value)}>
              <option value="">{props.t('apiKeyUnset')}</option>
              {['sandboxID', 'sandboxId', 'sandbox_id'].map(key => <option key={key}>{key}</option>)}
            </select>
          </label>
          <small>{props.t('slsHint')}</small>
          <SettingsSecretField id="e2b-management-access-key-id" label={props.t('managementAccessKeyId')} hint={props.t('managementCredentialHint')}
            text={state.managementAccessKeyId} disabled={disabled || !state.managementAccessKeyIdWritable}
            configured={state.managementAccessKeyIdConfigured}
            stateLabel={props.t(state.managementAccessKeyIdConfigured ? 'apiKeySet' : 'apiKeyUnset')}
            onEdit={editManagementAccessKeyId} />
          {state.managementAccessKeyIdConfigured && <Button variant="outline" size="sm" disabled={disabled || !state.managementAccessKeyIdWritable}
            onClick={() => props.clearManagement('accessKeyId')}>{props.t('clearManagementCredential')}</Button>}
          <SettingsSecretField id="e2b-management-access-key-secret" label={props.t('managementAccessKeySecret')} hint={props.t('managementCredentialHint')}
            text={state.managementAccessKeySecret} disabled={disabled || !state.managementAccessKeySecretWritable}
            configured={state.managementAccessKeySecretConfigured}
            stateLabel={props.t(state.managementAccessKeySecretConfigured ? 'apiKeySet' : 'apiKeyUnset')}
            onEdit={editManagementAccessKeySecret} />
          {state.managementAccessKeySecretConfigured && <Button variant="outline" size="sm" disabled={disabled || !state.managementAccessKeySecretWritable}
            onClick={() => props.clearManagement('accessKeySecret')}>{props.t('clearManagementCredential')}</Button>}
        </fieldset>}
      </div>
    </SettingsForm>
  )
}
