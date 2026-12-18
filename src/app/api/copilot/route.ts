import { NextResponse } from "next/server";
import { getAvailableApiKey } from "@/lib/apiKeyManager";
import { completeText } from "@/lib/aiClient";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { currentUser } from "@clerk/nextjs/server";
import { redactSecrets } from "@/lib/redactSecrets";

export async function POST(req: Request) {
  try {
    const user = await currentUser().catch(() => null);
    if (!user) {
      return NextResponse.json(
        { error: "Sign in required for editor autocomplete." },
        { status: 401 }
      );
    }

    const rl = rateLimit(`copilot:${user.id || clientKeyFromRequest(req)}`, 40, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Rate limit exceeded" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const { prefix, suffix } = await req.json();

    if (typeof prefix !== "string" || typeof suffix !== "string") {
      return NextResponse.json({ error: "Prefix and suffix are required" }, { status: 400 });
    }

    let apiKey: string;
    try {
      apiKey = getAvailableApiKey();
    } catch (keyErr) {
      const message = keyErr instanceof Error ? keyErr.message : "Invalid API key";
      return NextResponse.json({ error: redactSecrets(message) }, { status: 500 });
    }

    const prompt = `You are an expert AI coding assistant. I will provide you with the exact code BEFORE the cursor (PREFIX) and the exact code AFTER the cursor (SUFFIX).
Your task is to provide the exact code that should be inserted AT THE CURSOR.
CRITICAL: 
- DO NOT output the PREFIX or SUFFIX. 
- DO NOT output markdown code blocks (e.g. \`\`\`javascript). 
- ONLY output the raw code to be inserted.
- Keep it concise. Usually it's just the completion of the current line or a few new lines.

PREFIX:
${prefix}

SUFFIX:
${suffix}`;

    const completion = await completeText({
      apiKey,
      user: prompt,
      maxTokens: 256,
      temperature: 0.1,
    });

    const cleanCompletion = completion
      .replace(/^```[a-z]*\n?/i, "")
      .replace(/\n?```$/i, "")
      .trim();

    return NextResponse.json({ completion: cleanCompletion });
  } catch (error: unknown) {
    console.error(
      "Autocomplete error:",
      redactSecrets(error instanceof Error ? error.message : String(error))
    );
    const message = redactSecrets(
      error instanceof Error ? error.message : "Autocomplete failed"
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
