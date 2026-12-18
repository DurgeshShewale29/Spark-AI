import { describe, expect, it } from "vitest";
import {
  DEFAULT_BRIDGE_URL,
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
});
