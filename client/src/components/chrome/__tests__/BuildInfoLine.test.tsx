import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BuildInfoLine } from "../BuildInfoLine";

vi.mock("../../../hooks/useCardDataMeta.ts", () => ({
  useCardDataMeta: () => null,
}));

// Moved here from the game menu, which no longer shows the build line; the
// Help sheet does.
describe("BuildInfoLine", () => {
  afterEach(() => cleanup());

  it.each([
    {
      preview: true,
      origin: "https://preview.commandtable.win",
      text: `v${__APP_VERSION__} ${__BUILD_HASH__}`,
      href: `${__GIT_REPO_URL__}/commit/${__BUILD_HASH__}`,
    },
    {
      preview: false,
      origin: "https://preview.commandtable.win",
      text: `v${__APP_VERSION__}`,
      href: __GIT_REPO_URL__,
    },
    {
      preview: true,
      origin: "https://commandtable.win",
      text: `v${__APP_VERSION__}`,
      href: __GIT_REPO_URL__,
    },
  ])(
    "shows the build hash beside the version only on preview builds at the preview origin (preview=$preview, origin=$origin)",
    ({ preview, origin, text, href }) => {
      const originalLocation = window.location;
      vi.stubGlobal("__IS_PREVIEW_BUILD__", preview);
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...originalLocation, origin },
        writable: true,
      });
      try {
        render(<BuildInfoLine />);
        expect(screen.getByRole("link", { name: text })).toHaveAttribute("href", href);
      } finally {
        vi.unstubAllGlobals();
        Object.defineProperty(window, "location", {
          configurable: true,
          value: originalLocation,
          writable: true,
        });
      }
    },
  );
});
