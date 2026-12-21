import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// One harness page per platform screen (visual/<name>.html).
const PAGES = ["hub", "mtg", "lorcana"] as const;

for (const name of PAGES) {
  test(`${name} matches its baseline and has no serious a11y issues`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Game engines are never served here: hold their downloads so each page
    // stays in its loading state instead of an error that depends on timing.
    await page.route(/\/(lorcana|onepiece|digimon|fab|gundam|swu)\/engine\.json/, () => new Promise(() => {}));
    await page.goto(`/visual/${name}.html`);
    await expect(page.getByRole("navigation", { name: "Platform" })).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true, maxDiffPixelRatio: 0.01 });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
