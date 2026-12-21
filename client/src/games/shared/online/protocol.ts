// Online play over a peer-to-peer room (network/connection.ts hostRoom/joinRoom),
// shared by the games whose engines run in a worker with per-seat views
// (Flesh and Blood, Gundam, Star Wars: Unlimited). The host's browser runs the
// engine and is the only authority; the guest sends its setup and its actions
// and gets back only its own seat's view and the cards that view shows.
// Messages are JSON, gzip-compressed.

export type GuestMessage<Setup = unknown, Action = unknown> =
  | { t: "hello"; protocol: string; name: string; setup: Setup }
  | { t: "act"; action: Action }
  | { t: "concede" };

export type HostMessage<View = unknown, Card = unknown> =
  | { t: "welcome"; protocol: string; hostName: string }
  | { t: "state"; view: View | null; cards: Record<string, Card>; rejection: string | null }
  | { t: "refused"; reason: "protocol" | "setup" | "full" };

/**
 * Trust boundary on the host: anything a guest sends is checked before the
 * engine sees it. The game supplies the checks for its own setup and actions.
 */
export function parseGuestMessage<Setup, Action>(
  value: unknown,
  parseSetup: (value: unknown) => Setup | null,
  parseAction: (value: unknown) => Action | null,
): GuestMessage<Setup, Action> | null {
  if (value === null || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  if (message.t === "hello") {
    if (typeof message.protocol !== "string" || typeof message.name !== "string") return null;
    const setup = parseSetup(message.setup);
    return setup === null ? null : { t: "hello", protocol: message.protocol, name: message.name.slice(0, 40), setup };
  }
  if (message.t === "act") {
    const action = parseAction(message.action);
    return action === null ? null : { t: "act", action };
  }
  return message.t === "concede" ? { t: "concede" } : null;
}

export function parseHostMessage<View, Card>(value: unknown): HostMessage<View, Card> | null {
  if (value === null || typeof value !== "object") return null;
  const t = (value as { t?: unknown }).t;
  return t === "welcome" || t === "state" || t === "refused" ? (value as HostMessage<View, Card>) : null;
}

/** The cards a guest may be sent: only those its own view shows. */
export function visibleCards<Card>(ids: Iterable<string>, cards: Record<string, Card>): Record<string, Card> {
  const out: Record<string, Card> = {};
  for (const id of ids) if (cards[id] !== undefined) out[id] = cards[id];
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(bytes).body!.pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeMessage(message: GuestMessage | HostMessage): Promise<Uint8Array> {
  return pipe(new TextEncoder().encode(JSON.stringify(message)), new CompressionStream("gzip"));
}

/** Decodes a frame from the data channel; null for anything that isn't one of ours. */
export async function decodeMessage(data: unknown): Promise<unknown> {
  const bytes = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip"))));
  } catch {
    return null;
  }
}
