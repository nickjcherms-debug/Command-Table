// Per-device beginner progress for one hub game: whether the guided game was
// finished or skipped, and how many games were played (hints fade after a few).
// Browser storage is a convenience here; every read and write may fail.

export type TutorialGame = "onepiece" | "fab" | "digimon" | "lorcana" | "magic";

export interface TutorialProgress {
  tourDone: boolean;
  gamesPlayed: number;
  /** null: follow the default (on for the first few games); otherwise the person's choice. */
  hints: boolean | null;
}

/** Games after which hints turn off unless the person turns them back on. */
export const HINT_GAMES = 3;

const key = (game: TutorialGame) => `commandtable.tutorial.${game}`;
const EMPTY: TutorialProgress = { tourDone: false, gamesPlayed: 0, hints: null };

export function loadProgress(game: TutorialGame): TutorialProgress {
  try {
    const raw = localStorage.getItem(key(game));
    if (!raw) return { ...EMPTY };
    const value = JSON.parse(raw) as Partial<TutorialProgress>;
    return {
      tourDone: value.tourDone === true,
      gamesPlayed: typeof value.gamesPlayed === "number" && value.gamesPlayed >= 0 ? value.gamesPlayed : 0,
      hints: typeof value.hints === "boolean" ? value.hints : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveProgress(game: TutorialGame, progress: TutorialProgress): TutorialProgress {
  try {
    localStorage.setItem(key(game), JSON.stringify(progress));
  } catch {
    // Private windows and blocked storage: progress lasts this visit only.
  }
  return progress;
}

export function hintsOn(progress: TutorialProgress): boolean {
  return progress.hints ?? progress.gamesPlayed < HINT_GAMES;
}
