import type { GenerativeModel } from "./ai";
import { parseJsonLoose, progressLine } from "./ai";
import { ROUTER_SYSTEM } from "./prompts";
import type { ProgressEmit, RouterResult } from "./types";

const FALLBACK: RouterResult = {
  scope: "fullstack",
  filesToModify: [],
  rationale: "Fallback to fullstack after router parse failure.",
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
- "frontend_only": UI/CSS/components only
- "backend_only": API routes / db / types only
- "fullstack": both sides, or brand-new app

Rules:
1. If Is Update Mode is false, prefer "fullstack" for any build request.
2. Ambiguous single words that look like app names → conversation (ask them to confirm build).

Return strictly:
{ "scope": "conversation"|"frontend_only"|"backend_only"|"fullstack", "filesToModify": ["/path"], "rationale": "one short sentence" }`;

  const res = await model.generateContent(prompt);
  const parsed = parseJsonLoose<Partial<RouterResult>>(res.response.text(), FALLBACK);

  let result: RouterResult = {
    scope: parsed.scope || FALLBACK.scope,
    filesToModify: Array.isArray(parsed.filesToModify) ? parsed.filesToModify : [],
    rationale: parsed.rationale || FALLBACK.rationale,
  };

  if (!isUpdateMode && result.scope !== "conversation") {
    result = { ...result, scope: "fullstack" };
  }
  if (!isUpdateMode && /^(build|create|make|generate)\b/i.test(latestUserMessage.trim())) {
    result = { ...result, scope: "fullstack" };
  }

  onProgress(
    progressLine(
      "Router",
      `Scope = ${result.scope} — ${result.rationale}`
    )
  );

  return result;
}
