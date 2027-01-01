import { useTranslation } from "react-i18next";

import { UnsupportedGapList } from "../deck-builder/UnsupportedGapList";
import { CardImage } from "../card/CardImage";
import { ManaSymbol } from "../mana/ManaSymbol";
import type { PodBatchState } from "../../hooks/useDeckLab";
import { MIN_GAMES_PER_CARD, summarizeCardResults, summarizePodGames, type CardResult } from "../../services/deckLab/winRate";
import type { DeckCompatibilityResult } from "../../services/deckCompatibility";
import type { ColorSources, DeckToken, Goldfish, PodGame } from "../../types/deckLab";

const COLORS = [
  ["W", "White"],
  ["U", "Blue"],
  ["B", "Black"],
  ["R", "Red"],
  ["G", "Green"],
] as const;

const percent = (share: number) => `${Math.round(share * 100)}%`;
const bar = "block h-1.5 rounded bg-ember";

/** Coloured sources against coloured pips, one row per colour the deck uses. */
export function ColorSourcesPanel({ sources }: { sources: ColorSources | null }) {
  const { t } = useTranslation("deck-builder");
  if (!sources) return <p className="text-sm text-rune">{t("lab.engineUnavailable")}</p>;
  const rows = COLORS.map(([shard, name], i) => ({ shard, name, sources: sources.sources[i], pips: sources.pips[i] })).filter(
    (row) => row.sources > 0 || row.pips > 0,
  );
  if (rows.length === 0) return <p className="text-sm text-rune">{t("lab.colorless")}</p>;
  return (
    <table aria-label={t("lab.colorSources")} className="w-full text-sm">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-[0.18em] text-rune">
          <th scope="col" className="pb-1 font-normal">{t("lab.colorColumn")}</th>
          <th scope="col" className="pb-1 text-right font-normal">{t("lab.sourcesColumn")}</th>
          <th scope="col" className="pb-1 text-right font-normal">{t("lab.pipsColumn")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.shard} className="border-t border-rampart-edge/60">
            <th scope="row" className="flex items-center gap-2 py-1 text-left font-normal">
              <ManaSymbol shard={row.shard} size="sm" />
              {t(`deckList.colorGroup.${row.name}`)}
            </th>
            <td className="py-1 text-right tabular-nums">{row.sources}</td>
            <td className="py-1 text-right tabular-nums">{row.pips}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The engine's solitaire model: how the deck opens with nobody else at the table. */
export function GoldfishPanel({ goldfish }: { goldfish: Goldfish | null }) {
  const { t } = useTranslation("deck-builder");
  if (!goldfish) return <p className="text-sm text-rune">{t("lab.goldfishNeedsCommander")}</p>;
  const { rates } = goldfish;
  const facts: [string, string][] = [
    [t("lab.mulliganRate"), percent(rates.mulligan_rate)],
    [t("lab.medianCommanderTurn"), rates.median_commander_turn === null ? "—" : String(rates.median_commander_turn)],
    [t("lab.fourLandsByTurnFour"), percent(rates.four_lands_by_turn_four)],
    [t("lab.stuckOnTwoLands"), percent(rates.two_or_fewer_lands_on_turn_three)],
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-3">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-rampart-edge bg-rampart/60 px-3 py-2">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-rune">{label}</dt>
            <dd className="font-book text-2xl">{value}</dd>
          </div>
        ))}
      </dl>
      <table aria-label={t("lab.commanderByTurn", { value: goldfish.commander_mana_value })} className="w-full text-sm">
        <caption className="pb-1 text-left text-rune">{t("lab.commanderByTurn", { value: goldfish.commander_mana_value })}</caption>
        <tbody>
          {rates.commander_by_turn.map((share, i) => (
            <tr key={i} className="border-t border-rampart-edge/60">
              <th scope="row" className="whitespace-nowrap py-1 text-left font-normal text-rune">{t("lab.turn", { turn: i + 1 })}</th>
              <td className="w-full px-3"><span className={bar} style={{ width: percent(share) }} /></td>
              <td className="py-1 text-right tabular-nums">{percent(share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-rune">
        {t("lab.goldfishNote", { games: rates.games, lands: goldfish.lands, ramp: goldfish.ramp })}
      </p>
    </div>
  );
}

/** Which of the deck's cards the engine can fully play, and what stops the others. */
export function CardSupportPanel({ support, failed }: { support: DeckCompatibilityResult | null; failed: boolean }) {
  const { t } = useTranslation("deck-builder");
  const coverage = support?.coverage;
  if (failed || (support && !coverage)) return <p className="text-sm text-rune">{t("lab.engineUnavailable")}</p>;
  if (!support || !coverage) return <p role="status" className="text-sm text-rune">{t("lab.supportChecking")}</p>;
  const gaps = coverage.unsupported_cards;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        {t(gaps.length ? "lab.supportSome" : "lab.supportAll", { supported: coverage.supported_unique, total: coverage.total_unique })}
      </p>
      {gaps.length > 0 && (
        <ul aria-label={t("lab.supportList")} className="flex flex-col gap-2">
          {gaps.map((card) => (
            <li key={card.name} className="rounded-xl border border-rampart-edge bg-rampart/60 px-3 py-2">
              <div className="mb-1 font-semibold">{card.name}</div>
              <UnsupportedGapList card={card} />
            </li>
          ))}
        </ul>
      )}
      {support.unknown_cards.length > 0 && <p>{t("lab.supportUnknown", { cards: support.unknown_cards.join(", ") })}</p>}
      <p className="text-xs text-rune">{t("lab.supportMeaning")}</p>
    </div>
  );
}

/** The tokens to bring along, and which of the deck's cards make each one. */
export function TokensPanel({ tokens }: { tokens: DeckToken[] | null }) {
  const { t } = useTranslation("deck-builder");
  if (!tokens) return <p className="text-sm text-rune">{t("lab.engineUnavailable")}</p>;
  if (tokens.length === 0) return <p className="text-sm text-rune">{t("lab.noTokens")}</p>;
  return (
    <ul aria-label={t("lab.tokens")} className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
      {tokens.map(({ token, made_by }) => (
        <li key={token.id} className="flex min-w-0 flex-col gap-1 text-sm">
          <div className="aspect-[63/88] overflow-hidden rounded-[6%] bg-abyss">
            <CardImage
              cardName={token.body.display_name}
              size="normal"
              className="!h-full !w-full"
              isToken
              tokenImageRef={token.token_image_ref}
              tokenFilters={{
                power: token.body.power,
                toughness: token.body.toughness,
                colors: token.body.colors,
                subtypes: token.body.subtypes,
                hasAbilities: !!token.rules_text,
              }}
              ownerPrinting={null}
            />
          </div>
          <div className="font-semibold">
            {token.body.display_name}
            {token.body.power !== null && token.body.toughness !== null && ` ${token.body.power}/${token.body.toughness}`}
          </div>
          <div className="text-xs text-rune">{t("lab.madeBy", { cards: made_by.join(", ") })}</div>
        </li>
      ))}
    </ul>
  );
}

function CardResultTable({ title, results }: { title: string; results: CardResult[] }) {
  const { t } = useTranslation("deck-builder");
  return (
    <table aria-label={title} className="w-full self-start text-sm">
      <caption className="pb-1 text-left font-semibold">{title}</caption>
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-[0.18em] text-rune">
          <th scope="col" className="pb-1 font-normal">{t("lab.cardColumn")}</th>
          <th scope="col" className="pb-1 pl-3 text-right font-normal">{t("lab.wonPlayedColumn")}</th>
          <th scope="col" className="pb-1 pl-3 text-right font-normal">{t("lab.winShareColumn")}</th>
        </tr>
      </thead>
      <tbody>
        {results.map((result) => (
          <tr key={result.name} className="border-t border-rampart-edge/60">
            <th scope="row" className="py-1 text-left font-normal">{result.name}</th>
            <td className="whitespace-nowrap py-1 pl-3 text-right tabular-nums">{result.wins} / {result.played}</td>
            <td className="py-1 pl-3 text-right tabular-nums">{percent(result.wins / result.played)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The deck's best and worst performers in the AI games, once any card has enough games. */
function CardResultsSection({ games }: { games: PodGame[] }) {
  const { t } = useTranslation("deck-builder");
  const { best, worst } = summarizeCardResults(games);
  if (best.length === 0 && worst.length === 0) {
    return <p className="text-sm text-rune">{t("lab.cardResultsPending", { games: MIN_GAMES_PER_CARD })}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-6 sm:grid-cols-2">
        {best.length > 0 && <CardResultTable title={t("lab.bestCards")} results={best} />}
        {worst.length > 0 && <CardResultTable title={t("lab.worstCards")} results={worst} />}
      </div>
      <p className="text-xs text-rune">{t("lab.cardResultsNote", { games: MIN_GAMES_PER_CARD })}</p>
    </div>
  );
}

const BATCH_SIZES = [10, 50, 100] as const;

interface WinRatePanelProps {
  games: PodGame[];
  opponents: string[];
  state: PodBatchState;
  /** Estimated time to the end of the run, once a game has been timed. */
  msLeft: number | null;
  onRun: (count: number) => void;
  onStop: () => void;
  onReset: () => void;
}

/** AI-only pods with this deck in seat 0, played on request. */
export function WinRatePanel({ games, opponents, state, msLeft, onRun, onStop, onReset }: WinRatePanelProps) {
  const { t } = useTranslation("deck-builder");
  const summary = summarizePodGames(games);
  const busy = state === "picking" || state === "playing";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-rune">{t("lab.winRateIntro")}</p>
      {opponents.length > 0 && <p className="text-sm">{t("lab.opponents", { names: opponents.join(" · ") })}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <button type="button" onClick={onStop} className="min-h-11 rounded-lg border border-ember/60 px-4 text-sm font-semibold hover:bg-ember/10">
            {t("lab.stopAfterGame")}
          </button>
        ) : (
          <>
            {BATCH_SIZES.map((size) => (
              <button key={size} type="button" onClick={() => onRun(size)} className="min-h-11 rounded-lg bg-ember px-4 text-sm font-bold text-abyss hover:bg-ember-bright">
                {t(games.length ? "lab.playMore" : "lab.playGames", { number: size })}
              </button>
            ))}
            {games.length > 0 && (
              <button type="button" onClick={onReset} className="min-h-11 rounded-lg border border-ember/60 px-4 text-sm font-semibold hover:bg-ember/10">
                {t("lab.newOpponents")}
              </button>
            )}
          </>
        )}
        <span role="status" className="text-sm text-rune">
          {state === "picking" ? t("lab.pickingOpponents") : state === "playing" ? t("lab.playingGame", { number: games.length + 1 }) : state === "error" ? t("lab.podError") : ""}
          {msLeft !== null && ` ${t("lab.minutesLeft", { minutes: Math.max(1, Math.round(msLeft / 60_000)) })}`}
        </span>
      </div>
      {summary.played > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            [t("lab.gamesWon"), summary.tooManyWithheld ? "—" : `${summary.wins} / ${summary.counted}`],
            [t("lab.winRange"), summary.range ? `${percent(summary.range[0])}–${percent(summary.range[1])}` : "—"],
            [t("lab.averageRounds"), summary.averageRounds === null ? "—" : summary.averageRounds.toFixed(1)],
            [t("lab.leftOut"), String(summary.withheld)],
            [t("lab.noResult"), String(summary.noResult)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-rampart-edge bg-rampart/60 px-3 py-2">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-rune">{label}</dt>
              <dd className="font-book text-2xl">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {summary.withheld > 0 && (
        <p className="text-sm">
          {summary.tooManyWithheld && `${t("lab.tooManyLeftOut")} `}
          {t("lab.leftOutCards", { cards: summary.withheldCards.join(", ") })}
        </p>
      )}
      {summary.played > 0 && <p className="text-xs text-rune">{t("lab.winRateNote")}</p>}
      {summary.counted > 0 && !summary.tooManyWithheld && <CardResultsSection games={games} />}
    </div>
  );
}
