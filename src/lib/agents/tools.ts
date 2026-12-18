import type { ArchitecturePlot } from "./types";
import { retrieveCodeContext } from "@/lib/codebaseRag";

export type ToolName =
  | "list_files"
  | "read_file"
  | "search_code"
  | "apply_patch"
  | "update_plot"
  | "get_runtime_errors"
  | "finish";

export type ToolCall = {
  action: ToolName;
  path?: string;
  content?: string;
  /** search_code query (falls back to summary) */
  query?: string;
  plot?: Partial<ArchitecturePlot>;
  summary?: string;
};

export type ToolContext = {
  files: Record<string, string>;
  plot: ArchitecturePlot;
  runtimeErrors: string[];
  dirtyPaths: Set<string>;
  /** When set, apply_patch may only touch these paths (surgical fix/debug). */
  allowedPaths?: Set<string>;
};

export function normalizePath(path: string): string {
  const p = path.trim().replace(/\\/g, "/");
  if (!p || p.includes("\0") || /(^|\/)\.\.(\/|$)/.test(p)) {
    throw new Error(`Invalid path: ${path}`);
  }
  return p.startsWith("/") ? p : `/${p}`;
}

const ALLOWED_ACTIONS = new Set<ToolName>([
  "list_files",
  "read_file",
  "search_code",
  "apply_patch",
  "update_plot",
  "get_runtime_errors",
  "finish",
]);

export function normalizeToolCall(raw: unknown): ToolCall {
  if (!raw || typeof raw !== "object") {
    return { action: "finish", summary: "Invalid tool call — finishing." };
  }
  const rec = raw as Record<string, unknown>;
  const actionRaw = String(rec.action || "finish");
  const action = ALLOWED_ACTIONS.has(actionRaw as ToolName)
    ? (actionRaw as ToolName)
    : "finish";
  return {
    action,
    path: typeof rec.path === "string" ? rec.path : undefined,
    content: typeof rec.content === "string" ? rec.content : undefined,
    query: typeof rec.query === "string" ? rec.query : undefined,
    plot:
      rec.plot && typeof rec.plot === "object"
        ? (rec.plot as ToolCall["plot"])
        : undefined,
    summary: typeof rec.summary === "string" ? rec.summary : undefined,
  };
}

/** Phase 8: semantic/lexical search over the in-memory project. */
export function searchCode(
  files: Record<string, string>,
  query: string,
  k = 6
): string {
  const q = (query || "").trim();
  if (!q) return "ERROR: search_code requires query";
  const result = retrieveCodeContext({
    query: q,
    files,
    k,
    maxChars: 14_000,
  });
  if (!result.chunks.length) {
    return `No chunks matched for: ${q}\nHint: try list_files / read_file for exact paths.`;
  }
  return result.contextBlock;
}

export function listFiles(files: Record<string, string>, prefix = ""): string[] {
  const keys = Object.keys(files).sort();
  if (!prefix) return keys;
  try {
    const p = normalizePath(prefix);
    return keys.filter((k) => k === p || k.startsWith(p.endsWith("/") ? p : `${p}/`));
  } catch {
    return [];
  }
}

export function readFile(files: Record<string, string>, path: string): string {
  try {
    const p = normalizePath(path);
    if (!(p in files)) return `ERROR: file not found: ${p}`;
    const content = files[p] || "";
    if (content.length > 12000) {
      return content.slice(0, 12000) + "\n\n… [truncated]";
    }
    return content;
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : String(e)}`;
  }
}

export function applyPatch(
  ctx: ToolContext,
  path: string,
  content: string
): string {
  try {
    const p = normalizePath(path);
    if (typeof content !== "string") {
      return `ERROR: apply_patch requires string content for ${p}`;
    }
    if (ctx.allowedPaths && ctx.allowedPaths.size > 0) {
      const ok =
        ctx.allowedPaths.has(p) ||
        [...ctx.allowedPaths].some(
          (a) => p === a || p.endsWith(a) || a.endsWith(p)
        );
      if (!ok) {
        return `ERROR: path ${p} is outside the surgical allow-list (${[...ctx.allowedPaths].join(", ")}). Touch only listed files.`;
      }
    }
    // Cap single-file writes to keep responses bounded
    const body = content.length > 200_000 ? content.slice(0, 200_000) : content;
    ctx.files[p] = body;
    ctx.dirtyPaths.add(p);
    return `OK: wrote ${p} (${body.length} chars)`;
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : String(e)}`;
  }
}

