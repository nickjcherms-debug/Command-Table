import { useTranslation } from "react-i18next";

import { type EmblemGame, CollectorCrest } from "../../../components/brand/Emblems";
import { CardShopLink } from "../../../components/hub/CardShopLink";
import { START_ICONS } from "./startIcons";

export type StartChoice = "ai" | "online" | "local" | "decks";

const CHOICES: StartChoice[] = ["ai", "online", "local", "decks"];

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
    <main className="flex w-full flex-col gap-4 px-4 py-4 sm:gap-7 sm:px-[3vw] sm:py-8">
      <div className="flex items-center gap-4">
        <CollectorCrest game={game} size={84} className="w-14 shrink-0 drop-shadow-lg sm:w-20" />
        <div className="min-w-0">
        <p className="font-['JetBrains_Mono_Variable'] text-xs uppercase tracking-[0.25em]" style={{ color: accent }}>
          {t("start.eyebrow", { name })}
        </p>
        <h2 className="text-2xl font-semibold sm:text-4xl">{t("start.title")}</h2>
        </div>
      </div>
      <div className="grid gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CHOICES.map((choice) => {
          const open = available.includes(choice);
          return (
          <button
            key={choice}
            type="button"
            disabled={!open}
            onClick={() => onChoose(choice)}
            style={{ borderColor: `${accent}66`, backgroundColor: panel, backgroundImage: open ? `radial-gradient(ellipse at top, ${accent}1c, transparent 72%)` : undefined, ["--accent" as string]: accent }}
            className="group grid min-w-0 grid-cols-[3.5rem_1fr] items-center gap-x-4 gap-y-1 rounded-2xl border p-4 text-left shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white enabled:hover:shadow-[0_8px_30px_-14px_var(--accent)] motion-safe:transition-transform motion-safe:enabled:hover:-translate-y-1 disabled:cursor-not-allowed disabled:border-dashed sm:flex sm:min-h-72 sm:flex-col sm:gap-3 sm:p-5 sm:text-center"
          >
            <img src={icons[choice]} alt="" width={96} height={96} draggable={false}
              className="row-span-3 w-14 object-contain drop-shadow-lg group-disabled:grayscale sm:w-24" />
            <span className="text-xl font-semibold">{t(`start.${choice}.title`)}</span>
            <span className="text-sm opacity-80">{t(`start.${choice}.body`)}</span>
            <span className="mt-auto pt-1 text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>
              {open ? <span aria-hidden="true">→</span> : t("start.soon")}
            </span>
          </button>
          );
        })}
      </div>
      <CardShopLink game={game} className="self-center" />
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
