import { describe, it, expect } from "vitest";
import { computePatchSet, formatLineDiff, patchSummary } from "./patchReview";

describe("computePatchSet", () => {
  it("detects creates, updates, and deletes", () => {
    const set = computePatchSet(
      { "/a.ts": "old", "/gone.ts": "x" },
      { "/a.ts": "new", "/b.ts": "fresh" },
      ["gone.ts"]
    );
    expect(set.changes.map((c) => `${c.kind}:${c.path}`).sort()).toEqual([
      "create:/b.ts",
      "delete:/gone.ts",
      "update:/a.ts",
    ]);
    expect(set.nextFiles["/a.ts"]).toBe("new");
    expect(set.nextFiles["/b.ts"]).toBe("fresh");
    expect(set.nextFiles["/gone.ts"]).toBeUndefined();
  });

  it("ignores unchanged files", () => {
    const set = computePatchSet({ "/a.ts": "same" }, { "/a.ts": "same" }, []);
    expect(set.changes).toEqual([]);
  });
});

describe("formatLineDiff / patchSummary", () => {
  it("marks add and delete lines", () => {
    const lines = formatLineDiff("a\nb", "a\nc");
    expect(lines.some((l) => l.type === "del" && l.text === "b")).toBe(true);
    expect(lines.some((l) => l.type === "add" && l.text === "c")).toBe(true);
  });

  it("summarizes change counts", () => {
    const set = computePatchSet({}, { "/x.ts": "1" }, []);
    expect(patchSummary(set)).toMatch(/1 new/);
  });
});
