import type { GenerativeModel } from "./ai";
import { parseJsonLoose, progressLine } from "./ai";
import { PLANNER_SYSTEM } from "./prompts";
import { inferNeedsFromPrompt, looksUiOnly } from "./restraint";
import type { ArchitecturePlot, ProgressEmit, RouterResult } from "./types";

const EMPTY_PLOT: ArchitecturePlot = {
  title: "Untitled App",
  summary: "Fallback plot — implement a minimal MVP.",
  decisions: [
    {
      choice: "Keep scope tight",
      why: "Ship a coherent file tree that matches the chosen stack",
    },
  ],
  features: ["Core happy path"],
  dataModel: [],
  apiContracts: [],
  fileTree: [],
  uiSections: [],
  risks: ["Match stack conventions; avoid inventing unrelated services"],
  needsDatabase: false,
  needsApi: false,
  language: "typescript",
  stack: "nextjs-app-router",
  packageManager: "npm",
  runCommands: ["npm install", "npm run dev"],
  previewKind: "webcontainer",
};

/** Pure planner post-process — unit-tested without an LLM. */
export function normalizePlannerPlot(
  plot: Partial<ArchitecturePlot> | null | undefined,
  router: Pick<RouterResult, "scope">,
  latestUserMessage: string,
  projectProfile?: {
    language?: string;
    stack?: string;
    packageManager?: string;
    runCommands?: string[];
    previewKind?: string;
  } | null
): ArchitecturePlot {
  const inferred = inferNeedsFromPrompt(latestUserMessage);

  let dataModel = Array.isArray(plot?.dataModel) ? plot!.dataModel! : EMPTY_PLOT.dataModel;
  let apiContracts = Array.isArray(plot?.apiContracts)
    ? plot!.apiContracts!
    : EMPTY_PLOT.apiContracts;

  let needsDatabase =
    typeof plot?.needsDatabase === "boolean"
      ? plot.needsDatabase
      : inferred.needsDatabase || dataModel.length > 0;
  let needsApi =
    typeof plot?.needsApi === "boolean"
      ? plot.needsApi
      : inferred.needsApi || apiContracts.length > 0 || needsDatabase;

  // Hard restraint: clear invented API/DB when the ask is UI-only (any router scope)
  if (
    !inferred.needsDatabase &&
    !inferred.needsApi &&
    (router.scope === "frontend_only" || looksUiOnly(latestUserMessage))
  ) {
    needsDatabase = false;
    needsApi = false;
    dataModel = [];
    apiContracts = [];
  }
  if (!needsDatabase) dataModel = [];
  if (!needsApi) apiContracts = [];

  return {
    title: plot?.title || EMPTY_PLOT.title,
    summary: plot?.summary || EMPTY_PLOT.summary,
    decisions:
      Array.isArray(plot?.decisions) && plot!.decisions!.length
        ? plot!.decisions!
        : EMPTY_PLOT.decisions,
    features: Array.isArray(plot?.features) ? plot!.features! : EMPTY_PLOT.features,
    dataModel,
    apiContracts,
    fileTree: (Array.isArray(plot?.fileTree) ? plot!.fileTree! : EMPTY_PLOT.fileTree).filter(
      (f) =>
        needsDatabase ||
        (!/\/lib\/db\.ts$/i.test(f) && !/db\.ts$/i.test(f))
    ),
    uiSections: Array.isArray(plot?.uiSections) ? plot!.uiSections! : EMPTY_PLOT.uiSections,
    risks: Array.isArray(plot?.risks) ? plot!.risks! : EMPTY_PLOT.risks,
    needsDatabase,
    needsApi,
    language: plot?.language || projectProfile?.language || EMPTY_PLOT.language,
    stack: plot?.stack || projectProfile?.stack || EMPTY_PLOT.stack,
    packageManager:
      plot?.packageManager ||
      projectProfile?.packageManager ||
      EMPTY_PLOT.packageManager,
    runCommands:
      Array.isArray(plot?.runCommands) && plot!.runCommands!.length
        ? plot!.runCommands!
        : projectProfile?.runCommands || EMPTY_PLOT.runCommands,
    previewKind:
      plot?.previewKind ||
      (projectProfile?.previewKind as ArchitecturePlot["previewKind"]) ||
      EMPTY_PLOT.previewKind,
  };
}

