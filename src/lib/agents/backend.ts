import type { GenerativeModel } from "./ai";
import { progressLine } from "./ai";
import { BACKEND_SYSTEM } from "./prompts";
import type { ArchitecturePlot, ProgressEmit } from "./types";

export async function runBackendAgent(options: {
  model: GenerativeModel;
  finalPromptText: string;
  plot: ArchitecturePlot;
  onProgress: ProgressEmit;
}): Promise<string> {
  const { model, finalPromptText, plot, onProgress } = options;

  const routeCount = plot.apiContracts.length || 1;
  onProgress(
    progressLine(
      "Backend",
      `Implementing /lib/db.ts + ${routeCount} API route(s) from the plot…`
    )
  );

  const prompt = `${BACKEND_SYSTEM}

${finalPromptText}

ARCHITECTURE PLOT (obey exactly):
${JSON.stringify(plot, null, 2)}

FOCUS: Generate ONLY backend files:
- /lib/db.ts (collections matching dataModel, 5–10 mock rows)
- /app/api/.../route.ts for each apiContracts entry

MANDATORY:
- import { NextResponse } from 'next/server'
- import { db } from '@/lib/db'
- Named exports GET/POST/PUT/DELETE with try/catch
- Never invent endpoints not in apiContracts
`;

  const res = await model.generateContent(prompt);
  const text = res.response.text();
  onProgress(progressLine("Backend", "Backend draft complete."));
  return text;
}
