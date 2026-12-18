import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { assertValidApiKey, getAvailableApiKey, getApiKeyPool } from "./apiKeyManager";

describe("assertValidApiKey", () => {
  it("accepts Gemini and Groq prefixes", () => {
    expect(assertValidApiKey("AIzaSyTestKey1234567890")).toMatch(/^AIza/);
    expect(assertValidApiKey("gsk_testkey1234567890")).toMatch(/^gsk_/);
  });

  it("rejects unknown formats", () => {
    expect(() => assertValidApiKey("sk-openai")).toThrow(/Invalid API key/);
  });
});

describe("getAvailableApiKey / getApiKeyPool", () => {
  let savedGemini: string | undefined;
  let savedGroq: string | undefined;
  let savedAlts: (string | undefined)[] = [];

  beforeEach(() => {
    savedGemini = process.env.GEMINI_API_KEY;
    savedGroq = process.env.GROQ_API_KEY;
    savedAlts = [];
    for (let i = 1; i <= 5; i++) {
      savedAlts[i] = process.env[`API_KEY_ALT_${i}`];
      delete process.env[`API_KEY_ALT_${i}`];
    }
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
  });

  afterEach(() => {
    if (savedGemini !== undefined) process.env.GEMINI_API_KEY = savedGemini;
    else delete process.env.GEMINI_API_KEY;
    if (savedGroq !== undefined) process.env.GROQ_API_KEY = savedGroq;
    else delete process.env.GROQ_API_KEY;
    for (let i = 1; i <= 5; i++) {
      if (savedAlts[i] !== undefined) process.env[`API_KEY_ALT_${i}`] = savedAlts[i]!;
      else delete process.env[`API_KEY_ALT_${i}`];
    }
  });

  it("prefers custom key when valid", () => {
    expect(getAvailableApiKey("AIzaCustom1234567890")).toBe("AIzaCustom1234567890");
  });

  it("prefers Gemini pool over Groq", () => {
    process.env.GEMINI_API_KEY = "AIzaGeminiPrimary0001";
    process.env.GROQ_API_KEY = "gsk_groqSecondary0001";
    const key = getAvailableApiKey();
    expect(key.startsWith("AIza")).toBe(true);
  });

  it("falls back to Groq when no Gemini keys", () => {
    process.env.GROQ_API_KEY = "gsk_onlyGroqKey000001";
    expect(getAvailableApiKey()).toBe("gsk_onlyGroqKey000001");
  });

  it("puts custom key first in pool", () => {
    process.env.GEMINI_API_KEY = "AIzaEnvKey0000000001";
    const pool = getApiKeyPool("AIzaCustomKey00000001");
    expect(pool[0]).toBe("AIzaCustomKey00000001");
    expect(pool).toContain("AIzaEnvKey0000000001");
  });

  it("anon BYOK does not fall through to server pool", () => {
    process.env.GEMINI_API_KEY = "AIzaEnvKey0000000001";
    const pool = getApiKeyPool("AIzaCustomKey00000001", {
      allowServerPool: false,
    });
    expect(pool).toEqual(["AIzaCustomKey00000001"]);
  });

  it("throws when no keys configured", () => {
    expect(() => getAvailableApiKey()).toThrow(/No AI API keys/);
  });
});
