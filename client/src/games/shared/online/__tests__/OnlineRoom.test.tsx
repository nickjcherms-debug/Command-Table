// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TransportConnection } from "../../../../network/transport";
import { OnlineRoom, type OnlineGame } from "../OnlineRoom";
import { parseGuestMessage, visibleCards } from "../protocol";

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
vi.mock("../quickMatch", () => ({ findOpponent: vi.fn() }));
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

type View = { seat: string; hand: string[]; turn: number };
type Action = { type: "pass" };

/** A game whose engine is a plain object: the room under test drives it like the real hooks. */
function fakeGame(setup: string) {
  const views: Record<string, View> = {};
  const game = {
    protocol: "test-1",
    setup,
    parseSetup: (value: unknown) => (typeof value === "string" ? value : null),
    parseAction: (value: unknown) => ((value as Action | null)?.type === "pass" ? (value as Action) : null),
    start: vi.fn(async () => {
      views.player_one = { seat: "player_one", hand: ["HOST-1"], turn: 1 };
      views.player_two = { seat: "player_two", hand: ["GUEST-1"], turn: 1 };
    }),
    view: (seat: string) => views[seat],
    cards: { "HOST-1": { name: "Host card" }, "GUEST-1": { name: "Guest card" } },
    visibleCardIds: (view: View) => view.hand,
    rejection: null,
    act: vi.fn(),
    concede: vi.fn(),
    leave: vi.fn(async () => undefined),
    renderTable: ({ view, cards, names, onAct, onConcede }: Parameters<OnlineGame<View, Action, string, unknown>["renderTable"]>[0]) => (
      <div data-testid={`table-${view.seat}`}>
        {names.player_one} vs {names.player_two} · cards {Object.keys(cards).sort().join(",")}
        <button type="button" onClick={() => onAct({ type: "pass" })}>pass as {view.seat}</button>
        <button type="button" onClick={onConcede}>concede as {view.seat}</button>
      </div>
    ),
  };
  return game as OnlineGame<View, Action, string, unknown> & typeof game;
}

afterEach(() => {
  cleanup();
  guestHandlers.length = 0;
  lastGuestEnd = null;
});

describe("OnlineRoom", () => {
  it("host and guest play one match: guest's setup, guest's own view and cards, guest's moves on the second seat", async () => {
    const hostGame = fakeGame("LEADER-H");
    const host = render(<OnlineRoom game={hostGame} name="Hana" onExit={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Host a room" })));
    expect(screen.getByText("ABCDE")).toBeTruthy();

    const guestGame = fakeGame("LEADER-G");
    const guest = render(<div data-testid="guest"><OnlineRoom game={guestGame} name="Gus" onExit={vi.fn()} /></div>);
    const scope = guest.getByTestId("guest");
    fireEvent.change(scope.querySelector("input")!, { target: { value: "abcde" } });
    await act(async () => fireEvent.click(within(scope).getByRole("button", { name: "Join" })));

    await waitFor(() => expect(hostGame.start).toHaveBeenCalledWith({ name: "Hana", setup: "LEADER-H" }, { name: "Gus", setup: "LEADER-G" }));
    host.rerender(<OnlineRoom game={{ ...hostGame }} name="Hana" onExit={vi.fn()} />);
    expect((await screen.findByTestId("table-player_one")).textContent).toContain("Hana vs Gus");
    const guestTable = await screen.findByTestId("table-player_two");
    expect(guestTable.textContent).toContain("cards GUEST-1");
    expect(guestTable.textContent).not.toContain("HOST-1");
    expect(guestGame.start).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "pass as player_two" })));
    await waitFor(() => expect(hostGame.act).toHaveBeenCalledWith("player_two", { type: "pass" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "concede as player_two" })));
    await waitFor(() => expect(hostGame.concede).toHaveBeenCalledWith("player_two"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "pass as player_one" })));
    expect(hostGame.act).toHaveBeenCalledWith("player_one", { type: "pass" });
  });

  it("a guest that drops reconnects to the same seat without restarting the match", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const hostGame = fakeGame("H");
      render(<OnlineRoom game={hostGame} name="Hana" onExit={vi.fn()} />);
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Host a room" })));
      const guest = render(<div data-testid="guest"><OnlineRoom game={fakeGame("G")} name="Gus" onExit={vi.fn()} /></div>);
      const scope = guest.getByTestId("guest");
      fireEvent.change(scope.querySelector("input")!, { target: { value: "ABCDE" } });
      await act(async () => fireEvent.click(within(scope).getByRole("button", { name: "Join" })));
      await waitFor(() => expect(hostGame.start).toHaveBeenCalledTimes(1));
      await act(async () => {
        lastGuestEnd!.close();
        await vi.advanceTimersByTimeAsync(3500);
      });
      await waitFor(() => expect(guestHandlers.length).toBeGreaterThan(0));
      expect(hostGame.start).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("That room already has an opponent.")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("online protocol", () => {
  const setup = (v: unknown) => (typeof v === "string" && v.length < 10 ? v : null);
  const action = (v: unknown) => ((v as { type?: unknown } | null)?.type === "pass" ? (v as { type: "pass" }) : null);

  it("accepts only well-formed guest messages, checked by the game", () => {
    expect(parseGuestMessage({ t: "hello", protocol: "p", name: "Gus", setup: "L" }, setup, action)).toEqual({ t: "hello", protocol: "p", name: "Gus", setup: "L" });
    expect(parseGuestMessage({ t: "hello", protocol: "p", name: "Gus", setup: { evil: true } }, setup, action)).toBeNull();
    expect(parseGuestMessage({ t: "act", action: { type: "pass" } }, setup, action)).toEqual({ t: "act", action: { type: "pass" } });
    expect(parseGuestMessage({ t: "act", action: { type: "win" } }, setup, action)).toBeNull();
    expect(parseGuestMessage({ t: "concede" }, setup, action)).toEqual({ t: "concede" });
    expect(parseGuestMessage("junk", setup, action)).toBeNull();
    expect((parseGuestMessage({ t: "hello", protocol: "p", name: "x".repeat(99), setup: "L" }, setup, action) as { name: string }).name).toHaveLength(40);
  });

  it("sends only the cards a view shows", () => {
    expect(visibleCards(["A", "missing"], { A: 1, B: 2 })).toEqual({ A: 1 });
  });
});

describe("OnlineRoom quick match", () => {
  it("hosts under the matched code, or joins it as the guest", async () => {
    const { findOpponent } = await import("../quickMatch");
    const connection = await import("../../../../network/connection");
    vi.mocked(findOpponent).mockResolvedValueOnce({ role: "host", code: "QM2HX" });
    render(<OnlineRoom game={fakeGame("LEADER-H")} name="Hana" onExit={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find a random opponent" })));
    await waitFor(() => expect(connection.hostRoom).toHaveBeenCalledWith(undefined, { preferredRoomCode: "QM2HX" }));
    cleanup();

    vi.useFakeTimers();
    vi.mocked(findOpponent).mockResolvedValueOnce({ role: "guest", code: "QM2HX" });
    render(<OnlineRoom game={fakeGame("LEADER-G")} name="Gus" onExit={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Find a random opponent" })));
    expect(screen.getByRole("status").textContent).toContain("Looking for an opponent");
    await act(async () => vi.advanceTimersByTimeAsync(1600));
    expect(connection.joinRoom).toHaveBeenCalledWith("QM2HX");
    vi.useRealTimers();
  });
});
