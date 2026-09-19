export type FindingSeverity = "error" | "warning" | "info" | "suggestion";

export type DebugFinding = {
  id: string;
  file?: string;
  startLine?: number;
  endLine?: number;
  severity: FindingSeverity;
  message: string;
};

/** Normalize structured findings from the client. */
export function normalizeFindings(raw: unknown): DebugFinding[] {
  if (!Array.isArray(raw)) return [];
  const out: DebugFinding[] = [];
  raw.forEach((item, i) => {
    if (!item || typeof item !== "object") return;
    const rec = item as Record<string, unknown>;
    const message = String(rec.message || rec.description || "").trim();
    if (!message) return;
    const severityRaw = String(rec.severity || "suggestion").toLowerCase();
    const severity: FindingSeverity =
      severityRaw === "error" ||
      severityRaw === "warning" ||
      severityRaw === "info"
        ? severityRaw
        : "suggestion";
    out.push({
      id: String(rec.id || `F${i + 1}`),
      file: rec.file ? String(rec.file) : undefined,
      startLine:
        typeof rec.startLine === "number"
          ? rec.startLine
          : typeof rec.line === "number"
            ? rec.line
            : undefined,
      endLine: typeof rec.endLine === "number" ? rec.endLine : undefined,
      severity,
      message: message.slice(0, 2000),
    });
  });
  return out.slice(0, 40);
}

/**
 * Parse a pasted code-review style blob into findings.
 * Supports:
 * - `- path/to/file.tsx: message`
 * - `path:123: message`
 * - numbered / bullet free-form lines
 * - fallback: whole text as one finding
 */
export function parseReviewText(reviewText: string): DebugFinding[] {
  const text = reviewText.trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const findings: DebugFinding[] = [];
  const pathLine =
    /^(?:[-*]|\d+[.)])?\s*(?:`)?(\/?[\w./@-]+\.[a-zA-Z0-9]+)(?:`)?(?::(\d+)(?:-(\d+))?)?\s*[:\-–—]\s*(.+)$/;
  const bulletOnly = /^(?:[-*]|\d+[.)])\s+(.+)$/;

  for (const line of lines) {
    const m = pathLine.exec(line);
    if (m) {
      findings.push({
        id: `F${findings.length + 1}`,
        file: m[1].startsWith("/") ? m[1] : `/${m[1]}`,
        startLine: m[2] ? parseInt(m[2], 10) : undefined,
        endLine: m[3] ? parseInt(m[3], 10) : undefined,
        severity: /bug|error|crash|broken|security/i.test(m[4])
          ? "error"
          : /warn/i.test(m[4])
            ? "warning"
            : "suggestion",
        message: m[4].trim(),
      });
      continue;
    }
    const b = bulletOnly.exec(line);
    if (b && b[1].length > 8) {
      findings.push({
        id: `F${findings.length + 1}`,
        severity: "suggestion",
        message: b[1].trim(),
      });
    }
  }

  if (findings.length === 0) {
    return [
      {
        id: "F1",
        severity: "suggestion",
        message: text.slice(0, 4000),
      },
    ];
  }

  return findings.slice(0, 40);
}

export function formatFindingsForPrompt(findings: DebugFinding[]): string {
  if (!findings.length) return "";
  return findings
    .map((f, i) => {
      const loc = [
        f.file || "(unspecified file)",
        f.startLine != null
          ? `L${f.startLine}${f.endLine != null && f.endLine !== f.startLine ? `-${f.endLine}` : ""}`
          : null,
      ]
        .filter(Boolean)
        .join(" ");
      return `${i + 1}. [${f.severity}] ${loc}\n   ${f.message}`;
    })
    .join("\n\n");
}

export function debugChecklistInstructions(findings: DebugFinding[]): string {
  return `
DEBUG CHECKLIST (required at end of your visible reply, BEFORE any <FILE_START>):
For each finding below, output one markdown checklist line:
- [x] ${findings[0]?.id || "F1"}: short summary — fixed
- [ ] F#: short summary — skipped: reason
- [ ] F#: short summary — needs-info: what you need

Findings to address:
${formatFindingsForPrompt(findings)}
`;
}

