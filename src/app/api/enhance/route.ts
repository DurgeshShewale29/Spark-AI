import { NextResponse } from "next/server";
import { getAvailableApiKey } from "@/lib/apiKeyManager";
import { completeText } from "@/lib/aiClient";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { currentUser } from "@clerk/nextjs/server";
import { redactSecrets } from "@/lib/redactSecrets";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const user = await currentUser().catch(() => null);
    const rl = rateLimit(
      `enhance:${user?.id || clientKeyFromRequest(req)}`,
      user ? 30 : 10,
      60_000
    );
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const { prompt, customApiKey } = await req.json();
    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const hasByok =
      typeof customApiKey === "string" && customApiKey.trim().length > 0;
    if (!hasByok && !user) {
      return NextResponse.json(
        {
          error:
            "Sign in to use Spark’s API pool, or add your own API key in Settings.",
        },
        { status: 401 }
      );
    }

    let apiKey: string;
    try {
      apiKey = getAvailableApiKey(customApiKey);
    } catch (keyErr) {
      const message = keyErr instanceof Error ? keyErr.message : "Invalid API key";
      return NextResponse.json({ error: redactSecrets(message) }, { status: 400 });
    }

    const systemPrompt = `
      You are an expert Frontend Architect and Master UI/UX Designer.
      The user will give you a short, simple app idea (e.g., "WhatsApp clone" or "To-do app").
      Expand it into a clear 3–5 sentence prompt for an AI code generator — keep SCOPE MINIMAL.

      Include:
      1. Layout structure (sidebars/grid/headers only if the idea needs them).
      2. Aesthetic styling (colors, spacing, contrast) — prefer lucide icons; NO fake Unsplash/placeholder image URLs.
      3. Light visual polish (shadows, radius, hover) without inventing a whole design system.
      4. Features the user actually asked for — do NOT invent auth, billing, admin, or multi-tenant SaaS.
      5. ARCHITECTURE: Browser WebContainer — no native DBs. Prefer client state (useState). Mention in-memory /lib/db.ts or API routes ONLY if the user asked to save/persist or for an API.
      6. Keep scope minimal: do not expand a landing page or counter into a fullstack product.

      Return ONLY the enhanced prompt text. No quotes, filler, intro, or outro.
    `;

    const enhancedPrompt =
      (
        await completeText({
          apiKey,
          system: systemPrompt,
          user: "User Request: " + prompt,
          maxTokens: 512,
        })
      ).trim() || prompt;

    return NextResponse.json({ enhancedPrompt });
  } catch (error: unknown) {
    console.error(
      "Enhance Error:",
      redactSecrets(error instanceof Error ? error.message : String(error))
    );
    const message = redactSecrets(
      error instanceof Error ? error.message : "Failed to enhance prompt"
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
