"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Radio,
  RefreshCw,
} from "lucide-react";
import type { ProjectProfile } from "@/lib/projectProfile";
import { formatRunGuidance } from "@/lib/projectProfile";
import {
  BRIDGE_PREVIEW_ENV_HINT,
  BRIDGE_START_COMMAND,
  DEFAULT_BRIDGE_URL,
  bridgeStatusLabel,
  normalizeBridgeBaseUrl,
  probeRuntimeBridge,
  pushFilesToBridge,
  safePreviewUrl,
  type RuntimeBridgeSession,
} from "@/lib/runtimeBridge";

type Props = {
  profile: ProjectProfile;
  files: Record<string, string>;
  bridge: RuntimeBridgeSession;
  onBridgeChange: (next: RuntimeBridgeSession) => void;
  onDownloadZip: () => void;
  onOpenStackBlitz: () => void;
  onOpenCodesandbox: () => void;
  canOpenStackBlitz: boolean;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function NonWcPreviewPanel({
  profile,
  files,
  bridge,
  onBridgeChange,
  onDownloadZip,
  onOpenStackBlitz,
  onOpenCodesandbox,
  canOpenStackBlitz,
}: Props) {
  const [bridgeInput, setBridgeInput] = useState(
    bridge.baseUrl || DEFAULT_BRIDGE_URL
  );
  const [manualPreview, setManualPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const fileCount = Object.keys(files).length;

  const connect = async () => {
    setBusy(true);
    const baseUrl = normalizeBridgeBaseUrl(bridgeInput);
    onBridgeChange({
      status: "connecting",
      baseUrl,
      previewUrl: null,
      message: `Probing bridge at ${baseUrl}…`,
    });
    const health = await probeRuntimeBridge(baseUrl);
    if (!health.ok) {
      onBridgeChange({
        status: "error",
        baseUrl,
        previewUrl: null,
        message:
          health.message ||
          `Bridge not reachable — run ${BRIDGE_START_COMMAND} in the Spark repo`,
        lastCheckedAt: Date.now(),
      });
      setBusy(false);
      return;
    }

    onBridgeChange({
      status: "connecting",
      baseUrl,
      previewUrl: health.previewUrl || null,
      message: `Bridge up — syncing ${fileCount} file${fileCount === 1 ? "" : "s"}…`,
      lastCheckedAt: Date.now(),
    });

    const sync = await pushFilesToBridge(baseUrl, files, {
      language: profile.language,
      runCommands: profile.runCommands,
    });
    if (!sync.ok) {
      onBridgeChange({
        status: "error",
        baseUrl,
        previewUrl: null,
        message: sync.message || "Bridge sync failed",
        lastCheckedAt: Date.now(),
      });
      setBusy(false);
      return;
    }

    const previewUrl =
      (sync.previewUrl || health.previewUrl || "").trim() || null;
    onBridgeChange({
      status: "connected",
      baseUrl,
      previewUrl,
      lastSyncFileCount: fileCount,
      message:
        sync.message ||
        health.message ||
        (previewUrl
          ? `Synced ${fileCount} files — live preview ready`
          : `Synced ${fileCount} files — set SPARK_BRIDGE_PREVIEW or paste a preview URL`),
      lastCheckedAt: Date.now(),
    });
    setBusy(false);
  };

  const resync = async () => {
    const baseUrl = normalizeBridgeBaseUrl(bridge.baseUrl || bridgeInput);
    setBusy(true);
    onBridgeChange({
      ...bridge,
      status: bridge.status === "connected" ? "connected" : "connecting",
      baseUrl,
      message: `Syncing ${fileCount} file${fileCount === 1 ? "" : "s"}…`,
    });
    const sync = await pushFilesToBridge(baseUrl, files, {
      language: profile.language,
      runCommands: profile.runCommands,
    });
    if (!sync.ok) {
      onBridgeChange({
        status: "error",
        baseUrl,
        previewUrl: bridge.previewUrl,
        message: sync.message || "Bridge sync failed",
        lastCheckedAt: Date.now(),
      });
      setBusy(false);
      return;
    }
    const previewUrl =
      (sync.previewUrl || bridge.previewUrl || "").trim() || null;
    onBridgeChange({
      status: "connected",
      baseUrl,
      previewUrl,
      lastSyncFileCount: fileCount,
      message:
        sync.message ||
        `Synced ${fileCount} files${previewUrl ? " — preview OK" : ""}`,
      lastCheckedAt: Date.now(),
    });
    setBusy(false);
  };

  const useManual = () => {
    if (!manualPreview.trim()) return;
    const url = safePreviewUrl(manualPreview);
    if (!url) {
      onBridgeChange({
        ...bridge,
        status: "error",
        message: "Invalid preview URL — use an http:// or https:// address",
      });
      return;
    }
    onBridgeChange({
      status: "connected",
      baseUrl: bridge.baseUrl || DEFAULT_BRIDGE_URL,
      previewUrl: url,
      message: "Using pasted preview URL",
      lastCheckedAt: Date.now(),
      lastSyncFileCount: bridge.lastSyncFileCount,
    });
  };

  const disconnect = () => {
    onBridgeChange({
      status: "disconnected",
      baseUrl: bridge.baseUrl || DEFAULT_BRIDGE_URL,
      previewUrl: null,
      message: undefined,
      lastSyncFileCount: undefined,
    });
  };

  const onCopyBridgeCmd = async () => {
    const ok = await copyText(BRIDGE_START_COMMAND);
    if (ok) {
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1600);
    }
  };

  const statusTone =
    bridge.status === "connected"
      ? "text-emerald-400"
      : bridge.status === "error"
        ? "text-rose-400"
        : bridge.status === "connecting"
          ? "text-amber-300"
          : "text-[var(--spark-text-muted)]";

  const livePreviewUrl = safePreviewUrl(bridge.previewUrl);

  if (bridge.status === "connected" && livePreviewUrl) {
    return (
      <div className="absolute inset-0 flex flex-col bg-[var(--spark-bg)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--spark-border)] px-3 py-1.5 text-[11px] text-[var(--spark-text-muted)]">
          <Radio className="h-3.5 w-3.5 text-emerald-400" />
          <span className="text-emerald-400">Live</span>
          <span className="truncate">via bridge · {livePreviewUrl}</span>
          {typeof bridge.lastSyncFileCount === "number" && (
            <span className="text-[var(--spark-text-faint)]">
              · {bridge.lastSyncFileCount} files synced
            </span>
          )}
          <button
            type="button"
            disabled={busy}
            className="ml-auto inline-flex items-center gap-1 text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] disabled:opacity-40"
            onClick={() => void resync()}
            title="Push current workspace files to the bridge again"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Sync
          </button>
          <button
            type="button"
            className="text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]"
            onClick={disconnect}
          >
            Disconnect
          </button>
        </div>
        {bridge.message && (
          <p className="border-b border-[var(--spark-border)] px-3 py-1 text-[10px] text-[var(--spark-text-faint)]">
            {bridge.message}
          </p>
        )}
        <iframe
          title="Remote runtime preview"
          src={livePreviewUrl}
          className="h-full w-full border-0 bg-white"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
        />
      </div>
    );
  }

  const connectedWaitingPreview =
    bridge.status === "connected" && !livePreviewUrl;

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[var(--spark-bg)] px-6 py-8">
      <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-5 text-center">
        <div>
          <p className="spark-display text-lg font-semibold text-[var(--spark-text)]">
            Preview not in-browser for {profile.label}
          </p>
          <p className="mt-2 max-w-md text-sm text-[var(--spark-text-muted)]">
            {formatRunGuidance(profile)}
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--spark-border)] px-3 py-1 text-[11px] ${statusTone}`}
          role="status"
        >
          {(bridge.status === "connecting" || busy) && (
            <Loader2 className="h-3 w-3 animate-spin" />
          )}
          {bridge.status === "connected" && !busy && (
            <Radio className="h-3 w-3" />
          )}
          {bridgeStatusLabel(bridge.status)}
          {bridge.lastCheckedAt
            ? ` · ${new Date(bridge.lastCheckedAt).toLocaleTimeString()}`
            : ""}
        </div>

        {connectedWaitingPreview ? (
          <div className="w-full rounded-xl border border-emerald-900/50 bg-emerald-950/20 px-4 py-4 text-left">
            <p className="text-sm font-medium text-emerald-300">
              Bridge connected — waiting for a preview URL
            </p>
            <p className="mt-1 text-xs text-[var(--spark-text-muted)]">
              Files synced to{" "}
              <code className="text-[var(--spark-accent)]">
                .spark-bridge-work/
              </code>
              {typeof bridge.lastSyncFileCount === "number"
                ? ` (${bridge.lastSyncFileCount})`
                : ""}
              . Start your app locally, then paste its URL below — or restart
              the bridge with{" "}
              <code className="text-[var(--spark-accent)]">
                SPARK_BRIDGE_PREVIEW
              </code>
              .
            </p>
            {bridge.message && (
              <p className="mt-2 text-[11px] text-[var(--spark-text-faint)]">
                {bridge.message}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void resync()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black disabled:opacity-40"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Sync files again
              </button>
              <button
                type="button"
                onClick={disconnect}
                className="rounded-lg border border-[var(--spark-border)] px-3 py-2 text-xs text-[var(--spark-text)]"
              >
                Disconnect
              </button>
            </div>
          </div>
        ) : (
          <ol className="w-full space-y-3 rounded-xl border border-[var(--spark-border)] bg-black/20 px-4 py-4 text-left text-sm">
            <li className="flex gap-3">
              <span className="spark-mono mt-0.5 text-[11px] text-[var(--spark-text-faint)]">
                1
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-[var(--spark-text)]">
                  Start the local bridge
                </p>
                <p className="mt-1 text-xs text-[var(--spark-text-muted)]">
                  In the Spark repo (not the generated app), run:
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-md border border-[var(--spark-border)] bg-black/40 px-2 py-1.5 text-[12px] text-[var(--spark-accent)]">
                    {BRIDGE_START_COMMAND}
                  </code>
                  <button
                    type="button"
                    onClick={() => void onCopyBridgeCmd()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--spark-border)] px-2 py-1.5 text-[11px] text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]"
                    title="Copy command"
                  >
                    {copiedCmd ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCmd ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-[var(--spark-text-faint)]">
                  Optional live iframe:{" "}
                  <code className="break-all text-[var(--spark-text-muted)]">
                    {BRIDGE_PREVIEW_ENV_HINT}
                  </code>
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="spark-mono mt-0.5 text-[11px] text-[var(--spark-text-faint)]">
                2
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-[var(--spark-text)]">
                  Connect &amp; sync
                </p>
                <p className="mt-1 text-xs text-[var(--spark-text-muted)]">
                  Default bridge URL is{" "}
                  <code className="text-[var(--spark-accent)]">
                    {DEFAULT_BRIDGE_URL}
                  </code>
                  . Connect pushes this workspace into{" "}
                  <code className="text-[var(--spark-accent)]">
                    .spark-bridge-work/
                  </code>
                  .
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="spark-mono mt-0.5 text-[11px] text-[var(--spark-text-faint)]">
                3
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-[var(--spark-text)]">
                  Run your app &amp; preview
                </p>
                <p className="mt-1 text-xs text-[var(--spark-text-muted)]">
                  Follow the run commands above in that folder, then paste the
                  local URL if the bridge did not set{" "}
                  <code className="text-[var(--spark-accent)]">
                    SPARK_BRIDGE_PREVIEW
                  </code>
                  .
                </p>
              </div>
            </li>
          </ol>
        )}

        <div className="flex w-full flex-col gap-2 text-left">
          <label className="text-[11px] text-[var(--spark-text-muted)]">
            Bridge URL
          </label>
          <div className="flex gap-2">
            <input
              value={bridgeInput}
              onChange={(e) => setBridgeInput(e.target.value)}
              className="flex-1 rounded-lg border border-[var(--spark-border)] bg-black/30 px-3 py-2 text-sm text-[var(--spark-text)] outline-none focus:border-[var(--spark-accent)]"
              placeholder={DEFAULT_BRIDGE_URL}
              disabled={busy}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void connect()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-black disabled:opacity-40"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              {busy ? "Working…" : "Connect"}
            </button>
          </div>
          {bridge.message && !connectedWaitingPreview && (
            <p
              className={`text-[11px] ${
                bridge.status === "error"
                  ? "text-rose-400"
                  : "text-[var(--spark-text-faint)]"
              }`}
            >
              {bridge.message}
            </p>
          )}
          <label className="mt-2 text-[11px] text-[var(--spark-text-muted)]">
            Or paste a running preview URL
          </label>
          <div className="flex gap-2">
            <input
              value={manualPreview}
              onChange={(e) => setManualPreview(e.target.value)}
              className="flex-1 rounded-lg border border-[var(--spark-border)] bg-black/30 px-3 py-2 text-sm text-[var(--spark-text)] outline-none focus:border-[var(--spark-accent)]"
              placeholder="http://127.0.0.1:8000"
            />
            <button
              type="button"
              onClick={useManual}
              className="rounded-lg border border-[var(--spark-border)] px-3 py-2 text-sm text-[var(--spark-text)]"
            >
              Use
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--spark-border)] px-3 py-2 text-xs text-[var(--spark-text)] hover:bg-white/5"
          >
            <Download className="h-3.5 w-3.5" /> Download ZIP
          </button>
          {canOpenStackBlitz && (
            <button
              type="button"
              onClick={onOpenStackBlitz}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--spark-border)] px-3 py-2 text-xs text-[var(--spark-text)] hover:bg-white/5"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open in StackBlitz
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCodesandbox}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--spark-border)] px-3 py-2 text-xs text-[var(--spark-text)] hover:bg-white/5"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open in Codesandbox
          </button>
        </div>
      </div>
    </div>
  );
}
