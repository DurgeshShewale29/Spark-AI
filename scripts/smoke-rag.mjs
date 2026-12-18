/**
 * Phase 8 RAG smoke — no network. Runs the RAG + search_code unit suites.
 * Run: node scripts/smoke-rag.mjs
 */
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

console.log("\n=== RAG smoke (codebaseRag + search_code) ===\n");
const r = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["vitest", "run", "src/lib/codebaseRag.test.ts", "src/lib/agents/tools.test.ts"],
  { cwd: root, stdio: "inherit", shell: true }
);
process.exit(r.status === 0 ? 0 : 1);
