import { describe, it, expect } from "vitest";
import { formatPlotMarkdown, extractPlotFromText } from "./plotFormat";
import type { ArchitecturePlot } from "./types";

const plot: ArchitecturePlot = {
  title: "Demo App",
  summary: "A tiny demo",
  decisions: [{ choice: "In-memory db", why: "WC limits" }],
  features: ["List"],
  dataModel: [{ name: "items", fields: ["id"] }],
  apiContracts: [{ method: "GET", path: "/api/items", purpose: "List" }],
  fileTree: ["/app/page.tsx"],
  uiSections: ["Main"],
  risks: ["Scope"],
};

describe("plotFormat", () => {
  it("round-trips plot JSON markers", () => {
    const md = formatPlotMarkdown(plot);
    expect(md).toContain("# Demo App");
    expect(md).toContain("<<<SPARK_PLOT_JSON>>>");
    const extracted = extractPlotFromText(md);
    expect(extracted?.title).toBe("Demo App");
    expect(extracted?.fileTree).toContain("/app/page.tsx");
  });
});
