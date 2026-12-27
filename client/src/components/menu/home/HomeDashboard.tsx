import type { ParseKeys } from "i18next";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { isAiDifficulty } from "../../../constants/ai";
import { ACTIVE_DECK_KEY, isRandomDeckSelection } from "../../../constants/storage";
import { START_ICONS } from "../../../games/shared/start/startIcons";
import { CollectorCrest } from "../../brand/Emblems";
import { CardShopLink } from "../../hub/CardShopLink";
import { MenuShell } from "../MenuShell";
import { ManaSymbol } from "../../mana/ManaSymbol";
import { useCardImage } from "../../../hooks/useCardImage";
import { useResumables } from "../../../hooks/useResumables";
import { useCardDataStore } from "../../../stores/cardDataStore";
import { usePreferencesStore } from "../../../stores/preferencesStore";
import { evaluateDeckCompatibility } from "../../../services/deckCompatibility";
import {
  getDeckCardCount,
  getDeckColorIdentity,
  getDeckColorIdentityPips,
  getRepresentativeDeckVisual,
  loadDeck,
} from "../deckHelpers";

interface ArcanaDef {
  key: string;
  /** Roman numeral printed at the head of the card. */
  numeral: string;
  to: string;
  /** Section icon file under `/icons/sections/`. */
  icon: string;
  /** Grimoire name (`navThemed.*`). */
  themedKey: ParseKeys<"menu">;
  /** Plain word for the destination. */
  plainKey: ParseKeys<"menu">;
  descKey: ParseKeys<"menu">;
  /** Needs card data loaded before it can be entered. */
  gated: boolean;
}

const ARCANA: ArcanaDef[] = [
  { key: "setup", numeral: "I", to: "/setup", icon: "play", themedKey: "navThemed.play", plainKey: "home.setup.title", descKey: "home.setup.description", gated: true },
  { key: "online", numeral: "II", to: "/multiplayer", icon: "online", themedKey: "navThemed.online", plainKey: "home.online.title", descKey: "home.online.description", gated: true },
  { key: "draft", numeral: "III", to: "/draft", icon: "draft", themedKey: "navThemed.draft", plainKey: "home.draft.title", descKey: "home.draft.description", gated: false },
  { key: "decks", numeral: "IV", to: "/my-decks", icon: "decks", themedKey: "navThemed.decks", plainKey: "home.decks.title", descKey: "home.decks.description", gated: false },
];

/** Tournaments are experimental: the fifth arcana appears only when opted in. */
const TOURNAMENT_ARCANA: ArcanaDef = {
  key: "tournament", numeral: "V", to: "/tournament", icon: "tournament", themedKey: "navThemed.tournament", plainKey: "nav.tournament", descKey: "home.tournament.description", gated: false,
};

/** One tarot-style arcana card: numeral, illustrated seal, grimoire name over
 *  the plain word, a one-line description, and an Enter footer. */
function ArcanaCard({ arcana, disabled }: { arcana: ArcanaDef; disabled: boolean }) {
  const { t } = useTranslation("menu");
  const navigate = useNavigate();
  const art = START_ICONS.mtg;
  // Magic passes cards during Draft. Keep its dedicated tournament art.
  const icons: Partial<Record<string, string>> = { play: art.ai, online: art.online, draft: art.local, decks: art.decks };
  return (
    <button
      type="button"
      onClick={() => navigate(arcana.to)}
      disabled={disabled}
      className="group flex w-full rounded-[18px] border border-ember/55 bg-[#1b1229] p-1.5 text-left transition-all duration-150 motion-safe:hover:-translate-y-1 hover:border-ember hover:shadow-[0_18px_40px_rgba(0,0,0,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/70 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 sm:min-h-[440px] sm:w-auto sm:min-w-[200px] sm:flex-1 sm:basis-[200px] sm:p-2"
    >
      {/* Phone: a compact row (seal beside the words). ≥640px: the full
          tarot card, numeral on top and the seal centered. */}
      <span className="flex flex-1 items-center gap-4 rounded-[12px] border border-ember/25 px-3 py-3 sm:flex-col sm:gap-2.5 sm:px-4 sm:pb-5 sm:pt-4 sm:text-center">
        <span className="hidden font-grimoire text-[26px] font-semibold italic text-ember sm:block">{arcana.numeral}</span>
        <img
          src={icons[arcana.icon] ?? `/icons/sections/${arcana.icon}.png`}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="h-16 w-16 shrink-0 drop-shadow-lg motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-105 sm:my-3 sm:h-28 sm:w-28"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1 sm:items-center sm:gap-2.5">
          <span className="font-grimoire text-[22px] font-bold leading-[1.05] text-ember-text sm:text-[27px]">{t(arcana.plainKey)}</span>
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-arcane-soft">{t(arcana.themedKey)}</span>
          <span className="hidden text-sm leading-relaxed text-fg-muted min-[420px]:block">{t(arcana.descKey)}</span>
        </span>
        <span className="mt-auto hidden pt-2 text-[11.5px] font-bold uppercase tracking-[0.16em] text-ember sm:block">
          {t("home.dashboard.enter")}
        </span>
      </span>
    </button>
  );
}

