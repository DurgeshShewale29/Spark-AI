import { describe, it, expect } from "vitest";
import { plotIsWebContainer, stackPathHints } from "./stackPaths";
import type { ArchitecturePlot } from "./types";

const basePlot = (over: Partial<ArchitecturePlot> = {}): ArchitecturePlot => ({
  title: "T",
  summary: "S",
  decisions: [],
  features: [],
  dataModel: [],
  apiContracts: [],
  fileTree: [],
  uiSections: [],
  risks: [],
  ...over,
});

describe("plotIsWebContainer", () => {
  it("respects previewKind terminal_only", () => {
    expect(
      plotIsWebContainer(basePlot({ previewKind: "terminal_only" }), {
        webcontainer: true,
      })
    ).toBe(false);
  });

  it("falls back to profile.webcontainer", () => {
    expect(
      plotIsWebContainer(basePlot({}), { webcontainer: false })
    ).toBe(false);
    expect(
      plotIsWebContainer(basePlot({}), { webcontainer: true })
    ).toBe(true);
  });
});

describe("stackPathHints", () => {
  it("maps next app router", () => {
    const h = stackPathHints(basePlot({ stack: "nextjs-app-router" }));
    expect(h.stackKey).toBe("nextjs");
    expect(h.mainUi).toBe("/app/page.tsx");
  });

  it("maps react vite", () => {
    const h = stackPathHints(basePlot({ stack: "react-vite" }));
    expect(h.stackKey).toBe("react-vite");
    expect(h.mainUi).toBe("/src/App.tsx");
  });

  it("maps python without Next paths", () => {
    const h = stackPathHints(
      basePlot({ language: "python", stack: "fastapi", previewKind: "terminal_only" })
    );
    expect(h.stackKey).toBe("python");
    expect(h.notes).not.toMatch(/App Router/);
  });
});
