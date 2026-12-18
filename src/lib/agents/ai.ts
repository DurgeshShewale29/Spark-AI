import {
  GoogleGenerativeAI,
  type Part,
} from "@google/generative-ai";
import OpenAI from "openai";
import {
  GEMINI_MODELS,
  GROQ_MODEL,
  geminiModelsForTier,
  isGeminiKey,
  isGroqKey,
  resolveModelTier,
  withGeminiModelFallback,
} from "@/lib/aiClient";
import type { ChunkLike } from "./types";

export type PromptPart = string | Part;

type ContentInput = string | Part | Array<string | Part>;

export type GenerativeModel = {
  generateContent: (
    promptParts: ContentInput
  ) => Promise<{ response: { text: () => string } }>;
  generateContentStream: (
    promptParts: ContentInput
  ) => Promise<{ stream: AsyncIterable<ChunkLike> }>;
};

function abortError(): Error {
  const err = new Error("Generation stopped by user");
  err.name = "AbortError";
  return err;
}

/** Reject immediately when aborted; also race so Stop unblocks even if provider ignores signal. */
export async function withAbortSignal<T>(
  signal: AbortSignal | undefined,
  work: () => Promise<T>
): Promise<T> {
  if (!signal) return work();
  if (signal.aborted) throw abortError();

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    work().then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) reject(abortError());
        else resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

async function* abortableAsyncIterable<T>(
  source: AsyncIterable<T>,
  signal?: AbortSignal
): AsyncGenerator<T> {
  for await (const item of source) {
    if (signal?.aborted) throw abortError();
    yield item;
  }
}

/** Dual-provider wrapper (Gemini native + Groq OpenAI-compatible). */
export class UniversalAIWrapper {
  private key: string;
  private signal?: AbortSignal;

  constructor(key: string, signal?: AbortSignal) {
    this.key = key ? key.trim() : "";
    this.signal = signal;
  }

  getGenerativeModel(options: {
    model: string;
    generationConfig?: { responseMimeType?: string };
  }): GenerativeModel {
    const key = this.key;
    const signal = this.signal;
    const wantsJson = options.generationConfig?.responseMimeType === "application/json";
    const tier = resolveModelTier(options.model);
    const geminiList = geminiModelsForTier(tier);

    if (isGeminiKey(key)) {
      return {
        generateContent: async (promptParts: ContentInput) =>
          withAbortSignal(signal, () =>
            withGeminiModelFallback(
              key,
              async (modelName) => {
                if (signal?.aborted) throw abortError();
                const genAI = new GoogleGenerativeAI(key);
                const model = genAI.getGenerativeModel({
                  model: modelName,
                  generationConfig: {
                    responseMimeType: wantsJson ? "application/json" : undefined,
                  },
                });
                return model.generateContent(promptParts as string | Part[], {
                  signal,
                });
              },
              tier
            )
          ),
        generateContentStream: async (promptParts: ContentInput) => {
          let lastError: unknown;
          for (const modelName of geminiList.length ? geminiList : GEMINI_MODELS) {
            try {
              if (signal?.aborted) throw abortError();
              const genAI = new GoogleGenerativeAI(key);
              const model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: {
                  responseMimeType: wantsJson ? "application/json" : undefined,
                },
              });
              const streamed = await model.generateContentStream(
                promptParts as string | Part[],
                { signal }
              );
              async function* safeStream() {
                try {
                  for await (const chunk of abortableAsyncIterable(
                    streamed.stream,
                    signal
                  )) {
                    yield chunk;
                  }
                } catch (err) {
                  if (err instanceof Error && err.name === "AbortError") throw err;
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
              if (err instanceof Error && err.name === "AbortError") throw err;
              lastError = err;
              const msg = err instanceof Error ? err.message : String(err);
              console.warn(
                `[AI] Gemini stream model ${modelName} failed, trying next...`,
                msg.slice(0, 160)
              );
            }
          }
          try {
            const text = await withAbortSignal(signal, () =>
              withGeminiModelFallback(key, async (modelName) => {
                const genAI = new GoogleGenerativeAI(key);
                const model = genAI.getGenerativeModel({
                  model: modelName,
                  generationConfig: {
                    responseMimeType: wantsJson ? "application/json" : undefined,
                  },
                });
                const result = await model.generateContent(
                  promptParts as string | Part[],
                  { signal }
                );
                return result.response.text() || "";
              })
            );
            async function* once() {
              yield { text: () => text };
            }
            return { stream: once() };
          } catch (err) {
            if (err instanceof Error && err.name === "AbortError") throw err;
            throw lastError instanceof Error
              ? lastError
              : new Error("All Gemini stream models failed");
          }
        },
      };
    }

    if (isGroqKey(key)) {
      return {
        generateContent: async (promptParts: ContentInput) =>
          withAbortSignal(signal, async () => {
            const text = flattenParts(promptParts);
            const openai = new OpenAI({
              apiKey: key,
              baseURL: "https://api.groq.com/openai/v1",
            });
            const res = await openai.chat.completions.create(
              {
                model: GROQ_MODEL,
                messages: [{ role: "user", content: text }],
                response_format: wantsJson ? { type: "json_object" } : undefined,
              },
              { signal }
            );
            return {
              response: { text: () => res.choices[0]?.message?.content || "" },
            };
          }),
        generateContentStream: async (promptParts: ContentInput) => {
          const text = flattenParts(promptParts);
          const openai = new OpenAI({
            apiKey: key,
            baseURL: "https://api.groq.com/openai/v1",
          });
          const stream = await openai.chat.completions.create(
            {
              model: GROQ_MODEL,
              messages: [{ role: "user", content: text }],
              stream: true,
            },
            { signal }
          );
          async function* generate() {
            for await (const chunk of abortableAsyncIterable(stream, signal)) {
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
    return typeof promptParts === "string"
      ? promptParts
      : "[Image omitted — Groq cannot read screenshots; use a Gemini key or describe the UI in text]";
  }
  const hasImage = promptParts.some((p) => typeof p !== "string");
  const text = promptParts
    .map((p) =>
      typeof p === "string"
        ? p
        : "[Image omitted — Groq cannot read screenshots; use a Gemini key or describe the UI in text]"
    )
    .join("\n");
  return hasImage
    ? `${text}\n\n(Vision degrade: images were attached but this provider only received text placeholders.)`
    : text;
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
