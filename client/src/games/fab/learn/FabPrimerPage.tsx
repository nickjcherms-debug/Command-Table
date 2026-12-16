import { useTranslation } from "react-i18next";

import { PrimerPage } from "../../shared/tutorial/PrimerPage";
import type { PrimerChapter } from "../../shared/tutorial/types";
import { FAB_THEME } from "../decks/theme";

const paragraphs = (text: string) => text.split("\n\n");

/** The Flesh and Blood rules primer at /fab/learn. */
export function FabPrimerPage() {
  const { t } = useTranslation("fab");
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
        corners: { topLeft: "●", topRight: "2", bottomLeft: "⚔ 4", bottomRight: "⛨ 3" },
        legend: [
          { where: t("primer.card.where.topLeft"), name: t("primer.card.pitch.name"), text: t("primer.card.pitch.text") },
          { where: t("primer.card.where.topRight"), name: t("primer.card.cost.name"), text: t("primer.card.cost.text") },
          { where: t("primer.card.where.bottomLeft"), name: t("primer.card.power.name"), text: t("primer.card.power.text") },
          { where: t("primer.card.where.bottomRight"), name: t("primer.card.defense.name"), text: t("primer.card.defense.text") },
        ],
        note: t("primer.card.note"),
      },
      tryIt: { question: t("primer.card.q"), answer: t("primer.card.a") },
    },
    { title: t("primer.combat.title"), body: paragraphs(t("primer.combat.body")), tryIt: { question: t("primer.combat.q"), answer: t("primer.combat.a") } },
    { title: t("primer.words.title"), body: paragraphs(t("primer.words.body")) },
  ];
  return <PrimerPage theme={FAB_THEME} game="Flesh and Blood" chapters={chapters} backTo="/fab" guidedTo="/fab?guided=1" />;
}
