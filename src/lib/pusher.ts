import PusherServer from "pusher";
import PusherClient from "pusher-js";

// Backend Trigger
export const pusherServer = new PusherServer({
  appId: process.env.PUSHER_APP_ID!,
  key: process.env.NEXT_PUBLIC_PUSHER_KEY!,
  secret: process.env.PUSHER_SECRET!,
  cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
  useTLS: true,
});

/** Phase 10 — singleton browser client with reconnect-friendly defaults. */
let browserClient: PusherClient | null = null;

export const getPusherClient = () => {
  if (typeof window === "undefined") {
    return new PusherClient(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
      cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
    });
  }
  if (!browserClient) {
    browserClient = new PusherClient(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
      cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
      enabledTransports: ["ws", "wss"],
      activityTimeout: 30000,
      pongTimeout: 15000,
      // Phase 10 — enables private-/presence- channels when subscribed
      authEndpoint: "/api/pusher/auth",
    });
  }
  return browserClient;
};

/** Subscribe to optional presence room for a project (who’s online). */
export function subscribeProjectPresence(
  projectId: string,
  onMembers?: (count: number) => void
) {
  const client = getPusherClient();
  const channelName = `presence-project-${projectId}`;
  const ch = client.subscribe(channelName);
  const emitCount = () => {
    try {
      // pusher-js presence channel members
      const members = (ch as unknown as { members?: { count: number } }).members;
      onMembers?.(members?.count ?? 0);
    } catch {
      onMembers?.(0);
    }
  };
  ch.bind("pusher:subscription_succeeded", emitCount);
  ch.bind("pusher:member_added", emitCount);
  ch.bind("pusher:member_removed", emitCount);
  return () => {
    try {
      ch.unbind_all();
      client.unsubscribe(channelName);
    } catch {
      /* ignore */
    }
  };
}
