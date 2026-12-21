import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("hub matches its baseline and has no serious a11y issues", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/visual/hub.html");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveScreenshot("hub.png", { fullPage: true, maxDiffPixelRatio: 0.01 });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});
