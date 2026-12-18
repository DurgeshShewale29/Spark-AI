import type { ArchitecturePlot } from "./types";

/** Resolve whether a plot/profile should use WebContainer JS conventions. */
export function plotIsWebContainer(
  plot: ArchitecturePlot,
  profile?: {
    webcontainer?: boolean;
    previewKind?: string;
  } | null
): boolean {
  if (plot.previewKind === "webcontainer") return true;
  if (
    plot.previewKind === "terminal_only" ||
    plot.previewKind === "unsupported_preview" ||
    plot.previewKind === "static"
  ) {
    return false;
  }
  if (profile && typeof profile.webcontainer === "boolean") {
    return profile.webcontainer;
  }
  if (profile?.previewKind && profile.previewKind !== "webcontainer") {
    return false;
  }
  return true;
}

export type StackPathHints = {
  stackKey: string;
  mainUi: string;
  backendPaths: string;
  notes: string;
};

/** Idiomatic path hints for specialists from plot stack / language. */
export function stackPathHints(plot: ArchitecturePlot): StackPathHints {
  const stack = (plot.stack || "").toLowerCase();
  const language = (plot.language || "").toLowerCase();

  if (stack.includes("next") || stack.includes("app-router")) {
    return {
      stackKey: "nextjs",
      mainUi: "/app/page.tsx",
      backendPaths: "/lib/db.ts and /app/api/**/route.ts",
      notes:
        "Next.js App Router. 'use client' first on page. NextResponse + @/lib/db for APIs. No /src/ prefix.",
    };
  }
  if (stack.includes("react") && (stack.includes("vite") || stack.includes("react-vite"))) {
    return {
      stackKey: "react-vite",
      mainUi: "/src/App.tsx",
      backendPaths: "optional client-only state (no Next routes unless plotted)",
      notes:
        "React + Vite: /index.html, /src/main.tsx, /src/App.tsx, /package.json, /vite.config.ts.",
    };
  }
  if (stack.includes("vue")) {
    return {
      stackKey: "vue-vite",
      mainUi: "/src/App.vue",
      backendPaths: "optional client-only or lightweight /server if plotted",
      notes:
        "Vue 3 + Vite: /index.html, /src/main.ts, /src/App.vue, /package.json, /vite.config.ts.",
    };
  }
  if (stack.includes("angular")) {
    return {
      stackKey: "angular",
      mainUi: "/src/app/app.component.ts (+ .html)",
      backendPaths: "Angular services under /src/app; no Next API routes",
      notes:
        "Angular: /src/main.ts, /src/app/app.component.*, /package.json, /angular.json.",
    };
  }
  if (stack.includes("vanilla")) {
    return {
      stackKey: "vanilla-vite",
      mainUi: "/index.html (+ /main.js)",
      backendPaths: "none — static/client only unless plot says otherwise",
      notes: "Vanilla Vite: /index.html, /main.js, /style.css, /package.json.",
    };
  }

  if (
    language.includes("python") ||
    stack.includes("python") ||
    stack.includes("fastapi") ||
    stack.includes("flask") ||
    stack.includes("django")
  ) {
    return {
      stackKey: "python",
      mainUi: "app entry (e.g. main.py / app/main.py)",
      backendPaths: "routers/models as idiomatic for the framework",
      notes:
        "Python project: pyproject.toml or requirements.txt, README with venv + run commands. No Next.js paths.",
    };
  }
  if (language.includes("go") || stack.includes("go")) {
    return {
      stackKey: "go",
      mainUi: "cmd/ or main.go",
      backendPaths: "handlers/packages per Go layout",
      notes: "Go module: go.mod, main package, README with go run/build. No Next.js paths.",
    };
  }
  if (language.includes("rust") || stack.includes("rust") || stack.includes("axum")) {
    return {
      stackKey: "rust",
      mainUi: "src/main.rs",
      backendPaths: "src/lib.rs / modules as needed",
      notes: "Rust: Cargo.toml, src/main.rs, README with cargo run. No Next.js paths.",
    };
  }
  if (language.includes("java") || stack.includes("spring")) {
    return {
      stackKey: "java",
      mainUi: "src/main/java/...Application",
      backendPaths: "controllers/services under src/main/java",
      notes: "Java/Maven or Gradle layout + README. No Next.js paths.",
    };
  }
  if (language.includes("php") || stack.includes("laravel")) {
    return {
      stackKey: "php",
      mainUi: "public/index.php or framework entry",
      backendPaths: "routes/controllers per framework",
      notes: "PHP project with composer.json when needed. No Next.js paths.",
    };
  }

  return {
    stackKey: "custom",
    mainUi: plot.fileTree?.[0] || "idiomatic entry for the stack",
    backendPaths: "as listed in the architecture plot fileTree/apiContracts",
    notes: `Idiomatic ${plot.language || "project"} / ${plot.stack || "custom"} tree. Never invent Next.js App Router paths unless the stack is Next.js.`,
  };
}
