import { describe, it, expect } from "vitest";
import { sanitizeAndPrepareFiles } from "./sanitizeFiles";

describe("sanitizeAndPrepareFiles", () => {
  it("strips markdown fences from file contents", () => {
    const out = sanitizeAndPrepareFiles(
      { "/app/page.tsx": "```tsx\nconst x = 1;\n```" },
      "nextjs",
      true
    );
    expect(out["/app/page.tsx"]).toBe("const x = 1;");
  });

  it("injects Next.js configs on full create", () => {
    const out = sanitizeAndPrepareFiles(
      { "/app/page.tsx": "export default function Page(){return null}" },
      "nextjs",
      false
    );
    expect(out["/next.config.js"]).toBeTruthy();
    expect(out["/tsconfig.json"]).toBeTruthy();
    expect(out["/tailwind.config.js"]).toBeTruthy();
    expect(out["/postcss.config.js"]).toBeTruthy();
    expect(out["/.babelrc"]).toContain("next/babel");
    expect(out["/app/layout.tsx"]).toContain("suppressHydrationWarning");
  });

  it("adds use client when hooks are present", () => {
    const out = sanitizeAndPrepareFiles(
      {
        "/app/page.tsx": `import { useState } from "react";\nexport default function P(){ const [x,setX]=useState(0); return null }`,
      },
      "nextjs",
      true
    );
    expect(out["/app/page.tsx"].startsWith('"use client"')).toBe(true);
  });

  it("does not add use client to layout.tsx", () => {
    const out = sanitizeAndPrepareFiles(
      {
        "/app/layout.tsx":
          `import { useEffect } from "react";\nexport default function RootLayout({ children }: any) { useEffect(() => {}, []); return children }`,
      },
      "nextjs",
      true
    );
    expect(out["/app/layout.tsx"].includes('"use client"')).toBe(false);
  });

  it("reinjects vite.config for react-vite after kill list", () => {
    const out = sanitizeAndPrepareFiles(
      { "/src/App.tsx": "export default function App(){ return null }" },
      "react-vite",
      false
    );
    expect(out["/vite.config.ts"]).toContain("@vitejs/plugin-react");
    expect(out["/index.html"]).toBeTruthy();
  });

  it("reinjects angular.json for angular after kill list", () => {
    const out = sanitizeAndPrepareFiles(
      { "/src/main.ts": "console.log(1)" },
      "angular",
      false
    );
    expect(out["/angular.json"]).toContain("spark");
    expect(out["/tsconfig.app.json"]).toBeTruthy();
  });
});
