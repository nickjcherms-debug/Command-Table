import { OFFICIAL_MULTIPLAYER_SERVER_URL } from "../../../config/multiplayerServer";
import { memberSocketProtocols } from "../../../services/members/session";

/** Must match lobby-worker/src/quick-match.ts. */
const SUBPROTOCOL = "commandtable-quick-match";

export interface QuickMatch {
  role: "host" | "guest";
  code: string;
}

const quickMatchUrl = (queue: string) => {
  const url = new URL(OFFICIAL_MULTIPLAYER_SERVER_URL);
  url.pathname = "/quick-match";
  url.search = new URLSearchParams({ queue }).toString();
  return url.toString();
};

/**
 * Waits in the lobby Worker's queue for this game's table protocol until
 * another member is looking too. Resolves with this side's role and the room
 * code both will use; rejects if the socket closes first or `signal` aborts.
 */
export function findOpponent(queue: string, signal: AbortSignal, makeSocket = (url: string, protocols: string[]) => new WebSocket(url, protocols)): Promise<QuickMatch> {
  return new Promise((resolve, reject) => {
    const socket = makeSocket(quickMatchUrl(queue), memberSocketProtocols(SUBPROTOCOL));
    let settled = false;
    const abort = () => {
      settled = true;
      socket.close();
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    socket.addEventListener("message", (event) => {
      let message: unknown;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const m = message as Partial<QuickMatch> & { t?: string };
      if (m.t === "matched" && (m.role === "host" || m.role === "guest") && typeof m.code === "string" && /^[A-Z0-9]{5}$/.test(m.code)) {
        settled = true;
        signal.removeEventListener("abort", abort);
        resolve({ role: m.role, code: m.code });
      }
    });
    socket.addEventListener("close", () => {
      if (settled) return;
      signal.removeEventListener("abort", abort);
      reject(new Error("The matchmaking service closed the connection"));
    });
  });
}
