
import { Context } from "@deepseek-ai/cordis";
import "@deepseek-ai/dsh-client-ui-session-panel/client";
/** English and Chinese E2B settings copy. */
type E2bSettingsKey = 'panel.background' | 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'timeoutAction' | 'timeoutActionHint' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'invalidLifecyclePolicy' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'projectId' | 'projectIdHint' | 'invalidProjectId' | 'cpuCount' | 'memoryMB' | 'sizeHint' | 'invalidSize' | 'environment' | 'environmentHint' | 'volumeAppend' | 'volumeDirectories' | 'volumeFile' | 'volumeHint' | 'volumeConfirm' | 'volumeRetry' | 'volumeChecking' | 'volumeMounting' | 'volumeRead' | 'volumeVerified' | 'volumeSave' | 'volumeCreating' | 'volumePreset' | 'volumeName' | 'volumeNameHint' | 'volumePath' | 'volumePathHint' | 'volumeAccessMode' | 'volumeReadOnly' | 'volumeReadWrite' | 'volumeNonEmptyConfirm' | 'invalidVolumeMount' | 'allowInternetAccess' | 'allowOut' | 'denyOut' | 'networkTargetsHint' | 'customCapabilitiesUnknown' | 'panel.paused' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt' | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying' | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second' | 'panel.pauseButton' | 'panel.resumeButton' | 'panel.renewButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning' | 'panel.resuming' | 'panel.renewTitle' | 'panel.renewForMinutes' | 'panel.renewCustomMinutes' | 'panel.renewEstimated' | 'panel.renewShortens' | 'panel.renewExpiryUnknown' | 'panel.confirmShorten' | 'panel.keepCurrent' | 'panel.renewConfirm' | 'panel.renewing' | 'panel.renewed' | 'panel.manageFailed' | 'panel.manageDenied' | 'panel.manageRejected' | 'panel.manageOffline' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying' | 'panel.pausedStorage' | 'panel.autoResumeHint' | 'panel.resumed' | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates' | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.renew' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other' | 'panel.selectSandbox' | 'panel.allStates' | 'panel.projectFilter' | 'panel.search' | 'panel.loadMore' | 'panel.createFromPreset' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout';
/** Shared volume mount contracts used by Host, tools and the client. */
type VolumeAccessMode = 'readOnly' | 'readWrite';
type VolumeMountStatus = 'checking' | 'conflict' | 'mounting' | 'mounted' | 'failed';
interface VolumeMountPreset {
  readonly provider: 'aliyun' | 'custom';
  readonly name: string;
  readonly path: string;
  /** The expected mode is checked after mounting. Named mounts do not send this field. */
  readonly accessMode: VolumeAccessMode;
  readonly allowNonEmpty?: boolean;
  readonly readProbePath?: string;
}
interface VolumeMountRecord {
  readonly name: string;
  readonly path: string;
  readonly accessMode?: VolumeAccessMode;
  readonly readProbePath?: string;
}
interface VolumeMountConflict {
  readonly kind: 'non-empty' | 'path' | 'duplicate' | 'unsupported';
  readonly path?: string;
  readonly message: string;
  readonly confirmationId?: string;
}
interface VolumeMountState {
  readonly status: VolumeMountStatus;
  readonly mount?: VolumeMountRecord;
  readonly conflict?: VolumeMountConflict;
  readonly reason?: string;
  readonly requestApplied?: boolean;
  readonly updatedAt: number;
}
/** Translation function used by the pure panel projection. */
type PanelTranslate = (key: E2bSettingsKey) => string;
interface VolumeMountPanelProps {
  readonly mode: 'preset' | 'running';
  readonly mount?: Partial<VolumeMountPreset>;
  readonly t?: PanelTranslate;
  readonly progress?: 'checking' | 'mounting';
  readonly disabled?: boolean;
  readonly onEdit?: (draft: VolumeMountPreset) => void;
  readonly state?: VolumeMountState;
  readonly mounts?: readonly {
    name: string;
    path: string;
  }[];
  readonly onSubmit?: (mount: VolumeMountPreset, confirmed: boolean, confirmationId?: string) => Promise<VolumeMountState | void> | VolumeMountState | void;
}
/** The settings card owns its staged fields. Running mounts belong to one selection. */
declare function VolumeMountPanel({ mode, mount, state, mounts, progress, disabled, onEdit, onSubmit, t }: VolumeMountPanelProps): import("react").JSX.Element;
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
export { NS, VolumeMountPanel, type VolumeMountPanelProps, apply, inject };

//# sourceMappingURL=client.d.ts.map