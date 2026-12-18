/** Phase 7 — keep scaffolding minimal unless the user asked for API/DB. */

export function looksUiOnly(prompt: string): boolean {
  const p = prompt.trim().toLowerCase();
  if (!p) return false;
  if (
    /\b(api|database|\bdb\b|crud|persist|mongodb|postgres|auth|login|signup|backend|server route|rest endpoint)\b/.test(
      p
    )
  ) {
    return false;
  }
  if (
    /\b(landing|marketing|portfolio|static page|counter|just a page|ui only|frontend only|hero section)\b/.test(
      p
    )
  ) {
    return true;
  }
  if (
    /\b(build|create|make|generate)\b/.test(p) &&
    /\b(page|landing|button|component|widget|animation)\b/.test(p) &&
    !/\b(app with|full.?stack|saas)\b/.test(p)
  ) {
    return true;
  }
  // Minimal counter / todo without persistence verbs
  if (/\b(counter|clicker|todo list|todos)\b/.test(p) && !/\b(save|persist|api|database)\b/.test(p)) {
    return true;
  }
  return false;
}

export function inferNeedsFromPrompt(prompt: string): {
  needsDatabase: boolean;
  needsApi: boolean;
} {
  const p = prompt.trim().toLowerCase();
  const needsDatabase =
    /\b(database|\bdb\b|persist|crud|mongo|postgres|sqlite|save (data|notes|items)|storage layer|in-memory store|\/lib\/db)\b/.test(
      p
    ) || /\bwith save\b/.test(p);
  const needsApi =
    needsDatabase ||
    /\b(api|endpoint|rest|backend route|server handler|fetch\(['\"]\/api)\b/.test(p);
  return { needsDatabase, needsApi };
}

/** Dangerous Hive rule content that should warn admins. */
export function ruleLooksForceful(content: string): boolean {
  return /\b(always|must|require|force)\b.*\b(mongo|postgres|database|auth|oauth|firebase|supabase|prisma)\b/i.test(
    content
  ) || /\b(always use|must use|must add)\b/i.test(content);
}

/**
 * Deterministic Phase 7 guard: strip unsolicited /lib/db.ts and /app/api FILE blocks
 * when the plot does not need API/DB (models can still try to invent them).
 */
export function stripUnsolicitedBackendXml(
  text: string,
  options: { needsDatabase?: boolean; needsApi?: boolean }
): string {
  let out = text;
  if (!options.needsDatabase) {
    out = out.replace(
      /<FILE_START\s+path=["']?\/?(?:lib\/)?db\.ts["']?\s*>[\s\S]*?<\/FILE_END>/gi,
      ""
    );
  }
  if (!options.needsApi) {
    out = out.replace(
      /<FILE_START\s+path=["']?\/?app\/api\/[^"'>]+["']?\s*>[\s\S]*?<\/FILE_END>/gi,
      ""
    );
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}
