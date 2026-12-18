export type AgentScope =
  | "conversation"
  | "frontend_only"
  | "backend_only"
  | "fullstack";

export type RouterResult = {
  scope: AgentScope;
  filesToModify: string[];
  rationale: string;
};

export type ArchitectureDecision = {
  choice: string;
  why: string;
};

export type DataModelEntity = {
  name: string;
  fields: string[];
};

export type ApiContract = {
  method: string;
  path: string;
  purpose: string;
};

export type PreviewKind =
  | "webcontainer"
  | "terminal_only"
  | "static"
  | "unsupported_preview";

export type ArchitecturePlot = {
  title: string;
  summary: string;
  decisions: ArchitectureDecision[];
  features: string[];
  dataModel: DataModelEntity[];
  apiContracts: ApiContract[];
  fileTree: string[];
  uiSections: string[];
  risks: string[];
  /** Phase 7 — restraint: only scaffold API/DB when true */
  needsDatabase?: boolean;
  needsApi?: boolean;
  /** Phase 6 — stack profile fields */
  language?: string;
  stack?: string;
  packageManager?: string;
  runCommands?: string[];
  previewKind?: PreviewKind;
};

export type ProgressEmit = (line: string) => void;

export type GenerateMode = "create" | "update" | "fix" | "debug";

/** Composer / IDE agent mode (Phase 3). Orthogonal to generateMode repair semantics. */
export type AgentMode =
  | "auto"
  | "plan"
  | "agent"
  | "multitask"
  | "debug"
  | "ask";

export type { DebugFinding, FindingSeverity } from "./debugFindings";

export type PipelineInput = {
  apiKey: string;
  framework: string;
  isUpdateMode: boolean;
  generateMode?: GenerateMode;
  /** Phase 3: plan | agent | multitask | debug | ask */
  agentMode?: AgentMode;
  /** Accept & build: reuse a prior Plan-mode plot */
  seedPlot?: ArchitecturePlot | null;
  /** Phase 4 orchestrator step budget */
  maxToolSteps?: number;
  /** Phase 6 resolved project profile (serialized) */
  projectProfile?: {
    id: string;
    label: string;
    language: string;
    stack: string;
    packageManager: string;
    runCommands: string[];
    previewKind: PreviewKind;
    webcontainer: boolean;
  } | null;
  runtimeErrors?: string[];
  /** Phase 2 debug: structured or parsed review findings */
  debugFindings?: import("./debugFindings").DebugFinding[];
  reviewText?: string;
  latestUserMessage: string;
  conversationTranscript: string;
  systemPromptBase: string;
  finalPromptText: string;
  currentFiles: Record<string, string> | null | undefined;
  /** Phase 8 — ranked code snippets for orchestrator / Ask fallback */
  retrievedContext?: string;
  attachedImages?: string[];
  onProgress: ProgressEmit;
  /** Client Stop — aborts provider requests (Gemini/Groq signal) and abandons in-flight waits */
  signal?: AbortSignal;
};

export type ChunkLike = { text: () => string };

export type PipelineStreamResult = {
  stream: AsyncIterable<ChunkLike>;
};
