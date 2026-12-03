/**
 * Validates Phase 1 (fix) + Phase 2 (debug) API contracts without a full LLM run when possible.
 * Also optionally hits a real generate if PHASE12_LIVE=1.
 */
const BASE = process.env.BASE_URL || "http://localhost:3000";

const sampleFiles = {
  "/app/page.tsx": `"use client";\nexport default function Page(){ return <div>Hi</div> }`,
  "/package.json": JSON.stringify({
    name: "smoke",
    scripts: { dev: "next dev" },
    dependencies: { next: "14.2.0", react: "18.2.0", "react-dom": "18.2.0" },
  }),
};

function ok(name, pass, detail = "") {
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  return pass;
}

let failed = 0;

// --- validation: fix without errors
{
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "fix",
      messages: [{ role: "user", content: "fix" }],
      currentFiles: sampleFiles,
      framework: "nextjs",
      runtimeErrors: [],
    }),
  });
  const body = await res.text();
  if (!ok("Phase1 API rejects fix without runtimeErrors", res.status === 400, body.slice(0, 120)))
    failed++;
}

// --- validation: debug without review
{
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "debug",
      messages: [{ role: "user", content: "debug" }],
      currentFiles: sampleFiles,
      framework: "nextjs",
    }),
  });
  const body = await res.text();
  if (!ok("Phase2 API rejects debug without review/findings", res.status === 400, body.slice(0, 120)))
    failed++;
}

// --- validation: fix without files
{
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "fix",
      messages: [{ role: "user", content: "fix" }],
      currentFiles: {},
      framework: "nextjs",
      runtimeErrors: ["Failed to compile ./app/page.tsx"],
    }),
  });
  const body = await res.text();
  if (!ok("Phase1 API rejects fix without currentFiles", res.status === 400, body.slice(0, 120)))
    failed++;
}

async function readStream(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
    if (full.length > 8000) break; // enough to see agent progress
  }
  return full;
}

if (process.env.PHASE12_LIVE === "1") {
  console.log("\n--- live Phase 1 fix stream (partial) ---");
  const res = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "fix",
      messages: [
        {
          role: "user",
          content: "Fix compile errors surgically",
        },
      ],
      currentFiles: {
        ...sampleFiles,
        "/app/page.tsx": `"use client";\nexport default function Page(){ return <div>{oops}</div> }`,
      },
      framework: "nextjs",
      runtimeErrors: [
        "Failed to compile\n./app/page.tsx\nError: 'oops' is not defined",
      ],
    }),
  });
  if (!ok("Phase1 live status 200", res.status === 200, `status=${res.status}`)) failed++;
  else {
    const text = await readStream(res);
    if (!ok("Phase1 live has Fix/Pipeline agent lines", /\[Agent: (Fix|Pipeline|Router)\]/.test(text), text.slice(0, 200)))
      failed++;
  }

  console.log("\n--- live Phase 2 debug stream (partial) ---");
  const res2 = await fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "debug",
      messages: [{ role: "user", content: "Apply review findings" }],
      currentFiles: sampleFiles,
      framework: "nextjs",
      reviewText: "- /app/page.tsx: Change Hi to Hello World\n- Add a simple subtitle under the title",
    }),
  });
  if (!ok("Phase2 live status 200", res2.status === 200, `status=${res2.status}`)) failed++;
  else {
    const text = await readStream(res2);
    if (!ok("Phase2 live has Debug agent lines", /\[Agent: (Debug|Pipeline|Router)\]/.test(text), text.slice(0, 200)))
      failed++;
  }
} else {
  console.log("\n(skip live LLM streams — set PHASE12_LIVE=1 to enable)");
}

console.log(`\n=== ${failed === 0 ? "OK" : "FAILED"}: ${failed} failure(s) ===`);
process.exit(failed ? 1 : 0);
