import { describe, it, expect } from "vitest";
import {
  resolveModelTier,
  geminiModelsForTier,
  GEMINI_LITE_MODELS,
  GEMINI_AGENT_MODELS,
} from "./aiClient";

describe("resolveModelTier", () => {
  it("maps Ask/Plan/JSON labels to lite", () => {
    expect(resolveModelTier("ask-lite")).toBe("lite");
    expect(resolveModelTier("agent-json")).toBe("lite");
    expect(resolveModelTier("planner")).toBe("lite");
  });

  it("maps Agent main to agent tier", () => {
    expect(resolveModelTier("agent-main")).toBe("agent");
    expect(resolveModelTier("")).toBe("agent");
  });

  it("returns distinct model lists per tier", () => {
    expect(geminiModelsForTier("lite")[0]).toBe(GEMINI_LITE_MODELS[0]);
    expect(geminiModelsForTier("agent")[0]).toBe(GEMINI_AGENT_MODELS[0]);
  });
});
