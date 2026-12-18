const PATTERNS: RegExp[] = [
  /\bAIza[0-9A-Za-z\-_]{20,}\b/g,
  /\bgsk_[A-Za-z0-9]{20,}\b/g,
  /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\bsk-[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

/** Strip likely secrets from error/log/stream text before returning to clients. */
export function redactSecrets(input: string, maxLen = 800): string {
  let out = String(input || "");
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, "[REDACTED]");
  }
  if (out.length > maxLen) out = out.slice(0, maxLen) + "…";
  return out;
}
