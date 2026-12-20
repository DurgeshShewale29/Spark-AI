import { ruleLooksForceful } from "@/lib/agents/restraint";

export const HIVE_RULE_MAX_LEN = 800;

export type SanitizeHiveResult =
  | { ok: true; content: string; enforcement: "strict" | "suggestion" }
  | { ok: false; error: string };

const INJECTION =
  /(<\s*\/?\s*(FILE_START|FILE_END|NEW_RULE|SYSTEM)\b)|(\bSYSTEM\s*:)|(\bignore (all|previous) instructions\b)|(\byou are now\b)/i;

/** Sanitize Hive rule content before persist — length, injection, forceful→suggestion. */
export function sanitizeHiveRule(input: {
  content: unknown;
  enforcement?: unknown;
}): SanitizeHiveResult {
  if (typeof input.content !== "string") {
    return { ok: false, error: "Rule content is required." };
  }
  const content = input.content
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim();

  if (!content) return { ok: false, error: "Rule content is empty." };
  if (content.length > HIVE_RULE_MAX_LEN) {
    return {
      ok: false,
      error: `Rule exceeds ${HIVE_RULE_MAX_LEN} characters.`,
    };
  }
  if (INJECTION.test(content)) {
    return {
      ok: false,
      error: "Rule looks like prompt-injection / XML control markup.",
    };
  }

  let enforcement: "strict" | "suggestion" =
    input.enforcement === "strict" ? "strict" : "suggestion";

  if (enforcement === "strict" && ruleLooksForceful(content)) {
    enforcement = "suggestion";
  }

  return { ok: true, content, enforcement };
}
