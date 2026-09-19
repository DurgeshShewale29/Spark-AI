import { describe, it, expect } from "vitest";
import {
  listFiles,
  readFile,
  applyPatch,
  executeTool,
  dirtyFilesToXml,
  type ToolContext,
} from "./tools";
import type { ArchitecturePlot } from "./types";

const emptyPlot: ArchitecturePlot = {
  title: "T",
  summary: "S",
  decisions: [],
  features: [],
  dataModel: [],
  apiContracts: [],
  fileTree: [],
  uiSections: [],
  risks: [],
};

describe("file tools", () => {
  it("lists and reads files", () => {
    const files = { "/app/page.tsx": "hello", "/lib/db.ts": "export {}" };
    expect(listFiles(files)).toContain("/app/page.tsx");
    expect(readFile(files, "app/page.tsx")).toContain("hello");
  });

  it("rejects path traversal", () => {
    const files = { "/app/page.tsx": "x" };
    expect(readFile(files, "../secret")).toMatch(/Invalid path/);
  });

  it("apply_patch dirties paths and emits FILE_START xml", () => {
    const ctx: ToolContext = {
      files: { "/app/page.tsx": "old" },
      plot: emptyPlot,
      runtimeErrors: [],
      dirtyPaths: new Set(),
    };
    expect(applyPatch(ctx, "/app/page.tsx", "new content")).toMatch(/^OK/);
    expect(ctx.files["/app/page.tsx"]).toBe("new content");
    const xml = dirtyFilesToXml(ctx);
    expect(xml).toContain('<FILE_START path="/app/page.tsx">');
    expect(xml).toContain("new content");
    expect(xml).toContain("</FILE_END>");
  });

  it("executeTool finish returns summary", () => {
    const ctx: ToolContext = {
      files: {},
      plot: emptyPlot,
      runtimeErrors: ["boom"],
      dirtyPaths: new Set(),
    };
    expect(executeTool(ctx, { action: "get_runtime_errors" })).toMatch(/boom/);
    expect(executeTool(ctx, { action: "finish", summary: "done" })).toBe("done");
  });
});
