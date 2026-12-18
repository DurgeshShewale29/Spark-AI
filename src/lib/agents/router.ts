import type { GenerativeModel } from "./ai";
import { parseJsonLoose, progressLine } from "./ai";
import { ROUTER_SYSTEM } from "./prompts";
import { looksUiOnly } from "./restraint";
import type { ProgressEmit, RouterResult } from "./types";

const FALLBACK: RouterResult = {
  scope: "frontend_only",
  filesToModify: [],
  rationale: "Fallback to frontend_only (Phase 7 restraint — no forced fullstack).",
};

export async function runRouterAgent(options: {
  model: GenerativeModel;
  latestUserMessage: string;
  isUpdateMode: boolean;
  onProgress: ProgressEmit;
}): Promise<RouterResult> {
  const { model, latestUserMessage, isUpdateMode, onProgress } = options;

  onProgress(progressLine("Router", "Classifying intent and scope…"));

  const prompt = `${ROUTER_SYSTEM}

User Task: "${latestUserMessage}"
Is Update Mode: ${isUpdateMode}

Decide scope:
- "conversation": question, advice, chat — NO code changes
- "frontend_only": UI/CSS/components only (default for landing pages, counters, static UI)
- "backend_only": API routes / db / types only
- "fullstack": BOTH sides — only when the user asked for APIs, persistence, or a full app with data

Rules:
1. Prefer frontend_only for UI-only / landing / counter / “just a page” asks.
2. Use fullstack ONLY when the user clearly wants API, database, auth, or save/persist.
3. Ambiguous single words that look like app names → conversation (ask them to confirm build).
4. Do NOT invent backend scope the user did not request.

Return strictly:
{ "scope": "conversation"|"frontend_only"|"backend_only"|"fullstack", "filesToModify": ["/path"], "rationale": "one short sentence" }`;

  const res = await model.generateContent(prompt);
  const parsed = parseJsonLoose<Partial<RouterResult>>(res.response.text(), FALLBACK);

  let result: RouterResult = {
    scope: parsed.scope || FALLBACK.scope,
    filesToModify: Array.isArray(parsed.filesToModify) ? parsed.filesToModify : [],
    rationale: parsed.rationale || FALLBACK.rationale,
  };

  // Phase 7: never force fullstack on create; narrow UI-only asks
  if (!isUpdateMode && result.scope !== "conversation" && looksUiOnly(latestUserMessage)) {
    result = {
      ...result,
      scope: "frontend_only",
      rationale: "UI-only / minimal ask — frontend_only (no forced backend).",
    };
  }

  onProgress(
    progressLine(
      "Router",
      `Scope = ${result.scope} — ${result.rationale}`
    )
  );

  return result;
}
