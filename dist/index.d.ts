import { CredentialProvider } from "@deepseek-ai/dsh-credentials";
import { Context, Service, Volatile } from "@deepseek-ai/cordis";
import { ToolsService } from "@deepseek-ai/dsh-tools";
import z from "@deepseek-ai/schemastery";
import { FileSystem } from "@deepseek-ai/dsh-fs";
import { WorkingDirectoryService } from "@deepseek-ai/dsh-working-directory";
import { Agent } from "@deepseek-ai/dsh-agent";
import { CommandExitError, Sandbox } from "e2b";
/** The complete wire shape for one authorized session. */
interface PanelSandbox {
  readonly sandboxId: string;
  readonly templateId: string;
  readonly state: string;
  readonly endAt: string;
  readonly provider: string;
  readonly region?: string;
}
interface PanelActivity {
  readonly id: string;
  readonly tool: string;
  readonly sandboxId?: string;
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
  start(id: string, call: Pick<PanelActivity, 'id' | 'tool' | 'sandboxId'>): (status: Exclude<PanelActivity["status"], "running">, outcome?: PanelActivity["outcome"]) => void;
  clear(id: string): void;
  dispose(): void;
  private clearResult;
  private session;
  private changed;
  private release;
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
  private readonly sessions;
  /** Keep the disposal guard only while callers still hold this Session. */
  private readonly disposedSessions;
  private disposed;
  constructor(ctx: Context, config: () => ResolvedConfig);
  private forget;
  private revalidate;
  /** Check the service once at expiry. Stale replies cannot replace a newer selection. */
  private publish;
  /** Refresh only sessions selecting this deployment and sandbox. */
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
  selected(agent: Agent, signal: AbortSignal): Promise<Sandbox>;
  getInfo(sandboxId: string, signal: AbortSignal, expectedConnection?: string): Promise<SandboxView>;
  /** A lost lifecycle response gives no assurance about the remote resource. */
  private lifecycleFailure;
  pause(agent: Agent, signal: AbortSignal): Promise<boolean>;
  /** Connecting a paused sandbox refreshes its data-plane credentials. */
  resume(agent: Agent, signal: AbortSignal): Promise<SandboxView>;
  /** Forget every local selection referring to a deleted resource. */
  destroy(agent: Agent, signal: AbortSignal): Promise<boolean>;
  /** The SDK throws on non-zero process exits. Preserve exit status and both output streams. */
  run(agent: Agent, command: string, cwd: string | undefined, signal: AbortSignal): Promise<import("e2b").CommandResult | CommandExitError>;
  /** Remote resources remain available for explicit reuse until destroyed or timed out. */
  dispose(): void;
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
  customApiKeyRef: Volatile<string>;
  /** Selected API base URL. */
  apiUrl: Volatile<string>;
  /** Sandbox service domain used to resolve sandbox hosts. */
  domain: Volatile<string>;
  /** Template used when the Agent creates a sandbox. */
  template: Volatile<string>;
  /** Default sandbox timeout in milliseconds. */
  timeoutMs: Volatile<number>;
  /** Name of the DSH credential reference holding the API key. */
  apiKeyRef: Volatile<string>;
}
/** Plain JSON input accepted by the Loader before volatile references are made. */
interface ConfigInput {
  provider?: string;
  customApiUrl?: string;
  customDomain?: string;
  customTemplate?: string;
  customTimeoutMs?: number;
  customApiKeyRef?: string;
  apiUrl?: string;
  domain?: string;
  template?: string;
  timeoutMs?: number;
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
  /** Credential reference containing the API key. */
  readonly apiKeyRef: string;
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