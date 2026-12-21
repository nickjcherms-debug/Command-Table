// Typed translation keys: augment i18next with the English catalogs as the
// type oracle so `t("bad.key")` is a compile error. Only English is imported for
// types — other locales are runtime-only and may lag without breaking the build.
// `import type` (not plain import) is required under `verbatimModuleSyntax` so the
// JSON never becomes a runtime import in this declaration file.
import type common from "./locales/en/common.json";
import type deckBuilder from "./locales/en/deck-builder.json";
import type digimon from "./locales/en/digimon.json";
import type lorcana from "./locales/en/lorcana.json";
import type onepiece from "./locales/en/onepiece.json";
import type fab from "./locales/en/fab.json";
import type gundam from "./locales/en/gundam.json";
import type swu from "./locales/en/swu.json";
import type online from "./locales/en/online.json";
import type decks from "./locales/en/decks.json";
import type platform from "./locales/en/platform.json";
import type draft from "./locales/en/draft.json";
import type game from "./locales/en/game.json";
import type members from "./locales/en/members.json";
import type menu from "./locales/en/menu.json";
import type multiplayer from "./locales/en/multiplayer.json";
import type replay from "./locales/en/replay.json";
import type settings from "./locales/en/settings.json";
import type tournament from "./locales/en/tournament.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof common;
      menu: typeof menu;
      game: typeof game;
      "deck-builder": typeof deckBuilder;
      draft: typeof draft;
      settings: typeof settings;
      multiplayer: typeof multiplayer;
      replay: typeof replay;
      tournament: typeof tournament;
      members: typeof members;
      digimon: typeof digimon;
      lorcana: typeof lorcana;
      onepiece: typeof onepiece;
      fab: typeof fab;
      gundam: typeof gundam;
      swu: typeof swu;
      online: typeof online;
      decks: typeof decks;
      platform: typeof platform;
    };
  }
}
