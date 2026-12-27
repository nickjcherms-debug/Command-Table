import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CardImage } from "../card/CardImage";
import { GameEmblem } from "../brand/Emblems";
import { PUBLIC_WORLDS, type World } from "./hubWorlds";

/**
 * Small pictures of CommandTable's screens for the hub. They are built from
 * real card images loaded at runtime (never bundled), and are decorative: a
 * single labelled figure with nothing inside it to click or tab to.
 */
function Frame({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <figure
      aria-label={label}
      className={`frame-corners m-0 overflow-hidden rounded-2xl border border-rampart-edge bg-[linear-gradient(180deg,#1d1828,#120d1c)] p-4 shadow-[0_24px_60px_rgb(0_0_0/0.5),0_0_0_1px_rgb(233_196_106/0.12)] ${className}`}
    >
      <div aria-hidden="true" className="h-full">{children}</div>
    </figure>
  );
}

function Card({ name, className = "" }: { name: string; className?: string }) {
  return (
    // CardImage sizes itself for the match table; here it fills its frame.
    <div className={`aspect-[63/88] overflow-hidden rounded-[6%] bg-abyss shadow-[0_6px_14px_rgb(0_0_0/0.5)] [&>div]:h-full [&>div]:w-full ${className}`}>
      <CardImage cardName={name} size="normal" className="!h-full !w-full" />
    </div>
  );
}

const Chip = ({ children, gold = false }: { children: ReactNode; gold?: boolean }) => (
  <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${gold ? "border-ember bg-ember text-abyss" : "border-rampart-edge text-rune"}`}>{children}</span>
);

/** One of a game's cards. A picture that fails to load leaves its blank frame, so the layout holds. */
function WorldCard({ world, index, className = "" }: { world: World; index: number; className?: string }) {
  const card = world.cards[index]!;
  if (world.key === "mtg") return <Card name={card} className={className} />;
  return (
    <div className={`aspect-[63/88] overflow-hidden rounded-[6%] bg-abyss shadow-[0_6px_14px_rgb(0_0_0/0.5)] ${className}`}>
      <img src={card} alt="" referrerPolicy="no-referrer" draggable={false} onError={(event) => { event.currentTarget.hidden = true; }} className="h-full w-full object-cover" />
    </div>
  );
}

/** One card from every game, laid out in two rows on the same table. */
export function GamesGlimpse() {
  const { t } = useTranslation("members");
  return (
    <Frame label={t("hub.landing.glimpse.label")} className="w-full">
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-3 py-1">
        {PUBLIC_WORLDS.map((world, i) => (
          <div key={world.key} className="w-[21%]">
            <div style={{ borderColor: world.accent }} className={`rounded-[7%] border ${i % 2 ? "rotate-2" : "-rotate-2"}`}><WorldCard world={world} index={0} /></div>
            <div style={{ color: world.accent }} className="mt-2.5 text-center text-xs font-semibold leading-tight">{world.name}</div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** The picked game's three cards, fanned with its lead card in front. */
export function WorldFan({ world, className = "" }: { world: World; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex items-center justify-center ${className}`}>
      <WorldCard key={world.cards[1]} world={world} index={1} className="w-[36%] translate-y-[4%] -rotate-[9deg]" />
      <WorldCard key={world.cards[0]} world={world} index={0} className="z-10 -mx-[8%] w-[42%]" />
      <WorldCard key={world.cards[2]} world={world} index={2} className="w-[36%] translate-y-[4%] rotate-[9deg]" />
    </div>
  );
}

/** The stack with a response waiting, and the prompt that explains it. */
export function RulesGlimpse() {
  const { t } = useTranslation("members");
  return (
    <Frame label={t("hub.landing.table.picture")}>
      <div className="grid grid-cols-[1fr_1.2fr] gap-4">
        <div className="flex flex-col gap-2">
          <div className="text-[10px] uppercase tracking-[0.2em] text-rune">{t("hub.landing.table.stack")}</div>
          <Card name="Counterspell" className="w-3/5 -rotate-2" />
          <Card name="Lightning Bolt" className="-mt-[55%] ml-[30%] w-3/5 rotate-3" />
        </div>
        <div className="frame-corners self-center rounded-lg border border-ember/50 bg-abyss/80 p-3 text-xs">
          <div className="font-semibold text-ember">{t("hub.landing.table.prompt")}</div>
          <p className="mt-1 text-parchment">{t("hub.landing.table.promptBody")}</p>
          <div className="mt-3 flex gap-2"><Chip gold>{t("hub.landing.table.respond")}</Chip><Chip>{t("hub.landing.table.pass")}</Chip></div>
        </div>
      </div>
    </Frame>
  );
}

