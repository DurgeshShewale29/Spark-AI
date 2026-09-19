import {
  GoogleGenerativeAI,
  type Part,
} from "@google/generative-ai";
import OpenAI from "openai";
import {
  GEMINI_MODELS,
  GROQ_MODEL,
  isGeminiKey,
  isGroqKey,
  withGeminiModelFallback,
} from "@/lib/aiClient";
import type { ChunkLike } from "./types";

export type PromptPart = string | Part;

type ContentInput = string | Part | Array<string | Part>;

export type GenerativeModel = {
  generateContent: (promptParts: ContentInput) => Promise<{ response: { text: () => string } }>;
  generateContentStream: (promptParts: ContentInput) => Promise<{ stream: AsyncIterable<ChunkLike> }>;
};

/** Dual-provider wrapper (Gemini native + Groq OpenAI-compatible). */
export class UniversalAIWrapper {
  private key: string;

  constructor(key: string) {
    this.key = key ? key.trim() : "";
  }

  getGenerativeModel(options: {
    model: string;
    generationConfig?: { responseMimeType?: string };
  }): GenerativeModel {
    const key = this.key;
    const wantsJson = options.generationConfig?.responseMimeType === "application/json";

    if (isGeminiKey(key)) {
      return {
        generateContent: async (promptParts: ContentInput) =>
          withGeminiModelFallback(key, async (modelName) => {
            const genAI = new GoogleGenerativeAI(key);
            const model = genAI.getGenerativeModel({
              model: modelName,
              generationConfig: {
                responseMimeType: wantsJson ? "application/json" : undefined,
              },
            });
            return model.generateContent(promptParts as string | Part[]);
          }),
        generateContentStream: async (promptParts: ContentInput) => {
          let lastError: unknown;
          for (const modelName of GEMINI_MODELS) {
            try {
              const genAI = new GoogleGenerativeAI(key);
              const model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: {
                  responseMimeType: wantsJson ? "application/json" : undefined,
                },
              });
              const streamed = await model.generateContentStream(promptParts as string | Part[]);
              // Wrap iterator so mid-stream parse failures can be caught by callers
              async function* safeStream() {
                try {
                  for await (const chunk of streamed.stream) {
                    yield chunk;
                  }
                } catch (err) {
                  const msg = err instanceof Error ? err.message : String(err);
                  console.warn(
                    `[AI] Gemini mid-stream failure on ${modelName}:`,
                    msg.slice(0, 160)
                  );
                  throw err;
                }
              }
              return { stream: safeStream() };
            } catch (err) {
              lastError = err;
              const msg = err instanceof Error ? err.message : String(err);
              console.warn(
                `[AI] Gemini stream model ${modelName} failed, trying next...`,
                msg.slice(0, 160)
              );
            }
          }
          // Last resort: non-streaming completion
          try {
            const text = await withGeminiModelFallback(key, async (modelName) => {
              const genAI = new GoogleGenerativeAI(key);
              const model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: {
                  responseMimeType: wantsJson ? "application/json" : undefined,
                },
              });
              const result = await model.generateContent(promptParts as string | Part[]);
              return result.response.text() || "";
            });
            async function* once() {
              yield { text: () => text };
            }
            return { stream: once() };
          } catch {
            throw lastError instanceof Error
              ? lastError
              : new Error("All Gemini stream models failed");
          }
        },
      };
    }

    if (isGroqKey(key)) {
      return {
        generateContent: async (promptParts: ContentInput) => {
          const text = flattenParts(promptParts);
          const openai = new OpenAI({
            apiKey: key,
            baseURL: "https://api.groq.com/openai/v1",
          });
          const res = await openai.chat.completions.create({
            model: GROQ_MODEL,
            messages: [{ role: "user", content: text }],
            response_format: wantsJson ? { type: "json_object" } : undefined,
          });
          return { response: { text: () => res.choices[0].message.content || "" } };
        },
        generateContentStream: async (promptParts: ContentInput) => {
          const text = flattenParts(promptParts);
          const openai = new OpenAI({
            apiKey: key,
            baseURL: "https://api.groq.com/openai/v1",
          });
          const stream = await openai.chat.completions.create({
            model: GROQ_MODEL,
            messages: [{ role: "user", content: text }],
            stream: true,
          });
          async function* generate() {
            for await (const chunk of stream) {
              const content = chunk.choices[0]?.delta?.content || "";
              if (content) yield { text: () => content };
            }
          }
          return { stream: generate() };
        },
      };
    }

    throw new Error("Unsupported API key. Use Gemini (AIza...) or Groq (gsk_...).");
  }
}

function flattenParts(promptParts: ContentInput): string {
  if (!Array.isArray(promptParts)) {
    return typeof promptParts === "string" ? promptParts : "[Image omitted for non-Gemini provider]";
  }
  return promptParts
    .map((p) =>
      typeof p === "string"
        ? p
        : "[Image omitted for non-Gemini provider]"
    )
    .join("\n");
}

export function parseJsonLoose<T>(raw: string, fallback: T): T {
  try {
    const clean = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
    try {
      const parsed = JSON.parse(clean);
      return (parsed ?? fallback) as T;
    } catch {
      const start = clean.indexOf("{");
      const end = clean.lastIndexOf("}");
      if (start >= 0 && end > start) {
        const parsed = JSON.parse(clean.slice(start, end + 1));
        return (parsed ?? fallback) as T;
      }
      return fallback;
    }
  } catch {
    return fallback;
  }
}

export function progressLine(agent: string, message: string): string {
  return `[Agent: ${agent}] ${message}\n`;
}
