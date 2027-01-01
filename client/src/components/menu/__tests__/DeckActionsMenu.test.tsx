import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeckActionsMenu } from "../DeckActionsMenu";

afterEach(cleanup);

const open = (onOpenLab?: () => void) => {
  render(<DeckActionsMenu starred={false} folders={[]} onToggleStar={() => {}} onAssignFolder={() => {}} onNewFolder={() => {}} onOpenLab={onOpenLab} />);
  fireEvent.click(screen.getByRole("button"));
};

describe("DeckActionsMenu", () => {
  it("opens the Deck Lab for the deck", () => {
    const onOpenLab = vi.fn();
    open(onOpenLab);
    fireEvent.click(screen.getByRole("menuitem", { name: "Open in Deck Lab" }));
    expect(onOpenLab).toHaveBeenCalledOnce();
  });

  it("leaves the item out where the Deck Lab can't be opened", () => {
    open();
    expect(screen.queryByRole("menuitem", { name: "Open in Deck Lab" })).toBeNull();
  });
});
