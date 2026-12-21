import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { hostRoom, joinRoom, parseRoomCode, type HostResult } from "../../../network/connection";
import { findOpponent } from "./quickMatch";
import type { TransportConnection } from "../../../network/transport";
import {
  decodeMessage,
  encodeMessage,
  parseGuestMessage,
  parseHostMessage,
  visibleCards,
  type GuestMessage,
  type HostMessage,
} from "./protocol";

/** The host plays the first seat and the guest the second, in every game. */
export const HOST_SEAT = "player_one";
export const GUEST_SEAT = "player_two";
type Seat = typeof HOST_SEAT | typeof GUEST_SEAT;

/** What a game hands the room: its engine, its checks, and its table. */
export interface OnlineGame<View, Action, Setup, Card> {
  /** Bumped when the messages change shape, so mismatched builds refuse each other. */
  protocol: string;
  /** This player's own setup (a deck, a leader), sent to the host on join. */
  setup: Setup;
  parseSetup(value: unknown): Setup | null;
  parseAction(value: unknown): Action | null;
  /** Host: starts a match with both seats human. Throws if the guest's setup can't be played. */
  start(host: { name: string; setup: Setup }, guest: { name: string; setup: Setup }): Promise<void>;
  view(seat: Seat): View | undefined;
  cards: Record<string, Card>;
  /** Card ids a seat's view shows; the guest is sent only these. */
  visibleCardIds(view: View): Iterable<string>;
  rejection: string | null;
  act(seat: Seat, action: Action): void;
  concede(seat: Seat): void;
  leave(): Promise<void>;
  renderTable(props: {
    view: View;
    cards: Record<string, Card>;
    names: Record<Seat, string>;
    rejection: string | null;
    onAct: (action: Action) => void;
    onConcede: () => void;
  }): ReactNode;
}

type Phase =
  | { kind: "choose" }
  | { kind: "seeking" }
  | { kind: "hosting"; roomCode: string; guestName: string | null; guestConnected: boolean; started: boolean }
  | { kind: "joining"; roomCode: string; reconnecting: boolean }
  | { kind: "guest"; roomCode: string; hostName: string; connected: boolean };

const RECONNECT_TRIES = 5;
const RECONNECT_DELAY_MS = 3000;
/** A matched guest waits this long for the host to open the room before dialing. */
const QUICK_JOIN_DELAY_MS = 1500;

async function send(conn: TransportConnection | null, message: GuestMessage | HostMessage): Promise<void> {
  if (!conn?.open) return;
  conn.send(await encodeMessage(message));
}

/**
 * Online 1v1 over a peer-to-peer room, for any game that runs its engine in a
 * worker with per-seat views. The host's browser runs the engine (first seat)
 * and is the single authority; the guest (second seat) sends its setup and its
 * actions and gets back only its own seat's view and the cards that view
 * shows. A guest that drops can rejoin the same room code and carry on.
 */
