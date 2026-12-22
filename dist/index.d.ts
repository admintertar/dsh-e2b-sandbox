import { Context, Service, Volatile } from "@deepseek-ai/cordis";
import { CredentialProvider } from "@deepseek-ai/dsh-credentials";
import { ToolsService } from "@deepseek-ai/dsh-tools";
import { RemoteResult } from "@deepseek-ai/dsh-typert-protocol";
import { FileSystem } from "@deepseek-ai/dsh-fs";
import { WorkingDirectoryService } from "@deepseek-ai/dsh-working-directory";
import { Agent } from "@deepseek-ai/dsh-agent";
import { CommandExitError, Sandbox, SandboxNetworkInfo, SandboxState } from "e2b";
import z from "@deepseek-ai/schemastery";
/** Persistent E2B settings resolved by DSH. */
interface Config {
  /** Select one complete profile, including its credential reference. */
  provider: Volatile<string>;
  customApiUrl: Volatile<string>;
  customDomain: Volatile<string>;
  customTemplate: Volatile<string>;
  customTimeoutMs: Volatile<number>;
  customTimeoutAction: Volatile<'kill' | 'pause'>;
  customAutoResume: Volatile<boolean>;
  customProjectId: Volatile<string>;
  customCpuCount: Volatile<number | undefined>;
  customMemoryMB: Volatile<number | undefined>;
  customAllowInternetAccess: Volatile<boolean | undefined>;
  customAllowOut: Volatile<string>;
  customDenyOut: Volatile<string>;
  customEnvironment: Volatile<string>;
  customApiKeyRef: Volatile<string | undefined>;
  /** Selected API base URL. */
  apiUrl: Volatile<string>;
  /** Sandbox service domain used to resolve sandbox hosts. */
  domain: Volatile<string>;
  /** Template used when the Agent creates a sandbox. */
  template: Volatile<string>;
  /** Default sandbox timeout in milliseconds. */
  timeoutMs: Volatile<number>;
  timeoutAction: Volatile<'kill' | 'pause'>;
  autoResume: Volatile<boolean>;
  projectId: Volatile<string>;
  cpuCount: Volatile<number | undefined>;
  memoryMB: Volatile<number | undefined>;
  allowInternetAccess: Volatile<boolean | undefined>;
  allowOut: Volatile<string>;
  denyOut: Volatile<string>;
  environment: Volatile<string>;
  volumeName: Volatile<string>;
  volumePath: Volatile<string>;
  volumeAccessMode: Volatile<'readOnly' | 'readWrite'>;
  volumeAllowNonEmpty: Volatile<boolean>;
  volumeReadProbePath: Volatile<string>;
  /** An explicit override distinguishes saved settings from implicit pre-upgrade defaults. */
  apiKeyRef: Volatile<string | undefined>;
}
/** Plain JSON input accepted by the Loader before volatile references are made. */
interface ConfigInput {
  provider?: string;
  customApiUrl?: string;
  customDomain?: string;
  customTemplate?: string;
  customTimeoutMs?: number;
  customTimeoutAction?: 'kill' | 'pause';
  customAutoResume?: boolean;
  customProjectId?: string;
  customCpuCount?: number;
  customMemoryMB?: number;
  customAllowInternetAccess?: boolean;
  customAllowOut?: string;
  customDenyOut?: string;
  customEnvironment?: string;
  customApiKeyRef?: string;
  apiUrl?: string;
  domain?: string;
  template?: string;
  timeoutMs?: number;
  timeoutAction?: 'kill' | 'pause';
  autoResume?: boolean;
  projectId?: string;
  cpuCount?: number;
  memoryMB?: number;
  allowInternetAccess?: boolean;
  allowOut?: string;
  denyOut?: string;
  environment?: string;
  volumeName?: string;
  volumePath?: string;
  volumeAccessMode?: 'readOnly' | 'readWrite';
  volumeAllowNonEmpty?: boolean;
  volumeReadProbePath?: string;
  apiKeyRef?: string;
}
/** DSH schema, with fields that can be edited in the settings page. */
declare const Config: z<ConfigInput, Config>;
/** Fully resolved non-secret configuration used by Host operations. */
interface ResolvedConfig {
  readonly provider?: 'aliyun' | 'custom';
  /** Selected API base URL. */
  readonly apiUrl: string;
  /** Sandbox service domain. */
  readonly domain: string;
  /** Template used for new sandboxes. */
  readonly template: string;
  /** Default sandbox lifetime in milliseconds. */
  readonly timeoutMs: number;
  /** Action applied when a newly created sandbox reaches its timeout. */
  readonly timeoutAction?: 'kill' | 'pause';
  /** Resume a paused sandbox on incoming requests when supported by the service. */
  readonly autoResume?: boolean;
  readonly projectId?: string;
  readonly cpuCount?: number;
  readonly memoryMB?: number;
  readonly allowInternetAccess?: boolean;
  readonly allowOut?: string;
  readonly denyOut?: string;
  readonly environment?: string;
  readonly volumeName?: string;
  readonly volumePath?: string;
  readonly volumeAccessMode?: 'readOnly' | 'readWrite';
  readonly volumeAllowNonEmpty?: boolean;
  readonly volumeReadProbePath?: string;
  /** Credential reference containing the API key. */
  readonly apiKeyRef: string;
  /** Omitted when this profile already has a saved reference. */
  readonly legacyApiKeyRef?: string;
}
/** Read a detached snapshot from all volatile DSH settings references. */
declare function readConfig(config: Config): ResolvedConfig;
/** Validate a current runtime config and normalize the API URL. */
declare function validateConfig(config: ResolvedConfig): ResolvedConfig;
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
interface VolumeHttpResponse {
  readonly status: number;
  readonly body?: string;
}
type VolumeHttpRequest = (input: {
  readonly path: string;
  readonly method: 'POST';
  readonly body: unknown;
  readonly signal: AbortSignal;
}) => Promise<VolumeHttpResponse>;
declare function networkSummary(network: SandboxNetworkInfo | undefined, allowInternetAccess?: boolean): {
  allowOut: string[];
  denyOut: string[];
  allowInternetAccess: boolean | null;
  credentialRuleCount: number;
  credentialRuleHosts: string[];
  proxy: string | null;
};
/** The only sandbox metadata projected into Agent results. */
interface SandboxView {
  sandboxId: string;
  templateId: string;
  state: string;
  endAt: string;
  cpuCount?: number;
  memoryMB?: number;
  network?: ReturnType<typeof networkSummary>;
  volumeMounts?: readonly VolumeMountRecord[];
}
interface SandboxListFilter {
  readonly nextToken?: string;
  readonly state?: SandboxState;
  readonly template?: string;
  readonly projectId?: string;
}
interface SandboxListPage {
  readonly items: SandboxView[];
  readonly nextToken?: string;
}
/** The complete wire shape for one authorized session. */
interface PanelSandbox {
  readonly sandboxId: string;
  /** Opaque per-session selection generation, independent of tool and timer updates. */
  readonly selectionId?: string;
  readonly templateId: string;
  readonly state: string;
  readonly lastState?: 'running' | 'paused';
  readonly startedAt?: string;
  readonly pausedAt?: string;
  readonly endAt: string;
  readonly provider: string;
  readonly region?: string;
  readonly volumeStatus?: 'checking' | 'mounting';
  readonly volumeMounts?: readonly {
    name: string;
    path: string;
  }[];
}
interface PanelActivity {
  readonly id: string;
  readonly tool: string;
  readonly sandboxId?: string;
  readonly commandPreview?: string;
  readonly status: 'running' | 'done' | 'failed' | 'canceled';
  readonly startedAt: number;
  readonly endedAt?: number;
  readonly outcome?: 'ok' | 'duplicates';
}
interface PanelSnapshot {
  readonly version: number;
  readonly sessionId: string;
  readonly sandbox: PanelSandbox | null;
  readonly activities: readonly PanelActivity[];
}
/** Stores public metadata separately from the runtime's authorized handles. */
declare class PanelState {
  private readonly sessions;
  private revision;
  snapshot(sessionId: string): PanelSnapshot;
  subscribe(id: string, listener: () => void): () => void;
  select(id: string, sandbox: PanelSandbox | null): void;
  /** Keep all concurrent calls, and only the most recent short-lived result. */
  start(id: string, call: Pick<PanelActivity, 'id' | 'tool' | 'sandboxId' | 'commandPreview'>): (status: Exclude<PanelActivity["status"], "running">, outcome?: PanelActivity["outcome"]) => void;
  clear(id: string): void;
  dispose(): void;
  private clearResult;
  private session;
  private changed;
  private release;
}
type PanelAction = 'pause' | 'resume' | 'renew' | 'destroy';
type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'rejected' | 'offline';
interface VolumeMountRemoteResult {
  readonly ok: boolean;
  readonly state?: VolumeMountState;
  readonly error?: string;
}
interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>;
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
  list(sessionId: string, filter: SandboxListFilter, signal: AbortSignal): Promise<RemoteResult<SandboxListPage>>;
  connect(sessionId: string, sandboxId: string, signal: AbortSignal): Promise<RemoteResult<SandboxView>>;
  create(sessionId: string, signal: AbortSignal): Promise<RemoteResult<SandboxView>>;
  mountVolume(sessionId: string, sandboxId: string, selectionId: string, mount: VolumeMountPreset, confirmNonEmpty: boolean, confirmationId: string | undefined, signal: AbortSignal): Promise<RemoteResult<VolumeMountRemoteResult>>;
}
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxPanel: PanelRemote;
  }
}
interface NetworkPolicyDiff {
  readonly confirmationId: string;
  readonly sandboxId: string;
  readonly current: ReturnType<typeof networkSummary>;
  readonly updated: ReturnType<typeof networkSummary>;
}
/** Host-only task bindings are kept apart from the authorized public projection. */
type TaskStatus = 'starting' | 'running' | 'stopping' | 'completed' | 'failed' | 'timed_out' | 'stopped' | 'disconnected' | 'invalid' | 'expired';
interface ProcessIdentity {
  pid: number;
  bootId: string;
  startTicks: string;
  uid: number;
  executable: string;
  cmdlineDigest: string;
}
interface TaskSpec {
  version: 1;
  owner: string;
  sessionId: string;
  taskId: string;
  nonce: string;
  connection: string;
  sandboxId: string;
  command: string;
  commandDigest: string;
  requestedCwd?: string;
  stdinEnabled: boolean;
  taskTimeoutMs: number;
  kind: 'command';
}
interface TaskRecord extends TaskSpec {
  /** PID acknowledged by the SDK, even if the runner's first frame is delayed. */
  launchPid?: number;
  cwd?: string;
  identity?: ProcessIdentity;
  sdkCommandDigest?: string;
  startedAt: number;
  endedAt?: number;
  status: TaskStatus;
  exitCode?: number;
  historyGap: boolean;
}
interface TaskPort {
  port: number;
  state: 'closed' | 'listening' | 'unverified';
}
/** Byte positions describe the bounded retained UTF-8 output window. */
interface TaskLogWindow {
  offset: number;
  total: number;
  text: string;
}
interface RunnerSnapshot {
  sdkCommandDigest?: string;
  owner: string;
  sessionId: string;
  taskId: string;
  nonce: string;
  connection: string;
  sandboxId: string;
  commandDigest: string;
  cwd: string;
  kind: 'command';
  stdinEnabled: boolean;
  taskTimeoutMs: number;
  identity: ProcessIdentity;
  startedAt: number;
  endedAt?: number;
  status: 'running' | 'stopping' | 'completed' | 'failed' | 'timed_out' | 'stopped';
  exitCode?: number;
  stdout: TaskLogWindow;
  stderr: TaskLogWindow;
  ports?: TaskPort[];
  portsVerified?: boolean;
}
interface TaskSnapshot {
  taskRef: string;
  sandboxId: string;
  pid?: number;
  kind: 'command';
  command: string;
  cwd?: string;
  status: TaskStatus;
  startedAt: number;
  endedAt?: number;
  elapsedMs: number;
  exitCode?: number;
  stdinEnabled: boolean;
  taskTimeoutMs: number;
  sandboxEndAt: string;
  historyGap: boolean;
  message?: 'identity_unconfirmed' | 'connection_lost' | 'sandbox_expired' | 'result_unavailable';
}
type TaskAction = 'connect' | 'wait' | 'sendStdin' | 'kill';
interface TaskCleanup {
  ports: TaskPort[];
  portsVerified: boolean;
  others: {
    taskRef: string;
    status: TaskStatus;
  }[];
}
interface TaskResult {
  task: TaskSnapshot;
  output?: TaskOutputFrame;
  waitTimedOut?: boolean;
  cleanup?: TaskCleanup;
}
interface TaskOutputFrame {
  taskRef: string;
  nextSequence: number;
  historyGap: boolean;
  stdout: string;
  stderr: string;
  ended: boolean;
}
interface TaskListResult {
  tasks: TaskSnapshot[];
  issues: {
    reason: string;
    taskId?: string;
  }[];
}
interface RegistryIssue {
  reason: 'missing' | 'corrupt' | 'foreign_owner' | 'limit_exceeded';
  taskId?: string;
}
interface RegistryScan {
  records: TaskRecord[];
  issues: RegistryIssue[];
}
/** Persist Host-owned task identities without following task-file symlinks. */
declare class TaskRegistry {
  readonly directory: string;
  private ownerPromise?;
  private knownOwner?;
  constructor(directory?: string);
  owner(): Promise<string>;
  list(sessionId: string): Promise<TaskRecord[]>;
  scan(sessionId: string): Promise<RegistryScan>;
  read(taskId: string, sessionId: string): Promise<TaskRecord | undefined>;
  save(value: TaskRecord): Promise<void>;
  remove(taskId: string): Promise<void>;
  private initializeOwner;
  private readOwner;
  private readRecord;
  private readJson;
  private assertRegularFile;
  private createSecureFile;
  private makeRoom;
  private writeAtomic;
  private assertRegularFileOrMissing;
  private syncDirectory;
  private serialize;
}
declare class TaskOutput {
  private readonly store;
  private readonly cursors;
  has(record: TaskRecord, selectionId: string): boolean;
  sync(record: TaskRecord, selectionId: string, snapshot: RunnerSnapshot, starting: boolean): void;
  snapshot(record: TaskRecord, selectionId: string): TaskOutputFrame | undefined;
  markGap(record: TaskRecord, selectionId: string): void;
  watch(sessionId: string, selectionId: string, taskRef: string, signal: AbortSignal): AsyncGenerator<TaskOutputFrame>;
  releaseSession(sessionId: string): void;
  dispose(): void;
  private append;
  private frame;
}
interface TaskContext {
  sandbox: Sandbox;
  connection: string;
  selectionId: string;
  endAt: string;
  isCurrent(): boolean;
  redact(error: unknown): Error;
}
interface StartTaskOptions {
  command: string;
  cwd?: string;
  stdin?: boolean;
  taskTimeoutMs?: number;
}
type Guard = () => boolean;
/** Serialize only the work that touches a particular task. A long wait never owns the control lock. */
declare class BackgroundTaskManager {
  private readonly resolve;
  private readonly registry;
  private readonly output;
  private readonly locks;
  private readonly subscribers;
  private disposed;
  constructor(resolve: (sessionId: string, signal: AbortSignal) => Promise<TaskContext>, registry?: TaskRegistry, output?: TaskOutput);
  start(sessionId: string, options: StartTaskOptions, signal: AbortSignal): Promise<TaskResult>;
  list(sessionId: string, signal: AbortSignal, allowed?: Guard): Promise<TaskListResult>;
  manage(sessionId: string, taskRef: string, action: TaskAction, input: string, waitTimeoutMs: number, signal: AbortSignal, allowed?: Guard): Promise<TaskResult>;
  /** A watcher owns its requests, never the remote process. The UI list also refreshes idle tasks. */
  watch(sessionId: string, taskRef: string, signal: AbortSignal, allowed?: Guard): AsyncGenerator<TaskOutputFrame>;
  releaseSession(sessionId: string): void;
  releaseAll(): void;
  dispose(): void;
  private context;
  private assertCurrent;
  private lookup;
  private view;
  private control;
  private refresh;
  private lost;
  private accept;
  private serial;
}
/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
declare class SandboxRuntime extends Service {
  private readonly config;
  readonly panel: PanelState;
  private taskAuthorization;
  private readonly volumeStates;
  readonly tasks: BackgroundTaskManager;
  private readonly selections;
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions;
  private readonly lifecycle;
  private readonly provisioning;
  private readonly networkPolicy;
  private disposed;
  constructor(ctx: Context, config: () => ResolvedConfig);
  private revalidate;
  private assertActive;
  private deployment;
  /** Commit the new selection only after the service confirms its public metadata. */
  private select;
  create(agent: Agent, template: string | undefined, signal: AbortSignal): Promise<SandboxView>;
  createForSession(sessionId: string, signal: AbortSignal, allowed?: () => boolean): Promise<SandboxView>;
  /** Return one bounded page of running and paused sandboxes. */
  list(signal: AbortSignal): Promise<SandboxView[]>;
  listPage(signal: AbortSignal, filter: SandboxListFilter): Promise<SandboxListPage>;
  prepareNetworkUpdate(agent: Agent, allowOut: string, denyOut: string, signal: AbortSignal): Promise<NetworkPolicyDiff>;
  applyNetworkUpdate(agent: Agent, confirmationId: string, confirmed: boolean, signal: AbortSignal): Promise<boolean>;
  mountVolume(agent: Agent, mount: VolumeMountPreset, signal: AbortSignal, confirmed?: boolean, confirmationId?: string): Promise<VolumeMountState>;
  mountVolumeForSession(sessionId: string, sandboxId: string, selectionId: string, mount: VolumeMountPreset, signal: AbortSignal, allowed: () => boolean, confirmed?: boolean, confirmationId?: string): Promise<VolumeMountState>;
  connect(agent: Agent, sandboxId: string, signal: AbortSignal): Promise<SandboxView>;
  connectForSession(sessionId: string, sandboxId: string, signal: AbortSignal, agent?: Agent, allowed?: () => boolean): Promise<SandboxView>;
  /** A selection cannot migrate between endpoints, even if both services use the same sandbox ID. */
  private selection;
  private resolveSelection;
  selected(agent: Agent, signal: AbortSignal): Promise<Sandbox>;
  private afterRequest;
  /** Recheck the public state after requests that can wake a paused selection. */
  withSelected<T>(agent: Agent, signal: AbortSignal, request: (sandbox: Sandbox) => Promise<T>): Promise<T>;
  getInfo(sandboxId: string, signal: AbortSignal, expectedConnection?: string, allowDuringLifecycle?: boolean): Promise<SandboxView>;
  pause(agent: Agent, signal: AbortSignal): Promise<boolean>;
  resume(agent: Agent, signal: AbortSignal): Promise<SandboxView>;
  renew(agent: Agent, timeoutMs: number, signal: AbortSignal): Promise<SandboxView>;
  destroy(agent: Agent, signal: AbortSignal): Promise<boolean>;
  /** Keep existing direct callers compatible with the original no-duration actions. */
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutOrSignal: number | AbortSignal, signalOrAllowed: AbortSignal | (() => boolean), maybeAllowed?: () => boolean): Promise<PanelResult>;
  /** The SDK throws on non-zero process exits. Preserve exit status and both output streams. */
  run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal): Promise<import("e2b").CommandResult | CommandExitError>;
  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void;
}
type VolumeErrorCode = 'cross-team' | 'volume-not-found' | 'missing-role' | 'missing-client' | 'network-unreachable' | 'path-conflict' | 'duplicate' | 'unsupported' | 'unauthorized' | 'service-error';
declare class VolumeMountError extends Error {
  readonly code: VolumeErrorCode;
  readonly status?: number | undefined;
  constructor(code: VolumeErrorCode, message: string, status?: number | undefined);
}
interface AliyunVolumeAdapterOptions {
  readonly request: VolumeHttpRequest;
}
interface AppendVolumeResult {
  readonly status: 204;
  readonly mount: VolumeMountRecord;
}
/** Adapter for Alibaba named Team volumes. It never sends named-mount options to custom services. */
declare class AliyunVolumeAdapter {
  private readonly options;
  constructor(options: AliyunVolumeAdapterOptions);
  createPayload(mount: VolumeMountPreset, nonEmptyConfirmed: boolean): {
    volumeMounts: Record<string, string>;
  };
  append(sandboxId: string, mount: VolumeMountPreset, signal: AbortSignal): Promise<AppendVolumeResult>;
}
declare function classifyVolumeResponse(response: VolumeHttpResponse): VolumeMountError;
declare function isPathOverlap(left: string, right: string): boolean;
declare function validateVolumeName(name: string): string | undefined;
declare function validateVolumePath(path: string): string | undefined;
declare function validateVolumeMount(mount: VolumeMountPreset, existing?: readonly VolumeMountRecord[], targetNonEmpty?: boolean, confirmed?: boolean): VolumeMountConflict | undefined;
declare function buildCreateVolumeMounts(mount: VolumeMountPreset, nonEmptyConfirmed?: boolean): Record<string, string>;
/** Cordis plugin name shown in loader diagnostics. */
declare const name = "dsh-e2b-sandbox";
/** Host services used for settings, tools, credentials, and workspace access. */
declare const inject: string[];
/**
 * Install the Host runtime and Agent tools.
 * @param ctx - Cordis Host context.
 */
declare function apply(ctx: Context, config: Config): void;
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Per-session E2B sandbox manager and executor. */
    e2bSandbox: SandboxRuntime;
    /** Cordis Host services required by the E2B tools. */
    tools: ToolsService;
    credentials: CredentialProvider;
    fs: FileSystem;
    workingDirectory: WorkingDirectoryService;
  }
}
export { AliyunVolumeAdapter, Config, type ResolvedConfig, SandboxRuntime, type VolumeAccessMode, type VolumeMountConflict, VolumeMountError, type VolumeMountPreset, type VolumeMountRecord, type VolumeMountState, type VolumeMountStatus, apply, buildCreateVolumeMounts, classifyVolumeResponse, inject, isPathOverlap, name, readConfig, validateConfig, validateVolumeMount, validateVolumeName, validateVolumePath };
//# sourceMappingURL=index.d.ts.map