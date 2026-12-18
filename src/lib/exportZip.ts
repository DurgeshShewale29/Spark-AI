import JSZip from "jszip";
import { scanProjectSecrets } from "@/lib/secretScan";

export type ZipExportResult =
  | { ok: true; blob: Blob; filename: string }
  | { ok: false; error: string; findings?: ReturnType<typeof scanProjectSecrets> };

/** Build a downloadable project ZIP (secret-scan gated). */
export async function buildProjectZip(
  files: Record<string, string>,
  filename = "spark-project.zip"
): Promise<ZipExportResult> {
  const findings = scanProjectSecrets(files);
  if (findings.length > 0) {
    return {
      ok: false,
      error: "ZIP blocked: project files look like they contain secrets.",
      findings,
    };
  }

  const zip = new JSZip();
  for (const [rawPath, content] of Object.entries(files)) {
    if (typeof content !== "string") continue;
    const path = rawPath.replace(/^\//, "");
    if (!path || path.includes("..")) continue;
    zip.file(path, content);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  return { ok: true, blob, filename };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
