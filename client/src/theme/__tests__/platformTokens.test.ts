import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { contrastRatio } from "../contrast";

const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
const token = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim();

const PLATFORM = {
  "color-abyss": "#0e0a16",
  "color-rampart": "#1d1828",
  "color-rampart-edge": "#352c48",
  "color-arcane-deep": "#2a1b3d",
  "color-parchment": "#f3e8cf",
  "color-rune": "#b4a9c9",
};

// Keys other components already rely on: the platform frame must not move them.
const EXISTING = {
  "color-ember": "#e9c46a",
  "color-arcane": "#a78bfa",
  "color-stone": "#cbd5e1",
  "font-display": token("font-display"),
};

describe("platform tokens", () => {
  it("declares the purple-and-gold frame colours", () => {
    for (const [name, value] of Object.entries(PLATFORM)) expect(token(name), name).toBe(value);
  });

  it("keeps existing tokens unchanged", () => {
    expect(token("color-ember")).toBe(EXISTING["color-ember"]);
    expect(token("color-arcane")).toBe(EXISTING["color-arcane"]);
    expect(token("color-stone")).toBe(EXISTING["color-stone"]);
    expect(EXISTING["font-display"]).toContain("Cinzel Variable");
  });

  it("keeps text readable on stone and on the page ground", () => {
    expect(contrastRatio(PLATFORM["color-parchment"], PLATFORM["color-rampart"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PLATFORM["color-rune"], PLATFORM["color-rampart"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#e9c46a", PLATFORM["color-abyss"])).toBeGreaterThanOrEqual(4.5);
  });

  it("measures contrast the WCAG way", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  it("defines the stone-panel utility", () => {
    expect(css).toMatch(/@utility stone-panel\s*\{/);
  });
  it("declares a mixed-case book serif for platform headings, Newsreader first", () => {
    expect(token("font-book")?.split(",")[0]?.trim()).toBe('"Newsreader Variable"');
    expect(token("font-book")).toContain('"Palatino Linotype"');
  });

  it.each(["ty-hero", "ty-section", "accent-word", "eyebrow", "frame-corners", "arcane-backdrop"])("defines the %s utility", (name) => {
    expect(css).toMatch(new RegExp(`@utility ${name} \\{`));
  });

  it("loads Newsreader's italic, which the gold accent word uses", () => {
    const main = readFileSync(join(process.cwd(), "src/main.tsx"), "utf8");
    expect(main).toContain('import "@fontsource-variable/newsreader/wght-italic.css";');
  });
});
