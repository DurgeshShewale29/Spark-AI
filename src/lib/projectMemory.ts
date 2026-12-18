/** Phase 13 — per-project memory & named checkpoints (not Hive). */

export type ProjectDesignTokens = {
  primary?: string;
  font?: string;
  radius?: string;
  notes?: string;
};

export type ProjectPrefs = {
  /** Default true — bias planner/restraint away from DB/API unless the user asks. */
  noDbUnlessAsked?: boolean;
  designTokens?: ProjectDesignTokens;
  /** Free-form project notes the agent should honor for this chat only. */
  notes?: string;
};

export type ProjectCheckpoint = {
  id: string;
  name: string;
  createdAt: number;
  files: Record<string, string>;
  /** Optional message index when saved (informational; restore does not truncate chat). */
  messageIndex?: number;
};

export const DEFAULT_PROJECT_PREFS: ProjectPrefs = {
  noDbUnlessAsked: true,
};

export const MAX_CHECKPOINTS = 10;

export function normalizeProjectPrefs(raw: unknown): ProjectPrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PROJECT_PREFS };
  const o = raw as Record<string, unknown>;
  const tokens =
    o.designTokens && typeof o.designTokens === "object"
      ? (o.designTokens as ProjectDesignTokens)
      : undefined;
  return {
    noDbUnlessAsked:
      typeof o.noDbUnlessAsked === "boolean"
        ? o.noDbUnlessAsked
        : DEFAULT_PROJECT_PREFS.noDbUnlessAsked,
    designTokens: tokens
      ? {
          primary: typeof tokens.primary === "string" ? tokens.primary : undefined,
          font: typeof tokens.font === "string" ? tokens.font : undefined,
          radius: typeof tokens.radius === "string" ? tokens.radius : undefined,
          notes: typeof tokens.notes === "string" ? tokens.notes : undefined,
        }
      : undefined,
    notes: typeof o.notes === "string" ? o.notes : undefined,
  };
}

export function normalizeCheckpoints(raw: unknown): ProjectCheckpoint[] {
  if (!Array.isArray(raw)) return [];
  const out: ProjectCheckpoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    if (typeof c.id !== "string" || typeof c.name !== "string") continue;
    if (typeof c.createdAt !== "number") continue;
    if (!c.files || typeof c.files !== "object") continue;
    out.push({
      id: c.id,
      name: c.name.slice(0, 80),
      createdAt: c.createdAt,
      files: c.files as Record<string, string>,
      messageIndex:
        typeof c.messageIndex === "number" ? c.messageIndex : undefined,
    });
  }
  return out.slice(0, MAX_CHECKPOINTS);
}

export function makeCheckpointId(): string {
  return `cp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Insert newest-first; drop oldest beyond cap. */
export function pushCheckpoint(
  existing: ProjectCheckpoint[],
  next: ProjectCheckpoint
): ProjectCheckpoint[] {
  return [next, ...existing.filter((c) => c.id !== next.id)].slice(
    0,
    MAX_CHECKPOINTS
  );
}

/** Format for generate system prompt — separate from Hive. */
export function formatProjectMemoryBlock(prefs: ProjectPrefs | null | undefined): string {
  const p = normalizeProjectPrefs(prefs);
  const lines: string[] = [
    "",
    "PROJECT MEMORY (this chat only — NOT Hive Mind global rules):",
  ];
  if (p.noDbUnlessAsked !== false) {
    lines.push(
      "- noDbUnlessAsked: true — do NOT add /lib/db.ts, API routes, auth, or persistence unless the user explicitly asks."
    );
  } else {
    lines.push(
      "- noDbUnlessAsked: false — DB/API allowed when the plot reasonably needs them."
    );
  }
  const t = p.designTokens;
  if (t && (t.primary || t.font || t.radius || t.notes)) {
    lines.push("- design tokens:");
    if (t.primary) lines.push(`  - primary: ${t.primary}`);
    if (t.font) lines.push(`  - font: ${t.font}`);
    if (t.radius) lines.push(`  - radius: ${t.radius}`);
    if (t.notes) lines.push(`  - notes: ${t.notes}`);
  }
  if (p.notes?.trim()) {
    lines.push(`- notes: ${p.notes.trim().slice(0, 2000)}`);
  }
  return lines.join("\n");
}
