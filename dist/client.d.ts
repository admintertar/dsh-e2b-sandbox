
import { Context } from "@deepseek-ai/cordis";
/** Observability copy stays independent of the shared settings and panel entry points. */
declare const observationEn: {
  readonly 'obs.title': "More · monitoring, history and usage";
  readonly 'obs.metrics': "Monitoring";
  readonly 'obs.logs': "Historical logs";
  readonly 'obs.usage': "Usage";
  readonly 'obs.range': "Interval [start, end)";
  readonly 'obs.last30m': "Last 30 minutes";
  readonly 'obs.last6h': "Last 6 hours";
  readonly 'obs.last24h': "Last 24 hours";
  readonly 'obs.custom': "Custom UTC interval";
  readonly 'obs.start': "Start (UTC)";
  readonly 'obs.end': "End (UTC)";
  readonly 'obs.invalidRange': "Choose a valid interval. Usage is limited to 7 days.";
  readonly 'obs.usageRange': "Usage requires completed UTC hours. Recent totals may be delayed.";
  readonly 'obs.query': "Query";
  readonly 'obs.keyword': "Keyword";
  readonly 'obs.anyKeyword': "Any";
  readonly 'obs.loading': "Querying…";
  readonly 'obs.source': "Source";
  readonly 'obs.queriedAt': "Queried at";
  readonly 'obs.scope': "Scope";
  readonly 'obs.allocation': "Allocated · Sandbox metadata";
  readonly 'obs.current': "Latest sample";
  readonly 'obs.cpuChart': "Last 12 samples";
  readonly 'obs.period': "Average interval (s)";
  readonly 'obs.missingTotals': "Totals unavailable";
  readonly 'obs.memory': "Memory";
  readonly 'obs.disk': "Disk";
  readonly 'obs.required': "Required capability";
  readonly 'obs.ready': "Available";
  readonly 'obs.empty': "No matching data";
  readonly 'obs.not-configured': "Not configured";
  readonly 'obs.permission-denied': "Permission denied";
  readonly 'obs.unsupported': "Unsupported / unverified";
  readonly 'obs.failed': "Query failed";
  readonly 'obs.truncated': "Results may be incomplete. Narrow the interval or keyword.";
  readonly 'obs.remoteFailed': "Unable to query. Check session access and connection.";
  readonly 'obs.aggregateDisclaimer': "Aggregated usage does not represent an individual sandbox bill.";
  readonly 'obs.allocationUnavailable': "Allocation metadata is incomplete";
  readonly 'obs.usageChart': "Aggregate totals";
  readonly 'obs.missing': "Missing fields in latest sample";
  readonly 'obs.noSample': "No sample available";
  readonly 'obs.noQuery': "Choose an interval and query this source.";
  readonly 'obs.columns': "Dimension / usage / total / unit";
};
type ObservationCopyKey = keyof typeof observationEn;
type E2bSettingsKey = ObservationCopyKey | 'managementCredentialTitle' | 'managementCredentialHint' | 'managementAccessKeyId' | 'managementAccessKeySecret' | 'clearManagementCredential' | 'monitoringTeamId' | 'slsProject' | 'slsLogstore' | 'slsSandboxIdField' | 'slsHint' | 'panel.background' | 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'timeoutAction' | 'timeoutActionHint' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'invalidLifecyclePolicy' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'projectId' | 'projectIdHint' | 'invalidProjectId' | 'cpuCount' | 'memoryMB' | 'sizeHint' | 'invalidSize' | 'environment' | 'environmentHint' | 'allowInternetAccess' | 'allowOut' | 'denyOut' | 'networkTargetsHint' | 'customCapabilitiesUnknown' | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt' | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying' | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second' | 'panel.pauseButton' | 'panel.resumeButton' | 'panel.renewButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning' | 'panel.resuming' | 'panel.renewTitle' | 'panel.renewForMinutes' | 'panel.renewCustomMinutes' | 'panel.renewEstimated' | 'panel.renewShortens' | 'panel.renewExpiryUnknown' | 'panel.confirmShorten' | 'panel.keepCurrent' | 'panel.renewConfirm' | 'panel.renewing' | 'panel.renewed' | 'panel.manageFailed' | 'panel.manageDenied' | 'panel.manageRejected' | 'panel.manageOffline' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying' | 'panel.pausedStorage' | 'panel.autoResumeHint' | 'panel.resumed' | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates' | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.renew' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other' | 'panel.selectSandbox' | 'panel.allStates' | 'panel.projectFilter' | 'panel.search' | 'panel.loadMore' | 'panel.createFromPreset' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout';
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