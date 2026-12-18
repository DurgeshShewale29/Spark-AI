/**
 * Phase 15 fallbacks — open Node-ish trees externally when WC/bridge unavailable.
 */

export function projectHasPackageJson(files: Record<string, string>): boolean {
  return !!(files["/package.json"] || files["package.json"]);
}

/** Build a StackBlitz project payload from a flat file map. */
export function toStackBlitzFiles(
  files: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    if (typeof content !== "string") continue;
    out[path.replace(/^\//, "")] = content;
  }
  return out;
}

export function guessStackBlitzTemplate(
  files: Record<string, string>
): "node" | "create-react-app" | "angular-cli" | "html" {
  const pkgRaw = files["/package.json"] || files["package.json"] || "";
  if (/next/i.test(pkgRaw)) return "node";
  if (/@angular\/core/i.test(pkgRaw)) return "angular-cli";
  if (/react/i.test(pkgRaw)) return "create-react-app";
  if (files["/index.html"] || files["index.html"]) return "html";
  return "node";
}

/**
 * Codesandbox define API (JSON). Returns sandbox URL when the public API accepts
 * the file map; callers should fall back to ZIP if this throws.
 */
export async function createCodesandboxUrl(
  files: Record<string, string>
): Promise<string> {
  const parameters = {
    files: Object.fromEntries(
      Object.entries(files).map(([path, content]) => [
        path.replace(/^\//, ""),
        { content: typeof content === "string" ? content : "" },
      ])
    ),
  };

  const res = await fetch(
    "https://codesandbox.io/api/v1/sandboxes/define?json=1",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parameters),
    }
  );
  if (!res.ok) {
    throw new Error(`Codesandbox define failed (${res.status})`);
  }
  const data = (await res.json()) as { sandbox_id?: string; url?: string };
  if (data.url) return data.url;
  if (data.sandbox_id) return `https://codesandbox.io/s/${data.sandbox_id}`;
  throw new Error("Codesandbox did not return a sandbox URL");
}

export async function openInCodesandbox(
  files: Record<string, string>
): Promise<void> {
  const url = await createCodesandboxUrl(files);
  window.open(url, "_blank", "noopener,noreferrer");
}
