import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every page reached from the hub sits under the platform header.
const PAGES = [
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

describe("Magic's own shell", () => {
  // /mtg lives in AppShell, whose top bar already leads to the hub and holds the
  // account controls; a platform header there would stack a second bar on it.
  it("does not wrap the Magic home in GameShell", () => {
    const source = readFileSync(join(process.cwd(), "src/pages/MenuPage.tsx"), "utf8");
    expect(source).not.toMatch(/GameShell/);
  });
});

describe("game tables under the platform header", () => {
  // A table sized to the viewport minus only its own bar scrolls by the
  // platform header's height; tables fill the space GameShell leaves instead.
  it("does not size the Digimon table against the whole viewport", () => {
    const source = readFileSync(join(process.cwd(), "src/games/digimon/table/DigimonTable.tsx"), "utf8");
    expect(source).not.toMatch(/min-h-\[calc\(100vh-56px\)\]/);
  });
});
