import { defineConfig } from "@playwright/test";

/**
 * Screenshot and accessibility tests for the platform pages. They render
 * pages through `vite dev` with the WASM engines stubbed (VITE_VISUAL=1), so
 * they need no Rust build and no sign-in. Baselines come from CI's Playwright
 * image (pr-checks.yml, job "visual", input update=true).
 */
const URL = "http://127.0.0.1:4180";
const size = (width: number, height: number) => ({ viewport: { width, height } });

export default defineConfig({
  testDir: "./visual",
  testMatch: "**/*.visual.spec.ts",
  outputDir: "./visual/test-results",
  snapshotPathTemplate: "visual/__screenshots__/{projectName}/{arg}{ext}",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: URL, locale: "en-US", serviceWorkers: "block", browserName: "chromium" },
  projects: [
    { name: "4k", use: size(3840, 2160) },
    { name: "1080p", use: size(1920, 1080) },
    { name: "900p", use: size(1440, 900) },
    { name: "720p", use: size(1280, 720) },
    { name: "tablet", use: { ...size(1024, 768), hasTouch: true } },
    { name: "phone", use: { ...size(390, 844), hasTouch: true, isMobile: true } },
  ],
  webServer: {
    command: "pnpm exec vite --host 127.0.0.1 --port 4180 --strictPort",
    url: `${URL}/visual/hub.html`,
    env: { VITE_VISUAL: "1" },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
