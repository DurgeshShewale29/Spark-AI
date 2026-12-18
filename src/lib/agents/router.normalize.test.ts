import { describe, it, expect } from "vitest";
import { normalizeRouterResult } from "./router";

describe("normalizeRouterResult", () => {
  it("defaults invalid scope and non-array filesToModify", () => {
    const r = normalizeRouterResult(
      { scope: "nope" as never, filesToModify: "x" as never, rationale: "" },
      "build something",
      false
    );
    expect(r.scope).toBe("frontend_only");
    expect(r.filesToModify).toEqual([]);
    expect(r.rationale.length).toBeGreaterThan(0);
  });

  it("keeps valid fullstack when user asked for API", () => {
    const r = normalizeRouterResult(
      {
        scope: "fullstack",
        filesToModify: ["/app/api/todos/route.ts"],
        rationale: "needs API",
      },
      "build a todo app with REST API and database",
      false
    );
    expect(r.scope).toBe("fullstack");
    expect(r.filesToModify).toEqual(["/app/api/todos/route.ts"]);
  });

  it("narrows UI-only create asks to frontend_only", () => {
    const r = normalizeRouterResult(
      {
        scope: "fullstack",
        filesToModify: ["/lib/db.ts"],
        rationale: "model invented backend",
      },
      "make a simple landing page with a hero",
      false
    );
    expect(r.scope).toBe("frontend_only");
    expect(r.rationale).toMatch(/frontend_only/i);
  });

  it("does not override conversation", () => {
    const r = normalizeRouterResult(
      { scope: "conversation", filesToModify: [], rationale: "just chatting" },
      "what is react?",
      false
    );
    expect(r.scope).toBe("conversation");
  });
});
