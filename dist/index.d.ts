import { Context, Service, Volatile } from "@deepseek-ai/cordis";
import { CredentialProvider } from "@deepseek-ai/dsh-credentials";
import { ToolsService } from "@deepseek-ai/dsh-tools";
import { RemoteResult } from "@deepseek-ai/dsh-typert-protocol";
import { FileSystem } from "@deepseek-ai/dsh-fs";
import { WorkingDirectoryService } from "@deepseek-ai/dsh-working-directory";
import { Agent } from "@deepseek-ai/dsh-agent";
import { CommandExitError, Sandbox } from "e2b";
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
interface PanelRemote {
  watch(sessionId: string, signal: AbortSignal): AsyncIterable<PanelSnapshot>;
  manage(sessionId: string, sandboxId: string, selectionId: string, action: PanelAction, timeoutMs: number, signal: AbortSignal): Promise<RemoteResult<PanelResult>>;
}
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    e2bSandboxPanel: PanelRemote;
  }
}
/** The only sandbox metadata projected into Agent results. */
interface SandboxView {
  sandboxId: string;
  templateId: string;
  state: string;
  endAt: string;
}
//#region src/charts.d.ts
/**
 * Chart types
 */
declare enum ChartType {
  LINE = "line",
  SCATTER = "scatter",
  BAR = "bar",
  PIE = "pie",
  BOX_AND_WHISKER = "box_and_whisker",
  SUPERCHART = "superchart",
  UNKNOWN = "unknown"
}
/**
 * Ax scale types
 */
declare enum ScaleType {
  LINEAR = "linear",
  DATETIME = "datetime",
  CATEGORICAL = "categorical",
  LOG = "log",
  SYMLOG = "symlog",
  LOGIT = "logit",
  FUNCTION = "function",
  FUNCTIONLOG = "functionlog",
  ASINH = "asinh"
}
/**
 * Represents a chart.
 */
type Chart = {
  type: ChartType;
  title: string;
  elements: any[];
};
type Chart2D = Chart & {
  x_label?: string;
  y_label?: string;
  x_unit?: string;
  y_unit?: string;
};
type PointData = {
  label: string;
  points: [number | string, number | string][];
};
type PointChart = Chart2D & {
  x_ticks: (number | string)[];
  x_scale: ScaleType;
  x_tick_labels: string[];
  y_ticks: (number | string)[];
  y_scale: ScaleType;
  y_tick_labels: string[];
  elements: PointData[];
};
type LineChart = PointChart & {
  type: ChartType.LINE;
};
type ScatterChart = PointChart & {
  type: ChartType.SCATTER;
};
type BarData = {
  label: string;
  value: string;
  group: string;
};
type BarChart = Chart2D & {
  type: ChartType.BAR;
  elements: BarData[];
};
type PieData = {
  label: string;
  angle: number;
  radius: number;
};
type PieChart = Chart & {
  type: ChartType.PIE;
  elements: PieData[];
};
type BoxAndWhiskerData = {
  label: string;
  min: number;
  first_quartile: number;
  median: number;
  third_quartile: number;
  max: number;
  outliers: number[];
};
type BoxAndWhiskerChart = Chart2D & {
  type: ChartType.BOX_AND_WHISKER;
  elements: BoxAndWhiskerData[];
};
type SuperChart = Chart & {
  type: ChartType.SUPERCHART;
  elements: Chart[];
};
type ChartTypes = LineChart | ScatterChart | BarChart | PieChart | BoxAndWhiskerChart | SuperChart;
//#endregion
//#region src/messaging.d.ts
/**
 * Represents an output message from the sandbox code execution.
 */
declare class OutputMessage {
  /**
   * The output line.
   */
  readonly line: string;
  /**
   * Unix epoch in nanoseconds.
   */
  readonly timestamp: number;
  /**
   * Whether the output is an error.
   */
  readonly error: boolean;
  constructor(
  /**
   * The output line.
   */
  line: string,
  /**
   * Unix epoch in nanoseconds.
   */
  timestamp: number,
  /**
   * Whether the output is an error.
   */
  error: boolean);
  toString(): string;
}
/**
 * Represents an error that occurred during the execution of a cell.
 * The error contains the name of the error, the value of the error, and the traceback.
 */
declare class ExecutionError {
  /**
   * Name of the error.
   **/
  name: string;
  /**
   * Value of the error.
   **/
  value: string;
  /**
   * The raw traceback of the error.
   **/
  traceback: string;
  constructor(
  /**
   * Name of the error.
   **/
  name: string,
  /**
   * Value of the error.
   **/
  value: string,
  /**
   * The raw traceback of the error.
   **/
  traceback: string);
}
/**
 * Represents a MIME type.
 */
