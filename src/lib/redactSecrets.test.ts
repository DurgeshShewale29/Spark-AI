import { describe, expect, it } from "vitest";
import { redactSecrets } from "./redactSecrets";

describe("redactSecrets", () => {
  it("redacts google and groq keys", () => {
    const s = redactSecrets(
      "fail AIzaSyA-test-key-12345678901234567890 and gsk_abcdefghijklmnopqrstuvwxyz12"
    );
    expect(s).not.toMatch(/AIza/);
    expect(s).not.toMatch(/gsk_/);
    expect(s).toContain("[REDACTED]");
  });
});
