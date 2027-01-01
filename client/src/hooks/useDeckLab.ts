import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { GameFormat } from "../adapter/types";
import { getSharedAdapter } from "../adapter/wasm-adapter";
import { recordDeckLabGame } from "../constants/storage";
import { FORMAT_REGISTRY } from "../data/formatRegistry";
import { buildLocalAiDeckList } from "../providers/GameProvider";
import { evaluateDeckCompatibility, type DeckCompatibilityResult } from "../services/deckCompatibility";
import { expandParsedDeck, type ParsedDeck } from "../services/deckParser";
import { deckVersion } from "../services/deckStats";
import { DEFAULT_PILE_SOURCE } from "../services/pileSource";
import { withSavedDeckLibraryOrSkip } from "../services/savedDeckTransaction";
import { AI_DECK_RANDOM } from "../stores/preferencesStore";
import type { BracketDeckRequest, CommanderBracket, ComboDeclaration } from "../types/bracket";
import type { ColorSources, DeckToken, Goldfish, PodBatchGame } from "../types/deckLab";
import { UNDECLARED_COMBO } from "../types/bracket";

/** The engine's support reading for one saved deck; `failed` when it couldn't be read. */
export function useDeckSupport(deck: ParsedDeck, format: GameFormat | undefined) {
  const [support, setSupport] = useState<DeckCompatibilityResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSupport(null);
    setFailed(false);
    evaluateDeckCompatibility(deck, { selectedFormat: format }).then(
      (result) => live && setSupport(result),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [deck, format]);
  return { support, failed };
}

/** One saved deck as the engine's whole-deck readings take it. */
export function deckReadingRequest(deck: ParsedDeck, commanders: string[]): BracketDeckRequest {
  const expanded = expandParsedDeck(deck);
  return {
    commander: commanders,
    main_deck: expanded.main_deck,
    sideboard: expanded.sideboard,
    companion: expanded.companion,
    signature_spell: expanded.signature_spell,
    combo_declaration: UNDECLARED_COMBO,
  };
}

/** Engine colour sources, goldfish odds and tokens for one saved deck. */
export function useDeckLabReadings(deck: ParsedDeck, commanders: string[]) {
  const [colorSources, setColorSources] = useState<ColorSources | null>(null);
  const [goldfish, setGoldfish] = useState<Goldfish | null>(null);
  const [tokens, setTokens] = useState<DeckToken[] | null>(null);
  useEffect(() => {
    let live = true;
    const request = deckReadingRequest(deck, commanders);
    const adapter = getSharedAdapter();
    // A failed reading leaves its panel on "not available"; the rest of the page still works.
    adapter.deckColorSources(request).then((r) => live && setColorSources(r), () => {});
    adapter.goldfish(request).then((r) => live && setGoldfish(r), () => {});
    adapter.deckTokens(request).then((r) => live && setTokens(r), () => {});
    return () => {
      live = false;
    };
  }, [deck, commanders]);
  return { colorSources, goldfish, tokens };
}

const POD_PLAYERS = 4;
const POD_DIFFICULTY = "Medium";
// A game still going after this many AI actions counts as no result.
const POD_ACTION_CAP = 20_000;

export type PodBatchState = "idle" | "picking" | "playing" | "error";

type PodDecks = Awaited<ReturnType<typeof buildLocalAiDeckList>>;

interface PodBatch {
  /** The four decks every game in `games` was played with. */
  decks: PodDecks | null;
  games: PodBatchGame[];
}

const EMPTY_BATCH: PodBatch = { decks: null, games: [] };

/**
 * Plays AI-only Commander pods one at a time in the engine worker: seat 0 is
 * this deck, the other seats are AI decks picked the way a normal AI game picks
 * them. The opponents are picked once and kept, so every game on the page was
 * played under the same conditions; `reset` drops them together with the games.
 * Each game blocks the worker, so the batch runs only on request, and its result
 * is kept with the saved deck `name`.
 */
export function usePodBatch(name: string, deck: ParsedDeck, bracket: CommanderBracket | null, combo: ComboDeclaration) {
  const { t } = useTranslation(["game", "multiplayer"]);
  const [batch, setBatch] = useState<PodBatch>(EMPTY_BATCH);
  const [state, setState] = useState<PodBatchState>("idle");
  /** Games still to play in this run, and this device's mean time per game in the run so far. */
  const [remaining, setRemaining] = useState(0);
  const [msPerGame, setMsPerGame] = useState<number | null>(null);
  const stopRef = useRef(false);

  // Leaving the page ends the run after the current game.
  useEffect(() => () => {
    stopRef.current = true;
  }, []);

  const run = useCallback(
    async (count: number) => {
      stopRef.current = false;
      setRemaining(count);
      setMsPerGame(null);
      try {
        let decks = batch.decks;
        if (!decks) {
          setState("picking");
          const commander = FORMAT_REGISTRY.find((entry) => entry.format === "Commander")!.default_config;
          decks = await buildLocalAiDeckList(
            t,
            deck,
            POD_PLAYERS,
            commander,
            "Bo1",
            bracket,
            combo,
            DEFAULT_PILE_SOURCE,
            Array.from({ length: POD_PLAYERS - 1 }, () => ({ difficulty: POD_DIFFICULTY, deckId: AI_DECK_RANDOM })),
          );
          setBatch({ decks, games: [] });
        }
        setState("playing");
        const started = performance.now();
        for (let i = 0; i < count && !stopRef.current; i++) {
          const seed = Math.floor(Math.random() * 2 ** 32);
          const game = await getSharedAdapter().playAiPodGame({
            deck_list: decks,
            players: POD_PLAYERS,
            seed,
            difficulty: POD_DIFFICULTY,
            action_cap: POD_ACTION_CAP,
          });
          // No card database: nothing was played, and trying again can't help.
          if (!game) throw new Error("card database unavailable");
          const withheld = game.unsupported_cards.length > 0;
          const result = { counted: !withheld && game.winner !== null, won: game.winner === 0, withheld };
          // Best effort: a library another tab holds skips the save, never the batch.
          await withSavedDeckLibraryOrSkip((txn) => recordDeckLabGame(txn, name, deckVersion(deck), result), "run-unguarded").catch(() => {});
          setBatch((current) => ({ ...current, games: [...current.games, { ...game, seed }] }));
          setRemaining(count - i - 1);
          setMsPerGame((performance.now() - started) / (i + 1));
        }
        setState("idle");
      } catch {
        setState("error");
      }
    },
    [t, name, deck, bracket, combo, batch.decks],
  );

  const stop = useCallback(() => {
    stopRef.current = true;
  }, []);

  const reset = useCallback(() => setBatch(EMPTY_BATCH), []);

  const opponents = batch.decks
    ? [batch.decks.opponent, ...(batch.decks.ai_decks ?? [])].map((seat) => seat.commander.join(" + "))
    : [];
  const msLeft = state === "playing" && msPerGame !== null ? msPerGame * remaining : null;

  return { games: batch.games, opponents, state, msLeft, run, stop, reset };
}
