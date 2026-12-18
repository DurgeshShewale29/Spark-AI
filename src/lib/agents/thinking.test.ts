import { describe, it, expect } from "vitest";
import {
  buildThinkingBlock,
  extractThinking,
  THINKING_START,
  THINKING_END,
} from "./thinking";

describe("extractThinking", () => {
  it("extracts a complete thinking block", () => {
    const raw = `${THINKING_START}\n**Intent:** hi\n${THINKING_END}\nHello`;
    const { thinking, rest } = extractThinking(raw);
    expect(thinking).toContain("Intent");
    expect(rest).toBe("Hello");
  });

  it("captures partial thinking while streaming (no end marker yet)", () => {
    const raw = `${THINKING_START}\n**Intent:** building`;
    const { thinking, rest } = extractThinking(raw);
    expect(thinking).toContain("building");
    expect(rest).toBe("");
  });
});

describe("buildThinkingBlock", () => {
  it("wraps intent/stack/plan", () => {
    const block = buildThinkingBlock({
      intent: "counter",
      stack: "python",
      steps: ["Plan", "Implement"],
    });
    expect(block).toContain(THINKING_START);
    expect(block).toContain("counter");
    expect(block).toContain("python");
    expect(block).toContain("1. Plan");
  });
});
