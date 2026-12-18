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
import {
  normalizeCheckpoints,
  normalizeProjectPrefs,
} from "@/lib/projectMemory";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { scanProjectSecrets } from "@/lib/secretScan";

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
  // Phase 13 — whitelist + normalize; never accept userId / collaborators / isShared here
  if (chatSession.prefs !== undefined) {
    out.prefs = normalizeProjectPrefs(chatSession.prefs);
  }
  if (chatSession.checkpoints !== undefined) {
    out.checkpoints = normalizeCheckpoints(chatSession.checkpoints);
  }

  return out;
}

export async function POST(req: Request) {
  try {
    const rl = rateLimit(`history-save:${clientKeyFromRequest(req)}`, 40, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many saves. Try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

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

      // Shared projects cannot gain secret-looking files via later saves
      const willStayShared =
        (existing as { isShared?: boolean }).isShared === true &&
        safeFields.isShared !== false;
      if (willStayShared && safeFields.files) {
        const findings = scanProjectSecrets(
          safeFields.files as Record<string, string>
        );
        if (findings.length > 0) {
          return NextResponse.json(
            {
              error:
                "Cannot save secrets into a shared project. Unshare first or remove sensitive files.",
              code: "SECRET_SCAN_BLOCKED",
              findings: findings.slice(0, 10),
            },
            { status: 403 }
          );
        }
      }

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
