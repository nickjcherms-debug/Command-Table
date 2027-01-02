import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { readCardSize, readDeckView, useCollapsedSections, writeCardSize, writeDeckView } from "../deckBuilderPrefs";

describe("deck builder preferences", () => {
  beforeEach(() => localStorage.clear());

  it("opens on the grid view until the player picks another", () => {
    expect(readDeckView()).toBe("grid");
    writeDeckView("stack");
    expect(readDeckView()).toBe("stack");
  });

  it("ignores a stored view it does not know", () => {
    localStorage.setItem("phase-deck-builder-view", "table");
    expect(readDeckView()).toBe("grid");
  });

  it("draws larger cards on a wide screen until the player sets a size", () => {
    expect(readCardSize(false)).toBe(200);
    expect(readCardSize(true)).toBe(140);
    writeCardSize(260);
    expect(readCardSize(false)).toBe(260);
    localStorage.setItem("phase-deck-builder-card-size", "9000");
    expect(readCardSize(false)).toBe(200);
  });

  it("remembers collapsed sections across mounts and shares them between views", () => {
    const first = renderHook(() => useCollapsedSections());
    const second = renderHook(() => useCollapsedSections());
    act(() => first.result.current.toggle("creature"));
    expect(first.result.current.isCollapsed("creature")).toBe(true);
    expect(second.result.current.isCollapsed("creature")).toBe(true);
    first.unmount();
    second.unmount();
    const later = renderHook(() => useCollapsedSections());
    expect(later.result.current.isCollapsed("creature")).toBe(true);
    act(() => later.result.current.toggle("creature"));
    expect(later.result.current.isCollapsed("creature")).toBe(false);
  });

  it("survives a corrupt saved value", () => {
    localStorage.setItem("phase-deck-builder-collapsed", "{oops");
    expect(renderHook(() => useCollapsedSections()).result.current.isCollapsed("land")).toBe(false);
  });
});
