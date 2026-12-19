/**
 * Phase 17 — lightweight production readiness for the open project file map.
 * Heuristic only — does not invent backends or claim deploy success.
 */

export type ChecklistSeverity = "pass" | "warn" | "fail" | "info";

export type ChecklistItem = {
  id: string;
  label: string;
  severity: ChecklistSeverity;
  detail?: string;
};

export type ProductionChecklistResult = {
  scoreLabel: "ready" | "needs_work" | "blocked" | "empty";
  items: ChecklistItem[];
  summary: string;
};

type ProjectFiles = Record<string, string>;

function hasPath(files: ProjectFiles, ...names: string[]): string | null {
  const keys = Object.keys(files);
  for (const name of names) {
    const hit = keys.find(
      (k) =>
        k === name ||
        k === `/${name}` ||
        k.endsWith(`/${name}`) ||
        k.replace(/^\//, "") === name
    );
    if (hit) return hit;
  }
  return null;
}

function read(files: ProjectFiles, path: string | null): string {
  if (!path) return "";
  return files[path] ?? "";
}

function parsePackageJson(raw: string): {
  scripts?: Record<string, string>;
  name?: string;
} | null {
  try {
    return JSON.parse(raw) as { scripts?: Record<string, string>; name?: string };
  } catch {
    return null;
  }
}

const SECRETISH =
  /(?:api[_-]?key|secret|password|token|private[_-]?key)\s*[:=]\s*['"][^'"]{8,}['"]/i;

/** True when the user prompt looks like a ship/production ask. */
export function isShipProductionIntent(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /\b(ship|production|prod\b|deploy|go live|launch|release)\b/.test(t) &&
    !/\b(spaceship|shipment|workshop)\b/.test(t)
  );
}

export function formatProductionChecklistBlock(
  result: ProductionChecklistResult
): string {
  const lines = [
    "",
    "PRODUCTION CHECKLIST (advisory — do not invent DB/API unless asked):",
    `Status: ${result.scoreLabel} — ${result.summary}`,
  ];
  for (const item of result.items) {
    lines.push(`- [${item.severity}] ${item.label}${item.detail ? ` — ${item.detail}` : ""}`);
  }
  return lines.join("\n");
}

/**
 * Evaluate a flat project file map for common JS/WC production hygiene.
 */
export function buildProductionChecklist(
  files: ProjectFiles | null | undefined
): ProductionChecklistResult {
  if (!files || Object.keys(files).length === 0) {
    return {
      scoreLabel: "empty",
      summary: "No project files open yet.",
      items: [
        {
          id: "files",
          label: "Project files present",
          severity: "fail",
          detail: "Apply a starter or generate an app first.",
        },
      ],
    };
  }

  const items: ChecklistItem[] = [];
  const pkgPath = hasPath(files, "package.json");
  const pkgRaw = read(files, pkgPath);
  const pkg = pkgRaw ? parsePackageJson(pkgRaw) : null;

  if (!pkgPath || !pkg) {
    items.push({
      id: "package-json",
      label: "package.json",
      severity: "warn",
      detail:
        "No valid package.json — JS WebContainer preview/deploy path may not apply. Use bridge/ZIP for non-JS.",
    });
  } else {
    items.push({
      id: "package-json",
      label: "package.json present",
      severity: "pass",
      detail: pkg.name ? `name: ${pkg.name}` : undefined,
    });

    const scripts = pkg.scripts || {};
    if (scripts.build) {
      items.push({
        id: "build-script",
        label: "build script",
        severity: "pass",
        detail: `npm run build → ${scripts.build}`,
      });
    } else {
      items.push({
        id: "build-script",
        label: "build script",
        severity: "warn",
        detail: "Add a production build script before deploying.",
      });
    }

    if (scripts.start || scripts.preview || scripts.dev) {
      items.push({
        id: "run-script",
        label: "run / preview script",
        severity: "pass",
        detail: scripts.start
          ? "start"
          : scripts.preview
            ? "preview"
            : "dev only — fine for preview, prefer start/preview for prod hosts",
      });
    } else {
      items.push({
        id: "run-script",
        label: "run / preview script",
        severity: "warn",
        detail: "No start/preview/dev script found.",
      });
    }
  }

  const envExample = hasPath(files, ".env.example", ".env.sample");
  const envLocal = hasPath(files, ".env", ".env.local", ".env.production");
  if (envExample) {
    items.push({
      id: "env-example",
      label: ".env.example (or sample)",
      severity: "pass",
      detail: "Document required env vars without real secrets.",
    });
  } else if (pkgPath) {
    items.push({
      id: "env-example",
      label: ".env.example",
      severity: "info",
      detail: "Optional until the app needs secrets — add before sharing credentials.",
    });
  }

  if (envLocal) {
    items.push({
      id: "env-local",
      label: "Local env file in project tree",
      severity: "warn",
      detail:
        "Avoid committing .env / .env.local — keep secrets out of ZIP/share/GitHub export.",
    });
  } else {
    items.push({
      id: "env-local",
      label: "No .env committed in file map",
      severity: "pass",
    });
  }

  let secretHits = 0;
  for (const [path, content] of Object.entries(files)) {
    if (/node_modules|\.lock$|package-lock/.test(path)) continue;
    if (SECRETISH.test(content.slice(0, 50_000))) secretHits += 1;
  }
  if (secretHits > 0) {
    items.push({
      id: "secrets",
      label: "Possible secrets in source",
      severity: "fail",
      detail: `Flagged in ${secretHits} file(s) — remove before share/export/deploy.`,
    });
  } else {
    items.push({
      id: "secrets",
      label: "No obvious hardcoded secrets",
      severity: "pass",
    });
  }

  const readme = hasPath(files, "README.md", "readme.md");
  items.push(
    readme
      ? {
          id: "readme",
          label: "README present",
          severity: "pass",
        }
      : {
          id: "readme",
          label: "README",
          severity: "info",
          detail: "Helpful for handoff — document run/deploy steps.",
        }
  );

  const hasFail = items.some((i) => i.severity === "fail");
  const hasWarn = items.some((i) => i.severity === "warn");
  const scoreLabel = hasFail ? "blocked" : hasWarn ? "needs_work" : "ready";
  const summary =
    scoreLabel === "ready"
      ? "Basic JS production hygiene looks good."
      : scoreLabel === "blocked"
        ? "Fix failing items before sharing or deploying."
        : "Address warnings before treating this as production-ready.";

  return { scoreLabel, items, summary };
}
