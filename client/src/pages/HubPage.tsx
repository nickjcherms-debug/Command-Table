import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";

import { CommandTableMark, GameEmblem, type EmblemGame } from "../components/brand/Emblems";
import { GameShell } from "../components/chrome/GameShell";
import { HubFeatures } from "../components/hub/HubFeatures";
import { TableGlimpse } from "../components/hub/HubPreviews";
import { HubSocial } from "../components/members/HubSocial";
import { SETUP_FORMATS } from "../data/formatRegistry";
import { useResumables } from "../hooks/useResumables";
import { useMemberStore } from "../stores/memberStore";
import { newestDecks } from "./hubDecks";
import { PORTAL_SIZE, RING_HEIGHT, RING_TILE, ringOffsets } from "./hubRing";

/**
 * The hub: the site's front door for every game. Seven worlds ring a violet
 * portal; Magic opens its dashboard at /mtg and each other game its own page.
 * Each world keeps its own colour inside its tile; the frame is stone and gold.
 */

interface World {
  key: EmblemGame;
  name: string; // proper noun, not translated
  status: "openNow" | "preview" | "nextUp" | "planned";
  /** The game's own colour: the tile's top band and heading. */
  accent: string;
}

/** Ring order: Magic at the top, then clockwise. */
const WORLDS: World[] = [
  { key: "mtg", name: "Magic: The Gathering", status: "openNow", accent: "#e0c27a" },
  { key: "lorcana", name: "Disney Lorcana", status: "preview", accent: "#f3d993" },
  { key: "onepiece", name: "One Piece", status: "preview", accent: "#ffb59e" },
  { key: "digimon", name: "DIGIMON_", status: "openNow", accent: "#39ff88" },
  { key: "fab", name: "Flesh and Blood", status: "preview", accent: "#ff8a7f" },
  { key: "swu", name: "Star Wars: Unlimited", status: "preview", accent: "#8fd6ff" },
  { key: "gundam", name: "Gundam Card Game", status: "preview", accent: "#f5c518" },
];


const STATUS_CHIP: Record<World["status"], string> = {
  openNow: "bg-ember text-abyss border-ember",
  preview: "border-parchment/70 text-parchment",
  nextUp: "border-rune/50 text-rune",
  planned: "border-rune/50 text-rune",
};

const RING = ringOffsets(WORLDS.length);

/** On wide screens each tile is a fixed-size card at its place on the ring. */
function ringStyle(index: number): CSSProperties {
  return {
    "--x": `${RING[index]!.x}px`,
    "--y": `${RING[index]!.y}px`,
    "--w": `${RING_TILE.width}px`,
    "--h": `${RING_TILE.height}px`,
  } as CSSProperties;
}

