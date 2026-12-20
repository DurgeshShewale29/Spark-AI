import { describe, it, expect } from "vitest";
import {
  normalizeRevision,
  nextRevision,
  revisionMatchFilter,
} from "./historyRevision";

describe("historyRevision", () => {
  it("normalizes and increments", () => {
    expect(normalizeRevision(undefined)).toBe(0);
    expect(normalizeRevision(3)).toBe(3);
    expect(nextRevision(0)).toBe(1);
    expect(nextRevision(4)).toBe(5);
  });

  it("matches legacy missing revision as 0", () => {
    const f = revisionMatchFilter(0);
    expect(f).toHaveProperty("$or");
    expect(revisionMatchFilter(2)).toEqual({ revision: 2 });
  });

  it("client save should prefer prior history revision over overwritten session", () => {
    // Mirrors page.tsx saveHistory: never derive revision from a newHistory entry
    // that dropped the field (would send 0 and 409 against cloud).
    const priorHistory = [{ id: "c1", revision: 3 }];
    const newHistoryOverwritten: { id: string; revision?: number }[] = [
      { id: "c1" },
    ]; // revision omitted
    const chatToSave: { id: string; revision?: number } = { id: "c1" };
    const revision =
      typeof chatToSave.revision === "number"
        ? chatToSave.revision
        : priorHistory.find((h) => h.id === chatToSave.id)?.revision ?? 0;
    const buggy =
      typeof chatToSave.revision === "number"
        ? chatToSave.revision
        : newHistoryOverwritten.find((h) => h.id === chatToSave.id)?.revision ??
          0;
    expect(revision).toBe(3);
    expect(buggy).toBe(0);
  });
});
