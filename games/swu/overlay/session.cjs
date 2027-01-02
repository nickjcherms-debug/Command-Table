// A local Star Wars: Unlimited match for Command Table: one forceteki game,
// two seats. People answer the engine's own prompts (the calls Karabast's
// client makes: click a card, press a prompt button, ...); bot seats answer
// with the self-play policy. Each seat sees forceteki's state summary for that
// player, which already hides the other hand and both decks.
"use strict";

const { Game } = require("../build/server/game/core/Game.js");
const { Deck } = require("../build/server/utils/deck/Deck.js");
const { cards: implementedCards } = require("../build/server/game/cards/Index.js");
const Settings = require("../build/server/Settings.js");
const { randomDeck, rng, loadCards, openPrompt, answer } = require("./selfplay.cjs");
const { parseDeckText } = require("./decks.cjs");

const SEATS = ["player_one", "player_two"];
const PLAYER_IDS = { player_one: "p1", player_two: "p2" };

// Timers never fire: local games are untimed.
const idleScheduler = {
  setTimeout: () => ({ cancel() {} }),
  setInterval: () => ({ cancel() {} }),
  now: () => Date.now(),
  currentDate: () => new Date(),
};

const quietRouter = {
  id: "commandtable-local",
  handleError(_game, error) {
    throw error;
  },
  handleSerializationFailure() {},
  handleGameEnd() {},
};

