import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { useAudioContext } from "../audio/useAudioContext";
import { ScreenChrome } from "../components/chrome/ScreenChrome";
import { CardCoverageDashboard } from "../components/controls/CardCoverageDashboard";
import { MenuParticles } from "../components/menu/MenuParticles";

export function CoveragePage() {
  const navigate = useNavigate();
  const { t } = useTranslation("menu");
  useAudioContext("menu");

  return (
    // Window-height from tablet up, so the card list and the detail beside it scroll on their own.
    <div className="menu-scene relative flex min-h-screen flex-col overflow-hidden md:h-[calc(100dvh-4.5rem)] md:min-h-[36rem]">
      <MenuParticles />
      <ScreenChrome onBack={() => navigate("/")} />
      <div className="menu-scene__vignette" />
      <div className="menu-scene__sigil menu-scene__sigil--left" />
      <div className="menu-scene__sigil menu-scene__sigil--right" />
      <div className="menu-scene__haze" />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col px-2 pt-6 pb-4 sm:px-6 sm:pb-6 lg:px-8">
        {/* The Codex seal, naming this page in the grimoire set. */}
        <div className="mb-4 flex w-full items-center gap-3 px-4 sm:px-6 lg:px-10 2xl:px-14">
          <img src="/icons/sections/coverage.png" alt="" aria-hidden="true" className="h-12 w-12 sm:h-14 sm:w-14" />
          <span className="font-grimoire text-3xl font-bold text-ember-text">{t("navThemed.coverage")}</span>
        </div>
        <CardCoverageDashboard />
      </div>
    </div>
  );
}
