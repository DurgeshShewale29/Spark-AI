"use client";

import type { ReactNode } from "react";
import { Check, ChevronDown, Circle, Loader2, XCircle } from "lucide-react";
import type { ArchitecturePlot } from "@/lib/agents/types";

export type AgentStepStatus = "pending" | "running" | "done" | "failed";

export type AgentStep = {
  agent: string;
  message: string;
  status: AgentStepStatus;
};

export function parseAgentSteps(text: string, opts?: { live?: boolean }): AgentStep[] {
  const lines = text.split("\n");
  const steps: AgentStep[] = [];
  for (const line of lines) {
    const m = /^\[Agent:\s*([^\]]+)\]\s*(.*)$/.exec(line.trim());
    if (!m) continue;
    const message = m[2] || "";
    const failed =
      /\bFailed:\s/i.test(message) ||
      /\b(pipeline failed|quota exceeded|api key not valid)\b/i.test(message);
    steps.push({
      agent: m[1],
      message,
      status: failed ? "failed" : "done",
    });
  }
  if (opts?.live && steps.length > 0) {
    const last = steps[steps.length - 1]!;
    if (last.status !== "failed") last.status = "running";
    for (let i = 0; i < steps.length - 1; i++) {
      if (steps[i]!.status !== "failed") steps[i]!.status = "done";
    }
  }
  return steps;
}

function StepDot({ status }: { status: AgentStepStatus }) {
  if (status === "running") {
    return <Loader2 className="w-3 h-3 text-blue-400 animate-spin shrink-0 mt-0.5" />;
  }
  if (status === "failed") {
    return <XCircle className="w-3 h-3 text-red-400 shrink-0 mt-0.5" />;
  }
  if (status === "done") {
    return <Check className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />;
  }
  return <Circle className="w-3 h-3 text-gray-600 shrink-0 mt-0.5" />;
}

