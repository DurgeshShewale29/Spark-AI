const port = process.env.PORT || "3000";
const url = `http://localhost:${port}/api/generate`;

const body = {
  messages: [{ role: "user", content: "Build a new simple todo app with Next.js" }],
  framework: "nextjs",
  currentFiles: {},
};

console.log("POST", url);
const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
  // Multi-agent can take several minutes; disable undici header idle timeout
  // by reading as soon as headers arrive (stream starts immediately).
});

console.log("STATUS", res.status, "at", new Date().toISOString());
if (!res.ok) {
  console.log(await res.text());
  process.exit(1);
}

const reader = res.body.getReader();
const decoder = new TextDecoder();
let full = "";
let lastLog = Date.now();
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  const chunk = decoder.decode(value, { stream: true });
  full += chunk;
  if (Date.now() - lastLog > 15000) {
    console.log(`…${full.length} bytes so far; tail:`, full.slice(-120).replace(/\n/g, " "));
    lastLog = Date.now();
  }
}

console.log("LEN", full.length);
console.log("---HEAD---");
console.log(full.slice(0, 1500));
console.log("---CHECKS---");
console.log("hasAgentRouter", full.includes("[Agent: Router]"));
console.log("hasAgentPlanner", full.includes("[Agent: Planner]"));
console.log("hasAgentBackend", full.includes("[Agent: Backend]"));
console.log("hasAgentFrontend", full.includes("[Agent: Frontend]"));
console.log("hasAgentReviewer", full.includes("[Agent: Reviewer]"));
console.log("hasFileStart", full.includes("<FILE_START"));
console.log("hasPage", /<FILE_START[^>]*page\.tsx/i.test(full));
process.exit(
  full.includes("[Agent: Router]") && full.includes("<FILE_START") ? 0 : 2
);
