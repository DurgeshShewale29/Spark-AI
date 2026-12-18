import { isGeminiKey, isGroqKey } from "@/lib/aiClient";
import type { GenerativeModel } from "./ai";
import { parseJsonLoose, progressLine } from "./ai";

export type DesignExtraction = {
  layout: string;
  palette: string[];
  typography: string;
  components: string[];
  interactions: string[];
  copyHints: string[];
  notes: string;
};

export function keySupportsVision(apiKey: string): boolean {
  return isGeminiKey(apiKey);
}

export function parseDataUrl(img: string): { mimeType: string; data: string } | null {
  try {
    const mimeType = img.substring(img.indexOf(":") + 1, img.indexOf(";"));
    const data = img.substring(img.indexOf(",") + 1);
    if (!mimeType || !data) return null;
    return { mimeType, data };
  } catch {
    return null;
  }
}

export function formatDesignExtraction(ex: DesignExtraction): string {
  return [
    "STRUCTURED DESIGN EXTRACTION (from attached screenshot(s)):",
    `- Layout: ${ex.layout}`,
    `- Palette: ${ex.palette.join(", ") || "unspecified"}`,
    `- Typography: ${ex.typography}`,
    `- Components: ${ex.components.join("; ") || "unspecified"}`,
    `- Interactions: ${ex.interactions.join("; ") || "none noted"}`,
    `- Copy hints: ${ex.copyHints.join("; ") || "none"}`,
    `- Notes: ${ex.notes}`,
    "",
    "Recreate the UI faithfully from this brief + images. Prefer exact structure over inventing new sections.",
  ].join("\n");
}

const EMPTY: DesignExtraction = {
  layout: "unknown",
  palette: [],
  typography: "system UI",
  components: [],
  interactions: [],
  copyHints: [],
  notes: "",
};

/** Gemini vision: turn screenshots into a structured design brief for Plan/Agent. */
export async function extractDesignFromImages(
  model: GenerativeModel,
  images: string[],
  onProgress?: (line: string) => void
): Promise<DesignExtraction | null> {
  if (!images.length) return null;
  onProgress?.(progressLine("Vision", "Extracting layout from screenshot(s)…"));

  const parts: Array<string | { inlineData: { data: string; mimeType: string } }> = [
    `You analyze UI design screenshots for an AI code generator.
Return ONLY JSON:
{
  "layout": "short description of structure / grid / sections top-to-bottom",
  "palette": ["#hex or color names"],
  "typography": "font mood / weights / sizes if visible",
  "components": ["list of UI pieces"],
  "interactions": ["buttons, forms, nav behaviors"],
  "copyHints": ["notable headlines or labels"],
  "notes": "spacing, radius, shadows, density"
}
Be concrete and visual. No markdown fences.`,
  ];

  let added = 0;
  for (const img of images.slice(0, 5)) {
    const parsed = parseDataUrl(img);
    if (!parsed) continue;
    parts.push({ inlineData: { data: parsed.data, mimeType: parsed.mimeType } });
    added += 1;
  }
  if (!added) return null;

  try {
    const res = await model.generateContent(parts);
    const raw = res.response.text() || "";
    const parsed = parseJsonLoose<DesignExtraction>(raw, EMPTY);
    if (!parsed.layout || parsed.layout === "unknown") {
      return {
        ...EMPTY,
        notes: raw.slice(0, 1200) || "Vision returned unstructured text",
        layout: "see notes",
      };
    }
    onProgress?.(progressLine("Vision", "Design brief ready."));
    return {
      layout: String(parsed.layout || EMPTY.layout),
      palette: Array.isArray(parsed.palette)
        ? parsed.palette.map(String).slice(0, 12)
        : [],
      typography: String(parsed.typography || EMPTY.typography),
      components: Array.isArray(parsed.components)
        ? parsed.components.map(String).slice(0, 24)
        : [],
      interactions: Array.isArray(parsed.interactions)
        ? parsed.interactions.map(String).slice(0, 16)
        : [],
      copyHints: Array.isArray(parsed.copyHints)
        ? parsed.copyHints.map(String).slice(0, 16)
        : [],
      notes: String(parsed.notes || "").slice(0, 2000),
    };
  } catch {
    onProgress?.(
      progressLine("Vision", "Extraction failed — continuing with raw images.")
    );
    return null;
  }
}

export function visionDegradeNotice(apiKey: string): string | null {
  if (keySupportsVision(apiKey)) return null;
  if (isGroqKey(apiKey)) {
    return (
      "[Agent: Vision] Current key is Groq — screenshots cannot be analyzed as images. " +
      "Add a Gemini key (AIza…) for reliable image→UI, or describe the design in text.\n"
    );
  }
  return (
    "[Agent: Vision] Provider may not support vision. Prefer a Gemini key for screenshots.\n"
  );
}

/** Prefer a Gemini key when images are attached so vision works. */
export function preferVisionKey(keys: string[]): string[] {
  const gemini = keys.filter(isGeminiKey);
  const rest = keys.filter((k) => !isGeminiKey(k));
  return gemini.length ? [...gemini, ...rest] : keys;
}
