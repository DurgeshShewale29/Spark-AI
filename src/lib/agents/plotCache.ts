/**
 * Phase 9 — in-memory LRU cache for planner architecture plots.
 * Avoids re-planning the same prompt+stack within TTL (per server instance).
 */
import type { ArchitecturePlot } from "./types";

type Entry = {
  plot: ArchitecturePlot;
  expiresAt: number;
};

const MAX_ENTRIES = 64;
const DEFAULT_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

const store = new Map<string, Entry>();

function hashKey(parts: string[]): string {
  const raw = parts.join("\n::\n");
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function plotCacheKey(options: {
  prompt: string;
  framework: string;
  stackMode?: string;
  customStack?: string;
  isUpdateMode?: boolean;
}): string {
  return hashKey([
    options.prompt.trim().toLowerCase().slice(0, 4000),
    options.framework || "nextjs",
    options.stackMode || "preset",
    (options.customStack || "").trim().toLowerCase().slice(0, 500),
    options.isUpdateMode ? "update" : "create",
  ]);
}

export function getCachedPlot(key: string): ArchitecturePlot | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    store.delete(key);
    return null;
  }
  // LRU touch
  store.delete(key);
  store.set(key, hit);
  return { ...hit.plot };
}

export function setCachedPlot(
  key: string,
  plot: ArchitecturePlot,
  ttlMs = DEFAULT_TTL_MS
): void {
  if (!key || !plot?.title) return;
  if (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  store.set(key, {
    plot: { ...plot },
    expiresAt: Date.now() + ttlMs,
  });
}

/** Test helper */
export function clearPlotCache(): void {
  store.clear();
}
