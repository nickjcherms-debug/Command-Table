import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ArchidektBuilder } from "../ArchidektBuilder";
import type { BuilderCard, BuilderTheme, DeckGroup } from "../types";

const theme: BuilderTheme = { bg: "#000", panel: "#111", border: "#333", accent: "#f88", onAccent: "#000", text: "#fff", muted: "#aaa", headingFont: "" };
const card = (id: string, name: string, playable = true): BuilderCard => ({ id, name, image: null, typeText: "Action", text: `${name} text`, stats: "Cost 1", mark: null, playable });
const groups: DeckGroup[] = [
  { key: "attacks", title: "Attacks", rows: [{ card: card("a", "Strike"), count: 3, canAdd: true }, { card: card("b", "Jab", false), count: 1, canAdd: false }] },
  { key: "empty", title: "Empty", rows: [] },
];

const renderBuilder = (overrides: Partial<Parameters<typeof ArchidektBuilder>[0]> = {}) => {
  const props = {
    theme,
    name: "My deck",
    onRename: vi.fn(),
    face: card("h", "Hero"),
    facts: ["Classic Constructed"],
    groups,
    check: { valid: false, problems: ["Too few cards"] },
    search: <p>search here</p>,
    actions: <button type="button">Save</button>,
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    ...overrides,
  };
  render(<ArchidektBuilder {...props} />);
  return props;
};

afterEach(cleanup);

describe("ArchidektBuilder", () => {
  it("shows the banner, the engine's problems and one stack per non-empty group", () => {
    renderBuilder();
    expect(screen.getByDisplayValue("My deck")).toBeTruthy();
    expect(screen.getByText("4 cards")).toBeTruthy();
    expect(screen.getByText("Too few cards")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Attacks" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Empty" })).toBeNull();
  });

  it("opens a card's details and changes its count", () => {
    const props = renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "3 × Strike" }));
    const dialog = screen.getByRole("dialog", { name: "Strike" });
    expect(within(dialog).getByText("Strike text")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Add a copy of Strike" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove a copy of Strike" }));
    expect(props.onAdd).toHaveBeenCalledWith("a");
    expect(props.onRemove).toHaveBeenCalledWith("a");
  });

  it("lists cards in the list view and respects the add limit", () => {
    renderBuilder();
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const add = screen.getByRole("button", { name: "Add a copy of Jab" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Jab" }));
    expect(screen.getByText("The engine has no rules for this card yet, so it can't be played.")).toBeTruthy();
  });

  it("renames the deck from the banner", () => {
    const props = renderBuilder({ check: null });
    fireEvent.change(screen.getByDisplayValue("My deck"), { target: { value: "Renamed" } });
    expect(props.onRename).toHaveBeenCalledWith("Renamed");
  });
});
