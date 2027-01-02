import type { AiPodGameRequest } from "../types/deckLab";
import { EngineWorkerClient } from "./engine-worker-client";

/**
 * Engine workers for Deck Lab batches, each playing one AI-only game at a time.
 * They hold only the cards their pod can reach, and leave the shared engine
 * worker free for the rest of the app.
 */
export class PodGamePool {
  private readonly idle: EngineWorkerClient[];

  private constructor(private readonly workers: EngineWorkerClient[]) {
    this.idle = [...workers];
  }

  /** Starts `size` workers holding `cardJson`; rejects, leaving none behind, if any fails. */
  static async open(size: number, cardJson: string): Promise<PodGamePool> {
    const workers: EngineWorkerClient[] = [];
    try {
      for (let i = 0; i < size; i++) workers.push(new EngineWorkerClient());
      const cards = new TextEncoder().encode(cardJson);
      await Promise.all(workers.map(async (worker) => {
        await worker.initialize();
        // Posting transfers the buffer, so each worker needs its own copy.
        await worker.loadCardDb(cards.slice());
      }));
    } catch (error) {
      for (const worker of workers) worker.dispose();
      throw error;
    }
    return new PodGamePool(workers);
  }

  /** How many games can run at once. */
  get size(): number {
    return this.workers.length;
  }

  async play(request: AiPodGameRequest): Promise<unknown> {
    const worker = this.idle.pop();
    if (!worker) throw new Error("every pod game worker is busy");
    try {
      return await worker.playAiPodGame(request);
    } finally {
      this.idle.push(worker);
    }
  }

  dispose(): void {
    for (const worker of this.workers) worker.dispose();
  }
}