export function OnlineRoom<View, Action, Setup, Card>({
  game,
  name,
  onExit,
  className = "",
}: {
  game: OnlineGame<View, Action, Setup, Card>;
  name: string;
  onExit: () => void;
  /** Colors for the room panel, to match the game's page. */
  className?: string;
}) {
  const { t } = useTranslation("online");
  const [phase, setPhase] = useState<Phase>({ kind: "choose" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [remote, setRemote] = useState<Extract<HostMessage<View, Card>, { t: "state" }> | null>(null);
  const [remoteCards, setRemoteCards] = useState<Record<string, Card>>({});

  const gameRef = useRef(game);
  gameRef.current = game;
  const hostRef = useRef<HostResult | null>(null);
  const guestConnRef = useRef<TransportConnection | null>(null); // host: the guest's connection
  const hostConnRef = useRef<TransportConnection | null>(null); // guest: the connection to the host
  const destroyGuestPeerRef = useRef<(() => void) | null>(null);
  const leavingRef = useRef(false);
  const guestRef = useRef<{ name: string; setup: Setup } | null>(null);
  const startedRef = useRef(false);
  // The engine reports one rejection at a time; it goes to whoever acted last.
  const lastActorRef = useRef<Seat>(HOST_SEAT);

  // ── Host ──────────────────────────────────────────────────────────────────
  const startAsHost = useCallback(
    async (guest: { name: string; setup: Setup }) => {
      await gameRef.current.start({ name, setup: gameRef.current.setup }, guest);
      startedRef.current = true;
      setPhase((current) => (current.kind === "hosting" ? { ...current, started: true } : current));
    },
    [name],
  );

  const host = async (preferredRoomCode?: string) => {
    setError(null);
    leavingRef.current = false;
    try {
      const room = await hostRoom(undefined, preferredRoomCode ? { preferredRoomCode } : {});
      hostRef.current = room;
      setPhase({ kind: "hosting", roomCode: room.roomCode, guestName: null, guestConnected: false, started: false });
      room.onGuestConnected((conn) => {
        conn.on("data", (raw) => {
          void decodeMessage(raw).then(async (decoded) => {
            const message = parseGuestMessage(decoded, gameRef.current.parseSetup, gameRef.current.parseAction);
            if (!message) return;
            if (message.t === "hello") {
              if (message.protocol !== gameRef.current.protocol) return send(conn, { t: "refused", reason: "protocol" });
              // One opponent per room. The same person reconnecting takes over their seat.
              const current = guestConnRef.current;
              if (guestRef.current !== null && message.name !== guestRef.current.name && current?.open) {
                await send(conn, { t: "refused", reason: "full" });
                conn.close();
                return;
              }
              if (current && current !== conn) current.close();
              guestConnRef.current = conn;
              setPhase((p) => (p.kind === "hosting" ? { ...p, guestName: message.name, guestConnected: true } : p));
              await send(conn, { t: "welcome", protocol: gameRef.current.protocol, hostName: name });
              if (!startedRef.current) {
                guestRef.current = { name: message.name, setup: message.setup };
                try {
                  await startAsHost(guestRef.current);
                } catch {
                  await send(conn, { t: "refused", reason: "setup" });
                }
              }
              return;
            }
            // Actions only from the seated guest, only for the guest's seat.
            if (conn !== guestConnRef.current || !startedRef.current) return;
            lastActorRef.current = GUEST_SEAT;
            if (message.t === "act") gameRef.current.act(GUEST_SEAT, message.action);
            else gameRef.current.concede(GUEST_SEAT);
          });
        });
        conn.on("close", () => {
          if (conn !== guestConnRef.current) return;
          setPhase((p) => (p.kind === "hosting" ? { ...p, guestConnected: false } : p));
        });
      });
    } catch (reason) {
      setError(t("hostFailed", { message: reason instanceof Error ? reason.message : String(reason) }));
      setPhase({ kind: "choose" });
    }
  };

  // Every engine update goes to the guest, filtered to what its seat may see.
  const guestView = phase.kind === "hosting" && phase.started ? game.view(GUEST_SEAT) : undefined;
  const { cards: hostCards, rejection: hostRejection } = game;
  useEffect(() => {
    if (!guestView) return;
    const cards = visibleCards(gameRef.current.visibleCardIds(guestView), hostCards);
    const rejection = lastActorRef.current === GUEST_SEAT ? hostRejection : null;
    void send(guestConnRef.current, { t: "state", view: guestView, cards, rejection });
  }, [guestView, hostCards, hostRejection, phase]);

  // ── Guest ─────────────────────────────────────────────────────────────────
  const connectAsGuest = useCallback(
    async (roomCode: string, reconnecting: boolean): Promise<boolean> => {
      setPhase({ kind: "joining", roomCode, reconnecting });
      try {
        const joined = await joinRoom(roomCode);
        destroyGuestPeerRef.current?.();
        destroyGuestPeerRef.current = joined.destroyPeer;
        const conn = joined.conn;
        hostConnRef.current = conn;
        conn.on("data", (raw) => {
          void decodeMessage(raw).then((decoded) => {
            const message = parseHostMessage<View, Card>(decoded);
            if (!message) return;
            if (message.t === "welcome") setPhase({ kind: "guest", roomCode, hostName: message.hostName, connected: true });
            else if (message.t === "refused") setError(t(`refused.${message.reason}`));
            else {
              setRemote(message);
              setRemoteCards((known) => ({ ...known, ...message.cards }));
            }
          });
        });
        conn.on("close", () => {
          if (conn !== hostConnRef.current || leavingRef.current) return;
          setPhase((p) => (p.kind === "guest" ? { ...p, connected: false } : p));
          void reconnect(roomCode);
        });
        await send(conn, { t: "hello", protocol: gameRef.current.protocol, name, setup: gameRef.current.setup });
        return true;
      } catch {
        return false;
      }
    },
    // reconnect is defined below and only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, t],
  );

  const reconnect = async (roomCode: string) => {
    for (let attempt = 0; attempt < RECONNECT_TRIES && !leavingRef.current; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, RECONNECT_DELAY_MS));
      if (await connectAsGuest(roomCode, true)) return;
    }
    if (!leavingRef.current) setError(t("lostHost"));
  };

  const join = async () => {
    const roomCode = parseRoomCode(code);
    if (!roomCode) {
      setError(t("badCode"));
      return;
    }
    setError(null);
    leavingRef.current = false;
    if (!(await connectAsGuest(roomCode, false))) {
      setError(t("joinFailed"));
      setPhase({ kind: "choose" });
    }
  };

  // ── Quick match ───────────────────────────────────────────────────────────
  const seekRef = useRef<AbortController | null>(null);
  const quickMatch = async () => {
    setError(null);
    leavingRef.current = false;
    const seek = new AbortController();
    seekRef.current = seek;
    setPhase({ kind: "seeking" });
    try {
      const match = await findOpponent(gameRef.current.protocol, seek.signal);
      if (match.role === "host") return void (await host(match.code));
      // The host is opening the room under the same code; give it a moment, then dial.
      for (let attempt = 0; attempt < RECONNECT_TRIES && !leavingRef.current; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? QUICK_JOIN_DELAY_MS : RECONNECT_DELAY_MS));
        if (await connectAsGuest(match.code, false)) return;
      }
      if (!leavingRef.current) throw new Error("join");
    } catch {
      if (seek.signal.aborted || leavingRef.current) return;
      setError(t("quickFailed"));
      setPhase({ kind: "choose" });
    } finally {
      if (seekRef.current === seek) seekRef.current = null;
    }
  };

  // ── Leaving ───────────────────────────────────────────────────────────────
  const leave = useCallback(() => {
    leavingRef.current = true;
    seekRef.current?.abort();
    guestConnRef.current?.close();
    hostRef.current?.destroy();
    hostConnRef.current?.close();
    destroyGuestPeerRef.current?.();
    hostRef.current = null;
    guestConnRef.current = null;
    hostConnRef.current = null;
    destroyGuestPeerRef.current = null;
    startedRef.current = false;
    guestRef.current = null;
    if (phase.kind === "hosting") void gameRef.current.leave();
    onExit();
  }, [onExit, phase.kind]);

  useEffect(
    () => () => {
      leavingRef.current = true;
      seekRef.current?.abort();
      hostRef.current?.destroy();
      destroyGuestPeerRef.current?.();
    },
    [],
  );

  // ── Screens ───────────────────────────────────────────────────────────────
  const hostView = phase.kind === "hosting" && phase.started ? game.view(HOST_SEAT) : undefined;
  const banner = (text: string) => (
    <p role="status" className="bg-amber-950/80 px-4 py-2 text-center text-sm text-amber-100">{text}</p>
  );
  const exitButton = (
    <div className="mx-auto flex max-w-[1500px] justify-end px-4 pt-2">
      <button type="button" onClick={leave} className="min-h-10 rounded border border-current/40 px-3 text-sm opacity-80 hover:opacity-100">{t("leave")}</button>
    </div>
  );

  if (phase.kind === "hosting" && hostView) {
    return (
      <>
        {!phase.guestConnected && banner(t("guestDisconnected", { name: phase.guestName }))}
        {exitButton}
        {game.renderTable({
          view: hostView,
          cards: game.cards,
          names: { [HOST_SEAT]: name, [GUEST_SEAT]: phase.guestName ?? t("opponent") } as Record<Seat, string>,
          rejection: lastActorRef.current === HOST_SEAT ? game.rejection : null,
          onAct: (action) => {
            lastActorRef.current = HOST_SEAT;
            game.act(HOST_SEAT, action);
          },
          onConcede: () => {
            lastActorRef.current = HOST_SEAT;
            game.concede(HOST_SEAT);
          },
        })}
      </>
    );
  }

  if (phase.kind === "guest" && remote?.view) {
    const hostConn = hostConnRef.current;
    return (
      <>
        {!phase.connected && banner(t("reconnecting"))}
        {exitButton}
        {game.renderTable({
          view: remote.view,
          cards: remoteCards,
          names: { [HOST_SEAT]: phase.hostName, [GUEST_SEAT]: name } as Record<Seat, string>,
          rejection: remote.rejection,
          onAct: (action) => void send(hostConn, { t: "act", action }),
          onConcede: () => void send(hostConn, { t: "concede" }),
        })}
      </>
    );
  }

  return (
    <section aria-labelledby="online-room-h" className={`mx-auto mt-4 flex w-full max-w-2xl flex-col gap-3 rounded border p-4 ${className}`}>
      <h3 id="online-room-h" className="font-bold">{t("title")}</h3>
      {phase.kind === "choose" && (
        <>
          <button type="button" onClick={() => void quickMatch()} className="min-h-12 rounded border-2 border-current bg-current/10 font-bold">
            {t("quickMatch")}
          </button>
          <button type="button" onClick={() => void host()} className="min-h-12 rounded border-2 border-current font-bold">
            {t("host")}
          </button>
          <div className="flex gap-2">
            <input
              aria-label={t("codeLabel")}
              placeholder={t("codePlaceholder")}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="min-h-11 min-w-0 flex-1 rounded border border-current/50 bg-black/30 px-3 uppercase tracking-[0.3em]"
            />
            <button type="button" onClick={() => void join()} className="min-h-11 rounded border border-current px-4">{t("join")}</button>
          </div>
        </>
      )}
      {phase.kind === "hosting" && (
        <div role="status" className="flex flex-col items-center gap-2 text-center">
          <p className="text-sm opacity-80">{t("shareCode")}</p>
          <p className="font-mono text-4xl tracking-[0.3em]">{phase.roomCode}</p>
          <p className="text-sm">{phase.guestName ? t("starting", { name: phase.guestName }) : t("waiting")}</p>
        </div>
      )}
      {phase.kind === "seeking" && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-current motion-safe:animate-ping" />
          {t("seeking")}
        </p>
      )}
      {phase.kind === "joining" && <p role="status" className="text-sm">{phase.reconnecting ? t("reconnecting") : t("joining", { code: phase.roomCode })}</p>}
      {phase.kind === "guest" && !remote?.view && <p role="status" className="text-sm">{t("starting", { name })}</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <button type="button" onClick={leave} className="min-h-10 self-start rounded border border-current/50 px-3 text-sm">{t(phase.kind === "choose" ? "back" : "cancel")}</button>
    </section>
  );
}
