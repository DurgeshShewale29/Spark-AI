import { describe, expect, it } from "vitest";
import {
  getStarter,
  listStarters,
  starterHasForcedBackend,
} from "./index";

describe("starters", () => {
  it("exposes landing, dashboard, crud, saas, and storefront packs", () => {
    const ids = listStarters().map((s) => s.id).sort();
    expect(ids).toEqual(["crud", "dashboard", "landing", "saas", "storefront"]);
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
    expect(getStarter("saas")?.label).toMatch(/saas/i);
    expect(getStarter("storefront")?.description).toMatch(/cart/i);
    expect(getStarter("nope")).toBeUndefined();
  });

  it("saas and storefront stay UI-only (no prisma/env/api)", () => {
    for (const id of ["saas", "storefront"] as const) {
      const pack = getStarter(id)!;
      const paths = Object.keys(pack.files).join("\n");
      expect(paths).not.toMatch(/prisma|\.env|app\/api|lib\/db/i);
      expect(pack.files["/src/App.tsx"]).toMatch(/useState/);
    }
  });
});
