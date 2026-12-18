import { describe, expect, it } from "vitest";
import { buildProjectZip } from "./exportZip";

describe("buildProjectZip", () => {
  it("builds a zip for clean files", async () => {
    const r = await buildProjectZip({
      "/src/App.tsx": "export default function App(){return null}",
      "/README.md": "hi",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.blob.size).toBeGreaterThan(10);
      expect(r.filename).toMatch(/\.zip$/);
    }
  });

  it("blocks secret-looking files", async () => {
    const r = await buildProjectZip({
      "/.env.local": "SECRET=1",
      "/app.tsx": "ok",
    });
    expect(r.ok).toBe(false);
  });
});
