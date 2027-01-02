import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";

import type { GameFormat } from "../adapter/types";
import { CardImage } from "../components/card/CardImage";
import { CardSlot } from "../components/card/CardSlot";
import { CardSupportPanel, ColorSourcesPanel, GoldfishPanel, TokensPanel, WinRatePanel } from "../components/deck-lab/DeckLabPanels";
import { DeckReportPanel } from "../components/deck-lab/DeckReportPanel";
import { DeckResults } from "../components/deck-lab/DeckResults";
import { BracketAuditPanel } from "../components/deck-builder/BracketAuditPanel";
import { classifyByType, TYPE_GROUP_ORDER, type TypeGroup } from "../components/deck-builder/deckGrouping";
import { DeckSignalsPanel } from "../components/deck-builder/DeckSignalsPanel";
import { ManaCurve } from "../components/deck-builder/ManaCurve";
import { getDeckMeta, loadSavedDeck, loadSavedDeckBracket, loadSavedDeckComboDeclaration, loadSavedDeckFormat } from "../constants/storage";
import { useBracketEstimate } from "../hooks/useBracketEstimate";
import { useDeckCardData } from "../hooks/useDeckCardData";
import { useDeckLabReadings, useDeckSupport, usePodBatch } from "../hooks/useDeckLab";
import { useDeckSignals } from "../hooks/useDeckSignals";
import { commanderNames } from "../services/deckParser";
import { currentLabRecord } from "../services/deckStats";
import { drawHand, landCountOdds } from "../services/deckLab/sampleHand";
import { BRACKET_TIER_BY_NUMERIC, isCommanderFamilyFormat } from "../types/bracket";

/**
 * Deck Lab: one page to judge a saved deck before playing it. Everything about
 * the deck's game behaviour (signals, bracket) comes from the engine; this page
 * lays it out and adds sample hands, which are plain probability.
 */
export function DeckLabPage() {
  const { t } = useTranslation("deck-builder");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const name = params.get("deck") ?? "";
  const deck = useMemo(() => loadSavedDeck(name), [name]);

  if (!deck) {
    return (
      <main className="mx-auto flex max-w-xl flex-col items-start gap-4 px-6 py-16 text-parchment">
        <p className="eyebrow">{t("lab.eyebrow")}</p>
        <p className="text-lg">{t("lab.notFound", { name })}</p>
        <Link to="/my-decks" className="text-ember underline underline-offset-4">{t("lab.backToDecks")}</Link>
      </main>
    );
  }
  return <DeckLab name={name} deck={deck} onOpenBuilder={() => navigate(`/deck-builder?deck=${encodeURIComponent(name)}`)} />;
}

