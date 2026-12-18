import { isGeminiKey, isGroqKey } from "@/lib/aiClient";

export function assertValidApiKey(key: string): string {
  const trimmed = key.trim();
  if (!isGeminiKey(trimmed) && !isGroqKey(trimmed)) {
    throw new Error("Invalid API key. Use a Gemini (AIza...) or Groq (gsk_...) key.");
  }
  return trimmed;
}

function collectKeys(): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();

  const add = (raw?: string | null) => {
    if (!raw) return;
    try {
      const key = assertValidApiKey(raw);
      if (seen.has(key)) return;
      seen.add(key);
      keys.push(key);
    } catch {
      // skip malformed env values
    }
  };

  // Prefer Gemini first, then Groq
  add(process.env.GEMINI_API_KEY);
  for (let i = 1; i <= 20; i++) add(process.env[`API_KEY_ALT_${i}`]);
  add(process.env.GROQ_API_KEY);

  return keys;
}

/** Prefer Gemini pool; only use Groq if no Gemini keys exist. */
export function getAvailableApiKey(customKey?: string | null): string {
  if (customKey?.trim()) return assertValidApiKey(customKey);

  const keys = collectKeys();
  if (keys.length === 0) {
    throw new Error(
      "CRITICAL: No AI API keys found. Set GEMINI_API_KEY (AIza...) or GROQ_API_KEY (gsk_...) in .env.local"
    );
  }

  const gemini = keys.filter(isGeminiKey);
  const pool = gemini.length > 0 ? gemini : keys.filter(isGroqKey);
  return pool[Math.floor(Math.random() * pool.length)]!;
}

/**
 * Ordered pool for generate key rotation: custom → Gemini → Groq.
 * When `allowServerPool` is false (anonymous BYOK), only the client key is used —
 * never fall through to shared env keys.
 */
export function getApiKeyPool(
  customKey?: string | null,
  options?: { allowServerPool?: boolean }
): string[] {
  const allowServer = options?.allowServerPool !== false;
  const pool = allowServer ? collectKeys() : [];
  if (!customKey?.trim()) return pool;

  const custom = assertValidApiKey(customKey);
  if (!allowServer) return [custom];
  return [custom, ...pool.filter((k) => k !== custom)];
}
