/**
 * Phase 11–12 smoke — unit suites (no live server required).
 * Run: node scripts/smoke-phase1112.mjs
 */
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const suites = [
  "src/lib/agents/ai.test.ts",
  "src/lib/agents/router.normalize.test.ts",
  "src/lib/agents/planner.normalize.test.ts",
  "src/lib/streamParser.test.ts",
  "src/lib/agents/restraint.test.ts",
  "src/lib/patchReview.test.ts",
];

console.log("\n=== Phase 11–12 smoke ===\n");
const r = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["vitest", "run", ...suites],
  { cwd: root, stdio: "inherit", shell: true }
);
process.exit(r.status === 0 ? 0 : 1);