/* ----------------------------------------------------------------- resume -- */
function ResumeHero() {
  const { t } = useTranslation("menu");
  const navigate = useNavigate();
  const { match, matchSummary, retainedResult, quickDraft, pod, resumeMatch, viewRetainedResult } = useResumables();

  // Build the ordered candidate list: the saved match leads (most-relevant
  // resumable), then drafts by recency. Nothing to resume → render nothing.
  const draftEntries = [
    quickDraft && { updatedAt: quickDraft.updatedAt, cta: t("home.dashboard.resumeDraft"), title: quickDraft.setName ?? quickDraft.setCode.toUpperCase(), chip: t("home.draft.title"), meta: [] as string[], onResume: () => navigate("/draft") },
    pod && { updatedAt: pod.updatedAt, cta: t("home.dashboard.resumeDraft"), title: t("home.dashboard.draftPod"), chip: t("home.dashboard.draftPod"), meta: [] as string[], onResume: () => navigate("/draft") },
  ].filter(Boolean) as { updatedAt: number; cta: string; title: string; chip: string; meta: string[]; onResume: () => void }[];
  draftEntries.sort((a, b) => b.updatedAt - a.updatedAt);

  // Build a human-readable identity from what the saved match actually carries.
  // The headline names the format (the match's identity); the chip carries
  // mode + AI difficulty; the meta line reads as plain language — turn, whose
  // turn it is, and your own life — never bare unlabeled numbers.
  const modeLabel = match ? t(`home.dashboard.mode.${match.mode}`) : "";
  const difficultyLabel =
    match && match.mode === "ai" && isAiDifficulty(match.difficulty)
      ? t(`aiDifficulty.levels.${match.difficulty}`)
      : null;
  // GameFormat is PascalCase ("PauperCommander"); space compound names for display.
  const formatLabel = match?.formatConfig?.format?.replace(/([a-z])([A-Z])/g, "$1 $2");

  const matchMeta: string[] = [];
  if (matchSummary) {
    matchMeta.push(t("home.dashboard.turn", { n: matchSummary.turn }));
    // "Your turn" framing only makes sense where seat 0 is the local human.
    if (match && (match.mode === "ai" || match.mode === "p2p-host")) {
      matchMeta.push(matchSummary.isYourTurn ? t("home.dashboard.yourTurn") : t("home.dashboard.opponentTurn"));
    }
    if (matchSummary.yourLife != null) {
      matchMeta.push(t("home.dashboard.yourLife", { life: matchSummary.yourLife }));
    }
  }
  // When a format names the headline, the chip carries mode + difficulty. When
  // it doesn't, the mode label becomes the headline, so the chip drops it to
  // avoid echoing the title ("vs AI" headline + "vs AI ·" chip).
  const chipParts = formatLabel ? [modeLabel, difficultyLabel] : [difficultyLabel];
  const matchEntry = match && {
    cta: t("home.resume.title"),
    title: formatLabel || modeLabel || t("home.resume.title"),
    chip: chipParts.filter(Boolean).join(" · "),
    meta: matchMeta,
    onResume: resumeMatch,
  };

  // A finished match whose result is retained locally still owes the server an
  // acknowledgement. It is not resumable gameplay, but the Menu must not strand
  // it: the unresolved result leads the list so reopening re-displays it and
  // retries the ACK. A successful ACK clears the pointer, which removes it.
  const retainedFormatLabel = retainedResult?.formatConfig?.format?.replace(/([a-z])([A-Z])/g, "$1 $2");
  const retainedEntry = retainedResult && {
    cta: t("home.resume.viewResult"),
    title: retainedFormatLabel || t(`home.dashboard.mode.${retainedResult.mode}`) || t("home.resume.title"),
    chip: "",
    meta: [] as string[],
    onResume: viewRetainedResult,
  };

  const ordered = [retainedEntry, matchEntry, ...draftEntries].filter(Boolean) as { cta: string; title: string; chip: string; meta: string[]; onResume: () => void }[];
  if (ordered.length === 0) return null;
  const [primary, secondary] = ordered;

  return (
    <button
      type="button"
      onClick={primary.onResume}
      className="group relative w-full rounded-[14px] border border-ember/45 bg-[#2a1a3a] px-6 py-4 text-left transition-all duration-150 hover:-translate-y-[2px] hover:border-ember/70"
    >
      <div className="relative flex flex-col gap-3">
        <div className="flex flex-col gap-3 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-5">
          <img src="/icons/sections/resume.png" alt="" aria-hidden="true" draggable={false} className="hidden h-14 w-14 shrink-0 min-[480px]:block" />
          <div className="min-w-0 flex-1">
            <div className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-ember">
              {t("home.dashboard.continue")}
            </div>
            <div className="mt-1 font-grimoire text-[clamp(1.4rem,2.4vw,1.75rem)] font-bold leading-tight text-ember-text min-[480px]:truncate">
              {primary.title}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-fg-muted">
              {primary.chip && (
                <span className="rounded-badge border border-arcane/40 bg-arcane/[0.14] px-2 py-0.5 font-medium text-arcane-text">
                  {primary.chip}
                </span>
              )}
              {primary.meta.length > 0 && (
                <span className="tabular-nums">{primary.meta.join(" · ")}</span>
              )}
            </div>
          </div>
          <span className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-full bg-ember px-6 text-sm font-bold uppercase tracking-[0.1em] text-[#1a1029] transition-colors group-hover:bg-ember-bright min-[480px]:w-auto">
            {primary.cta}
          </span>
        </div>
        {secondary && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); secondary.onResume(); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); secondary.onResume(); } }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] border border-hairline bg-black/28 px-3 py-2 backdrop-blur-sm transition-colors hover:border-hairline-hover hover:bg-black/40"
          >
            <span className="min-w-0 truncate text-[13px] text-slate-300">
              <b className="font-semibold text-fg">{secondary.cta}</b> — {secondary.title}
            </span>
            <span className="ml-auto text-xs text-fg-meta">{secondary.chip}</span>
          </span>
        )}
      </div>
    </button>
  );
}

