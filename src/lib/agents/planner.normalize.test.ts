import { describe, it, expect } from "vitest";
import { normalizePlannerPlot } from "./planner";

describe("normalizePlannerPlot", () => {
  it("clears invented DB/API for UI-only frontend_only asks", () => {
    const plot = normalizePlannerPlot(
      {
        title: "Landing",
        summary: "hero page",
        needsDatabase: true,
        needsApi: true,
        dataModel: [{ name: "User", fields: ["id"] }],
        apiContracts: [{ method: "GET", path: "/api/x", purpose: "x" }],
        fileTree: ["/app/page.tsx", "/lib/db.ts", "/app/api/x/route.ts"],
      },
      { scope: "frontend_only" },
      "build a pretty landing page"
    );
    expect(plot.needsDatabase).toBe(false);
    expect(plot.needsApi).toBe(false);
    expect(plot.dataModel).toEqual([]);
    expect(plot.apiContracts).toEqual([]);
    expect(plot.fileTree).not.toContain("/lib/db.ts");
    expect(plot.fileTree).toContain("/app/page.tsx");
  });

  it("keeps needsDatabase when the prompt asks for persistence", () => {
    const plot = normalizePlannerPlot(
      {
        title: "Notes",
        needsDatabase: true,
        needsApi: true,
        dataModel: [{ name: "Note", fields: ["id", "body"] }],
        apiContracts: [{ method: "POST", path: "/api/notes", purpose: "create" }],
        fileTree: ["/lib/db.ts", "/app/api/notes/route.ts"],
      },
      { scope: "fullstack" },
      "notes app with database CRUD and API"
    );
    expect(plot.needsDatabase).toBe(true);
    expect(plot.needsApi).toBe(true);
    expect(plot.fileTree).toContain("/lib/db.ts");
  });

  it("fills defaults from project profile", () => {
    const plot = normalizePlannerPlot(
      { title: "Py" },
      { scope: "frontend_only" },
      "hello world script",
      {
        language: "python",
        stack: "python-cli",
        packageManager: "pip",
        runCommands: ["python main.py"],
        previewKind: "terminal_only",
      }
    );
    expect(plot.language).toBe("python");
    expect(plot.previewKind).toBe("terminal_only");
    expect(plot.runCommands).toEqual(["python main.py"]);
  });
});
