import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { currentUser } from "@clerk/nextjs/server";
import { mongoErrorMessage } from "@/lib/mongoErrors";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const rl = rateLimit(`history-delete:${clientKeyFromRequest(req)}`, 20, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many deletes." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: "Project ID required" }, { status: 400 });

    await connectToDB();

    await ChatHistory.findOneAndDelete({ userId: user.id, id });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[CLOUD DELETE ERROR]:", error);
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to permanently delete project.") },
      { status: 500 }
    );
  }
}