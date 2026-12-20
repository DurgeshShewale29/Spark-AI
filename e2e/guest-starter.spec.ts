import { test, expect } from "@playwright/test";

/**
 * Phase 11 exit criterion: guest can apply an instant starter and see a file tree
 * without calling the LLM generate path.
 */
test.describe("guest → Landing starter", () => {
  test("Continue as Guest, apply Landing page, see project files", async ({
    page,
  }) => {
    await page.goto("/");

    // Auth gate may already be dismissed (prior guest session in this browser).
    const guest = page.getByRole("button", { name: "Continue as Guest" });
    const starters = page.getByText("Instant starters · no database");
    const signInHeading = page.getByRole("heading", {
      name: "Sign in to continue",
    });

    await Promise.race([
      guest.waitFor({ state: "visible", timeout: 30_000 }),
      starters.waitFor({ state: "visible", timeout: 30_000 }),
    ]).catch(() => undefined);

    if (await signInHeading.isVisible().catch(() => false)) {
      await expect(guest).toBeVisible({ timeout: 5_000 });
      await guest.click();
      await expect(signInHeading).toBeHidden({ timeout: 15_000 });
    } else if (await guest.isVisible().catch(() => false)) {
      await guest.click();
      await expect(signInHeading).toBeHidden({ timeout: 15_000 });
    }

    await expect(starters).toBeVisible({ timeout: 15_000 });

    const landing = page.getByRole("button", { name: "Landing page" });
    await expect(landing).toBeVisible();
    await landing.click();

    await expect(page.getByRole("button", { name: /Files/i })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("button", { name: "App.tsx" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "package.json" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Checkpoints" })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Ship" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Preview", exact: true })
    ).toBeVisible();

    await page.getByRole("button", { name: "Ship" }).click();
    await expect(
      page.getByRole("heading", { name: "Ship checklist" })
    ).toBeVisible();
    await expect(page.getByText(/Status:/i)).toBeVisible();

    // Minimal starters must not force DB / API scaffolding
    await expect(page.getByRole("button", { name: "db.ts" })).toHaveCount(0);
  });
});
