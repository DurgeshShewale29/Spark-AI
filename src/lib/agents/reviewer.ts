import type { GenerativeModel } from "./ai";
import { progressLine } from "./ai";
import { REVIEWER_SYSTEM, STACK_REVIEWER_SYSTEM } from "./prompts";
import { stripUnsolicitedBackendXml } from "./restraint";
import { plotIsWebContainer, stackPathHints } from "./stackPaths";
import type {
  ArchitecturePlot,
  ChunkLike,
  PipelineStreamResult,
  ProgressEmit,
} from "./types";

/** Prefer full completion then chunked yield — Gemini mid-stream parse errors are common on long merges. */
async function streamWithFallback(
  model: GenerativeModel,
  prompt: string,
  postProcess?: (text: string) => string
): Promise<PipelineStreamResult> {
  const apply = (text: string) => (postProcess ? postProcess(text) : text);
  try {
    const res = await model.generateContent(prompt);
    const text = apply(res.response.text() || "");
    async function* chunked(): AsyncGenerator<ChunkLike> {
      const size = 600;
      for (let i = 0; i < text.length; i += size) {
        yield { text: () => text.slice(i, i + size) };
      }
    }
    return { stream: chunked() };
  } catch (primaryErr) {
    console.warn(
      "[Reviewer] generateContent failed, trying stream:",
      primaryErr instanceof Error ? primaryErr.message : primaryErr
    );
    const streamed = await model.generateContentStream(prompt);
    async function* filtered(): AsyncGenerator<ChunkLike> {
      let buf = "";
      for await (const chunk of streamed.stream) {
        buf += chunk.text();
      }
      const text = apply(buf);
      const size = 600;
      for (let i = 0; i < text.length; i += size) {
        yield { text: () => text.slice(i, i + size) };
      }
    }
    return { stream: filtered() };
  }
}

export async function runReviewerAgent(options: {
  model: GenerativeModel;
  plot: ArchitecturePlot;
  backendGeneratedCode: string;
  frontendGeneratedCode: string;
  onProgress: ProgressEmit;
  projectProfile?: {
    webcontainer?: boolean;
    previewKind?: string;
  } | null;
  signal?: AbortSignal;
}): Promise<PipelineStreamResult> {
  const {
    model,
    plot,
    backendGeneratedCode,
    frontendGeneratedCode,
    onProgress,
    projectProfile,
    signal,
  } = options;

  if (signal?.aborted) {
    const err = new Error("Generation stopped by user");
    err.name = "AbortError";
    throw err;
  }

  onProgress(progressLine("Reviewer", "Compiling, deduplicating, and streaming files…"));

  const newlyGeneratedCode =
    (backendGeneratedCode || "") + "\n" + (frontendGeneratedCode || "");
  const hints = stackPathHints(plot);
  const isWc = plotIsWebContainer(plot, projectProfile);
  const isNext = hints.stackKey === "nextjs";
  const needsDatabase =
    plot.needsDatabase === true || (plot.dataModel?.length ?? 0) > 0;
  const needsApi =
    plot.needsApi === true || (plot.apiContracts?.length ?? 0) > 0;
  const restraintStrip = (text: string) =>
    stripUnsolicitedBackendXml(text, { needsDatabase, needsApi });

  if (!isWc) {
    const prompt = `${STACK_REVIEWER_SYSTEM}

ARCHITECTURE PLOT:
${JSON.stringify(plot, null, 2)}

STACK HINTS: ${hints.notes}

=== RAW GENERATED CODE ===
${newlyGeneratedCode}

OUTPUT:
A. Brief summary referencing "${plot.title}"
B. Ensure README includes run commands: ${(plot.runCommands || []).join(" | ") || "toolchain defaults"}
C. Keep idiomatic ${plot.language || "stack"} paths — no Next.js conversion
D. Every file as <FILE_START path="...">...</FILE_END>
`;
    return streamWithFallback(model, prompt, restraintStrip);
  }

  const prompt = `${REVIEWER_SYSTEM}

ARCHITECTURE PLOT (files/APIs/UI must still match):
${JSON.stringify(plot, null, 2)}

STACK PATH HINTS:
${hints.notes}
Main UI expected at: ${hints.mainUi}

=== RAW GENERATED CODE (Backend + Frontend) ===
${newlyGeneratedCode}

STEP 1 - IMPORT VALIDATION:
${
  isNext
    ? "Remove/replace banned imports (node-fetch, next/image, next/font, NextApiRequest, fs/path, 'use server', Icon from lucide-react)."
    : "Remove Node-native APIs that break the browser sandbox; keep Vite/framework conventions."
}

STEP 2 - PATH VALIDATION:
${
  isNext
    ? `Rewrite /src/... → root paths. Main page = /app/page.tsx. APIs = /app/api/*/route.ts only if needsApi. DB = /lib/db.ts only if needsDatabase=${plot.needsDatabase === true}. Do NOT invent db.ts/APIs for completeness. Do NOT output auto-injected configs (tailwind, postcss, tsconfig, next.config, layout.tsx).`
    : `Keep Vite/framework paths. Main UI = ${hints.mainUi}. Do not rewrite into Next App Router.`
}

STEP 3 - SYNTAX & LOGIC:
Fix brackets, ensure entry files are valid, defensive list maps, no fake img URLs.

STEP 4 - API VALIDATION:
${
  isNext
    ? needsApi
      ? "Named GET/POST exports, NextResponse.json" +
        (needsDatabase ? ", import db from '@/lib/db'" : "") +
        ", try/catch."
      : "Do NOT emit API routes or /lib/db.ts — UI-only plot."
    : "APIs must match plot contracts using this stack's idioms (or omit if client-only)."
}

STEP 5 - OUTPUT:
A. Brief summary (2–3 sentences) referencing plot title "${plot.title}"
B. If DEBUG findings were listed in the prompt: include a markdown Debug checklist (fixed / skipped / needs-info) BEFORE any file tags
C. 2–3 Pro Prompt bullets (optional if debug-only)
D. Every changed file in <FILE_START path="...">...</FILE_END>
   Only files needed for the findings — do not rewrite the entire app.
   If needsDatabase=false: omit /lib/db.ts. If needsApi=false: omit /app/api/**.
`;

  return streamWithFallback(model, prompt, restraintStrip);
}
