import type { AgentScope } from "./types";
import type { DebugFinding } from "./debugFindings";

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
