import type { GenerativeModel, PromptPart } from "./ai";
import { progressLine } from "./ai";
import { FRONTEND_SYSTEM } from "./prompts";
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

  onProgress(
    progressLine(
      "Frontend",
      `Building UI from plot (${plot.uiSections.length || "default"} sections)…`
    )
  );

  const parts: PromptPart[] = [
    `${FRONTEND_SYSTEM}

${finalPromptText}

ARCHITECTURE PLOT (obey UI sections + features):
${JSON.stringify(plot, null, 2)}

STRICT BACKEND CONTRACT (do not modify these files; call these APIs):
${backendContext}

RULES:
1. Main UI at /app/page.tsx with 'use client' as first line
2. Call fetch('/api/...') matching apiContracts paths exactly
3. Loading spinner + error UI required
4. Modern SaaS look; strong text contrast on dark/light
5. No placeholder image URLs — lucide icons or styled divs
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
