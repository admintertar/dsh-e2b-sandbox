
import { Context } from "@deepseek-ai/cordis";
/** English and Chinese E2B settings copy. */
declare const fileEnglish: {
  'file.close': string;
  'file.upload': string;
  'file.mkdir': string;
  'file.rename': string;
  'file.delete': string;
  'file.preview': string;
  'file.confirmDelete': string;
  'file.deleteWarning': string;
  'file.selectPath': string;
  'file.name': string;
  'file.disconnected': string;
  'file.selected': string;
  'file.return': string;
  'file.compare': string;
  'file.confirm': string;
  'file.skip': string;
  'file.overwrite': string;
  'file.new': string;
  'file.same': string;
  'file.conflict': string;
  'file.blocked': string;
  'file.diff': string;
  'file.working': string;
  'file.unfinished': string;
  'file.interrupted': string;
  'file.empty': string;
  'file.unknown': string;
  'file.write': string;
  'file.download': string;
  'file.unavailable': string;
};
type E2bSettingsKey = keyof typeof fileEnglish | 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'timeoutAction' | 'timeoutActionHint' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'invalidLifecyclePolicy' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt' | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying' | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second' | 'panel.pauseButton' | 'panel.resumeButton' | 'panel.renewButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning' | 'panel.resuming' | 'panel.renewTitle' | 'panel.renewForMinutes' | 'panel.renewCustomMinutes' | 'panel.renewEstimated' | 'panel.renewShortens' | 'panel.renewExpiryUnknown' | 'panel.confirmShorten' | 'panel.keepCurrent' | 'panel.renewConfirm' | 'panel.renewing' | 'panel.renewed' | 'panel.manageFailed' | 'panel.manageDenied' | 'panel.manageRejected' | 'panel.manageOffline' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying' | 'panel.pausedStorage' | 'panel.autoResumeHint' | 'panel.resumed' | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates' | 'panel.files' | 'panel.fileBack' | 'panel.fileRefresh' | 'panel.fileDownload' | 'panel.fileDownloading' | 'panel.fileLoading' | 'panel.fileEmpty' | 'panel.fileTarget' | 'panel.fileConflict' | 'panel.fileDownloaded' | 'panel.fileCancelled' | 'panel.fileUnavailable' | 'panel.fileSymlink' | 'panel.noSelectedSandbox' | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.renew' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout';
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