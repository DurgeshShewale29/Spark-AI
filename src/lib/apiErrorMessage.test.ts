import { describe, expect, it } from "vitest";
import { messageFromApiFailure } from "./apiErrorMessage";

describe("messageFromApiFailure", () => {
  it("extracts JSON error field", () => {
    expect(
      messageFromApiFailure(
        JSON.stringify({
          error:
            "Sign in to use Spark’s API pool, or add your own API key in Settings.",
        })
      )
    ).toMatch(/Sign in to use Spark/);
  });

  it("extracts JSON message field", () => {
    expect(messageFromApiFailure('{"message":"Nope"}')).toBe("Nope");
  });

  it("falls back for plain text and empty", () => {
    expect(messageFromApiFailure("plain boom")).toBe("plain boom");
    expect(messageFromApiFailure("")).toBe("Request failed");
    expect(messageFromApiFailure("", "Custom")).toBe("Custom");
  });
});
