import { CredentialProvider } from "@deepseek-ai/dsh-credentials";
import { Context, Service, Volatile } from "@deepseek-ai/cordis";
import { ToolsService } from "@deepseek-ai/dsh-tools";
import { RemoteResult } from "@deepseek-ai/dsh-typert-protocol";
import z from "@deepseek-ai/schemastery";
import { FileSystem } from "@deepseek-ai/dsh-fs";
import { WorkingDirectoryService } from "@deepseek-ai/dsh-working-directory";
import { Agent } from "@deepseek-ai/dsh-agent";
import { Sandbox } from "e2b";
/** Wire values for a separate, session-authorized subscription. */
interface CommandChunk {
  sequence: number;
  stream: 'stdout' | 'stderr';
  text: string;
  at: number;
}
interface CommandView {
  id: string;
  callId: string;
  commandPreview?: string;
  status: 'starting' | 'running' | 'stopping' | 'stopped' | 'done' | 'failed' | 'disconnected' | 'canceled';
  startedAt: number;
  endedAt?: number;
  exitCode?: number;
  truncated: boolean;
  chunks: readonly CommandChunk[];
  stderrTail?: string;
}
interface CommandSnapshot {
  sessionId: string;
  sandboxId: string;
  selectionId: string;
  commands: CommandView[];
}
interface UploadProgress {
  phase: 'transfer' | 'merge' | 'verify' | 'commit';
  confirmed: number;
  total: number;
  chunk: number;
}
/** The complete wire shape for one authorized session. */
interface PanelSandbox {
  readonly sandboxId: string;
  /** Opaque per-session selection generation, independent of tool and timer updates. */
  readonly selectionId?: string;
  readonly templateId: string;
  readonly state: 'running' | 'paused' | 'expired' | 'unknown' | string;
  readonly lastState?: 'running' | 'paused';
  readonly startedAt?: string;
  readonly pausedAt?: string;
  readonly endAt: string;
  readonly provider: string;
  /** Public E2B API URL used by this selected sandbox. Never contains credentials. */
  readonly apiUrl?: string;
  /** Public sandbox host domain used by this selected sandbox. */
  readonly domain?: string;
  readonly region?: string;
}
interface PanelActivity {
  readonly id: string;
  readonly tool: string;
  readonly sandboxId?: string;
  readonly commandPreview?: string;
  readonly upload?: UploadProgress;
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
  uploadProgress(id: string, callId: string, progress: UploadProgress): void;
  clear(id: string): void;
  clearActivities(id: string): void;
  dispose(): void;
  private clearResult;
  private session;
  private changed;
  private release;
}
interface BackgroundContext {
  sessionId: string;
  connection: string;
  sandboxId: string;
  selectionId: string;
  selectionOwner: string;
  sandboxEndAt?: number;
  sandbox: Sandbox;
  commands: CommandStore;
  isCurrent: () => boolean;
}
interface BackgroundTaskView {
  id: string;
  callId: string;
  commandPreview?: string;
  status: 'starting' | 'running' | 'waiting' | 'stopping' | 'stopped' | 'done' | 'failed' | 'unknown' | 'timed-out';
  startedAt: number;
  endedAt?: number;
  exitCode?: number;
  stdinOpen: boolean;
  identityVerified: boolean;
  historyGap: boolean;
  timeoutAt?: number;
  sandboxEndAt?: number;
  truncated: boolean;
  chunks: CommandView['chunks'];
  stderrTail?: string;
}
interface StartBackgroundOptions {
  stdinOpen?: boolean;
  timeoutMs?: number;
}
/** Persists identity metadata only. Command output remains in CommandStore. */
declare class BackgroundTaskStore {
  private readonly onChange;
  private readonly records;
  private readonly references;
  private readonly contexts;
  private readonly loaded;
  private readonly listeners;
  private readonly writes;
  private readonly loading;
  private readonly outputCache;
  private readonly directories;
  private readonly pendingStarts;
  private closed;
  constructor(onChange?: (sessionId: string) => void);
  subscribe(sessionId: string, listener: () => void): () => void;
  list(context: BackgroundContext, signal: AbortSignal): Promise<BackgroundTaskView[]>;
  start(context: BackgroundContext, callId: string, command: string, cwd: string | undefined, preview: string | undefined, options: StartBackgroundOptions, signal: AbortSignal): Promise<BackgroundTaskView>;
  input(id: string, value: unknown, context: BackgroundContext, signal: AbortSignal): Promise<PanelResult>;
  stop(id: string, context: BackgroundContext, signal: AbortSignal): Promise<PanelResult>;
  watch(context: BackgroundContext, signal: AbortSignal): AsyncGenerator<BackgroundTaskView[]>;
  closeContext(context: BackgroundContext, signal: AbortSignal): Promise<void>;
  close(signal: AbortSignal): Promise<void>;
  private loadAndReconcile;
  private reconcile;
  private ensureDirectory;
  private waitForPendingStart;
  private controlReference;
  private identityMatches;
  private matches;
  private processMarker;
  private watchReference;
  private scheduleTimeout;
  private view;
  private views;
  private cacheOutput;
  private prune;
  private markUnknown;
  private detach;
  private validRecord;
  private persistRecord;
  private owner;
  private signature;
  private contextKey;
  private encryptionKey;
  private encryptRecord;
  private decryptRecord;
  private findMatchingProcess;
  /** The provider can expose the process a few milliseconds after the SDK
   * handshake resolves. Retry the identity pair briefly before rejecting the
   * launch, while keeping the caller's cancellation and lease bounds. */
  private verifyStartedProcess;
  private readProcessIdentity;
  private ownerPath;
  private recordPath;
  private isCurrent;
  private assertCurrent;
  private notify;
}
interface Renewal {
  kind: 'renew';
  minutes: number;
  /** Only shorten the exact deadline the user saw when confirming. */
  shortenFrom?: string;
}
type PanelAction = 'pause' | 'resume' | 'destroy' | Renewal;
type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'shorten' | 'limit' | 'denied' | 'unsupported' | 'network' | 'unverified';
interface PanelRemote {
  output(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): AsyncIterable<CommandSnapshot>;
  stop(sessionId: string, sandboxId: string, selectionId: string, id: string, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>;
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
  tasks(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): AsyncIterable<BackgroundTaskView[]>;
  input(sessionId: string, sandboxId: string, selectionId: string, id: string, value: string, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
  stopTask(sessionId: string, sandboxId: string, selectionId: string, id: string, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
}
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxPanel: PanelRemote;
  }
}
/** Active calls remain independently addressable, even when DSH reuses a call ID. */
declare class CommandStore {
  private readonly tasks;
  private readonly listeners;
  private readonly history;
  closed: boolean;
  snapshot(): CommandView[];
  subscribe(listener: () => void): () => void;
  private notify;
  run(sandbox: Sandbox, callId: string, command: string, cwd: string | undefined, signal: AbortSignal, preview?: string): Promise<{
    exitCode: number;
    stdout: string;
    stderr: string;
    truncated: boolean;
  }>;
  stop(id: string, sandbox: Sandbox, signal: AbortSignal): Promise<PanelResult>;
  close(): void;
}
type PtyState = 'connecting' | 'running' | 'disconnected' | 'exited' | 'closed' | 'invalid';
type PtyController = 'agent' | 'user' | 'none';
interface PtyTarget {
  readonly sessionId: string;
  readonly sandboxId: string;
  readonly ptyId: string;
}
interface PtyCreateOptions {
  cols: number;
  rows: number;
  cwd?: string;
  timeoutMs?: number;
  envs?: Record<string, string>;
  user?: string;
  signal?: AbortSignal;
}
interface PtyProviderHandle {
  readonly pid: number;
  disconnect?(): Promise<void> | void;
  kill?(): Promise<boolean> | boolean;
  wait?(): Promise<{
    exitCode?: number;
  }>;
}
interface PtyProvider {
  create(options: PtyCreateOptions & {
    onData: (data: Uint8Array) => void | Promise<void>;
  }): Promise<PtyProviderHandle>;
  connect(pid: number, options: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'> & {
    onData: (data: Uint8Array) => void | Promise<void>;
  }): Promise<PtyProviderHandle>;
  sendInput(pid: number, data: Uint8Array, options?: Pick<PtyCreateOptions, 'signal'>): Promise<void>;
  resize(pid: number, size: {
    cols: number;
    rows: number;
  }, options?: Pick<PtyCreateOptions, 'signal'>): Promise<void>;
  kill(pid: number, options?: Pick<PtyCreateOptions, 'signal'>): Promise<boolean>;
}
interface PtySnapshot extends PtyTarget {
  readonly pid: number;
  readonly cwd?: string;
  readonly cols: number;
  readonly rows: number;
  readonly state: PtyState;
  readonly controller: PtyController;
  readonly sequence: number;
  readonly outputTruncated: boolean;
  readonly exitCode?: number;
  readonly connected: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}
