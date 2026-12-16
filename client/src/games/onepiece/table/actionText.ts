import type { TFunction } from "i18next";

import type { CardDefinition, GameAction, GameSnapshot } from "../engine/types";

/** Words for one engine-listed action. Formatting only: every value comes from the snapshot. */
export function actionText(
  t: TFunction<"onepiece">,
  action: GameAction,
  snapshot: GameSnapshot,
  cardById: (id: string) => CardDefinition | undefined,
): string {
  const current = snapshot.players[snapshot.activeSeat];
  const opposing = snapshot.players[snapshot.activeSeat === 0 ? 1 : 0];
  switch (action.type) {
    case "keep":
    case "mulligan":
      return t(action.type);
    case "advance":
      return snapshot.phase === "Main" ? t("endMain") : t("next");
    case "play": {
      const card = cardById(action.cardId);
      return t("playCard", { name: card?.name, cost: card?.cost });
    }
    case "attachDon": {
      if (action.target === "leader") return t("attachLeader");
      const character = current.characters.find((entry) => entry.card.instanceId === action.target);
      return t("attachCharacter", { name: character ? cardById(character.card.cardId)?.name : "" });
    }
    case "attack": {
      const attackerCard = action.attacker === "leader" ? current.leader.card : current.characters.find((entry) => entry.card.instanceId === action.attacker)?.card;
      const name = attackerCard ? (cardById(attackerCard.cardId)?.name ?? "") : "";
      if (action.target.kind === "leader") return t("attackLeader", { name });
      const targetId = action.target.instanceId;
      const target = opposing.characters.find((entry) => entry.card.instanceId === targetId);
      return t("attackCharacter", { name, target: target ? cardById(target.card.cardId)?.name : "" });
    }
    case "block": {
      const character = current.characters.find((entry) => entry.card.instanceId === action.characterId);
      return t("blockWith", { name: character ? cardById(character.card.cardId)?.name : "" });
    }
    case "passBlock":
      return t("passBlock");
    case "counter": {
      const card = cardById(action.cardId);
      return t("counter", { name: card?.name, power: card?.counter });
    }
    case "passCounter":
      return t("passCounter");
  }
}
