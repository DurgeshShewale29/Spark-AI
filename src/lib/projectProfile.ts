/** Phase 6 — project profiles (Auto / presets / custom any-stack). */

export type PreviewKind =
  | "webcontainer"
  | "terminal_only"
  | "static"
  | "unsupported_preview";

export type PackageManager = "npm" | "pnpm" | "yarn" | "pip" | "go" | "cargo" | "other";

export type ProjectProfile = {
  /** Stable id: preset id, "auto", or custom slug */
  id: string;
  label: string;
  language: string;
  stack: string;
  packageManager: PackageManager;
  runCommands: string[];
  previewKind: PreviewKind;
  /** Maps to legacy framework string used by sanitize/boot for JS presets */
  bootFramework?: string;
  webcontainer: boolean;
};

export const JS_PRESETS: ProjectProfile[] = [
  {
    id: "nextjs",
    label: "Next.js",
    language: "typescript",
    stack: "nextjs-app-router",
    packageManager: "npm",
    runCommands: ["npm install", "npm run dev"],
    previewKind: "webcontainer",
    bootFramework: "nextjs",
    webcontainer: true,
  },
  {
    id: "react-vite",
    label: "React (Vite)",
    language: "typescript",
    stack: "react-vite",
    packageManager: "npm",
    runCommands: ["npm install", "npm run dev"],
    previewKind: "webcontainer",
    bootFramework: "react-vite",
    webcontainer: true,
  },
  {
    id: "vue-vite",
    label: "Vue",
    language: "typescript",
    stack: "vue-vite",
    packageManager: "npm",
    runCommands: ["npm install", "npm run dev"],
    previewKind: "webcontainer",
    bootFramework: "vue-vite",
    webcontainer: true,
  },
  {
    id: "angular",
    label: "Angular",
    language: "typescript",
    stack: "angular",
    packageManager: "npm",
    runCommands: ["npm install", "npm start"],
    previewKind: "webcontainer",
    bootFramework: "angular",
    webcontainer: true,
  },
  {
    id: "vanilla-vite",
    label: "Vanilla",
    language: "javascript",
    stack: "vanilla-vite",
    packageManager: "npm",
    runCommands: ["npm install", "npm run dev"],
    previewKind: "webcontainer",
    bootFramework: "vanilla-vite",
    webcontainer: true,
  },
];

const PRESET_BY_ID = Object.fromEntries(JS_PRESETS.map((p) => [p.id, p]));

export type StackSelectionMode = "auto" | "preset" | "custom";

export function slugifyStack(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64) || "custom";
}

/** Infer a non-JS / custom profile from a free-form stack string. */
export function profileFromCustomStack(stackInput: string): ProjectProfile {
  const raw = stackInput.trim() || "custom";
  const lower = raw.toLowerCase();
  const id = slugifyStack(raw);

  let language = "unknown";
  let packageManager: PackageManager = "other";
  let previewKind: PreviewKind = "unsupported_preview";
  let runCommands: string[] = [];

  if (/python|fastapi|flask|django/.test(lower)) {
    language = "python";
    packageManager = "pip";
    previewKind = "terminal_only";
    runCommands = [
      "python -m venv .venv",
      ".venv/Scripts/activate  # or source .venv/bin/activate",
      "pip install -r requirements.txt",
      "uvicorn main:app --reload",
    ];
  } else if (/\bgo\b|golang|chi|gin|echo/.test(lower)) {
    language = "go";
    packageManager = "go";
    previewKind = "terminal_only";
    runCommands = ["go mod tidy", "go run ."];
  } else if (/rust|axum|actix|cargo/.test(lower)) {
    language = "rust";
    packageManager = "cargo";
    previewKind = "terminal_only";
    runCommands = ["cargo run"];
  } else if (/java|spring|maven|gradle/.test(lower)) {
    language = "java";
    packageManager = "other";
    previewKind = "terminal_only";
    runCommands = ["./mvnw spring-boot:run"];
  } else if (/php|laravel|symfony/.test(lower)) {
    language = "php";
    packageManager = "other";
    previewKind = "terminal_only";
    runCommands = ["composer install", "php -S localhost:8000"];
  } else if (/node|express|nestjs|hono/.test(lower)) {
    language = "typescript";
    packageManager = "npm";
    previewKind = "terminal_only";
    runCommands = ["npm install", "npm run dev"];
  } else if (/html|static/.test(lower)) {
    language = "html";
    packageManager = "other";
    previewKind = "static";
    runCommands = ["Open index.html or serve the folder statically"];
  }

  // Match known JS presets by name
  const presetHit = JS_PRESETS.find(
    (p) =>
      lower.includes(p.id) ||
      lower.includes(p.label.toLowerCase()) ||
      lower.includes(p.stack)
  );
  if (presetHit) return { ...presetHit };

  return {
    id,
    label: raw.slice(0, 40),
    language,
    stack: id,
    packageManager,
    runCommands:
      runCommands.length > 0
        ? runCommands
        : [`# Install & run using your ${language} toolchain`],
    previewKind,
    webcontainer: false,
  };
}

/** Heuristic Auto: pick stack from the user prompt. */
export function inferProfileFromPrompt(prompt: string): ProjectProfile {
  const p = prompt.toLowerCase();
  if (/next\.?js|app router/.test(p)) return PRESET_BY_ID.nextjs!;
  if (/vue\b/.test(p)) return PRESET_BY_ID["vue-vite"]!;
  if (/angular/.test(p)) return PRESET_BY_ID.angular!;
  if (/vanilla|plain html|static site/.test(p) && !/react|vue|next/.test(p))
    return PRESET_BY_ID["vanilla-vite"]!;
  if (/react\b|vite react/.test(p) && !/next/.test(p))
    return PRESET_BY_ID["react-vite"]!;
  if (/fastapi|flask|django|python/.test(p))
    return profileFromCustomStack(
      /fastapi/.test(p) ? "python-fastapi" : "python"
    );
  if (/\bgo\b|golang|chi|gin/.test(p)) return profileFromCustomStack("go");
  if (/rust|axum|actix/.test(p)) return profileFromCustomStack("rust-axum");
  if (/spring|java\b/.test(p)) return profileFromCustomStack("java-spring");
  if (/laravel|php\b/.test(p)) return profileFromCustomStack("php-laravel");
  // Default greenfield web: Next.js
  return PRESET_BY_ID.nextjs!;
}

