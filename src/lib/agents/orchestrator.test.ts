import { describe, it, expect, vi } from "vitest";
import {
  dropErrorsForPath,
  runToolOrchestrator,
  throwIfAborted,
} from "./orchestrator";
import type { ArchitecturePlot } from "./types";
import type { GenerativeModel } from "./ai";

const plot: ArchitecturePlot = {
  title: "T",
  summary: "S",
  decisions: [],
  features: [],
  dataModel: [],
  apiContracts: [],
  fileTree: ["/app/page.tsx"],
  uiSections: [],
  risks: [],
};

function mockModel(calls: unknown[]): GenerativeModel {
  let i = 0;
  return {
    generateContent: vi.fn(async () => {
      const payload = calls[Math.min(i, calls.length - 1)];
      i += 1;
      return {
        response: {
          text: () => JSON.stringify(payload),
        },
      };
    }),
    generateContentStream: vi.fn(),
  };
}

describe("dropErrorsForPath", () => {
  it("removes errors mentioning the patched file", () => {
    const next = dropErrorsForPath(
      [
        "Failed to compile\n./app/page.tsx\nSyntax error",
        "Other: /lib/db.ts missing export",
      ],
      "/app/page.tsx"
    );
    expect(next).toHaveLength(1);
    expect(next[0]).toMatch(/db\.ts/);
  });
});

describe("throwIfAborted", () => {
  it("throws AbortError when aborted", () => {
    const c = new AbortController();
    c.abort();
    expect(() => throwIfAborted(c.signal)).toThrow(/stopped/i);
  });
});

describe("runToolOrchestrator verify", () => {
  it("blocks finish until get_runtime_errors when errors exist", async () => {
    const model = mockModel([
      { action: "finish", summary: "too soon" },
      { action: "get_runtime_errors" },
      {
        action: "apply_patch",
        path: "/app/page.tsx",
        content: "export default function Page(){return null}",
      },
      { action: "finish", summary: "fixed page" },
    ]);
    const progress: string[] = [];
    const result = await runToolOrchestrator({
      model,
      userRequest: "fix page syntax",
      plot,
      currentFiles: { "/app/page.tsx": "broken" },
      runtimeErrors: ["Failed to compile ./app/page.tsx Syntax error"],
      maxSteps: 8,
      verifyRounds: 2,
      surgical: true,
      allowedPaths: ["/app/page.tsx"],
      onProgress: (l) => progress.push(l),
    });

    let out = "";
    for await (const chunk of result.stream) out += chunk.text();
    expect(out).toContain("<FILE_START path=\"/app/page.tsx\">");
    expect(progress.some((p) => /Verify|get_runtime_errors|Blocked finish/i.test(p))).toBe(
      true
    );
  });

  it("honors AbortSignal during the loop", async () => {
    const controller = new AbortController();
    const model = mockModel([{ action: "list_files" }]);
    // Abort before first step check after model would be called — abort immediately
    controller.abort();
    await expect(
      runToolOrchestrator({
        model,
        userRequest: "x",
        plot,
        currentFiles: { "/a.ts": "1" },
        onProgress: () => {},
        signal: controller.signal,
      })
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
