import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { PUBLIC_WORLDS } from "./hubWorlds";
import { CommanderGlimpse, DecksGlimpse, OnlineGlimpse, RulesGlimpse, WorldsGlimpse } from "./HubPreviews";

interface Feature {
  key: "table" | "rules" | "decks" | "worlds" | "online";
  Picture: ComponentType;
  /** Where the section's link goes; its label is hub.landing.<key>.link. */
  link?: { to: string; key: "table" | "decks" | "online" };
}

const FEATURES: Feature[] = [
  { key: "table", Picture: RulesGlimpse, link: { to: "/setup", key: "table" } },
  { key: "rules", Picture: CommanderGlimpse },
  { key: "decks", Picture: DecksGlimpse, link: { to: "/my-decks", key: "decks" } },
  { key: "worlds", Picture: WorldsGlimpse },
  { key: "online", Picture: OnlineGlimpse, link: { to: "/multiplayer", key: "online" } },
];

const FAQ = ["official", "cards", "install", "join", "bugs"] as const;

/** The hub's tour: five numbered features, then common questions. */
export function HubFeatures() {
  const { t } = useTranslation("members");
  return (
    <>
      {FEATURES.map(({ key, Picture, link }, index) => {
        const id = `feature-${key}`;
        const bullets = t(`hub.landing.${key}.bullets`, { returnObjects: true }) as string[];
        return (
          <section
            key={key}
            aria-labelledby={id}
            className="grid items-center gap-8 border-t border-rampart-edge/60 pt-12 lg:grid-cols-2 lg:gap-14"
          >
            <div className={index % 2 === 1 ? "lg:order-2" : ""}>
              <p className="eyebrow">{t(`hub.landing.${key}.eyebrow`)}</p>
              <h2 id={id} className="ty-section mt-3">
                {t(`hub.landing.${key}.title`)} <em className="accent-word">{t(`hub.landing.${key}.accent`)}</em>
              </h2>
              {key === "worlds" ? (
                <div className="mt-5 space-y-4">
                  {(["openNow", "preview"] as const).map((status) => {
                    const games = PUBLIC_WORLDS.filter((game) => game.status === status);
                    if (!games.length) return null;
                    return (
                      <div key={status}>
                        <p className="text-sm font-semibold text-rune">{t(`hub.${status}`)}</p>
                        <ul className="flex flex-wrap gap-x-5">
                          {games.map((game) => (
                            <li key={game.key}>
                              <Link to={`/${game.key}`} className="inline-flex min-h-11 items-center text-parchment underline decoration-ember/60 underline-offset-4 hover:decoration-ember">
                                {game.name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <p className="mt-4 max-w-[34rem] text-[17px] leading-relaxed text-rune">{t(`hub.landing.${key}.body`)}</p>
                  <ul className="mt-5 flex flex-col gap-2.5">
                    {bullets.map((bullet) => (
                      <li key={bullet} className="flex items-center gap-3 text-parchment">
                        <span aria-hidden="true" className="size-2 rotate-45 border border-ember" />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {link && (
                <Link to={link.to} className="mt-6 inline-flex min-h-11 items-center gap-2 text-ember underline decoration-ember/50 underline-offset-4 hover:decoration-ember">
                  {t(`hub.landing.${link.key}.link`)} <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>
            <Picture />
          </section>
        );
      })}

      <section aria-labelledby="hub-faq" className="mx-auto w-full max-w-3xl border-t border-rampart-edge/60 pt-12">
        <p className="eyebrow">{t("hub.landing.faq.eyebrow")}</p>
        <h2 id="hub-faq" className="ty-section mt-3">{t("hub.landing.faq.title")}</h2>
        <div className="mt-6 flex flex-col gap-3">
          {FAQ.map((key) => (
            <details key={key} className="group rounded-xl border border-rampart-edge bg-rampart/70 px-5 py-1 open:border-ember/40">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 font-semibold text-parchment [&::-webkit-details-marker]:hidden">
                {t(`hub.landing.faq.${key}.q`)}
                <span aria-hidden="true" className="text-ember transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="pb-4 leading-relaxed text-rune">{t(`hub.landing.faq.${key}.a`)}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
