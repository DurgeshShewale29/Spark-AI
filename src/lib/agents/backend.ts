import type { GenerativeModel } from "./ai";
import { progressLine } from "./ai";
import { BACKEND_SYSTEM } from "./prompts";
import { stackPathHints } from "./stackPaths";
import type { ArchitecturePlot, ProgressEmit } from "./types";

export async function runBackendAgent(options: {
  model: GenerativeModel;
  finalPromptText: string;
  plot: ArchitecturePlot;
  onProgress: ProgressEmit;
}): Promise<string> {
  const { model, finalPromptText, plot, onProgress } = options;
  const hints = stackPathHints(plot);
  const isNext = hints.stackKey === "nextjs";

  const needsDb = plot.needsDatabase === true || (plot.dataModel?.length ?? 0) > 0;
  const needsApi = plot.needsApi === true || (plot.apiContracts?.length ?? 0) > 0;

  if (!needsDb && !needsApi) {
    onProgress(
      progressLine("Backend", "Skipped — plot has needsApi=false and needsDatabase=false.")
    );
    return "";
  }

  onProgress(
    progressLine(
      "Backend",
      isNext
        ? `Implementing${needsDb ? " /lib/db.ts" : ""}${needsApi ? ` + ${plot.apiContracts.length || 0} API route(s)` : ""}…`
        : `Implementing backend for ${hints.stackKey} (${hints.backendPaths})…`
    )
  );

  const prompt = `${BACKEND_SYSTEM}

${finalPromptText}

ARCHITECTURE PLOT (obey exactly):
${JSON.stringify(plot, null, 2)}

STACK PATH HINTS:
${hints.notes}

RESTRAINT: needsDatabase=${needsDb} needsApi=${needsApi}
FOCUS: Generate ONLY backend / server files for this stack.
- Expected backend paths: ${hints.backendPaths}
${
  isNext
    ? `${needsDb ? "- /lib/db.ts (collections matching dataModel, mock rows)\n" : "- Do NOT emit /lib/db.ts\n"}${
        needsApi
          ? "- /app/api/.../route.ts for each apiContracts entry\n- import { NextResponse } from 'next/server'" +
            (needsDb ? "; import { db } from '@/lib/db'" : "") +
            "\n- Named exports GET/POST/PUT/DELETE with try/catch"
          : "- Do NOT invent API routes"
      }`
    : `- Follow idiomatic layout for ${plot.language || "the language"} / ${plot.stack || hints.stackKey}
- Do NOT emit Next.js /app/api or /lib/db.ts unless stack is Next.js
- Honor apiContracts using the stack's normal HTTP style`
}

Never invent endpoints not in apiContracts (when contracts are empty, skip API surface).
`;

  const res = await model.generateContent(prompt);
  const text = res.response.text();
  onProgress(progressLine("Backend", "Backend draft complete."));
  return text;
}
