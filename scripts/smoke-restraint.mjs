/**
 * Restraint smoke — backend generate streams.
 * Expects: landing/counter → no db.ts/API files; notes+save → can include db/api.
 */
const BASE = process.env.BASE_URL || "http://localhost:3000";

async function streamGenerate(prompt, extra = {}) {
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      framework: "nextjs",
      stackMode: "preset",
      agentMode: "agent",
      currentFiles: {},
      ...extra,
    }),
  });
  if (!res.ok) {
    return { status: res.status, full: await res.text(), checks: null };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
  }
  const fileStarts = [...full.matchAll(/<FILE_START\s+path=["']?([^"'>]+)["']?/gi)].map(
    (m) => m[1]
  );
  return {
    status: res.status,
    full,
    len: full.length,
    fileStarts,
    checks: {
      restraint: /\[Agent: Restraint\]/i.test(full),
      skippedBackend:
        /\[Agent: Backend\] Skipped/i.test(full) ||
        /UI-only plot — skipping Backend/i.test(full) ||
        /frontend_only/i.test(full),
      backendRan: /\[Agent: Backend\] Implementing/i.test(full),
      hasDbFile: fileStarts.some((p) => /\/?lib\/db\.ts$/i.test(p)),
      hasApiFile: fileStarts.some((p) => /\/?app\/api\//i.test(p)),
      hasPage: fileStarts.some((p) => /page\.tsx|App\.tsx|App\.vue/i.test(p)),
      hasFileStart: full.includes("<FILE_START"),
      needsFalse: /needsApi=false.*needsDatabase=false|needsDatabase=false.*needsApi=false/i.test(
        full
      ),
      needsTrue: /needsApi=true|needsDatabase=true/i.test(full),
    },
  };
}

function log(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  return ok;
}

console.log(`\n=== Restraint smoke @ ${BASE} ===\n`);

let fails = 0;

// Enhance — 401 without session/keys is correct; when live, keep scope minimal
{
  const res = await fetch(`${BASE}/api/enhance`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "landing page" }),
  });
  const json = await res.json().catch(() => ({}));
  const text = String(json.enhancedPrompt || "");
  if (res.status === 401 || res.status === 403) {
    if (
      !log(
        "enhance auth gate (or live scope)",
        true,
        `auth-gated status=${res.status}`
      )
    )
      fails += 1;
  } else {
    const ok =
      res.status === 200 &&
      text.length > 10 &&
      !/mongodb|postgres|prisma|supabase/i.test(text);
    if (
      !log(
        "enhance keeps scope (no native DB invent)",
        ok,
        text.slice(0, 120).replace(/\n/g, " ")
      )
    )
      fails += 1;
  }
}

console.log("\n— Generate: landing page (expect NO db/api, or 401 unauth) —");
const landing = await streamGenerate(
  "Build a minimal landing page with a hero and CTA"
);
if (landing.status === 401 || landing.status === 403) {
  log("landing generate HTTP", true, `auth-gated status=${landing.status}`);
  console.log(
    "\n=== Done — auth-gated (sign in or Settings API key to run LLM restraint checks) ===\n"
  );
  process.exit(fails === 0 ? 0 : 2);
}
if (!landing.checks) {
  log(
    "landing generate HTTP",
    false,
    `status=${landing.status} ${String(landing.full).slice(0, 200)}`
  );
  process.exit(1);
}
if (!log("landing HTTP 200", landing.status === 200, `len=${landing.len}`))
  fails += 1;
if (
  !log(
    "landing has files",
    landing.checks.hasFileStart,
    `files=${landing.fileStarts.slice(0, 8).join(", ")}`
  )
)
  fails += 1;
if (
  !log(
    "landing no /lib/db.ts",
    !landing.checks.hasDbFile,
    landing.checks.hasDbFile ? "db.ts present" : "ok"
  )
)
  fails += 1;
if (
  !log(
    "landing no /app/api",
    !landing.checks.hasApiFile,
    landing.checks.hasApiFile ? "api present" : "ok"
  )
)
  fails += 1;
if (
  !log(
    "landing restraint / skip backend signal",
    landing.checks.restraint ||
      landing.checks.skippedBackend ||
      landing.checks.needsFalse,
    `restraint=${landing.checks.restraint} skip=${landing.checks.skippedBackend} needsFalse=${landing.checks.needsFalse}`
  )
)
  fails += 1;

console.log("\n— Generate: notes with save API (expect db/api allowed) —");
const notes = await streamGenerate(
  "Build a notes app with save API and in-memory database at /lib/db.ts"
);
if (!notes.checks) {
  log("notes generate HTTP", false, `status=${notes.status}`);
  process.exit(1);
}
if (!log("notes HTTP 200", notes.status === 200, `len=${notes.len}`)) fails += 1;
if (
  !log(
    "notes has files",
    notes.checks.hasFileStart,
    `files=${notes.fileStarts.slice(0, 8).join(", ")}`
  )
)
  fails += 1;
if (
  !log(
    "notes includes db or api (or Backend ran)",
    notes.checks.hasDbFile ||
      notes.checks.hasApiFile ||
      notes.checks.backendRan ||
      notes.checks.needsTrue,
    `db=${notes.checks.hasDbFile} api=${notes.checks.hasApiFile} backend=${notes.checks.backendRan} needsTrue=${notes.checks.needsTrue}`
  )
)
  fails += 1;

console.log(
  `\n=== Done — ${fails === 0 ? "ALL CRITICAL CHECKS PASSED" : fails + " critical failure(s)"} ===\n`
);
process.exit(fails === 0 ? 0 : 2);