/** Detect profile from uploaded/imported file map. */
export function detectProfileFromFiles(
  files: Record<string, string>
): ProjectProfile {
  const paths = Object.keys(files).map((p) => p.replace(/^\//, "").toLowerCase());
  const has = (name: string) =>
    paths.some((p) => p === name || p.endsWith("/" + name));

  if (has("cargo.toml")) return profileFromCustomStack("rust");
  if (has("go.mod")) return profileFromCustomStack("go");
  if (has("requirements.txt") || has("pyproject.toml"))
    return profileFromCustomStack("python");
  if (has("pom.xml") || has("build.gradle"))
    return profileFromCustomStack("java");
  if (has("composer.json")) return profileFromCustomStack("php");

  const pkgRaw = files["/package.json"] || files["package.json"];
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw);
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (deps.next) return PRESET_BY_ID.nextjs!;
      if (deps.vue || deps["@vitejs/plugin-vue"]) return PRESET_BY_ID["vue-vite"]!;
      if (deps["@angular/core"]) return PRESET_BY_ID.angular!;
      if (deps.react || deps["@vitejs/plugin-react"])
        return PRESET_BY_ID["react-vite"]!;
      if (deps.vite) return PRESET_BY_ID["vanilla-vite"]!;
    } catch {
      /* ignore */
    }
  }

  // Ambiguous tree — do not pretend it is Next.js
  return {
    id: "unknown",
    label: "Unknown",
    language: "unknown",
    stack: "unknown",
    packageManager: "other",
    runCommands: [],
    previewKind: "unsupported_preview",
    webcontainer: false,
  };
}

export function resolveProjectProfile(options: {
  mode: StackSelectionMode;
  presetId?: string;
  customStack?: string;
  prompt?: string;
  files?: Record<string, string> | null;
}): ProjectProfile {
  const { mode, presetId, customStack, prompt, files } = options;

  // Loaded project files beat stale dropdown/custom when they clearly disagree
  if (files && Object.keys(files).length > 0) {
    const detected = detectProfileFromFiles(files);

    if (mode === "custom" && customStack?.trim()) {
      // Keep custom only for greenfield-ish WC JS when detection also says WC
      if (!detected.webcontainer) return detected;
      return profileFromCustomStack(customStack);
    }

    if (mode === "preset" && presetId && PRESET_BY_ID[presetId]) {
      const preset = PRESET_BY_ID[presetId]!;
      // Non-browser stacks on disk always win
      if (!detected.webcontainer) return detected;
      // Same family (both WC): honor detection when it disagrees with the dropdown
      if (detected.id !== preset.id) return detected;
      return { ...preset };
    }

    return detected;
  }

  if (mode === "custom" && customStack?.trim()) {
    return profileFromCustomStack(customStack);
  }

  if (mode === "preset" && presetId && PRESET_BY_ID[presetId]) {
    return { ...PRESET_BY_ID[presetId]! };
  }

  if (prompt?.trim()) return inferProfileFromPrompt(prompt);
  return { ...PRESET_BY_ID.nextjs! };
}

/**
 * Legacy framework string for sanitize/boot (JS WebContainer presets only).
 * Returns "" for custom / non-WC profiles so callers do not sanitize as Next.js.
 */
export function bootFrameworkId(profile: ProjectProfile): string {
  if (profile.bootFramework) return profile.bootFramework;
  if (profile.webcontainer && PRESET_BY_ID[profile.id]) return profile.id;
  return "";
}

/**
 * When Auto is selected, pick plan / ask / agent from the prompt so Auto
 * actually routes instead of always building.
 */
export function inferAutoAgentMode(
  prompt: string,
  options?: { isUpdateMode?: boolean; hasFiles?: boolean }
): "plan" | "ask" | "agent" {
  const p = prompt.trim().toLowerCase();
  if (!p) return "agent";

  const asks =
    /^(how |what |why |when |where |who |can you explain|explain |describe |help me understand)/.test(
      p
    ) ||
    /\b(how does|what does|why does|explain this|walk me through)\b/.test(p);
  const plans =
    /\b(plan|architecture|architect|design the system|high-level design|propose (an )?approach|outline the)\b/.test(
      p
    ) && !/\b(build|implement|create|generate|code|write files)\b/.test(p);
  const builds =
    /\b(build|implement|create|generate|add|fix|refactor|make a|scaffold)\b/.test(p);

  if (plans && !builds) return "plan";
  if (asks && !builds) return "ask";
  // Pure Q&A against an existing project with no build verbs
  if (asks && options?.hasFiles && !builds) return "ask";
  return "agent";
}

export function formatRunGuidance(profile: ProjectProfile): string {
  const cmds = profile.runCommands.map((c) => `  $ ${c}`).join("\n");
  return `Stack: ${profile.label} (${profile.language} / ${profile.stack})
Preview: ${profile.previewKind}
Package manager: ${profile.packageManager}

Run locally:
${cmds}

${
  profile.webcontainer
    ? "This stack can preview in the browser sandbox."
    : "Browser preview is not available for this stack. Use the Code + Terminal panels, or run the commands above on your machine."
}`;
}
