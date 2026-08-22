import { GoogleGenerativeAI } from "@google/generative-ai";
import OpenAI from "openai";

/** Prefer stable flash models; fallbacks help when one model is overloaded (503). */
export const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
] as const;

export const GEMINI_MODEL = GEMINI_MODELS[0];
export const GROQ_MODEL = "llama-3.3-70b-versatile";

export function isGeminiKey(key: string) {
  return key.startsWith("AIza");
}

export function isGroqKey(key: string) {
  return key.startsWith("gsk_");
}

function isRetryableModelError(message: string) {
  return (
    message.includes("503") ||
    message.includes("high demand") ||
    message.includes("UNAVAILABLE") ||
    message.includes("404") ||
    message.includes("not found") ||
    message.includes("no longer available")
  );
}

/** Try Gemini models in order until one succeeds. */
export async function withGeminiModelFallback<T>(
  apiKey: string,
  run: (modelName: string) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (const modelName of GEMINI_MODELS) {
    try {
      return await run(modelName);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!isRetryableModelError(msg)) throw err;
      console.warn(`[AI] Gemini model ${modelName} failed, trying next...`, msg.slice(0, 160));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini model fallbacks failed");
}

/** Simple non-streaming text completion for enhance/copilot. */
export async function completeText(options: {
  apiKey: string;
  system?: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
}): Promise<string> {
  const { apiKey, system, user, maxTokens = 1024, temperature, json } = options;

  if (isGeminiKey(apiKey)) {
    const prompt = system ? `${system}\n\n${user}` : user;
    return withGeminiModelFallback(apiKey, async (modelName) => {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature,
          responseMimeType: json ? "application/json" : undefined,
        },
      });
      const result = await model.generateContent(prompt);
      return result.response.text() || "";
    });
  }

  if (isGroqKey(apiKey)) {
    const openai = new OpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1",
    });
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
    if (system) messages.push({ role: "system", content: system });
    messages.push({ role: "user", content: user });
    const res = await openai.chat.completions.create({
      model: GROQ_MODEL,
      messages,
      max_tokens: maxTokens,
      temperature,
      response_format: json ? { type: "json_object" } : undefined,
    });
    return res.choices[0]?.message?.content || "";
  }

  throw new Error("Unsupported API key type. Use a Gemini (AIza...) or Groq (gsk_...) key.");
}
