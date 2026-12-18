import { describe, it, expect } from "vitest";
import {
  inferNeedsFromPrompt,
  looksUiOnly,
  ruleLooksForceful,
  stripUnsolicitedBackendXml,
} from "./restraint";

describe("restraint", () => {
  it("treats landing/counter as UI-only", () => {
    expect(looksUiOnly("Build a landing page for a SaaS")).toBe(true);
    expect(looksUiOnly("minimal counter with buttons")).toBe(true);
  });

  it("does not treat API/DB asks as UI-only", () => {
    expect(looksUiOnly("Build a notes app with save API")).toBe(false);
    expect(looksUiOnly("Create CRUD with database")).toBe(false);
  });

  it("infers needsDatabase/needsApi from prompt", () => {
    expect(inferNeedsFromPrompt("Build a landing page")).toEqual({
      needsDatabase: false,
      needsApi: false,
    });
    const notes = inferNeedsFromPrompt("Build a notes app with save API");
    expect(notes.needsApi).toBe(true);
  });

  it("flags forceful Hive rules", () => {
    expect(ruleLooksForceful("Always use MongoDB for storage")).toBe(true);
    expect(ruleLooksForceful("Prefer lucide icons for UI")).toBe(false);
  });

  it("strips unsolicited db.ts and API files for UI-only plots", () => {
    const raw = `Summary
<FILE_START path="/app/page.tsx">
export default function Page(){return null}
</FILE_END>
<FILE_START path="/lib/db.ts">
export const db = {}
</FILE_END>
<FILE_START path="/app/api/todos/route.ts">
export async function GET(){}
</FILE_END>`;
    const stripped = stripUnsolicitedBackendXml(raw, {
      needsDatabase: false,
      needsApi: false,
    });
    expect(stripped).toContain("/app/page.tsx");
    expect(stripped).not.toMatch(/\/lib\/db\.ts/);
    expect(stripped).not.toMatch(/\/app\/api\//);
  });

  it("keeps db/api when needs flags are true", () => {
    const raw = `<FILE_START path="/lib/db.ts">x</FILE_END>
<FILE_START path="/app/api/x/route.ts">y</FILE_END>`;
    const kept = stripUnsolicitedBackendXml(raw, {
      needsDatabase: true,
      needsApi: true,
    });
    expect(kept).toContain("/lib/db.ts");
    expect(kept).toContain("/app/api/x/route.ts");
  });
});
