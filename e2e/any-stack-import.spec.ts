import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { execSync } from "node:child_process";

/**
 * Any-language path: import a FastAPI zip → non-WC preview / bridge panel (not WebContainer).
 */
function ensureFastapiZip(): string {
  const dir = path.join(os.tmpdir(), "spark-py-e2e");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "main.py"),
    "from fastapi import FastAPI\napp = FastAPI()\n@app.get('/')\ndef root():\n    return {'ok': True}\n"
  );
  fs.writeFileSync(path.join(dir, "requirements.txt"), "fastapi\nuvicorn\n");
  fs.writeFileSync(path.join(dir, "README.md"), "# FastAPI hello\n");
  const zipPath = path.join(os.tmpdir(), "spark-fastapi-e2e.zip");
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  if (process.platform === "win32") {
    execSync(
      `powershell -NoProfile -Command "Compress-Archive -Path '${dir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force"`
    );
  } else {
    execSync(`cd "${dir}" && zip -q -r "${zipPath}" .`);
  }
  return zipPath;
}

test.describe("any-stack FastAPI import", () => {
  test("guest imports Python zip and sees local bridge / non-WC preview UI", async ({
    page,
  }) => {
    const zipPath = ensureFastapiZip();

    await page.goto("/");
    const guest = page.getByRole("button", { name: "Continue as Guest" });
    await expect(guest).toBeVisible({ timeout: 30_000 });
    await guest.click();

    // Open attachment → Import zip
    await page.getByRole("button", { name: "Attach" }).click();
    await page.getByText("Import (.zip)").click();
    await expect(
      page.getByRole("heading", { name: "Import Project" })
    ).toBeVisible();

    // Hidden input stays in the DOM; modal button only closes then triggers click.
    const fileInput = page.locator('input[type="file"][accept=".zip"]');
    await fileInput.setInputFiles(zipPath);
    await expect(page.getByRole("button", { name: "main.py" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole("button", { name: "requirements.txt" })
    ).toBeVisible();
    await expect(
      page.getByText(/python|FastAPI|bridge|not available for this stack/i).first()
    ).toBeVisible();

    // Switch to Preview — should be NonWc bridge panel, not WC install
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(
      page.getByText(/Preview not in-browser|npm run bridge/i).first()
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/npm run bridge/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  });
});
