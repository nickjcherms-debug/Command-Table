import { useTranslation } from "react-i18next";

import type { EmblemGame } from "../brand/Emblems";
import { WORLDS } from "./hubWorlds";

/** Opens the publisher's own page for a game's real cards in a new tab. */
export function CardShopLink({ game, className = "" }: { game: EmblemGame; className?: string }) {
  const { t } = useTranslation("members");
  const world = WORLDS.find(({ key }) => key === game)!;
  return (
    <a
      href={world.shop.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${t("hub.buyCards", { maker: world.shop.maker })} — ${world.name} ${t("hub.newTab")}`}
      className={`inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4 opacity-90 hover:opacity-100 ${className}`}
    >
      {t("hub.buyCards", { maker: world.shop.maker })} <span aria-hidden="true">↗</span>
    </a>
  );
}
