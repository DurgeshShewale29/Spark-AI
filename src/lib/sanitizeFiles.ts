export type ProjectFiles = Record<string, string>;

const WC_FRAMEWORKS = new Set([
  "nextjs",
  "react-vite",
  "vue-vite",
  "angular",
  "vanilla-vite",
]);

/** Make LLM file output bootable in WebContainer (JS presets only). */
export function sanitizeAndPrepareFiles(
  input: ProjectFiles,
  currentFramework: string,
  isUpdate: boolean = false,
  options?: { webcontainer?: boolean }
): ProjectFiles {
  const data: ProjectFiles = { ...input };

  Object.keys(data).forEach((key) => {
    if (typeof data[key] === "string") {
      data[key] = data[key]
        .replace(/^```[a-z]*\n?/i, "")
        .replace(/\n?```$/i, "")
        .trim();
    }
  });

  const isWc =
    options?.webcontainer !== false && WC_FRAMEWORKS.has(currentFramework);

  // Non-WebContainer stacks: only strip fences — do not inject Next/Vite configs
  if (!isWc) {
    return data;
  }

  if (!isUpdate) {
    const killList = [
      "tsconfig.json",
      "/tsconfig.json",
      "tsconfig.app.json",
      "/tsconfig.app.json",
      "tailwind.config.js",
      "/tailwind.config.js",
      "tailwind.config.ts",
      "/tailwind.config.ts",
      "postcss.config.js",
      "/postcss.config.js",
      "postcss.config.mjs",
      "/postcss.config.mjs",
      "next.config.js",
      "/next.config.js",
      "next.config.mjs",
      "/next.config.mjs",
      "next.config.ts",
      "/next.config.ts",
      "angular.json",
      "/angular.json",
      "vite.config.js",
      "/vite.config.js",
      "vite.config.ts",
      "/vite.config.ts",
    ];
    killList.forEach((k) => delete data[k]);

    data["/postcss.config.js"] =
      currentFramework === "nextjs"
        ? `module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };`
        : `export default { plugins: { tailwindcss: {}, autoprefixer: {} } };`;

    data["/tailwind.config.js"] =
      currentFramework === "nextjs"
        ? `/** @type {import('tailwindcss').Config} */\nmodule.exports = { content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx,vue,html}", "./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"], theme: { extend: {} }, plugins: [] };`
        : `/** @type {import('tailwindcss').Config} */\nexport default { content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx,vue,html}", "./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"], theme: { extend: {} }, plugins: [] };`;

    // Re-inject framework boot configs after the kill list (Vite / Angular were
    // deleted but only Next.js was restored — that broke non-Next WC previews).
    if (
      currentFramework === "react-vite" ||
      currentFramework === "vue-vite" ||
      currentFramework === "vanilla-vite"
    ) {
      data["/tsconfig.json"] = JSON.stringify(
        {
          compilerOptions: {
            target: "ES2020",
            useDefineForClassFields: true,
            lib: ["ES2020", "DOM", "DOM.Iterable"],
            module: "ESNext",
            skipLibCheck: true,
            moduleResolution: "bundler",
            allowImportingTsExtensions: true,
            resolveJsonModule: true,
            isolatedModules: true,
            noEmit: true,
            jsx: currentFramework === "vue-vite" ? "preserve" : "react-jsx",
            strict: false,
          },
          include: ["src"],
        },
        null,
        2
      );

      if (currentFramework === "react-vite") {
        data["/vite.config.ts"] =
          `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({\n  plugins: [react()],\n  server: { host: "0.0.0.0", port: 5173 },\n});\n`;
        if (!data["/index.html"] && !data["index.html"]) {
          data["/index.html"] =
            `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Spark App</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`;
        }
        if (!data["/src/main.tsx"] && !data["src/main.tsx"]) {
          data["/src/main.tsx"] =
            `import React from "react";\nimport ReactDOM from "react-dom/client";\nimport App from "./App";\nimport "./index.css";\n\nReactDOM.createRoot(document.getElementById("root")!).render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>\n);\n`;
        }
        if (!data["/src/App.tsx"] && !data["src/App.tsx"]) {
          data["/src/App.tsx"] =
            `export default function App() {\n  return <div className="min-h-screen p-8 text-white bg-slate-950">Spark React app</div>;\n}\n`;
        }
        if (!data["/src/index.css"] && !data["src/index.css"]) {
          data["/src/index.css"] =
            `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`;
        }
      } else if (currentFramework === "vue-vite") {
        data["/vite.config.ts"] =
          `import { defineConfig } from "vite";\nimport vue from "@vitejs/plugin-vue";\n\nexport default defineConfig({\n  plugins: [vue()],\n  server: { host: "0.0.0.0", port: 5173 },\n});\n`;
        if (!data["/index.html"] && !data["index.html"]) {
          data["/index.html"] =
            `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Spark Vue</title>\n  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`;
        }
        if (!data["/src/main.ts"] && !data["src/main.ts"]) {
          data["/src/main.ts"] =
            `import { createApp } from "vue";\nimport App from "./App.vue";\nimport "./index.css";\n\ncreateApp(App).mount("#app");\n`;
        }
        if (!data["/src/App.vue"] && !data["src/App.vue"]) {
          data["/src/App.vue"] =
            `<template>\n  <div class="min-h-screen p-8 text-white bg-slate-950">Spark Vue app</div>\n</template>\n`;
        }
        if (!data["/src/index.css"] && !data["src/index.css"]) {
          data["/src/index.css"] =
            `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`;
        }
      } else {
        data["/vite.config.ts"] =
          `import { defineConfig } from "vite";\n\nexport default defineConfig({\n  server: { host: "0.0.0.0", port: 5173 },\n});\n`;
        if (!data["/index.html"] && !data["index.html"]) {
          data["/index.html"] =
            `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Spark</title>\n    <link rel="stylesheet" href="/src/style.css" />\n  </head>\n  <body>\n    <div id="app">Spark vanilla app</div>\n    <script type="module" src="/src/main.js"></script>\n  </body>\n</html>\n`;
        }
        if (!data["/src/main.js"] && !data["src/main.js"]) {
          data["/src/main.js"] = `console.log("Spark vanilla ready");\n`;
        }
        if (!data["/src/style.css"] && !data["src/style.css"]) {
          data["/src/style.css"] =
            `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`;
        }
      }
    }

    if (currentFramework === "angular") {
      data["/angular.json"] = JSON.stringify(
        {
          version: 1,
          projects: {
            spark: {
              projectType: "application",
              root: "",
              sourceRoot: "src",
              prefix: "app",
              architect: {
                build: {
                  builder: "@angular-devkit/build-angular:browser",
                  options: {
                    outputPath: "dist",
                    index: "src/index.html",
                    main: "src/main.ts",
                    polyfills: ["zone.js"],
                    tsConfig: "tsconfig.app.json",
                  },
                },
                serve: {
                  builder: "@angular-devkit/build-angular:dev-server",
                  options: { buildTarget: "spark:build", host: "0.0.0.0", port: 4200 },
                },
              },
            },
          },
          defaultProject: "spark",
        },
        null,
        2
      );
      data["/tsconfig.json"] = JSON.stringify(
        {
          compileOnSave: false,
          compilerOptions: {
            outDir: "./dist/out-tsc",
            strict: false,
            noImplicitOverride: true,
            noPropertyAccessFromIndexSignature: true,
            noImplicitReturns: true,
            noFallthroughCasesInSwitch: true,
            skipLibCheck: true,
            esModuleInterop: true,
            sourceMap: true,
            declaration: false,
            experimentalDecorators: true,
            moduleResolution: "node",
            importHelpers: true,
            target: "ES2022",
            module: "ES2022",
            useDefineForClassFields: false,
            lib: ["ES2022", "dom"],
          },
        },
        null,
        2
      );
      data["/tsconfig.app.json"] = JSON.stringify(
        {
          extends: "./tsconfig.json",
          compilerOptions: { outDir: "./out-tsc/app", types: [] },
          files: ["src/main.ts"],
          include: ["src/**/*.d.ts"],
        },
        null,
        2
      );
      if (!data["/src/index.html"] && !data["src/index.html"]) {
        data["/src/index.html"] =
          `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <title>Spark Angular</title>\n  <base href="/">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n  <app-root></app-root>\n</body>\n</html>\n`;
      }
      if (!data["/src/main.ts"] && !data["src/main.ts"]) {
        data["/src/main.ts"] =
          `import { bootstrapApplication } from "@angular/platform-browser";\nimport { AppComponent } from "./app/app.component";\n\nbootstrapApplication(AppComponent).catch((err) => console.error(err));\n`;
      }
      if (!data["/src/app/app.component.ts"] && !data["src/app/app.component.ts"]) {
        data["/src/app/app.component.ts"] =
          `import { Component } from "@angular/core";\n\n@Component({\n  selector: "app-root",\n  standalone: true,\n  template: \`<div style="padding:2rem;font-family:sans-serif">Spark Angular app</div>\`,\n})\nexport class AppComponent {}\n`;
      }
    }

    if (currentFramework === "nextjs") {
      data["/tsconfig.json"] = JSON.stringify(
        {
          compilerOptions: {
            target: "es5",
            lib: ["dom", "dom.iterable", "esnext"],
            allowJs: true,
            skipLibCheck: true,
            strict: false,
            forceConsistentCasingInFileNames: true,
            noEmit: true,
            esModuleInterop: true,
            module: "esnext",
            moduleResolution: "node",
            resolveJsonModule: true,
            isolatedModules: true,
            jsx: "preserve",
            incremental: true,
            plugins: [{ name: "next" }],
            paths: { "@/*": ["./*"] },
          },
          include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
          exclude: ["node_modules"],
        },
        null,
        2
      );

      // WebContainer blocks native SWC binaries — Babel fallback is required.
      data["/.babelrc"] = JSON.stringify({ presets: ["next/babel"] }, null, 2);

      data["/next.config.js"] =
        `/** @type {import('next').NextConfig} */\nconst nextConfig = { swcMinify: false, eslint: { ignoreDuringBuilds: true }, typescript: { ignoreBuildErrors: true }, images: { remotePatterns: [{ protocol: 'https', hostname: '**' }, { protocol: 'http', hostname: '**' }] } };\nmodule.exports = nextConfig;`;

      data["/next-env.d.ts"] =
        `/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n\n// NOTE: This file should not be edited — see https://nextjs.org/docs/app/building-your-application/configuring/typescript for more information.\n`;

      data["/app/layout.tsx"] =
        `import "./globals.css";\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en" suppressHydrationWarning>\n      <head>\n        <script dangerouslySetInnerHTML={{ __html: "window.addEventListener('error', function(e) { window.parent.postMessage({type: 'SPARK_RUNTIME_ERROR', message: e.message}, '*'); }); window.addEventListener('unhandledrejection', function(e) { window.parent.postMessage({type: 'SPARK_RUNTIME_ERROR', message: e.reason ? e.reason.message || e.reason : 'Unknown Promise Rejection'}, '*'); }); const originalConsoleError = console.error; console.error = function(...args) { let msg = args[0] instanceof Error ? args[0].message : (typeof args[0] === 'string' ? args[0] : String(args[0])); if (msg && !msg.includes('Warning:')) { window.parent.postMessage({type: 'SPARK_RUNTIME_ERROR', message: msg}, '*'); } originalConsoleError.apply(console, args); };" }} />\n      </head>\n      <body suppressHydrationWarning className="antialiased min-h-screen">\n        {children}\n      </body>\n    </html>\n  );\n}`;

      if (!data["/app/globals.css"] && !data["app/globals.css"]) {
        data["/app/globals.css"] =
          `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n\n/* Forcefully hide Dev Overlays */\nnextjs-portal, vite-error-overlay { display: none !important; }`;
      }
    }
  } else if (currentFramework === "nextjs") {
    Object.keys(data).forEach((k) => {
      if (k.match(/next\.config\.(ts)$/)) delete data[k];
    });
    // Keep Babel fallback present on updates — native SWC cannot load in WebContainer.
    if (!data["/.babelrc"] && !data[".babelrc"] && !data["/babel.config.json"]) {
      data["/.babelrc"] = JSON.stringify({ presets: ["next/babel"] }, null, 2);
    }
  }

  if (currentFramework === "nextjs") {
    const layoutKeys = ["/app/layout.tsx", "/app/layout.jsx", "app/layout.tsx"];
    layoutKeys.forEach((key) => {
      if (data[key]) {
        if (!/<html[^>]*suppressHydrationWarning/i.test(data[key])) {
          data[key] = data[key].replace(/<html/i, "<html suppressHydrationWarning");
        }
        if (!/<body[^>]*suppressHydrationWarning/i.test(data[key])) {
          data[key] = data[key].replace(/<body/i, "<body suppressHydrationWarning");
        }
        data[key] = data[key]
          .replace(/>\s+<head/gi, "><head")
          .replace(/<\/head>\s+<body/gi, "</head><body")
          .replace(/<html([^>]*)>\s+<body/gi, "<html$1><body")
          .replace(/>\s+<\/html>/gi, "></html>");
      }
    });

    Object.keys(data).forEach((key) => {
      if (!key.endsWith(".tsx") && !key.endsWith(".jsx")) return;
      // Never force client on App Router layouts — breaks metadata / server imports.
      const baseName = key.replace(/^\//, "").split("/").pop() || "";
      if (/^layout\.(tsx|jsx)$/i.test(baseName)) return;

      let content = data[key];
      const needsClient =
        content.includes("useState") ||
        content.includes("useEffect") ||
        content.includes("useRef") ||
        content.includes("onClick");
      if (needsClient && !content.includes("use client")) {
        content = '"use client";\n' + content;
      }
      data[key] = content;
    });
  }

  const cssKeys = [
    "/app/globals.css",
    "app/globals.css",
    "/src/index.css",
    "src/index.css",
    "/style.css",
    "style.css",
    "/src/styles.css",
    "src/styles.css",
  ];
  cssKeys.forEach((key) => {
    if (data[key] && !data[key].includes("nextjs-portal")) {
      data[key] +=
        `\n\n/* Forcefully hide Dev Overlays */\nnextjs-portal, vite-error-overlay { display: none !important; }\n`;
    }
  });

  const errorInjectionScript = `<script>window.addEventListener('error', function(e) { window.parent.postMessage({type: 'SPARK_RUNTIME_ERROR', message: e.message}, '*'); }); window.addEventListener('unhandledrejection', function(e) { window.parent.postMessage({type: 'SPARK_RUNTIME_ERROR', message: e.reason ? e.reason.message || e.reason : 'Unknown Promise Rejection'}, '*'); }); const originalConsoleError = console.error; console.error = function(...args) { let msg = args[0] instanceof Error ? args[0].message : (typeof args[0] === 'string' ? args[0] : String(args[0])); if (msg && !msg.includes('Warning:')) { window.parent.postMessage({type: 'SPARK_RUNTIME_ERROR', message: msg}, '*'); } originalConsoleError.apply(console, args); };</script>`;
  Object.keys(data).forEach((key) => {
    if (key.endsWith(".html") && data[key].includes("</head>")) {
      data[key] = data[key].replace("</head>", `${errorInjectionScript}\n</head>`);
    }
  });

  return data;
}
