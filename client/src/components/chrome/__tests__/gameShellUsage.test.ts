import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every page reached from the hub sits under the platform header.
const PAGES = [
  "src/pages/MenuPage.tsx",
  "src/games/lorcana/LorcanaPage.tsx",
  "src/games/onepiece/OnePiecePage.tsx",
  "src/games/digimon/DigimonPage.tsx",
  "src/games/digimon/DigimonDecksPage.tsx",
  "src/games/fab/FabPage.tsx",
  "src/games/gundam/GundamPage.tsx",
  "src/games/swu/SwuPage.tsx",
];

describe("platform header on every game page", () => {
  it.each(PAGES)("%s renders inside GameShell", (path) => {
    const source = readFileSync(join(process.cwd(), path), "utf8");
    expect(source).toMatch(/import \{ GameShell \} from "(\.\.\/)+components\/chrome\/GameShell";/);
    expect(source).toMatch(/return \(\s*<GameShell[\s>]/);
  });
});
