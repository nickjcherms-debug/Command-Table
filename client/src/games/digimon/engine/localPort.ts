import type { DecisionRequest, Intent, IntentResult, MatchSnapshot, Seat, SeatView } from "./types";
import type { MatchPort } from "../../shared/match/session";
import { handCardActions, permanentActions } from "../table/actions";

interface WorkerPort {
  onSnapshot(listener: (next: MatchSnapshot) => void): () => void;
  submit(seat: Seat, intent: Intent): Promise<IntentResult>;
}
interface PlayerScreen {
  state: SeatView;
  decision?: DecisionRequest;
  suggestions: Intent[];
}
// Bind before start. Only forward a single engine-filtered view to each player.
// Decision forms and combat choices remain on the native table.
export function digimonPort(worker: WorkerPort): MatchPort<PlayerScreen, Intent> & { close(): void } {
  let snapshot: MatchSnapshot | undefined;
  let revision = 0;
  let closed = false;
  const stop = worker.onSnapshot(next => {
    if (!closed) { snapshot = next; revision++; }
  });
  function frame(seat: Seat) {
    const state = snapshot?.views[seat];
    if (closed || !state) throw new Error("No active seat view");
    const decision = snapshot?.decisions[seat];
    const actor = state.gameOver ? null : decision?.seat ?? state.pendingDecision?.seat
      ?? state.combatWindow?.seat ?? state.inputSeat;
    const me = state.players.find(p => p.seat === seat);
    const name = (id?: string) => id ?? "?";
    const suggestions: Intent[] = [];
    if (me && actor === seat && !decision && !state.pendingDecision && !state.combatWindow) {
      for (const c of me.hand ?? []) {
        for (const a of handCardActions(state, seat, c, name)) suggestions.push(a.intent);
      }
      for (const p of [...me.battleArea, ...(me.breeding ? [me.breeding] : [])]) {
        for (const a of permanentActions(state, seat, p, name)) suggestions.push(a.intent);
      }
      if (state.phase === "Breeding" && !me.breeding && me.eggDeckCount > 0) suggestions.push({type:"hatchEgg"});
      if (state.phase === "Main" || state.phase === "Breeding") suggestions.push({type:"endPhase"});
    }
    return { revision, actor, finished: state.gameOver, view: {state, ...(decision ? {decision} : {}), suggestions} };
  }
  return {
    game: "digimon", frame,
    async submit(seat, intent) {
      const f = frame(seat);
      if (f.actor !== seat) return {ok:false, reason:"waiting"};
      const pending = f.view.decision ?? f.view.state.pendingDecision;
      if (pending && intent.type !== "surrender") {
        if (pending.kind === "mulligan" ? intent.type !== "mulligan" :
            intent.type !== "respondDecision" || intent.decisionId !== pending.decisionId) {
          return {ok:false, reason:"decision-required"};
        }
      }
      // The existing worker always has the final say on costs, targets and timing.
      return worker.submit(seat, intent);
    },
    close() { closed = true; snapshot = undefined; stop(); },
  };
}
