import { describe, expect, it } from "vitest";
import {
  getStarter,
  listStarters,
  starterHasForcedBackend,
} from "./index";

describe("starters", () => {
  it("exposes landing, dashboard, and crud packs", () => {
    const ids = listStarters().map((s) => s.id).sort();
    expect(ids).toEqual(["crud", "dashboard", "landing"]);
  });

  it("never ships forced DB/API paths", () => {
    for (const pack of listStarters()) {
      expect(starterHasForcedBackend(pack.files)).toBe(false);
      expect(pack.framework).toBe("react-vite");
      expect(pack.files["/src/App.tsx"] || pack.files["src/App.tsx"]).toBeTruthy();
      expect(pack.files["/package.json"]).toBeTruthy();
    }
  });

  it("getStarter resolves known ids", () => {
    expect(getStarter("landing")?.label).toMatch(/landing/i);
    expect(getStarter("nope")).toBeUndefined();
  });
});
