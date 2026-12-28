import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import type { FormatConfig, FormatGroup, GameFormat, MatchType } from "../adapter/types";
import { U8_MAX } from "../adapter/types";
import {
  formatMetadata,
  formatSuppliesDeck,
  isArchenemyFamilyFormat,
  isPlanechaseFamilyFormat,
  isSetupFormat,
  SETUP_FORMATS,
} from "../data/formatRegistry";
import { useAudioContext } from "../audio/useAudioContext";
import { loopDetectionModeToQuery } from "../game/loopDetectionMode";
import { ScreenChrome } from "../components/chrome/ScreenChrome";
import { AiOpponentConfig } from "../components/menu/AiOpponentConfig";
import { HordeDeckSelector } from "../components/setup/HordeDeckSelector";
import { hordeMinimumPlayers } from "../data/challengeDeckRegistry";
import type { ChallengeDeck } from "../adapter/types";
import {
  catalogRequestKey,
  useAiDeckCatalog,
  useSettledAiCatalog,
} from "../services/aiDeckCatalog";
import { PileSourceChoice } from "../components/menu/PileSourceChoice";
import { FormatPicker } from "../components/menu/FormatPicker";
import { MenuParticles } from "../components/menu/MenuParticles";
import { MenuPanel, MenuShell } from "../components/menu/MenuShell";
import { useSectionEyebrow } from "../components/chrome/sectionEyebrow";
import { MyDecks } from "../components/menu/MyDecks";
import { QuickDeckList } from "../components/setup/QuickDeckList";
import { RollDeckDialog } from "../components/setup/RollDeckDialog";
import { getRepresentativeDeckVisual } from "../components/menu/deckHelpers";
import { useCardImage } from "../hooks/useCardImage";
import { IntegerField } from "../components/ui/IntegerField";
import { ModalPanelShell } from "../components/ui/ModalPanelShell";
import { cappedMatchType, useBestOfThreeCeiling } from "../components/lobby/HostSetup";
import { menuButtonClass } from "../components/menu/buttonStyles";
import {
  ACTIVE_DECK_KEY,
  getDeckMeta,
  isRandomDeckSelection,
  loadSavedDeckBracket,
  touchDeckPlayed,
} from "../constants/storage";
import { withSavedDeckLibraryOrSkip } from "../services/savedDeckTransaction";
import { noteDeckLaunch } from "../services/deckRecords";
import { BRACKET_LABEL } from "../types/bracket";
import { effectiveAiDifficulty, isDeckCedhLegal } from "../services/cedhLock";
import { canAttemptNativeEngine } from "../services/nativeEngine";
import { FORMAT_DEFAULTS } from "../stores/multiplayerStore";
import { usePreferencesStore } from "../stores/preferencesStore";
import type { SelectableAiDifficulty } from "../constants/ai";
import { useCardDataStore } from "../stores/cardDataStore";
import { launchAiGame } from "../services/aiGameLaunch";
import type { DeckCompatibilityResult } from "../services/deckCompatibility";
import { DEFAULT_PILE_CHOICE, pileSourceParam, type PileChoice } from "../services/pileSource";

// --- Format trigger styling ---
//
// The trigger is the same chip primitive that LobbyView already uses
// (bg-black/18 ring-1 ring-white/10 + kicker label + value). Group color
// shows up only as a small accent dot — the system rule is tone-on-fill
// or tone-on-text, never tone-on-border, so a tinted-border chip would
// have been a one-off here. Format selection opens the rich FormatPicker
// modal; the chip is just the trigger.

const GROUP_DOT_TONE: Record<FormatGroup, string> = {
  Constructed: "bg-indigo-300",
  Commander: "bg-amber-300",
  Limited: "bg-emerald-300",
  Multiplayer: "bg-emerald-300",
};

/** One-click table setups. `players` is clamped to the format's own range;
 *  `difficulty` (when set) applies to every AI seat. */
interface SetupPreset {
  id: "commanderPod" | "standardDuel" | "brawlDuel" | "practice";
  format: GameFormat | null;
  players: number;
  difficulty?: SelectableAiDifficulty;
}

const SETUP_PRESETS: readonly SetupPreset[] = [
  { id: "commanderPod", format: "Commander", players: 4 },
  { id: "standardDuel", format: "Standard", players: 2 },
  { id: "brawlDuel", format: "Brawl", players: 2 },
  { id: "practice", format: null, players: 2, difficulty: "Easy" },
];

function setupDefaults(format: GameFormat): FormatConfig | null {
  const metadata = formatMetadata(format);
  if (!metadata || !isSetupFormat(metadata)) return null;
  return metadata.default_config;
}

// --- Component ---

