import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("SparkIdeMenuBar", () => {
  const src = readFileSync(
    join(process.cwd(), "src/components/SparkIdeMenuBar.tsx"),
    "utf8"
  );

  it("exposes the full IDE menu labels from the guide", () => {
    for (const label of [
      "File",
      "Edit",
      "Selection",
      "View",
      "Go",
      "Run",
      "Terminal",
      "Help",
    ]) {
      expect(src).toContain(`label: "${label}"`);
    }
  });

  it("wires Explorer reopen and command palette actions", () => {
    expect(src).toContain('action: "explorer"');
    expect(src).toContain('action: "commandPalette"');
    expect(src).toContain('action: "terminal"');
    expect(src).toContain("Show Explorer");
  });
});
