// A two-seat session boundary. Adapters own rules and visibility, including interrupts.
export const games = ["digimon", "lorcana", "onepiece", "fab", "swu", "gundam"] as const;
export type Game = typeof games[number];
export type Seat = 0 | 1;
export type Result = { ok: boolean; reason?: string };
export type Frame<V> = {
  revision: number;
  view: V;
  actor: Seat | null;
  finished: boolean;
};
export interface MatchPort<V, I> {
  game: Game;
  frame(seat: Seat): Frame<V>;
  submit(seat: Seat, intent: I): Promise<Result>;
}

/** One controller per match. A new frame invalidates all buttons of the old one. */
export class LocalSession<V, I> {
  private readonly port: MatchPort<V, I>;
  private busy = false;
  private readonly accepted: {seat: Seat; intent: I}[] = [];
  constructor(port: MatchPort<V, I>) {
    if (!games.includes(port.game)) throw new Error("Unknown game");
    this.port = port;
  }
  read(seat: Seat) {
    if (seat !== 0 && seat !== 1) throw new Error("Unknown seat");
    return structuredClone(this.port.frame(seat));
  }
  // Trusted local replay data only. Never send hidden choices to the other seat.
  history() { return structuredClone(this.accepted); }
  async play(seat: Seat, revision: number, intent: I): Promise<Result> {
    const reject = (reason: string) => ({ok: false, reason});
    if (this.busy) return reject("busy");
    if (seat !== 0 && seat !== 1) return reject("seat");
    const f = this.port.frame(seat);
    if (f.finished) return reject("finished");
    if (revision !== f.revision) return reject("stale");
    if (f.actor !== seat) return reject("waiting");
    this.busy = true;
    try {
      const copy = structuredClone(intent);
      const result = await this.port.submit(seat, structuredClone(copy));
      if (result.ok) this.accepted.push({seat, intent: copy});
      return result;
    } finally { this.busy = false; }
  }
}