function DeckLab({ name, deck, onOpenBuilder }: { name: string; deck: NonNullable<ReturnType<typeof loadSavedDeck>>; onOpenBuilder: () => void }) {
  const { t } = useTranslation("deck-builder");
  const commanders = useMemo(() => commanderNames(deck.commander), [deck.commander]);
  const format = (loadSavedDeckFormat(name) ?? (commanders.length > 0 ? "Commander" : undefined)) as GameFormat | undefined;
  const manualBracket = loadSavedDeckBracket(name);
  const comboDeclaration = useMemo(() => loadSavedDeckComboDeclaration(name), [name]);
  const { colorSources, goldfish, tokens } = useDeckLabReadings(deck, commanders);
  const { support, failed: supportFailed } = useDeckSupport(deck, format);
  const pods = usePodBatch(name, deck, manualBracket, comboDeclaration);

  const { cardDataCache } = useDeckCardData([...commanders, ...deck.main.map((entry) => entry.name)]);
  const { signals, outcome: signalsOutcome } = useDeckSignals({ deck, commanders, format });
  const { estimate, outcome: bracketOutcome } = useBracketEstimate({
    deck,
    commanders,
    format,
    declaredTier: manualBracket === null ? null : BRACKET_TIER_BY_NUMERIC[manualBracket],
    comboDeclaration,
  });

  const total = commanders.length + deck.main.reduce((sum, entry) => sum + entry.count, 0);
  const types = new Map<TypeGroup, number>();
  const spellValues: number[] = [];
  for (const entry of deck.main) {
    const card = cardDataCache.get(entry.name);
    const type = classifyByType(card);
    types.set(type, (types.get(type) ?? 0) + entry.count);
    if (card && type !== "Lands") for (let i = 0; i < entry.count; i++) spellValues.push(card.cmc);
  }
  const lands = types.get("Lands") ?? 0;
  const librarySize = deck.main.reduce((sum, entry) => sum + entry.count, 0);
  const average = spellValues.length ? (spellValues.reduce((a, b) => a + b, 0) / spellValues.length).toFixed(2) : "—";

  // Math.random is fine for a preview nobody needs to replay.
  const [hand, setHand] = useState(() => drawHand(deck.main, Math.random));
  const odds = landCountOdds(librarySize, lands);

  const meta = getDeckMeta(name);
  const lab = currentLabRecord(meta, deck);

  const commanderEligible = isCommanderFamilyFormat(format);
  const emptyReason = !commanderEligible
    ? "not-commander"
    : commanders.length === 0
      ? "no-commander"
      : bracketOutcome?.kind === "card-data-unavailable" || signalsOutcome?.kind === "card-data-unavailable"
        ? "card-data-unavailable"
        : undefined;

  const panel = "stone-panel frame-corners flex flex-col gap-3 p-5";
  const heading = "text-xs font-bold uppercase tracking-[0.18em] text-ember";

  return (
    <main className="arcane-backdrop flex-1 overflow-y-auto text-parchment">
      <div className="flex flex-col gap-8 px-4 py-8 sm:px-[3vw]">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">{t("lab.eyebrow")}</p>
            <h1 className="ty-section mt-2">{name}</h1>
            {commanders.length > 0 && <p className="mt-1 text-rune">{commanders.join(" · ")}</p>}
          </div>
          <button type="button" onClick={onOpenBuilder} className="min-h-11 rounded-lg border border-ember/60 px-4 font-semibold text-parchment hover:bg-ember/10">
            {t("lab.openBuilder")}
          </button>
        </header>

        <ul aria-label={t("lab.overview")} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [t("lab.cards"), String(total)],
            [t("lab.lands"), String(lands)],
            [t("lab.averageValue"), average],
            [t("lab.spells"), String(librarySize - lands)],
          ].map(([label, value]) => (
            <li key={label} className="frame-corners rounded-xl border border-rampart-edge bg-rampart/60 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-rune">{label}</div>
              <div className="font-book text-3xl">{value}</div>
            </li>
          ))}
        </ul>

        <section aria-labelledby="lab-report" className={panel}>
          <h2 id="lab-report" className={heading}>{t("report.title")}</h2>
          <DeckReportPanel deck={deck} commanders={commanders} lab={lab} />
        </section>

        <section aria-labelledby="lab-results" className={panel}>
          <h2 id="lab-results" className={heading}>{t("results.title")}</h2>
          <DeckResults record={meta?.record} lab={lab} labOutdated={!!meta?.lab && !lab} />
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section aria-labelledby="lab-hand" className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="lab-hand" className={heading}>{t("lab.sampleHand")}</h2>
              <button type="button" onClick={() => setHand(drawHand(deck.main, Math.random))} className="min-h-11 rounded-lg bg-ember px-4 text-sm font-bold text-abyss hover:bg-ember-bright">
                {t("lab.drawAgain")}
              </button>
            </div>
            <ul aria-label={t("lab.sampleHand")} className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {hand.map((card, i) => (
                <li key={`${card}-${i}`}>
                  <CardSlot>
                    <CardImage cardName={card} size="normal" className="!h-full !w-full" ownerPrinting={null} />
                  </CardSlot>
                </li>
              ))}
            </ul>
            <p className="text-sm text-rune">
              {t("lab.handLands", { count: hand.filter((card) => classifyByType(cardDataCache.get(card)) === "Lands").length })}
            </p>
          </section>

          <section aria-labelledby="lab-odds" className={panel}>
            <h2 id="lab-odds" className={heading}>{t("lab.landOdds")}</h2>
            <table aria-label={t("lab.landOdds")} className="w-full text-sm">
              <tbody>
                {odds.map((p, count) => (
                  <tr key={count} className="border-t border-rampart-edge/60">
                    <th scope="row" className="whitespace-nowrap py-1 text-left font-normal text-rune">{t("lab.landsCount", { count })}</th>
                    <td className="w-full px-3"><span className="block h-1.5 rounded bg-ember" style={{ width: `${p * 100}%` }} /></td>
                    <td className="py-1 text-right tabular-nums">{(p * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="lab-curve" className={panel}>
            <h2 id="lab-curve" className={heading}>{t("lab.curve")}</h2>
            <ManaCurve cmcValues={spellValues} />
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
              {TYPE_GROUP_ORDER.filter((type) => types.get(type)).map((type) => (
                <li key={type} className="flex justify-between text-rune">
                  {t(`deckList.group.${type}`)}<span className="text-parchment">{types.get(type)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="lab-roles" className={panel}>
            <h2 id="lab-roles" className={heading}>{t("lab.roles")}</h2>
            <DeckSignalsPanel signals={signals} emptyReason={emptyReason} />
          </section>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section aria-labelledby="lab-goldfish" className={panel}>
            <h2 id="lab-goldfish" className={heading}>{t("lab.goldfish")}</h2>
            <GoldfishPanel goldfish={goldfish} />
          </section>

          <section aria-labelledby="lab-colors" className={panel}>
            <h2 id="lab-colors" className={heading}>{t("lab.colorSources")}</h2>
            <ColorSourcesPanel sources={colorSources} />
          </section>
        </div>

        <section aria-labelledby="lab-tokens" className={panel}>
          <h2 id="lab-tokens" className={heading}>{t("lab.tokens")}</h2>
          <TokensPanel tokens={tokens} />
        </section>

        <section aria-labelledby="lab-support" className={panel}>
          <h2 id="lab-support" className={heading}>{t("lab.support")}</h2>
          <CardSupportPanel support={support} failed={supportFailed} />
        </section>

        {commanders.length > 0 && (
          <section aria-labelledby="lab-winrate" className={panel}>
            <h2 id="lab-winrate" className={heading}>{t("lab.winRate")}</h2>
            <WinRatePanel games={pods.games} opponents={pods.opponents} state={pods.state} msLeft={pods.msLeft} onRun={pods.run} onStop={pods.stop} onReset={pods.reset} />
          </section>
        )}

        <section aria-labelledby="lab-bracket" className={panel}>
          <h2 id="lab-bracket" className={heading}>{t("lab.bracket")}</h2>
          <BracketAuditPanel estimate={estimate} manualBracket={manualBracket} onCardClick={onOpenBuilder} emptyReason={emptyReason} />
        </section>
      </div>
    </main>
  );
}
