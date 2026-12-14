// CommandTable conformance tests for the wrapped Lorcana engine.
// Each test names the Comprehensive Rules (CR 2.3.0) rule it checks; rules.json
// maps every rule to its test. These run against the pinned engine source
// (see ../engine.json); `node games/lorcana/build.mjs --test` copies them in.
import { describe, expect, it } from "bun:test";
import {
  LorcanaMultiplayerTestEngine,
  PLAYER_ONE,
  PLAYER_TWO,
  createMockCharacter,
  createMockSong,
} from "@tcg/lorcana-engine/testing";
import { woodyTownSheriff } from "../cards/013/characters/013-woody-town-sheriff";
import { alert, bodyguard, evasive, reckless, resist, rush, shift, ward } from "../helpers/abilities";

const char = (id: string, stats: { cost?: number; strength?: number; willpower?: number; lore?: number } = {}, abilities = [] as never[]) =>
  createMockCharacter({ id, name: id, cost: stats.cost ?? 2, strength: stats.strength ?? 2, willpower: stats.willpower ?? 3, lore: stats.lore ?? 1, abilities });

const ok = (result: { success: boolean }) => expect(result.success).toBe(true);
const refused = (result: { success: boolean }) => expect(result.success).toBe(false);

describe("CR 4.2 inking", () => {
  it("CR 4.2.3: only one card can be put into the inkwell per turn", () => {
    const a = char("ink-a");
    const b = char("ink-b");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ hand: [a, b], deck: 10 }, { deck: 10 });
    ok(engine.asPlayerOne().ink(a));
    refused(engine.asPlayerOne().ink(b));
  });
});

describe("Drying, questing and lore", () => {
  it("Glossary 'drying' + CR 4.5: a character played this turn can't quest", () => {
    const fresh = char("fresh", { cost: 1 });
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ hand: [fresh], inkwell: 1, deck: 10 }, { deck: 10 });
    ok(engine.asPlayerOne().playCard(fresh));
    refused(engine.asPlayerOne().quest(fresh));
  });

  it("CR 4.5.1: questing exerts the character and gains its lore value", () => {
    const quester = char("quester", { lore: 3 });
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ play: [quester], deck: 10 }, { deck: 10 });
    ok(engine.asPlayerOne().quest(quester));
    expect(engine.getLore(PLAYER_ONE)).toBe(3);
    expect(engine.isExerted(quester)).toBe(true);
  });

  it("CR 1.11.3 + CR 1.8.1.1: reaching 20 lore wins the game", () => {
    const quester = char("winner", { lore: 2 });
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ play: [quester], lore: 18, deck: 10 }, { deck: 10 });
    ok(engine.asPlayerOne().quest(quester));
    expect(engine.asPlayerOne().getWinner()).toBe(PLAYER_ONE);
  });
});

describe("CR 4.6 challenges", () => {
  it("CR 4.6.4: only an exerted opposing character can be challenged", () => {
    const attacker = char("attacker");
    const readyDefender = char("ready-defender");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ play: [attacker], deck: 10 }, { play: [readyDefender], deck: 10 });
    refused(engine.asPlayerOne().challenge(attacker, readyDefender));
  });

  it("CR 4.6.6 + CR 1.8.1.4: damage is dealt both ways and lethal damage banishes", () => {
    const attacker = char("attacker", { strength: 3, willpower: 4 });
    const defender = char("defender", { strength: 2, willpower: 3 });
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { play: [attacker], deck: 10 },
      { play: [{ card: defender, exerted: true }], deck: 10 },
    );
    ok(engine.asPlayerOne().challenge(attacker, defender));
    expect(engine.asPlayerOne().getDamage(attacker)).toBe(2);
    expect(engine.getCardDefinitionIdsInZone("discard", PLAYER_TWO)).toContain("defender");
  });

  it("CR 8.9: Rush lets a drying character challenge", () => {
    const rusher = char("rusher", { cost: 1 }, [rush] as never[]);
    const defender = char("rush-defender");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { hand: [rusher], inkwell: 1, deck: 10 },
      { play: [{ card: defender, exerted: true }], deck: 10 },
    );
    ok(engine.asPlayerOne().playCard(rusher));
    ok(engine.asPlayerOne().challenge(rusher, defender));
  });

  it("CR 8.6 + CR 8.2: only Evasive or Alert characters can challenge an Evasive character", () => {
    const plain = char("plain");
    const alertChar = char("alert-char", {}, [alert] as never[]);
    const evader = char("evader", {}, [evasive] as never[]);
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { play: [plain, alertChar], deck: 10 },
      { play: [{ card: evader, exerted: true }], deck: 10 },
    );
    refused(engine.asPlayerOne().challenge(plain, evader));
    ok(engine.asPlayerOne().challenge(alertChar, evader));
  });

  it("CR 8.3: an opponent must challenge an exerted Bodyguard if able", () => {
    const attacker = char("bg-attacker");
    const guard = char("guard", {}, [bodyguard] as never[]);
    const other = char("other");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { play: [attacker], deck: 10 },
      { play: [{ card: guard, exerted: true }, { card: other, exerted: true }], deck: 10 },
    );
    refused(engine.asPlayerOne().challenge(attacker, other));
    ok(engine.asPlayerOne().challenge(attacker, guard));
  });

  it("CR 8.8: Resist reduces damage dealt to the character", () => {
    const attacker = char("resist-attacker", { strength: 3 });
    const tough = char("tough", { willpower: 5 }, [resist(2)] as never[]);
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { play: [attacker], deck: 10 },
      { play: [{ card: tough, exerted: true }], deck: 10 },
    );
    ok(engine.asPlayerOne().challenge(attacker, tough));
    expect(engine.asPlayerOne().getDamage(tough)).toBe(1);
  });
});

