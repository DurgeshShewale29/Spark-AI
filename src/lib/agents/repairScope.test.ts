import { describe, it, expect } from "vitest";
import { inferRepairScope } from "./repairScope";

describe("inferRepairScope", () => {
  it("prefers frontend_only for page/UI findings", () => {
    expect(
      inferRepairScope({
        findings: [
          {
            id: "F1",
            file: "/app/page.tsx",
            severity: "suggestion",
            message: "Add loading spinner",
          },
        ],
      })
    ).toBe("frontend_only");
  });

  it("prefers backend_only for api/db findings", () => {
    expect(
      inferRepairScope({
        findings: [
          {
            id: "F1",
            file: "/app/api/todos/route.ts",
            severity: "error",
            message: "Missing try/catch",
          },
        ],
      })
    ).toBe("backend_only");
  });

  it("uses runtime error text for fix mode", () => {
    expect(
      inferRepairScope({
        runtimeErrors: ["Failed to compile\n./app/page.tsx\nSyntax error"],
      })
    ).toBe("frontend_only");
  });

  it("defaults to fullstack when both sides mentioned", () => {
    expect(
      inferRepairScope({
        findings: [
          { id: "F1", file: "/app/page.tsx", severity: "info", message: "UI" },
          { id: "F2", file: "/lib/db.ts", severity: "info", message: "DB" },
        ],
      })
    ).toBe("fullstack");
  });
});
