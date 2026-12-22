import { Route, Routes } from "react-router";

import { AppShell } from "../src/components/chrome/AppShell";
import { DeckLabPage } from "../src/pages/DeckLabPage";
import { seededRng } from "../src/services/deckGenerator/build";
import { mountPage } from "./harness";

// The sample hand is random; a fixed seed keeps the screenshot stable.
Math.random = seededRng(7);

// A fixed Commander deck so the builder shows full categories.
const DECK = "Krrik Life for Power";
const one = (name: string) => ({ name, count: 1 });
localStorage.clear();
localStorage.setItem(
  `phase-deck:${DECK}`,
  JSON.stringify({
    commander: ["K'rrik, Son of Yawgmoth"],
    main: [
      ...["Bloodline Keeper", "Rune-Scarred Demon", "Archfiend of Despair", "Griselbrand", "Plaguecrafter", "Razaketh, the Foulblooded"].map(one),
      ...["Vampiric Tutor", "Demonic Tutor", "Toxic Deluge", "Feed the Swarm"].map(one),
      ...["Sol Ring", "Arcane Signet", "Talisman of Dominance"].map(one),
      ...["Phyrexian Arena", "Necropotence"].map(one),
      ...["Cabal Coffers", "Urborg, Tomb of Yawgmoth"].map(one),
      { name: "Swamp", count: 30 },
    ],
    sideboard: [],
  }),
);
localStorage.setItem("phase-deck-metadata", JSON.stringify({ [DECK]: { addedAt: 1 } }));

mountPage(
  <Routes>
    <Route element={<AppShell />}>
      <Route path="/deck-lab" element={<DeckLabPage />} />
    </Route>
  </Routes>,
  { path: `/deck-lab?deck=${encodeURIComponent(DECK)}&format=commander` },
);
