import { describe, it, expect } from "vitest";
import {
  inferProfileFromPrompt,
  profileFromCustomStack,
  detectProfileFromFiles,
  resolveProjectProfile,
  bootFrameworkId,
  inferAutoAgentMode,
} from "./projectProfile";

describe("projectProfile", () => {
  it("infers python from prompt", () => {
    const p = inferProfileFromPrompt("Build a FastAPI todos API");
    expect(p.language).toBe("python");
    expect(p.webcontainer).toBe(false);
    expect(p.previewKind).toBe("terminal_only");
  });

  it("infers nextjs by default for generic web apps", () => {
    const p = inferProfileFromPrompt("Build a landing page for a SaaS");
    expect(p.id).toBe("nextjs");
    expect(p.webcontainer).toBe(true);
  });

  it("builds custom go profile", () => {
    const p = profileFromCustomStack("go-chi");
    expect(p.language).toBe("go");
    expect(p.runCommands.some((c) => /go/.test(c))).toBe(true);
  });

  it("detects cargo.toml projects", () => {
    const p = detectProfileFromFiles({ "/Cargo.toml": "[package]\nname='x'" });
    expect(p.language).toBe("rust");
  });

  it("does not default ambiguous files to nextjs", () => {
    const p = detectProfileFromFiles({ "/README.md": "# hello" });
    expect(p.id).toBe("unknown");
    expect(p.webcontainer).toBe(false);
  });

  it("resolves auto mode from prompt", () => {
    const p = resolveProjectProfile({
      mode: "auto",
      prompt: "make a vue dashboard",
    });
    expect(p.id).toBe("vue-vite");
  });

  it("prefers non-JS files over a stale JS preset", () => {
    const p = resolveProjectProfile({
      mode: "preset",
      presetId: "nextjs",
      files: { "/Cargo.toml": "[package]\nname='x'" },
    });
    expect(p.language).toBe("rust");
    expect(p.webcontainer).toBe(false);
  });

  it("keeps JS preset when detection matches the dropdown", () => {
    const p = resolveProjectProfile({
      mode: "preset",
      presetId: "react-vite",
      files: {
        "/package.json": JSON.stringify({
          dependencies: { react: "18", "react-dom": "18", vite: "5" },
          scripts: { dev: "vite" },
        }),
        "/vite.config.ts": "export default {}",
      },
    });
    expect(p.id).toBe("react-vite");
  });

  it("prefers detected Vite React over a Next.js dropdown", () => {
    const p = resolveProjectProfile({
      mode: "preset",
      presetId: "nextjs",
      files: {
        "/package.json": JSON.stringify({
          dependencies: { react: "18", "react-dom": "18", vite: "5" },
          scripts: { dev: "vite" },
        }),
        "/vite.config.ts": "export default {}",
      },
    });
    expect(p.id).not.toBe("nextjs");
    expect(p.webcontainer).toBe(true);
  });

  it("bootFrameworkId does not fall back to nextjs for custom stacks", () => {
    const p = profileFromCustomStack("go-chi");
    expect(bootFrameworkId(p)).toBe("");
  });

  it("inferAutoAgentMode routes plan and ask", () => {
    expect(inferAutoAgentMode("Plan the architecture for a SaaS billing system")).toBe(
      "plan"
    );
    expect(inferAutoAgentMode("How does the auth middleware work?")).toBe("ask");
    expect(inferAutoAgentMode("Build a landing page with a waitlist")).toBe("agent");
  });
});
