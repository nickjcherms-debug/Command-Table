import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// One harness page per screen (visual/<name>.html), with the landmark that shows it has rendered.
const PAGES = {
  hub: { role: "navigation", name: "Platform" },
  lorcana: { role: "navigation", name: "Platform" },
  "deck-builder": { role: "textbox", name: "Deck name" },
  "deck-lab": { role: "heading", name: "Sample hand" },
  "digimon-table": { role: "button", name: "Table controls" },
} as const;

for (const [name, ready] of Object.entries(PAGES)) {
  test(`${name} matches its baseline and has no serious a11y issues`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Game engines are never served here: hold their downloads so each page
    // stays in its loading state instead of an error that depends on timing.
    await page.route(/\/(lorcana|onepiece|digimon|fab|gundam|swu)\/engine\.json/, () => new Promise(() => {}));
    // Card art and data come from outside hosts at runtime; refuse them so screenshots don't depend on the network.
    await page.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (route) => route.abort());
    await page.goto(`/visual/${name}.html`);
    await expect(page.getByRole(ready.role, { name: ready.name }).first()).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true, maxDiffPixelRatio: 0.01 });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}

// Longer translations must not push hub tiles into each other or cut off their buttons.
for (const lng of ["en", "de", "fr", "pl"]) {
  test(`hub tiles stay apart in ${lng}`, async ({ page }) => {
    await page.goto(`/visual/hub.html?lng=${lng}`);
    await expect(page.locator("html")).toHaveAttribute("lang", lng);
    const boxes = await page.locator("article").evaluateAll((tiles) =>
      tiles.map((tile) => {
        const box = tile.getBoundingClientRect();
        const action = tile.querySelector("a")?.getBoundingClientRect();
        const blurb = tile.querySelector("p");
        // Lines the blurb should show (all of it, at most its 3-line clamp) minus what fits in its box.
        const line = blurb ? parseFloat(getComputedStyle(blurb).lineHeight) : 0;
        const hiddenText = blurb ? Math.min(blurb.scrollHeight, 3 * line) - blurb.clientHeight : 0;
        return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, actionBottom: action?.bottom ?? box.top, hiddenText };
      }),
    );
    expect(boxes).toHaveLength(7);
    for (const [i, a] of boxes.entries()) {
      expect(a.actionBottom, `tile ${i} button inside its tile`).toBeLessThanOrEqual(a.bottom);
      expect(a.hiddenText, `tile ${i} blurb squeezed under its button`).toBeLessThanOrEqual(1);
      for (const b of boxes.slice(i + 1)) {
        const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        expect(overlap, `tile ${i} overlaps another`).toBe(false);
      }
    }
  });
}
