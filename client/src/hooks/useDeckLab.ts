import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { getSharedAdapter } from "../adapter/wasm-adapter";
import { FORMAT_REGISTRY } from "../data/formatRegistry";
import { buildLocalAiDeckList } from "../providers/GameProvider";
import { expandParsedDeck, type ParsedDeck } from "../services/deckParser";
import { DEFAULT_PILE_SOURCE } from "../services/pileSource";
import { AI_DECK_RANDOM } from "../stores/preferencesStore";
import type { CommanderBracket, ComboDeclaration } from "../types/bracket";
import type { ColorSources, Goldfish, PodGame } from "../types/deckLab";
import { UNDECLARED_COMBO } from "../types/bracket";

/** Engine colour sources and goldfish odds for one saved deck. */
export function useDeckLabReadings(deck: ParsedDeck, commanders: string[]) {
  const [colorSources, setColorSources] = useState<ColorSources | null>(null);
  const [goldfish, setGoldfish] = useState<Goldfish | null>(null);
  useEffect(() => {
    let live = true;
    const expanded = expandParsedDeck(deck);
    const request = {
      commander: commanders,
      main_deck: expanded.main_deck,
      sideboard: expanded.sideboard,
      companion: expanded.companion,
      signature_spell: expanded.signature_spell,
      combo_declaration: UNDECLARED_COMBO,
    };
    const adapter = getSharedAdapter();
    // A failed reading leaves its panel on "not available"; the rest of the page still works.
    adapter.deckColorSources(request).then((r) => live && setColorSources(r), () => {});
    adapter.goldfish(request).then((r) => live && setGoldfish(r), () => {});
    return () => {
      live = false;
    };
  }, [deck, commanders]);
  return { colorSources, goldfish };
}

const POD_PLAYERS = 4;
const POD_DIFFICULTY = "Medium";
// A game still going after this many AI actions counts as no result.
const POD_ACTION_CAP = 20_000;

export type PodBatchState = "idle" | "picking" | "playing" | "error";

/**
 * Plays AI-only Commander pods one at a time in the engine worker: seat 0 is
 * this deck, the other seats are AI decks picked the way a normal AI game picks
 * them. Each game blocks the worker, so the batch runs only on request.
 */
export function usePodBatch(deck: ParsedDeck, bracket: CommanderBracket | null, combo: ComboDeclaration) {
  const { t } = useTranslation(["game", "multiplayer"]);
  const [games, setGames] = useState<PodGame[]>([]);
  const [state, setState] = useState<PodBatchState>("idle");
  const stopRef = useRef(false);

  const run = useCallback(
    async (count: number) => {
      stopRef.current = false;
      setState("picking");
      try {
        const commander = FORMAT_REGISTRY.find((entry) => entry.format === "Commander")!.default_config;
        const deckList = await buildLocalAiDeckList(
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
        setState("playing");
        for (let i = 0; i < count && !stopRef.current; i++) {
          const game = await getSharedAdapter().playAiPodGame({
            deck_list: deckList,
            players: POD_PLAYERS,
            seed: Math.floor(Math.random() * 2 ** 32),
            difficulty: POD_DIFFICULTY,
            action_cap: POD_ACTION_CAP,
          });
          if (game) setGames((played) => [...played, game]);
        }
        setState("idle");
      } catch {
        setState("error");
      }
    },
    [t, deck, bracket, combo],
  );

  const stop = useCallback(() => {
    stopRef.current = true;
  }, []);

  return { games, state, run, stop };
}
