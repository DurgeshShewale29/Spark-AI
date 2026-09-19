import type { GenerativeModel } from "./ai";
import { progressLine } from "./ai";
import { REVIEWER_SYSTEM } from "./prompts";
import type {
  ArchitecturePlot,
  ChunkLike,
  PipelineStreamResult,
  ProgressEmit,
} from "./types";

/** Prefer full completion then chunked yield — Gemini mid-stream parse errors are common on long merges. */
async function streamWithFallback(
  model: GenerativeModel,
  prompt: string
): Promise<PipelineStreamResult> {
  try {
    const res = await model.generateContent(prompt);
    const text = res.response.text() || "";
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
    return model.generateContentStream(prompt);
  }
}

export async function runReviewerAgent(options: {
  model: GenerativeModel;
  plot: ArchitecturePlot;
  backendGeneratedCode: string;
  frontendGeneratedCode: string;
  onProgress: ProgressEmit;
}): Promise<PipelineStreamResult> {
  const {
    model,
    plot,
    backendGeneratedCode,
    frontendGeneratedCode,
    onProgress,
  } = options;

  onProgress(progressLine("Reviewer", "Compiling, deduplicating, and streaming files…"));

  const newlyGeneratedCode =
    (backendGeneratedCode || "") + "\n" + (frontendGeneratedCode || "");

  const prompt = `${REVIEWER_SYSTEM}

ARCHITECTURE PLOT (files/APIs/UI must still match):
${JSON.stringify(plot, null, 2)}

=== RAW GENERATED CODE (Backend + Frontend) ===
${newlyGeneratedCode}

STEP 1 - IMPORT VALIDATION:
Remove/replace banned imports (node-fetch, next/image, next/font, NextApiRequest, fs/path, 'use server', Icon from lucide-react).

STEP 2 - PATH VALIDATION:
Rewrite /src/... → root paths. Main page = /app/page.tsx. APIs = /app/api/*/route.ts. DB = /lib/db.ts.
Do NOT output auto-injected configs (tailwind, postcss, tsconfig, next.config, layout.tsx).

STEP 3 - SYNTAX & LOGIC:
Fix brackets, ensure 'use client' first on page, (data || []).map(), no fake img URLs.

STEP 4 - API VALIDATION:
Named GET/POST exports, NextResponse.json, import db from '@/lib/db', try/catch.

STEP 5 - OUTPUT:
A. Brief summary (2–3 sentences) referencing plot title "${plot.title}"
B. If DEBUG findings were listed in the prompt: include a markdown Debug checklist (fixed / skipped / needs-info) BEFORE any file tags
C. 2–3 Pro Prompt bullets (optional if debug-only)
D. Every changed file in <FILE_START path="...">...</FILE_END>
   Only files needed for the findings — do not rewrite the entire app.
`;

  return streamWithFallback(model, prompt);
}
