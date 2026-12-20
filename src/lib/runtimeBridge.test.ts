import { describe, expect, it } from "vitest";
import {
  BRIDGE_START_COMMAND,
  DEFAULT_BRIDGE_URL,
  bridgeStatusLabel,
  isLocalPreviewUrl,
  normalizeBridgeBaseUrl,
  safePreviewUrl,
} from "./runtimeBridge";

describe("runtimeBridge helpers", () => {
  it("normalizes bridge base URLs", () => {
    expect(normalizeBridgeBaseUrl("")).toBe(DEFAULT_BRIDGE_URL);
    expect(normalizeBridgeBaseUrl("http://127.0.0.1:8765/")).toBe(
      "http://127.0.0.1:8765"
    );
    expect(normalizeBridgeBaseUrl("ftp://evil")).toBe(DEFAULT_BRIDGE_URL);
  });

  it("detects local preview hosts", () => {
    expect(isLocalPreviewUrl("http://127.0.0.1:8000")).toBe(true);
    expect(isLocalPreviewUrl("http://localhost:3000/app")).toBe(true);
    expect(isLocalPreviewUrl("https://example.com")).toBe(false);
  });

  it("only allows http(s) preview URLs to be iframed", () => {
    expect(safePreviewUrl("http://127.0.0.1:8000")).toBe(
      "http://127.0.0.1:8000/"
    );
    expect(safePreviewUrl(" https://example.com/app ")).toBe(
      "https://example.com/app"
    );
    expect(safePreviewUrl("javascript:alert(1)")).toBeNull();
    expect(safePreviewUrl("data:text/html,<script>1</script>")).toBeNull();
    expect(safePreviewUrl("not a url")).toBeNull();
    expect(safePreviewUrl(null)).toBeNull();
    expect(safePreviewUrl("")).toBeNull();
  });

  it("exposes npm run bridge as the start command", () => {
    expect(BRIDGE_START_COMMAND).toBe("npm run bridge");
  });

  it("labels bridge statuses for UI", () => {
    expect(bridgeStatusLabel("disconnected")).toBe("Not connected");
    expect(bridgeStatusLabel("connecting")).toMatch(/Connecting/);
    expect(bridgeStatusLabel("connected")).toBe("Connected");
    expect(bridgeStatusLabel("error")).toMatch(/failed/i);
  });
});