/* ------------------------------------------------------------- info cards -- */
const INFO_CARD = "rounded-card border border-hairline p-5 surface-card";
const SECTION_LABEL = "text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-fg-meta";

function ActiveDeckCard() {
  const { t } = useTranslation("menu");
  const navigate = useNavigate();
  const [name, setName] = useState<string | null>(null);
  const [colors, setColors] = useState<string[] | null>(null);
  useEffect(() => setName(localStorage.getItem(ACTIVE_DECK_KEY)), []);

  // Resolve the deck's representative card so the card can show real art, the
  // same way the deck tiles do. Hook runs unconditionally (Rules of Hooks);
  // an empty name yields no src and falls back to the loading shimmer.
  const randomDeckSelected = isRandomDeckSelection(name);
  const displayName = randomDeckSelected ? t("myDecks.randomDeckTile") : name;
  const representativeVisual = name && !randomDeckSelected ? getRepresentativeDeckVisual(name) : null;
  const { src: artSrc, advanceFailedSource } = useCardImage(representativeVisual?.name ?? "", {
    size: "art_crop",
    sourcePrinting: representativeVisual?.sourcePrinting,
  });

  useEffect(() => {
    if (!name || randomDeckSelected) {
      setColors(null);
      return;
    }

    const catalogColors = getDeckColorIdentity(name);
    if (catalogColors !== null) {
      setColors(catalogColors);
      return;
    }

    const deck = loadDeck(name);
    if (!deck) {
      setColors(null);
      return;
    }

    let cancelled = false;
    setColors(null);
    void evaluateDeckCompatibility(deck, { summaryOnly: true }).then((result) => {
      if (!cancelled) setColors(result.color_identity);
    });
    return () => {
      cancelled = true;
    };
  }, [name, randomDeckSelected]);

  if (!name) {
    return (
      <button type="button" onClick={() => navigate("/my-decks")} className={`${INFO_CARD} flex cursor-pointer flex-col items-start text-left transition-colors hover:border-hairline-hover`}>
        <div className={SECTION_LABEL}>{t("home.dashboard.activeDeck")}</div>
        <p className="mt-2 text-sm text-fg-muted">{t("home.dashboard.noActiveDeck")}</p>
      </button>
    );
  }
  const count = randomDeckSelected ? 0 : getDeckCardCount(name);
  const colorPips = randomDeckSelected ? null : getDeckColorIdentityPips(colors);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => navigate("/my-decks")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate("/my-decks");
        }
      }}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-card border border-hairline surface-card text-left transition-colors hover:border-hairline-hover"
    >
      {/* Art header: representative card art with the section label and the
          color-identity mana pips overlaid on a scrim — the pips carry the same
          dark backing chip so they stay legible over any artwork. */}
      <div className="relative h-24 overflow-hidden">
        {artSrc ? (
          <img
            src={artSrc}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => advanceFailedSource?.(artSrc)}
          />
        ) : (
          <div className="absolute inset-0 animate-pulse bg-gray-800" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
        <div className={`${SECTION_LABEL} absolute left-3 top-2.5 z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]`}>
          {t("home.dashboard.activeDeck")}
        </div>
        {colorPips && (
          <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-0.5 rounded-full bg-black/75 px-2 py-1 shadow-[0_2px_8px_rgba(0,0,0,0.6)] ring-1 ring-white/20 backdrop-blur-sm">
            {colorPips.map((color) => <ManaSymbol key={color} shard={color} size="xs" />)}
          </div>
        )}
      </div>
      {/* Body: deck name + card count. */}
      <div className="flex flex-1 flex-col justify-center gap-1 px-4 py-3">
        <div className="truncate font-display text-[1.12rem] font-semibold tracking-[-0.02em] text-fg">{displayName}</div>
        {!randomDeckSelected && (
          <span className="text-xs text-fg-muted tabular-nums">{t("home.dashboard.cards", { count })}</span>
        )}
      </div>
    </div>
  );
}

