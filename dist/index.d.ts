import { Context, Service, Volatile } from "@deepseek-ai/cordis";
import { CredentialProvider } from "@deepseek-ai/dsh-credentials";
import { ToolsService } from "@deepseek-ai/dsh-tools";
import { RemoteResult } from "@deepseek-ai/dsh-typert-protocol";
import { FileSystem } from "@deepseek-ai/dsh-fs";
import { WorkingDirectoryService } from "@deepseek-ai/dsh-working-directory";
import { Agent } from "@deepseek-ai/dsh-agent";
import { Sandbox } from "e2b";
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
  customApiKeyRef?: string;
  apiUrl?: string;
  domain?: string;
  template?: string;
  timeoutMs?: number;
  timeoutAction?: 'kill' | 'pause';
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
  /** Action applied when a newly created sandbox reaches its timeout. */
  readonly timeoutAction?: 'kill' | 'pause';
  /** Resume a paused sandbox on incoming requests when supported by the service. */
  readonly autoResume?: boolean;
  /** Credential reference containing the API key. */
  readonly apiKeyRef: string;
  /** Omitted when this profile already has a saved reference. */
  readonly legacyApiKeyRef?: string;
}
/** Read a detached snapshot from all volatile DSH settings references. */
declare function readConfig(config: Config): ResolvedConfig;
/** Validate a current runtime config and normalize the API URL. */
declare function validateConfig(config: ResolvedConfig): ResolvedConfig;
interface CommandChunk {
  /** First output callback represented by this retained chunk. */
  readonly sequence: number;
  /** Last output callback represented by this retained chunk. */
  readonly lastSequence: number;
  readonly stream: 'stdout' | 'stderr';
  readonly text: string;
}
type CommandStatus = 'running' | 'stopping' | 'done' | 'failed' | 'canceled';
/** Session-authorized view of one bounded command history. */
interface CommandSnapshot {
  readonly sessionId: string;
  readonly sandboxId: string;
  readonly selectionId: string;
  readonly commandId: string;
  readonly status: CommandStatus;
  readonly startedAt: number;
  readonly endedAt?: number;
  readonly exitCode?: number;
  readonly firstSequence: number;
  readonly nextSequence: number;
  readonly chunks: readonly CommandChunk[];
  readonly historyTruncated: boolean;
}
interface CommandTarget {
  readonly sessionId: string;
  readonly sandboxId: string;
  readonly selectionId: string;
  readonly commandId: string;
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
interface PanelCommandRef {
  readonly commandId: string;
  readonly status: CommandStatus;
  readonly startedAt: number;
  readonly endedAt?: number;
  readonly exitCode?: number;
  readonly historyTruncated: boolean;
}
interface PanelSnapshot {
  readonly version: number;
  readonly sessionId: string;
  readonly sandbox: PanelSandbox | null;
  readonly activities: readonly PanelActivity[];
  readonly commands: readonly PanelCommandRef[];
}
/** Stores public metadata separately from the runtime's authorized handles. */
declare class PanelState {
  private readonly sessions;
  private revision;
  private commandSnapshots;
  setCommandSnapshotProvider(provider: (id: string, selectionId?: string) => readonly PanelCommandRef[]): void;
  snapshot(sessionId: string): PanelSnapshot;
  subscribe(id: string, listener: () => void): () => void;
  select(id: string, sandbox: PanelSandbox | null): void;
  /** Keep all concurrent calls, and only the most recent short-lived result. */
  start(id: string, call: Pick<PanelActivity, 'id' | 'tool' | 'sandboxId' | 'commandPreview'>): (status: Exclude<PanelActivity["status"], "running">, outcome?: PanelActivity["outcome"]) => void;
  clear(id: string): void;
  refresh(id: string): void;
  dispose(): void;
  private clearResult;
  private session;
  private changed;
  private release;
}
type PanelAction = 'pause' | 'resume' | 'renew' | 'destroy';
type PanelResult = 'ok' | 'stale' | 'failed' | 'busy' | 'denied' | 'rejected' | 'offline';
type CommandStopResult = 'ok' | 'pending' | 'finished' | 'stale' | 'failed';
interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>;
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
  watchCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal): AsyncIterable<CommandSnapshot>;
  stopCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal): Promise<RemoteResult<CommandStopResult>>;
}
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxPanel: PanelRemote;
  }
}
/** Keeps a recent, ordered output window. Slow or disconnected readers never buffer frames. */
declare class CommandOutputStore {
  private readonly entries;
  private changeListener;
  onChange(listener: (sessionId: string) => void): void;
  begin(target: CommandTarget): CommandSnapshot;
  append(target: CommandTarget, stream: CommandChunk['stream'], text: string): void;
  status(target: CommandTarget, status: CommandStatus, exitCode?: number): void;
  snapshot(target: CommandTarget): CommandSnapshot | undefined;
  list(sessionId: string, selectionId?: string): CommandSnapshot[];
  summaries(sessionId: string, selectionId?: string): {
    commandId: string;
    status: CommandStatus;
    startedAt: number;
    endedAt: number | undefined;
    exitCode: number | undefined;
    historyTruncated: boolean;
  }[];
  summary(sessionId: string, selectionId: string, commandId: string): {
    status: CommandStatus;
    historyTruncated: boolean;
  } | undefined;
  watch(target: CommandTarget, signal: AbortSignal): AsyncGenerator<CommandSnapshot>;
  clearSession(sessionId: string): void;
  clearOtherSelections(sessionId: string, selectionId: string): void;
  private removeCompleted;
  private removeOldestCompleted;
  private count;
  private addChars;
  private trimStream;
  private dropChunk;
  private delete;
  private remove;
  private changed;
  private notify;
  private snapshotEntry;
  private key;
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
  readonly commandOutput: CommandOutputStore;
  private readonly commands;
  private readonly selections;
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions;
  private readonly lifecycle;
  private disposed;
  constructor(ctx: Context, config: () => ResolvedConfig);
  private revalidate;
  private assertActive;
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
  /** Run one independently stoppable process and publish bounded output while it runs. */
  run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal, commandId?: string): Promise<{
    exitCode: number;
    stdout: string;
    stderr: string;
    truncated: boolean;
  }>;
  stopCommand(sessionId: string, sandboxId: string, selectionId: string, commandId: string, signal: AbortSignal, allowed: () => boolean): Promise<'ok' | 'pending' | 'finished' | 'stale' | 'failed'>;
  watchCommand(target: CommandTarget, signal: AbortSignal, allowed: () => boolean): AsyncIterable<CommandSnapshot>;
  isTargetSelected(target: CommandTarget): boolean;
  private stopSessionCommands;
  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void;
}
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
export { Config, type ResolvedConfig, SandboxRuntime, apply, inject, name, readConfig, validateConfig };
//# sourceMappingURL=index.d.ts.map