/** The deck builder's grid with its view switch and bracket. */
export function DecksGlimpse() {
  const { t } = useTranslation("members");
  return (
    <Frame label={t("hub.landing.decks.picture")}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip gold>{t("hub.landing.decks.grid")}</Chip><Chip>{t("hub.landing.decks.stacks")}</Chip><Chip>{t("hub.landing.decks.list")}</Chip>
        <span className="ml-auto rounded-md border border-ember/60 px-2 py-0.5 text-[11px] font-semibold text-ember">{t("hub.landing.decks.bracket")}</span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {["Sol Ring", "Arcane Signet", "Command Tower", "Swords to Plowshares", "Counterspell", "Llanowar Elves", "Lightning Bolt", "Cultivate"].map((name) => (
          <Card key={name} name={name} />
        ))}
      </div>
    </Frame>
  );
}

export function WorldsGlimpse() {
  const { t } = useTranslation("members");
  return (
    <Frame label={t("hub.landing.worlds.picture")}>
      <div className="flex flex-wrap items-center justify-evenly gap-3 py-2">
        {PUBLIC_WORLDS.map(({ key }) => <GameEmblem key={key} game={key} size={64} />)}
      </div>
    </Frame>
  );
}

/** A private room: its code, the seats and the quick match button. */
export function OnlineGlimpse() {
  const { t } = useTranslation("members");
  return (
    <Frame label={t("hub.landing.online.picture")}>
      <div className="flex items-center justify-between">
        <div className="text-[10px] uppercase tracking-[0.2em] text-rune">{t("hub.landing.online.room")}</div>
        <div className="font-mono text-lg tracking-[0.3em] text-ember">K7QX</div>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5 text-sm">
        {["Nick", "Ashling", "Brannoc"].map((name) => (
          <li key={name} className="flex items-center justify-between rounded-md border border-rampart-edge bg-abyss/60 px-3 py-1.5 text-parchment">
            {name}<span className="text-[11px] text-emerald-300">{t("hub.landing.online.ready")}</span>
          </li>
        ))}
        <li className="rounded-md border border-dashed border-rampart-edge px-3 py-1.5 text-rune">{t("hub.landing.online.open")}</li>
      </ul>
      <div className="mt-3 rounded-md bg-ember px-3 py-2 text-center text-sm font-bold text-abyss">{t("hub.landing.online.quick")}</div>
    </Frame>
  );
}

/** Commander damage from each rival and your commander's tax, tracked for you. */
export function CommanderGlimpse() {
  const { t } = useTranslation("members");
  return (
    <Frame label={t("hub.landing.rules.picture")}>
      <div className="grid grid-cols-[0.8fr_minmax(0,1.2fr)] items-center gap-4">
        <div>
          <Card name="Atraxa, Praetors' Voice" />
          <div className="mt-2 text-center"><Chip gold>{t("hub.landing.rules.tax")}</Chip></div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-rune">{t("hub.landing.rules.damage")}</div>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {[["Ashling", 6], ["Brannoc", 14], ["Corvina", 0]].map(([name, dmg]) => (
              <li key={name} className="flex items-center gap-3 rounded-md border border-rampart-edge bg-abyss/60 px-3 py-1.5 text-parchment">
                <span className="flex-1">{name}</span>
                <span className="hidden h-1.5 w-20 overflow-hidden sm:block rounded bg-rampart-edge"><span className="block h-full bg-ember" style={{ width: `${(Number(dmg) / 21) * 100}%` }} /></span>
                <span className="w-10 text-right font-book text-lg">{dmg}<span className="text-xs text-rune">/21</span></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Frame>
  );
}
