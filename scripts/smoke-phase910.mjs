/**
 * Phase 9 + 10 smoke — unit suites (no network / no Mongo required).
 * Run: node scripts/smoke-phase910.mjs
 */
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const suites = [
  "src/lib/agents/plotCache.test.ts",
  "src/lib/agents/reviewerGate.test.ts",
  "src/lib/aiClient.tier.test.ts",
  "src/lib/historyRevision.test.ts",
  "src/lib/agents/orchestrator.test.ts",
];

console.log("\n=== Phase 9–10 smoke ===\n");
const r = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["vitest", "run", ...suites],
  { cwd: root, stdio: "inherit", shell: true }
);
process.exit(r.status === 0 ? 0 : 1);
