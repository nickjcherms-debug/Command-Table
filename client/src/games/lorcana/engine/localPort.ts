import { SEATS, type MatchSnapshot, type Seat, type SeatView } from "./types";
import type { MatchPort } from "../../shared/match/session";

interface Engine {
  onSnapshot(fn: (s: MatchSnapshot) => void): () => void;
  act(seat: Seat, index: number, stateId: number): Promise<boolean>;
  pass(seat: Seat): Promise<boolean>;
}

export function lorcanaPort(engine: Engine): MatchPort<SeatView, number | "pass"> & {close(): void} {
  let revision = 0;
  let snapshot: MatchSnapshot | undefined;
  const stop = engine.onSnapshot(s => { snapshot = s; revision++; });
  function frame(seat: 0 | 1) {
    const view = snapshot?.views[SEATS[seat]!];
    if (!view || view.seat !== SEATS[seat]) throw new Error("Seat unavailable");
    const actor = view.actor === "player_one" ? 0 : view.actor === "player_two" ? 1 : null;
    return {revision, view, finished: !!view.winner, actor: view.winner ? null : actor} as const;
  }
  return {
    game: "lorcana", frame,
    async submit(seat, move) {
      const f = frame(seat);
      const v = f.view;
      if (f.actor !== seat) return {ok:false, reason:"waiting"};
      if (move === "pass") return {ok:v.canPassTurn && await engine.pass(v.seat)};
      if (!v.actions?.some(action => action.index === move)) return {ok:false, reason:"illegal"};
      return {ok:await engine.act(v.seat, move, v.stateId)};
    },
    close() { stop(); snapshot = undefined; },
  };
}
