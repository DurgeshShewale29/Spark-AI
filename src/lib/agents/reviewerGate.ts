/**
 * Phase 9 — skip expensive Reviewer LLM call on tiny UI-only diffs.
 */
import type { ArchitecturePlot, RouterResult } from "./types";

export function countFileStarts(xml: string): number {
  return (xml.match(/<FILE_START\b/gi) || []).length;
}

export function shouldSkipReviewer(options: {
  router: RouterResult;
  plot: ArchitecturePlot;
  backendGeneratedCode: string;
  frontendGeneratedCode: string;
  isUpdateMode?: boolean;
}): { skip: boolean; reason: string } {
  const {
    router,
    plot,
    backendGeneratedCode,
    frontendGeneratedCode,
    isUpdateMode,
  } = options;

  const be = (backendGeneratedCode || "").trim();
  const fe = (frontendGeneratedCode || "").trim();
  const total = be.length + fe.length;
  const files = countFileStarts(be) + countFileStarts(fe);

  // Already empty — nothing to review
  if (!be && !fe) {
    return { skip: true, reason: "no specialist output" };
  }

  const uiOnly =
    router.scope === "frontend_only" ||
    (plot.needsApi !== true &&
      plot.needsDatabase !== true &&
      !(plot.apiContracts?.length) &&
      !(plot.dataModel?.length));

  // Tiny frontend-only create/update: skip reviewer
  if (uiOnly && !be && files <= 2 && total > 0 && total < 10_000) {
    return {
      skip: true,
      reason: `tiny UI diff (${files} file(s), ${total} chars)`,
    };
  }

  // Single small file patch on update
  if (isUpdateMode && files === 1 && total < 6_000 && !be) {
    return {
      skip: true,
      reason: `single small UI file (${total} chars)`,
    };
  }

  return { skip: false, reason: "" };
}
