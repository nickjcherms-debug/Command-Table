// The slice of the Digimon engine's API the client uses. The engine is the
// pinned Aegis build (games/digimon), loaded at runtime in a Web Worker, so
// these types are declared here instead of imported from it. They follow
// games/digimon/overlay/{session,catalog}.ts and Aegis's protocol types.

export type Seat = 0 | 1;

export type BotDifficulty = "beginner" | "casual" | "standard" | "expert" | "master";

export interface CardInfo {
  cardId: string;
  name: string;
  kinds: string[];
  colors: string[];
  level: number | null;
  playCost: number | null;
  dp: number | null;
  evoCosts: { color: string; level: number; cost: number }[];
  forms: string[];
  attributes: string[];
  types: string[];
  effectText: string;
  inheritedEffectText: string;
  securityEffectText: string;
  rarity: string;
  imageUrls: string[];
}

export interface PrebuiltDeck {
  deckId: string;
  name: string;
  archetype: string;
  colors: string[];
  /** "saved" marks the member's own decks from the deck builder (client only). */
  category: "official-recipe" | "historical-meta" | "tournament-result" | "saved";
  mainDeck: string[];
  eggDeck: string[];
}

export interface Decklist {
  mainDeck: string[];
  eggDeck: string[];
}

export type SeatSetup =
  | { kind: "human"; name: string; deck: Decklist }
  | { kind: "bot"; name: string; deck: Decklist; difficulty: BotDifficulty };

// ── Seat view (Aegis GameState after the seat's view filter, as JSON) ──────────

export interface DigivolveRouteView {
  permanentId: string;
  alternateRequirementIndex: number;
  projectedCost: number;
}

export interface CardView {
  instanceId: string;
  cardId?: string;
  artId?: string;
  ownerSeat: Seat;
  faceUp: boolean;
  activatableEffectsJson?: string;
  playableFromHand?: boolean;
  projectedPlayCost?: number;
  digivolveRoutes?: DigivolveRouteView[];
}

/** A card under a Digimon, from the session (newest first; see issue #38). */
export interface DigivolutionSourceView {
  instanceId: string;
  cardId?: string;
  level: number | null;
  name: string | null;
  inheritedEffectText: string;
  faceUp: boolean;
}

export interface PermanentView {
  permanentId: string;
  controllerSeat: Seat;
  topCard: CardView;
  stack: CardView[];
  /** Added by Command Table's session: the cards under this Digimon, newest first. */
  sources?: DigivolutionSourceView[];
  linked: CardView[];
  currentDP: number;
  isSuspended: boolean;
  inBreeding: boolean;
  keywords: string[];
  grantedKeywords: string[];
  activatableEffectsJson?: string;
  attackablePermanentIds: string[];
  canAttackPlayer: boolean;
}

export interface PlayerView {
  seat: Seat;
  displayName?: string;
  hand?: CardView[];
  security?: CardView[];
  deckCount: number;
  eggDeckCount: number;
  handCount: number;
  securityCount: number;
  battleArea: PermanentView[];
  breeding?: PermanentView;
  trash: CardView[];
  hasMulliganed: boolean;
  lost: boolean;
}

export type Phase = "Active" | "Draw" | "Breeding" | "Main" | "End" | "None";

export interface CounterChoice {
  instanceId: string;
  effectKey: string;
  description: string;
  sourceCardId?: string;
}

export interface CombatWindowView {
  kind: "block" | "counter" | "alliance" | "evade" | "barrier";
  seat: Seat;
  attackerPermanentId: string;
  permanentId: string;
  eligiblePermanentIds: string[];
  eligibleCountersJson?: string;
  mustBlock: boolean;
}

export interface SeatView {
  phase: Phase;
  turnCount: number;
  turnSeat: Seat;
  /** Positive: the turn player's side of the gauge. */
  memory: number;
  players: PlayerView[];
  pendingDecision?: { decisionId: string; seat: Seat; kind: string; promptText: string };
  combatWindow?: CombatWindowView;
  gameOver: boolean;
  winnerSeat: number;
  /** Added by Command Table's session: who the engine is waiting on. */
  inputSeat: Seat | null;
  /** Added by Command Table's session: what the engine is resolving while no one may act. */
  engineBusy?: string[];
}

// ── Decisions and intents (Aegis protocol) ─────────────────────────────────────

