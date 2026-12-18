import { NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { pusherServer } from "@/lib/pusher";

/**
 * Phase 10 — auth endpoint for private/presence channels (optional presence rooms).
 * Client: authEndpoint: "/api/pusher/auth"
 */
export async function POST(req: Request) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.text();
    const params = new URLSearchParams(body);
    const socketId = params.get("socket_id");
    const channel = params.get("channel_name");
    if (!socketId || !channel) {
      return NextResponse.json({ error: "Missing socket_id or channel_name" }, { status: 400 });
    }

    const email =
      user.emailAddresses[0]?.emailAddress?.toLowerCase() || user.id;

    if (channel.startsWith("presence-")) {
      const auth = pusherServer.authorizeChannel(socketId, channel, {
        user_id: user.id,
        user_info: { email },
      });
      return NextResponse.json(auth);
    }

    if (channel.startsWith("private-")) {
      const auth = pusherServer.authorizeChannel(socketId, channel);
      return NextResponse.json(auth);
    }

    return NextResponse.json({ error: "Unsupported channel" }, { status: 403 });
  } catch (e: unknown) {
    console.error("[pusher auth]", e);
    return NextResponse.json({ error: "Auth failed" }, { status: 500 });
  }
}
