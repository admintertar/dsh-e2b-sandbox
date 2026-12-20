
import { Context } from "@deepseek-ai/cordis";
/** English and Chinese E2B settings copy. */
type E2bSettingsKey = 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'timeoutAction' | 'timeoutActionHint' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'invalidLifecyclePolicy' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt' | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying' | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second' | 'panel.pauseButton' | 'panel.resumeButton' | 'panel.renewButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning' | 'panel.resuming' | 'panel.renewTitle' | 'panel.renewForMinutes' | 'panel.renewCustomMinutes' | 'panel.renewEstimated' | 'panel.renewShortens' | 'panel.renewExpiryUnknown' | 'panel.confirmShorten' | 'panel.keepCurrent' | 'panel.renewConfirm' | 'panel.renewing' | 'panel.renewed' | 'panel.manageFailed' | 'panel.manageDenied' | 'panel.manageRejected' | 'panel.manageOffline' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying' | 'panel.pausedStorage' | 'panel.autoResumeHint' | 'panel.resumed' | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates' | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.renew' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other' | 'code.title' | 'code.close' | 'code.sandbox' | 'code.noSandbox' | 'code.select' | 'code.name' | 'code.language' | 'code.create' | 'code.refresh' | 'code.empty' | 'code.restart' | 'code.release' | 'code.cancel' | 'code.confirm' | 'code.confirmRestart' | 'code.confirmRelease' | 'code.restartWarning' | 'code.releaseWarning' | 'code.created' | 'code.restarted' | 'code.released' | 'code.refreshed' | 'code.failed' | 'code.ready' | 'code.running' | 'code.restarting' | 'code.releasing' | 'code.missing' | 'code.verified' | 'code.unavailable' | 'code.unknown' | 'code.preparing' | 'code.run' | 'code.source' | 'code.traceback' | 'code.truncated' | 'code.artifact' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout';
declare const NS = "settings.e2bSandbox";
declare const inject: string[];
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Copy for the E2B settings page. */
    'settings.e2bSandbox': E2bSettingsKey;
  }
}
/** Register the E2B settings card after Agent presets for an active Host configuration. */
declare function apply(ctx: Context): void;
export { NS, apply, inject };

//# sourceMappingURL=client.d.ts.map