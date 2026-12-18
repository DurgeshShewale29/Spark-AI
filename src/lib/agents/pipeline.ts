import { UniversalAIWrapper, progressLine } from "./ai";
import {
  extractDesignFromImages,
  formatDesignExtraction,
  keySupportsVision,
  visionDegradeNotice,
} from "./vision";
import { runRouterAgent } from "./router";
import { runPlannerAgent } from "./planner";
import { runBackendAgent } from "./backend";
import { runFrontendAgent } from "./frontend";
import { runReviewerAgent } from "./reviewer";
import { runStackImplementer } from "./stackImplementer";
import { plotIsWebContainer } from "./stackPaths";
import { runChatAgent } from "./chat";
import {
  debugChecklistInstructions,
  formatFindingsForPrompt,
  normalizeFindings,
  parseReviewText,
  type DebugFinding,
} from "./debugFindings";
import {
  inferAllowedPaths,
  inferAllowedPathsFromText,
  inferRepairScope,
} from "./repairScope";
import {
  runParallelSpecialists,
  runToolOrchestrator,
  throwIfAborted,
} from "./orchestrator";
import { formatPlotMarkdown } from "./plotFormat";
import { ASK_SYSTEM } from "./prompts";
import { buildThinkingBlock } from "./thinking";
import { inferAutoAgentMode } from "@/lib/projectProfile";
import {
  retrieveCodeContext,
  summarizeRetrieval,
} from "@/lib/codebaseRag";
import {
  getCachedPlot,
  plotCacheKey,
  setCachedPlot,
} from "./plotCache";
import { shouldSkipReviewer } from "./reviewerGate";
import type {
  AgentMode,
  ArchitecturePlot,
  ChunkLike,
  PipelineInput,
  PipelineStreamResult,
} from "./types";

function textStream(text: string): PipelineStreamResult {
  async function* gen(): AsyncGenerator<ChunkLike> {
    yield { text: () => text };
  }
  return { stream: gen() };
}

function resolveAgentMode(
  agentMode: AgentMode | undefined,
  generateMode: string,
  latestUserMessage: string,
  isUpdateMode: boolean,
  hasFiles: boolean
): AgentMode {
  if (generateMode === "debug") return "debug";
  if (generateMode === "fix") return "agent";
  const mode = agentMode || "auto";
  if (mode !== "auto") return mode;
  // Auto must actually route — not always fall through to the build graph.
  return inferAutoAgentMode(latestUserMessage, { isUpdateMode, hasFiles });
}

/**
 * Spark multi-agent pipeline:
 * Phase 3 modes: plan | ask | debug | agent | multitask
 * Phase 4: tool orchestrator on updates; parallel BE+FE for multitask
 */
