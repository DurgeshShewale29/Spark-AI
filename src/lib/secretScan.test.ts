import { describe, expect, it } from "vitest";
import { scanProjectSecrets } from "./secretScan";

describe("secretScan", () => {
  it("flags .env paths", () => {
    const f = scanProjectSecrets({ "/.env.local": "FOO=bar" });
    expect(f.some((x) => x.kind === "env_or_credential_file")).toBe(true);
  });

  it("flags API key patterns in content", () => {
    const f = scanProjectSecrets({
      "/app/page.tsx": 'const k = "AIzaSyA-test-key-12345678901234567890";',
    });
    expect(f.some((x) => x.kind === "google_api_key")).toBe(true);
  });

  it("passes clean UI files", () => {
    expect(
      scanProjectSecrets({
        "/src/App.tsx": "export default function App() { return <div>Hi</div>; }",
      })
    ).toHaveLength(0);
  });
});
