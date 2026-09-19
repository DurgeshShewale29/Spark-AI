import { describe, it, expect } from "vitest";
import {
  parseReviewText,
  normalizeFindings,
  isChatDebugFixIntent,
  extractReviewFromChat,
  looksLikeCodeReview,
} from "./debugFindings";

describe("parseReviewText", () => {
  it("parses path:line — message bullets", () => {
    const text = `
- /app/page.tsx:42: Button has no loading state
- /lib/db.ts: Missing id uniqueness check
`;
    const findings = parseReviewText(text);
    expect(findings.length).toBe(2);
    expect(findings[0].file).toContain("page.tsx");
    expect(findings[0].startLine).toBe(42);
    expect(findings[1].file).toContain("db.ts");
  });

  it("falls back to whole review as one finding", () => {
    const findings = parseReviewText("Please make the form validate email before submit.");
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toMatch(/validate email/i);
  });
});

describe("normalizeFindings", () => {
  it("accepts structured client payloads", () => {
    const findings = normalizeFindings([
      { file: "/app/page.tsx", line: 10, message: "Use key on list", severity: "warning" },
      { message: "" },
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0].startLine).toBe(10);
    expect(findings[0].severity).toBe("warning");
  });
});

describe("chat-driven debug intent", () => {
  it("detects fix-all-bugs style prompts", () => {
    expect(isChatDebugFixIntent("fix all bugs")).toBe(true);
    expect(isChatDebugFixIntent("Please fix these issues")).toBe(true);
    expect(isChatDebugFixIntent("apply the review")).toBe(true);
    expect(isChatDebugFixIntent("build a todo app with auth")).toBe(false);
  });

  it("extracts the latest review from chat history", () => {
    const review = `Code review findings:
- /app/page.tsx: Missing loading state on submit
- /lib/db.ts: Ensure unique ids on create`;
    const extracted = extractReviewFromChat([
      { role: "user", content: "review my code" },
      { role: "assistant", content: `[Agent: Reviewer] Done\n${review}\n- Pro Prompt: add dark mode` },
      { role: "user", content: "fix all bugs" },
    ]);
    expect(extracted).toBeTruthy();
    expect(looksLikeCodeReview(extracted!)).toBe(true);
    expect(extracted).toMatch(/page\.tsx/);
    expect(extracted).not.toMatch(/Pro Prompt/i);
  });

  it("does not treat a fix-completion + Pro Prompt as the review", () => {
    const review = `Code review findings:
- /app/page.tsx: Change title text`;
    const extracted = extractReviewFromChat([
      { role: "user", content: "review my code" },
      { role: "assistant", content: review },
      {
        role: "user",
        content:
          "fix all bugs\n\n--- Code review / findings ---\n- /app/page.tsx: Change title text",
      },
      {
        role: "assistant",
        content:
          "Patched.\n- [x] F1: title — fixed\n- **Pro Prompt:** Add a badge\n- **Pro Prompt:** Add a theme toggle",
      },
    ]);
    expect(extracted).toMatch(/Change title text/);
    expect(extracted).not.toMatch(/Add a badge/i);
  });
});
