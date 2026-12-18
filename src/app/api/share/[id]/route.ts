import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { redactSecrets } from "@/lib/redactSecrets";
import { scanProjectSecrets } from "@/lib/secretScan";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  try {
    const rl = rateLimit(`share-get:${clientKeyFromRequest(req)}`, 60, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many requests." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const params = await context.params;
    const { id } = params;
    
    await connectToDB();

    const chat = await ChatHistory.findOne({ id, isShared: true }).lean();

    if (!chat) {
      return NextResponse.json(
        { error: "This project does not exist or the owner has disabled public access." }, 
        { status: 404 }
      );
    }

    const findings = scanProjectSecrets(
      (chat as { files?: Record<string, string> }).files
    );
    if (findings.length > 0) {
      return NextResponse.json(
        {
          error:
            "This shared project is blocked because files look like they contain secrets.",
          code: "SECRET_SCAN_BLOCKED",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      title: chat.title,
      framework: chat.framework,
      files: chat.files,
      messages: chat.messages,
      timestamp: chat.timestamp
    });

  } catch (error: unknown) {
    console.error(
      "[FETCH_SHARE_ERROR]",
      redactSecrets(error instanceof Error ? error.message : String(error))
    );
    const errorMessage = redactSecrets(
      error instanceof Error ? error.message : "Server Error"
    );
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}