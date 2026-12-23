import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import i18n from "../../../../i18n";
import type { ActionView } from "../../engine/types";
import { actionLabel } from "../actionLabel";

const t = i18n.getFixedT("en", "lorcana") as TFunction<"lorcana">;
const names: Record<string, string> = { a1: "Stitch – Rock Star", b2: "Mickey Mouse – Brave Little Tailor", s3: "Ariel – Spectacular Singer", h4: "Let It Go" };
const nameOf = (id: string | undefined) => (id ? names[id] ?? "?" : "?");
const action = (fields: Partial<ActionView> & Pick<ActionView, "family">): ActionView => ({ index: 0, targetIds: [], paymentCardIds: [], ...fields });

describe("Lorcana action labels", () => {
  it("names the card and target of board moves", () => {
    expect(actionLabel(t, action({ family: "quest", cardId: "a1" }), "player_one", nameOf)).toBe("Quest with Stitch – Rock Star");
    expect(actionLabel(t, action({ family: "challenge", cardId: "a1", targetIds: ["b2"] }), "player_one", nameOf)).toBe(
      "Challenge Mickey Mouse – Brave Little Tailor with Stitch – Rock Star",
    );
    expect(actionLabel(t, action({ family: "putCardIntoInkwell", cardId: "h4" }), "player_one", nameOf)).toBe("Put Let It Go into your inkwell");
  });

  it("shows how a song is paid for and who it targets", () => {
    const sing = action({ family: "playCard", cardId: "h4", payment: "sing", paymentCardIds: ["s3"], targetIds: ["b2"] });
    expect(actionLabel(t, sing, "player_one", nameOf)).toBe("Sing Let It Go with Ariel – Spectacular Singer → Mickey Mouse – Brave Little Tailor");
  });

  it("names players as you or your opponent from the viewer's seat", () => {
    const effect = action({ family: "resolveBag", cardId: "a1", targetIds: ["player_two"] });
    expect(actionLabel(t, effect, "player_one", nameOf)).toBe("Resolve Stitch – Rock Star → your opponent");
    expect(actionLabel(t, effect, "player_two", nameOf)).toBe("Resolve Stitch – Rock Star → you");
  });

  it("uses the card's own words for its options", () => {
    const option = action({ family: "resolveEffect", cardId: "a1", choiceIndex: 1, choiceLabel: "draw 2 cards" });
    expect(actionLabel(t, option, "player_one", nameOf)).toBe("Resolve Stitch – Rock Star: draw 2 cards");
  });

  it("offers declining a may effect and the opening choices", () => {
    expect(actionLabel(t, action({ family: "resolveEffect", cardId: "a1", resolveOptional: false }), "player_one", nameOf)).toBe("Decline Stitch – Rock Star");
    expect(actionLabel(t, action({ family: "chooseWhoGoesFirst", firstPlayer: "player_one" }), "player_one", nameOf)).toBe("Go first");
    expect(actionLabel(t, action({ family: "alterHand", mulliganIds: [] }), "player_one", nameOf)).toBe("Keep this hand");
  });
});
