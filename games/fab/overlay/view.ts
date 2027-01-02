// What one seat sees, built only from the engine's viewer projection for that
// seat (CR 3.0 visibility: decks hidden from everyone, hands and arsenals only
// from their owner). Plain JSON so it survives postMessage; the client renders
// it as-is and never derives game state from it.
import { FAB_LOG_KEY_NARRATIVE_ROLES } from "../src/log/index.ts";
import { renderFabPlayerLogMessage, visibleFabPlayerLog } from "../src/player-log.ts";
import { buildFabRulesView } from "../src/rules/state-rules-view.ts";
import { FAB_FACE_DOWN } from "../src/view.ts";
import type { FabSession, Seat } from "./session.ts";
import { SEATS } from "./session.ts";

/** A card the seat can identify, or null for a face-down card. */
export interface CardView {
  id: string;
  /** Canonical card id; look it up in fab-cards.json. */
  cardId: string;
  tapped: boolean;
  counters: { name: string; count: number }[];
  /** Current values with continuous effects applied (power, defense, cost, pitch, life). */
  stats: Partial<Record<"power" | "defense" | "cost" | "pitch" | "life" | "intellect", number>>;
}

export type CardSlot = CardView | null;

export interface PlayerView {
  seat: Seat;
  life: number;
  actionPoints: number;
  resourcePoints: number;
  intellect: number;
  hero: CardSlot;
  deckCount: number;
  handCount: number;
  hand: CardSlot[];
  arsenal: CardSlot[];
  pitch: CardSlot[];
  graveyard: CardSlot[];
  banished: CardSlot[];
  arena: CardSlot[];
  equipment: { head: CardSlot; chest: CardSlot; arms: CardSlot; legs: CardSlot };
  weapons: CardSlot[];
  soulCount: number;
}

export interface ChainLinkView {
  attack: CardSlot;
  attacker: Seat | undefined;
  defender: Seat | undefined;
  /** Evaluated power of the attack, when the engine reports it. */
  power?: number;
  /** Total defense and the damage that would land, from the evaluation combat damage itself uses. */
  defense?: number;
  damage?: number;
  defenders: CardSlot[];
}

export interface StackItemView {
  label: string;
  controller: Seat | undefined;
  source: CardSlot;
}

export interface ActionView {
  index: number;
  move: string;
  label: string;
  /**
   * The cards the action names, as the engine's own command payload lists them
   * (the card played or activated, the cards defending, pitched or chosen).
   */
  cardIds: string[];
}

/** Card instance ids a legal command's payload names. */
function commandCardIds(command: { sourceInstanceId?: string; payload: Record<string, unknown> }): string[] {
  const ids = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string") ids.add(value);
    else if (Array.isArray(value)) for (const item of value) if (typeof item === "string") ids.add(item);
  };
  add(command.sourceInstanceId);
  add(command.payload.instanceId);
  add(command.payload.instanceIds);
  add(command.payload.arsenalInstanceId);
  const answer = command.payload.answer;
  if (answer && typeof answer === "object") add((answer as Record<string, unknown>).instanceIds);
  return [...ids];
}

/** One line of the game log, as this seat may read it. */
export interface LogLine {
  id: number;
  turn: number;
  /** The player it is about. */
  seat?: Seat;
  /** The engine's own sentence; `{player_one}` and `{player_two}` stand for the players' names. */
  text: string;
}

/**
 * Something that just happened, for the table's sounds and effects. Ids only
 * grow; cues of one moment may share an id.
 */
export interface Cue {
  id: number;
  kind: "play" | "resource" | "ability" | "attack" | "block" | "damage" | "heal" | "score" | "destroy" | "draw" | "discard" | "token" | "counter";
  /** The player it happened to. */
  seat?: Seat;
  /** The card it happened to, by instance id. */
  cardId?: string;
  /** Damage dealt, points gained, cards drawn. */
  amount?: number;
}

export interface SeatView {
  seat: Seat;
  stateId: number;
  turn: number;
  phase: string;
  activeSeat: Seat | undefined;
  prioritySeat: Seat | undefined;
  /** The seat the engine is waiting on. */
  actor: Seat | undefined;
  winner: Seat | undefined;
  ended: boolean;
  endReason: string | null;
  players: Record<Seat, PlayerView>;
  combat: { open: boolean; step: string; linkNumber: number; active: ChainLinkView | null; closedLinks: number } | null;
  stack: StackItemView[];
  /** The latest log lines, oldest first. */
  log: LogLine[];
  /** What happened lately, oldest first. */
  cues: Cue[];
  /** This seat's legal actions, only while it is this seat's decision. */
  actions: ActionView[];
}

