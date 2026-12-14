// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TransportConnection } from "../../../../network/transport";
import type { SeatView } from "../../engine/types";
import { DigimonOnline } from "../DigimonOnline";

// An in-memory data channel pair: what one side sends, the other receives.
type Handler = (...args: unknown[]) => void;
function fakeConn(): TransportConnection & { other?: ReturnType<typeof fakeConn>; emit: (event: string, ...args: unknown[]) => void } {
  const handlers = new Map<string, Handler[]>();
  const conn = {
    open: true,
    peer: "x",
    send(data: unknown) {
      queueMicrotask(() => conn.other?.emit("data", data));
    },
    close() {
      if (!conn.open) return;
      conn.open = false;
      conn.emit("close");
    },
    on(event: string, handler: Handler) {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
      return conn;
    },
    once(event: string, handler: Handler) {
      return conn.on(event, handler);
    },
    off() {
      return conn;
    },
    emit(event: string, ...args: unknown[]) {
      for (const handler of handlers.get(event) ?? []) handler(...args);
    },
    other: undefined as ReturnType<typeof fakeConn> | undefined,
  };
  return conn as never;
}

const guestHandlers: ((conn: TransportConnection) => void)[] = [];
let lastGuestEnd: ReturnType<typeof fakeConn> | null = null;
vi.mock("../../../../network/connection", () => ({
  parseRoomCode: (code: string) => (code.trim().length === 5 ? code.trim().toUpperCase() : null),
  hostRoom: vi.fn(async () => ({
    roomCode: "ABCDE",
    peerId: "phase-ABCDE",
    peer: {},
    onGuestConnected: (handler: (conn: TransportConnection) => void) => {
      guestHandlers.push(handler);
      return () => undefined;
    },
    destroy: vi.fn(),
  })),
  joinRoom: vi.fn(async () => {
    const guestEnd = fakeConn();
    const hostEnd = fakeConn();
    guestEnd.other = hostEnd;
    hostEnd.other = guestEnd;
    lastGuestEnd = guestEnd;
    for (const handler of guestHandlers) handler(hostEnd);
    return { conn: guestEnd, peer: {}, closeConn: vi.fn(), destroyPeer: vi.fn() };
  }),
}));

// The table is out of scope here: a stub that shows who it renders for and can submit.
vi.mock("../../table/DigimonTable", () => ({
  DigimonTable: (props: { seat: number; names: [string, string]; view: SeatView; cards: Record<string, unknown>; submit: (intent: { type: string }) => void }) => (
    <div data-testid={`table-seat-${props.seat}`}>
      {props.names.join(" vs ")} · turn {props.view.turnCount} · cards {Object.keys(props.cards).sort().join(",")}
      <button type="button" onClick={() => props.submit({ type: "endPhase" })}>end phase as {props.seat}</button>
    </div>
  ),
}));

const view = (seat: 0 | 1, hand: string[]): SeatView => ({
  phase: "Main", turnCount: 1, turnSeat: 0, memory: 0, gameOver: false, winnerSeat: -1, inputSeat: 0,
  players: [0, 1].map((s) => ({
    seat: s as 0 | 1, deckCount: 40, eggDeckCount: 4, handCount: hand.length, securityCount: 5, battleArea: [], trash: [], hasMulliganed: true, lost: false,
    ...(s === seat ? { hand: hand.map((cardId, i) => ({ instanceId: `${s}-${i}`, cardId, ownerSeat: s as 0 | 1, faceUp: true })) } : {}),
  })),
});

function fakeEngine() {
  const engine = {
    match: null as null | object,
    cards: { "HOST-1": { cardId: "HOST-1" }, "GUEST-1": { cardId: "GUEST-1" } },
    start: vi.fn(async () => {
      engine.match = { views: { 0: view(0, ["HOST-1"]), 1: view(1, ["GUEST-1"]) }, decisions: {}, log: [], lastRejection: null };
    }),
    submit: vi.fn(),
    leave: vi.fn(async () => undefined),
    clearRejection: vi.fn(),
    matchLog: vi.fn(async () => ""),
  };
  return engine;
}

const HOST_DECK = { mainDeck: ["H"], eggDeck: [] };
const GUEST_DECK = { mainDeck: ["G"], eggDeck: [] };

afterEach(() => {
  cleanup();
  guestHandlers.length = 0;
  lastGuestEnd = null;
});

describe("DigimonOnline", () => {
  it("host and guest play one match: guest's deck, guest's own view, guest's moves on seat 1", async () => {
    const hostEngine = fakeEngine();
    const host = render(<DigimonOnline engine={hostEngine as never} name="Hana" deck={HOST_DECK} onExit={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Host a room" })));
    expect(screen.getByText("ABCDE")).toBeTruthy();

    const guestEngine = fakeEngine();
    const guest = render(<div data-testid="guest"><DigimonOnline engine={guestEngine as never} name="Gus" deck={GUEST_DECK} onExit={vi.fn()} /></div>);
    const guestScope = guest.getByTestId("guest");
    fireEvent.change(guestScope.querySelector("input")!, { target: { value: "abcde" } });
    await act(async () => fireEvent.click(guestScope.querySelectorAll("button")[1]!));

    await waitFor(() => expect(hostEngine.start).toHaveBeenCalledWith([
      { kind: "human", name: "Hana", deck: HOST_DECK },
      { kind: "human", name: "Gus", deck: GUEST_DECK },
    ]));
    // The host re-renders with the started match; the guest gets seat 1's view.
    host.rerender(<DigimonOnline engine={{ ...hostEngine } as never} name="Hana" deck={HOST_DECK} onExit={vi.fn()} />);
    const guestTable = await screen.findByTestId("table-seat-1");
    expect(guestTable.textContent).toContain("Hana vs Gus");
    expect(guestTable.textContent).toContain("cards GUEST-1");
    expect(guestTable.textContent).not.toContain("HOST-1");
    expect(guestEngine.start).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "end phase as 1" })));
    await waitFor(() => expect(hostEngine.submit).toHaveBeenCalledWith(1, { type: "endPhase" }));
  });

  it("a guest that drops reconnects to the same seat without restarting the match", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const hostEngine = fakeEngine();
      render(<DigimonOnline engine={hostEngine as never} name="Hana" deck={HOST_DECK} onExit={vi.fn()} />);
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Host a room" })));
      const guest = render(<div data-testid="guest"><DigimonOnline engine={fakeEngine() as never} name="Gus" deck={GUEST_DECK} onExit={vi.fn()} /></div>);
      const scope = guest.getByTestId("guest");
      fireEvent.change(scope.querySelector("input")!, { target: { value: "ABCDE" } });
      await act(async () => fireEvent.click(scope.querySelectorAll("button")[1]!));
      await waitFor(() => expect(hostEngine.start).toHaveBeenCalledTimes(1));

      await act(async () => {
        lastGuestEnd!.close();
        await vi.advanceTimersByTimeAsync(3500);
      });
      await waitFor(() => expect(guestHandlers.length).toBeGreaterThan(0));
      expect(hostEngine.start).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("That room already has an opponent.")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