export function AgentStepTimeline({
  text,
  live = false,
  keyPrefix = "steps",
}: {
  text: string;
  live?: boolean;
  keyPrefix?: string;
}) {
  const steps = parseAgentSteps(text, { live });
  if (!steps.length) return null;

  return (
    <div className="my-2 rounded-xl border border-gray-800/80 bg-[#0c0e14]/80 px-3 py-2 space-y-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mb-1">
        Run timeline
      </div>
      {steps.map((s, i) => (
        <div
          key={`${keyPrefix}-${i}`}
          className="flex items-start gap-2 font-mono text-[12px] leading-snug"
        >
          <StepDot status={s.status} />
          <span className="min-w-0">
            <span
              className={
                s.status === "failed"
                  ? "text-red-400 font-semibold"
                  : s.status === "running"
                    ? "text-blue-400 font-semibold"
                    : "text-blue-400/80 font-semibold"
              }
            >
              {s.agent}
            </span>
            <span className="text-gray-600"> · </span>
            <span
              className={
                s.status === "failed"
                  ? "text-red-300/80"
                  : s.status === "running"
                    ? "text-gray-300"
                    : "text-gray-400"
              }
            >
              {s.message}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Split agent lines from prose so timeline + answer render cleanly. */
export function splitAgentAndProse(text: string): { agentText: string; prose: string } {
  const agentLines: string[] = [];
  const proseLines: string[] = [];
  for (const line of text.split("\n")) {
    if (/^\[Agent:\s*[^\]]+\]/.test(line.trim())) agentLines.push(line);
    else proseLines.push(line);
  }
  return {
    agentText: agentLines.join("\n"),
    prose: proseLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
  };
}

export type DebugChecklistItem = {
  id: string;
  summary: string;
  status: "fixed" | "skipped" | "needs-info" | "open";
  raw: string;
};

export function parseDebugChecklist(text: string): DebugChecklistItem[] {
  const items: DebugChecklistItem[] = [];
  for (const line of text.split("\n")) {
    const m =
      /^[-*]\s*\[([ xX])\]\s*(?:(F\d+)\s*[:：]\s*)?(.+?)(?:\s*[—–-]\s*(fixed|skipped|needs-info|needs info).*)?$/i.exec(
        line.trim()
      );
    if (!m) continue;
    const checked = m[1].toLowerCase() === "x";
    const tail = (m[4] || "").toLowerCase().replace(/\s+/g, "-");
    let status: DebugChecklistItem["status"] = "open";
    if (tail.includes("needs")) status = "needs-info";
    else if (tail.includes("skip")) status = "skipped";
    else if (checked || tail.includes("fix")) status = "fixed";
    items.push({
      id: m[2] || `F${items.length + 1}`,
      summary: (m[3] || "").trim(),
      status,
      raw: line.trim(),
    });
  }
  return items.slice(0, 40);
}

export function stripDebugChecklist(text: string): string {
  return text
    .split("\n")
    .filter(
      (line) =>
        !/^[-*]\s*\[[ xX]\]\s*(?:F\d+\s*[:：]\s*)?/i.test(line.trim())
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function DebugChecklist({ items }: { items: DebugChecklistItem[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3 mb-1 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80 mb-2">
        Debug checklist
      </div>
      <ul className="space-y-1.5">
        {items.map((it) => (
          <li key={it.id} className="flex items-start gap-2 text-[12px]">
            <span
              className={`mt-0.5 shrink-0 w-4 h-4 rounded border flex items-center justify-center text-[10px] ${
                it.status === "fixed"
                  ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                  : it.status === "skipped"
                    ? "border-gray-600 text-gray-500"
                    : it.status === "needs-info"
                      ? "border-amber-500/50 text-amber-300"
                      : "border-gray-600"
              }`}
            >
              {it.status === "fixed" ? "✓" : it.status === "skipped" ? "–" : "?"}
            </span>
            <span className="min-w-0">
              <span className="font-mono text-amber-200/80">{it.id}</span>
              <span className="text-gray-500"> · </span>
              <span className="text-gray-300">{it.summary}</span>
              <span className="ml-1 text-[10px] uppercase tracking-wide text-gray-500">
                {it.status}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PlanCard({
  plot,
  onAccept,
  onDismiss,
  expanded,
  onToggleExpand,
}: {
  plot: ArchitecturePlot;
  onAccept: () => void;
  onDismiss: () => void;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  return (
    <div className="mb-3 rounded-2xl border border-blue-500/25 bg-gradient-to-br from-blue-500/10 to-transparent shadow-lg animate-in slide-in-from-bottom-2 overflow-hidden">
      <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-300/70 mb-1">
            Architecture plan
          </div>
          <h3 className="text-sm font-semibold text-blue-100 truncate">{plot.title}</h3>
          <p className="text-xs text-blue-100/70 mt-1 line-clamp-2">{plot.summary}</p>
        </div>
        <button
          type="button"
          onClick={onToggleExpand}
          className="p-1.5 rounded-lg text-blue-300/70 hover:text-white hover:bg-blue-500/10 shrink-0"
          title={expanded ? "Collapse" : "Expand"}
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>

      {expanded && (
        <div className="px-4 pb-3 space-y-3 text-xs text-blue-100/80 border-t border-blue-500/10 pt-3">
          {(plot.language || plot.stack) && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-blue-300/60 mb-1">Stack</div>
              <div className="flex flex-wrap gap-1.5">
                {plot.language && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/20">
                    {plot.language}
                  </span>
                )}
                {plot.stack && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/20">
                    {plot.stack}
                  </span>
                )}
                {plot.previewKind && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/20">
                    {plot.previewKind}
                  </span>
                )}
              </div>
            </div>
          )}
          {plot.decisions?.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-blue-300/60 mb-1">
                Decisions
              </div>
              <ul className="space-y-1">
                {plot.decisions.slice(0, 5).map((d, i) => (
                  <li key={i}>
                    <span className="font-semibold text-blue-100">{d.choice}</span>
                    <span className="text-blue-100/50"> — {d.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {plot.fileTree?.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-blue-300/60 mb-1">
                Files ({plot.fileTree.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {plot.fileTree.slice(0, 12).map((f) => (
                  <code
                    key={f}
                    className="px-1.5 py-0.5 rounded bg-black/30 border border-blue-500/15 text-[10px] text-blue-200/80"
                  >
                    {f}
                  </code>
                ))}
                {plot.fileTree.length > 12 && (
                  <span className="text-[10px] text-blue-300/50">
                    +{plot.fileTree.length - 12} more
                  </span>
                )}
              </div>
            </div>
          )}
          {plot.runCommands && plot.runCommands.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-blue-300/60 mb-1">
                Run
              </div>
              <pre className="text-[10px] text-blue-100/60 whitespace-pre-wrap font-mono">
                {plot.runCommands.join("\n")}
              </pre>
            </div>
          )}
        </div>
      )}

      <div className="px-4 py-3 flex gap-2 justify-end border-t border-blue-500/10 bg-black/20">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-white text-xs"
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={onAccept}
          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
        >
          Accept &amp; build
        </button>
      </div>
    </div>
  );
}

export function ContinueBanner({
  onContinue,
  onDismiss,
}: {
  onContinue: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="mb-3 p-3 rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-100/90 text-xs shadow-lg flex items-center justify-between gap-3 animate-in slide-in-from-bottom-2">
      <div>
        <div className="font-semibold text-orange-200">Run stopped</div>
        <p className="text-orange-100/60">Continue from the last prompt without starting over.</p>
      </div>
      <div className="flex gap-2 shrink-0">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 rounded-lg border border-gray-700 text-gray-400 hover:text-white text-xs"
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={onContinue}
          className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-black text-xs font-semibold"
        >
          Continue
        </button>
      </div>
    </div>
  );
}

/** Render prose with bold; used after stripping agent/checklist lines. */
export function renderProse(text: string, keyPrefix: string): ReactNode {
  if (!text.trim()) return null;
  const boldParts = text.split(/\*\*(.*?)\*\*/g);
  return (
    <span key={keyPrefix}>
      {boldParts.map((bp, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-bold text-white tracking-wide">
            {bp}
          </strong>
        ) : (
          <span key={i} className="whitespace-pre-wrap">
            {bp}
          </span>
        )
      )}
    </span>
  );
}
