import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { mongoErrorMessage } from "@/lib/mongoErrors";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { scanProjectSecrets } from "@/lib/secretScan";
import { redactSecrets } from "@/lib/redactSecrets";

export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`history-share:${clientKeyFromRequest(req)}`, 10, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many share updates. Try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const { userId } = getAuth(req);

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, isShared } = await req.json();

    await connectToDB();

    if (isShared === true) {
      const existing = await ChatHistory.findOne({ id, userId }).lean();
      if (!existing) {
        return NextResponse.json({ error: "Project not found" }, { status: 404 });
      }
      const findings = scanProjectSecrets(
        (existing as { files?: Record<string, string> }).files
      );
      if (findings.length > 0) {
        return NextResponse.json(
          {
            error:
              "Cannot share: project files look like they contain secrets. Remove them first.",
            code: "SECRET_SCAN_BLOCKED",
            findings: findings.slice(0, 10),
          },
          { status: 403 }
        );
      }
    }

    const updatedChat = await ChatHistory.findOneAndUpdate(
      { id, userId },
      { $set: { isShared } },
      { new: true }
    );

    if (!updatedChat) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, isShared: updatedChat.isShared });
  } catch (error: unknown) {
    console.error(
      "[SHARE_ERROR]",
      redactSecrets(error instanceof Error ? error.message : String(error))
    );
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to update share status") },
      { status: 500 }
    );
  }
}