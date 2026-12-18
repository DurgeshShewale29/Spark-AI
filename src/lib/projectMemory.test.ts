import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROJECT_PREFS,
  formatProjectMemoryBlock,
  makeCheckpointId,
  normalizeCheckpoints,
  normalizeProjectPrefs,
  pushCheckpoint,
  MAX_CHECKPOINTS,
} from "./projectMemory";

describe("projectMemory", () => {
  it("defaults noDbUnlessAsked to true", () => {
    expect(normalizeProjectPrefs(null).noDbUnlessAsked).toBe(true);
    expect(DEFAULT_PROJECT_PREFS.noDbUnlessAsked).toBe(true);
  });

  it("normalizes design tokens and notes", () => {
    const p = normalizeProjectPrefs({
      noDbUnlessAsked: false,
      designTokens: { primary: "#abc", font: "Inter", junk: 1 },
      notes: "use warm tones",
    });
    expect(p.noDbUnlessAsked).toBe(false);
    expect(p.designTokens?.primary).toBe("#abc");
    expect(p.designTokens?.font).toBe("Inter");
    expect((p.designTokens as { junk?: unknown })?.junk).toBeUndefined();
    expect(p.notes).toBe("use warm tones");
  });

  it("formatProjectMemoryBlock is not Hive-branded and honors noDb", () => {
    const block = formatProjectMemoryBlock({ noDbUnlessAsked: true });
    expect(block).toContain("PROJECT MEMORY");
    expect(block).toContain("NOT Hive");
    expect(block).toMatch(/noDbUnlessAsked:\s*true/);
    expect(block).not.toContain("HIVE MIND RULES");
  });

  it("caps checkpoints and keeps newest first", () => {
    let list = normalizeCheckpoints([]);
    for (let i = 0; i < MAX_CHECKPOINTS + 3; i++) {
      list = pushCheckpoint(list, {
        id: makeCheckpointId() + i,
        name: `cp${i}`,
        createdAt: i,
        files: { "/a": String(i) },
      });
    }
    expect(list.length).toBe(MAX_CHECKPOINTS);
    expect(list[0].name).toBe(`cp${MAX_CHECKPOINTS + 2}`);
  });

  it("drops malformed checkpoint entries", () => {
    expect(
      normalizeCheckpoints([
        { id: "ok", name: "n", createdAt: 1, files: { "/x": "1" } },
        { id: 1, name: "bad" },
        null,
      ])
    ).toHaveLength(1);
  });
});
