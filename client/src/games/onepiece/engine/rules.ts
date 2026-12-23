import type { AttackTarget, BattleView, CardDefinition, CardInstance, DeckIssue, DeckList, GameAction, GameLogEvent, GameSnapshot, GameState, PlayerState, Seat } from "./types";

export function validateDeck(deck: DeckList, catalog: ReadonlyMap<string, CardDefinition>): DeckIssue[] {
  const issues: DeckIssue[] = [];
  const leader = deck.leaderId ? catalog.get(deck.leaderId) : undefined;
  if (!leader) issues.push({ code: "leader_missing" });
  else if (leader.type !== "Leader") issues.push({ code: "leader_type", cardId: leader.id });
  const count = Object.values(deck.cards).reduce((sum, n) => sum + (Number.isInteger(n) && n > 0 ? n : 0), 0);
  if (count !== 50) issues.push({ code: "count", count });
  const copiesByCardNumber = new Map<string, { total: number; cardId: string }>();
  for (const [cardId, n] of Object.entries(deck.cards)) {
    const card = catalog.get(cardId);
    if (!card) { issues.push({ code: "unknown_card", cardId }); continue; }
    if (!Number.isInteger(n) || n < 1) issues.push({ code: "copies", cardId, count: n });
    if (card.type === "Leader") issues.push({ code: "leader_type", cardId });
    const copies = copiesByCardNumber.get(card.cardNumber) ?? { total: 0, cardId };
    copies.total += Number.isInteger(n) && n > 0 ? n : 0;
    copiesByCardNumber.set(card.cardNumber, copies);
    if (leader && card.colors.some((color) => !leader.colors.includes(color))) issues.push({ code: "color", cardId });
  }
  for (const copies of copiesByCardNumber.values()) if (copies.total > 4) issues.push({ code: "copies", cardId: copies.cardId, count: copies.total });
  return issues;
}

// Printed text that is only keywords the engine plays, each with optional reminder text.
const KEYWORDS_ONLY = /^(?:\s*\[(?:Rush|Blocker)\]\s*(?:\([^)]*\))?)*\s*$/;

/** Characters the engine plays in full: no text, or only Rush/Blocker. */
export function isPlaytestSupported(card: CardDefinition): boolean {
  return card.type === "Character" && (card.text === null || KEYWORDS_ONLY.test(card.text));
}

