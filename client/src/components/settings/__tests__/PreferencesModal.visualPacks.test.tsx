import { useEffect, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";

import { PreferencesModal } from "../PreferencesModal.tsx";

// These tests reach rarely used settings, which show once "Show advanced" is on.
beforeEach(() => localStorage.setItem("ct.settings.advanced", "1"));

const manager = vi.hoisted(() => ({ mounts: vi.fn(), unmounts: vi.fn() }));
const DESKTOP_BODY_CLASS = "flex-1";
vi.mock("../visual-packs/VisualPackManager.tsx", () => ({
  VisualPackManager: () => {
    useEffect(() => {
      manager.mounts();
      return manager.unmounts;
    }, []);
    return <section aria-label="Offline visual catalog">Offline visual catalog test manager</section>;
  },
}));

function Harness() {
  const [open, setOpen] = useState(true);
  return open ? <PreferencesModal onClose={() => setOpen(false)} /> : null;
}

function preferencesBody() {
  const body = Array.from(screen.getByRole("dialog").children).find((element) =>
    element.classList.contains("thin-scrollbar"),
  );
  expect(body).toBeDefined();
  return body!;
}

describe("PreferencesModal visual packs", () => {
  afterEach(() => {
    cleanup();
    manager.mounts.mockReset();
    manager.unmounts.mockReset();
  });

  it("mounts the manager only in Data before existing backup and telemetry controls", () => {
    render(<Harness />);
    expect(screen.queryByLabelText("Offline visual catalog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Account & data$/i }));
    const visual = screen.getByLabelText("Offline visual catalog");
    const exportButton = screen.getByRole("button", { name: /Export backup/i });
    expect(visual.compareDocumentPosition(exportButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: /Import backup/i })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /anonymous crash/i })).toBeInTheDocument();
    expect(manager.mounts).toHaveBeenCalledTimes(1);
  });

  it("disposes the manager when leaving Data or closing the modal", () => {
    const view = render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /^Account & data$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Game$/i }));
    expect(manager.unmounts).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^Account & data$/i }));
    view.unmount();
    expect(manager.mounts).toHaveBeenCalledTimes(2);
    expect(manager.unmounts).toHaveBeenCalledTimes(2);
  });

  it("keeps its desktop body geometry while switching categories", () => {
    render(<Harness />);
    const body = preferencesBody();

    // Settings fills the screen, so the body grows into the window rather than a fixed height.
    expect(body).toHaveClass(DESKTOP_BODY_CLASS);
    expect(body).not.toHaveClass("h-[36rem]", "md:h-[36rem]", "lg:h-[36rem]");

    for (const tab of ["Look & sound", "AI", "Account & data", "Game"]) {
      fireEvent.click(screen.getByRole("button", { name: tab }));
      expect(preferencesBody()).toBe(body);
      expect(body).toHaveClass(DESKTOP_BODY_CLASS);
    }
  });
});
