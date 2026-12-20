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
      </div>
    </SettingsForm>
  )
}
