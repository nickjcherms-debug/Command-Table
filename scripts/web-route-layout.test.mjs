import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const sourceRoot = new URL("../client/src/", import.meta.url);
const app = readFileSync(new URL("App.tsx", sourceRoot), "utf8");

// These public links are used by the hub, bookmarks, desktop deep links, and
// multiplayer invitations. A source move must keep each route on its game.
const routes = [
  ["/", "HubPage", "platform/routes"],
  ["/mtg", "MenuPage", "games/mtg/routes"],
  ["/setup", "GameSetupPage", "games/mtg/routes"],
  ["/multiplayer", "MultiplayerPage", "games/mtg/routes"],
  ["/my-decks", "MyDecksPage", "games/mtg/routes"],
  ["/deck-builder", "DeckBuilderPage", "games/mtg/routes"],
  ["/coverage", "CoveragePage", "games/mtg/routes"],
  ["/draft", "DraftLandingPage", "games/mtg/routes"],
  ["/draft/quick", "DraftPage", "games/mtg/routes"],
  ["/draft-pod", "DraftPodPage", "games/mtg/routes"],
  ["/draft-spectator", "DraftSpectatorPage", "games/mtg/routes"],
  ["/tournament", "TournamentLandingPage", "games/mtg/routes"],
  ["/tournament/:code", "TournamentPage", "games/mtg/routes"],
  ["/game/:id", "GamePage", "games/mtg/routes", "GameRouteElement"],
  ["/replay", "ReplayPage", "games/mtg/routes"],
  ["/digimon", "DigimonPage", "games/digimon/routes"],
  ["/digimon/decks", "DigimonDecksPage", "games/digimon/routes"],
  ["/lorcana", "LorcanaPage", "games/lorcana/routes"],
  ["/onepiece", "OnePiecePage", "games/onepiece/routes"],
  ["/admin", "AdminPage", "platform/routes"],
  ["/open-desktop", "OpenDesktopPage", "platform/routes"],
];

test("public URL registrations still point to their game or platform routes", () => {
  const registered = new Map([...app.matchAll(/<Route path="([^"]+)" element=\{([^\n]+)/g)]
    .map(([, path, element]) => [path, element]));
  for (const [url, page, folder, routeElement = page] of routes) {
    assert.ok(registered.get(url)?.includes("<" + routeElement + " "), "Missing or changed route: " + url);
    assert.ok(app.includes('"./' + folder + "/" + page + '"'), "Missing route import: " + page);
    assert.ok(existsSync(new URL(folder + "/" + page + ".tsx", sourceRoot)), "Missing route file: " + page);
  }
});
