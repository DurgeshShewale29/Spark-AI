import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { currentUser } from "@clerk/nextjs/server";
import { mongoErrorMessage } from "@/lib/mongoErrors";

export async function GET() {
  try {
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