export async function runAgentPipeline(
  input: PipelineInput
): Promise<PipelineStreamResult> {
  const {
    apiKey,
    framework,
    isUpdateMode,
    generateMode = "create",
    agentMode: rawAgentMode,
    seedPlot,
    maxToolSteps = 8,
    projectProfile = null,
    runtimeErrors = [],
    debugFindings: rawFindings,
    reviewText,
    latestUserMessage,
    conversationTranscript,
    finalPromptText,
    currentFiles,
    retrievedContext: retrievedContextInput = "",
    attachedImages,
    onProgress,
    signal,
  } = input;

  const hasFiles = !!currentFiles && Object.keys(currentFiles).length > 0;
  const requestedMode = rawAgentMode || "auto";
  const agentMode = resolveAgentMode(
    rawAgentMode,
    generateMode,
    latestUserMessage,
    isUpdateMode,
    hasFiles
  );

  throwIfAborted(signal);

  // Phase 6B — thinking preamble (also echoed into final stream via progress + markers)
  const thinkingPreamble = buildThinkingBlock({
    intent: latestUserMessage.slice(0, 240),
    stack: projectProfile
      ? `${projectProfile.label} · ${projectProfile.language}/${projectProfile.stack} · preview=${projectProfile.previewKind}`
      : `framework=${framework}`,
    risks: projectProfile?.webcontainer
      ? "WebContainer JS limits: no native DB daemons; pin dependency versions."
      : "Browser preview unavailable for this stack — Code + Terminal + local run commands.",
    steps:
      agentMode === "ask"
        ? ["Answer read-only from project context"]
        : agentMode === "plan"
          ? ["Draft architecture plot", "Stop before writing files"]
          : agentMode === "debug"
            ? ["Parse findings", "Surgical patches", "Review checklist"]
            : [
                "Route intent/scope",
                "Plan architecture + stack",
                agentMode === "multitask"
                  ? "Run Backend + Frontend in parallel"
                  : "Implement via specialists or tools",
                "Review / stream files",
              ],
  });
  onProgress(progressLine("Thinking", "Reasoning about intent, stack, and steps…"));
  // Stream thinking markers immediately via progress channel so UI can show them
  onProgress(thinkingPreamble);
  if (requestedMode === "auto") {
    onProgress(
      progressLine(
        "Auto",
        `Routed to ${agentMode === "ask" ? "Ask" : agentMode === "plan" ? "Plan" : "Agent"} for this prompt…`
      )
    );
  }

  const genAI = new UniversalAIWrapper(apiKey, signal);
  // Phase 9: cheap JSON/lite for router+planner; stronger main for implement/review
  const jsonModel = genAI.getGenerativeModel({
    model: "agent-json",
    generationConfig: { responseMimeType: "application/json" },
  });
  const mainModel = genAI.getGenerativeModel({ model: "agent-main" });
  const askModel = genAI.getGenerativeModel({ model: "ask-lite" });

  // Phase 16 — screenshots: structured extraction on Gemini; clear degrade on Groq
  let visionAugmentedPrompt = finalPromptText;
  const images = Array.isArray(attachedImages) ? attachedImages : [];
  if (images.length > 0) {
    const degrade = visionDegradeNotice(apiKey);
    if (degrade) onProgress(degrade);
    if (keySupportsVision(apiKey)) {
      const extraction = await extractDesignFromImages(
        mainModel,
        images,
        onProgress
      );
      if (extraction) {
        visionAugmentedPrompt = `${formatDesignExtraction(extraction)}\n\n${finalPromptText}`;
        onProgress(
          progressLine(
            "Vision",
            `Attached ${images.length} image(s) — using structured design brief for ${agentMode}.`
          )
        );
      } else {
        onProgress(
          progressLine(
            "Vision",
            `Attached ${images.length} image(s) — passing raw vision parts to implementers.`
          )
        );
      }
    }
  }

  let debugFindings: DebugFinding[] = normalizeFindings(rawFindings);
  if (
    (generateMode === "debug" || agentMode === "debug") &&
    debugFindings.length === 0 &&
    reviewText?.trim()
  ) {
    debugFindings = parseReviewText(reviewText);
  }

  const errorBlock =
    runtimeErrors.length > 0
      ? `\n\nRUNTIME / COMPILE ERRORS TO FIX (highest priority):\n${runtimeErrors
          .slice(0, 8)
          .map((e, i) => `${i + 1}. ${e.slice(0, 2000)}`)
          .join("\n\n")}\n`
      : "";

  const debugBlock =
    (generateMode === "debug" || agentMode === "debug") &&
    debugFindings.length > 0
      ? `\n\nDEBUG / CODE REVIEW FINDINGS (fix ONLY THESE — do not rebuild the app):\n${formatFindingsForPrompt(debugFindings)}\n${debugChecklistInstructions(debugFindings)}\n`
      : "";

  const isRepair =
    generateMode === "fix" ||
    generateMode === "debug" ||
    agentMode === "debug";

  const fixAugmentedPrompt = isRepair
    ? `${visionAugmentedPrompt}${errorBlock}${debugBlock}

${generateMode === "debug" || agentMode === "debug" ? "DEBUG MODE" : "FIX MODE"} ACTIVE:
- Prefer the smallest surgical file patches that address the listed issues/errors.
- Do not regenerate unrelated features or invent new pages.
- Prefer <FILE_START> full rewrites of the affected files; use <DELETE> only if a file must go.
- Touch only files implied by the findings when possible.
`
    : `${visionAugmentedPrompt}${errorBlock}`;

  // ——— Ask: read-only Q&A (no file writes) ———
  if (agentMode === "ask") {
    onProgress(progressLine("Ask", "Read-only answer (no file writes)…"));
    if (retrievedContextInput.trim()) {
      onProgress(
        progressLine("RAG", "Ask mode using retrieved codebase snippets…")
      );
    } else if (currentFiles && Object.keys(currentFiles).length > 20) {
      const rag = retrieveCodeContext({
        query: latestUserMessage,
        files: currentFiles,
        k: 10,
        maxChars: 20_000,
      });
      onProgress(progressLine("RAG", summarizeRetrieval(rag)));
    }
    const fileList = Object.keys(currentFiles || {})
      .sort()
      .slice(0, 60)
      .join("\n");
    return runChatAgent({
      model: askModel,
      finalPromptText: `${ASK_SYSTEM}

${fixAugmentedPrompt}

Project files:
${fileList || "(no project loaded)"}

USER INTENT: ask / explain. Markdown only. NO file XML.`,
      onProgress,
    });
  }

  if (generateMode === "fix") {
    onProgress(progressLine("Fix", "Repairing from runtime/compile errors…"));
  }
  if (generateMode === "debug" || agentMode === "debug") {
    onProgress(
      progressLine(
        "Debug",
        `Applying review fixes (${debugFindings.length} finding${debugFindings.length === 1 ? "" : "s"})…`
      )
    );
    debugFindings.slice(0, 12).forEach((f, i) => {
      onProgress(
        progressLine(
          "Debug",
          `Finding ${i + 1}/${debugFindings.length}: ${f.file || "general"} — ${f.message.slice(0, 80)}`
        )
      );
    });
  }

  throwIfAborted(signal);
  const router = await runRouterAgent({
    model: jsonModel,
    latestUserMessage: isRepair
      ? `${generateMode === "debug" || agentMode === "debug" ? "DEBUG MODE" : "FIX MODE"}: repair listed issues without rebuilding the app.\nUser note: ${latestUserMessage}\n${
          generateMode === "debug" || agentMode === "debug"
            ? formatFindingsForPrompt(debugFindings.slice(0, 5))
            : runtimeErrors.slice(0, 3).join("\n---\n")
        }`
      : latestUserMessage,
    isUpdateMode: isRepair ? true : isUpdateMode,
    onProgress,
  });

  if (isRepair && router.scope === "conversation") {
    router.scope = inferRepairScope({
      findings: debugFindings,
      runtimeErrors,
    });
    router.rationale = "Forced repair scope from debug/fix findings.";
  }

  if (isRepair && router.scope === "fullstack") {
    const inferred = inferRepairScope({
      findings: debugFindings,
      runtimeErrors,
    });
    if (inferred !== "fullstack") {
      router.scope = inferred;
      router.rationale = `Narrowed repair scope to ${inferred}.`;
      onProgress(progressLine("Router", `Narrowed scope → ${inferred}`));
    }
  }

  // Ask/plan never treat as conversation rebuild — ask already returned
  if (router.scope === "conversation" && agentMode !== "plan") {
    return runChatAgent({
      model: askModel,
      finalPromptText: fixAugmentedPrompt,
      onProgress,
    });
  }

  // Force a buildable scope for plan mode if router said conversation
  if (agentMode === "plan" && router.scope === "conversation") {
    router.scope = "fullstack";
    router.rationale = "Plan mode — architecture only.";
  }

  throwIfAborted(signal);
  let plot: ArchitecturePlot;
  if (seedPlot && seedPlot.title) {
    plot = seedPlot;
    onProgress(
      progressLine("Planner", `Using accepted plot: ${plot.title}`)
    );
  } else {
    const cacheKey = plotCacheKey({
      prompt: isRepair
        ? `${generateMode}: ${runtimeErrors.slice(0, 2).join(" | ")}`
        : latestUserMessage,
      framework,
      stackMode: projectProfile?.stack,
      customStack: projectProfile?.label,
      isUpdateMode: isRepair ? true : isUpdateMode,
    });
    const cached = !isRepair ? getCachedPlot(cacheKey) : null;
    if (cached) {
      plot = cached;
      onProgress(
        progressLine("Planner", `Cache hit — reusing plot: ${plot.title}`)
      );
    } else {
      plot = await runPlannerAgent({
        model: jsonModel,
        latestUserMessage: isRepair
          ? `${generateMode === "debug" || agentMode === "debug" ? "DEBUG" : "FIX"} plot: minimal patches for:\n${
              generateMode === "debug" || agentMode === "debug"
                ? formatFindingsForPrompt(debugFindings.slice(0, 8))
                : runtimeErrors.slice(0, 5).join("\n")
            }`
          : visionAugmentedPrompt !== finalPromptText
            ? visionAugmentedPrompt
            : latestUserMessage,
        framework,
        isUpdateMode: isRepair ? true : isUpdateMode,
        router,
        conversationTranscript,
        onProgress,
        projectProfile,
      });
      if (!isRepair) setCachedPlot(cacheKey, plot);
    }

    // Prefer resolved profile fields when planner omitted them
    if (projectProfile) {
      plot.language = plot.language || projectProfile.language;
      plot.stack = plot.stack || projectProfile.stack;
      plot.packageManager = plot.packageManager || projectProfile.packageManager;
      plot.runCommands =
        plot.runCommands?.length ? plot.runCommands : projectProfile.runCommands;
      plot.previewKind =
        plot.previewKind ||
        (projectProfile.previewKind as ArchitecturePlot["previewKind"]);
    }
  }

  // ——— Plan: architecture only (no file XML) ———
  if (agentMode === "plan") {
    onProgress(progressLine("Plan", "Plan ready — no files will be written."));
    const body = `${formatPlotMarkdown(plot)}

---
*Plan mode: no files were written. Click **Accept & build** to implement this plot.*
`;
    return textStream(body);
  }

  throwIfAborted(signal);

  // ——— Phase 4: tool orchestrator for surgical Agent updates ———
  const useOrchestrator =
    (agentMode === "agent" || agentMode === "auto") &&
    !isRepair &&
    isUpdateMode &&
    !!currentFiles &&
    Object.keys(currentFiles).length > 0 &&
    !seedPlot;

  if (useOrchestrator) {
    let retrievedContext = retrievedContextInput;
    if (!retrievedContext.trim() && currentFiles) {
      const rag = retrieveCodeContext({
        query: `${latestUserMessage}\n${plot.title}\n${(plot.features || []).join(" ")}`,
        files: currentFiles,
        k: 10,
        maxChars: 20_000,
      });
      retrievedContext = rag.contextBlock;
      onProgress(progressLine("RAG", summarizeRetrieval(rag)));
    } else if (retrievedContext.trim()) {
      onProgress(progressLine("RAG", "Using pre-retrieved codebase context…"));
    }
    return runToolOrchestrator({
      model: mainModel,
      userRequest: latestUserMessage,
      plot,
      currentFiles: currentFiles!,
      runtimeErrors,
      maxSteps: maxToolSteps,
      onProgress,
      signal,
      verifyRounds: runtimeErrors.length ? 2 : 0,
      retrievedContext,
    });
  }

  // ——— Phase 2 / 1: surgical fix & debug via tool orchestrator (hard path allow-list) ———
  if (isRepair && currentFiles && Object.keys(currentFiles).length > 0) {
    const allowed =
      inferAllowedPaths({
        findings: debugFindings,
        runtimeErrors,
        currentFiles,
      }) ??
      inferAllowedPathsFromText(fixAugmentedPrompt, currentFiles);
    onProgress(
      progressLine(
        generateMode === "debug" || agentMode === "debug" ? "Debug" : "Fix",
        allowed?.length
          ? `Surgical orchestrator on ${allowed.length} path(s)…`
          : "Surgical orchestrator (soft path scope)…"
      )
    );
    const repairRequest = `${fixAugmentedPrompt}

${
  generateMode === "debug" || agentMode === "debug"
    ? debugChecklistInstructions(debugFindings)
    : ""
}
`;
    let retrievedContext = retrievedContextInput;
    if (!retrievedContext.trim()) {
      const rag = retrieveCodeContext({
        query: `${latestUserMessage}\n${runtimeErrors.slice(0, 3).join("\n")}\n${(
          debugFindings || []
        )
          .map((f) => `${f.file || ""} ${f.message}`)
          .join("\n")}`,
        files: currentFiles,
        boostPaths: allowed || [],
        k: 10,
        maxChars: 18_000,
      });
      retrievedContext = rag.contextBlock;
      onProgress(progressLine("RAG", summarizeRetrieval(rag)));
    }
    return runToolOrchestrator({
      model: mainModel,
      userRequest: repairRequest,
      plot,
      currentFiles,
      runtimeErrors,
      maxSteps: Math.max(maxToolSteps, 10),
      onProgress,
      allowedPaths: allowed,
      surgical: true,
      verifyRounds: 2,
      signal,
      retrievedContext,
    });
  }

  // ——— Phase 6A: non-WebContainer stacks use one stack-aware implementer ———
  const useStackImplementer = !plotIsWebContainer(plot, projectProfile);
  if (useStackImplementer) {
    onProgress(
      progressLine(
        "Stack",
        `Non-browser stack (${plot.language || projectProfile?.language || "custom"} / ${plot.stack || projectProfile?.stack || "custom"}) — single implementer…`
      )
    );
    return runStackImplementer({
      model: mainModel,
      finalPromptText: fixAugmentedPrompt,
      plot,
      attachedImages,
      onProgress,
    });
  }

  // Phase 7 restraint: Backend only when plot/user needs API or DB
  const needsBackend =
    plot.needsApi === true ||
    plot.needsDatabase === true ||
    (plot.apiContracts?.length ?? 0) > 0 ||
    (plot.dataModel?.length ?? 0) > 0;

  if (
    !isUpdateMode &&
    !isRepair &&
    router.scope === "fullstack" &&
    !needsBackend
  ) {
    router.scope = "frontend_only";
    onProgress(
      progressLine(
        "Restraint",
        "UI-only plot — skipping Backend specialist (no API/DB requested)."
      )
    );
  }

  // When Accept & build (seedPlot) or create/repair/multitask → specialists
  const includeBackend =
    router.scope === "backend_only" ||
    (router.scope === "fullstack" && (needsBackend || isUpdateMode || isRepair));
  const includeFrontend =
    router.scope === "frontend_only" || router.scope === "fullstack";

  const existingBackendPaths = Object.keys(currentFiles || {}).filter(
    (p) =>
      p.includes("/api/") ||
      p.includes("db.ts") ||
      p.includes("types") ||
      p.includes("models")
  );

  const reuseBackendContext = () => {
    const backendContext =
      existingBackendPaths.length > 0
        ? existingBackendPaths
            .map((p) => `--- ${p} ---\n${currentFiles![p]}`)
            .join("\n\n")
        : "No backend context available.";
    onProgress(
      progressLine(
        "Backend",
        `Reusing existing backend contract (${existingBackendPaths.length} files).`
      )
    );
    return backendContext;
  };

  throwIfAborted(signal);

  let backendGeneratedCode = "";
  let frontendGeneratedCode = "";

  if (agentMode === "multitask" && includeBackend && includeFrontend) {
    if (retrievedContextInput.trim()) {
      onProgress(
        progressLine("RAG", "Multitask specialists using retrieved codebase context…")
      );
    }
    // True parallel: FE uses plot apiContracts as the contract (not waiting on BE text).
    const plotContract = `API / data contracts from architecture plot (parallel Multitask — Backend is running concurrently; do not wait for its files):\n${JSON.stringify(
      { apiContracts: plot.apiContracts, dataModel: plot.dataModel },
      null,
      2
    )}`;
    const parallel = await runParallelSpecialists({
      includeBackend: true,
      includeFrontend: true,
      onProgress,
      signal,
      runBackend: () =>
        runBackendAgent({
          model: mainModel,
          finalPromptText: fixAugmentedPrompt,
          plot,
          onProgress,
        }),
      runFrontend: () =>
        runFrontendAgent({
          model: mainModel,
          finalPromptText: fixAugmentedPrompt,
          plot,
          backendContext: plotContract,
          attachedImages,
          onProgress,
        }),
    });
    backendGeneratedCode = parallel.backendGeneratedCode;
    frontendGeneratedCode = parallel.frontendGeneratedCode;
  } else {
    let backendContext = "";
    if (includeBackend) {
      backendGeneratedCode = await runBackendAgent({
        model: mainModel,
        finalPromptText: fixAugmentedPrompt,
        plot,
        onProgress,
      });
      backendContext = backendGeneratedCode;
    } else if (isUpdateMode || isRepair) {
      backendContext = reuseBackendContext();
    } else {
      onProgress(
        progressLine("Backend", "Skipped — UI-only / no API or database requested.")
      );
      backendContext = "No backend — UI-only plot (Phase 7 restraint).";
    }

    throwIfAborted(signal);

    if (includeFrontend) {
      frontendGeneratedCode = await runFrontendAgent({
        model: mainModel,
        finalPromptText: fixAugmentedPrompt,
        plot,
        backendContext,
        attachedImages,
        onProgress,
      });
    } else {
      onProgress(progressLine("Frontend", "Skipped (backend_only scope)."));
    }
  }

  throwIfAborted(signal);

  const skipReview = shouldSkipReviewer({
    router,
    plot,
    backendGeneratedCode,
    frontendGeneratedCode,
    isUpdateMode,
  });
  if (skipReview.skip) {
    onProgress(
      progressLine("Reviewer", `Skipped — ${skipReview.reason}`)
    );
    const merged =
      `${backendGeneratedCode || ""}\n${frontendGeneratedCode || ""}`.trim() ||
      frontendGeneratedCode ||
      backendGeneratedCode;
    return textStream(merged);
  }

  return runReviewerAgent({
    model: mainModel,
    plot,
    backendGeneratedCode,
    frontendGeneratedCode,
    onProgress,
    projectProfile,
    signal,
  });
}

/** Merge progress buffer + model stream into one AsyncIterable for the HTTP response. */
export async function* mergeProgressAndStream(
  progressLines: string[],
  streamResult: PipelineStreamResult
): AsyncGenerator<ChunkLike> {
  const preamble = progressLines.join("");
  if (preamble) {
    yield { text: () => preamble + "\n" };
  }
  for await (const chunk of streamResult.stream) {
    yield chunk;
  }
}

export function isRetryableKeyError(message: string): boolean {
  return (
    message.includes("429") ||
    message.includes("Quota") ||
    message.includes("API key not valid") ||
    message.includes("401") ||
    message.includes("503") ||
    message.includes("500") ||
    message.includes("502")
  );
}