interface FormatCoverageSummary { total_cards: number; supported_cards: number; coverage_pct: number; }
const FORMAT_DISPLAY = [
  ["standard", "Standard"], ["commander", "Commander"], ["modern", "Modern"],
  ["premodern", "Premodern"], ["pioneer", "Pioneer"], ["legacy", "Legacy"],
  ["vintage", "Vintage"], ["pauper", "Pauper"], ["historic", "Historic"],
] as const;

function CoverageCard() {
  const { t } = useTranslation("menu");
  const navigate = useNavigate();
  const [rows, setRows] = useState<[string, number][]>([]);
  useEffect(() => {
    fetch(__COVERAGE_SUMMARY_URL__)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.coverage_by_format) return;
        const by = data.coverage_by_format as Record<string, FormatCoverageSummary>;
        setRows(
          FORMAT_DISPLAY.flatMap(([k, label]) => {
            const s = by[k];
            return s && s.total_cards > 0 ? [[label, s.coverage_pct] as [string, number]] : [];
          }),
        );
      })
      .catch(() => {});
  }, []);
  if (rows.length === 0) return null;
  const color = (p: number) => (p > 70 ? "text-jade" : p > 40 ? "text-ember-soft" : "text-rose");
  return (
    <button type="button" onClick={() => navigate("/coverage")} className={`${INFO_CARD} cursor-pointer text-left transition-colors hover:border-hairline-hover`}>
      <div className={`${SECTION_LABEL} mb-3 flex items-center gap-2`}>
        <img src="/icons/sections/coverage.png" alt="" aria-hidden="true" className="h-6 w-6" />
        {t("home.coverage.heading")}
      </div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-1.5">
        {rows.map(([label, pct]) => (
          <div key={label} className="flex items-center justify-between text-[12.5px] text-fg-muted">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-fg-meta">{label}</span>
            <span className={`font-mono tabular-nums ${color(pct)}`}>{pct.toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </button>
  );
}

/* ------------------------------------------------------------- dashboard --- */
export function HomeDashboard() {
  const { t } = useTranslation("menu");
  const cardStatus = useCardDataStore((s) => s.status);
  const cardsPending = cardStatus !== "ready" && cardStatus !== "error";
  const experimentalTournamentsEnabled = usePreferencesStore((s) => s.experimentalTournamentsEnabled);
  const arcana = experimentalTournamentsEnabled ? [...ARCANA, TOURNAMENT_ARCANA] : ARCANA;

  // The top bar owns the logo + wordmark, so the page opens on the Arcana
  // heading: an eyebrow, the title, and a one-line lede beside it.
  const masthead = (
    <div className="flex w-full flex-wrap items-center gap-4">
      <CollectorCrest game="mtg" size={80} className="w-14 shrink-0 drop-shadow-lg sm:w-20" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.22em] text-ember">
          {t("home.arcana.eyebrow")}
        </span>
        <h1 className="font-grimoire text-[clamp(2.4rem,5vw,3.4rem)] font-semibold leading-none text-ember-text">
          {t("home.arcana.title")}
        </h1>
      </div>
      <p className="max-w-md text-base italic leading-relaxed text-fg-muted">{t("home.arcana.lede")}</p>
    </div>
  );

  return (
    <MenuShell header={masthead} layout="stacked">
      <div className="flex w-full flex-col gap-6">
        <ResumeHero />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-5">
          {arcana.map((a) => (
            <ArcanaCard key={a.key} arcana={a} disabled={a.gated && cardsPending} />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 min-[760px]:grid-cols-2">
          <ActiveDeckCard />
          <CoverageCard />
        </div>
        <CardShopLink game="mtg" className="self-center text-ember-text" />
      </div>
    </MenuShell>
  );
}
