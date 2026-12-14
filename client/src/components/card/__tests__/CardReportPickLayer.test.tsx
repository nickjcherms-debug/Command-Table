import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CardContextMenuHost } from "../../board/CardContextMenuHost.tsx";
import { useGameStore } from "../../../stores/gameStore.ts";
import { useUiStore } from "../../../stores/uiStore.ts";
import { gameObjectFactory } from "../../../test/factories/gameObjectFactory.ts";
import { gameStateFactory } from "../../../test/factories/gameStateFactory.ts";
import { CardReportPickLayer } from "../CardReportPickLayer.tsx";

/** One card the viewer can see and one face-down card they cannot. */
function setUpTable() {
  const visible = gameObjectFactory
    .onBattlefield()
    .named("Starship Enterprise")
    .ownedBy(0)
    .build({ display_visible_to_viewer: true });
  const hidden = gameObjectFactory
    .onBattlefield()
    .named("Hidden Card")
    .ownedBy(1)
    .build({ display_visible_to_viewer: false });
  useGameStore.setState({
    gameMode: "local",
    gameState: gameStateFactory.withPlayers(0, 1).withObjects(visible, hidden).build(),
  });
  return { visible, hidden };
}

/** Stand-ins for cards on the table: the real ones carry `data-object-id`. */
function Table({ ids, onCardClick }: { ids: number[]; onCardClick: () => void }) {
  return (
    <div>
      {ids.map((id) => (
        <button key={id} type="button" data-object-id={id} onClick={onCardClick}>
          card {id}
        </button>
      ))}
    </div>
  );
}

beforeEach(() => {
  useUiStore.setState({ cardReportPicking: false, cardReportDialogOpen: false, cardReportFocusId: null });
});

afterEach(() => {
  cleanup();
  useGameStore.setState({ gameState: null, gameMode: null });
  useUiStore.setState({ cardReportPicking: false, cardReportDialogOpen: false, cardReportFocusId: null });
});

describe("CardReportPickLayer", () => {
  it("opens the report on the picked card instead of playing it", () => {
    const { visible } = setUpTable();
    const onCardClick = vi.fn();
    render(
      <>
        <Table ids={[visible.id]} onCardClick={onCardClick} />
        <CardReportPickLayer />
      </>,
    );
    act(() => useUiStore.getState().startCardReportPick());

    expect(screen.getByRole("status")).toHaveTextContent("Click the card that misbehaved");
    expect(document.body).toHaveAttribute("data-card-report-picking");

    fireEvent.click(screen.getByRole("button", { name: `card ${visible.id}` }));

    expect(onCardClick).not.toHaveBeenCalled();
    expect(useUiStore.getState()).toMatchObject({
      cardReportPicking: false,
      cardReportDialogOpen: true,
      cardReportFocusId: visible.id,
    });
    expect(document.body).not.toHaveAttribute("data-card-report-picking");
  });

  it("ignores a card the viewer cannot see, and stays in pick mode", () => {
    const { hidden } = setUpTable();
    const onCardClick = vi.fn();
    render(
      <>
        <Table ids={[hidden.id]} onCardClick={onCardClick} />
        <CardReportPickLayer />
      </>,
    );
    act(() => useUiStore.getState().startCardReportPick());

    fireEvent.click(screen.getByRole("button", { name: `card ${hidden.id}` }));

    expect(onCardClick).not.toHaveBeenCalled();
    expect(useUiStore.getState().cardReportDialogOpen).toBe(false);
    expect(useUiStore.getState().cardReportPicking).toBe(true);
  });

  it("ends on Escape, and offers the full list instead", () => {
    setUpTable();
    render(<CardReportPickLayer />);
    act(() => useUiStore.getState().startCardReportPick());

    fireEvent.click(screen.getByRole("button", { name: "Choose from a list" }));
    expect(useUiStore.getState()).toMatchObject({
      cardReportPicking: false,
      cardReportDialogOpen: true,
      cardReportFocusId: null,
    });

    act(() => useUiStore.setState({ cardReportDialogOpen: false }));
    act(() => useUiStore.getState().startCardReportPick());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useUiStore.getState().cardReportPicking).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("CardContextMenuHost", () => {
  it("offers Report on a right-clicked card and opens the report on it", () => {
    const { visible } = setUpTable();
    render(
      <>
        <Table ids={[visible.id]} onCardClick={vi.fn()} />
        <CardContextMenuHost />
      </>,
    );

    fireEvent.contextMenu(screen.getByRole("button", { name: `card ${visible.id}` }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Report a problem with this card" }));

    expect(useUiStore.getState()).toMatchObject({
      cardReportDialogOpen: true,
      cardReportFocusId: visible.id,
    });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens no menu on a card the viewer cannot see", () => {
    const { hidden } = setUpTable();
    render(
      <>
        <Table ids={[hidden.id]} onCardClick={vi.fn()} />
        <CardContextMenuHost />
      </>,
    );

    fireEvent.contextMenu(screen.getByRole("button", { name: `card ${hidden.id}` }));

    expect(screen.queryByRole("menu")).toBeNull();
  });
});
