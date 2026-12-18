import type { AgentScope } from "./types";
import type { DebugFinding } from "./debugFindings";

function normalizeFilePath(raw: string): string {
  let p = raw.trim().replace(/\\/g, "/");
  p = p.replace(/^\.\//, "");
  if (!p.startsWith("/")) p = `/${p}`;
  return p;
}

/**
 * Infer concrete file paths that surgical fix/debug may touch.
 * Returns undefined when no paths can be resolved (soft mode — orchestrator may edit any file).
 */
export function inferAllowedPaths(options: {
  findings?: DebugFinding[];
  runtimeErrors?: string[];
  currentFiles?: Record<string, string> | null;
}): string[] | undefined {
  const files = options.currentFiles || {};
  const fileKeys = Object.keys(files);
  const resolved = new Set<string>();

  const matchExisting = (candidate: string) => {
    const norm = normalizeFilePath(candidate);
    if (files[norm] !== undefined) {
      resolved.add(norm);
      return;
    }
    const hit = fileKeys.find(
      (k) =>
        k === norm ||
        k.endsWith(norm) ||
        norm.endsWith(k) ||
        k.endsWith("/" + norm.replace(/^\//, ""))
    );
    if (hit) resolved.add(hit);
    else if (/\.\w+$/.test(norm)) resolved.add(norm); // allow creating listed paths
  };

  for (const f of options.findings || []) {
    if (f.file?.trim()) matchExisting(f.file);
  }

  const blob = (options.runtimeErrors || []).join("\n");
  const pathRe =
    /(?:^|[\s"'`(])((?:\.\/)?(?:app|src|lib|components|pages|routes)\/[\w./-]+\.\w+|[./\w-]+\.(?:tsx?|jsx?|vue|css|json|mjs|cjs))/gim;
  let m: RegExpExecArray | null;
  while ((m = pathRe.exec(blob)) !== null) {
    matchExisting(m[1]!);
  }

  // Soft fallback: any existing project path mentioned in findings/errors text
  if (resolved.size === 0 && fileKeys.length > 0) {
    const blob = [
      ...(options.findings || []).map((f) => `${f.file || ""} ${f.message}`),
      ...(options.runtimeErrors || []),
    ]
      .join("\n")
      .toLowerCase();
    for (const key of fileKeys) {
      const bare = key.replace(/^\//, "").toLowerCase();
      if (bare && blob.includes(bare)) resolved.add(key);
    }
  }

  if (resolved.size === 0) return undefined;
  return [...resolved];
}

/** Paths mentioned in free text that exist in the project (surgical soft → hard). */
export function inferAllowedPathsFromText(
  text: string,
  currentFiles?: Record<string, string> | null
): string[] | undefined {
  const files = currentFiles || {};
  const keys = Object.keys(files);
  if (!text.trim() || keys.length === 0) return undefined;
  const lower = text.toLowerCase();
  const hits = keys.filter((k) => {
    const bare = k.replace(/^\//, "").toLowerCase();
    return bare.length > 3 && (lower.includes(bare) || lower.includes(k.toLowerCase()));
  });
  return hits.length ? hits : undefined;
}

/** Infer repair scope from findings and/or runtime error text. */
export function inferRepairScope(options: {
  findings?: DebugFinding[];
  runtimeErrors?: string[];
}): AgentScope {
  const findings = options.findings || [];
  const errors = (options.runtimeErrors || []).join("\n");

  const apiFromFindings = findings.some(
    (f) =>
      (f.file &&
        (f.file.includes("/api/") ||
          f.file.includes("db.ts") ||
          f.file.includes("/lib/"))) ||
      /api|database|route|backend|server/i.test(f.message)
  );
  const uiFromFindings = findings.some(
    (f) =>
      (f.file &&
        (f.file.includes("page.tsx") ||
          f.file.includes("component") ||
          f.file.includes(".css") ||
          f.file.includes(".jsx"))) ||
      /ui|css|layout|button|component|jsx|tsx|render/i.test(f.message)
  );

  const apiFromErrors =
    /\/api\/|route\.ts|lib\/db|NextResponse|Module not found:.*api/i.test(errors);
  const uiFromErrors =
    /page\.tsx|components\/|Syntax error|JSX|Failed to compile|Module not found/i.test(
      errors
    );

  const mentionsApi = apiFromFindings || apiFromErrors;
  const mentionsUi = uiFromFindings || uiFromErrors;

  if (mentionsApi && !mentionsUi) return "backend_only";
  if (mentionsUi && !mentionsApi) return "frontend_only";
  return "fullstack";
}
