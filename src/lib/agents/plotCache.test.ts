import { describe, it, expect, beforeEach } from "vitest";
import {
  clearPlotCache,
  getCachedPlot,
  plotCacheKey,
  setCachedPlot,
} from "./plotCache";
import type { ArchitecturePlot } from "./types";

const plot: ArchitecturePlot = {
  title: "Landing",
  summary: "Hero CTA",
  decisions: [],
  features: ["hero"],
  dataModel: [],
  apiContracts: [],
  fileTree: ["/app/page.tsx"],
  uiSections: ["hero"],
  risks: [],
  needsApi: false,
  needsDatabase: false,
};

describe("plotCache", () => {
  beforeEach(() => clearPlotCache());

  it("round-trips a plot by key", () => {
    const key = plotCacheKey({
      prompt: "Build a landing page",
      framework: "nextjs",
    });
    expect(getCachedPlot(key)).toBeNull();
    setCachedPlot(key, plot);
    expect(getCachedPlot(key)?.title).toBe("Landing");
  });

  it("different prompts get different keys", () => {
    const a = plotCacheKey({ prompt: "landing", framework: "nextjs" });
    const b = plotCacheKey({ prompt: "notes app", framework: "nextjs" });
    expect(a).not.toBe(b);
  });
});
