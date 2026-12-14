import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { hostRoom, joinRoom, parseRoomCode, type HostResult } from "../../../network/connection";
import type { TransportConnection } from "../../../network/transport";
import type { Decklist, Intent } from "../engine/types";
import { DigimonTable } from "../table/DigimonTable";
import type { useDigimonMatch } from "../useDigimonMatch";
import {
  decodeMessage,
  encodeMessage,
  GUEST_SEAT,
  guestState,
  HOST_SEAT,
  parseGuestMessage,
  parseHostMessage,
  PROTOCOL,
  type GuestMessage,
  type HostMessage,
} from "./protocol";

type Engine = ReturnType<typeof useDigimonMatch>;
type GuestState = Extract<HostMessage, { t: "state" }>;
type Phase =
  | { kind: "choose" }
  | { kind: "hosting"; roomCode: string; guestName: string | null; guestConnected: boolean; started: boolean }
  | { kind: "joining"; roomCode: string; reconnecting: boolean }
  | { kind: "guest"; roomCode: string; hostName: string; connected: boolean };

const RECONNECT_TRIES = 5;
const RECONNECT_DELAY_MS = 3000;

async function send(conn: TransportConnection | null, message: GuestMessage | HostMessage): Promise<void> {
  if (!conn?.open) return;
  conn.send(await encodeMessage(message));
}

interface Props {
  engine: Engine;
  /** This player's name and chosen deck. */
  name: string;
  deck: Decklist;
  onExit: () => void;
}

/**
 * Online 1v1 over a peer-to-peer room. The host's browser runs the engine
 * (seat 0) and is the single authority; the guest (seat 1) sends intents and
 * gets back only its own seat's view and the cards that view shows. A guest
 * that drops can rejoin the same room code and carry on.
 */
