import { describe, it, expect } from "vitest";
import {
  inferAllowedPaths,
  inferAllowedPathsFromText,
  inferRepairScope,
} from "./repairScope";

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

describe("inferAllowedPaths", () => {
  it("resolves finding files against the project map", () => {
    const paths = inferAllowedPaths({
      findings: [
        {
          id: "F1",
          file: "app/page.tsx",
          severity: "error",
          message: "bug",
        },
      ],
      currentFiles: { "/app/page.tsx": "x", "/lib/db.ts": "y" },
    });
    expect(paths).toContain("/app/page.tsx");
    expect(paths).not.toContain("/lib/db.ts");
  });

  it("extracts paths from runtime error text", () => {
    const paths = inferAllowedPaths({
      runtimeErrors: ["Failed to compile\n./app/page.tsx\nSyntax error"],
      currentFiles: { "/app/page.tsx": "x" },
    });
    expect(paths).toContain("/app/page.tsx");
  });

  it("returns undefined when nothing resolvable", () => {
    expect(
      inferAllowedPaths({
        findings: [{ id: "F1", severity: "info", message: "general note" }],
        currentFiles: { "/app/page.tsx": "x" },
      })
    ).toBeUndefined();
  });

  it("inferAllowedPathsFromText finds mentioned project paths", () => {
    const paths = inferAllowedPathsFromText(
      "Please fix app/page.tsx loading state",
      { "/app/page.tsx": "x", "/lib/db.ts": "y" }
    );
    expect(paths).toContain("/app/page.tsx");
  });
});
