import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AiPodGameRequest } from "../../types/deckLab";
import { PodGamePool } from "../pod-game-pool";

const workers: ReturnType<typeof makeWorker>[] = [];
const makeWorker = () => ({
  initialize: vi.fn().mockResolvedValue(undefined),
  loadCardDb: vi.fn().mockResolvedValue(1),
  playAiPodGame: vi.fn(),
  dispose: vi.fn(),
});
vi.mock("../engine-worker-client", () => ({
  EngineWorkerClient: vi.fn().mockImplementation(function () {
    return workers[workers.push(makeWorker()) - 1];
  }),
}));

const REQUEST = {} as AiPodGameRequest;

describe("PodGamePool", () => {
  beforeEach(() => {
    workers.length = 0;
  });

  it("gives each worker its own copy of the cards and one game at a time", async () => {
    const pool = await PodGamePool.open(2, "{}");
    expect(pool.size).toBe(2);
    const [first, second] = workers.map((worker) => worker.loadCardDb.mock.calls[0][0] as Uint8Array);
    expect(first).toEqual(second);
    expect(first.buffer).not.toBe(second.buffer);

    const done: ((game: string) => void)[] = [];
    for (const worker of workers) worker.playAiPodGame.mockImplementation(() => new Promise((resolve) => done.push(resolve)));
    const games = [pool.play(REQUEST), pool.play(REQUEST)];
    expect(workers.map((worker) => worker.playAiPodGame.mock.calls.length)).toEqual([1, 1]);
    await expect(pool.play(REQUEST)).rejects.toThrow("busy");
    done[0]("a");
    expect(await games[0]).toBe("a");
    void pool.play(REQUEST);
    expect(done).toHaveLength(3);
  });

  it("frees a worker whose game failed", async () => {
    const pool = await PodGamePool.open(1, "{}");
    workers[0].playAiPodGame.mockRejectedValueOnce(new Error("lost")).mockResolvedValueOnce("b");
    await expect(pool.play(REQUEST)).rejects.toThrow("lost");
    expect(await pool.play(REQUEST)).toBe("b");
  });

  it("leaves no worker running when one can't load its cards", async () => {
    const opening = PodGamePool.open(2, "{}");
    workers[1].loadCardDb.mockRejectedValue(new Error("out of memory"));
    await expect(opening).rejects.toThrow("out of memory");
    expect(workers.every((worker) => worker.dispose.mock.calls.length === 1)).toBe(true);
  });
});
