import type { GenerativeModel } from "./ai";
import { progressLine } from "./ai";
import { CHAT_SYSTEM } from "./prompts";
import type { PipelineStreamResult, ProgressEmit } from "./types";

export async function runChatAgent(options: {
  model: GenerativeModel;
  finalPromptText: string;
  onProgress: ProgressEmit;
}): Promise<PipelineStreamResult> {
  const { model, finalPromptText, onProgress } = options;

  onProgress(progressLine("Chat", "Responding without code changes…"));

  const prompt = `${CHAT_SYSTEM}

${finalPromptText}

USER INTENT: conversation / advice / clarification.
Respond in markdown. NO file XML tags.`;

  return model.generateContentStream(prompt);
}
