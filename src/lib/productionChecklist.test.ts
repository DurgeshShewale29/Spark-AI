import { describe, expect, it } from "vitest";
import {
  buildProductionChecklist,
  formatProductionChecklistBlock,
  isShipProductionIntent,
} from "./productionChecklist";

describe("isShipProductionIntent", () => {
  it("detects ship/deploy language", () => {
    expect(isShipProductionIntent("ready to ship this")).toBe(true);
    expect(isShipProductionIntent("prepare for production deploy")).toBe(true);
  });

  it("ignores unrelated words", () => {
    expect(isShipProductionIntent("build a landing page")).toBe(false);
  });
});

describe("buildProductionChecklist", () => {
  it("returns empty state without files", () => {
    const r = buildProductionChecklist(null);
    expect(r.scoreLabel).toBe("empty");
    expect(r.items[0]?.severity).toBe("fail");
  });

  it("passes a minimal vite-style tree", () => {
    const r = buildProductionChecklist({
      "/package.json": JSON.stringify({
        name: "demo",
        scripts: { build: "vite build", preview: "vite preview", dev: "vite" },
      }),
      "/README.md": "# demo",
      "/src/App.tsx": "export default function App(){return null}",
    });
    expect(r.scoreLabel).toBe("ready");
    expect(r.items.find((i) => i.id === "build-script")?.severity).toBe("pass");
  });

  it("fails on hardcoded secret-looking assignments", () => {
    const r = buildProductionChecklist({
      "/package.json": JSON.stringify({
        name: "x",
        scripts: { build: "vite build", start: "node server.js" },
      }),
      "/src/config.ts": 'export const api_key = "sk-live-abcdefghijklmnopqrstuvwxyz";\n',
    });
    expect(r.scoreLabel).toBe("blocked");
    expect(r.items.find((i) => i.id === "secrets")?.severity).toBe("fail");
  });

  it("formats an advisory block", () => {
    const block = formatProductionChecklistBlock(
      buildProductionChecklist({
        "/package.json": JSON.stringify({ name: "x", scripts: { dev: "vite" } }),
      })
    );
    expect(block).toContain("PRODUCTION CHECKLIST");
    expect(block).toContain("needs_work");
  });
});
