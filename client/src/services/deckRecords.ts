/**
 * Per-deck win/loss tracking.
 *
 * A launch surface (Proving Grounds, the online table) notes the saved deck it
 * is starting with; the first game state of the next new game binds that game
 * to the deck; when the engine reports `GameOver`, the bound deck's record is
 * updated from the engine-provided winner. Results live in deck metadata, so
 * they are backed up and synced with the account like the deck itself.
 *
 * The bindings are transient device state (never synced): a game played to
 * the end is recorded once, on the device that played it. A game abandoned
 * before `GameOver` records nothing.
 */
import {
  isRandomDeckSelection,
  recordDeckResult,
  type DeckGameOutcome,
} from "../constants/storage";
import { getPlayerId } from "../hooks/usePlayerId";
import { useGameStore, type GameMode } from "../stores/gameStore";
import { withSavedDeckLibraryOrSkip } from "./savedDeckTransaction";

const BINDINGS_KEY = "phase-deck-record-bindings";
/** A noted launch only binds a game that starts soon after it. */
const PENDING_TTL_MS = 10 * 60 * 1000;
/** Keep the binding table small; old unfinished games fall off the end. */
const MAX_BINDINGS = 40;

interface Bindings {
  pending?: { deck: string; at: number };
  /** gameId → deck name, oldest first. `null` marks a game already recorded. */
  games: [string, string | null][];
}

function load(): Bindings {
  try {
    const raw = localStorage.getItem(BINDINGS_KEY);
    if (!raw) return { games: [] };
    const parsed = JSON.parse(raw) as Partial<Bindings>;
    return {
      pending: parsed.pending,
      games: Array.isArray(parsed.games) ? parsed.games : [],
    };
  } catch {
    return { games: [] };
  }
}

function save(bindings: Bindings): void {
  try {
    localStorage.setItem(BINDINGS_KEY, JSON.stringify({
      ...bindings,
      games: bindings.games.slice(-MAX_BINDINGS),
    }));
  } catch {
    // Storage full or unavailable: the record is best-effort.
  }
}

/** Note the saved deck a game is about to start with. A random or missing
 *  deck clears any earlier note so it cannot bind the wrong game. */
export function noteDeckLaunch(deckName: string | null | undefined): void {
  const bindings = load();
  if (!deckName || isRandomDeckSelection(deckName)) delete bindings.pending;
  else bindings.pending = { deck: deckName, at: Date.now() };
  save(bindings);
}

/** Bind a newly started game to the noted deck. A game already bound (a
 *  reconnect or a resumed game) keeps its original deck. */
export function bindGameToNotedDeck(gameId: string, now: number = Date.now()): void {
  const bindings = load();
  if (bindings.games.some(([id]) => id === gameId)) return;
  const pending = bindings.pending;
  if (!pending || now - pending.at > PENDING_TTL_MS) return;
  bindings.games.push([gameId, pending.deck]);
  delete bindings.pending;
  save(bindings);
}

/** Claim the deck bound to a finished game, marking it recorded so a reload
 *  of the results screen cannot count the game twice. */
export function claimGameDeck(gameId: string): string | null {
  const bindings = load();
  const entry = bindings.games.find(([id]) => id === gameId);
  if (!entry || entry[1] === null) return null;
  const deck = entry[1];
  entry[1] = null;
  save(bindings);
  return deck;
}

/** The local player's outcome from the engine's `GameOver` winner. */
export function outcomeFor(winner: number | null, localPlayer: number): DeckGameOutcome {
  if (winner === null) return "draw";
  return winner === localPlayer ? "win" : "loss";
}

/** Who the game was against. Hot-seat and draft games are neither. */
function opponentKind(mode: GameMode | null): "ai" | "people" | undefined {
  switch (mode) {
    case "ai":
    case "native-ai":
      return "ai";
    case "online":
    case "p2p-host":
    case "p2p-join":
      return "people";
    default:
      return undefined;
  }
}

let installed = false;

/** Subscribe once to game start and game end. Spectated games never count. */
export function installDeckRecordTracking(): void {
  if (installed) return;
  installed = true;

  useGameStore.subscribe(
    (s) => s.gameState,
    (gameState) => {
      if (!gameState) return;
      const { gameId, gameMode } = useGameStore.getState();
      if (gameId === null || gameMode === "spectate") return;
      bindGameToNotedDeck(gameId);
    },
  );

  useGameStore.subscribe(
    (s) => s.waitingFor,
    (waitingFor) => {
      if (!waitingFor || waitingFor.type !== "GameOver") return;
      const { gameId, gameMode } = useGameStore.getState();
      if (gameId === null || gameMode === "spectate") return;
      const deck = claimGameDeck(gameId);
      if (!deck) return;
      const outcome = outcomeFor(waitingFor.data.winner, getPlayerId());
      void withSavedDeckLibraryOrSkip((txn) => recordDeckResult(txn, deck, outcome, undefined, opponentKind(gameMode)), "run-unguarded");
    },
  );
}
