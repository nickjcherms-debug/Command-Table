import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { HandFan } from "./tableKit";

afterEach(cleanup);

it("fans the cards evenly around the middle of the hand", () => {
  render(<HandFan label="Your hand"><button>A</button>{false}<button>B</button><button>C</button></HandFan>);
  const held = [...screen.getByRole("region", { name: "Your hand" }).querySelectorAll<HTMLElement>(".match-held")];
  expect(held.map((card) => card.style.getPropertyValue("--i"))).toEqual(["-1", "0", "1"]);
  expect(held[0]!.style.getPropertyValue("--n")).toBe("3");
});
