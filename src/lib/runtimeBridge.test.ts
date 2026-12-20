import { describe, expect, it } from "vitest";
import {
  BRIDGE_START_COMMAND,
  DEFAULT_BRIDGE_URL,
  bridgeStatusLabel,
  isLocalPreviewUrl,
  normalizeBridgeBaseUrl,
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
