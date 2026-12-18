"use client";

import { useMemo, useState } from "react";
import { Check, FileDiff, X } from "lucide-react";
import {
  formatLineDiff,
  patchSummary,
  type PatchFileChange,
  type PatchSet,
} from "@/lib/patchReview";

export function PatchReviewModal({
  patchSet,
  onApply,
  onReject,
}: {
  patchSet: PatchSet;
  onApply: (selectedPaths: string[]) => void;
  onReject: () => void;
}) {
  const [activePath, setActivePath] = useState(
    patchSet.changes[0]?.path || ""
  );
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});

  const active = useMemo(
    () => patchSet.changes.find((c) => c.path === activePath) || null,
    [patchSet.changes, activePath]
  );

  const lines = useMemo(
    () =>
      active ? formatLineDiff(active.before, active.after) : [],
    [active]
  );

  const selectedPaths = patchSet.changes
    .filter((c) => !skipped[c.path])
    .map((c) => c.path);

  return (
    <div className="absolute inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-[var(--spark-border)] bg-[var(--spark-bg-elevated)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--spark-border-soft)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[var(--spark-text)] font-semibold text-sm">
              <FileDiff className="w-4 h-4 text-[var(--spark-accent)]" />
              Review changes
            </div>
            <p className="text-[11px] text-[var(--spark-text-muted)] mt-0.5">
              {patchSummary(patchSet)} — apply selected files to the workspace
            </p>
          </div>
          <button
            type="button"
            onClick={onReject}
            className="p-1.5 rounded-lg text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06]"
            aria-label="Reject changes"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex">
          <div className="w-[40%] border-r border-[var(--spark-border-soft)] overflow-y-auto custom-scrollbar">
            {patchSet.changes.map((c: PatchFileChange) => {
              const off = !!skipped[c.path];
              return (
                <button
                  key={c.path}
                  type="button"
                  onClick={() => setActivePath(c.path)}
                  className={`w-full text-left px-3 py-2 text-[12px] border-b border-white/[0.04] flex items-start gap-2 ${
                    activePath === c.path
                      ? "bg-white/[0.06] text-[var(--spark-text)]"
                      : "text-[var(--spark-text-muted)] hover:bg-white/[0.03]"
                  } ${off ? "opacity-40" : ""}`}
                >
                  <span
                    className={`shrink-0 mt-0.5 text-[10px] font-bold uppercase ${
                      c.kind === "create"
                        ? "text-emerald-400"
                        : c.kind === "delete"
                          ? "text-red-400"
                          : "text-amber-300"
                    }`}
                  >
                    {c.kind === "create" ? "A" : c.kind === "delete" ? "D" : "M"}
                  </span>
                  <span className="truncate spark-mono">{c.path}</span>
                  <span
                    role="checkbox"
                    aria-checked={!off}
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSkipped((s) => ({ ...s, [c.path]: !s[c.path] }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter") {
                        e.preventDefault();
                        e.stopPropagation();
                        setSkipped((s) => ({ ...s, [c.path]: !s[c.path] }));
                      }
                    }}
                    className={`ml-auto shrink-0 w-4 h-4 rounded border ${
                      off
                        ? "border-white/20"
                        : "border-emerald-400/60 bg-emerald-500/20"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar bg-[#0d0f14] p-3 spark-mono text-[11px] leading-5">
            {!active ? (
              <p className="text-[var(--spark-text-faint)]">Select a file</p>
            ) : (
              lines.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.type === "add"
                      ? "bg-emerald-500/10 text-emerald-200/90"
                      : line.type === "del"
                        ? "bg-red-500/10 text-red-200/80"
                        : "text-[var(--spark-text-muted)]"
                  }
                >
                  <span className="opacity-50 select-none mr-2">
                    {line.type === "add" ? "+" : line.type === "del" ? "-" : " "}
                  </span>
                  {line.text || " "}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[var(--spark-border-soft)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onReject}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--spark-text-muted)] hover:text-[var(--spark-text)] hover:bg-white/[0.06]"
          >
            Reject
          </button>
          <button
            type="button"
            disabled={selectedPaths.length === 0}
            onClick={() => onApply(selectedPaths)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--spark-accent)] text-black disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            Apply {selectedPaths.length} file
            {selectedPaths.length === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
}
