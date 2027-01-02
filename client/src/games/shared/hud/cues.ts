import { useEffect } from "react";

import { audioManager } from "../../../audio/AudioManager";

export type CueKind = "play" | "resource" | "ability" | "attack" | "block" | "damage" | "heal" | "score" | "destroy" | "draw" | "discard" | "token" | "counter";

/** Something an engine says just happened. Each game's overlay builds these from its engine's own events. */
export interface Cue {
  /** Only grows within a match; cues of one moment may share an id. */
  id: number;
  kind: CueKind;
  /** The player it happened to. */
  seat?: string;
  /** The card it happened to, by instance id. */
  cardId?: string;
  /** Damage dealt, points gained, cards drawn. */
  amount?: number;
}

/** The sound each cue makes, by the name of the Magic event that makes the same one. */
const SOUNDS: Record<CueKind, string> = {
  play: "SpellCast",
  resource: "LandPlayed",
  ability: "AbilityActivated",
  attack: "AttackersDeclared",
  block: "BlockersDeclared",
  damage: "DamageDealt",
  heal: "LifeGained",
  score: "LifeGained",
  destroy: "CreatureDestroyed",
  draw: "CardDrawn",
  discard: "PermanentSacrificed",
  token: "TokenCreated",
  counter: "CounterAdded",
};

/** Plays each sound once, however many cues share it: five cards drawn together are one draw. */
export function playCues(cues: readonly Cue[]): void {
  for (const sound of new Set(cues.map((cue) => SOUNDS[cue.kind]))) audioManager.playSfx(sound);
}

/** Battle music while `playing`, the menu's music after. */
export function useMatchMusic(playing: boolean): void {
  useEffect(() => {
    if (!playing) return;
    audioManager.setContext("battlefield");
    return () => audioManager.setContext("menu");
  }, [playing]);
}
