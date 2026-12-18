export type SecretFinding = {
  path: string;
  kind: string;
  detail: string;
};

const PATH_DENY =
  /(^|\/)\.env(\.|$)|(^|\/)\.env\.local$|(^|\/)credentials\.(json|txt)$|(^|\/)id_rsa$|(^|\/)\.pem$/i;

const CONTENT_PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: "google_api_key", re: /\bAIza[0-9A-Za-z\-_]{20,}\b/g },
  { kind: "groq_api_key", re: /\bgsk_[A-Za-z0-9]{20,}\b/g },
  { kind: "github_pat", re: /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { kind: "openai_key", re: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { kind: "aws_access_key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  {
    kind: "private_key",
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    kind: "generic_secret_assign",
    re: /\b(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{12,}['"]/gi,
  },
];

/** Scan a flat project file map for likely secrets before share/export. */
export function scanProjectSecrets(
  files: Record<string, string> | null | undefined
): SecretFinding[] {
  if (!files || typeof files !== "object") return [];
  const findings: SecretFinding[] = [];

  for (const [rawPath, content] of Object.entries(files)) {
    const path = rawPath.replace(/^\//, "");
    if (PATH_DENY.test(path) || PATH_DENY.test(rawPath)) {
      findings.push({
        path: rawPath,
        kind: "env_or_credential_file",
        detail: "Sensitive filename should not be shared/exported",
      });
      continue;
    }
    if (typeof content !== "string" || !content) continue;
    // Sample head+tail on huge files so secrets cannot hide behind padding
    const sample =
      content.length > 200_000
        ? content.slice(0, 100_000) + "\n" + content.slice(-50_000)
        : content;

    for (const { kind, re } of CONTENT_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(sample)) {
        findings.push({
          path: rawPath,
          kind,
          detail: `Matched ${kind} pattern`,
        });
      }
    }
  }

  return findings.slice(0, 50);
}

export function hasSecretFindings(
  files: Record<string, string> | null | undefined
): boolean {
  return scanProjectSecrets(files).length > 0;
}