type MIMEType = string;
type E2BData = {
  data: Record<string, unknown>;
  chart: ChartTypes;
};
/**
 * Dictionary that maps MIME types to their corresponding representations of the data.
 */
type RawData = {
  [key: MIMEType]: string;
} & E2BData;
/**
 * Represents the data to be displayed as a result of executing a cell in a Jupyter notebook.
 * The result is similar to the structure returned by ipython kernel: https://ipython.readthedocs.io/en/stable/development/execution.html#execution-semantics
 *
 *
 * The result can contain multiple types of data, such as text, images, plots, etc. Each type of data is represented
 * as a string, and the result can contain multiple types of data. The display calls don't have to have text representation,
 * for the actual result the representation is always present for the result, the other representations are always optional.
 */
declare class Result {
  readonly isMainResult: boolean;
  /**
   * Text representation of the result.
   */
  readonly text?: string;
  /**
   * HTML representation of the data.
   */
  readonly html?: string;
  /**
   * Markdown representation of the data.
   */
  readonly markdown?: string;
  /**
   * SVG representation of the data.
   */
  readonly svg?: string;
  /**
   * PNG representation of the data.
   */
  readonly png?: string;
  /**
   * JPEG representation of the data.
   */
  readonly jpeg?: string;
  /**
   * PDF representation of the data.
   */
  readonly pdf?: string;
  /**
   * LaTeX representation of the data.
   */
  readonly latex?: string;
  /**
   * JSON representation of the data.
   */
  readonly json?: string;
  /**
   * JavaScript representation of the data.
   */
  readonly javascript?: string;
  /**
   * Contains the data from DataFrame.
   */
  readonly data?: Record<string, unknown>;
  /**
   * Contains the chart data.
   */
  readonly chart?: ChartTypes;
  /**
   * Extra data that can be included. Not part of the standard types.
   */
  readonly extra?: any;
  readonly raw: RawData;
  constructor(rawData: RawData, isMainResult: boolean);
  /**
   * Returns all the formats available for the result.
   *
   * @returns Array of strings representing the formats available for the result.
   */
  formats(): string[];
  /**
   * Returns the serializable representation of the result.
   */
  toJSON(): {
    extra?: any;
    text: string | undefined;
    html: string | undefined;
    markdown: string | undefined;
    svg: string | undefined;
    png: string | undefined;
    jpeg: string | undefined;
    pdf: string | undefined;
    latex: string | undefined;
    json: string | undefined;
    javascript: string | undefined;
  };
}
/**
 * Data printed to stdout and stderr during execution, usually by print statements, logs, warnings, subprocesses, etc.
 */
type Logs = {
  /**
   * List of strings printed to stdout by prints, subprocesses, etc.
   */
  stdout: string[];
  /**
   * List of strings printed to stderr by prints, subprocesses, etc.
   */
  stderr: string[];
};
/**
 * Represents the result of a cell execution.
 */
declare class Execution {
  /**
   * List of result of the cell (interactively interpreted last line), display calls (e.g. matplotlib plots).
   */
  results: Result[];
  /**
   * Logs printed to stdout and stderr during execution.
   */
  logs: Logs;
  /**
   * An Error object if an error occurred, null otherwise.
   */
  error?: ExecutionError | undefined;
  /**
   * Execution count of the cell.
   */
  executionCount?: number | undefined;
  constructor(
  /**
   * List of result of the cell (interactively interpreted last line), display calls (e.g. matplotlib plots).
   */
  results?: Result[],
  /**
   * Logs printed to stdout and stderr during execution.
   */
  logs?: Logs,
  /**
   * An Error object if an error occurred, null otherwise.
   */
  error?: ExecutionError | undefined,
  /**
   * Execution count of the cell.
   */
  executionCount?: number | undefined);
  /**
   * Returns the text representation of the main result of the cell.
   */
  get text(): string | undefined;
  /**
   * Returns the serializable representation of the execution result.
   */
  toJSON(): {
    results: Result[];
    logs: Logs;
    error: ExecutionError | undefined;
  };
}
//#endregion
//#region src/sandbox.d.ts
/**
 * Represents a context for code execution.
 */
type Context$1 = {
  /**
   * The ID of the context.
   */
  id: string;
  /**
   * The language of the context.
   */
  language: string;
  /**
   * The working directory of the context.
   */
  cwd: string;
};
/**
 * Supported language for code execution.
 */
type RunCodeLanguage = 'python' | 'javascript' | 'typescript' | 'r' | 'java' | 'bash' | (string & {});
/**
 * Options for running code.
 */