interface PtyDataFrame {
  readonly type: 'data';
  readonly sequence: number;
  readonly data: Uint8Array;
}
interface PtyStateFrame {
  readonly type: 'state';
  readonly snapshot: PtySnapshot;
}
type PtyFrame = PtyDataFrame | PtyStateFrame;
interface PtyOutputCursor {
  readonly sequence: number;
  readonly offset: number;
}
interface PtyOutputChunk {
  readonly sequence: number;
  readonly offset: number;
  readonly data: Uint8Array;
}
interface PtyOutputRead {
  readonly chunks: PtyOutputChunk[];
  readonly cursor: PtyOutputCursor;
  readonly more: boolean;
  readonly truncated: boolean;
}
interface PtyControlLease extends PtyTarget {
  readonly source: string;
  readonly token: string;
  readonly generation: number;
}
declare class PtyRuntime {
  private readonly defaultProvider?;
  private readonly entries;
  private readonly lifetime;
  private disposed;
  constructor(defaultProvider?: PtyProvider | undefined);
  create(target: Omit<PtyTarget, 'ptyId'> & {
    ptyId?: string;
  }, options: PtyCreateOptions, provider?: PtyProvider): Promise<PtySnapshot>;
  reconnect(target: PtyTarget, options?: Pick<PtyCreateOptions, 'timeoutMs' | 'signal'>, provider?: PtyProvider): Promise<PtySnapshot>;
  list(sessionId?: string, sandboxId?: string): PtySnapshot[];
  snapshot(target: PtyTarget): PtySnapshot;
  readOutput(target: PtyTarget, cursor?: PtyOutputCursor, maxBytes?: number): PtyOutputRead;
  /** Replay retained bytes and send every subsequent state or byte frame in order. */
  watch(target: PtyTarget, signal?: AbortSignal): AsyncGenerator<PtyFrame>;
  sendInput(target: PtyTarget, lease: PtyControlLease, data: Uint8Array, signal?: AbortSignal): Promise<void>;
  sendAgentInput(target: PtyTarget, data: Uint8Array, signal?: AbortSignal): Promise<void>;
  resizeAsAgent(target: PtyTarget, cols: number, rows: number, signal?: AbortSignal): Promise<PtySnapshot>;
  resize(target: PtyTarget, cols: number, rows: number, signal?: AbortSignal, lease?: PtyControlLease): Promise<PtySnapshot>;
  requestControl(target: PtyTarget, source: string): PtyControlLease;
  releaseUserControlToAgent(target: PtyTarget, lease: PtyControlLease): PtyControlLease;
  private issueLease;
  releaseControl(target: PtyTarget, lease: PtyControlLease): void;
  /** Revoke one peer's current lease without clearing a newer owner's lease. */
  revokeControl(target: PtyTarget, lease: PtyControlLease): boolean;
  revoke(sessionId: string, sandboxId?: string): void;
  disconnect(target: PtyTarget): Promise<PtySnapshot>;
  kill(target: PtyTarget, signal?: AbortSignal): Promise<boolean>;
  close(target: PtyTarget, signal?: AbortSignal): Promise<boolean>;
  /** Release Host resources while remote PTYs remain available until their sandbox ends. */
  dispose(): Promise<void>;
  private startConnection;
  private connected;
  private finishAfterCallerLeaves;
  private finished;
  private connectionFailure;
  private retire;
  private cleanupConnection;
  private stop;
  private closeEntry;
  private data;
  private changed;
  private retain;
  private notify;
  private snapshotEntry;
  private entry;
  has(target: PtyTarget): boolean;
  private assertRunning;
  private currentConnection;
  private assertConnection;
  private authorized;
  private matchesLease;
  private assertLease;
  private invalidateControl;
  private inputSignal;
  private connectionSignal;
  private operationSignal;
  private provider;
  private active;
}
/** The only sandbox metadata projected into Agent results. */
interface SandboxView {
  sandboxId: string;
  templateId: string;
  state: string;
  endAt: string;
}
/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
declare class SandboxRuntime extends Service {
  private readonly config;
  readonly panel: PanelState;
  readonly backgroundTasks: BackgroundTaskStore;
  private readonly sessions;
  /** Retain remote PTYs across panel refreshes and selection changes. */
  private readonly ptyPools;
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions;
  /** Serialize panel lifecycle actions per remote sandbox. */
  private readonly management;
  private readonly changing;
  private disposed;
  constructor(ctx: Context, config: () => ResolvedConfig);
  private forget;
  private disposePtyPools;
  private releaseSelection;
  private backgroundContext;
  private revalidate;
  /** Use the lease deadline for the first check and back off on failures or stale deadlines. */
  private publish;
  /** A late lookup cannot overwrite a newer selection or lifecycle change. */
  private refresh;
  private assertActive;
  /** Resolve credentials on every call so changing or clearing a key also invalidates cached handles. */
  private deployment;
  /** Commit the new selection only after the service confirms its public metadata. */
  private select;
  /** Clean up a partially initialized sandbox using an independent timeout after cancellation. */
  create(agent: Agent, template: string | undefined, signal: AbortSignal): Promise<SandboxView>;
  /** Return one bounded page of running and paused sandboxes. */
  list(signal: AbortSignal): Promise<SandboxView[]>;
  connect(agent: Agent, sandboxId: string, signal: AbortSignal): Promise<SandboxView>;
  /** A selection cannot migrate between endpoints, even if both services use the same sandbox ID. */
  private selection;
  private resolveSelection;
  selected(agent: Agent, signal: AbortSignal): Promise<Sandbox>;
  getInfo(sandboxId: string, signal: AbortSignal, expectedConnection?: string): Promise<SandboxView>;
  /** Retain safe expired metadata in the panel while dropping every live handle. */
  private expire;
  /** A lost lifecycle response gives no assurance about the remote resource. */
  private lifecycleFailure;
  pause(agent: Agent, signal: AbortSignal): Promise<boolean>;
  private changeState;
  resume(agent: Agent, signal: AbortSignal): Promise<SandboxView>;
  /** Retire old timer and query generations before writing, including in other sessions. */
  private beginChange;
  /** A connect rotates the data-plane handle. Both operations must re-read the server lease. */
  private updateLease;
  private renew;
  /** Forget every local selection referring to a deleted resource. */
  destroy(agent: Agent, signal: AbortSignal): Promise<boolean>;
  /** Perform a panel lifecycle action only against the exact session selection shown to the user. */
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, signal: AbortSignal, allowed: () => boolean): Promise<PanelResult>;
  commandSelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<{
    commands: CommandStore;
    sandbox: Sandbox;
  } | undefined>;
  /** Authorize PTY access against the exact running panel selection. */
  ptySelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<{
    pty: PtyRuntime;
    sandbox: Sandbox;
    check: () => boolean;
    signal: AbortSignal;
    redact: (error: unknown) => Error;
  } | undefined>;
  ptyForAgent(agent: Agent, signal: AbortSignal): Promise<{
    sessionId: string;
    sandboxId: string;
    selectionId: string;
    pty: PtyRuntime;
    check: () => boolean;
    redact: (error: unknown) => Error;
    signal: AbortSignal;
  }>;
  backgroundSelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<BackgroundContext | undefined>;
  selectionForBackground(agent: Agent, signal: AbortSignal): Promise<BackgroundContext>;
  startBackground(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal, callId: string, preview: string | undefined, options: StartBackgroundOptions): Promise<BackgroundTaskView>;
  listBackground(agent: Agent, signal: AbortSignal): Promise<BackgroundTaskView[]>;
  runBackgroundTool(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal, callId: string, preview: string | undefined, options: StartBackgroundOptions): Promise<BackgroundTaskView>;
  sendBackgroundInput(id: string, input: unknown, sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<PanelResult>;
  stopBackground(id: string, sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<PanelResult>;
  /** Bind file work to the exact SDK handle, connection and running selection. */
  fileSelection(sessionId: string, sandboxId: string, selectionId: string, signal: AbortSignal): Promise<{
    sandbox: Sandbox;
    check: () => void;
  } | undefined>;
  run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal, callId?: string, preview?: string): Promise<{
    exitCode: number;
    stdout: string;
    stderr: string;
    truncated: boolean;
  }>;
  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): Promise<void>;
}
/** Cordis plugin name shown in loader diagnostics. */
declare const name = "dsh-e2b-sandbox";
/** Host services used for settings, tools, credentials, and workspace access. */
declare const inject: string[];
/** Persistent E2B settings resolved by DSH. */
interface Config {
  /** Select one complete profile, including its credential reference. */
  provider: Volatile<string>;
  customApiUrl: Volatile<string>;
  customDomain: Volatile<string>;
  customTemplate: Volatile<string>;
  customTimeoutMs: Volatile<number>;
  customOnTimeout?: Volatile<'kill' | 'pause'>;
  customAutoResume?: Volatile<boolean>;
  customApiKeyRef: Volatile<string | undefined>;
  /** Selected API base URL. */
  apiUrl: Volatile<string>;
  /** Sandbox service domain used to resolve sandbox hosts. */
  domain: Volatile<string>;
  /** Template used when the Agent creates a sandbox. */
  template: Volatile<string>;
  /** Default sandbox timeout in milliseconds. */
  timeoutMs: Volatile<number>;
  /** Action taken when a sandbox reaches its timeout. */
  onTimeout?: Volatile<'kill' | 'pause'>;
  /** Resume a paused sandbox when a request reaches it. */
  autoResume?: Volatile<boolean>;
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
  customOnTimeout?: 'kill' | 'pause';
  customAutoResume?: boolean;
  customApiKeyRef?: string;
  apiUrl?: string;
  domain?: string;
  template?: string;
  timeoutMs?: number;
  onTimeout?: 'kill' | 'pause';
  autoResume?: boolean;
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
  /** Action taken when the sandbox reaches its lease timeout. */
  readonly onTimeout?: 'kill' | 'pause';
  /** Resume a paused sandbox on demand when supported by the service. */
  readonly autoResume?: boolean;
  /** Credential reference containing the API key. */
  readonly apiKeyRef: string;
  /** Omitted when this profile already has a saved reference. */
  readonly legacyApiKeyRef?: string;
}
/**
 * Install the Host runtime and Agent tools.
 * @param ctx - Cordis Host context.
 */
declare function apply(ctx: Context, config: Config): void;
/** Read a detached snapshot from all volatile DSH settings references. */
declare function readConfig(config: Config): ResolvedConfig;
/** Validate a current runtime config and normalize the API URL. */
declare function validateConfig(config: ResolvedConfig): ResolvedConfig;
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
export { Config, ResolvedConfig, SandboxRuntime, apply, inject, name, readConfig, validateConfig };
//# sourceMappingURL=index.d.ts.map