export function HubPage() {
  const { t } = useTranslation("members");
  const navigate = useNavigate();
  const member = useMemberStore((s) => s.member);
  const { match, matchSummary, resumeMatch } = useResumables();
  const isManager = member?.role === "owner" || member?.role === "admin";
  const decks = newestDecks(3);

  return (
    <GameShell current="games">
      <div className="relative flex-1 overflow-hidden text-parchment">
        <div aria-hidden="true" className="arcane-backdrop pointer-events-none absolute inset-x-0 top-0 h-[1100px]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] bg-[radial-gradient(ellipse_at_65%_30%,rgb(109_63_192/0.28),transparent_60%)]" />

        <div className="relative mx-auto flex max-w-[1360px] flex-col gap-12 px-4 pb-20 pt-8 sm:px-8">
          {match && (
            <section aria-labelledby="hub-continue" className="stone-panel frame-corners flex flex-wrap items-center gap-4 px-5 py-4">
              <GameEmblem game="mtg" size={52} />
              <div className="min-w-0 flex-1">
                <h2 id="hub-continue" className="text-xs font-bold uppercase tracking-[0.18em] text-ember">{t("hub.continueTitle")}</h2>
                <p className="mt-1 text-[15px] font-semibold">
                  {matchSummary ? t("hub.resumeTurn", { turn: matchSummary.turn }) : "Magic: The Gathering"}
                  {matchSummary && <span className="font-normal text-rune"> · {matchSummary.isYourTurn ? t("hub.yourTurn") : t("hub.theirTurn")}</span>}
                </p>
              </div>
              <button type="button" onClick={resumeMatch} className="min-h-11 rounded-lg bg-ember px-5 font-bold text-abyss hover:bg-ember-bright">
                {t("hub.returnToTable")}
              </button>
            </section>
          )}

          <section aria-labelledby="hub-hero" className="grid items-center gap-10 pt-4 lg:grid-cols-[1fr_1.1fr]">
            <div className="flex flex-col items-start gap-5">
              <p className="text-sm text-rune">{t("hub.welcome", { name: member?.displayName ?? "" })}</p>
              <p className="eyebrow">{t("hub.landing.eyebrow")}</p>
              <h1 id="hub-hero" className="ty-hero">
                {t("hub.landing.title")} <em className="accent-word">{t("hub.landing.accent")}</em>
              </h1>
              <p className="max-w-[34rem] text-[18px] leading-relaxed text-rune">{t("hub.landing.lede")}</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => navigate("/setup")} className="min-h-12 rounded-lg bg-ember px-6 text-[15px] font-bold text-abyss shadow-[0_8px_24px_rgb(233_196_106/0.25)] hover:bg-ember-bright">
                  {t("hub.playMagic")}
                </button>
                <button type="button" onClick={() => navigate("/multiplayer")} className="min-h-12 rounded-lg border border-ember/60 bg-rampart/60 px-6 text-[15px] font-semibold text-parchment hover:bg-ember/10">
                  {t("hub.landing.playOnline")}
                </button>
              </div>
              <ul aria-label={t("hub.landing.statsLabel")} className="mt-2 grid w-full max-w-[34rem] grid-cols-2 gap-3 sm:grid-cols-4">
                {[t("hub.landing.stats.games"), t("hub.landing.stats.formats", { count: SETUP_FORMATS.length }), t("hub.landing.stats.rivals"), t("hub.landing.stats.levels")].map((stat) => (
                  <li key={stat} className="frame-corners rounded-lg border border-rampart-edge bg-rampart/50 px-3 py-2 text-center text-[13px] text-parchment">{stat}</li>
                ))}
              </ul>
            </div>
            <TableGlimpse />
          </section>

          <section aria-labelledby="worlds-h" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 xl:sr-only">
              <h2 id="worlds-h" className="ty-section !text-3xl">{t("hub.chooseWorld")}</h2>
              <span className="text-sm text-rune">{t("hub.worldsStatus", {
                open: WORLDS.filter((world) => world.status === "openNow").length,
                preview: WORLDS.filter((world) => world.status === "preview").length,
              })}</span>
            </div>
            <div className="relative grid grid-cols-1 gap-5 min-[640px]:grid-cols-3 xl:block xl:h-[var(--ring-h)]" style={{ "--ring-h": `${RING_HEIGHT}px` } as CSSProperties}>
              <div aria-hidden="true" style={{ "--portal": `${PORTAL_SIZE}px` } as CSSProperties} className="hidden xl:absolute xl:left-1/2 xl:top-1/2 xl:flex xl:h-[var(--portal)] xl:w-[var(--portal)] xl:-translate-x-1/2 xl:-translate-y-1/2 xl:items-center xl:justify-center xl:rounded-full xl:border-2 xl:border-ember/50 xl:bg-[radial-gradient(circle,#6d3fc0_0%,#2a1b3d_55%,#0e0a16_100%)] xl:shadow-[0_0_80px_rgb(167_139_250/0.45)]">
                <CommandTableMark size={160} />
              </div>
              {WORLDS.map((world, index) => {
                const live = world.status === "openNow" || world.status === "preview";
                const action = t(world.status === "openNow" ? "hub.openTable" : "hub.openPreview");
                return (
                  <article
                    key={world.key}
                    style={{ ...ringStyle(index), borderTopColor: world.accent }}
                    className={`stone-panel frame-corners flex flex-col gap-2 border-t-[3px] p-4 xl:absolute xl:left-1/2 xl:top-1/2 xl:w-[var(--w)] xl:h-[var(--h)] xl:overflow-hidden xl:[transform:translate(calc(-50%_+_var(--x)),calc(-50%_+_var(--y)))] motion-safe:transition-shadow hover:shadow-[0_0_28px_rgb(233_196_106/0.35)] ${live ? "" : "opacity-60"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <GameEmblem game={world.key} size={84} className="-mt-1" />
                      <span className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${STATUS_CHIP[world.status]}`}>
                        {t(`hub.${world.status}`)}
                      </span>
                    </div>
                    <h3 style={{ color: world.accent }} className="font-display text-[19px] font-bold leading-tight xl:line-clamp-2">{world.name}</h3>
                    <p className="flex-1 text-sm text-parchment/85 xl:line-clamp-3">{t(world.key === "mtg" ? "hub.mtgBlurb" : `hub.${world.key}`)}</p>
                    {live && (
                      <Link
                        to={`/${world.key}`}
                        aria-label={`${action} — ${world.name}`}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-ember px-3 text-sm font-bold text-abyss no-underline hover:bg-ember-bright"
                      >
                        {action}
                      </Link>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
            <HubSocial />
            {decks.length > 0 && (
              <section aria-labelledby="hub-decks" className="stone-panel frame-corners flex flex-col gap-2 p-5">
                <h2 id="hub-decks" className="text-xs font-bold uppercase tracking-[0.15em] text-ember">{t("hub.yourDecks")}</h2>
                <ul className="flex flex-col gap-1">
                  {decks.map((deck) => (
                    <li key={deck.name}>
                      <Link
                        to={`/deck-builder?deck=${encodeURIComponent(deck.name)}`}
                        className="flex min-h-11 items-center rounded px-2 text-parchment no-underline hover:bg-white/5"
                      >
                        {deck.name}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link to="/my-decks" className="self-start text-sm text-ember underline-offset-4 hover:underline">{t("hub.allDecks")}</Link>
              </section>
            )}
            {isManager && (
              <section aria-labelledby="owner-h" className="rounded-xl border-2 border-dashed border-ember/40 p-5">
                <h2 id="owner-h" className="mb-1 text-xs uppercase tracking-[0.15em] text-rune">{t("hub.ownerTools")}</h2>
                <p className="mb-3 text-sm text-parchment/85">{t("hub.ownerToolsBody")}</p>
                <Link to="/admin" className="inline-flex min-h-11 items-center rounded-md border-2 border-parchment/70 px-3.5 font-semibold text-parchment no-underline hover:bg-white/5">
                  {t("hub.manageMembers")}
                </Link>
              </section>
            )}
          </div>

          <HubFeatures />
        </div>
      </div>
    </GameShell>
  );
}
