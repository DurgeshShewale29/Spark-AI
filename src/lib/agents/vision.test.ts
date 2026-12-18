import { describe, expect, it } from "vitest";
import {
  formatDesignExtraction,
  keySupportsVision,
  parseDataUrl,
  preferVisionKey,
  visionDegradeNotice,
} from "./vision";

describe("vision helpers", () => {
  it("detects Gemini vision support", () => {
    expect(keySupportsVision("AIzaSyTestKey0000000001")).toBe(true);
    expect(keySupportsVision("gsk_testkey000000000001")).toBe(false);
  });

  it("parses data URLs", () => {
    const p = parseDataUrl("data:image/png;base64,aaa");
    expect(p?.mimeType).toBe("image/png");
    expect(p?.data).toBe("aaa");
  });

  it("formats extraction for prompts", () => {
    const s = formatDesignExtraction({
      layout: "hero + 3 cards",
      palette: ["#111", "#f4a"],
      typography: "bold sans",
      components: ["nav", "CTA"],
      interactions: ["waitlist form"],
      copyHints: ["Build faster"],
      notes: "tight spacing",
    });
    expect(s).toContain("STRUCTURED DESIGN EXTRACTION");
    expect(s).toContain("hero + 3 cards");
  });

  it("prefers Gemini keys when images need vision", () => {
    const ordered = preferVisionKey([
      "gsk_aaaaaaaaaaaaaaaaaaaa",
      "AIzaSyBBBBBBBBBBBBBBBBBBBB",
    ]);
    expect(ordered[0].startsWith("AIza")).toBe(true);
  });

  it("warns on Groq-only vision", () => {
    expect(visionDegradeNotice("gsk_aaaaaaaaaaaaaaaaaaaa")).toMatch(/Groq/);
    expect(visionDegradeNotice("AIzaSyCCCCCCCCCCCCCCCCCCCC")).toBeNull();
  });
});
