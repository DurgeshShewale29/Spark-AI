import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import GlobalRule from "@/models/GlobalRule";
import { getApiKeyPool } from "@/lib/apiKeyManager";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import {
  buildSystemPromptBase,
  runAgentPipeline,
  isRetryableKeyError,
} from "@/lib/agents";
import { normalizeSeedPlot } from "@/lib/agents/plotFormat";
import {
  resolveProjectProfile,
  bootFrameworkId,
  type StackSelectionMode,
} from "@/lib/projectProfile";
import { currentUser } from "@clerk/nextjs/server";
import { redactSecrets } from "@/lib/redactSecrets";
import { preferVisionKey } from "@/lib/agents/vision";

export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const user = await currentUser().catch(() => null);
    const ip = clientKeyFromRequest(req);
    // Stronger anon limit when burning the shared server pool
    const rl = rateLimit(
      `generate:${user?.id || ip}`,
      user ? 20 : 8,
      60_000
    );
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please wait a moment before generating again." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const {
      messages,
      currentFiles,
      attachedImages,
      customApiKey,
      framework = "nextjs",
      taggedFiles = [],
      mode,
      agentMode: rawAgentMode = "auto",
      seedPlot = null,
      stackMode = "preset",
      customStack = "",
      projectProfile: clientProfile = null,
      runtimeErrors = [],
      findings = [],
      reviewText = "",
      prefs: clientPrefs = null,
    } = await req.json();
    const isUpdateMode = currentFiles && Object.keys(currentFiles).length > 0;

    const latestForProfile =
      messages
        ?.filter((m: { role: string; content: string }) => m.role === "user")
        .pop()?.content || "";

    const baseResolved = resolveProjectProfile({
      mode: (["auto", "preset", "custom"].includes(stackMode)
        ? stackMode
        : "preset") as StackSelectionMode,
      presetId: framework,
      customStack: typeof customStack === "string" ? customStack : "",
      prompt: latestForProfile,
      files: currentFiles,
    });

    // Trust client profile only when it has a complete shape; otherwise use server resolve
    const clientOk =
      clientProfile &&
      typeof clientProfile === "object" &&
      typeof clientProfile.id === "string" &&
      typeof clientProfile.label === "string" &&
      typeof clientProfile.language === "string" &&
      typeof clientProfile.stack === "string" &&
      typeof clientProfile.previewKind === "string" &&
      typeof clientProfile.webcontainer === "boolean" &&
      Array.isArray(clientProfile.runCommands);

    const resolvedProfile = clientOk
      ? {
          ...baseResolved,
          ...clientProfile,
          id: String(clientProfile.id),
          label: String(clientProfile.label),
          language: String(clientProfile.language),
          stack: String(clientProfile.stack),
          packageManager: String(
            clientProfile.packageManager || baseResolved.packageManager
          ),
          runCommands: (clientProfile.runCommands as string[]).map(String),
          previewKind: clientProfile.previewKind as typeof baseResolved.previewKind,
          webcontainer: !!clientProfile.webcontainer,
        }
      : baseResolved;

    const frameworkId = bootFrameworkId(resolvedProfile) || framework;
    const agentMode =
      rawAgentMode === "auto" ||
      rawAgentMode === "plan" ||
      rawAgentMode === "ask" ||
      rawAgentMode === "multitask" ||
      rawAgentMode === "debug" ||
      rawAgentMode === "agent"
        ? rawAgentMode
        : "auto";
    const generateMode =
      mode === "fix"
        ? "fix"
        : mode === "debug" || agentMode === "debug"
          ? "debug"
          : isUpdateMode
            ? "update"
            : "create";
    const errorList: string[] = Array.isArray(runtimeErrors)
      ? runtimeErrors.filter((e: unknown) => typeof e === "string" && e.trim())
      : [];

    if (generateMode === "fix" && errorList.length === 0) {
      return NextResponse.json(
        { error: "Fix mode requires runtimeErrors." },
        { status: 400 }
      );
    }
    if (
      generateMode === "debug" &&
      agentMode !== "ask" &&
      agentMode !== "plan" &&
      !(typeof reviewText === "string" && reviewText.trim()) &&
      !(Array.isArray(findings) && findings.length > 0)
    ) {
      return NextResponse.json(
        { error: "Debug mode requires reviewText or findings." },
        { status: 400 }
      );
    }
    if (
      (generateMode === "fix" || generateMode === "debug") &&
      agentMode !== "ask" &&
      agentMode !== "plan" &&
      !(currentFiles && Object.keys(currentFiles).length > 0)
    ) {
      return NextResponse.json(
        { error: "Fix/debug mode requires currentFiles from an existing project." },
        { status: 400 }
      );
    }

    const hasByok =
      typeof customApiKey === "string" && customApiKey.trim().length > 0;
    // Server pool requires signed-in user; guests may only use their own key
    if (!hasByok && !user) {
      return NextResponse.json(
        {
          error:
            "Sign in to use Spark’s API pool, or add your own API key in Settings.",
        },
        { status: 401 }
      );
    }

    let API_KEYS: string[];
    try {
      API_KEYS = getApiKeyPool(customApiKey, { allowServerPool: !!user });
    } catch (keyErr) {
      const message = keyErr instanceof Error ? keyErr.message : "Invalid API key";
      return NextResponse.json({ error: redactSecrets(message) }, { status: 400 });
    }

    // Phase 16 — prefer Gemini when screenshots are attached
    if (Array.isArray(attachedImages) && attachedImages.length > 0) {
      API_KEYS = preferVisionKey(API_KEYS);
    }

    if (API_KEYS.length === 0) {
      return NextResponse.json(
        {
          error:
            "API Keys missing. Set GEMINI_API_KEY (AIza...) or GROQ_API_KEY (gsk_...) in .env.local.",
        },
        { status: 500 }
      );
    }

    const latestUserMessage = latestForProfile;

    // Hive Mind rules (Phase 7: suggestions by default; strict only when enforcement=strict)
    let globalRulesText = "";
    let hiveRulesMeta = { strict: 0, suggestions: 0 };
    try {
      await connectToDB();
      type HiveRuleDoc = {
        content: string;
        enforcement?: string;
        ruleType: string;
      };
      const projectRules = (await GlobalRule.find({
        ruleType: "project-directive",
        isActive: true,
        isDeleted: false,
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()) as HiveRuleDoc[];
      const learnedRules = (await GlobalRule.find({
        ruleType: "auto-learned",
        isActive: true,
        isDeleted: false,
      })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean()) as HiveRuleDoc[];

      const promptLower = latestUserMessage.toLowerCase();
      const relevant = (r: HiveRuleDoc) => {
        const words = r.content
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 4)
          .slice(0, 8);
        if (!words.length) return true;
        return words.some((w) => promptLower.includes(w));
      };

      const strictRules = [...projectRules, ...learnedRules]
        .filter((r) => (r.enforcement || "suggestion") === "strict")
        .filter(relevant)
        .slice(0, 6);
      const suggestionRules = [...projectRules, ...learnedRules]
        .filter((r) => (r.enforcement || "suggestion") !== "strict")
        .filter(relevant)
        .slice(0, 10);

      hiveRulesMeta = {
        strict: strictRules.length,
        suggestions: suggestionRules.length,
      };

      if (strictRules.length > 0 || suggestionRules.length > 0) {
        globalRulesText = `\n\nHIVE MIND RULES (Phase 7):\n`;
        if (strictRules.length > 0) {
          globalRulesText +=
            `\n[STRICT — you MUST obey]:\n` +
            strictRules.map((r) => `- ${r.content}`).join("\n");
        }
        if (suggestionRules.length > 0) {
          globalRulesText +=
            `\n[SUGGESTIONS — prefer when relevant; do NOT invent DB/auth/API just to satisfy these]:\n` +
            suggestionRules.map((r) => `- ${r.content}`).join("\n");
        }
        console.log(
          `[API] Hive Mind: ${strictRules.length} strict, ${suggestionRules.length} suggestions`
        );
      }
    } catch (dbErr) {
      console.warn("[API] Hive Mind unavailable; continuing without rules.", dbErr);
    }

    // Phase 13 — per-project memory (chat-scoped; never written to Hive)
    let projectMemoryText = "";
    try {
      const { formatProjectMemoryBlock, normalizeProjectPrefs } = await import(
        "@/lib/projectMemory"
      );
      if (clientPrefs && typeof clientPrefs === "object") {
        projectMemoryText = formatProjectMemoryBlock(
          normalizeProjectPrefs(clientPrefs)
        );
      }
    } catch {
      /* optional */
    }

    // Phase 17 — ship/production intent → advisory checklist (no forced DB)
    let productionChecklistText = "";
    try {
      const {
        isShipProductionIntent,
        buildProductionChecklist,
        formatProductionChecklistBlock,
      } = await import("@/lib/productionChecklist");
      if (isShipProductionIntent(latestForProfile)) {
        productionChecklistText = formatProductionChecklistBlock(
          buildProductionChecklist(
            currentFiles && typeof currentFiles === "object"
              ? (currentFiles as Record<string, string>)
              : null
          )
        );
      }
    } catch {
      /* optional */
    }

    const systemPromptBase =
      buildSystemPromptBase(
        frameworkId,
        globalRulesText,
        taggedFiles,
        resolvedProfile
      ) +
      projectMemoryText +
      productionChecklistText;

    let conversationTranscript = "";
    if (messages && Array.isArray(messages)) {
      const recentMessages = messages.slice(-5);
      conversationTranscript = recentMessages
        .map(
          (m: { role: string; content: string }) =>
            `${m.role === "user" ? "USER" : "ASSISTANT"}: ${m.content}`
        )
        .join("\n\n");
    }

    // Phase 8 context engine — RAG top-k (+ alwaysInclude / tagged / small-tree heuristic)
    let optimizedFiles = currentFiles;
    let retrievedContextBlock = "";
    let ragMetaLine = "";
    if (isUpdateMode && currentFiles) {
      const allPaths = Object.keys(currentFiles);
      const { retrieveCodeContext, summarizeRetrieval } = await import(
        "@/lib/codebaseRag"
      );
      const ragQuery = [
        latestUserMessage,
        Array.isArray(runtimeErrors) ? runtimeErrors.slice(0, 3).join("\n") : "",
        Array.isArray(findings)
          ? findings
              .map((f: { file?: string; message?: string }) =>
                `${f.file || ""} ${f.message || ""}`.trim()
              )
              .join("\n")
          : "",
        typeof reviewText === "string" ? reviewText.slice(0, 1500) : "",
      ]
        .filter(Boolean)
        .join("\n");

      const rag = retrieveCodeContext({
        query: ragQuery || "project overview",
        files: currentFiles,
        taggedFiles: Array.isArray(taggedFiles) ? taggedFiles : [],
        k: allPaths.length > 40 ? 14 : allPaths.length > 20 ? 12 : 10,
        maxChars: 28_000,
      });
      retrievedContextBlock = rag.contextBlock;
      ragMetaLine = summarizeRetrieval(rag);
      optimizedFiles = { ...rag.files };

      // Small trees: keep previous heuristic breadth so Ask still sees the whole app
      if (allPaths.length <= 20) {
        for (const path of allPaths) {
          optimizedFiles[path] = currentFiles[path]!;
        }
      } else {
        for (const path of allPaths) {
          if (
            path.includes("/api/") ||
            path.includes("/lib/db") ||
            path.includes("page.tsx")
          ) {
            optimizedFiles[path] = currentFiles[path]!;
          }
        }
      }
      console.log(
        `[CONTEXT ENGINE] ${ragMetaLine}; optimizedFiles=${Object.keys(optimizedFiles).length}`
      );
    }

    const fullOptimizedBlock = Object.entries(optimizedFiles || {})
      .map(
        ([path, content]) =>
          `--- ${path} ---\n${String(content)
            .split("\n")
            .map((line, i) => `${i + 1}: ${line}`)
            .join("\n")}`
      )
      .join("\n\n");
    // Small trees: full files. Larger trees: RAG chunks (tools/search_code for exact reads).
    const fileCount = currentFiles ? Object.keys(currentFiles).length : 0;
    const fileContextBlock =
      fileCount > 20 && retrievedContextBlock
        ? retrievedContextBlock
        : fullOptimizedBlock || retrievedContextBlock;

    const askOrPlanPrompt =
      agentMode === "ask"
        ? `${systemPromptBase}

ASK MODE (read-only). Answer questions about the project. Explain code and tradeoffs.
CRITICAL: Do NOT emit <FILE_START>, <UPDATE>, <DELETE>, or any project file XML. Do not claim you edited files.

PROJECT FILES:
${fileContextBlock || "(no project files)"}

CONVERSATION:
${conversationTranscript}`
        : agentMode === "plan"
          ? `${systemPromptBase}

PLAN MODE. Produce architecture guidance only.
CRITICAL: Do NOT emit <FILE_START>, <UPDATE>, <DELETE>, or any project file XML.

PROJECT FILES (context for planning):
${fileContextBlock || "(empty workspace — greenfield plan)"}

CONVERSATION:
${conversationTranscript}`
          : null;

    const finalPromptText =
      askOrPlanPrompt ||
      (isUpdateMode
        ? `${systemPromptBase}
      
UPDATE MODE: You are modifying an existing project.

CURRENT FILES (With Line Numbers):
${fileContextBlock}

CONVERSATION HISTORY (Recent):
${conversationTranscript}

CRITICAL INSTRUCTION: AVOID LINE-NUMBER PATCHES & HANDLE DELETIONS
RULES:
1. FULL FILE REWRITES (PREFERRED): Use <FILE_START path="/path">...</FILE_END>.
2. JSON FILES: ALWAYS rewrite completely — never patch.
3. <UPDATE> FALLBACK: ONLY for MASSIVE (300+ line) files with <REPLACE start="X" end="Y">.
4. ORPHANED FILE DELETION: <DELETE path="/path/to/old/file.ts" />
5. OPTIONAL LEARNING: If a durable coding lesson helps, you MAY output <NEW_RULE>…</NEW_RULE> — the user will confirm before it is saved. Do not invent product rules.`
        : `${systemPromptBase}

CREATE MODE: Empty workspace. Building from scratch for stack "${resolvedProfile.label}" (${resolvedProfile.language}).

CONVERSATION:
${conversationTranscript}

INSTRUCTION:
1. Generate a coherent project for this stack (not a different language).
2. Every file MUST use <FILE_START path="/path">...</FILE_END>.
3. Do NOT use markdown code blocks for project files.
4. Follow idiomatic paths for ${resolvedProfile.stack}. For Next.js: /app/page.tsx; add /app/api and /lib/db.ts ONLY if the user asked for API/persistence.
5. For WebContainer JS presets: do NOT emit auto-injected configs (tailwind, postcss, tsconfig, next.config, layout).
6. For non-preview stacks: include README.md with run commands: ${(resolvedProfile.runCommands || []).join(" ; ")}
7. RESTRAINT: Do not invent databases, auth, or SaaS backends the user did not request. Prefer client state for simple demos.`);

    const fixPromptExtra =
      generateMode === "fix" && errorList.length > 0
        ? `\n\nFIX MODE: Clear these runtime/compile errors with minimal patches:\n${errorList
            .slice(0, 8)
            .map((e: string, i: number) => `${i + 1}. ${e.slice(0, 2500)}`)
            .join("\n\n")}\n`
        : generateMode === "debug"
          ? `\n\nDEBUG MODE: Apply code-review findings only. Do not rebuild the whole app.\n${
              typeof reviewText === "string" && reviewText.trim()
                ? `Raw review:\n${reviewText.trim().slice(0, 6000)}\n`
                : ""
            }`
          : "";

    // Stream immediately so agent progress reaches the client while specialists run
    // (avoids proxy / undici headers timeout during long multi-agent work).
    const keys = API_KEYS.slice(0, 10);
    // Phase 9 — own controller so stream.cancel() also frees in-flight LLM work
    const runAbort = new AbortController();
    const onReqAbort = () => {
      try {
        runAbort.abort();
      } catch {
        /* ignore */
      }
    };
    if (req.signal.aborted) onReqAbort();
    else req.signal.addEventListener("abort", onReqAbort, { once: true });
    const abortSignal = runAbort.signal;
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let closed = false;
        const safeClose = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };
        const write = (text: string) => {
          if (!text || closed) return;
          if (abortSignal.aborted) {
            const err = new Error("Generation stopped by user");
            err.name = "AbortError";
            throw err;
          }
          controller.enqueue(encoder.encode(text));
        };

        const onAbort = () => {
          try {
            if (!closed) {
              controller.enqueue(
                encoder.encode("\n[Agent: Pipeline] Stopped by user.\n")
              );
            }
          } catch {
            /* ignore */
          }
          safeClose();
        };
        abortSignal.addEventListener("abort", onAbort);

        let lastErrorDetails = "";
        let succeeded = false;

        try {
          for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
            if (abortSignal.aborted) break;
            const currentKey = keys[keyIndex]!;
            try {
              write(
                generateMode === "fix"
                  ? `[Agent: Pipeline] Starting fix run (key ${keyIndex + 1}/${keys.length})…\n`
                  : generateMode === "debug" || agentMode === "debug"
                    ? `[Agent: Pipeline] Starting debug/review fix run (key ${keyIndex + 1}/${keys.length})…\n`
                    : `[Agent: Pipeline] Starting ${agentMode} run (key ${keyIndex + 1}/${keys.length})…\n`
              );
              if (hiveRulesMeta.strict + hiveRulesMeta.suggestions > 0) {
                write(
                  `[Agent: Rules] applied ${hiveRulesMeta.strict} strict + ${hiveRulesMeta.suggestions} suggestion Hive directive(s)\n`
                );
              }
              if (ragMetaLine) {
                write(`[Agent: RAG] ${ragMetaLine}\n`);
              }

              const streamResult = await runAgentPipeline({
                apiKey: currentKey,
                framework: frameworkId,
                isUpdateMode:
                  generateMode === "fix" || generateMode === "debug"
                    ? true
                    : isUpdateMode,
                generateMode,
                agentMode,
                seedPlot: normalizeSeedPlot(seedPlot),
                projectProfile: {
                  id: String(resolvedProfile.id),
                  label: String(resolvedProfile.label),
                  language: String(resolvedProfile.language),
                  stack: String(resolvedProfile.stack),
                  packageManager: String(resolvedProfile.packageManager),
                  runCommands: Array.isArray(resolvedProfile.runCommands)
                    ? resolvedProfile.runCommands.map(String)
                    : [],
                  previewKind: resolvedProfile.previewKind as
                    | "webcontainer"
                    | "terminal_only"
                    | "static"
                    | "unsupported_preview",
                  webcontainer: !!resolvedProfile.webcontainer,
                },
                runtimeErrors: errorList,
                debugFindings: findings,
                reviewText: typeof reviewText === "string" ? reviewText : "",
                latestUserMessage,
                conversationTranscript,
                systemPromptBase,
                finalPromptText: finalPromptText + fixPromptExtra,
                currentFiles,
                retrievedContext: retrievedContextBlock,
                attachedImages,
                onProgress: (line) => write(line),
                signal: abortSignal,
              });

              for await (const chunk of streamResult.stream) {
                if (abortSignal.aborted) break;
                write(chunk.text());
              }
              if (abortSignal.aborted) break;
              succeeded = true;
              break;
            } catch (e: unknown) {
              if (
                abortSignal.aborted ||
                (e instanceof Error && e.name === "AbortError")
              ) {
                break;
              }
              lastErrorDetails = redactSecrets(
                e instanceof Error ? e.message : String(e)
              );
              if (isRetryableKeyError(lastErrorDetails) && keyIndex < keys.length - 1) {
                write(
                  `[Agent: Pipeline] Key failed (${lastErrorDetails.slice(0, 120)}). Trying next key…\n`
                );
                continue;
              }
              write(
                `\n[Agent: Pipeline] Failed: ${lastErrorDetails.slice(0, 300)}\n`
              );
              break;
            }
          }

          if (!succeeded && !lastErrorDetails && !abortSignal.aborted) {
            write("\n[Agent: Pipeline] Multi-agent pipeline failed. Check API keys.\n");
          }
        } finally {
          abortSignal.removeEventListener("abort", onAbort);
          safeClose();
        }
      },
      cancel() {
        try {
          runAbort.abort();
        } catch {
          /* ignore */
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (error: unknown) {
    const errorMessage = redactSecrets(
      error instanceof Error ? error.message : "An unexpected server error occurred"
    );
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
