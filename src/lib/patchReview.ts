/**
 * Phase 12 — compute a reviewable patch set before applying agent file changes.
 */

export type PatchChangeKind = "create" | "update" | "delete";

export type PatchFileChange = {
  path: string;
  kind: PatchChangeKind;
  before: string | null;
  after: string | null;
};

export type PatchSet = {
  changes: PatchFileChange[];
  /** Files after applying all changes (path → content). */
  nextFiles: Record<string, string>;
  destroyPaths: string[];
};

function normPath(p: string): string {
  return p.startsWith("/") ? p : `/${p}`;
}

/** Diff previous workspace vs parsed generate output. */
export function computePatchSet(
  previousFiles: Record<string, string> | null | undefined,
  nextFiles: Record<string, string>,
  destroyPaths: string[] = []
): PatchSet {
  const prev = previousFiles || {};
  const destroys = new Set(
    destroyPaths.map((p) => normPath(p.replace(/^\//, "")))
  );
  // destroyPaths may be without leading slash
  for (const d of destroyPaths) {
    destroys.add(normPath(d));
  }

  const changes: PatchFileChange[] = [];
  const merged: Record<string, string> = { ...prev };

  for (const raw of destroys) {
    const path = normPath(raw);
    if (path in merged || path in prev) {
      changes.push({
        path,
        kind: "delete",
        before: prev[path] ?? null,
        after: null,
      });
      delete merged[path];
    }
  }

  for (const [rawPath, content] of Object.entries(nextFiles)) {
    const path = normPath(rawPath);
    if (destroys.has(path)) continue;
    const before = Object.prototype.hasOwnProperty.call(prev, path)
      ? prev[path]!
      : null;
    if (before === null) {
      changes.push({ path, kind: "create", before: null, after: content });
      merged[path] = content;
    } else if (before !== content) {
      changes.push({ path, kind: "update", before, after: content });
      merged[path] = content;
    } else {
      merged[path] = content;
    }
  }

  changes.sort((a, b) => a.path.localeCompare(b.path));

  return {
    changes,
    nextFiles: merged,
    destroyPaths: [...destroys].map((p) => p.replace(/^\//, "")),
  };
}

/** Simple unified-ish line preview for UI (no new deps). */
export function formatLineDiff(
  before: string | null,
  after: string | null,
  maxLines = 80
): { type: "ctx" | "add" | "del"; text: string }[] {
  const a = (before ?? "").split("\n");
  const b = (after ?? "").split("\n");
  const out: { type: "ctx" | "add" | "del"; text: string }[] = [];

  if (before === null && after !== null) {
    for (const line of b.slice(0, maxLines)) out.push({ type: "add", text: line });
    if (b.length > maxLines) out.push({ type: "ctx", text: `… +${b.length - maxLines} more` });
    return out;
  }
  if (after === null && before !== null) {
    for (const line of a.slice(0, maxLines)) out.push({ type: "del", text: line });
    if (a.length > maxLines) out.push({ type: "ctx", text: `… +${a.length - maxLines} more` });
    return out;
  }

  // LCS-light: mark unequal lines (good enough for review, not a full diff algo)
  const max = Math.max(a.length, b.length);
  let shown = 0;
  for (let i = 0; i < max && shown < maxLines; i++) {
    const left = a[i];
    const right = b[i];
    if (left === right) {
      if (left !== undefined) {
        out.push({ type: "ctx", text: left });
        shown++;
      }
    } else {
      if (left !== undefined) {
        out.push({ type: "del", text: left });
        shown++;
      }
      if (right !== undefined && shown < maxLines) {
        out.push({ type: "add", text: right });
        shown++;
      }
    }
  }
  if (max > maxLines) {
    out.push({ type: "ctx", text: `… truncated` });
  }
  return out;
}

export function patchSummary(set: PatchSet): string {
  const creates = set.changes.filter((c) => c.kind === "create").length;
  const updates = set.changes.filter((c) => c.kind === "update").length;
  const deletes = set.changes.filter((c) => c.kind === "delete").length;
  const parts = [
    creates ? `${creates} new` : null,
    updates ? `${updates} changed` : null,
    deletes ? `${deletes} deleted` : null,
  ].filter(Boolean);
  return parts.join(" · ") || "No file changes";
}
