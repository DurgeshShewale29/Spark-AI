"use client";

import { useState } from "react";
import {
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Radio,
} from "lucide-react";
import type { ProjectProfile } from "@/lib/projectProfile";
import { formatRunGuidance } from "@/lib/projectProfile";
import {
  DEFAULT_BRIDGE_URL,
  normalizeBridgeBaseUrl,
  probeRuntimeBridge,
  pushFilesToBridge,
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

  const connect = async () => {
    setBusy(true);
    const baseUrl = normalizeBridgeBaseUrl(bridgeInput);
    onBridgeChange({
      status: "connecting",
      baseUrl,
      previewUrl: null,
      message: "Probing local bridge…",
    });
    const health = await probeRuntimeBridge(baseUrl);
    if (!health.ok) {
      onBridgeChange({
        status: "error",
        baseUrl,
        previewUrl: null,
        message: health.message || "Bridge not reachable",
        lastCheckedAt: Date.now(),
      });
      setBusy(false);
      return;
    }
    const sync = await pushFilesToBridge(baseUrl, files, {
      language: profile.language,
      runCommands: profile.runCommands,
    });
    const previewUrl =
      (sync.previewUrl || health.previewUrl || "").trim() || null;
    onBridgeChange({
      status: previewUrl ? "connected" : "connected",
      baseUrl,
      previewUrl,
      message:
        sync.message ||
        health.message ||
        (previewUrl
          ? "Bridge connected"
          : "Bridge connected — set SPARK_BRIDGE_PREVIEW on the bridge process"),
      lastCheckedAt: Date.now(),
    });
    setBusy(false);
  };

  const useManual = () => {
    const url = manualPreview.trim();
    if (!url) return;
    try {
      // validate
      new URL(url);
    } catch {
      onBridgeChange({
        ...bridge,
        status: "error",
        message: "Invalid preview URL",
      });
      return;
    }
    onBridgeChange({
      status: "connected",
      baseUrl: bridge.baseUrl || DEFAULT_BRIDGE_URL,
      previewUrl: url,
      message: "Using pasted preview URL",
      lastCheckedAt: Date.now(),
    });
  };

  if (bridge.status === "connected" && bridge.previewUrl) {
    return (
      <div className="absolute inset-0 flex flex-col bg-[var(--spark-bg)]">
        <div className="flex items-center gap-2 border-b border-[var(--spark-border)] px-3 py-1.5 text-[11px] text-[var(--spark-text-muted)]">
          <Radio className="h-3.5 w-3.5 text-emerald-400" />
          Live via local runtime · {bridge.previewUrl}
          <button
            type="button"
            className="ml-auto text-[var(--spark-text-muted)] hover:text-[var(--spark-text)]"
            onClick={() =>
              onBridgeChange({
                status: "disconnected",
                baseUrl: bridge.baseUrl,
                previewUrl: null,
              })
            }
          >
            Disconnect
          </button>
        </div>
        <iframe
          title="Remote runtime preview"
          src={bridge.previewUrl}
          className="h-full w-full border-0 bg-white"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
        />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[var(--spark-bg)] px-6 text-center">
      <p className="spark-display text-lg font-semibold text-[var(--spark-text)]">
        Preview not in-browser for {profile.label}
      </p>
      <p className="max-w-md text-sm text-[var(--spark-text-muted)]">
        {formatRunGuidance(profile)}
      </p>
      <p className="max-w-lg text-xs text-[var(--spark-text-faint)]">
        Connect a local runtime bridge for a live preview, or use a fallback.
        Run{" "}
        <code className="text-[var(--spark-accent)]">
          node scripts/spark-bridge.mjs
        </code>{" "}
        on your machine.
      </p>

      <div className="flex w-full max-w-md flex-col gap-2 text-left">
        <label className="text-[11px] text-[var(--spark-text-muted)]">
          Bridge URL
        </label>
        <div className="flex gap-2">
          <input
            value={bridgeInput}
            onChange={(e) => setBridgeInput(e.target.value)}
            className="flex-1 rounded-lg border border-[var(--spark-border)] bg-black/30 px-3 py-2 text-sm text-[var(--spark-text)] outline-none focus:border-[var(--spark-accent)]"
            placeholder={DEFAULT_BRIDGE_URL}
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
            Connect
          </button>
        </div>
        {bridge.message && (
          <p className="text-[11px] text-[var(--spark-text-faint)]">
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

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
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
  );
}