export async function runPlannerAgent(options: {
  model: GenerativeModel;
  latestUserMessage: string;
  framework: string;
  isUpdateMode: boolean;
  router: RouterResult;
  conversationTranscript: string;
  onProgress: ProgressEmit;
  projectProfile?: {
    id: string;
    label: string;
    language: string;
    stack: string;
    packageManager: string;
    runCommands: string[];
    previewKind: string;
    webcontainer: boolean;
  } | null;
}): Promise<ArchitecturePlot> {
  const {
    model,
    latestUserMessage,
    framework,
    isUpdateMode,
    router,
    conversationTranscript,
    onProgress,
    projectProfile,
  } = options;

  onProgress(progressLine("Planner", "Plotting architecture…"));

  const profileHint = projectProfile
    ? `Resolved project profile:
- id: ${projectProfile.id}
- label: ${projectProfile.label}
- language: ${projectProfile.language}
- stack: ${projectProfile.stack}
- packageManager: ${projectProfile.packageManager}
- previewKind: ${projectProfile.previewKind}
- webcontainer: ${projectProfile.webcontainer}
- suggested runCommands: ${projectProfile.runCommands.join(" | ")}

Fill language/stack/packageManager/runCommands/previewKind to match this profile unless the user clearly wants something else.`
    : `Framework hint: ${framework}`;

  const pathHint = projectProfile?.webcontainer
    ? `For WebContainer JS stacks use root paths like /app/page.tsx or /src/App.tsx as appropriate.`
    : `This is NOT a WebContainer preview stack. Use idiomatic paths for ${projectProfile?.language || "the language"} (e.g. main.py, go.mod, Cargo.toml, src/main/java/...). Include a README with run steps.`;

  const prompt = `${PLANNER_SYSTEM}

${profileHint}
Update mode: ${isUpdateMode}
Router scope: ${router.scope}
Router rationale: ${router.rationale}

User request:
${latestUserMessage}

Recent conversation:
${conversationTranscript || "(none)"}

Produce the architecture plot as JSON with EXACTLY these keys:
{
  "title": string,
  "summary": string,
  "decisions": [{ "choice": string, "why": string }],
  "features": string[],
  "dataModel": [{ "name": string, "fields": string[] }],
  "apiContracts": [{ "method": string, "path": string, "purpose": string }],
  "fileTree": string[],
  "uiSections": string[],
  "risks": string[],
  "needsDatabase": boolean,
  "needsApi": boolean,
  "language": string,
  "stack": string,
  "packageManager": string,
  "runCommands": string[],
  "previewKind": "webcontainer" | "terminal_only" | "static" | "unsupported_preview"
}

RESTRAINT (critical):
- Default needsDatabase=false and needsApi=false for landing pages, counters, pure UI, static sites.
- Only set needsDatabase=true if the user asked for persistence/CRUD/storage.
- Only set needsApi=true if the user asked for API/backend/endpoints (or needsDatabase).
- If needsDatabase=false: dataModel MUST be [] and do NOT include /lib/db.ts in fileTree.
- If needsApi=false: apiContracts MUST be [] and do NOT invent /app/api routes.
- Prefer client state (useState) for demos unless API/DB was requested.
- If you propose DB/auth/major folders the user did not ask for, list that under risks as a proposal — do not silently expand scope.

Include 2–5 decisions.
${pathHint}
If frontend_only, still describe UI sections; keep apiContracts empty unless APIs already exist.
If backend_only, list apiContracts + dataModel; uiSections can be empty.
If previewKind is not webcontainer, do NOT invent Next.js App Router files.`;

  const res = await model.generateContent(prompt);
  const plot = parseJsonLoose<ArchitecturePlot>(res.response.text(), EMPTY_PLOT);
  const normalized = normalizePlannerPlot(plot, router, latestUserMessage, projectProfile);

  onProgress(
    progressLine(
      "Planner",
      `Plot: ${normalized.title} — ${normalized.summary}`
    )
  );
  onProgress(
    progressLine(
      "Restraint",
      `needsApi=${normalized.needsApi} · needsDatabase=${normalized.needsDatabase}`
    )
  );
  if (normalized.needsDatabase || normalized.needsApi) {
    onProgress(
      progressLine(
        "Restraint",
        `Proposal: include ${[
          normalized.needsApi ? "API routes" : null,
          normalized.needsDatabase ? "in-memory DB (/lib/db.ts)" : null,
        ]
          .filter(Boolean)
          .join(" + ")} because the ask implies persistence/API.`
      )
    );
  }
  onProgress(
    progressLine(
      "Planner",
      `Stack: ${normalized.language}/${normalized.stack} · preview=${normalized.previewKind}`
    )
  );
  for (const d of normalized.decisions.slice(0, 5)) {
    onProgress(progressLine("Planner", `Decision: ${d.choice} — ${d.why}`));
  }
  if (normalized.fileTree.length) {
    onProgress(
      progressLine(
        "Planner",
        `File tree (${normalized.fileTree.length}): ${normalized.fileTree.slice(0, 8).join(", ")}${normalized.fileTree.length > 8 ? "…" : ""}`
      )
    );
  }

  return normalized;
}
