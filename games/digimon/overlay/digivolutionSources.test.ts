import { describe, expect, it } from "vitest";
import { addDigivolutionSources, sourcesOf } from "./digivolutionSources.js";
import { getCardDefinition, allCardIds } from "@aegis/shared/cards/registry";

const egg = allCardIds().find((id) => getCardDefinition(id)?.level === 2 && getCardDefinition(id)?.inheritedEffectText)!;
const rookie = allCardIds().find((id) => getCardDefinition(id)?.level === 3 && getCardDefinition(id)?.inheritedEffectText)!;

describe("digivolution sources", () => {
  it("lists the cards under a Digimon newest first, Digi-Egg last, with level and inherited effect", () => {
    const sources = sourcesOf([
      { instanceId: "egg", cardId: egg, faceUp: true },
      { instanceId: "rookie", cardId: rookie, faceUp: true },
    ]);
    expect(sources.map((s) => s.instanceId)).toEqual(["rookie", "egg"]);
    expect(sources[0]).toMatchObject({ level: 3, inheritedEffectText: getCardDefinition(rookie)!.inheritedEffectText, faceUp: true });
    expect(sources[1]!.level).toBe(2);
  });

  it("carries no card information for a face-down card", () => {
    const [hidden] = sourcesOf([{ instanceId: "x", cardId: rookie, faceUp: false }]);
    expect(hidden).toEqual({ instanceId: "x", level: null, name: null, inheritedEffectText: "", faceUp: false });
  });

  it("adds sources to battle-area and breeding permanents of both players", () => {
    const view: Record<string, any> = {
      players: [
        { battleArea: [{ stack: [{ instanceId: "a", cardId: egg, faceUp: true }] }], breeding: { stack: [] } },
        { battleArea: [] },
      ],
    };
    addDigivolutionSources(view);
    expect(view.players[0].battleArea[0].sources).toHaveLength(1);
    expect(view.players[0].breeding.sources).toEqual([]);
  });
});
