/** Phase 15 / 19 — user-connected local/runtime bridge (not a hosted language fleet). */

export type RuntimeBridgeStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type RuntimeBridgeSession = {
  status: RuntimeBridgeStatus;
  baseUrl: string;
  previewUrl: string | null;
  message?: string;
  lastCheckedAt?: number;
  /** Last successful file sync count (UI feedback). */
  lastSyncFileCount?: number;
};

export const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8765";

/** Canonical start command shown in IDE + docs (package.json script). */
export const BRIDGE_START_COMMAND = "npm run bridge";

/** Optional preview env for the bridge process. */
export const BRIDGE_PREVIEW_ENV_HINT =
  "SPARK_BRIDGE_PREVIEW=http://127.0.0.1:8000 npm run bridge";

export function bridgeStatusLabel(status: RuntimeBridgeStatus): string {
  switch (status) {
    case "connecting":
      return "Connecting…";
    case "connected":
      return "Connected";
    case "error":
      return "Connection failed";
    case "disconnected":
    default:
      return "Not connected";
  }
}

export function normalizeBridgeBaseUrl(raw: string): string {
  const trimmed = (raw || "").trim().replace(/\/$/, "");
  if (!trimmed) return DEFAULT_BRIDGE_URL;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return DEFAULT_BRIDGE_URL;
    }
    return u.origin;
  } catch {
    return DEFAULT_BRIDGE_URL;
  }
}

/** Only http(s) URLs may be iframed — blocks javascript:/data: preview URLs. */
export function safePreviewUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export type BridgeHealth = {
  ok: boolean;
  previewUrl?: string | null;
  runCommands?: string[];
  language?: string;
  message?: string;
};

/** Probe a local bridge health endpoint. */
export async function probeRuntimeBridge(
  baseUrl: string,
  signal?: AbortSignal
): Promise<BridgeHealth> {
  const base = normalizeBridgeBaseUrl(baseUrl);
  try {
    const res = await fetch(`${base}/health`, {
      method: "GET",
      signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, message: `Bridge HTTP ${res.status}` };
    }
    const data = (await res.json()) as BridgeHealth;
    return {
      ok: !!data.ok,
      previewUrl: safePreviewUrl(data.previewUrl),
      runCommands: Array.isArray(data.runCommands)
        ? data.runCommands.map(String)
        : undefined,
      language: typeof data.language === "string" ? data.language : undefined,
      message: typeof data.message === "string" ? data.message : undefined,
    };
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error
          ? e.message
          : "Bridge unreachable — start scripts/spark-bridge.mjs locally",
    };
  }
}

/** Push the current file map to the bridge so it can sync / restart. */
export async function pushFilesToBridge(
  baseUrl: string,
  files: Record<string, string>,
  meta?: { language?: string; runCommands?: string[] },
  signal?: AbortSignal
): Promise<{ ok: boolean; previewUrl?: string | null; message?: string }> {
  const base = normalizeBridgeBaseUrl(baseUrl);
  try {
    const res = await fetch(`${base}/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        files,
        language: meta?.language,
        runCommands: meta?.runCommands,
      }),
      signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        message:
          typeof data.message === "string"
            ? data.message
            : `Bridge sync failed (${res.status})`,
      };
    }
    return {
      ok: true,
      previewUrl: safePreviewUrl(data.previewUrl),
      message: typeof data.message === "string" ? data.message : undefined,
    };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Bridge sync failed",
    };
  }
}

/** Register a manually pasted preview URL with the bridge (or local-only mode). */
export function isLocalPreviewUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "[::1]" ||
      u.hostname.endsWith(".local")
    );
  } catch {
    return false;
  }
}