/** User typed a short “fix the review / fix all bugs” intent in the chat composer. */
export function isChatDebugFixIntent(prompt: string): boolean {
  const p = prompt.toLowerCase().trim();
  if (!p || p.length > 280) return false;

  return (
    /\bfix\s+(all\s+)?(the\s+)?(bugs?|issues?|problems?|findings?|errors?)\b/.test(p) ||
    /\bfix\s+(everything|them(\s+all)?|these|those)\b/.test(p) ||
    /\b(apply|implement)\s+(all\s+)?(the\s+)?(review|fixes|findings|patches)\b/.test(p) ||
    /\b(resolve|address)\s+(all\s+)?(the\s+)?(review|findings|issues|bugs)\b/.test(p) ||
    /\b(fix|patch)\s+(from|based\s+on)\s+(the\s+)?(review|findings)\b/.test(p) ||
    /\bdebug\s+(and\s+)?fix\b/.test(p) ||
    /^(please\s+)?(just\s+)?fix\s+all\b/.test(p) ||
    /^fix\s+it(\s+all)?[.!]?$/.test(p)
  );
}

/** Strip agent chrome / file dumps so we can recover a review body from chat history. */
export function stripSparkMessageChrome(content: string): string {
  return content
    .replace(/\[Agent:[^\]]*\][^\n]*/gi, "")
    .replace(/^[A-Za-z]+ · [^\n]*/gm, "")
    .replace(/<FILE_START>[\s\S]*?(?=<FILE_START>|$)/gi, "")
    .replace(/<\/?FILE_(START|END)[^>]*>/gi, "")
    .replace(/<DELETE>[\s\S]*?<\/DELETE>/gi, "")
    .replace(/^.*\bPro Prompt\b.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isLikelyFixCompletion(text: string): boolean {
  return (
    /-\s*\[[xX ]\]\s*F\d+/i.test(text) ||
    /<FILE_START>/i.test(text) ||
    /\b(surgical patch|debug checklist|applying review fixes)\b/i.test(text)
  );
}

export function looksLikeCodeReview(text: string): boolean {
  const cleaned = stripSparkMessageChrome(text);
  if (!cleaned || cleaned.length < 40) return false;
  if (isLikelyFixCompletion(text)) return false;

  const findings = parseReviewText(cleaned);
  const withFiles = findings.filter((f) => f.file);
  if (withFiles.length >= 1) return true;

  if (
    /\b(code review|review findings|issues?\s+found|bugs?\s+found|recommendations?)\b/i.test(
      cleaned
    )
  ) {
    const bullets = cleaned
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^(?:[-*•]|\d+[.)])\s+\S/.test(l));
    return bullets.length >= 2;
  }

  const bullets = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^(?:[-*•]|\d+[.)])\s+\S/.test(l));
  return bullets.length >= 2 && findings.length >= 2 && withFiles.length >= 1;
}

/**
 * Pull the latest code-review-like message from chat so the user can type
 * “fix all bugs” without re-pasting findings into the Debug panel.
 */
export function extractReviewFromChat(
  messages: { role: string; content: string }[]
): string | null {
  // Prefer an explicit review block already attached to a prior fix-all turn
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    const marker = m.content?.match(
      /--- Code review \/ findings ---\n([\s\S]+)$/i
    );
    if (marker?.[1]?.trim()) return marker[1].trim().slice(0, 12000);
  }

  // Prefer assistant reviews that name files (strongest signal)
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "assistant") continue;
    if (isLikelyFixCompletion(m.content || "")) continue;
    const cleaned = stripSparkMessageChrome(m.content || "");
    const withFiles = parseReviewText(cleaned).filter((f) => f.file);
    if (withFiles.length >= 1) return cleaned.slice(0, 12000);
  }

  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "assistant") continue;
    if (isLikelyFixCompletion(m.content || "")) continue;
    const cleaned = stripSparkMessageChrome(m.content || "");
    if (looksLikeCodeReview(cleaned)) return cleaned.slice(0, 12000);
  }

  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    const cleaned = (m.content || "").trim();
    if (isChatDebugFixIntent(cleaned.split("\n")[0] || cleaned)) continue;
    if (looksLikeCodeReview(cleaned)) return cleaned.slice(0, 12000);
  }
  return null;
}
