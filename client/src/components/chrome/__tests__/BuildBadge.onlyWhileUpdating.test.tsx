import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => ({ status: "idle", error: null as string | null }));
vi.mock("../../../pwa/updateStatus", () => ({
  useUpdateStatus: () => update.status,
  useDownloadProgress: () => 40,
  useUpdateError: () => update.error,
  getUpdateDebugReport: () => "",
}));
vi.mock("../../../hooks/useCardDataMeta", () => ({ useCardDataMeta: () => null, formatRelativeDate: () => "" }));

import { BuildBadge } from "../BuildBadge";

describe("BuildBadge onlyWhileUpdating", () => {
  afterEach(cleanup);

  it("stays off the page when idle, even after a failed update check", () => {
    update.status = "idle";
    update.error = "offline";
    const { container } = render(<BuildBadge inline onlyWhileUpdating />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows progress while an update downloads", () => {
    update.status = "downloading";
    update.error = null;
    render(<BuildBadge inline onlyWhileUpdating />);
    expect(screen.getByText("downloading… 40%")).toBeInTheDocument();
  });
});
