import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { NotFoundPage } from "../NotFoundPage";

describe("NotFoundPage", () => {
  afterEach(cleanup);

  it("says the page is missing and links back to the games and a match", () => {
    render(<MemoryRouter initialEntries={["/nope"]}><NotFoundPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "This page doesn't exist" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all games" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Play Magic vs AI" })).toHaveAttribute("href", "/setup");
  });
});