export function DigimonOnline({ engine, name, deck, onExit }: Props) {
  const { t } = useTranslation("digimon");
  const [phase, setPhase] = useState<Phase>({ kind: "choose" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [remote, setRemote] = useState<GuestState | null>(null);
  const [remoteCards, setRemoteCards] = useState<GuestState["cards"]>({});
  const [matchId, setMatchId] = useState<string | undefined>();

  const hostRef = useRef<HostResult | null>(null);
  const guestConnRef = useRef<TransportConnection | null>(null); // host: the guest's connection
  const hostConnRef = useRef<TransportConnection | null>(null); // guest: the connection to the host
  const destroyGuestPeerRef = useRef<(() => void) | null>(null);
  const leavingRef = useRef(false);
  const guestNameRef = useRef<string | null>(null);
  const startedRef = useRef(false);
  const guestDeckRef = useRef<Decklist | null>(null);

  // ── Host ──────────────────────────────────────────────────────────────────
  const startMatchAsHost = useCallback(
    async (guestName: string, guestDeck: Decklist) => {
      await engine.start([
        { kind: "human", name, deck },
        { kind: "human", name: guestName, deck: guestDeck },
      ]);
      startedRef.current = true;
      setMatchId(`digimon-${hostRef.current?.roomCode ?? "room"}-${Date.now()}`);
      setPhase((current) => (current.kind === "hosting" ? { ...current, started: true } : current));
    },
    [engine, name, deck],
  );

  const host = async () => {
    setError(null);
    leavingRef.current = false;
    try {
      const room = await hostRoom();
      hostRef.current = room;
      setPhase({ kind: "hosting", roomCode: room.roomCode, guestName: null, guestConnected: false, started: false });
      room.onGuestConnected((conn) => {
        conn.on("data", (raw) => {
          void decodeMessage(raw).then(async (decoded) => {
            const message = parseGuestMessage(decoded);
            if (!message) return;
            if (message.t === "hello") {
              if (message.protocol !== PROTOCOL) return send(conn, { t: "refused", reason: "protocol" });
              // One opponent per room. The same person reconnecting takes over their seat.
              const current = guestConnRef.current;
              if (guestNameRef.current !== null && message.name !== guestNameRef.current && current?.open) {
                await send(conn, { t: "refused", reason: "full" });
                conn.close();
                return;
              }
              if (current && current !== conn) current.close();
              guestConnRef.current = conn;
              guestNameRef.current = message.name;
              setPhase((p) => (p.kind === "hosting" ? { ...p, guestName: message.name, guestConnected: true } : p));
              await send(conn, { t: "welcome", protocol: PROTOCOL, hostName: name });
              if (!startedRef.current) {
                guestDeckRef.current = message.deck;
                try {
                  await startMatchAsHost(message.name, message.deck);
                } catch {
                  await send(conn, { t: "refused", reason: "deck" });
                }
              }
              return;
            }
            // Intents only from the seated guest, only for the guest's seat.
            if (conn === guestConnRef.current && startedRef.current) engine.submit(GUEST_SEAT, message.intent);
          });
        });
        conn.on("close", () => {
          if (conn !== guestConnRef.current) return;
          setPhase((p) => (p.kind === "hosting" ? { ...p, guestConnected: false } : p));
        });
      });
    } catch (reason) {
      setError(t("online.hostFailed", { message: reason instanceof Error ? reason.message : String(reason) }));
      setPhase({ kind: "choose" });
    }
  };

  // Every engine update goes to the guest, filtered to what its seat may see.
  useEffect(() => {
    if (phase.kind !== "hosting" || !startedRef.current) return;
    void send(guestConnRef.current, guestState(engine.match, engine.cards, matchId ?? null));
  }, [phase, engine.match, engine.cards, matchId]);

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
            const message = parseHostMessage(decoded);
            if (!message) return;
            if (message.t === "welcome") setPhase({ kind: "guest", roomCode, hostName: message.hostName, connected: true });
            else if (message.t === "refused") setError(t(`online.refused.${message.reason}`));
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
        await send(conn, { t: "hello", protocol: PROTOCOL, name, deck });
        return true;
      } catch {
        return false;
      }
    },
    // reconnect is defined below and only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, deck, t],
  );

  const reconnect = async (roomCode: string) => {
    for (let attempt = 0; attempt < RECONNECT_TRIES && !leavingRef.current; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, RECONNECT_DELAY_MS));
      if (await connectAsGuest(roomCode, true)) return;
    }
    if (!leavingRef.current) setError(t("online.lostHost"));
  };

  const join = async () => {
    const roomCode = parseRoomCode(code);
    if (!roomCode) {
      setError(t("online.badCode"));
      return;
    }
    setError(null);
    leavingRef.current = false;
    if (!(await connectAsGuest(roomCode, false))) {
      setError(t("online.joinFailed"));
      setPhase({ kind: "choose" });
    }
  };

  // ── Leaving ───────────────────────────────────────────────────────────────
  const leave = useCallback(() => {
    leavingRef.current = true;
    guestConnRef.current?.close();
    hostRef.current?.destroy();
    hostConnRef.current?.close();
    destroyGuestPeerRef.current?.();
    hostRef.current = null;
    guestConnRef.current = null;
    hostConnRef.current = null;
    destroyGuestPeerRef.current = null;
    startedRef.current = false;
    guestNameRef.current = null;
    if (phase.kind === "hosting") void engine.leave();
    onExit();
  }, [engine, onExit, phase.kind]);

  useEffect(
    () => () => {
      leavingRef.current = true;
      hostRef.current?.destroy();
      destroyGuestPeerRef.current?.();
    },
    [],
  );

  // ── Screens ───────────────────────────────────────────────────────────────
  const hostView = engine.match?.views[HOST_SEAT];
  if (phase.kind === "hosting" && phase.started && hostView) {
    return (
      <>
        {!phase.guestConnected && <p role="status" className="bg-[#1d1806] px-4 py-2 text-center text-sm text-[#ffe9a6]">{t("online.guestDisconnected", { name: phase.guestName })}</p>}
        <DigimonTable
          view={hostView}
          seat={HOST_SEAT}
          decision={engine.match?.decisions[HOST_SEAT]}
          cards={engine.cards}
          names={[name, phase.guestName ?? t("setup.playerTwo")]}
          log={engine.match?.log ?? []}
          rejection={engine.match?.lastRejection?.seat === HOST_SEAT ? engine.match.lastRejection : null}
          onDismissRejection={engine.clearRejection}
          submit={(intent: Intent) => engine.submit(HOST_SEAT, intent)}
          onLeave={leave}
          onPlayAgain={() => guestNameRef.current && guestDeckRef.current && void startMatchAsHost(guestNameRef.current, guestDeckRef.current)}
          onNewSetup={leave}
          matchLog={engine.matchLog}
          historyMatchId={matchId}
        />
      </>
    );
  }

  if (phase.kind === "guest" && remote?.view) {
    return (
      <>
        {!phase.connected && <p role="status" className="bg-[#1d1806] px-4 py-2 text-center text-sm text-[#ffe9a6]">{t("online.reconnecting")}</p>}
        <DigimonTable
          view={remote.view}
          seat={GUEST_SEAT}
          decision={remote.decision ?? undefined}
          cards={remoteCards}
          names={[phase.hostName, name]}
          log={remote.log}
          rejection={remote.rejection}
          onDismissRejection={() => setRemote((state) => (state ? { ...state, rejection: null } : state))}
          submit={(intent: Intent) => void send(hostConnRef.current, { t: "intent", intent })}
          onLeave={leave}
          onNewSetup={leave}
          matchLog={async () => ""}
          historyMatchId={remote.matchId ?? undefined}
        />
      </>
    );
  }

  return (
    <section aria-labelledby="online-h" className="mx-auto mt-4 flex w-full max-w-2xl flex-col gap-3 rounded border border-[#1f3a2c] p-4">
      <h3 id="online-h" className="font-bold">{t("online.title")}</h3>
      {phase.kind === "choose" && (
        <>
          <button type="button" onClick={() => void host()} className="min-h-12 rounded bg-[#39ff88] font-bold text-[#05080a] hover:bg-[#7dffb4]">
            {t("online.host")}
          </button>
          <div className="flex gap-2">
            <input
              aria-label={t("online.codeLabel")}
              placeholder={t("online.codePlaceholder")}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="min-h-11 min-w-0 flex-1 rounded border border-[#1f6b45] bg-[#06110c] px-3 uppercase tracking-[0.3em]"
            />
            <button type="button" onClick={() => void join()} className="min-h-11 rounded border border-[#39ff88] px-4">{t("online.join")}</button>
          </div>
        </>
      )}
      {phase.kind === "hosting" && (
        <div role="status" className="flex flex-col items-center gap-2 text-center">
          <p className="text-sm text-[#8fd1aa]">{t("online.shareCode")}</p>
          <p className="font-['JetBrains_Mono_Variable'] text-4xl tracking-[0.3em] text-[#39ff88]">{phase.roomCode}</p>
          <p className="text-sm">{phase.guestName ? t("online.starting", { name: phase.guestName }) : t("online.waiting")}</p>
        </div>
      )}
      {phase.kind === "joining" && <p role="status" className="text-sm">{phase.reconnecting ? t("online.reconnecting") : t("online.joining", { code: phase.roomCode })}</p>}
      {phase.kind === "guest" && !remote?.view && <p role="status" className="text-sm">{t("online.starting", { name })}</p>}
      {error && <p role="alert" className="text-sm text-[#ffb3ad]">{error}</p>}
      {phase.kind !== "choose" && (
        <button type="button" onClick={leave} className="min-h-10 self-start rounded border border-[#1f6b45] px-3 text-sm">{t("online.cancel")}</button>
      )}
    </section>
  );
}
