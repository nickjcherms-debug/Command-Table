// Quick match: pairs two people looking for a random opponent in the same game.
//
// One Durable Object per game protocol (e.g. "swu-1"), so only clients that
// speak the same table protocol meet. The first to arrive waits; the second
// is paired with them. Both get the same fresh room code: one hosts the
// peer-to-peer room under it, the other joins it, exactly as a private room.
// The DO never sees the game; it only introduces two members.

/** The subprotocol a quick-match socket must offer (the token rides as a second one). */
export const QUICK_MATCH_SUBPROTOCOL = "commandtable-quick-match";

/** A table protocol id such as "swu-1": the queue a seeker joins. */
export const QUEUE_ID = /^[a-z][a-z0-9]{1,15}-[0-9]{1,3}$/;

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // matches the client's room codes
const CODE_LENGTH = 5;

export type QuickMatchMessage =
  | { t: "queued" }
  | { t: "matched"; role: "host" | "guest"; code: string };

export function roomCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}

/** The pairing rule, apart from sockets: at most one seeker waits per queue. */
export class QuickMatchQueue<Peer> {
  private waiting: Peer | null = null;

  constructor(private readonly isOpen: (peer: Peer) => boolean) {}

  /** Adds a seeker; returns the waiting peer it is paired with, if any. */
  join(peer: Peer): Peer | null {
    const other = this.waiting;
    if (other !== null && other !== peer && this.isOpen(other)) {
      this.waiting = null;
      return other;
    }
    this.waiting = peer;
    return null;
  }

  leave(peer: Peer): void {
    if (this.waiting === peer) this.waiting = null;
  }
}

export class QuickMatchDO implements DurableObject {
  private readonly queue = new QuickMatchQueue<WebSocket>((socket) => socket.readyState === WebSocket.READY_STATE_OPEN);

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("expected a WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    const send = (socket: WebSocket, message: QuickMatchMessage) => socket.send(JSON.stringify(message));
    const other = this.queue.join(server);
    if (other) {
      const code = roomCode();
      send(other, { t: "matched", role: "host", code });
      send(server, { t: "matched", role: "guest", code });
      other.close(1000, "matched");
      server.close(1000, "matched");
    } else {
      send(server, { t: "queued" });
      server.addEventListener("close", () => this.queue.leave(server));
      server.addEventListener("error", () => this.queue.leave(server));
    }
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": QUICK_MATCH_SUBPROTOCOL },
    });
  }
}
