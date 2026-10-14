import { NextResponse } from "next/server";
import { getAvailableApiKey } from "@/lib/apiKeyManager";
import { completeText } from "@/lib/aiClient";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const rl = rateLimit(`enhance:${clientKeyFromRequest(req)}`, 30, 60_000);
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

    let apiKey: string;
    try {
      apiKey = getAvailableApiKey(customApiKey);
    } catch (keyErr) {
      const message = keyErr instanceof Error ? keyErr.message : "Invalid API key";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const systemPrompt = `
      You are an expert Frontend Architect and Master UI/UX Designer.
      The user will give you a short, simple app idea (e.g., "WhatsApp clone" or "To-do app").
      Your job is to expand this into a highly detailed, 4-5 sentence prompt that instructs an AI code generator on exactly how to build and style it.
      
      You MUST include specific details about:
      1. Layout structure (e.g., fixed sidebars, CSS grid layouts, sticky headers).
      2. Specific aesthetic styling (e.g., dark mode, glassmorphism, precise hex colors like #111b21 or Tailwind colors like slate-900).
      3. Visual effects (e.g., subtle shadow-md, rounded-xl corners, hover transitions).
      4. Features (e.g., "Populate with realistic mock data, use lucide-react icons, and high-quality Unsplash image URLs for avatars/backgrounds").
      5. ARCHITECTURE: DO NOT specify native databases like PostgreSQL, Prisma, or MongoDB. The app runs in a browser WebContainer. If data storage is needed, specify an in-memory database or generic API routes.
      
      Return ONLY the enhanced prompt text. Do not include quotes, conversational filler, intro, or outro.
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
    console.error("Enhance Error:", error);
    const message = error instanceof Error ? error.message : "Failed to enhance prompt";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
