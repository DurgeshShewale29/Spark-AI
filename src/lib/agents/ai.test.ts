import { describe, it, expect } from "vitest";
import { parseJsonLoose, progressLine } from "./ai";

describe("parseJsonLoose", () => {
  it("parses plain JSON", () => {
    expect(parseJsonLoose('{"a":1}', { a: 0 })).toEqual({ a: 1 });
  });

  it("strips markdown fences", () => {
    const raw = "```json\n{\"scope\":\"frontend_only\"}\n```";
    expect(parseJsonLoose(raw, { scope: "x" })).toEqual({
      scope: "frontend_only",
    });
  });

  it("recovers embedded object from prose", () => {
    const raw = 'Sure!\n{"ok":true,"n":2}\nDone.';
    expect(parseJsonLoose(raw, { ok: false })).toEqual({ ok: true, n: 2 });
  });

  it("returns fallback on garbage", () => {
    const fb = { scope: "frontend_only" as const };
    expect(parseJsonLoose("not json at all", fb)).toBe(fb);
  });
});

describe("progressLine", () => {
  it("formats agent progress", () => {
    expect(progressLine("Router", "hi")).toBe("[Agent: Router] hi\n");
  });
});