export function GameSetupPage() {
  const sectionEyebrow = useSectionEyebrow("play");
  const { t } = useTranslation(["game", "common", "menu"]);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  useAudioContext("menu");

  // Warm the shared card DB on mount so deck compat checks below are instant.
  // Idempotent — a no-op if the menu already warmed; closes the deep-link hole
  // when navigating straight to /setup.
  const cardStatus = useCardDataStore((s) => s.status);
  useEffect(() => {
    void useCardDataStore.getState().warm();
  }, []);

  // Format picker modal -- opened by the hero chip below the title. Mobile
  // gets a full-screen sheet via <ModalPanelShell>; desktop centers it.
  const [formatPickerOpen, setFormatPickerOpen] = useState(false);
  const [browseAllDecks, setBrowseAllDecks] = useState(false);
  const [moreRulesOpen, setMoreRulesOpen] = useState(false);
  const formatPickerTriggerRef = useRef<HTMLButtonElement>(null);

  // Format & config state
  const [selectedFormat, setSelectedFormat] = useState<GameFormat | null>(null);
  const [formatConfig, setFormatConfig] = useState<FormatConfig | null>(null);
  const [playerCount, setPlayerCount] = useState(2);
  const [matchType, setMatchType] = useState<MatchType>("Bo1");
  const ceiling = useBestOfThreeCeiling(formatConfig?.format ?? null);
  const effectiveMatchType = cappedMatchType(matchType, ceiling);
  const bo3Disabled = playerCount !== 2 || ceiling !== "Bo3";
  // CR 733.2a: combo (infinite-loop) detector opt-in, chosen here at creation and
  // immutable once the game starts. Available at every player count.
  const loopDetection = usePreferencesStore((s) => s.lastLoopDetection);
  const setLoopDetection = usePreferencesStore((s) => s.setLastLoopDetection);
  const [activeDeckName, setActiveDeckName] = useState<string | null>(null);
  // We only ever read the active deck's compat (see `selectedCompat` below),
  // so MyDecks pushes up just that one entry instead of the entire map. Holding
  // the full map here previously caused a re-render every time *any* deck's
  // compat scanner result arrived — ~10/sec storm on the deck-select screen.
  const [selectedCompat, setSelectedCompat] = useState<DeckCompatibilityResult | null>(null);
  const [firstPlayer, setFirstPlayer] = useState<"random" | "play" | "draw">("random");
  const [legalAiDeckCount, setLegalAiDeckCount] = useState<number | null>(null);
  // One legal-catalog analysis shared by the AI seats and the human pool's
  // bracket base (per-deck legality + bracket estimates run sequentially, so a
  // second call would double the "Analyzing decks" pass).
  const aiCatalog = useAiDeckCatalog({
    selectedFormat: formatConfig?.format,
    selectedMatchType: effectiveMatchType,
  });
  // Last settled catalog for the human pool, bound to the format/match
  // request that produced it: inventory rescans within the same request keep
  // the previous legal universe until the fresh one lands, while a parameter
  // change (or a failed new request) exposes nothing rather than a stale
  // differently-keyed snapshot.
  const settledAiCatalog = useSettledAiCatalog(
    aiCatalog,
    catalogRequestKey(formatConfig?.format, effectiveMatchType),
  );
  const [pile, setPile] = useState<PileChoice>(DEFAULT_PILE_CHOICE);
  // A pile is picked for one format; any format change returns to the default pile.
  const [pileFormat, setPileFormat] = useState(selectedFormat);
  if (pileFormat !== selectedFormat) {
    setPileFormat(selectedFormat);
    setPile(DEFAULT_PILE_CHOICE);
  }
  const [setupError, setSetupError] = useState<string | null>(() => {
    const state = location.state as { setupError?: string } | null;
    return state?.setupError ?? null;
  });

  // Preferences (persisted)
  const lastFormat = usePreferencesStore((s) => s.lastFormat);
  const lastMatchType = usePreferencesStore((s) => s.lastMatchType);
  const lastPlayerCount = usePreferencesStore((s) => s.lastPlayerCount);
  const setLastFormat = usePreferencesStore((s) => s.setLastFormat);
  const setLastMatchType = usePreferencesStore((s) => s.setLastMatchType);
  const setLastPlayerCount = usePreferencesStore((s) => s.setLastPlayerCount);
  const hordeChallengeDeck = usePreferencesStore((s) => s.hordeChallengeDeck);
  const setHordeChallengeDeck = usePreferencesStore((s) => s.setHordeChallengeDeck);

  // Restore last session on mount
  useEffect(() => {
    setActiveDeckName(localStorage.getItem(ACTIVE_DECK_KEY));

    // Allow direct format entry via ?format= search param
    const fmtParam = searchParams.get("format") as GameFormat | null;
    if (fmtParam && setupDefaults(fmtParam)) {
      applyFormat(fmtParam);
      return;
    }

    // Restore last-used format, or default to Commander
    const restoredLastFormat = lastFormat && setupDefaults(lastFormat) ? lastFormat : null;
    const fmt = restoredLastFormat ?? "Commander";
    const defaults = setupDefaults(fmt) ?? FORMAT_DEFAULTS.Commander;
    setSelectedFormat(fmt);
    setFormatConfig(defaults);
    // A co-Horde pick (e.g. Two Towers) stored from a prior session needs its
    // extra seats even if the saved count predates the pick.
    const restoredCount = restoredLastFormat ? lastPlayerCount : defaults.min_players;
    const restoreFloor =
      fmt === "Horde" ? hordeMinimumPlayers(usePreferencesStore.getState().hordeChallengeDeck) : 0;
    setPlayerCount(Math.max(restoredCount, restoreFloor));
    setMatchType(restoredLastFormat ? lastMatchType : "Bo1");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A picked archenemy seat strands when the table shrinks below it. Clamp to
  // the last seat (an AI seat in solo play), preserving the "someone else is
  // the archenemy" intent rather than silently handing the role to the player.
  // Guarded on the comparison so it settles after one correction.
  useEffect(() => {
    if (!formatConfig || !isArchenemyFamilyFormat(formatConfig.format)) return;
    const seat = formatConfig.archenemy_player ?? 0;
    if (seat >= playerCount) {
      setFormatConfig({ ...formatConfig, archenemy_player: playerCount - 1 });
    }
  }, [formatConfig, playerCount]);

  function applyFormat(format: GameFormat) {
    const defaults = setupDefaults(format);
    if (!defaults) return;
    setSelectedFormat(format);
    setFormatConfig(defaults);
    // The picked challenge deck may need co-Horde seats above the format's
    // own range — the engine rejects undersized tables, so fold the deck's
    // minimum into the fresh count rather than starting stranded.
    const deckFloor =
      format === "Horde"
        ? hordeMinimumPlayers(usePreferencesStore.getState().hordeChallengeDeck)
        : defaults.min_players;
    const count = Math.max(defaults.min_players, deckFloor);
    setPlayerCount(count);
    setLastFormat(format);
    setLastPlayerCount(count);
    if (count !== 2) {
      setMatchType("Bo1");
      setLastMatchType("Bo1");
    }
    setSetupError(null);
  }

  function handleHordeDeckChange(deck: ChallengeDeck) {
    setHordeChallengeDeck(deck);
    // Same stranded-table guard when the pick changes mid-setup: a co-Horde
    // deck needs extra seats the spinner would otherwise leave short.
    const minimum = hordeMinimumPlayers(deck);
    if (playerCount < minimum) {
      setPlayerCount(minimum);
      setLastPlayerCount(minimum);
      if (minimum !== 2) {
        setMatchType("Bo1");
        setLastMatchType("Bo1");
      }
    }
  }

  function applyPreset(preset: SetupPreset) {
    const format = preset.format ?? selectedFormat;
    if (!format) return;
    if (preset.format) applyFormat(preset.format);
    const defaults = setupDefaults(format);
    if (!defaults) return;
    const count = Math.min(defaults.max_players, Math.max(defaults.min_players, preset.players));
    setPlayerCount(count);
    setLastPlayerCount(count);
    if (count !== 2) {
      setMatchType("Bo1");
      setLastMatchType("Bo1");
    }
    if (preset.difficulty) {
      const prefs = usePreferencesStore.getState();
      prefs.ensureAiSeatCount(Math.max(1, count - 1));
      for (let seat = 0; seat < Math.max(1, count - 1); seat++) {
        prefs.setAiSeatDifficulty(seat, preset.difficulty);
      }
      if (prefs.cedhMode) prefs.setCedhMode(false);
    }
  }

  // useCallback so the prop identity passed to MyDecks/SavedDeckTile2 stays
  // stable across this component's re-renders. Without it, every commit here
  // creates fresh closures, which React 19's profiler explicitly flags on
  // SavedDeckTile2 as `onTileClick`/`onEditDeck` "Referentially unequal
  // function closure" — causing all visible deck tiles to re-render on every
  // parent commit.
  const [rollOpen, setRollOpen] = useState(false);
  const handleSelectDeck = useCallback((name: string) => {
    setActiveDeckName(name);
    localStorage.setItem(ACTIVE_DECK_KEY, name);
  }, []);

  const handleEditDeck = useCallback(
    (name: string) => {
      const returnTo = `${location.pathname}${location.search}`;
      const formatParam = selectedFormat ? `&format=${selectedFormat.toLowerCase()}` : "";
      navigate(
        `/deck-builder?deck=${encodeURIComponent(name)}${formatParam}&returnTo=${encodeURIComponent(returnTo)}`,
      );
    },
    [location.pathname, location.search, navigate, selectedFormat],
  );

  const handleStartAI = () => {
    if (!formatConfig) return;
    if (isPlanechaseFamilyFormat(formatConfig.format)) return;
    // Fixed-deck formats (Momir's Madness) supply the deck automatically, so an
    // active deck is not required to start.
    const suppliesDeck = formatSuppliesDeck(formatConfig.format);
    if (!activeDeckName && !suppliesDeck) return;
    if (!pile.legal) return;
    if (activeDeckName && !isRandomDeckSelection(activeDeckName)) void withSavedDeckLibraryOrSkip((txn) => touchDeckPlayed(txn, activeDeckName), "run-unguarded");
<<<<<<< ours
    // Fixed-deck formats play a supplied deck, not the saved one.
    noteDeckLaunch(suppliesDeck ? null : activeDeckName);
    const gameId = crypto.randomUUID();
=======
>>>>>>> theirs
    // Snapshot the per-seat AI config from preferences into the active-game
    // record. `AiOpponentConfig`'s `ensureAiSeatCount` effect normally syncs
    // the seat list before the user can click Start, but we re-invoke it
    // here defensively — zustand setters are synchronous, so this is a
    // no-op when the effect already ran and a correctness guarantee if the
    // click beat the effect to the commit boundary.
    const opponentCount = Math.max(1, playerCount - 1);
    const prefs = usePreferencesStore.getState();
    prefs.ensureAiSeatCount(opponentCount);
    const prefSeats = usePreferencesStore.getState().aiSeats.slice(0, opponentCount);
    // cEDH is a table-wide toggle, not a per-seat difficulty: when it's on,
    // every seat's engine difficulty resolves to "CEDH" (the per-seat value is
    // preserved in prefs for when cEDH is turned off).
    const cedhMode = prefs.cedhMode;
    const aiSeats = prefSeats.map((s) => ({
      difficulty: effectiveAiDifficulty(s.difficulty, cedhMode),
      deckId: s.deckId === "Random" ? null : s.deckId,
    }));
    const headDifficulty = aiSeats[0]?.difficulty ?? "Medium";
    // Clamp a stranded archenemy seat at the submit boundary too: the
    // effect above normally corrects it live, but a click that beats the
    // effect to the commit boundary must not submit a past-the-edge seat.
    const submitConfig =
      isArchenemyFamilyFormat(formatConfig.format) &&
      (formatConfig.archenemy_player ?? 0) >= playerCount
        ? { ...formatConfig, archenemy_player: playerCount - 1 }
        : formatConfig;
    // The native server owns a fresh AI session and v1 deliberately has no
    // resume contract. Preserve the existing pointer only for the WASM route.
    const first = firstPlayer === "random" ? undefined : firstPlayer;
    const pileName = pileSourceParam(pile.source);
    const firstParam = first ? `&first=${first}` : "";
    // CR 733.2a: carry the creation-time combo-detector opt-in into the game URL;
    // GamePage projects it onto the local MatchConfig. Omitted = Off (engine default).
    const loopMode = loopDetectionModeToQuery(loopDetection);
    const loopParam = loopMode ? `&loop=${loopMode}` : "";
    // Horde: carry the picked challenge deck in the URL so it survives reload and
    // lands in the saved game record. GamePage applies it to the FormatConfig via
    // `withChallengeDeck` (which applies that deck's whole engine-resolved
    // configuration: HordeRuleset plus survivor deck-shape axes).
    const hordeDeckParam =
      formatConfig.format === "Horde" ? `&hordeDeck=${hordeChallengeDeck}` : "";
    const pileParam = pileName ? `&pile=${encodeURIComponent(pileName)}` : "";
    // The URL carries the format NAME only, so the edited config (starting
    // life) has to ride along out-of-band or GamePage re-derives it from
    // `FORMAT_DEFAULTS` and silently discards the edit. Router state — the
    // same channel `useBroker` uses — rather than a URL param, because the
    // native-engine route above deliberately writes no resume pointer.
    launchAiGame(navigate, {
      formatConfig: submitConfig,
      resume: !canAttemptNativeEngine(prefs.nativeEngineEnabled) || first
        ? { difficulty: headDifficulty, aiSeats, pile: pileName ?? undefined, first }
        : null,
      query: `difficulty=${headDifficulty}&format=${formatConfig.format}&players=${playerCount}&match=${effectiveMatchType.toLowerCase()}${loopParam}${firstParam}${pileParam}${hordeDeckParam}`,
    });
  };

  // Sidebar deck preview. `selectedCompat` is now state pushed up from MyDecks
  // (active-deck-only) rather than derived from a full compatibilities map.
  // Fixed-deck formats (Momir's Madness) supply both the player's deck and the
  // AI seats automatically (the engine synthesizes them), so the deck-selection
  // and AI-deck-availability gates do not apply.
  const suppliesDeck = selectedFormat ? formatSuppliesDeck(selectedFormat) : false;
  const formatSupportsAi = !isPlanechaseFamilyFormat(selectedFormat);
  const noDeckSelected = !suppliesDeck && !activeDeckName;
  const deckBlockedForSelectedFormat =
    !suppliesDeck && !isRandomDeckSelection(activeDeckName) && selectedCompat?.selected_format_compatible === false;
  // Horde: the AI seat plays the engine-supplied challenge deck (the Horde deck
  // is injected at game load), so — like a fixed-deck format — the user is not
  // required to provide a legal AI deck. Without this, the AI-deck catalog's
  // known-format filter drops every deck (none is tagged "Horde") and Start is
  // wrongly disabled.
  const aiDeckSuppliedByEngine = selectedFormat === "Horde";
  const noLegalAiDecks =
    !suppliesDeck && !aiDeckSuppliedByEngine && legalAiDeckCount === 0;
  // Block start only while the card DB is actively loading — not on `error`/`idle`,
  // since initializeGame awaits ensureCardDb itself and an errored warm must not
  // trap the user on this screen.
  const cardDataLoading = cardStatus === "loading";
  const cannotStartAi =
    !formatSupportsAi || noDeckSelected || deckBlockedForSelectedFormat || noLegalAiDecks || cardDataLoading || !pile.legal;

  // cEDH warning: shown when the human deck is not bracket 5 but the table is
  // in cEDH mode (all AI play cEDH).
  const cedhMode = usePreferencesStore((s) => s.cedhMode);
  const randomDeckSelected = isRandomDeckSelection(activeDeckName);
  const humanDeckBracket = activeDeckName && !randomDeckSelected ? loadSavedDeckBracket(activeDeckName) : null;
  const showCedhWarning =
    activeDeckName !== null &&
    !randomDeckSelected &&
    cedhMode &&
    !isDeckCedhLegal(humanDeckBracket);
  const representativeVisual = useMemo(
    () => (activeDeckName && !isRandomDeckSelection(activeDeckName) ? getRepresentativeDeckVisual(activeDeckName) : null),
    [activeDeckName],
  );
  const { src: deckArtSrc, advanceFailedSource: advanceFailedDeckArtSource } = useCardImage(
    representativeVisual?.name ?? "",
    { size: "art_crop", sourcePrinting: representativeVisual?.sourcePrinting },
  );

  // Display-only summaries of the choices already made on this page.
  const aiSeats = usePreferencesStore((s) => s.aiSeats);
  const opponentCount = Math.max(1, playerCount - 1);
  const formatLabel = selectedFormat ? (formatMetadata(selectedFormat)?.label ?? selectedFormat) : "";
  const deckLabel = randomDeckSelected ? t("gameSetup.quick.randomDeck") : (activeDeckName ?? "");
  const opponentsPhrase = (() => {
    const levels = new Set(
      aiSeats.slice(0, opponentCount).map((seat) => effectiveAiDifficulty(seat.difficulty, cedhMode)),
    );
    if (levels.size !== 1) return t("gameSetup.quick.opponentsMixed", { count: opponentCount });
    const [level] = levels;
    return t("gameSetup.quick.opponents", {
      count: opponentCount,
      difficulty: t(`menu:aiDifficulty.levels.${level}`),
    });
  })();
  const beginSummary = noDeckSelected
    ? t("gameSetup.quick.summaryNoDeck")
    : t("gameSetup.quick.summary", {
        deck: suppliesDeck ? t("gameSetup.quick.suppliedDeck") : deckLabel,
        opponents: opponentsPhrase,
        format: formatLabel,
        life: formatConfig?.starting_life ?? "",
        match: effectiveMatchType === "Bo3" ? t("gameSetup.quick.bestOfThree") : t("gameSetup.quick.bestOfOne"),
      });
  // Rematch: offered once the active saved deck has been played before.
  const activeDeckMeta = activeDeckName && !randomDeckSelected ? getDeckMeta(activeDeckName) : null;
  const activeRecord = activeDeckMeta?.record;
  const rematch = activeDeckMeta?.lastPlayedAt && formatConfig && !suppliesDeck
    ? {
        title: t("gameSetup.quick.rematchTitle", { format: formatLabel, deck: deckLabel, opponents: opponentsPhrase }),
        record: activeRecord && activeRecord.wins + activeRecord.losses + activeRecord.draws > 0
          ? activeRecord.draws > 0
            ? t("menu:deckTile.recordWithDraws", { wins: activeRecord.wins, losses: activeRecord.losses, draws: activeRecord.draws })
            : t("menu:deckTile.record", { wins: activeRecord.wins, losses: activeRecord.losses })
          : null,
      }
    : null;

  return (
    <div className="menu-scene relative flex min-h-screen flex-col overflow-hidden">
      <MenuParticles />
      <ScreenChrome onBack={() => navigate("/")} />
      <div className="menu-scene__vignette" />
      <div className="menu-scene__sigil menu-scene__sigil--left" />
      <div className="menu-scene__sigil menu-scene__sigil--right" />
      <div className="menu-scene__haze" />

      <MenuShell
        eyebrow={sectionEyebrow}
        sigil="play"
        title={t("gameSetup.title")}
        layout="stacked"
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-slate-400">
              {t("gameSetup.quick.presetsLabel")}
            </span>
            {SETUP_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="min-h-[44px] rounded-full border border-ember/40 bg-[#1b1229] px-4 text-sm font-semibold text-ember-text transition-colors hover:border-ember hover:bg-ember/10"
              >
                {t(`gameSetup.quick.preset.${preset.id}`)}
              </button>
            ))}
          </div>
        }
      >
        {/* Option B · one-screen quick start: an optional Rematch card, then the
            three decisions side by side (deck, opponents, rules), then one
            Begin bar. Every control below is the same one the page always had;
            only the arrangement changed. */}
        <div className="flex w-full flex-col gap-6">
          {rematch && (
            <section
              aria-labelledby="setup-rematch"
              className="flex flex-wrap items-center justify-between gap-5 rounded-[18px] border border-ember/55 bg-[#2a1a3a] px-6 py-5"
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-ember">
                  {t("gameSetup.quick.rematchEyebrow")}
                </span>
                <h2 id="setup-rematch" className="font-grimoire text-2xl font-semibold text-ember-text sm:text-[1.75rem]">
                  {rematch.title}
                </h2>
                {rematch.record && (
                  <span className="text-sm text-fg-muted">{t("gameSetup.quick.rematchRecord", { record: rematch.record })}</span>
                )}
              </div>
              <button
                type="button"
                onClick={handleStartAI}
                disabled={cannotStartAi}
                className={menuButtonClass({ tone: "emerald", size: "lg", disabled: cannotStartAi, className: "px-8" })}
              >
                {t("gameSetup.quick.rematchButton")}
              </button>
            </section>
          )}

          <div className="grid w-full grid-cols-1 items-start gap-5 lg:grid-cols-3">
            {/* 1 · Your spellbook */}
            <MenuPanel className="flex flex-col gap-3 px-5 py-5">
              <h2 className="font-grimoire text-2xl font-semibold text-ember-text">{t("gameSetup.quick.deckColumn")}</h2>
              {suppliesDeck ? (
                <p className="text-sm text-slate-400">{t("gameSetup.quick.deckSupplied")}</p>
              ) : (
                <QuickDeckList
                  activeDeckName={activeDeckName}
                  onSelect={handleSelectDeck}
                  onBrowseAll={() => setBrowseAllDecks((open) => !open)}
                  browseOpen={browseAllDecks}
                  selectedFormat={selectedFormat}
                  selectedMatchType={effectiveMatchType}
                />
              )}
              {/* The generator builds 100-card Commander decks, legal in Commander only. */}
              {!suppliesDeck && selectedFormat === "Commander" && (
                <>
                  <button
                    type="button"
                    onClick={() => setRollOpen(true)}
                    className={menuButtonClass({ tone: "amber", size: "sm", ghost: true, className: "self-start" })}
                  >
                    {t("menu:rollDeck.open")}
                  </button>
                  <RollDeckDialog
                    open={rollOpen}
                    onClose={() => setRollOpen(false)}
                    onPlay={(name) => {
                      handleSelectDeck(name);
                      setRollOpen(false);
                    }}
                  />
                </>
              )}
              {randomDeckSelected && (
                <p className="rounded-lg border border-indigo-300/25 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-100">
                  {t("gameSetup.deckPreview.randomDescription")}
                </p>
              )}
              {deckBlockedForSelectedFormat && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {selectedCompat.selected_format_reasons[0]
                    ?? t("gameSetup.deckNotLegal", { format: selectedFormat })}
                </div>
              )}
              {showCedhWarning && (
                <div
                  role="alert"
                  className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-2 text-xs text-yellow-200"
                >
                  {t("gameSetup.cedhWarning", {
                    bracket:
                      humanDeckBracket !== null
                        ? `${humanDeckBracket} (${BRACKET_LABEL[humanDeckBracket]})`
                        : t("gameSetup.cedhWarningUntagged"),
                  })}
                </div>
              )}
            </MenuPanel>

            {/* 2 · Opponents */}
            <MenuPanel className="flex flex-col gap-4 px-5 py-5">
              <h2 className="font-grimoire text-2xl font-semibold text-ember-text">{t("gameSetup.quick.opponentsColumn")}</h2>
              {formatConfig && !formatConfig.team_based && formatConfig.max_players > 2 && (
                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">{t("gameSetup.config.players")}</span>
                    <span className="text-sm font-medium text-white">{playerCount}</span>
                  </div>
                  <input
                    type="range"
                    min={
                      formatConfig.format === "Horde"
                        ? Math.max(
                            formatConfig.min_players,
                            hordeMinimumPlayers(hordeChallengeDeck),
                          )
                        : formatConfig.min_players
                    }
                    max={formatConfig.max_players}
                    value={playerCount}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setPlayerCount(next);
                      setLastPlayerCount(next);
                      if (next !== 2) {
                        setMatchType("Bo1");
                        setLastMatchType("Bo1");
                      }
                    }}
                    className="w-full"
                  />
                </label>
              )}

              {formatConfig && isArchenemyFamilyFormat(formatConfig.format) && (
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-slate-400">{t("gameSetup.config.archenemySeat")}</span>
                  <div className="flex flex-wrap gap-1 rounded-[10px] border border-gray-700 bg-gray-950/70 p-1">
                    {Array.from({ length: playerCount }, (_, seat) => (
                      <button
                        key={seat}
                        type="button"
                        onClick={() => setFormatConfig({ ...formatConfig, archenemy_player: seat })}
                        className={`min-w-0 flex-1 whitespace-nowrap rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                          (formatConfig.archenemy_player ?? 0) === seat
                            ? "bg-indigo-600 text-white"
                            : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                        }`}
                      >
                        {seat === 0
                          ? t("gameSetup.config.archenemyYou")
                          : t("gameSetup.config.archenemyOpponent", { number: seat })}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Horde: pick the self-piloting deck the survivors face. The AI
                  seat's library is engine-supplied, so this replaces the usual
                  AI deck selection for this format. */}
              {selectedFormat === "Horde" && (
                <HordeDeckSelector
                  value={hordeChallengeDeck}
                  onChange={handleHordeDeckChange}
                />
              )}

              {/* AI opponent configuration */}
              <AiOpponentConfig
                selectedFormat={formatConfig?.format}
                selectedMatchType={effectiveMatchType}
                opponentCount={Math.max(1, playerCount - 1)}
                onCandidateCountChange={setLegalAiDeckCount}
                catalog={aiCatalog}
              />
            </MenuPanel>

            {/* 3 · Rules */}
            <MenuPanel className="flex flex-col gap-3 px-5 py-5">
              <h2 className="font-grimoire text-2xl font-semibold text-ember-text">{t("gameSetup.quick.rulesColumn")}</h2>
              {(() => {
                const meta = selectedFormat ? formatMetadata(selectedFormat) : null;
                const dotTone = meta ? GROUP_DOT_TONE[meta.group] : "bg-white/30";
                return (
                  <button
                    ref={formatPickerTriggerRef}
                    type="button"
                    onClick={() => setFormatPickerOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={formatPickerOpen}
                    aria-label={
                      meta
                        ? t("gameSetup.formatChip.ariaLabel", { label: meta.label, group: meta.group })
                        : t("gameSetup.formatChip.ariaLabelEmpty")
                    }
                    className="group flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[8px] border border-white/10 bg-slate-950/72 px-4 py-2.5 transition-colors hover:border-white/20 hover:bg-slate-900/88"
                  >
                    <span className="text-[0.62rem] font-medium uppercase tracking-[0.22em] text-slate-500">
                      {t("gameSetup.formatChip.kicker")}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${dotTone}`} aria-hidden="true" />
                      <span className="text-base font-medium text-white">
                        {meta?.label ?? t("gameSetup.formatChip.choosePlaceholder")}
                      </span>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        className="h-4 w-4 text-slate-500 transition-colors group-hover:text-slate-300"
                        aria-hidden="true"
                      >
                        <path
                          fillRule="evenodd"
                          d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.06l3.71-3.83a.75.75 0 1 1 1.08 1.04l-4.25 4.39a.75.75 0 0 1-1.08 0L5.21 8.27a.75.75 0 0 1 .02-1.06Z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </span>
                  </button>
                );
              })()}

              {formatConfig && (
                <div className="flex flex-col gap-3">
                  <label className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">{t("gameSetup.config.startingLife")}</span>
                    <IntegerField
                      value={formatConfig.starting_life}
                      min={1}
                      onCommit={(starting_life) =>
                        setFormatConfig({ ...formatConfig, starting_life })
                      }
                      className="w-16 rounded-lg border border-gray-700 bg-gray-800/60 px-2 py-1 text-right text-sm text-white"
                    />
                  </label>

                  {formatConfig.commander_damage_threshold != null && (
                    <label className="flex items-center justify-between">
                      <span className="text-xs text-slate-400">{t("gameSetup.config.commanderDamage")}</span>
                      <IntegerField
                        value={formatConfig.commander_damage_threshold}
                        min={1}
                        onCommit={(commander_damage_threshold) =>
                          setFormatConfig({ ...formatConfig, commander_damage_threshold })
                        }
                        className="w-16 rounded-lg border border-gray-700 bg-gray-800/60 px-2 py-1 text-right text-sm text-white"
                      />
                    </label>
                  )}

                  <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-gray-700 bg-gray-950/70 p-1">
                    <button
                      type="button"
                      onClick={() => { setMatchType("Bo1"); setLastMatchType("Bo1"); }}
                      className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                        effectiveMatchType === "Bo1"
                          ? "bg-indigo-600 text-white"
                          : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                      }`}
                    >
                      BO1
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMatchType("Bo3"); setLastMatchType("Bo3"); }}
                      disabled={bo3Disabled}
                      className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                        effectiveMatchType === "Bo3"
                          ? "bg-indigo-600 text-white"
                          : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                      } ${bo3Disabled ? "cursor-not-allowed opacity-40" : ""}`}
                    >
                      BO3
                    </button>
                  </div>

<<<<<<< ours
=======
                  {/* CR 733.2a: combo (infinite-loop) detector opt-in, immutable once
                      the game starts. Offered at every player count (Commander infinites). */}
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-400" title={t("common:comboDetector.title")}>
                      {t("common:comboDetector.label")}
                    </span>
                    <div className="grid grid-cols-3 gap-1 rounded-[10px] border border-gray-700 bg-gray-950/70 p-1">
                      <button
                        type="button"
                        onClick={() => setLoopDetection({ type: "Off" })}
                        className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                          loopDetection.type === "Off"
                            ? "bg-indigo-600 text-white"
                            : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                        }`}
                      >
                        {t("common:comboDetector.off")}
                      </button>
                      <button
                        type="button"
                        title={t("common:comboDetector.interactiveTitle")}
                        onClick={() => setLoopDetection({ type: "Interactive" })}
                        className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                          loopDetection.type === "Interactive"
                            ? "bg-indigo-600 text-white"
                            : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                        }`}
                      >
                        {t("common:comboDetector.interactive")}
                      </button>
                      <button
                        type="button"
                        title={t("common:comboDetector.tournamentTitle")}
                        onClick={() => setLoopDetection({ type: "Tournament" })}
                        className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                          loopDetection.type === "Tournament"
                            ? "bg-indigo-600 text-white"
                            : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                        }`}
                      >
                        {t("common:comboDetector.tournament")}
                      </button>
                    </div>
                  </label>

>>>>>>> theirs
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-400">{t("gameSetup.config.whoGoesFirst")}</span>
                    <div className="grid grid-cols-3 gap-1 rounded-[10px] border border-gray-700 bg-gray-950/70 p-1">
                      {(["random", "play", "draw"] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setFirstPlayer(opt)}
                          className={`rounded-[7px] px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                            firstPlayer === opt
                              ? "bg-indigo-600 text-white"
                              : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                          }`}
                        >
                          {t(`gameSetup.config.firstPlayer.${opt}`)}
                        </button>
                      ))}
                    </div>
                  </label>

                  <button
                    type="button"
                    onClick={() => setMoreRulesOpen((open) => !open)}
                    aria-expanded={moreRulesOpen}
                    aria-controls="setup-more-rules"
                    className="flex min-h-[44px] items-center justify-between rounded-[10px] border border-dashed border-ember/45 px-3 text-xs font-semibold uppercase tracking-[0.12em] text-ember transition-colors hover:bg-ember/10"
                  >
                    {moreRulesOpen ? t("gameSetup.quick.fewerRules") : t("gameSetup.quick.moreRules")}
                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 transition-transform ${moreRulesOpen ? "rotate-180" : ""}`}>
                      <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.06l3.71-3.83a.75.75 0 1 1 1.08 1.04l-4.25 4.39a.75.75 0 0 1-1.08 0L5.21 8.27a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
                    </svg>
                  </button>

                  <div id="setup-more-rules" hidden={!moreRulesOpen} className="flex flex-col gap-3">
                    {formatConfig.poison_counter_threshold != null && (
                      <label className="flex items-center justify-between">
                        <span className="text-xs text-slate-400">{t("gameSetup.config.poisonCounters")}</span>
                        <IntegerField
                          value={formatConfig.poison_counter_threshold}
                          min={1}
                          max={U8_MAX}
                          onCommit={(poison_counter_threshold) =>
                            setFormatConfig({ ...formatConfig, poison_counter_threshold })
                          }
                          className="w-16 rounded-lg border border-gray-700 bg-gray-800/60 px-2 py-1 text-right text-sm text-white"
                        />
                      </label>
                    )}

                    {/* CR 732.2a: combo (infinite-loop) detector opt-in, immutable once
                        the game starts. Offered at every player count (Commander infinites). */}
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-slate-400" title={t("common:comboDetector.title")}>
                        {t("common:comboDetector.label")}
                      </span>
                      <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-gray-700 bg-gray-950/70 p-1">
                        <button
                          type="button"
                          onClick={() => setLoopDetection({ type: "Off" })}
                          className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                            loopDetection.type === "Off"
                              ? "bg-indigo-600 text-white"
                              : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                          }`}
                        >
                          {t("common:comboDetector.off")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLoopDetection({ type: "Interactive" })}
                          className={`rounded-[7px] px-3 py-1.5 text-xs font-medium transition-colors ${
                            loopDetection.type === "Interactive"
                              ? "bg-indigo-600 text-white"
                              : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200"
                          }`}
                        >
                          {t("common:comboDetector.interactive")}
                        </button>
                      </div>
                    </label>
                  </div>

                  <PileSourceChoice
                    format={selectedFormat}
                    value={pile.source}
                    onChange={setPile}
                  />

                  {formatConfig.commander_damage_threshold != null && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      {t("gameSetup.commanderNote", {
                        threshold: formatConfig.commander_damage_threshold,
                      })}
                    </div>
                  )}
                </div>
              )}
            </MenuPanel>
          </div>

          {/* The full library, for decks past the quick list. Always mounted:
              it evaluates the active deck's legality for the gates above. */}
          <div hidden={!browseAllDecks || suppliesDeck}>
            <MyDecks
              mode="select"
              selectedFormat={selectedFormat ?? undefined}
              selectedMatchType={effectiveMatchType}
              onSelectDeck={handleSelectDeck}
              onEditDeck={handleEditDeck}
              activeDeckName={activeDeckName}
              randomSelectionMode="defer"
              bare
              onActiveDeckCompatChange={setSelectedCompat}
              aiCatalog={settledAiCatalog}
            />
          </div>

          {/* Begin bar: one sentence of what will happen, and the one action. */}
          <MenuPanel className="flex flex-col gap-3 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                {deckArtSrc && !randomDeckSelected && (
                  <img
                    src={deckArtSrc}
                    alt=""
                    className="h-14 w-24 shrink-0 rounded-[8px] object-cover ring-1 ring-ember/40"
                    onError={() => advanceFailedDeckArtSource?.(deckArtSrc)}
                  />
                )}
                <p className="min-w-0 text-base text-ember-text">{beginSummary}</p>
              </div>
              <button
                onClick={handleStartAI}
                disabled={cannotStartAi}
                className={menuButtonClass({
                  tone: "emerald",
                  size: "lg",
                  disabled: cannotStartAi,
                  className: "px-8 text-center",
                })}
              >
                {playerCount > 2
                  ? t("gameSetup.startMatchWithOpponents", { count: playerCount - 1 })
                  : t("gameSetup.startMatch")}
              </button>
            </div>

            {setupError && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {setupError}
              </div>
            )}

            {noLegalAiDecks && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {formatConfig?.format
                  ? t("gameSetup.noLegalAiDecks.withFormat", { format: formatConfig.format })
                  : t("gameSetup.noLegalAiDecks.generic")}
              </div>
            )}

            {!formatSupportsAi && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {t("gameSetup.aiUnsupportedFormat", { format: selectedFormat })}
              </div>
            )}
          </MenuPanel>
        </div>
      </MenuShell>

      <ModalPanelShell
        open={formatPickerOpen}
        eyebrow={t("gameSetup.eyebrow")}
        title={t("gameSetup.formatPicker.title")}
        subtitle={t("gameSetup.formatPicker.subtitle")}
        onClose={() => setFormatPickerOpen(false)}
        returnFocusRef={formatPickerTriggerRef}
        maxWidthClassName="max-w-3xl"
        bodyClassName="overflow-y-auto px-4 pt-4 lg:px-6 lg:pt-6"
      >
        <div className="pb-4 lg:pb-6">
          <FormatPicker
            formats={SETUP_FORMATS}
            onFormatSelect={(format) => {
              applyFormat(format);
              setFormatPickerOpen(false);
            }}
          />
        </div>
      </ModalPanelShell>
    </div>
  );
}
