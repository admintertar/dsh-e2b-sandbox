
import { Context } from "@deepseek-ai/cordis";
/** English and Chinese E2B settings copy. */
type E2bSettingsKey = 'onTimeout' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'lifecycleHint' | 'pauseGuide' | 'panel.renew' | 'panel.renewing' | 'panel.renewed' | 'panel.confirmRenew' | 'panel.resuming' | 'panel.storage' | 'panel.keepFor' | 'panel.custom' | 'panel.minutes' | 'panel.estimate' | 'panel.invalidMinutes' | 'panel.shorten' | 'panel.confirmShorten' | 'panel.keep' | 'panel.limit' | 'panel.denied' | 'panel.unsupported' | 'panel.network' | 'panel.unverified' | 'panel.renewFailed' | 'panel.pauseFailed' | 'panel.resumeFailed' | 'panel.retry' | 'panel.review' | 'command.starting' | 'command.current' | 'command.full' | 'command.output' | 'command.close' | 'command.follow' | 'command.exit' | 'command.stop' | 'command.stopping' | 'command.stopped' | 'command.stopFailed' | 'command.retry' | 'command.interrupted' | 'command.reconnect' | 'command.truncated' | 'panel.merge' | 'panel.verify' | 'panel.commit' | 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt' | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying' | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second' | 'panel.pauseButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning' | 'panel.manageFailed' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying' | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates' | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout' | 'panel.ptyConnected' | 'panel.ptyDisconnected' | 'panel.ptyRelease' | 'panel.ptyTakeControl' | 'panel.ptyClose' | 'panel.ptyInput' | 'panel.ptyInputHint' | 'panel.ptyReadOnly' | 'panel.ptyUserControl' | 'panel.ptyAgentControl' | 'panel.ptyEmpty' | 'panel.ptyOpenFailed' | 'panel.ptyControlDenied' | 'panel.ptyControlStale';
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