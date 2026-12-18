import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import ChatHistory from "@/models/ChatHistory";
import { currentUser } from "@clerk/nextjs/server";
import { pusherServer } from "@/lib/pusher";
import { mongoErrorMessage } from "@/lib/mongoErrors";
import {
  nextRevision,
  normalizeRevision,
  revisionMatchFilter,
} from "@/lib/historyRevision";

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
    const expectedRevision =
      typeof chatSession.revision === "number" ? chatSession.revision : undefined;

    // Owner or collaborator editor may save
    const existing = await ChatHistory.findOne({
      id: chatSession.id,
      $or: [
        { userId: user.id },
        { collaborators: { $elemMatch: { email: userEmail, role: "editor" } } },
      ],
    }).lean();

    if (existing) {
      const currentRev = normalizeRevision(
        (existing as { revision?: number }).revision
      );

      if (
        expectedRevision !== undefined &&
        expectedRevision !== currentRev
      ) {
        return NextResponse.json(
          {
            error: "Conflict: project was updated elsewhere. Reload to continue.",
            code: "REVISION_CONFLICT",
            session: existing,
            revision: currentRev,
          },
          { status: 409 }
        );
      }

      const nextRev = nextRevision(currentRev);
      const revFilter = revisionMatchFilter(currentRev);

      const updatedSession = await ChatHistory.findOneAndUpdate(
        { _id: (existing as { _id: unknown })._id, ...revFilter },
        {
          $set: {
            ...safeFields,
            revision: nextRev,
            // Keep original owner; do not steal ownership from editor saves
            userId: (existing as { userId: string }).userId,
            userEmail: (existing as { userEmail?: string }).userEmail || userEmail,
          },
        },
        { returnDocument: "after" }
      ).lean();

      if (!updatedSession) {
        return NextResponse.json(
          {
            error: "Conflict: concurrent save. Reload and try again.",
            code: "REVISION_CONFLICT",
          },
          { status: 409 }
        );
      }

      try {
        await pusherServer.trigger(`project-${chatSession.id}`, "update", {
          id: chatSession.id,
          refresh: true,
          revision: nextRev,
        });
      } catch {
        /* realtime optional */
      }

      return NextResponse.json({
        success: true,
        session: updatedSession,
        revision: nextRev,
      });
    }

    // New project — only the signed-in user becomes owner
    const updatedSession = await ChatHistory.findOneAndUpdate(
      { userId: user.id, id: chatSession.id },
      {
        $set: {
          ...safeFields,
          userId: user.id,
          userEmail,
          revision: 1,
        },
        $setOnInsert: {
          collaborators: [],
          isShared: false,
        },
      },
      { returnDocument: "after", upsert: true }
    ).lean();

    if (updatedSession) {
      try {
        await pusherServer.trigger(`project-${chatSession.id}`, "update", {
          id: chatSession.id,
          refresh: true,
          revision: 1,
        });
      } catch {
        /* realtime optional */
      }
    }

    return NextResponse.json({
      success: true,
      session: updatedSession,
      revision: 1,
    });
  } catch (error: unknown) {
    console.error("[CLOUD SYNC ERROR]:", error);
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to save project to cloud.") },
      { status: 500 }
    );
  }
}
