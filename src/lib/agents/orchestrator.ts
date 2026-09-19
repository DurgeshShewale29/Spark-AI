import type { GenerativeModel } from "./ai";
import { parseJsonLoose, progressLine } from "./ai";
import {
  TOOL_ORCHESTRATOR_SYSTEM,
  dirtyFilesToXml,
  executeTool,
  normalizeToolCall,
  type ToolContext,
} from "./tools";
import type {
  ArchitecturePlot,
  ChunkLike,
  PipelineStreamResult,
  ProgressEmit,
} from "./types";

function textStream(text: string): PipelineStreamResult {
  async function* gen(): AsyncGenerator<ChunkLike> {
    yield { text: () => text };
  }
  return { stream: gen() };
}

/**
 * Tool loop over the in-memory file map. Emits progress, then a final stream
 * of visible summary + FILE_START for dirty files (WebContainer-compatible).
 */
export async function runToolOrchestrator(options: {
  model: GenerativeModel;
  userRequest: string;
  plot: ArchitecturePlot;
  currentFiles: Record<string, string>;
  runtimeErrors?: string[];
  maxSteps?: number;
  onProgress: ProgressEmit;
}): Promise<PipelineStreamResult> {
  const {
    model,
    userRequest,
    plot,
    currentFiles,
    runtimeErrors = [],
    maxSteps = 8,
    onProgress,
  } = options;

  const ctx: ToolContext = {
    files: { ...currentFiles },
    plot: { ...plot },
    runtimeErrors,
    dirtyPaths: new Set(),
  };

  onProgress(
    progressLine(
      "Orchestrator",
      `Tool loop starting (budget ${maxSteps} steps)…`
    )
  );

  const transcript: string[] = [];
  let finishSummary = "Applied surgical file updates.";

  for (let step = 1; step <= maxSteps; step++) {
    const prompt = `${TOOL_ORCHESTRATOR_SYSTEM}

Architecture plot:
${JSON.stringify(ctx.plot, null, 2)}

Known file paths (${Object.keys(ctx.files).length}):
${Object.keys(ctx.files).sort().slice(0, 80).join("\n")}

Dirty so far: ${[...ctx.dirtyPaths].join(", ") || "(none)"}

User request:
${userRequest}

Tool transcript:
${transcript.join("\n") || "(none yet)"}

Return the next JSON tool call.`;

    onProgress(progressLine("Orchestrator", `Step ${step}/${maxSteps}…`));

    let call = normalizeToolCall({
      action: "finish",
      summary: "Could not parse tool call — finishing.",
    });
    try {
      const res = await model.generateContent(prompt);
      call = normalizeToolCall(
        parseJsonLoose(res.response.text(), {
          action: "finish",
          summary: "Could not parse tool call — finishing.",
        })
      );
    } catch {
      call = normalizeToolCall({
        action: "finish",
        summary: "Tool call failed — finishing.",
      });
    }

    onProgress(
      progressLine(
        "Tool",
        `${call.action}${call.path ? ` ${call.path}` : ""}${
          call.summary ? ` — ${call.summary.slice(0, 80)}` : ""
        }`
      )
    );

    if (call.action === "finish") {
      finishSummary = call.summary || finishSummary;
      break;
    }

    const result = executeTool(ctx, call);
    transcript.push(
      `STEP ${step}: ${call.action}${call.path ? ` ${call.path}` : ""}\nRESULT:\n${result.slice(0, 4000)}`
    );
  }

  const xml = dirtyFilesToXml(ctx);
  onProgress(
    progressLine(
      "Orchestrator",
      xml
        ? `Done — ${ctx.dirtyPaths.size} file(s) patched.`
        : "Done — no file changes."
    )
  );

  const visible = `${finishSummary}

Plot: **${ctx.plot.title}** — ${ctx.plot.summary}
`;

  return textStream(xml ? `${visible}\n${xml}` : visible);
}

/** Parallel backend + frontend specialists for Multitask mode. */
export async function runParallelSpecialists(options: {
  runBackend: () => Promise<string>;
  runFrontend: () => Promise<string>;
  includeBackend: boolean;
  includeFrontend: boolean;
  onProgress: ProgressEmit;
}): Promise<{ backendGeneratedCode: string; frontendGeneratedCode: string }> {
  const {
    runBackend,
    runFrontend,
    includeBackend,
    includeFrontend,
    onProgress,
  } = options;

  if (includeBackend && includeFrontend) {
    onProgress(
      progressLine("Multitask", "Running Backend + Frontend in parallel…")
    );
    const [backendGeneratedCode, frontendGeneratedCode] = await Promise.all([
      runBackend(),
      runFrontend(),
    ]);
    onProgress(progressLine("Multitask", "Parallel specialists finished."));
    return { backendGeneratedCode, frontendGeneratedCode };
  }

  let backendGeneratedCode = "";
  let frontendGeneratedCode = "";
  if (includeBackend) backendGeneratedCode = await runBackend();
  if (includeFrontend) frontendGeneratedCode = await runFrontend();
  return { backendGeneratedCode, frontendGeneratedCode };
}
