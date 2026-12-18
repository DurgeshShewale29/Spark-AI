import type { GenerativeModel } from "./ai";
import { parseJsonLoose, progressLine } from "./ai";
import {
  TOOL_ORCHESTRATOR_SYSTEM,
  TOOL_ORCHESTRATOR_SURGICAL_EXTRA,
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

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error("Generation stopped by user");
    err.name = "AbortError";
    throw err;
  }
}

/** Drop error entries that mention a patched path (post-patch verify semantics). */
export function dropErrorsForPath(errors: string[], path: string): string[] {
  const bare = path.replace(/^\//, "").toLowerCase();
  const full = path.toLowerCase();
  if (!bare) return errors;
  return errors.filter((e) => {
    const el = e.toLowerCase();
    return !el.includes(bare) && !el.includes(full);
  });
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
  /** Hard allow-list for apply_patch (surgical fix/debug). */
  allowedPaths?: string[];
  surgical?: boolean;
  /** Extra verify passes when runtime errors were provided (forces replan/patch before finish). */
  verifyRounds?: number;
  /** Phase 8 RAG snippets already ranked for this request */
  retrievedContext?: string;
  signal?: AbortSignal;
}): Promise<PipelineStreamResult> {
  const {
    model,
    userRequest,
    plot,
    currentFiles,
    runtimeErrors = [],
    maxSteps = 8,
    onProgress,
    allowedPaths,
    surgical = false,
    retrievedContext = "",
    signal,
  } = options;

  let verifyLeft =
    typeof options.verifyRounds === "number"
      ? options.verifyRounds
      : runtimeErrors.length > 0
        ? 2
        : 0;

  const ctx: ToolContext = {
    files: { ...currentFiles },
    plot: { ...plot },
    runtimeErrors: [...runtimeErrors],
    dirtyPaths: new Set(),
    allowedPaths:
      allowedPaths && allowedPaths.length > 0
        ? new Set(allowedPaths)
        : undefined,
  };

  onProgress(
    progressLine(
      "Orchestrator",
      `Tool loop starting (budget ${maxSteps} steps${surgical ? ", surgical" : ""})…`
    )
  );
  if (ctx.allowedPaths?.size) {
    onProgress(
      progressLine(
        "Orchestrator",
        `Allow-list: ${[...ctx.allowedPaths].slice(0, 12).join(", ")}`
      )
    );
  }

  const transcript: string[] = [];
  let finishSummary = "Applied surgical file updates.";
  let sawGetErrors = false;
  let sawUpdatePlot = false;

  for (let step = 1; step <= maxSteps; step++) {
    throwIfAborted(signal);

    const prompt = `${TOOL_ORCHESTRATOR_SYSTEM}
${surgical ? TOOL_ORCHESTRATOR_SURGICAL_EXTRA : ""}

Architecture plot:
${JSON.stringify(ctx.plot, null, 2)}

Known file paths (${Object.keys(ctx.files).length}):
${Object.keys(ctx.files).sort().slice(0, 80).join("\n")}

Dirty so far: ${[...ctx.dirtyPaths].join(", ") || "(none)"}
${
  ctx.allowedPaths?.size
    ? `ALLOWED PATHS (hard limit): ${[...ctx.allowedPaths].join(", ")}`
    : ""
}
${
  ctx.runtimeErrors.length
    ? `Active runtime/compile errors still attributed (${ctx.runtimeErrors.length}). Prefer get_runtime_errors early.${sawGetErrors ? "" : " You have NOT called get_runtime_errors yet."}`
    : runtimeErrors.length
      ? "Original errors were provided; attributed errors for patched paths were cleared after apply_patch. Call finish if done, or patch remaining issues."
      : ""
}

User request:
${userRequest}

${
  retrievedContext.trim()
    ? `RELEVANT CODE (retrieved; use search_code / read_file for more):\n${retrievedContext.trim().slice(0, 20000)}\n`
    : ""
}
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
      throwIfAborted(signal);
      call = normalizeToolCall(
        parseJsonLoose(res.response.text(), {
          action: "finish",
          summary: "Could not parse tool call — finishing.",
        })
      );
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") throw e;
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

    if (call.action === "get_runtime_errors") {
      sawGetErrors = true;
    }
    if (call.action === "update_plot") {
      sawUpdatePlot = true;
    }

    if (call.action === "finish") {
      // Verify gate: must inspect errors at least once when they were provided
      if (
        verifyLeft > 0 &&
        runtimeErrors.length > 0 &&
        !sawGetErrors
      ) {
        verifyLeft -= 1;
        onProgress(
          progressLine("Verify", "Blocked finish — call get_runtime_errors first…")
        );
        transcript.push(
          `STEP ${step}: finish blocked.\nRESULT:\nCall get_runtime_errors, then update_plot and/or apply_patch, then finish.`
        );
        continue;
      }

      // Verify gate: remaining attributed errors + no patches yet → force replan/patch
      if (
        verifyLeft > 0 &&
        ctx.runtimeErrors.length > 0 &&
        ctx.dirtyPaths.size === 0
      ) {
        verifyLeft -= 1;
        onProgress(
          progressLine(
            "Verify",
            `Replan/verify pass — ${ctx.runtimeErrors.length} error(s) still attributed, no patches yet…`
          )
        );
        transcript.push(
          `STEP ${step}: finish blocked by verify.\nRESULT:\nErrors remain. Call update_plot if the plan is wrong, apply_patch the failing files, then finish.`
        );
        continue;
      }

      // After patches cleared attributed errors (or patched the allow-listed files), allow finish
      finishSummary = call.summary || finishSummary;
      if (sawUpdatePlot) {
        onProgress(progressLine("Verify", "Plot was updated during repair."));
      }
      break;
    }

    const result = executeTool(ctx, call);

    // Live-enough verify: drop attributed errors for successfully patched paths
    if (call.action === "apply_patch" && call.path && result.startsWith("OK")) {
      const before = ctx.runtimeErrors.length;
      ctx.runtimeErrors = dropErrorsForPath(ctx.runtimeErrors, call.path);
      if (ctx.runtimeErrors.length < before) {
        onProgress(
          progressLine(
            "Verify",
            `Cleared ${before - ctx.runtimeErrors.length} attributed error(s) for ${call.path}`
          )
        );
      }
    }

    transcript.push(
      `STEP ${step}: ${call.action}${call.path ? ` ${call.path}` : ""}\nRESULT:\n${result.slice(0, 4000)}`
    );
  }

  throwIfAborted(signal);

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
  signal?: AbortSignal;
}): Promise<{ backendGeneratedCode: string; frontendGeneratedCode: string }> {
  const {
    runBackend,
    runFrontend,
    includeBackend,
    includeFrontend,
    onProgress,
    signal,
  } = options;

  throwIfAborted(signal);

  if (includeBackend && includeFrontend) {
    onProgress(
      progressLine("Multitask", "Running Backend + Frontend in parallel…")
    );
    // Phase 9: abort should stop waiting (providers get signal via wrapper)
    const work = Promise.all([runBackend(), runFrontend()]);
    const [backendGeneratedCode, frontendGeneratedCode] = signal
      ? await new Promise<[string, string]>((resolve, reject) => {
          const onAbort = () => {
            const err = new Error("Generation stopped by user");
            err.name = "AbortError";
            reject(err);
          };
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener("abort", onAbort, { once: true });
          work.then(
            (v) => {
              signal.removeEventListener("abort", onAbort);
              resolve(v);
            },
            (e) => {
              signal.removeEventListener("abort", onAbort);
              reject(e);
            }
          );
        })
      : await work;
    throwIfAborted(signal);
    onProgress(progressLine("Multitask", "Parallel specialists finished."));
    return { backendGeneratedCode, frontendGeneratedCode };
  }

  let backendGeneratedCode = "";
  let frontendGeneratedCode = "";
  if (includeBackend) backendGeneratedCode = await runBackend();
  throwIfAborted(signal);
  if (includeFrontend) frontendGeneratedCode = await runFrontend();
  return { backendGeneratedCode, frontendGeneratedCode };
}
