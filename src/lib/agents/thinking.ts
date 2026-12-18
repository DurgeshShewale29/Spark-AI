export const THINKING_START = "<<<SPARK_THINKING>>>";
export const THINKING_END = "<<<END_SPARK_THINKING>>>";

export function wrapThinking(body: string): string {
  const cleaned = body.trim();
  if (!cleaned) return "";
  return `${THINKING_START}\n${cleaned}\n${THINKING_END}\n`;
}

export function extractThinking(text: string): {
  thinking: string;
  rest: string;
} {
  const start = text.indexOf(THINKING_START);
  if (start === -1) {
    return { thinking: "", rest: text };
  }
  const end = text.indexOf(THINKING_END, start + THINKING_START.length);
  // Live stream: open marker without close yet — capture partial body
  if (end === -1) {
    const thinking = text.slice(start + THINKING_START.length).trim();
    const rest = text.slice(0, start).trim();
    return { thinking, rest };
  }
  const thinking = text.slice(start + THINKING_START.length, end).trim();
  const rest = (
    text.slice(0, start) + text.slice(end + THINKING_END.length)
  ).trim();
  return { thinking, rest };
}

export function stripThinkingMarkers(text: string): string {
  return text
    .replace(
      new RegExp(`${THINKING_START}[\\s\\S]*?${THINKING_END}`, "g"),
      ""
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildThinkingBlock(parts: {
  intent?: string;
  stack?: string;
  risks?: string;
  steps?: string[];
}): string {
  const lines: string[] = [];
  if (parts.intent) lines.push(`**Intent:** ${parts.intent}`);
  if (parts.stack) lines.push(`**Stack:** ${parts.stack}`);
  if (parts.risks) lines.push(`**Risks:** ${parts.risks}`);
  if (parts.steps?.length) {
    lines.push("**Plan:**");
    parts.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  }
  return wrapThinking(lines.join("\n"));
}
