#!/usr/bin/env node
/**
 * Spark local runtime bridge (Phase 15 / 19).
 *
 * Prefer from the Spark repo root:
 *   npm run bridge
 *   SPARK_BRIDGE_PREVIEW=http://127.0.0.1:8000 npm run bridge
 *
 * Equivalent: node scripts/spark-bridge.mjs
 *
 * Spark IDE connects to http://127.0.0.1:8765 — syncs files into .spark-bridge-work
 * and iframes SPARK_BRIDGE_PREVIEW when set.
 *
 * Browser requests are only accepted from localhost origins. To use a deployed
 * Spark, allow its origin explicitly:
 *   SPARK_BRIDGE_ORIGINS=https://your-spark.example.com npm run bridge
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), ".spark-bridge-work");
const PORT = Number(process.env.SPARK_BRIDGE_PORT || 8765);
const PREVIEW =
  process.env.SPARK_BRIDGE_PREVIEW || process.env.PREVIEW_URL || "";
const MAX_BODY_BYTES = 25 * 1024 * 1024;
const EXTRA_ORIGINS = new Set(
  (process.env.SPARK_BRIDGE_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean)
);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (EXTRA_ORIGINS.has(origin)) return true;
  try {
    const { protocol, hostname } = new URL(origin);
    return (
      (protocol === "http:" || protocol === "https:") &&
      (hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

let lastMeta = {
  language: "unknown",
  runCommands: [],
  message: PREVIEW
    ? `Using preview ${PREVIEW}`
    : "Set SPARK_BRIDGE_PREVIEW to your local server URL (e.g. http://127.0.0.1:8000)",
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeFiles(files) {
  ensureDir(ROOT);
  for (const [raw, content] of Object.entries(files || {})) {
    if (typeof content !== "string") continue;
    const rel = String(raw).replace(/^[/\\]+/, "");
    if (!rel) continue;
    const dest = path.resolve(ROOT, rel);
    if (!dest.startsWith(ROOT + path.sep)) {
      console.warn(`[spark-bridge] skipped path outside work dir: ${raw}`);
      continue;
    }
    ensureDir(path.dirname(dest));
    fs.writeFileSync(dest, content, "utf8");
  }
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Sync payload too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin)) {
    console.warn(
      `[spark-bridge] blocked origin ${origin} — add it to SPARK_BRIDGE_ORIGINS to allow`
    );
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, message: "Origin not allowed" }));
    return;
  }
  cors(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);

  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        previewUrl: PREVIEW || null,
        language: lastMeta.language,
        runCommands: lastMeta.runCommands,
        message: lastMeta.message,
        workDir: ROOT,
      })
    );
    return;
  }

  if (req.method === "POST" && url.pathname === "/sync") {
    try {
      const body = await readBody(req);
      writeFiles(body.files || {});
      lastMeta = {
        language: body.language || lastMeta.language,
        runCommands: Array.isArray(body.runCommands)
          ? body.runCommands
          : lastMeta.runCommands,
        message: PREVIEW
          ? `Synced ${Object.keys(body.files || {}).length} files → ${ROOT}. Preview: ${PREVIEW}`
          : `Synced ${Object.keys(body.files || {}).length} files → ${ROOT}. Start your runtime and set SPARK_BRIDGE_PREVIEW.`,
      };
      console.log(`[spark-bridge] sync ok (${Object.keys(body.files || {}).length} files)`);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          previewUrl: PREVIEW || null,
          message: lastMeta.message,
        })
      );
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: false,
          message: e instanceof Error ? e.message : "Bad sync payload",
        })
      );
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: false, message: "Not found" }));
});

server.listen(PORT, "127.0.0.1", () => {
  ensureDir(ROOT);
  console.log(`[spark-bridge] listening on http://127.0.0.1:${PORT}`);
  console.log(`[spark-bridge] work dir: ${ROOT}`);
  console.log(
    `[spark-bridge] preview: ${PREVIEW || "(set SPARK_BRIDGE_PREVIEW)"}`
  );
});
