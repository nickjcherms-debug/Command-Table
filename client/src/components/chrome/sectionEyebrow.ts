import { useTranslation } from "react-i18next";

/** The five arcana, numbered as they are on the home page. */
export type ArcanaSection = "play" | "online" | "draft" | "decks" | "tournament";

const NUMERAL: Record<ArcanaSection, string> = {
  play: "I",
  online: "II",
  draft: "III",
  decks: "IV",
  tournament: "V",
};

/** Section icon file under `/icons/sections/` for each arcana. */
export const ARCANA_SIGIL: Record<ArcanaSection, string> = {
  play: "play",
  online: "online",
  draft: "draft",
  decks: "decks",
  tournament: "tournament",
};

/**
 * The eyebrow a section page shows above its title in the grimoire style:
 * numeral · grimoire name · plain word, e.g. "I · Proving Grounds · Play".
 */
export function useSectionEyebrow(section: ArcanaSection): string {
  const { t } = useTranslation("menu");
  const themed = {
    play: t("navThemed.play"),
    online: t("navThemed.online"),
    draft: t("navThemed.draft"),
    decks: t("navThemed.decks"),
    tournament: t("navThemed.tournament"),
  }[section];
  const plain = {
    play: t("nav.play"),
    online: t("nav.online"),
    draft: t("nav.draft"),
    decks: t("nav.decks"),
    tournament: t("nav.tournament"),
  }[section];
  return `${NUMERAL[section]} · ${themed} · ${plain}`;
}