type Viewer = ReturnType<FabSession["runtime"]["viewer"]>;

const NUMERIC_KEYS = ["power", "defense", "cost", "pitch", "life", "intellect"] as const;

/** Log lines a seat view carries; older ones drop off. */
const LOG_LIMIT = 80;
const CUE_LIMIT = 30;

type LogEntry = ReturnType<typeof visibleFabPlayerLog>["entries"][number]["message"];

/** The sound or effect a log message stands for, if it has one. The engine's log names cards, not instances. */
function cueOf(session: FabSession, { key, values }: LogEntry): Omit<Cue, "id"> | undefined {
  const read = (values ?? {}) as Record<string, string | number | undefined>;
  const seat = session.seatOf(String(read.playerId ?? read.actorId ?? ""));
  switch (key.replace("flesh-and-blood.", "")) {
    case "play":
    case "play.from-zone":
      return { kind: "play", seat };
    case "pitch":
      return { kind: "resource", seat };
    case "activate":
    case "activate.targeting":
      return { kind: "ability", seat };
    case "attack":
    case "attack.by-source":
      return { kind: "attack", seat };
    case "defend":
      return { kind: "block", seat };
    case "draw":
    case "draw.private":
      return { kind: "draw", seat };
    case "draw.cards":
      return { kind: "draw", seat, amount: Number(read.count) };
    case "discard":
    case "discard.random":
      return { kind: "discard", seat };
    case "destroy":
    case "destroy.by-source":
    case "dies":
      return { kind: "destroy" };
    case "create":
    case "create.by-source":
      return { kind: "token", seat };
    case "counter-added":
      return { kind: "counter" };
    case "combat.hit":
      return { kind: "damage", seat: session.seatOf(String(read.targetName)), amount: Number(read.damage) };
    case "damage":
    case "damage.typed":
    case "damage.with-source":
    case "damage.with-source.typed":
    case "lose-life":
    case "lose-life.blood-debt":
      return { kind: "damage", seat, amount: Number(read.amount) };
    case "gain-life":
      return { kind: "heal", seat, amount: Number(read.amount) };
    default:
      return undefined;
  }
}

/** The engine's narrative as `seat` may read it, and its cues: what the engine marks private to the other player is left out. */
function narrative(session: FabSession, seat: Seat): { log: LogLine[]; cues: Cue[] } {
  const shown = session.playerLogs.flatMap((log) =>
    visibleFabPlayerLog(log, session.playerId(seat)).entries
      .filter(({ message }) => {
        const role = message.narrativeRole ?? FAB_LOG_KEY_NARRATIVE_ROLES[message.key];
        return role !== "diagnostic" && role !== "transient";
      })
      .map(({ message }) => ({ log, message })),
  );
  const first = Math.max(0, shown.length - LOG_LIMIT);
  const latest = shown.slice(first);
  const log = latest.map(({ log: entry, message }, i) => {
    const text = renderFabPlayerLogMessage(message, {
      actorLabel: (actorId, usage) => {
        const actor = session.seatOf(actorId);
        return actor && (usage === "subject" ? `{${actor}}` : `{${actor}}'s`);
      },
    });
    // The player the sentence is about; failing that, the one whose command caused it.
    const about = SEATS.find((each) => text.startsWith(`{${each}}`)) ?? session.seatOf(entry.actorId);
    return { id: first + i, turn: entry.turnNumber, seat: about, text };
  });
  const cues = latest.flatMap(({ message }, i) => {
    const cue = cueOf(session, message);
    return cue ? [{ id: first + i, ...cue }] : [];
  });
  return { log, cues: cues.slice(-CUE_LIMIT) };
}

