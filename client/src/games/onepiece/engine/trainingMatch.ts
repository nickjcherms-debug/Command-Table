import { CARD_CATALOG, DEFAULT_DECK, OPPONENT_DECK } from "../data/catalog";
import { applyAction, createGame, toSnapshot } from "./rules";
import type { GameAction, GameState, Seat } from "./types";

// Opt-in local fixture format. No inference from real printed card text.
// Training Crew / Practice Fleet numbers 01–04 have [Trigger] Draw 1.
// A life card with a trigger remains private until the owner activates it.
const catalog = new Map(CARD_CATALOG.map(c => [c.id, c]));
const hasTrigger = (id: string) => /^DEMO-[RB]-00[1-4]$/.test(id);
export type Choice = GameAction | { type: "activate" | "take"; seat: Seat };
type Pending = { id: string; owner: Seat };

export class TrainingMatch {
  private state: GameState;
  private pending: Pending | undefined;
  private revision = 0;

  constructor(seed: number, first: Seat = 0) {
    this.state = createGame([DEFAULT_DECK, OPPONENT_DECK], catalog, first, seed);
  }

  view(seat: Seat) {
    const view = toSnapshot(this.state, catalog, seat);
    const actor = this.pending?.owner ?? view.activeSeat;
    const choices: Choice[] = this.pending
      ? actor === seat ? [{ type: "activate", seat }, { type: "take", seat }] : []
      : view.legalActions;
    const trigger = this.pending?.owner === seat ? this.pending.id : null;
    return structuredClone({
      ...view, activeSeat: actor, revision: this.revision,
      phase: this.pending ? "Trigger" as const : view.phase, legalActions: choices,
      trigger, trash: this.state.players.map(player => player.trash),
    });
  }

  play(seat: Seat, revision: number, choice: Choice): boolean {
    if (revision !== this.revision || seat !== choice.seat) return false;
    const allowed = this.view(seat).legalActions.find(a => JSON.stringify(a) === JSON.stringify(choice));
    if (!allowed) return false;
    if (allowed.type === "activate" || allowed.type === "take") {
      const player = this.state.players[seat];
      const id = this.pending!.id;
      if (allowed.type === "activate") {
        player.trash.push(id);
        const draw = player.deck.shift();
        if (draw) player.hand.push(draw);
        if (!player.deck.length) {
          this.state.status = "finished";
          this.state.phase = "Finished";
          this.state.winner = seat === 0 ? 1 : 0;
        }
      } else player.hand.push(id);
      this.pending = undefined;
    } else {
      const oldLife = this.state.players[seat].life.length;
      const next = applyAction(this.state, allowed as GameAction, catalog);
      if (next === this.state) return false;
      const defender = next.players[seat];
      if (allowed.type === "passCounter" && defender.life.length < oldLife) {
        const id = defender.hand.at(-1)!;
        if (hasTrigger(id)) {
          defender.hand.pop();
          this.pending = { id, owner: seat };
        }
      }
      this.state = next;
    }
    this.revision++;
    return true;
  }
}
