import type { TFunction } from "i18next";

import type { ActionView, Seat } from "../engine/types";

/** Words for one engine-listed action. Formatting only: every value is the engine's. */
export function actionLabel(
  t: TFunction<"lorcana">,
  action: ActionView,
  viewer: Seat,
  nameOf: (cardId: string | undefined) => string,
): string {
  const card = nameOf(action.cardId);
  const targets = action.targetIds.map((id) => (id === "player_one" || id === "player_two" ? t(id === viewer ? "action.you" : "action.opponent") : nameOf(id))).join(", ");
  const withTargets = (text: string) => (targets ? t("action.withTargets", { action: text, targets }) : text);
  const withChoice = (text: string) => (action.choiceLabel ? `${text}: ${action.choiceLabel}` : action.choiceIndex !== undefined ? t("action.withChoice", { action: text, option: action.choiceIndex + 1 }) : text);
  switch (action.family) {
    case "chooseWhoGoesFirst":
      return t(action.firstPlayer === viewer ? "action.goFirst" : "action.goSecond");
    case "alterHand":
      return action.mulliganIds?.length
        ? t("action.mulligan", { n: action.mulliganIds.length, cards: action.mulliganIds.map(nameOf).join(", ") })
        : t("action.keepHand");
    case "putCardIntoInkwell":
      return t("action.ink", { card });
    case "quest":
      return t("action.quest", { card });
    case "challenge":
      return t("action.challenge", { card, target: targets });
    case "moveCharacterToLocation":
      return t("action.move", { card, target: targets });
    case "activateAbility":
      return withTargets(withChoice(t("action.ability", { card, ability: (action.abilityIndex ?? 0) + 1 })));
    case "playCard": {
      const payers = action.paymentCardIds.map(nameOf).join(", ");
      const text =
        action.payment === "sing" || action.payment === "singTogether" ? t("action.sing", { card, payers })
        : action.payment === "shift" ? t("action.shift", { card, payers })
        : action.payment ? t("action.playOther", { card, payment: action.payment })
        : t("action.play", { card });
      return withTargets(withChoice(text));
    }
    case "resolveBag":
    case "resolveEffect":
      if (action.resolveOptional === false) return t("action.decline", { card });
      return withTargets(withChoice(t("action.resolve", { card })));
  }
}
