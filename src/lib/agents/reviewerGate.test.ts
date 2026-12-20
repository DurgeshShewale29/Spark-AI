import { describe, it, expect } from "vitest";
import { shouldSkipReviewer, countFileStarts } from "./reviewerGate";
import type { ArchitecturePlot, RouterResult } from "./types";

const plotUi: ArchitecturePlot = {
  title: "UI",
  summary: "s",
  decisions: [],
  features: [],
  dataModel: [],
  apiContracts: [],
  fileTree: [],
  uiSections: [],
  risks: [],
  needsApi: false,
  needsDatabase: false,
};

const routerFe: RouterResult = {
  scope: "frontend_only",
  filesToModify: [],
  rationale: "ui",
};

describe("shouldSkipReviewer", () => {
  it("skips tiny frontend-only output", () => {
    const fe = `<FILE_START path="/app/page.tsx">\nexport default function Page(){return <div/>}\n</FILE_END>`;
    const r = shouldSkipReviewer({
      router: routerFe,
      plot: plotUi,
      backendGeneratedCode: "",
      frontendGeneratedCode: fe,
    });
    expect(r.skip).toBe(true);
    expect(countFileStarts(fe)).toBe(1);
  });

  it("does not skip when backend XML present", () => {
    const be = `<FILE_START path="/lib/db.ts">\nexport {}\n</FILE_END>`;
    const fe = `<FILE_START path="/app/page.tsx">\nx\n</FILE_END>`;
    const r = shouldSkipReviewer({
      router: { scope: "fullstack", filesToModify: [], rationale: "x" },
      plot: { ...plotUi, needsDatabase: true },
      backendGeneratedCode: be,
      frontendGeneratedCode: fe,
    });
    expect(r.skip).toBe(false);
  });
});
