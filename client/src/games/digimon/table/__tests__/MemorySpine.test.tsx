import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MemorySpine } from "../Zones";

afterEach(cleanup);

describe("MemorySpine", () => {
  it("draws 21 cells, theirs on top, and marks the current memory", () => {
    render(<MemorySpine memory={3} label="Memory" />);
    const spine = screen.getByTestId("memory-spine");
    expect(spine.getAttribute("aria-label")).toBe("Memory: 3");
    const cells = Array.from(spine.querySelectorAll("span.relative.flex"));
    expect(cells).toHaveLength(21);
    // Top cell is the opponent's 10, bottom is yours; the 14th from the top is your 3.
    expect(cells[0]!.className).toContain("bg-[#26100f]");
    expect(cells[20]!.className).toContain("bg-[#0c2418]");
    expect(cells[13]!.textContent).toBe("3");
    expect(cells[13]!.querySelector("span.absolute")).not.toBeNull();
  });
});
