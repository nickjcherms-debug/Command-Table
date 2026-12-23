import { useTranslation } from "react-i18next";

import { type EmblemGame, GameEmblem } from "../../../components/brand/Emblems";
import { START_ICONS } from "./startIcons";

export type StartChoice = "ai" | "online" | "local" | "decks";

const CHOICES: StartChoice[] = ["ai", "online", "local", "decks"];
const NUMERALS = ["I", "II", "III", "IV"];

/**
 * A game's front door, laid out like Magic's: four tiles that each open one
 * way to play. Colors come from the game's own palette.
 */
export function GameStartPage({
  game,
  name,
  accent,
  panel,
  available = CHOICES,
  onChoose,
}: {
  game: Exclude<EmblemGame, "mtg">;
  /** The game's display name, for the heading. */
  name: string;
  /** Headings, borders and the hover glow. */
  accent: string;
  /** Tile background. */
  panel: string;
  /** Ways to play this game offers yet; the rest show as coming soon. */
  available?: StartChoice[];
  onChoose: (choice: StartChoice) => void;
}) {
  const { t } = useTranslation("game");
  const icons = START_ICONS[game];
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-2">
        <p className="font-['JetBrains_Mono_Variable'] text-xs uppercase tracking-[0.25em]" style={{ color: accent }}>
          {t("start.eyebrow", { name })}
        </p>
        <h2 className="text-3xl font-semibold sm:text-4xl">{t("start.title")}</h2>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CHOICES.map((choice, index) => {
          const open = available.includes(choice);
          return (
          <button
            key={choice}
            type="button"
            disabled={!open}
            onClick={() => onChoose(choice)}
            style={{ borderColor: `${accent}66`, backgroundColor: panel, ["--accent" as string]: accent }}
            className="group flex min-h-72 flex-col items-center gap-3 rounded-xl border p-5 text-center transition-shadow hover:border-[var(--accent)] hover:shadow-[0_0_24px_var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:border-[inherit]"
          >
            <span className="font-serif text-xl italic opacity-70" aria-hidden="true" style={{ color: accent }}>
              {NUMERALS[index]}
            </span>
            {icons?.[choice] ? (
              <img src={icons[choice]} alt="" width={112} height={112} className="h-28 w-28 object-contain" />
            ) : (
              <GameEmblem game={game} size={96} className="opacity-90" />
            )}
            <span className="text-xl font-semibold">{t(`start.${choice}.title`)}</span>
            <span className="font-['JetBrains_Mono_Variable'] text-[11px] uppercase tracking-[0.2em]" style={{ color: accent }}>
              {t(`start.${choice}.kicker`)}
            </span>
            <span className="text-sm opacity-80">{t(`start.${choice}.body`)}</span>
            <span className="mt-auto pt-2 text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>
              {open ? t("start.enter") : t("start.soon")}
            </span>
          </button>
          );
        })}
      </div>
    </main>
  );
}

/** Returns from a mode's setup to the start page. */
export function StartBack({ onBack, accent }: { onBack: () => void; accent: string }) {
  const { t } = useTranslation("game");
  return (
    <button type="button" onClick={onBack} className="mx-auto mt-4 flex min-h-11 w-full max-w-xl items-center px-4 text-sm hover:underline" style={{ color: accent }}>
      ← {t("start.back")}
    </button>
  );
}
