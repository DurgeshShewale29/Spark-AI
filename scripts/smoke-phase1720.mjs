/**
 * Phase 17–20 exit-criteria smoke (static + optional live).
 * Usage: node scripts/smoke-phase1720.mjs
 * Optional: SPARK_SMOKE_BASE=http://127.0.0.1:3000 for live probe
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failed += 1;
  } else {
    console.log(`OK: ${msg}`);
  }
}
function log(section) {
  console.log(`\n--- ${section} ---`);
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}
function exists(rel) {
  return fs.existsSync(path.join(root, rel));
}

console.log("=== Phase 17–20 smoke ===\n");

log("Phase 17 — production checklist");
assert(exists("src/lib/productionChecklist.ts"), "productionChecklist.ts");
assert(exists("src/lib/productionChecklist.test.ts"), "productionChecklist.test.ts");
const page = read("src/app/page.tsx");
assert(page.includes("buildProductionChecklist"), "Ship uses buildProductionChecklist");
assert(page.includes("Ship checklist") || page.includes("isShipOpen"), "Ship UI wired");
const gen = read("src/app/api/generate/route.ts");
assert(gen.includes("isShipProductionIntent"), "generate injects ship intent");
const readme = read("README.md");
assert(readme.includes("Production deploy"), "README Production deploy");
assert(exists("e2e/guest-starter.spec.ts"), "Playwright guest→starter");
const e2e = read("e2e/guest-starter.spec.ts");
assert(e2e.includes("Ship"), "E2E asserts Ship");

log("Phase 18 — domain starters");
const starters = read("src/lib/starters/index.ts");
assert(starters.includes('"saas"'), "saas starter id");
assert(starters.includes('"storefront"'), "storefront starter id");
assert(exists("src/lib/starters/saas.ts"), "saas.ts");
assert(exists("src/lib/starters/storefront.ts"), "storefront.ts");
assert(exists("src/lib/starters/viteReactBase.ts"), "viteReactBase.ts");
assert(page.includes("listStarters"), "UI chips from listStarters");

log("Phase 19 — bridge UX");
const bridgeLib = read("src/lib/runtimeBridge.ts");
assert(
  bridgeLib.includes('BRIDGE_START_COMMAND = "npm run bridge"'),
  "BRIDGE_START_COMMAND"
);
assert(bridgeLib.includes("bridgeStatusLabel"), "bridgeStatusLabel");
const panel = read("src/components/ide/NonWcPreviewPanel.tsx");
assert(panel.includes("BRIDGE_START_COMMAND"), "panel promotes npm run bridge");
assert(panel.includes("Sync"), "panel Sync UX");
assert(readme.includes("Local runtime bridge"), "README bridge section");

log("Phase 20 — research spike (no fleet)");
assert(exists("docs/spikes/remote-runtime.md"), "spike doc present");
const spike = read("docs/spikes/remote-runtime.md");
assert(/do \*\*not\*\* build|do not build/i.test(spike), "spike recommends no fleet");
assert(spike.includes("Promote-to-build criteria"), "promote criteria listed");
const plan = read("plan.md");
assert(plan.includes("Phase 20"), "plan has Phase 20");
assert(/Status:\*\* Done/i.test(plan.match(/### Phase 20[\s\S]*?(?=### |Historical)/)?.[0] || ""), "Phase 20 Done in plan");

log("vitest Phase 17–19 suites");
const vitest = spawn(
  process.platform === "win32" ? "npx.cmd" : "npx",
  [
    "vitest",
    "run",
    "src/lib/productionChecklist.test.ts",
    "src/lib/starters/starters.test.ts",
    "src/lib/runtimeBridge.test.ts",
  ],
  { cwd: root, stdio: "inherit", shell: true }
);
await new Promise((resolve) => vitest.on("close", resolve));
assert(vitest.exitCode === 0, "vitest Phase 17–19");

log("bridge health + sync");
const bridgeProc = spawn(process.execPath, [path.join(root, "scripts/spark-bridge.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    SPARK_BRIDGE_PORT: "8765",
    SPARK_BRIDGE_PREVIEW: "http://127.0.0.1:9999",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
await new Promise((r) => setTimeout(r, 800));
try {
  const health = await fetch("http://127.0.0.1:8765/health");
  const hj = await health.json();
  assert(health.ok && hj.ok, "bridge /health");
  const sync = await fetch("http://127.0.0.1:8765/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      files: { "/README.md": "# spike smoke\n" },
      language: "python",
      runCommands: ["python app.py"],
    }),
  });
  const sj = await sync.json();
  assert(sync.ok && sj.ok, "bridge /sync");
  assert(
    fs.existsSync(path.join(root, ".spark-bridge-work", "README.md")),
    "sync wrote .spark-bridge-work"
  );
} catch (e) {
  assert(false, `bridge probe: ${e instanceof Error ? e.message : e}`);
} finally {
  bridgeProc.kill();
}

const base = process.env.SPARK_SMOKE_BASE || "http://127.0.0.1:3000";
log(`live @ ${base}`);
try {
  const home = await fetch(base, { redirect: "manual" });
  assert(home.status >= 200 && home.status < 500, `home HTTP ${home.status}`);
} catch {
  console.log(`SKIP live — ${base} not reachable (start next dev)`);
}

console.log(
  failed
    ? `\n=== Phase 17–20 smoke FAILED (${failed}) ===\n`
    : "\n=== Phase 17–20 smoke PASSED ===\n"
);
process.exit(failed ? 1 : 0);
