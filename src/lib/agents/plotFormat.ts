import type { ArchitecturePlot } from "./types";

export const PLOT_JSON_START = "<<<SPARK_PLOT_JSON>>>";
export const PLOT_JSON_END = "<<<END_SPARK_PLOT_JSON>>>";

export function formatPlotMarkdown(plot: ArchitecturePlot): string {
  const decisions = plot.decisions
    .map((d) => `- **${d.choice}** — ${d.why}`)
    .join("\n");
  const features = plot.features.map((f) => `- ${f}`).join("\n");
  const apis = plot.apiContracts
    .map((a) => `- \`${a.method} ${a.path}\` — ${a.purpose}`)
    .join("\n");
  const files = plot.fileTree.map((f) => `- \`${f}\``).join("\n");
  const ui = plot.uiSections.map((s) => `- ${s}`).join("\n");
  const risks = plot.risks.map((r) => `- ${r}`).join("\n");

  return `# ${plot.title}

${plot.summary}

## Decisions
${decisions || "- (none)"}

## Features
${features || "- (none)"}

## API contracts
${apis || "- (none)"}

## File tree
${files || "- (none)"}

## UI sections
${ui || "- (none)"}

## Risks
${risks || "- (none)"}

## Stack
- Language: ${plot.language || "unspecified"}
- Stack: ${plot.stack || "unspecified"}
- Package manager: ${plot.packageManager || "unspecified"}
- Preview: ${plot.previewKind || "unspecified"}
- Run: ${(plot.runCommands || []).join(" · ") || "(none)"}
- needsApi: ${plot.needsApi === true ? "yes" : "no"}
- needsDatabase: ${plot.needsDatabase === true ? "yes" : "no"}

${PLOT_JSON_START}
${JSON.stringify(plot)}
${PLOT_JSON_END}
`;
}

export function extractPlotFromText(text: string): ArchitecturePlot | null {
  const start = text.indexOf(PLOT_JSON_START);
  const end = text.indexOf(PLOT_JSON_END);
  if (start === -1 || end === -1 || end <= start) return null;
  const raw = text.slice(start + PLOT_JSON_START.length, end).trim();
  try {
    const plot = JSON.parse(raw) as ArchitecturePlot;
    if (!plot || typeof plot.title !== "string") return null;
    return plot;
  } catch {
    return null;
  }
}

/** Hide machine plot payload from the chat bubble. */
export function stripPlotJsonMarkers(text: string): string {
  return text
    .replace(
      new RegExp(`${PLOT_JSON_START}[\\s\\S]*?${PLOT_JSON_END}`, "g"),
      ""
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Normalize a client-supplied seed plot before Accept & build. */
export function normalizeSeedPlot(raw: unknown): ArchitecturePlot | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const title = typeof p.title === "string" ? p.title.trim() : "";
  if (!title) return null;
  return {
    title: title.slice(0, 200),
    summary: typeof p.summary === "string" ? p.summary.slice(0, 2000) : "",
    decisions: Array.isArray(p.decisions) ? (p.decisions as ArchitecturePlot["decisions"]) : [],
    features: Array.isArray(p.features) ? p.features.map(String).slice(0, 40) : [],
    dataModel: Array.isArray(p.dataModel) ? (p.dataModel as ArchitecturePlot["dataModel"]) : [],
    apiContracts: Array.isArray(p.apiContracts)
      ? (p.apiContracts as ArchitecturePlot["apiContracts"])
      : [],
    fileTree: Array.isArray(p.fileTree) ? p.fileTree.map(String).slice(0, 80) : [],
    uiSections: Array.isArray(p.uiSections) ? p.uiSections.map(String).slice(0, 40) : [],
    risks: Array.isArray(p.risks) ? p.risks.map(String).slice(0, 20) : [],
    needsDatabase: typeof p.needsDatabase === "boolean" ? p.needsDatabase : undefined,
    needsApi: typeof p.needsApi === "boolean" ? p.needsApi : undefined,
    language: typeof p.language === "string" ? p.language : undefined,
    stack: typeof p.stack === "string" ? p.stack : undefined,
    packageManager: typeof p.packageManager === "string" ? p.packageManager : undefined,
    runCommands: Array.isArray(p.runCommands)
      ? p.runCommands.map(String).slice(0, 20)
      : undefined,
    previewKind:
      p.previewKind === "webcontainer" ||
      p.previewKind === "terminal_only" ||
      p.previewKind === "static" ||
      p.previewKind === "unsupported_preview"
        ? p.previewKind
        : undefined,
  };
}