export function updatePlot(
  ctx: ToolContext,
  partial: Partial<ArchitecturePlot>
): string {
  ctx.plot = {
    ...ctx.plot,
    ...partial,
    decisions: partial.decisions ?? ctx.plot.decisions,
    features: partial.features ?? ctx.plot.features,
    dataModel: partial.dataModel ?? ctx.plot.dataModel,
    apiContracts: partial.apiContracts ?? ctx.plot.apiContracts,
    fileTree: partial.fileTree ?? ctx.plot.fileTree,
    uiSections: partial.uiSections ?? ctx.plot.uiSections,
    risks: partial.risks ?? ctx.plot.risks,
  };
  return `OK: plot updated — ${ctx.plot.title}`;
}

export function getRuntimeErrors(errors: string[]): string {
  if (!errors.length) return "No runtime/compile errors captured.";
  return errors
    .slice(0, 8)
    .map((e, i) => `${i + 1}. ${e.slice(0, 2000)}`)
    .join("\n\n");
}

/** Emit FILE_START blocks for dirty paths (WebContainer apply path). */
export function dirtyFilesToXml(ctx: ToolContext): string {
  const paths = [...ctx.dirtyPaths].sort();
  if (!paths.length) return "";
  return paths
    .map(
      (p) =>
        `<FILE_START path="${p}">\n${ctx.files[p] ?? ""}\n</FILE_END>`
    )
    .join("\n");
}

export function executeTool(ctx: ToolContext, call: ToolCall): string {
  switch (call.action) {
    case "list_files":
      return listFiles(ctx.files, call.path || "").join("\n") || "(empty)";
    case "read_file":
      if (!call.path) return "ERROR: read_file requires path";
      return readFile(ctx.files, call.path);
    case "search_code":
      return searchCode(
        ctx.files,
        call.query || call.summary || call.path || "",
        6
      );
    case "apply_patch":
      if (!call.path) return "ERROR: apply_patch requires path";
      return applyPatch(ctx, call.path, call.content ?? "");
    case "update_plot":
      return updatePlot(ctx, call.plot || {});
    case "get_runtime_errors":
      return getRuntimeErrors(ctx.runtimeErrors);
    case "finish":
      return call.summary || "done";
    default:
      return `ERROR: unknown action`;
  }
}

export const TOOL_ORCHESTRATOR_SYSTEM = `You are Spark's file-map orchestrator.
You edit an in-memory project using tools. Prefer the smallest surgical patches.

Respond with ONLY a JSON object (no markdown fences):
{
  "action": "list_files" | "read_file" | "search_code" | "apply_patch" | "update_plot" | "get_runtime_errors" | "finish",
  "path": optional string,
  "query": optional string (required for search_code),
  "content": optional full file contents (required for apply_patch),
  "plot": optional partial architecture plot,
  "summary": optional string (for finish)
}

Rules:
- Prefer RELEVANT CODE snippets when provided; use search_code to find more; use read_file for exact full-file contents
- list_files / read_file before editing unfamiliar files
- apply_patch writes the FULL file contents for that path
- Touch only files needed for the user request
- When runtime errors are present: call get_runtime_errors early; use update_plot if the plan is wrong for those errors; then patch
- Call finish when done (or when no file changes are needed)
- Never invent unrelated features
`;

export const TOOL_ORCHESTRATOR_SURGICAL_EXTRA = `
SURGICAL REPAIR MODE (fix/debug):
- Fix ONLY the listed findings / runtime errors
- Do NOT regenerate the whole app or invent new features/pages
- Prefer reading the allow-listed files then apply_patch those paths only
- After patches, call get_runtime_errors; if issues remain, update_plot and patch again before finish
- Include a short markdown Debug checklist (fixed / skipped / needs-info) in the finish summary when findings were provided
`;
