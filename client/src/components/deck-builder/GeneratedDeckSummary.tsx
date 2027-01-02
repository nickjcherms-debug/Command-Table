import { useTranslation } from "react-i18next";

import type { RollResult } from "../../services/deckGenerator";

/** What a generated deck is made of, and its cards, so a player can judge it before keeping it. */
export function GeneratedDeckSummary({ result: { deck, summary } }: { result: RollResult }) {
  const { t, i18n } = useTranslation("deck-builder");
  const price = new Intl.NumberFormat(i18n.language, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(summary.price / 100);
  const facts: [string, string | number][] = [
    [t("generator.summary.lands"), summary.lands],
    [t("generator.summary.creatures"), summary.creatures],
    [t("generator.summary.ramp"), summary.ramp],
    [t("generator.summary.draw"), summary.draw],
    [t("generator.summary.removal"), summary.removal],
    [t("generator.summary.averageCost"), summary.averageCost.toFixed(1)],
    [t("generator.summary.price"), price],
  ];
  return (
    <div className="mt-3 flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-2 border-b border-rampart-edge/60 py-1">
            <dt className="min-w-0 text-rune">{label}</dt>
            <dd className="tabular-nums text-parchment">{value}</dd>
          </div>
        ))}
      </dl>
      <details className="text-sm">
        <summary className="min-h-9 cursor-pointer content-center text-ember-text">{t("generator.summary.showCards")}</summary>
        <ul className="max-h-56 columns-1 gap-4 overflow-y-auto text-rune sm:columns-2">
          {deck.cards.map((card) => (
            <li key={card.name} className="break-inside-avoid">{card.count > 1 ? `${card.count} ` : ""}{card.name}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
