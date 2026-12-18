import type { GenerativeModel } from "./ai";
import { progressLine } from "./ai";
import { SPARK_PERSONA } from "./prompts";
import { stackPathHints } from "./stackPaths";
import type {
  ArchitecturePlot,
  ChunkLike,
  PipelineStreamResult,
  ProgressEmit,
} from "./types";

/**
 * Single stack-aware implementer for non-WebContainer (and any non-Next) greenfield builds.
 * Avoids Backend/Frontend specialists that hardcode Next App Router paths.
 */
export async function runStackImplementer(options: {
  model: GenerativeModel;
  finalPromptText: string;
  plot: ArchitecturePlot;
  attachedImages?: string[];
  onProgress: ProgressEmit;
}): Promise<PipelineStreamResult> {
  const { model, finalPromptText, plot, attachedImages, onProgress } = options;
  const hints = stackPathHints(plot);

  onProgress(
    progressLine(
      "Implementer",
      `Building ${plot.language || "custom"} / ${plot.stack || hints.stackKey} tree…`
    )
  );

  const runCmds = (plot.runCommands || []).join(" ; ") || "see README";

  const prompt = `${SPARK_PERSONA}

You are the Stack Implementer. Generate a coherent, idiomatic project for the architecture plot.
Do NOT use Next.js App Router paths (/app/page.tsx, /app/api, /lib/db.ts) unless stack is Next.js.

STACK HINTS:
- key: ${hints.stackKey}
- main entry/UI: ${hints.mainUi}
- backend: ${hints.backendPaths}
- notes: ${hints.notes}
- previewKind: ${plot.previewKind || "terminal_only"}
- packageManager: ${plot.packageManager || "other"}
- runCommands: ${runCmds}

RULES:
1. Match language=${plot.language || "unknown"} stack=${plot.stack || "custom"}.
2. Include README.md with exact local run steps.
3. Prefer a tight MVP that matches features/fileTree — no invented SaaS/auth/DB unless the plot requires it.
4. Output: short summary → optional Pro Prompt bullets → every file as <FILE_START path="...">...</FILE_END>
5. Paths should be project-root absolute style starting with / (e.g. /main.py, /go.mod).

USER REQUEST / CONTEXT:
${finalPromptText}

ARCHITECTURE PLOT (obey):
${JSON.stringify(plot, null, 2)}
`;

  const parts: Array<string | { inlineData: { data: string; mimeType: string } }> = [
    prompt,
  ];
  if (attachedImages?.length) {
    parts.push("\nVISION: use attached images as UI/layout reference when relevant.\n");
    for (const img of attachedImages) {
      try {
        const mimeType = img.substring(img.indexOf(":") + 1, img.indexOf(";"));
        const base64Data = img.substring(img.indexOf(",") + 1);
        parts.push({ inlineData: { data: base64Data, mimeType } });
      } catch {
        /* skip */
      }
    }
  }

  try {
    const res = await model.generateContent(parts);
    const text = res.response.text() || "";
    onProgress(progressLine("Implementer", "Stack draft complete — streaming files…"));
    async function* chunked(): AsyncGenerator<ChunkLike> {
      const size = 600;
      for (let i = 0; i < text.length; i += size) {
        yield { text: () => text.slice(i, i + size) };
      }
    }
    return { stream: chunked() };
  } catch (err) {
    console.warn(
      "[Implementer] generateContent failed, trying stream:",
      err instanceof Error ? err.message : err
    );
    onProgress(progressLine("Implementer", "Streaming stack files…"));
    return model.generateContentStream(parts);
  }
}
