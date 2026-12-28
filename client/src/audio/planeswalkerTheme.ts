import type { AudioThemeManifest, GamePhaseTag } from "./types";

/**
 * R2 public base URL for music assets. In production, music is served from R2 CDN.
 * In development, falls back to local files in /audio/music/.
 * Declared as __AUDIO_BASE_URL__ so Vite can inject it at build time.
 */
declare const __AUDIO_BASE_URL__: string;
const AUDIO_BASE_URL =
  typeof __AUDIO_BASE_URL__ !== "undefined" ? __AUDIO_BASE_URL__ : "";

/** One music slot. `file` names a CC-BY track in /audio/music (credits: CREDITS.md). */
function track(id: string, file: string, name: string, phase: GamePhaseTag) {
  return { id, url: `ct-${file}.m4a`, phase, label: name };
}

const CASTLECALL = "castlecall";
const FANTASY_ARMIES = "fantasy-armies";
const DARKNESS_MARCH = "darkness-march";
const BLACKMOOR = "blackmoor-colossus";

/** Planeswalker theme — CC-BY orchestral fantasy music (Alexandr Zhelanov, Matthew Pablo). */
export const PLANESWALKER_THEME: AudioThemeManifest = {
  id: "planeswalker",
  name: "Planeswalker",
  version: 2,
  author: "Alexandr Zhelanov & Matthew Pablo (CC-BY)",
  description:
    "Orchestral fantasy soundtrack with phase-aware battlefield music that intensifies as the game progresses",
  baseUrl: AUDIO_BASE_URL || "/audio/music",
  phaseBreakpoints: { mid: 5, late: 10 },
  sfx: [
    { eventType: "DamageDealt", url: "/audio/sfx/sfx_combat_block_001.m4a" },
    { eventType: "LifeGained", url: "/audio/sfx/sfx_life_gain_001.m4a" },
    { eventType: "LifeLost", url: "/audio/sfx/sfx_life_loss_001.m4a" },
    { eventType: "SpellCast", url: "/audio/sfx/sfx_spell_cast_001.m4a" },
    { eventType: "CreatureDestroyed", url: "/audio/sfx/sfx_creature_destroy_001.m4a" },
    { eventType: "AttackersDeclared", url: "/audio/sfx/sfx_attack_declare_001.m4a" },
    { eventType: "BlockersDeclared", url: "/audio/sfx/sfx_combat_block_001.m4a" },
    { eventType: "LandPlayed", url: "/audio/sfx/sfx_land_play_001.m4a" },
    { eventType: "CardDrawn", url: "/audio/sfx/sfx_card_draw_002.m4a", volume: 0.3 },
    { eventType: "SpellCountered", url: "/audio/sfx/sfx_spell_counter_001.m4a" },
    { eventType: "TokenCreated", url: "/audio/sfx/sfx_token_create_001.m4a" },
    { eventType: "GameStarted", url: "/audio/sfx/sfx_game_start_001.m4a" },
    { eventType: "PermanentSacrificed", url: "/audio/sfx/sfx_sacrifice_001.m4a" },
    { eventType: "CounterAdded", url: "/audio/sfx/sfx_counter_add_001.m4a" },
    { eventType: "AbilityActivated", url: "/audio/sfx/sfx_ability_activate_001.m4a" },
  ],
  music: {
    menu: [
      track("menu-main", CASTLECALL, "Castlecall", "any"),
      track("menu-alt", FANTASY_ARMIES, "Fantasy Armies", "any"),
    ],
    deck_builder: [track("deck-builder", CASTLECALL, "Castlecall", "any")],
    lobby: [track("lobby-waiting", CASTLECALL, "Castlecall", "any")],
    battlefield: [
      track("battle-early-1", FANTASY_ARMIES, "Fantasy Armies", "early"),
      track("battle-mid-1", DARKNESS_MARCH, "Darkness March", "mid"),
      track("battle-late-1", BLACKMOOR, "Blackmoor Colossus", "late"),
      track("battle-any-1", DARKNESS_MARCH, "Darkness March", "any"),
    ],
    victory: [track("victory", FANTASY_ARMIES, "Fantasy Armies", "any")],
    defeat: [track("defeat", DARKNESS_MARCH, "Darkness March", "any")],
  },
};
