import type { GenerativeModel, PromptPart } from "./ai";
import { progressLine } from "./ai";
import { FRONTEND_SYSTEM } from "./prompts";
import { stackPathHints } from "./stackPaths";
import type { ArchitecturePlot, ProgressEmit } from "./types";

export async function runFrontendAgent(options: {
  model: GenerativeModel;
  finalPromptText: string;
  plot: ArchitecturePlot;
  backendContext: string;
  attachedImages?: string[];
  onProgress: ProgressEmit;
}): Promise<string> {
  const {
    model,
    finalPromptText,
    plot,
    backendContext,
    attachedImages,
    onProgress,
  } = options;
  const hints = stackPathHints(plot);
  const isNext = hints.stackKey === "nextjs";

  onProgress(
    progressLine(
      "Frontend",
      `Building UI at ${hints.mainUi} (${plot.uiSections.length || "default"} sections)…`
    )
  );

  const parts: PromptPart[] = [
    `${FRONTEND_SYSTEM}

${finalPromptText}

ARCHITECTURE PLOT (obey UI sections + features):
${JSON.stringify(plot, null, 2)}

STRICT BACKEND CONTRACT (do not modify these files; call these APIs when present):
${backendContext}

STACK PATH HINTS:
${hints.notes}

RULES:
1. Main UI at ${hints.mainUi}
2. ${isNext ? "Call fetch('/api/...') matching apiContracts paths exactly" : "Wire UI to backend the idiomatic way for this stack (or client state if no API)"}
3. Loading + error UI when fetching
4. Modern look; strong text contrast
5. No placeholder image URLs — icons or styled divs
6. Do NOT force /app/page.tsx unless stack is Next.js
`,
  ];

  if (attachedImages && attachedImages.length > 0) {
    parts.push("\nVISION MODE: recreate UI from attached images.\n");
    for (const img of attachedImages) {
      try {
        const mimeType = img.substring(img.indexOf(":") + 1, img.indexOf(";"));
        const base64Data = img.substring(img.indexOf(",") + 1);
        parts.push({ inlineData: { data: base64Data, mimeType } });
      } catch {
        /* skip bad image */
      }
    }
  }

  const res = await model.generateContent(parts);
  const text = res.response.text();
  onProgress(progressLine("Frontend", "Frontend draft complete."));
  return text;
}
