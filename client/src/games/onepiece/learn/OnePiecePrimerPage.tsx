import { useTranslation } from "react-i18next";

import { PrimerPage } from "../../shared/tutorial/PrimerPage";
import type { PrimerChapter } from "../../shared/tutorial/types";
import { ONEPIECE_THEME } from "../decks/theme";

const paragraphs = (text: string) => text.split("\n\n");

/** The One Piece rules primer at /onepiece/learn. */
export function OnePiecePrimerPage() {
  const { t } = useTranslation("onepiece");
  const chapters: PrimerChapter[] = [
    { title: t("primer.win.title"), body: paragraphs(t("primer.win.body")), tryIt: { question: t("primer.win.q"), answer: t("primer.win.a") } },
    { title: t("primer.turn.title"), body: paragraphs(t("primer.turn.body")), tryIt: { question: t("primer.turn.q"), answer: t("primer.turn.a") } },
    {
      title: t("primer.card.title"),
      body: paragraphs(t("primer.card.body")),
      sample: {
        name: t("primer.card.sample.name"),
        typeLine: t("primer.card.sample.type"),
        text: t("primer.card.sample.text"),
        corners: { topLeft: "3", topRight: "5000", bottomLeft: "+1000" },
        legend: [
          { where: t("primer.card.where.topLeft"), name: t("primer.card.cost.name"), text: t("primer.card.cost.text") },
          { where: t("primer.card.where.topRight"), name: t("primer.card.power.name"), text: t("primer.card.power.text") },
          { where: t("primer.card.where.side"), name: t("primer.card.counter.name"), text: t("primer.card.counter.text") },
          { where: t("primer.card.where.bottom"), name: t("primer.card.traits.name"), text: t("primer.card.traits.text") },
        ],
        note: t("primer.card.note"),
      },
      tryIt: { question: t("primer.card.q"), answer: t("primer.card.a") },
    },
    { title: t("primer.battle.title"), body: paragraphs(t("primer.battle.body")), tryIt: { question: t("primer.battle.q"), answer: t("primer.battle.a") } },
    { title: t("primer.words.title"), body: paragraphs(t("primer.words.body")) },
  ];
  return <PrimerPage theme={ONEPIECE_THEME} game="One Piece" chapters={chapters} backTo="/onepiece" guidedTo="/onepiece?guided=1" />;
}
