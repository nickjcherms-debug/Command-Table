import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDeckMeta, STORAGE_KEY_PREFIX } from "../../constants/storage";
import { deckVersion } from "../../services/deckStats";
import { UNDECLARED_COMBO } from "../../types/bracket";
import { usePodBatch } from "../useDeckLab";

const playAiPodGame = vi.fn();
const openPodGamePool = vi.fn();
const buildLocalAiDeckList = vi.fn();
vi.mock("../../adapter/wasm-adapter", () => ({ getSharedAdapter: () => ({ playAiPodGame, openPodGamePool }) }));
vi.mock("../../providers/GameProvider", () => ({ buildLocalAiDeckList: (...args: unknown[]) => buildLocalAiDeckList(...args) }));

const DECK = { main: [], sideboard: [], commander: ["Krenko"] };
const seat = (name: string) => ({ commander: [name], main_deck: [], sideboard: [] });

describe("usePodBatch", () => {
  beforeEach(() => {
    localStorage.clear();
    playAiPodGame.mockReset().mockResolvedValue({ winner: 0, turns: 40, rounds: 10, unsupported_cards: [] });
    openPodGamePool.mockReset().mockResolvedValue(null);
    buildLocalAiDeckList.mockReset().mockResolvedValue({ player: seat("Krenko"), opponent: seat("A"), ai_decks: [seat("B"), seat("C")] });
  });

  it("keeps one set of opponents across runs and records each game's seed", async () => {
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    await act(() => result.current.run(2));
    await act(() => result.current.run(1));
    expect(buildLocalAiDeckList).toHaveBeenCalledTimes(1);
    expect(result.current.opponents).toEqual(["A", "B", "C"]);
    expect(result.current.games.map((game) => game.seed)).toEqual(playAiPodGame.mock.calls.map(([request]) => request.seed));
    expect(result.current.games).toHaveLength(3);
  });

  it("drops the games together with the opponents", async () => {
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    await act(() => result.current.run(1));
    act(() => result.current.reset());
    expect(result.current).toMatchObject({ games: [], opponents: [] });
    await act(() => result.current.run(1));
    expect(buildLocalAiDeckList).toHaveBeenCalledTimes(2);
  });

  it("keeps the results with the saved deck, apart from its own record", async () => {
    localStorage.setItem(STORAGE_KEY_PREFIX + "Goblins", JSON.stringify(DECK));
    const game = { turns: 40, rounds: 10, unsupported_cards: [], cards_played: [] };
    playAiPodGame
      .mockResolvedValueOnce({ ...game, winner: 0 })
      .mockResolvedValueOnce({ ...game, winner: 2 })
      .mockResolvedValueOnce({ ...game, winner: null })
      .mockResolvedValueOnce({ ...game, winner: 0, unsupported_cards: ["Odd Card"] });
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    await act(() => result.current.run(4));
    const meta = getDeckMeta("Goblins");
    expect(meta?.lab).toMatchObject({ version: deckVersion(DECK), played: 4, counted: 2, wins: 1, withheld: 1 });
    expect(meta?.record).toBeUndefined();
  });

  it("plays as many games at once as the pool has workers, and keeps every result", async () => {
    localStorage.setItem(STORAGE_KEY_PREFIX + "Goblins", JSON.stringify(DECK));
    const pool = { size: 3, dispose: vi.fn() };
    openPodGamePool.mockResolvedValue(pool);
    let running = 0;
    let most = 0;
    playAiPodGame.mockImplementation(async () => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, 5));
      running -= 1;
      return { winner: 0, turns: 40, rounds: 10, unsupported_cards: [], cards_played: [] };
    });
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    await act(() => result.current.run(7));
    expect(most).toBe(3);
    expect(playAiPodGame).toHaveBeenCalledTimes(7);
    expect(playAiPodGame.mock.calls.every(([, usedPool]) => usedPool === pool)).toBe(true);
    expect(result.current.games).toHaveLength(7);
    expect(getDeckMeta("Goblins")?.lab).toMatchObject({ played: 7, wins: 7 });
    expect(pool.dispose).toHaveBeenCalledOnce();
  });

  it("keeps the slower games already running when it is stopped", async () => {
    openPodGamePool.mockResolvedValue({ size: 2, dispose: vi.fn() });
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    playAiPodGame
      .mockImplementationOnce(async () => {
        await Promise.resolve();
        result.current.stop();
        return { winner: 1, turns: 20, rounds: 5, unsupported_cards: [] };
      })
      .mockImplementationOnce(async () => {
        await new Promise((done) => setTimeout(done, 10));
        return { winner: 0, turns: 80, rounds: 20, unsupported_cards: [] };
      });
    await act(() => result.current.run(10));
    expect(result.current.games.map((game) => game.turns)).toEqual([20, 80]);
    expect(result.current.state).toBe("idle");
  });

  it("stops after the current game", async () => {
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    playAiPodGame.mockImplementationOnce(async () => {
      result.current.stop();
      return { winner: 1, turns: 40, rounds: 10, unsupported_cards: [] };
    });
    await act(() => result.current.run(10));
    expect(result.current.games).toHaveLength(1);
    expect(result.current.state).toBe("idle");
  });

  it("reports an error instead of spinning when no card data is loaded", async () => {
    playAiPodGame.mockResolvedValue(null);
    const { result } = renderHook(() => usePodBatch("Goblins", DECK, null, UNDECLARED_COMBO));
    await act(() => result.current.run(10));
    await waitFor(() => expect(result.current.state).toBe("error"));
    expect(playAiPodGame).toHaveBeenCalledTimes(1);
  });
});
