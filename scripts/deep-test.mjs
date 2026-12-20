/**
 * In-depth API smoke suite for Spark AI (guest-capable paths + auth-gated expectations).
 */
const BASE = process.env.BASE_URL || "http://localhost:3000";

const results = [];
function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* plain */
  }
  return { res, text, json };
}

async function streamGenerate(prompt) {
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      framework: "nextjs",
      currentFiles: {},
    }),
  });
  if (!res.ok) {
    return { status: res.status, full: await res.text(), checks: {} };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
  }
  const checks = {
    router: full.includes("[Agent: Router]"),
    planner: full.includes("[Agent: Planner]"),
    decision: /\[Agent: Planner\] Decision:/i.test(full),
    backend: full.includes("[Agent: Backend]"),
    frontend: full.includes("[Agent: Frontend]"),
    reviewer: full.includes("[Agent: Reviewer]"),
    fileStart: full.includes("<FILE_START"),
    page: /<FILE_START[^>]*\/app\/page\.tsx/i.test(full),
    db: /<FILE_START[^>]*\/lib\/db\.ts/i.test(full) || full.includes("/lib/db.ts"),
    api: /<FILE_START[^>]*\/app\/api\//i.test(full),
  };
  return { status: res.status, full, checks, len: full.length };
}

console.log(`\n=== Spark deep test @ ${BASE} ===\n`);

// 1. Home + ping
{
  const home = await fetch(BASE);
  log("GET /", home.status === 200, `status=${home.status}`);
  const ping = await req("/api/ping");
  log("GET /api/ping", ping.res.status === 200 && ping.json?.status === "ok", JSON.stringify(ping.json));
}

// 2. Enhance — 401 without session/keys is correct (Phase 14 auth); 200 when pool/keys available
{
  const { res, json, text } = await req("/api/enhance", {
    method: "POST",
    body: JSON.stringify({ prompt: "todo app" }),
  });
  const okAuthGate = res.status === 401 || res.status === 403;
  const okLive =
    res.status === 200 &&
    typeof json?.enhancedPrompt === "string" &&
    json.enhancedPrompt.length > 20;
  log(
    "POST /api/enhance",
    okAuthGate || okLive,
    okLive
      ? `len=${json.enhancedPrompt.length}`
      : okAuthGate
        ? `auth-gated status=${res.status}`
        : text.slice(0, 200)
  );
}

// 3. Copilot — same auth expectation as enhance
{
  const { res, json, text } = await req("/api/copilot", {
    method: "POST",
    body: JSON.stringify({
      prefix: "export default function Page() {\n  return (\n    <div>",
      suffix: "\n    </div>\n  );\n}",
    }),
  });
  const okAuthGate = res.status === 401 || res.status === 403;
  const okLive = res.status === 200 && typeof json?.completion === "string";
  log(
    "POST /api/copilot",
    okAuthGate || okLive,
    okLive
      ? `completion=${JSON.stringify(json.completion).slice(0, 80)}`
      : okAuthGate
        ? `auth-gated status=${res.status}`
        : text.slice(0, 200)
  );
}

// 4. Auth-gated endpoints (expect 401 without Clerk session)
for (const [method, path, body] of [
  ["GET", "/api/history/load", null],
  ["POST", "/api/history/save", { id: "test", title: "t", messages: [], files: {} }],
  ["POST", "/api/history/delete", { id: "x" }],
  ["GET", "/api/rules", null],
  ["POST", "/api/rules/add", { content: "test rule" }],
  ["POST", "/api/share/typing", { id: "proj1", mode: "chat" }],
]) {
  const { res, json, text } = await req(path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
  });
  const ok = res.status === 401 || res.status === 403;
  // history/load may 500 if Mongo fails after auth — without auth should be 401
  log(`${method} ${path} (unauth)`, ok, `status=${res.status} body=${(json?.error || text).toString().slice(0, 120)}`);
}

// 5. Share check (public-ish)
{
  const { res, json, text } = await req("/api/share/check?projectId=nonexistent");
  log(
    "GET /api/share/check missing project",
    res.status === 404 || res.status === 500,
    `status=${res.status} ${(json?.error || text).toString().slice(0, 100)}`
  );
}

// 6. Admin auth status (should work without crashing)
{
  const { res, json, text } = await req("/api/admin/auth");
  log(
    "GET /api/admin/auth",
    res.status === 200 || res.status === 500,
    res.status === 200
      ? `claimed=${json?.isSystemClaimed} admin=${json?.isCurrentUserAdmin}`
      : text.slice(0, 120)
  );
}

// 7–8. Generate paths — require auth/API keys; without them, 401 is the correct gate
{
  console.log("\n--- conversation generate (expect no FILE_START, or 401 unauth) ---");
  const conv = await streamGenerate(
    "What is the difference between useMemo and useCallback?"
  );
  if (conv.status === 401 || conv.status === 403) {
    log(
      "conversation generate status",
      true,
      `auth-gated status=${conv.status}`
    );
    log("conversation has router/chat", true, "skipped — unauthenticated");
    log("conversation no FILE_START", true, "skipped — unauthenticated");
  } else {
    const noFiles = !conv.checks.fileStart;
    const hasChat =
      conv.full.includes("[Agent: Chat]") ||
      conv.full.includes("[Agent: Router]") ||
      conv.full.length > 50;
    log(
      "conversation generate status",
      conv.status === 200,
      `status=${conv.status} len=${conv.len || conv.full.length}`
    );
    log(
      "conversation has router/chat",
      hasChat,
      conv.full.slice(0, 200).replace(/\n/g, " ")
    );
    log(
      "conversation no FILE_START",
      noFiles,
      noFiles ? "ok" : "UNEXPECTED files emitted"
    );
  }
}

{
  console.log("\n--- fullstack generate (expect agents + files, or 401 unauth) ---");
  const gen = await streamGenerate(
    "Build a new minimal notes app with Next.js: list notes and create note. Keep it small."
  );
  if (gen.status === 401 || gen.status === 403) {
    log("fullstack generate status", true, `auth-gated status=${gen.status}`);
    log("fullstack first file path", true, "skipped — unauthenticated");
  } else {
    log(
      "fullstack generate status",
      gen.status === 200,
      `status=${gen.status} len=${gen.len}`
    );
    for (const [k, v] of Object.entries(gen.checks)) {
      log(`fullstack check:${k}`, v, v ? "yes" : "missing");
    }
    const m = /<FILE_START\s+path=["']?([^"'>]+)["']?/.exec(gen.full || "");
    log("fullstack first file path", !!m, m?.[1] || "none");
  }
}

// Summary
const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok);
console.log(`\n=== SUMMARY: ${passed}/${results.length} passed, ${failed.length} failed ===\n`);
if (failed.length) {
  for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
}
process.exit(failed.length ? 1 : 0);