describe("Turn-end constraints", () => {
  it("CR 8.7: a Reckless character can't quest, and blocks ending the turn while it can challenge", () => {
    const wild = char("wild", {}, [reckless] as never[]);
    const target = char("reckless-target");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { play: [wild], deck: 10 },
      { play: [{ card: target, exerted: true }], deck: 10 },
    );
    refused(engine.asPlayerOne().quest(wild));
    refused(engine.asPlayerOne().passTurn());
    ok(engine.asPlayerOne().challenge(wild, target));
    ok(engine.asPlayerOne().passTurn());
  });
});

describe("Songs and Shift", () => {
  it("CR 5.4.4.2: a song can be sung by exerting a character whose cost is at least the song's", () => {
    const song = createMockSong({ id: "song", name: "Song", cost: 3, text: "A test song." });
    const small = char("small-singer", { cost: 2 });
    const big = char("big-singer", { cost: 3 });
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ hand: [song], play: [small, big], deck: 10 }, { deck: 10 });
    refused(engine.asPlayerOne().singSong(song, small));
    ok(engine.asPlayerOne().singSong(song, big));
  });

  it("CR 8.10: a shifted character keeps the damage of the card under it", () => {
    const base = createMockCharacter({ id: "base-form", name: "Hero", version: "Base", cost: 2, strength: 2, willpower: 4, lore: 1 });
    const floodborn = createMockCharacter({
      id: "shift-form",
      name: "Hero",
      version: "Floodborn",
      cost: 5,
      strength: 4,
      willpower: 6,
      lore: 2,
      abilities: [shift(3)] as never[],
    });
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { hand: [floodborn], play: [{ card: base, damage: 2 }], inkwell: 3, deck: 10 },
      { deck: 10 },
    );
    ok(engine.asPlayerOne().playCard(floodborn, { cost: { cost: "shift", shiftTarget: base } } as never));
    expect(engine.asPlayerOne().getDamage(floodborn)).toBe(2);
  });
});

describe("CR 8.15 Ward", () => {
  it("CR 8.15: Ward characters still take effects that don't choose them", () => {
    const warded = char("warded", {}, [ward] as never[]);
    const attacker = char("ward-attacker");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { play: [attacker], deck: 10 },
      { play: [{ card: warded, exerted: true }], deck: 10 },
    );
    // Challenging is a turn action, not an effect choice (CR 4.6), so Ward doesn't stop it.
    ok(engine.asPlayerOne().challenge(attacker, warded));
  });
});

describe("CR 8.16 Adventurous (printed as \"must quest if able\" before CR 2.3)", () => {
  it("CR 8.16: the player can't end their turn while the character is ready and able to quest", () => {
    const opposing = char("adventurer");
    const engine = LorcanaMultiplayerTestEngine.createWithFixture(
      { hand: [woodyTownSheriff], inkwell: woodyTownSheriff.cost, deck: 10 },
      { play: [opposing], deck: 10 },
    );
    ok(engine.asPlayerOne().playCard(woodyTownSheriff, { targets: [opposing] }));
    ok(engine.asPlayerOne().resolvePendingByCard(woodyTownSheriff, { targets: [opposing] }));
    ok(engine.asPlayerOne().passTurn());
    refused(engine.asPlayerTwo().passTurn());
    ok(engine.asPlayerTwo().quest(opposing));
    ok(engine.asPlayerTwo().passTurn());
  });
});

describe("CR 1.8 game state check", () => {
  it("CR 1.8.1.2: a player who ends their turn with an empty deck loses", () => {
    const engine = LorcanaMultiplayerTestEngine.createWithFixture({ deck: 0 }, { deck: 10 });
    ok(engine.asPlayerOne().passTurn());
    expect(engine.asPlayerTwo().getWinner()).toBe(PLAYER_TWO);
  });
});