/** Implemented leaders a seat can pick, by set code, with the name shown on the card. */
async function listLeaders(getter) {
  const all = await loadCards(getter);
  const seen = new Set();
  return all
    .filter((c) => c.data.types.includes("leader") && implementedCards.has(c.data.id) && !seen.has(c.data.id) && seen.add(c.data.id))
    .map((c) => ({ setCode: c.setCode, title: c.data.title, subtitle: c.data.subtitle ?? "", aspects: c.data.aspects }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.subtitle.localeCompare(b.subtitle));
}

/**
 * forceteki lists upgrades in the arena next to their unit, and captured cards
 * in the captive zone, each pointing at its card with `parentCardId`. Move each
 * under that card (`upgrades`, `capturedUnits`), as Karabast's own table shows them.
 */
function nestAttachedCards(players) {
  const all = Object.values(players);
  const byUuid = new Map();
  for (const player of all) {
    for (const card of [player.base, ...(player.leaders ?? []), ...(player.cardPiles?.groundArena ?? []), ...(player.cardPiles?.spaceArena ?? [])]) {
      if (card?.uuid) byUuid.set(card.uuid, card);
    }
  }
  for (const player of all) {
    const piles = player.cardPiles ?? {};
    for (const [pile, key] of [["groundArena", "upgrades"], ["spaceArena", "upgrades"], ["capturedZone", "capturedUnits"]]) {
      if (!piles[pile]) continue;
      piles[pile] = piles[pile].filter((card) => {
        const parent = card.parentCardId ? byUuid.get(card.parentCardId) : undefined;
        if (!parent || parent === card) return true;
        (parent[key] ??= []).push(card);
        return false;
      });
    }
  }
}

/**
 * forceteki's events that have a sound or effect on the table, as cues:
 * { id, kind, seat?, cardId?, amount? }. Only public facts: a draw or a
 * resource names its player, never the card.
 */
const CUES = {
  onCardPlayed: (event) => ({ kind: "play", cardId: event.card?.uuid }),
  onLeaderDeployed: (event) => ({ kind: "play", cardId: event.card?.uuid }),
  onCardResourced: (event) => ({ kind: "resource", seat: seatOf(event.card?.owner) }),
  onAttackDeclared: (event) => ({ kind: "attack", cardId: event.attack?.attacker?.uuid }),
  onDamageDealt: (event) => (event.damageDealt > 0 ? { kind: "damage", cardId: event.card?.uuid, amount: event.damageDealt } : undefined),
  onDamageHealed: (event) => (event.damageHealed > 0 ? { kind: "heal", cardId: event.card?.uuid, amount: event.damageHealed } : undefined),
  onCardDefeated: (event) => ({ kind: "destroy", cardId: event.card?.uuid }),
  onCardsDrawn: (event) => ({ kind: "draw", seat: seatOf(event.player), amount: event.amount }),
  onTokensCreated: () => ({ kind: "token" }),
};
const CUE_LIMIT = 30;
const seatOf = (player) => SEATS.find((seat) => PLAYER_IDS[seat] === player?.id);

class SwuSession {
  /**
   * @param {{ seed: string, getter: object, leaders: [string|null, string|null], decks?: [string|null, string|null], names: [string, string], seats: [{kind: "human"}|{kind: "bot"}, {kind: "human"}|{kind: "bot"}] }} config
   * Names must differ: forceteki reports winners by name.
   */
  static async create(config) {
    const session = new SwuSession(config);
    const all = await loadCards(config.getter);
    const random = session.random;
    // A seat plays its imported deck (already checked) or a random deck for its leader.
    const decks = SEATS.map((seat, i) => {
      const imported = config.decks?.[i] ? parseDeckText(config.decks[i]).deck : undefined;
      if (config.decks?.[i] && !imported) throw new Error(`The deck for ${config.names[i]} is not a decklist`);
      return imported ?? randomDeck(all, random, config.names[i], config.leaders[i] ?? undefined);
    });
    SEATS.forEach((seat, i) => session.game.selectDeck(PLAYER_IDS[seat], new Deck(decks[i], config.getter)));
    session.game.setRandomSeed(config.seed);
    await session.game.initialiseAsync();
    session.decks = decks;
    return session;
  }

  constructor(config) {
    if (config.names[0] === config.names[1]) throw new Error("Seat names must differ");
    this.config = config;
    this.random = rng(config.seed);
    this.game = new Game(
      {
        id: `local-${config.seed}`,
        name: "Command Table",
        owner: "p1",
        saveGameId: config.seed,
        players: SEATS.map((seat, i) => Settings.getUserWithDefaultsSet({ id: PLAYER_IDS[seat], username: config.names[i] })),
        cardDataGetter: config.getter,
        pushUpdate: () => true,
        scheduler: idleScheduler,
        useActionTimer: false,
        undoMode: "disabled",
      },
      { router: quietRouter },
    );
    this.cues = [];
    let cueId = 0;
    for (const [name, build] of Object.entries(CUES)) {
      this.game.on(name, (event) => {
        const cue = build(event);
        if (cue) this.cues = [...this.cues, { id: cueId++, ...cue }].slice(-CUE_LIMIT);
      });
    }
  }

  player(seat) {
    return this.game.getPlayerById(PLAYER_IDS[seat]);
  }

  isBot(seat) {
    return this.config.seats[SEATS.indexOf(seat)].kind === "bot";
  }

  ended() {
    return Boolean(this.game.finishedAt);
  }

  winner() {
    const name = this.game.winnerNames?.[0];
    const index = this.config.names.indexOf(name);
    return index >= 0 ? SEATS[index] : undefined;
  }

  /** Seats the engine is waiting on (both can be, during setup). */
  actors() {
    if (this.ended()) return [];
    return SEATS.filter((seat) => openPrompt(this.player(seat)));
  }

  /** forceteki's state summary for one seat, as plain JSON. */
  seatView(seat) {
    const state = this.game.getState(PLAYER_IDS[seat]);
    // Cards a prompt shows (a deck search, a reveal) arrive as uuids; name them for the table.
    const displayCards = state.players?.[PLAYER_IDS[seat]]?.promptState?.displayCards ?? [];
    for (const shown of displayCards) {
      const card = this.game.allCards.find((c) => c.uuid === shown.cardUuid);
      if (card) Object.assign(shown, { name: card.title, id: card.cardData?.id });
    }
    nestAttachedCards(state.players ?? {});
    return JSON.parse(
      JSON.stringify({
        seat,
        players: state.players,
        phase: state.phase,
        initiativeClaimed: state.initiativeClaimed,
        newMessages: state.newMessages ?? [],
        cues: this.cues,
        winner: this.winner(),
        ended: this.ended(),
        endReason: this.game.gameEndReason ?? null,
        actors: this.actors(),
      }),
    );
  }

  /**
   * One answer from a person, in the shape of the Karabast client's commands.
   * forceteki checks every command against the open prompt and ignores the rest.
   */
  act(seat, action) {
    if (this.ended()) return { success: false, error: "The game is over" };
    const prompt = openPrompt(this.player(seat));
    if (!prompt) return { success: false, error: "It isn't your decision" };
    const id = PLAYER_IDS[seat];
    const { promptUuid } = prompt.prompt;
    switch (action?.type) {
      case "card":
        this.game.cardClicked(id, String(action.uuid));
        break;
      case "button":
        this.game.menuButton(id, action.arg, action.uuid ?? promptUuid, action.method);
        break;
      case "value": // a number, a dropdown option, or a displayed card's uuid
        this.game.menuButton(id, String(action.value), promptUuid);
        break;
      case "perCard":
        this.game.perCardMenuButton(id, action.arg, String(action.cardUuid), promptUuid, action.method);
        break;
      case "distribute": {
        const d = prompt.prompt.distributeAmongTargets;
        if (!d) return { success: false, error: "Nothing to distribute" };
        const valueDistribution = (action.values ?? []).filter((v) => Number.isInteger(v.amount) && v.amount > 0).map((v) => ({ uuid: String(v.uuid), amount: v.amount }));
        this.game.statefulPromptResults(id, { type: d.type, valueDistribution }, promptUuid);
        break;
      }
      default:
        return { success: false, error: "Unknown action" };
    }
    this.game.continue();
    return { success: true };
  }

  concede(seat) {
    if (this.ended()) return { success: false, error: "The game is over" };
    this.game.concede(PLAYER_IDS[seat]);
    this.game.continue();
    return { success: true };
  }

  /** One bot answer for a bot seat the engine is waiting on, if any. */
  stepBot() {
    const seat = this.actors().find((s) => this.isBot(s));
    if (!seat) return { acted: false };
    const player = this.player(seat);
    answer(this.game, player, openPrompt(player), this.random);
    this.game.continue();
    return { acted: true };
  }
}

module.exports = { SwuSession, SEATS, listLeaders };
