/**
 * Phase 13–16 smoke — unit suites + local bridge + live API probes.
 * Usage:
 *   node scripts/smoke-phase1316.mjs
 *   BASE_URL=http://localhost:3000 node scripts/smoke-phase1316.mjs
 */
import { spawn, spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const BRIDGE = "http://127.0.0.1:8765";

const suites = [
  "src/lib/starters/starters.test.ts",
  "src/lib/projectMemory.test.ts",
  "src/lib/secretScan.test.ts",
  "src/lib/sanitizeHiveRule.test.ts",
  "src/lib/redactSecrets.test.ts",
  "src/lib/apiKeyManager.test.ts",
  "src/lib/runtimeBridge.test.ts",
  "src/lib/exportZip.test.ts",
  "src/lib/agents/vision.test.ts",
];

function log(msg) {
  console.log(msg);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { res, json, text };
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { method: "GET" });
      if (res.ok || res.status === 401 || res.status === 404) return true;
    } catch {
      /* retry */
    }
    await wait(500);
  }
  return false;
}

log("\n=== Phase 13–16 smoke ===\n");

// 1) Unit suites
log("--- vitest Phase 13–16 ---");
const vitest = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["vitest", "run", "--pool=forks", "--maxWorkers=2", ...suites],
  { cwd: root, stdio: "inherit", shell: true }
);
assert(vitest.status === 0, "vitest failed");

// 2) Starters have no forced backend (direct import via node evaluation of built paths)
log("--- starter backend paths ---");
const starterIndex = fs.readFileSync(
  path.join(root, "src/lib/starters/index.ts"),
  "utf8"
);
assert(starterIndex.includes("landing"), "missing landing starter");
assert(starterIndex.includes("dashboard"), "missing dashboard starter");
assert(starterIndex.includes("crud"), "missing crud starter");
assert(starterIndex.includes("saas"), "missing saas starter");
assert(starterIndex.includes("storefront"), "missing storefront starter");
assert(starterIndex.includes("FORBIDDEN"), "missing forced-backend guard");

const bridgeLib = fs.readFileSync(
  path.join(root, "src/lib/runtimeBridge.ts"),
  "utf8"
);
assert(
  bridgeLib.includes('BRIDGE_START_COMMAND = "npm run bridge"'),
  "missing BRIDGE_START_COMMAND"
);
assert(bridgeLib.includes("bridgeStatusLabel"), "missing bridgeStatusLabel");
const bridgePanel = fs.readFileSync(
  path.join(root, "src/components/ide/NonWcPreviewPanel.tsx"),
  "utf8"
);
assert(
  bridgePanel.includes("BRIDGE_START_COMMAND"),
  "panel should promote npm run bridge"
);
assert(bridgePanel.includes("Sync files again") || bridgePanel.includes("Sync"), "missing sync UX");

// 3) Start bridge, probe health + sync
log("--- spark-bridge ---");
const bridgeProc = spawn(
  process.execPath,
  [path.join(root, "scripts/spark-bridge.mjs")],
  {
    cwd: root,
    env: {
      ...process.env,
      SPARK_BRIDGE_PORT: "8765",
      SPARK_BRIDGE_PREVIEW: "http://127.0.0.1:9999",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }
);
bridgeProc.stdout?.resume();
bridgeProc.stderr?.resume();

try {
  const up = await waitFor(`${BRIDGE}/health`, 30);
  assert(up, "bridge did not become healthy");
  const health = await fetchJson(`${BRIDGE}/health`);
  assert(health.json?.ok === true, "bridge /health ok=false");
  assert(
    health.json?.previewUrl === "http://127.0.0.1:9999",
    "bridge previewUrl mismatch"
  );

  const sync = await fetchJson(`${BRIDGE}/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      files: { "/README.md": "# smoke", "/main.py": "print('hi')" },
      language: "python",
      runCommands: ["python main.py"],
    }),
  });
  assert(sync.res.ok, `bridge /sync failed: ${sync.res.status}`);
  assert(sync.json?.ok === true, "bridge sync ok=false");
  const workReadme = path.join(root, ".spark-bridge-work", "README.md");
  assert(fs.existsSync(workReadme), "bridge did not write synced files");
  log("bridge health + sync OK");
} finally {
  bridgeProc.kill();
}

// 4) Live Next API probes (optional if server up)
log(`--- live API @ ${BASE} ---`);
const appUp = await waitFor(`${BASE}/api/health/mongo`, 6);
if (!appUp) {
  log(`SKIP live API — ${BASE} not reachable (start next dev to probe routes)`);
} else {
  // Anon generate without BYOK → 401
  const gen = await fetchJson(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: "hi" }],
      framework: "react-vite",
    }),
  });
  assert(
    gen.res.status === 401 || gen.res.status === 429,
    `generate expected 401/429 without auth/BYOK, got ${gen.res.status}`
  );
  log(`generate anon → ${gen.res.status} OK`);

  // Enhance anon without BYOK → 401
  const enh = await fetchJson(`${BASE}/api/enhance`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "landing page" }),
  });
  assert(
    enh.res.status === 401 || enh.res.status === 429,
    `enhance expected 401/429, got ${enh.res.status}`
  );
  log(`enhance anon → ${enh.res.status} OK`);

  // Copilot anon → 401
  const cop = await fetchJson(`${BASE}/api/copilot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: "const a = ", suffix: ";" }),
  });
  assert(
    cop.res.status === 401 || cop.res.status === 429,
    `copilot expected 401/429, got ${cop.res.status}`
  );
  log(`copilot anon → ${cop.res.status} OK`);

  // Export without auth → 401
  const exp = await fetchJson(`${BASE}/api/export/github`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      files: { "/.env.local": "SECRET=1" },
      repoName: "x",
      githubToken: "ghp_fake",
    }),
  });
  assert(
    exp.res.status === 401 || exp.res.status === 403,
    `export expected 401/403, got ${exp.res.status}`
  );
  log(`export github → ${exp.res.status} OK`);

  // History share without auth → 401
  const share = await fetchJson(`${BASE}/api/history/share`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "nope", isShared: true }),
  });
  assert(share.res.status === 401, `share expected 401, got ${share.res.status}`);
  log(`history share anon → 401 OK`);

  // Public share GET for missing id → 404 (rate-limited path alive)
  const pub = await fetchJson(`${BASE}/api/share/does-not-exist-smoke`);
  assert(
    pub.res.status === 404 || pub.res.status === 429,
    `share/[id] expected 404/429, got ${pub.res.status}`
  );
  log(`share/[id] → ${pub.res.status} OK`);
}

log("\n=== Phase 13–16 smoke PASSED ===\n");
process.exit(0);
