/**
 * Backend smoke for Phase 3 modes + Phase 4 orchestrator entry.
 */
const BASE = process.env.BASE_URL || "http://localhost:3000";

const sampleFiles = {
  "/app/page.tsx": `"use client";\nexport default function Page(){ return <main><h1>Hello</h1></main> }`,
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

async function readPartial(res, max = 7000) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
    if (full.length > max) break;
  }
  return full;
}

let failed = 0;

async function post(body) {
  return fetch(`${BASE}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Ask
{
  const res = await post({
    agentMode: "ask",
    messages: [{ role: "user", content: "What does page.tsx render?" }],
    currentFiles: sampleFiles,
    framework: "nextjs",
  });
  const text = await readPartial(res);
  if (!ok("Ask status 200", res.status === 200, `status=${res.status}`)) failed++;
  if (!ok("Ask has Ask/Chat agent", /\[Agent: (Ask|Chat)\]/.test(text), text.slice(0, 120)))
    failed++;
  if (!ok("Ask has no FILE_START tags", !/<FILE_START/i.test(text), text.slice(0, 80)))
    failed++;
}

// Plan
{
  const res = await post({
    agentMode: "plan",
    messages: [{ role: "user", content: "Plan a tiny counter widget" }],
    currentFiles: {},
    framework: "nextjs",
  });
  const text = await readPartial(res, 12000);
  if (!ok("Plan status 200", res.status === 200)) failed++;
  if (!ok("Plan has SPARK_PLOT_JSON", /SPARK_PLOT_JSON/.test(text))) failed++;
  if (!ok("Plan has no FILE_START tags", !/<FILE_START/i.test(text))) failed++;
  if (!ok("Plan mode note", /Accept & build|no files were written/i.test(text))) failed++;
}

// Agent update → orchestrator
{
  const res = await post({
    agentMode: "agent",
    messages: [{ role: "user", content: "Change the heading text to Hello Orchestrator" }],
    currentFiles: sampleFiles,
    framework: "nextjs",
  });
  const text = await readPartial(res, 5000);
  if (!ok("Agent update status 200", res.status === 200)) failed++;
  if (
    !ok(
      "Agent update enters Orchestrator or specialists",
      /\[Agent: (Orchestrator|Planner|Backend|Frontend|Reviewer|Multitask)\]/.test(text),
      text.slice(0, 160)
    )
  )
    failed++;
}

// Debug still requires findings
{
  const res = await post({
    agentMode: "debug",
    messages: [{ role: "user", content: "fix" }],
    currentFiles: sampleFiles,
    framework: "nextjs",
  });
  const body = await res.text();
  if (!ok("Debug without review → 400", res.status === 400, body.slice(0, 100))) failed++;
}

console.log(`\n=== ${failed === 0 ? "OK" : "FAILED"}: ${failed} failure(s) ===`);
process.exit(failed ? 1 : 0);
