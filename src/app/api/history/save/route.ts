import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { currentUser } from "@clerk/nextjs/server";
import { pusherServer } from "@/lib/pusher";
import { mongoErrorMessage } from "@/lib/mongoErrors";

/** Fields the client may update. Never accept collaborators / isShared / userId from body. */
function pickOwnedSessionFields(chatSession: Record<string, unknown>) {
  const out: Record<string, unknown> = {
    id: chatSession.id,
    title: typeof chatSession.title === "string" ? chatSession.title : "Untitled",
    timestamp:
      typeof chatSession.timestamp === "number" ? chatSession.timestamp : Date.now(),
  };

  if (Array.isArray(chatSession.messages)) out.messages = chatSession.messages;
  if (typeof chatSession.framework === "string") out.framework = chatSession.framework;
  if (
    chatSession.stackMode === "auto" ||
    chatSession.stackMode === "preset" ||
    chatSession.stackMode === "custom"
  ) {
    out.stackMode = chatSession.stackMode;
  }
  if (typeof chatSession.customStack === "string") {
    out.customStack = chatSession.customStack;
  }
  if (chatSession.files && typeof chatSession.files === "object") out.files = chatSession.files;
  if (typeof chatSession.isPinned === "boolean") out.isPinned = chatSession.isPinned;
  if (typeof chatSession.isDeleted === "boolean") out.isDeleted = chatSession.isDeleted;

  return out;
}

export async function POST(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const userEmail = user.emailAddresses[0]?.emailAddress?.toLowerCase() || "";

    const chatSession = await req.json();
    if (!chatSession || !chatSession.id || typeof chatSession.id !== "string") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    await connectToDB();

    const safeFields = pickOwnedSessionFields(chatSession);

    const updatedSession = await ChatHistory.findOneAndUpdate(
      { userId: user.id, id: chatSession.id },
      {
        $set: {
          ...safeFields,
          userId: user.id,
          userEmail,
        },
        $setOnInsert: {
          collaborators: [],
          isShared: false,
        },
      },
      { returnDocument: "after", upsert: true }
    ).lean();

    if (updatedSession) {
      await pusherServer.trigger(`project-${chatSession.id}`, "update", {
        id: chatSession.id,
        refresh: true,
      });
    }

    return NextResponse.json({ success: true, session: updatedSession });
  } catch (error: unknown) {
    console.error("[CLOUD SYNC ERROR]:", error);
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to save project to cloud.") },
      { status: 500 }
    );
  }
}
