import { describe, it, expect } from "vitest";
import {
  parseAgentSteps,
  parseDebugChecklist,
  stripDebugChecklist,
  splitAgentAndProse,
} from "./sparkRunUi";

describe("parseAgentSteps", () => {
  it("marks last step running when live", () => {
    const text = `[Agent: Router] Classifying…
[Agent: Planner] Plotting…`;
    const steps = parseAgentSteps(text, { live: true });
    expect(steps).toHaveLength(2);
    expect(steps[0].status).toBe("done");
    expect(steps[1].status).toBe("running");
  });

  it("marks failed steps", () => {
    const steps = parseAgentSteps(`[Agent: Pipeline] Failed: boom`);
    expect(steps[0].status).toBe("failed");
  });
});

describe("debug checklist", () => {
  it("parses fixed/skipped lines", () => {
    const text = `- [x] F1: title — fixed
- [ ] F2: api — skipped: out of scope`;
    const items = parseDebugChecklist(text);
    expect(items).toHaveLength(2);
    expect(items[0].status).toBe("fixed");
    expect(items[1].status).toBe("skipped");
    expect(stripDebugChecklist(text)).not.toMatch(/F1/);
  });
});

describe("splitAgentAndProse", () => {
  it("separates agent lines from prose", () => {
    const { agentText, prose } = splitAgentAndProse(
      `[Agent: Fix] Repairing…
Done with the patch.`
    );
    expect(agentText).toMatch(/Fix/);
    expect(prose).toMatch(/Done with the patch/);
  });
});
