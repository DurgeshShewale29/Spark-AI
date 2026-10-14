import { NextResponse } from "next/server";
import { pusherServer } from "@/lib/pusher";
import { currentUser } from "@clerk/nextjs/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const rl = rateLimit(`typing:${clientKeyFromRequest(req)}`, 60, 60_000);
    if (!rl.ok) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429 });
    }

    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, mode } = await req.json();
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Project id required" }, { status: 400 });
    }

    const userEmail = user.emailAddresses[0]?.emailAddress?.toLowerCase() || "";
    await connectToDB();
    const project = await ChatHistory.findOne({
      id,
      $or: [{ userId: user.id }, { "collaborators.email": userEmail }, { isShared: true }],
    }).select("id");

    if (!project) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await pusherServer.trigger(`project-${id}`, "typing", {
      isTyping: true,
      mode: mode || "chat",
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Pusher Trigger Error:", error);
    return NextResponse.json({ error: "Failed to broadcast typing status" }, { status: 500 });
  }
}