function shuffle<T>(source: T[], seed: number): { cards: T[]; seed: number } {
  const cards = [...source];
  let nextSeed = seed >>> 0;
  for (let i = cards.length - 1; i > 0; i--) {
    nextSeed = (nextSeed + 0x6d2b79f5) >>> 0;
    let t = nextSeed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const random = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const j = Math.floor(random * (i + 1));
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return { cards, seed: nextSeed };
}
function makeInstance(instanceId: string, cardId: string, enteredTurn = 0) { return { instanceId, cardId, rested: false, attachedDon: 0, enteredTurn }; }
function removeOne(list: string[], cardId: string): string[] { const at = list.indexOf(cardId); return at < 0 ? list : [...list.slice(0, at), ...list.slice(at + 1)]; }
function cardPower(instance: { cardId: string; attachedDon: number }, catalog: ReadonlyMap<string, CardDefinition>): number { return (catalog.get(instance.cardId)?.power ?? 0) + instance.attachedDon * 1000; }
function event(key: string, data?: GameLogEvent["data"]): GameLogEvent { return data ? { key, data } : { key }; }

/** Bandai Comprehensive Rules §§5-2, 6. Deterministic setup supports repeatable local matches. */
export function createGame(decks: [DeckList, DeckList], catalog: ReadonlyMap<string, CardDefinition>, firstSeat: Seat = 0, seed = 1): GameState {
  const failures = decks.flatMap((deck) => validateDeck(deck, catalog));
  if (failures.length) throw new Error(`Decks must pass construction validation before a match starts (${failures[0]!.code}).`);
  const unsupported = decks.flatMap((deck) => Object.keys(deck.cards).filter((id) => !isPlaytestSupported(catalog.get(id)!)));
  if (unsupported.length) throw new Error(`The current local rules slice cannot play these card records yet: ${unsupported.join(", ")}`);
  let rng = seed >>> 0 || 1;
  const makePlayer = (deck: DeckList, index: Seat): PlayerState => {
    const shuffled = shuffle(Object.entries(deck.cards).flatMap(([id, n]) => Array.from({ length: n }, () => id)), rng);
    rng = shuffled.seed;
    const main = shuffled.cards;
    return {
      name: `Player ${index + 1}`,
      leader: makeInstance(`leader-${index}`, deck.leaderId!),
      deck: main.slice(5), hand: main.slice(0, 5), life: [], characters: [], trash: [],
      don: { total: 0, ready: 0, rested: 0 }, mulliganed: false,
    };
  };
  const players: [PlayerState, PlayerState] = [makePlayer(decks[0], 0), makePlayer(decks[1], 1)];
  return {
    status: "setup", phase: "Mulligan", turn: 0, nextInstance: 0, rng, firstSeat, activeSeat: firstSeat,
    players, mulliganQueue: [firstSeat, firstSeat === 0 ? 1 : 0], battle: null, winner: null,
    log: [event("opening")],
  };
}

function finish(state: GameState, winner: Seat, entry: GameLogEvent): GameState {
  return { ...state, status: "finished", phase: "Finished", winner, battle: null, log: [entry, ...state.log].slice(0, 80) };
}
function addLog(state: GameState, entry: GameLogEvent): GameState { return { ...state, log: [entry, ...state.log].slice(0, 80) }; }

/** Bandai Comprehensive Rules §5-2-1-6-1: mulligan the entire hand once, then set Leader Life. */
function resolveMulligan(state: GameState, seat: Seat, mulligan: boolean): GameState {
  if (state.mulliganQueue[0] !== seat) return state;
  const player = { ...state.players[seat], mulliganed: true };
  if (mulligan) {
    const mixed = shuffle([...player.deck, ...player.hand], (state.rng + seat + 1) >>> 0);
    state = { ...state, rng: mixed.seed };
    player.deck = mixed.cards.slice(5);
    player.hand = mixed.cards.slice(0, 5);
  }
  const players = [...state.players] as [PlayerState, PlayerState];
  players[seat] = player;
  const queue = state.mulliganQueue.slice(1);
  if (queue.length) return addLog({ ...state, players, mulliganQueue: queue, activeSeat: queue[0]!, log: state.log }, event(mulligan ? "mulligan" : "kept", { player: player.name }));
  // The catalog-independent life count is supplied by prepareLife in applyAction.
  return { ...state, players, mulliganQueue: [], activeSeat: state.firstSeat, status: "playing", phase: "Refresh", turn: 1,
    log: [event("firstTurn", { player: players[state.firstSeat].name }), ...state.log] };
}

export function legalActions(state: GameState, catalog: ReadonlyMap<string, CardDefinition>): GameAction[] {
  if (state.status === "finished") return [];
  const seat = state.activeSeat;
  if (state.phase === "Mulligan") return state.mulliganQueue[0] === seat ? [{ type: "keep", seat }, ...(!state.players[seat].mulliganed ? [{ type: "mulligan" as const, seat }] : [])] : [];
  const player = state.players[seat];
  if (state.phase === "Blocker" && state.battle) {
    const attackedCharacter = state.battle.target.kind === "character" ? state.battle.target.instanceId : null;
    const blockers = player.characters
      .filter((character) => !character.rested && character.instanceId !== attackedCharacter && catalog.get(character.cardId)?.keywords.includes("Blocker"))
      .map((character): GameAction => ({ type: "block", seat, characterId: character.instanceId }));
    return [{ type: "passBlock", seat }, ...blockers];
  }
  if (state.phase === "Counter" && state.battle) {
    const actions: GameAction[] = [{ type: "passCounter", seat }];
    for (const cardId of player.hand) if ((catalog.get(cardId)?.counter ?? 0) > 0) actions.push({ type: "counter", seat, cardId });
    return actions;
  }
  if (state.phase !== "Main") return [{ type: "advance", seat }];
  const actions: GameAction[] = [{ type: "advance", seat }];
  if (player.characters.length < 5) {
    for (const cardId of player.hand) {
      const card = catalog.get(cardId);
      if (card && isPlaytestSupported(card) && (card.cost ?? 99) <= player.don.ready) actions.push({ type: "play", seat, cardId });
    }
  }
  if (player.don.ready > 0) {
    actions.push({ type: "attachDon", seat, target: "leader" });
    for (const character of player.characters) actions.push({ type: "attachDon", seat, target: character.instanceId });
  }
  if (state.turn > 2) {
    const opponents = state.players[seat === 0 ? 1 : 0];
    if (!player.leader.rested) {
      actions.push({ type: "attack", seat, attacker: "leader", target: { kind: "leader" } });
      for (const character of opponents.characters) if (character.rested) actions.push({ type: "attack", seat, attacker: "leader", target: { kind: "character", instanceId: character.instanceId } });
    }
    for (const character of player.characters) if (!character.rested && (character.enteredTurn < state.turn || catalog.get(character.cardId)?.keywords.includes("Rush"))) {
      actions.push({ type: "attack", seat, attacker: character.instanceId, target: { kind: "leader" } });
      for (const target of opponents.characters) if (target.rested) actions.push({ type: "attack", seat, attacker: character.instanceId, target: { kind: "character", instanceId: target.instanceId } });
    }
  }
  return actions;
}

function draw(player: PlayerState): PlayerState | null {
  if (!player.deck.length) return null;
  return { ...player, hand: [...player.hand, player.deck[0]!], deck: player.deck.slice(1) };
}
function refresh(player: PlayerState): PlayerState {
  const attached = player.leader.attachedDon + player.characters.reduce((sum, card) => sum + card.attachedDon, 0);
  return {
    ...player,
    leader: { ...player.leader, rested: false, attachedDon: 0 },
    characters: player.characters.map((card) => ({ ...card, rested: false, attachedDon: 0 })),
    don: { total: player.don.total, ready: player.don.ready + player.don.rested + attached, rested: 0 },
  };
}
function mainTarget(target: AttackTarget, defender: PlayerState): CardInstance | null {
  return target.kind === "leader" ? defender.leader : defender.characters.find((c) => c.instanceId === target.instanceId) ?? null;
}

/** Bandai Comprehensive Rules §§6-2–6-5 and 7. */
/** Attack and defense power for the battle in progress: the one figure both the result and the table use. */
function battleView(state: GameState, catalog: ReadonlyMap<string, CardDefinition>): BattleView | null {
  const battle = state.battle;
  if (!battle) return null;
  const attackingPlayer = state.players[battle.attackerSeat];
  const defendingPlayer = state.players[battle.attackerSeat === 0 ? 1 : 0];
  const attacker = battle.attacker === "leader" ? attackingPlayer.leader : attackingPlayer.characters.find((c) => c.instanceId === battle.attacker);
  const defender = mainTarget(battle.target, defendingPlayer);
  if (!attacker || !defender) return null;
  const attackPower = cardPower(attacker, catalog);
  // DON!! only grants power during its controller’s turn.
  const defenderPower = catalog.get(defender.cardId)?.power ?? 0;
  const defensePower = defenderPower + battle.counterPower;
  return { attackerSeat: battle.attackerSeat, attacker, target: battle.target, defender, attackPower, defenderPower, counterPower: battle.counterPower, defensePower, attackLead: attackPower - defensePower, attackerWins: attackPower >= defensePower };
}

export function applyAction(state: GameState, action: GameAction, catalog: ReadonlyMap<string, CardDefinition>): GameState {
  if (!legalActions(state, catalog).some((candidate) => JSON.stringify(candidate) === JSON.stringify(action))) return state;
  const seat = action.seat;
  const opponent: Seat = seat === 0 ? 1 : 0;
  if (action.type === "keep" || action.type === "mulligan") {
    const next = resolveMulligan(state, seat, action.type === "mulligan");
    if (next.phase !== "Mulligan") {
      const players = next.players.map((p) => ({ ...p, deck: [...p.deck], life: [...p.life] })) as [PlayerState, PlayerState];
      for (const player of players) {
        const life = catalog.get(player.leader.cardId)?.life ?? 0;
        for (let i = 0; i < life; i++) { if (!player.deck.length) break; player.life.push(player.deck.shift()!); }
      }
      return { ...next, players, log: [event("lifeSet"), ...next.log] };
    }
    return next;
  }
  if (action.type === "advance") {
    const players = [...state.players] as [PlayerState, PlayerState];
    if (state.phase === "Refresh") return { ...state, phase: "Draw", log: [event("drawPhase", { turn: state.turn }), ...state.log] };
    if (state.phase === "Draw") {
      if (!(state.turn === 1 && seat === state.firstSeat)) {
        const result = draw(players[seat]);
        if (!result) return finish(state, opponent, event("deckOut", { player: players[seat].name }));
        players[seat] = result;
        if (!result.deck.length) return finish({ ...state, players }, opponent, event("deckOut", { player: result.name }));
      }
      return { ...state, players, phase: "DON", log: [event(state.turn === 1 && seat === state.firstSeat ? "skipDraw" : "drawn", { player: players[seat].name }), ...state.log] };
    }
    if (state.phase === "DON") {
      const amount = state.turn === 1 && seat === state.firstSeat ? 1 : 2;
      const added = Math.min(amount, 10 - players[seat].don.total);
      players[seat] = { ...players[seat], don: { total: players[seat].don.total + added, ready: players[seat].don.ready + added, rested: players[seat].don.rested } };
      return { ...state, players, phase: "Main", log: [event("donAdded", { player: players[seat].name, count: added }), ...state.log] };
    }
    if (state.phase === "Main") return { ...state, phase: "End", log: [event("mainEnded", { player: players[seat].name }), ...state.log] };
    if (state.phase === "End") {
      players[opponent] = refresh(players[opponent]);
      return { ...state, players, activeSeat: opponent, turn: state.turn + 1, phase: "Refresh", log: [event("refreshed", { player: players[opponent].name }), ...state.log] };
    }
    return state;
  }
  const player = { ...state.players[seat], hand: [...state.players[seat].hand], deck: [...state.players[seat].deck], life: [...state.players[seat].life], characters: state.players[seat].characters.map((c) => ({ ...c })), trash: [...state.players[seat].trash], don: { ...state.players[seat].don }, leader: { ...state.players[seat].leader } };
  const players = [...state.players] as [PlayerState, PlayerState];
  players[seat] = player;
  if (action.type === "play") {
    const card = catalog.get(action.cardId)!;
    player.hand = removeOne(player.hand, action.cardId);
    player.don.ready -= card.cost ?? 0;
    player.don.rested += card.cost ?? 0;
    player.characters.push(makeInstance(`c${state.nextInstance}`, card.id, state.turn));
    return { ...state, players, nextInstance: state.nextInstance + 1, log: [event("played", { player: player.name, card: card.name }), ...state.log] };
  }
  if (action.type === "attachDon") {
    player.don.ready--;
    if (action.target === "leader") player.leader.attachedDon++;
    else { const target = player.characters.find((c) => c.instanceId === action.target)!; target.attachedDon++; }
    return { ...state, players, log: [event("attachedDon", { player: player.name }), ...state.log] };
  }
  if (action.type === "attack") {
    const attacker = action.attacker === "leader" ? player.leader : player.characters.find((c) => c.instanceId === action.attacker)!;
    attacker.rested = true;
    const defender = state.players[opponent];
    const attackedCharacter = action.target.kind === "character" ? action.target.instanceId : null;
    const canBlock = defender.characters.some((character) =>
      !character.rested && character.instanceId !== attackedCharacter && catalog.get(character.cardId)?.keywords.includes("Blocker"),
    );
    return { ...state, players, activeSeat: opponent, phase: canBlock ? "Blocker" : "Counter", battle: { attackerSeat: seat, attacker: action.attacker, target: action.target, counterPower: 0 }, log: [event("attacked", { card: catalog.get(attacker.cardId)?.name ?? player.name, player: players[opponent].name }), ...state.log] };
  }
  if (action.type === "block") {
    const blocker = player.characters.find((character) => character.instanceId === action.characterId)!;
    blocker.rested = true;
    const battle = { ...state.battle!, target: { kind: "character" as const, instanceId: blocker.instanceId } };
    return { ...state, players, phase: "Counter", battle, log: [event("blocked", { player: player.name, card: catalog.get(blocker.cardId)?.name ?? blocker.cardId }), ...state.log] };
  }
  if (action.type === "passBlock") {
    return { ...state, phase: "Counter", log: [event("passedBlock", { player: player.name }), ...state.log] };
  }
  if (action.type === "counter") {
    const card = catalog.get(action.cardId)!;
    player.hand = removeOne(player.hand, action.cardId);
    player.trash.push(action.cardId);
    return { ...state, players, battle: { ...state.battle!, counterPower: state.battle!.counterPower + (card.counter ?? 0) }, log: [event("countered", { player: player.name, card: card.name, power: card.counter ?? 0 }), ...state.log] };
  }
  if (action.type === "passCounter") {
    const battle = state.battle!;
    const attackingPlayer = state.players[battle.attackerSeat];
    const defendingPlayer = players[seat];
    const target = mainTarget(battle.target, defendingPlayer)!;
    const { attackPower, defensePower, attackerWins: wins } = battleView(state, catalog)!;
    if (wins && battle.target.kind === "leader") {
      if (defendingPlayer.life.length === 0) return finish(state, battle.attackerSeat, event("wonByLife", { player: attackingPlayer.name }));
      const lifeCard = defendingPlayer.life.pop()!;
      defendingPlayer.hand.push(lifeCard);
      return { ...state, players, activeSeat: battle.attackerSeat, phase: "Main", battle: null, log: [event("lifeDamage", { attack: attackPower, defense: defensePower, player: defendingPlayer.name }), ...state.log] };
    }
    if (wins && battle.target.kind === "character") {
      defendingPlayer.characters = defendingPlayer.characters.filter((c) => c.instanceId !== target.instanceId);
      defendingPlayer.trash.push(target.cardId);
      // K.O. returns attached DON!! to the cost area rested (Comprehensive Rules §6-5-5-4).
      defendingPlayer.don.rested += target.attachedDon;
    }
    return { ...state, players, activeSeat: battle.attackerSeat, phase: "Main", battle: null,
      log: [event("battleResult", { attack: attackPower, defense: defensePower, result: wins ? battle.target.kind === "character" ? "ko" : "leaderDefended" : "defended" }), ...state.log] };
  }
  return state;
}

export function toSnapshot(state: GameState, catalog: ReadonlyMap<string, CardDefinition>, viewer: Seat): GameSnapshot {
  const turnOwner = state.battle?.attackerSeat ?? state.activeSeat;
  const power = (card: CardInstance, index: number) =>
    index === turnOwner ? cardPower(card, catalog) : catalog.get(card.cardId)?.power ?? 0;
  const players = state.players.map((player, index) => ({
    name: player.name,
    leader: { card: player.leader, power: power(player.leader, index) },
    deckCount: player.deck.length,
    hand: index === viewer ? player.hand : null,
    handCount: player.hand.length,
    lifeCount: player.life.length,
    characters: player.characters.map((card) => ({ card, power: power(card, index) })),
    trashCount: player.trash.length,
    don: player.don,
  })) as [GameSnapshot["players"][0], GameSnapshot["players"][1]];
  return { viewer, status: state.status, phase: state.phase, turn: state.turn, activeSeat: state.activeSeat, winner: state.winner, players, legalActions: viewer === state.activeSeat ? legalActions(state, catalog) : [], log: state.log, battle: battleView(state, catalog) };
}
