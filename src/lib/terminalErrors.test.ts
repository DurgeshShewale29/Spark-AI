import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  stripAnsi,
  looksLikeCompileError,
  isCompileSuccess,
  extractCompileErrorTail,
  createTerminalErrorCapture,
} from "./terminalErrors";

describe("stripAnsi", () => {
  it("removes CSI color codes", () => {
    expect(stripAnsi("\u001b[31mFailed\u001b[0m to compile")).toBe(
      "Failed to compile"
    );
  });
});

describe("looksLikeCompileError / extractCompileErrorTail", () => {
  it("detects Next.js failed compile blocks", () => {
    const raw = `
▲ Next.js 14.2.15
- Local: http://localhost:3000
✓ Ready in 2s
○ Compiling / ...
Failed to compile

./app/page.tsx
Error: 'oops' is not defined

Import trace for requested module:
./app/page.tsx
`;
    expect(looksLikeCompileError(raw)).toBe(true);
    const tail = extractCompileErrorTail(raw);
    expect(tail).toContain("Failed to compile");
    expect(tail).toContain("./app/page.tsx");
    expect(tail).toContain("oops");
  });

  it("detects Vite resolve failures", () => {
    const raw = `[vite] Internal server error: Failed to resolve import "missing-pkg" from "src/App.tsx"`;
    expect(looksLikeCompileError(raw)).toBe(true);
    expect(extractCompileErrorTail(raw)).toContain("Failed to resolve import");
  });

  it("returns null for healthy ready output", () => {
    const raw = `▲ Next.js 14.2.15\n✓ Ready in 1.2s\n✓ Compiled / in 200ms`;
    expect(extractCompileErrorTail(raw)).toBeNull();
  });
});

describe("isCompileSuccess", () => {
  it("true when recent tail shows compiled successfully", () => {
    expect(
      isCompileSuccess("Failed to compile\n...\n✓ Compiled / in 120ms")
    ).toBe(true);
  });

  it("false for error-only buffer", () => {
    expect(isCompileSuccess("Failed to compile\n./app/page.tsx")).toBe(false);
  });
});

describe("createTerminalErrorCapture", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes .spark_error.log after debounce on compile failure", async () => {
    const writeErrorLog = vi.fn();
    const clearErrorLog = vi.fn();
    const cap = createTerminalErrorCapture({
      writeErrorLog,
      clearErrorLog,
      debounceMs: 100,
    });

    cap.push("○ Compiling /\n");
    cap.push("Failed to compile\n\n./app/page.tsx\nError: boom\n");
    expect(writeErrorLog).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    expect(writeErrorLog).toHaveBeenCalledTimes(1);
    expect(String(writeErrorLog.mock.calls[0]![0])).toContain("Failed to compile");
    expect(clearErrorLog).not.toHaveBeenCalled();
    cap.dispose();
  });

  it("clears the log after a successful recompile", async () => {
    const writeErrorLog = vi.fn();
    const clearErrorLog = vi.fn();
    const cap = createTerminalErrorCapture({
      writeErrorLog,
      clearErrorLog,
      debounceMs: 50,
    });

    cap.push("Failed to compile\n./x.tsx\n");
    await vi.advanceTimersByTimeAsync(50);
    expect(writeErrorLog).toHaveBeenCalled();

    cap.push("\n✓ Compiled / in 80ms\n");
    await vi.advanceTimersByTimeAsync(50);
    expect(clearErrorLog).toHaveBeenCalled();
    cap.dispose();
  });

  it("flushes pending error on dispose before debounce fires", () => {
    const writeErrorLog = vi.fn();
    const cap = createTerminalErrorCapture({
      writeErrorLog,
      debounceMs: 5000,
    });
    cap.push("Failed to compile\n./app/page.tsx\nError: boom\n");
    expect(writeErrorLog).not.toHaveBeenCalled();
    cap.dispose();
    expect(writeErrorLog).toHaveBeenCalledTimes(1);
  });
});