interface RunCodeOpts {
  /**
   * Callback for handling stdout messages.
   */
  onStdout?: (output: OutputMessage) => Promise<any> | any;
  /**
   * Callback for handling stderr messages.
   */
  onStderr?: (output: OutputMessage) => Promise<any> | any;
  /**
   * Callback for handling the final execution result.
   */
  onResult?: (data: Result) => Promise<any> | any;
  /**
   * Callback for handling the `ExecutionError` object.
   */
  onError?: (error: ExecutionError) => Promise<any> | any;
  /**
   * Custom environment variables for code execution.
   *
   * @default {}
   */
  envs?: Record<string, string>;
  /**
   * Timeout for the code execution in **milliseconds**.
   *
   * @default 60_000 // 60 seconds
   */
  timeoutMs?: number;
  /**
   * Timeout for the request in **milliseconds**.
   *
   * @default 30_000 // 30 seconds
   */
  requestTimeoutMs?: number;
}
/**
 * Options for creating a code context.
 */
interface CreateCodeContextOpts {
  /**
   * Working directory for the context.
   *
   * @default /home/user
   */
  cwd?: string;
  /**
   * Language for the context.
   *
   * @default python
   */
  language?: RunCodeLanguage;
  /**
   * Timeout for the request in **milliseconds**.
   *
   * @default 30_000 // 30 seconds
   */
  requestTimeoutMs?: number;
}
/**
 * E2B cloud sandbox is a secure and isolated cloud environment.
 *
 * The sandbox allows you to:
 * - Access Linux OS
 * - Create, list, and delete files and directories
 * - Run commands
 * - Run isolated code
 * - Access the internet
 *
 * Check docs [here](https://e2b.dev/docs).
 *
 * Use {@link Sandbox.create} to create a new sandbox.
 *
 * @example
 * ```ts
 * import { Sandbox } from '@e2b/code-interpreter'
 *
 * const sandbox = await Sandbox.create()
 * ```
 */
declare class Sandbox$2 extends Sandbox {
  protected static readonly defaultTemplate: string;
  protected get jupyterUrl(): string;
  private getJupyterRequestUrl;
  private get includeDiagnostics();
  /**
   * Run the code for the specified language.
   *
   * Specify the `language` or `context` option to run the code as a different language or in a different `Context`.
   * If no language is specified, Python is used.
   *
   * You can reference previously defined variables, imports, and functions in the code.
   *
   * @param code code to execute.
   * @param opts options for executing the code.
   *
   * @returns `Execution` result object.
   */
  runCode(code: string, opts?: RunCodeOpts & {
    /**
     * Language to use for code execution.
     *
     * If not defined, the default Python context is used.
     */
    language?: RunCodeLanguage;
  }): Promise<Execution>;
  /**
   * Runs the code in the specified context, if not specified, the default context is used.
   *
   * Specify the `language` or `context` option to run the code as a different language or in a different `Context`.
   *
   * You can reference previously defined variables, imports, and functions in the code.
   *
   * @param code code to execute.
   * @param opts options for executing the code
   *
   * @returns `Execution` result object
   */
  runCode(code: string, opts?: RunCodeOpts & {
    /**
     * Context to run the code in.
     */
    context?: Context$1;
  }): Promise<Execution>;
  /**
   * Creates a new context to run code in.
   *
   * @param opts options for creating the context.
   *
   * @returns context object.
   */
  createCodeContext(opts?: CreateCodeContextOpts): Promise<Context$1>;
  /**
   * Removes a context.
   *
   * @param context context to remove.
   *
   * @returns void.
   */
  removeCodeContext(context: Context$1 | string): Promise<void>;
  /**
   * List all contexts.
   *
   * @returns list of contexts.
   */
  listCodeContexts(): Promise<Context$1[]>;
  /**
   * Restart a context.
   *
   * @param context context to restart.
   *
   * @returns void.
   */
  restartCodeContext(context: Context$1 | string): Promise<void>;
  /**
   * Returns the error to throw for a failed request. If the connection was
   * closed because the sandbox was killed mid-request, returns a descriptive
   * `TimeoutError`. Otherwise falls back to formatting request timeouts and
   * re-throwing the original error.
   */
  private handleRequestError;
}
interface CodeTarget {
  sandboxId: string;
  selectionId: string;
}
/** Host-only connection and currency checks, never serialized onto the wire. */
interface CodeAccess extends CodeTarget {
  sessionId: string;
  connection: string;
  templateId: string;
  sandbox: Sandbox;
  connect(): Promise<Sandbox$2>;
  assert(): Promise<void>;
  redact(error: unknown): Error;
}
/** Keep selection per DSH Session. Authorization is provided by the active Host credential. */
declare class SandboxRuntime extends Service {
  private readonly config;
  readonly panel: PanelState;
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
  /** Reuse selection authorization without exposing credentials to the code service. */
  authorizeCode(sessionId: string, signal: AbortSignal, target?: CodeTarget): Promise<CodeAccess>;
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