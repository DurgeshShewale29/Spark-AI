import { describe, it, expect } from "vitest";
import { mapCategoryToRuleFields } from "./GlobalRule";

describe("mapCategoryToRuleFields", () => {
  it("maps auto-learned", () => {
    expect(mapCategoryToRuleFields("auto-learned")).toEqual({
      ruleType: "auto-learned",
      scope: "general",
    });
  });

  it("maps scope categories to project-directive", () => {
    expect(mapCategoryToRuleFields("frontend")).toEqual({
      ruleType: "project-directive",
      scope: "frontend",
    });
  });

  it("maps manual-injection / unknown to project-directive", () => {
    expect(mapCategoryToRuleFields("manual-injection").ruleType).toBe("project-directive");
    expect(mapCategoryToRuleFields(undefined).ruleType).toBe("project-directive");
  });
});
