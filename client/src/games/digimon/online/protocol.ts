// Online Digimon over a peer-to-peer room (network/connection.ts hostRoom/joinRoom).
// The host's browser runs the engine and is the only authority; the guest sends
// intents and receives its own seat's view. Messages are JSON, gzip-compressed.
import type { CardInfo, DecisionRequest, Decklist, EngineEvent, Intent, SeatView } from "../engine/types";
import { indexVisibleCards } from "../table/visibleCards";
import type { DigimonMatchState } from "../useDigimonMatch";

/** The guest always plays seat 1; the host plays seat 0. */
export const GUEST_SEAT = 1 as const;
export const HOST_SEAT = 0 as const;
export const PROTOCOL = "digimon-1";

export type GuestMessage =
  | { t: "hello"; protocol: string; name: string; deck: Decklist }
  | { t: "intent"; intent: Intent };

export type HostMessage =
  | { t: "welcome"; protocol: string; hostName: string }
  | {
      t: "state";
      view: SeatView | null;
      decision: DecisionRequest | null;
      /** Card text and images, only for cards the guest's seat can see. */
      cards: Record<string, CardInfo>;
      log: EngineEvent[];
      rejection: { reason: string } | null;
      /** The host's id for this match, so both sides record the same one in their history. */
      matchId: string | null;
    }
  | { t: "refused"; reason: "protocol" | "deck" | "full" };

/** What the guest may see of the host's match: its own view, decision and the cards in them. */
export function guestState(
  match: DigimonMatchState | null,
  cards: Record<string, CardInfo>,
  matchId: string | null = null,
): Extract<HostMessage, { t: "state" }> {
  const view = match?.views[GUEST_SEAT] ?? null;
  const decision = match?.decisions[GUEST_SEAT] ?? null;
  const visible: Record<string, CardInfo> = {};
  if (view) {
    for (const card of indexVisibleCards(view, decision ?? undefined).values()) {
      const info = card.cardId ? cards[card.cardId] : undefined;
      if (card.cardId && info) visible[card.cardId] = info;
    }
  }
  const rejection = match?.lastRejection?.seat === GUEST_SEAT ? { reason: match.lastRejection.reason } : null;
  return { t: "state", view, decision, cards: visible, log: match?.log ?? [], rejection, matchId };
}

const MAX_DECK = 60;
const isIdList = (value: unknown, max: number): value is string[] =>
  Array.isArray(value) && value.length <= max && value.every((id) => typeof id === "string" && id.length <= 32);

/** Trust boundary on the host: anything a guest sends is checked before the engine sees it. */
export function parseGuestMessage(value: unknown): GuestMessage | null {
  if (value === null || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  if (message.t === "hello") {
    const deck = message.deck as Record<string, unknown> | undefined;
    if (typeof message.protocol !== "string" || typeof message.name !== "string" || !deck) return null;
    if (!isIdList(deck.mainDeck, MAX_DECK) || !isIdList(deck.eggDeck, MAX_DECK)) return null;
    return { t: "hello", protocol: message.protocol, name: message.name.slice(0, 40), deck: { mainDeck: deck.mainDeck, eggDeck: deck.eggDeck } };
  }
  if (message.t === "intent" && message.intent !== null && typeof message.intent === "object" && typeof (message.intent as { type?: unknown }).type === "string") {
    return { t: "intent", intent: message.intent as Intent };
  }
  return null;
}

export function parseHostMessage(value: unknown): HostMessage | null {
  if (value === null || typeof value !== "object") return null;
  const t = (value as { t?: unknown }).t;
  return t === "welcome" || t === "state" || t === "refused" ? (value as HostMessage) : null;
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
