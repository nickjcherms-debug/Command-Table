import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GameLoading } from "../GameLoading";

describe("GameLoading", () => {
  it("announces the loading text with the game's emblem above it", () => {
    const { container } = render(<GameLoading game="swu" label="Loading the engine…" />);
    expect(screen.getByRole("status").textContent).toBe("Loading the engine…");
    expect(container.querySelector("image")?.getAttribute("href")).toMatch(/swu\.webp/);
  });
});
