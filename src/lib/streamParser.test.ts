import { describe, it, expect } from "vitest";
import { parseGenerateStream, visibleStreamText } from "./streamParser";

describe("visibleStreamText", () => {
  it("cuts at first FILE_START", () => {
    expect(visibleStreamText("Hello\n<FILE_START path='/a'>x")).toBe("Hello");
  });

  it("returns full text when no tags", () => {
    expect(visibleStreamText("Just chatting")).toBe("Just chatting");
  });

  it("strips thinking and plot markers from the chat stream", () => {
    const raw = `<<<SPARK_THINKING>>>secret<<<END_SPARK_THINKING>>>
Visible plan.
<<<SPARK_PLOT_JSON>>>{"goal":"x"}<<<END_SPARK_PLOT_JSON>>>
More text.`;
    const visible = visibleStreamText(raw);
    expect(visible).not.toMatch(/secret|SPARK_THINKING|SPARK_PLOT_JSON/);
    expect(visible).toContain("Visible plan.");
    expect(visible).toContain("More text.");
  });
});

describe("parseGenerateStream", () => {
  it("parses FILE_START blocks", () => {
    const raw = `Done.
<FILE_START path="/app/page.tsx">
export default function Page() { return <div>Hi</div>; }
</FILE_END>`;
    const result = parseGenerateStream(raw);
    expect(result.appliedChanges).toBe(1);
    expect(result.files["/app/page.tsx"]).toContain("Hi");
    expect(result.assistantVisibleText).toBe("Done.");
    expect(result.thinkingText).toBe("");
  });

  it("extracts thinking without breaking FILE_START parse", () => {
    const raw = `<<<SPARK_THINKING>>>
Intent: counter
<<<END_SPARK_THINKING>>>
Summary.
<FILE_START path="/app/page.tsx">
export default function Page(){return null}
</FILE_END>`;
    const result = parseGenerateStream(raw);
    expect(result.thinkingText).toMatch(/Intent: counter/);
    expect(result.assistantVisibleText).toBe("Summary.");
    expect(result.appliedChanges).toBe(1);
  });

  it("applies UPDATE/REPLACE patches", () => {
    const existing = { "/a.ts": "line1\nline2\nline3" };
    const raw = `<UPDATE path="/a.ts">
<REPLACE start="2" end="2">patched</REPLACE>
</UPDATE>`;
    const result = parseGenerateStream(raw, existing);
    expect(result.files["/a.ts"]).toBe("line1\npatched\nline3");
    expect(result.appliedChanges).toBe(1);
  });

  it("handles DELETE tags", () => {
    const existing = { "/gone.ts": "x", "/keep.ts": "y" };
    const raw = `<DELETE path="/gone.ts" />`;
    const result = parseGenerateStream(raw, existing);
    expect(result.files["/gone.ts"]).toBeUndefined();
    expect(result.files["/keep.ts"]).toBe("y");
    expect(result.destroyPaths).toContain("gone.ts");
  });

  it("detects framework mismatch", () => {
    const result = parseGenerateStream(`<MISMATCH requested="vue" />`);
    expect(result.mismatchTarget).toBe("vue-vite");
  });

  it("ignores truncated FILE_START without FILE_END", () => {
    const raw = `Intro
<FILE_START path="/app/page.tsx">
export default function Page() {
  return <div>partial`;
    const result = parseGenerateStream(raw);
    expect(result.appliedChanges).toBe(0);
    expect(result.files["/app/page.tsx"]).toBeUndefined();
    expect(result.assistantVisibleText).toBe("Intro");
  });

  it("parses multiple complete FILE_START blocks", () => {
    const raw = `
<FILE_START path="/a.ts">a</FILE_END>
<FILE_START path="/b.ts">b</FILE_END>`;
    const result = parseGenerateStream(raw);
    expect(result.appliedChanges).toBe(2);
    expect(result.files["/a.ts"]).toBe("a");
    expect(result.files["/b.ts"]).toBe("b");
  });

  it("hides incomplete thinking markers from visible text", () => {
    const visible = visibleStreamText(
      "Before\n<<<SPARK_THINKING>>>\nstill streaming thought"
    );
    expect(visible).toBe("Before");
    expect(visible).not.toMatch(/still streaming/);
  });

  it("cuts visible text at incomplete NEW_RULE", () => {
    expect(visibleStreamText("Ok\n<NEW_RULE>prefer")).toBe("Ok");
  });
});
