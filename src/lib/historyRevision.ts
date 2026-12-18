/**
 * Phase 10 — helpers for conflict-safe ChatHistory revisions.
 */

/** Build a Mongo filter that treats missing revision as 0 (legacy docs). */
export function revisionMatchFilter(currentRev: number): Record<string, unknown> {
  if (currentRev === 0) {
    return {
      $or: [{ revision: 0 }, { revision: { $exists: false } }, { revision: null }],
    };
  }
  return { revision: currentRev };
}

export function nextRevision(currentRev: number): number {
  return (Number.isFinite(currentRev) ? currentRev : 0) + 1;
}

export function normalizeRevision(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