export function seatView(session: FabSession, seat: Seat): SeatView {
  const viewer = { role: "player" as const, actorId: session.playerId(seat) };
  const state: Viewer = session.runtime.viewer(viewer);
  const identities = session.runtime.viewerResources(viewer).cardInstances;
  const tapped = new Set(state.tappedInstanceIds ?? []);

  const card = (instanceId: string | null | undefined): CardSlot => {
    if (!instanceId || instanceId === FAB_FACE_DOWN) return null;
    const cardId = identities[instanceId];
    if (!cardId) return null;
    const numeric = state.currentNumericByInstanceId?.[instanceId] ?? {};
    const stats: CardView["stats"] = {};
    for (const key of NUMERIC_KEYS) {
      const value = (numeric as Record<string, number | undefined>)[key];
      if (typeof value === "number") stats[key] = value;
    }
    return {
      id: instanceId,
      cardId,
      tapped: tapped.has(instanceId),
      counters: (state.countersByInstanceId?.[instanceId] ?? []).map((counter) => ({
        name: "name" in counter && typeof counter.name === "string" ? counter.name : String(counter.kind),
        count: counter.count,
      })),
      stats,
    };
  };
  const cards = (ids: readonly string[] | undefined): CardSlot[] => (ids ?? []).map(card);

  const players = {} as Record<Seat, PlayerView>;
  for (const each of SEATS) {
    const player = state.players[session.playerId(each)];
    if (!player) throw new Error(`The engine has no player for ${each}`);
    const zones = player.zones as Record<string, string[] | undefined>;
    players[each] = {
      seat: each,
      life: player.life,
      actionPoints: player.actionPoints,
      resourcePoints: player.resourcePoints,
      intellect: player.intellect,
      hero: card(player.heroCardId),
      deckCount: zones.deck?.length ?? 0,
      handCount: zones.hand?.length ?? 0,
      hand: cards(zones.hand),
      arsenal: cards(zones.arsenal),
      pitch: cards(zones.pitch),
      graveyard: cards(zones.graveyard),
      banished: cards(zones.banished),
      arena: cards(zones.arena),
      equipment: {
        head: card(zones.head?.[0]),
        chest: card(zones.chest?.[0]),
        arms: card(zones.arms?.[0]),
        legs: card(zones.legs?.[0]),
      },
      weapons: [...cards(zones.weapon1), ...cards(zones.weapon2)],
      soulCount: zones.soul?.length ?? 0,
    };
  }

  const combat = state.combat;
  const link = combat?.activeLink ?? null;
  // Defending cards are public, so both seats may see the totals.
  // Once damage resolves, the engine's record of it stands: values can still move after.
  const game = session.runtime.getState();
  const resolved = link ? game.combat?.activeLink?.resolvedAttackLki : undefined;
  const evaluated = link && !resolved ? buildFabRulesView(game).combat() : null;
  const totals = resolved
    ? { power: resolved.power, defense: resolved.totalDefense }
    : evaluated && { power: Math.max(0, evaluated.attackPower), defense: Math.max(0, evaluated.defense) };
  const actor = session.actor();
  return {
    seat,
    stateId: state.stateID,
    turn: state.turnNumber,
    phase: String(state.phase),
    activeSeat: session.seatOf(state.activePlayerId),
    prioritySeat: session.seatOf(state.priorityPlayerId),
    actor,
    winner: session.seatOf(state.winnerId),
    ended: state.gameEnded,
    endReason: state.endReason,
    players,
    combat: combat
      ? {
          open: combat.open,
          step: String(combat.step),
          linkNumber: combat.chainLinkNumber ?? 0,
          closedLinks: combat.closedLinks?.length ?? 0,
          active: link
            ? {
                attack: card(link.activeAttack.sourceObjectId),
                attacker: session.seatOf(link.attackingPlayerId),
                defender: session.seatOf(link.defendingPlayerId),
                power: totals?.power ?? link.attackPower,
                ...(totals ? { defense: totals.defense, damage: Math.max(0, totals.power - totals.defense) } : {}),
                defenders: Object.values(link.defendingInstanceIdsByTarget).flat().map(card),
              }
            : null,
        }
      : null,
    stack: state.rulesStack.map((layer) => ({
      label: layer.label,
      controller: session.seatOf(layer.controllerId),
      source: card(layer.sourceInstanceId),
    })),
    ...narrative(session, seat),
    actions:
      actor === seat
        ? session.commands(seat).map((command, index) => ({
            index,
            move: command.move,
            label: command.label,
            cardIds: commandCardIds(command),
          }))
        : [],
  };
}