export interface DecisionRequest {
  decisionId: string;
  seat: Seat;
  kind: "optional" | "chooseTargets" | "selectCards" | "orderCards" | "orderTriggers" | "chooseOption" | "mulligan";
  promptText: string;
  sourceCardId?: string;
  options?: {
    candidateInstanceIds?: string[];
    visibleInstanceIds?: string[];
    visibleCards?: { instanceId: string; cardId: string; artId?: string }[];
    min?: number;
    max?: number;
    choices?: string[];
    declineIndex?: number;
    triggerKeys?: string[];
    triggerCardIds?: string[];
    triggerDescriptions?: string[];
    effectText?: string;
  };
}

export type DecisionResponse =
  | { kind: "optional"; accept: boolean }
  | { kind: "chooseTargets"; instanceIds: string[] }
  | { kind: "selectCards"; instanceIds: string[] }
  | { kind: "orderCards"; order: string[] }
  | { kind: "orderTriggers"; order: string[] }
  | { kind: "chooseOption"; optionIndex: number };

export type AttackTarget = { kind: "player" } | { kind: "permanent"; permanentId: string };

export type Intent =
  | { type: "mulligan"; keep: boolean }
  | { type: "playCard"; instanceId: string }
  | { type: "digivolve"; permanentId: string; instanceId: string; useAlternateCost?: boolean; alternateRequirementIndex?: number }
  | { type: "hatchEgg" }
  | { type: "moveFromBreeding"; permanentId: string }
  | { type: "activateEffect"; sourceInstanceId: string; effectKey: string }
  | { type: "endPhase" }
  | { type: "attack"; attackerPermanentId: string; target: AttackTarget }
  | { type: "declareBlock"; blockerPermanentId: string }
  | { type: "declineBlock" }
  | { type: "respondCounter"; sourceInstanceId?: string; effectKey?: string }
  | { type: "respondAlliance"; allyPermanentId?: string }
  | { type: "respondEvade"; permanentId: string; accept: boolean }
  | { type: "respondBarrier"; permanentId: string; accept: boolean }
  | { type: "respondDecision"; decisionId: string; response: DecisionResponse }
  | { type: "surrender" };

export interface IntentResult {
  ok: boolean;
  reason?: string;
}

/** Engine events are shown in the log; only a few fields are read. */
export interface EngineEvent {
  kind: string;
  /** Its place in the match's log, which the page keeps only the end of. */
  seq?: number;
  [field: string]: unknown;
}

// ── Worker messages ────────────────────────────────────────────────────────────

export interface MatchSnapshot {
  /** Views for the seats people play (one for vs AI, both on one device). */
  views: Partial<Record<Seat, SeatView>>;
  decisions: Partial<Record<Seat, DecisionRequest>>;
  events: EngineEvent[];
  rejections: { seat: Seat; intent: string; reason: string }[];
  /** Card details for every card id seen so far that the page hasn't received yet. */
  cards: Record<string, CardInfo>;
}

export type WorkerRequest =
  | { id: number; type: "decks" }
  | { id: number; type: "cards"; cardIds: string[] }
  | { id: number; type: "start"; seed: number; seats: [SeatSetup, SeatSetup] }
  | { id: number; type: "submit"; seat: Seat; intent: Intent }
  | { id: number; type: "end" }
  | { id: number; type: "log" }
  | { id: number; type: "searchCards"; query: CardSearch }
  | { id: number; type: "checkDeck"; deck: Decklist }
  | { id: number; type: "importDeck"; text: string }
  | { id: number; type: "exportDeck"; deck: Decklist & { name?: string } };

/** A deck as the engine reads it: 50 main-deck card ids and up to 5 Digi-Eggs. */
export interface Decklist {
  mainDeck: string[];
  eggDeck: string[];
}

export interface CardSearch {
  text?: string;
  colors?: string[];
  kinds?: ("Digimon" | "Tamer" | "Option" | "DigiEgg")[];
  levels?: number[];
  set?: string;
  offset?: number;
  limit?: number;
}

export interface CardSearchResult {
  total: number;
  cards: CardInfo[];
}

/** The engine's verdict on a deck (Aegis's deck validator). */
export interface DeckCheck {
  ok: boolean;
  reason?: string;
  mainCount: number;
  eggCount: number;
  copyLimits: Record<string, number>;
}

export interface DeckImport extends Decklist {
  skipped: number;
  trimmed: number;
}

/** Everything needed to replay a match in Node: `node games/digimon/build.mjs --replay <file>`. */
export interface MatchLog {
  seed: number;
  seats: unknown[];
  intents: { seat: Seat; intent: Intent }[];
}

export type WorkerMessage =
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string }
  | { type: "snapshot"; snapshot: MatchSnapshot };
