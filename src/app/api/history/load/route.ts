import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { currentUser } from "@clerk/nextjs/server";
import { mongoErrorMessage } from "@/lib/mongoErrors";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

export async function GET(req: Request) {
  try {
    const rl = rateLimit(`history-load:${clientKeyFromRequest(req)}`, 60, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many history loads." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const userEmail = user.emailAddresses[0]?.emailAddress?.toLowerCase() || "";

    await connectToDB();

    const query = userEmail
      ? { $or: [{ userId: user.id }, { "collaborators.email": userEmail }] }
      : { userId: user.id };

    const history = await ChatHistory.find(query).sort({ timestamp: -1 });

    return NextResponse.json(history);
  } catch (error: unknown) {
    console.error("[CLOUD LOAD ERROR]:", error);
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to load cloud history.") },
      { status: 500 }
    );
  }
}