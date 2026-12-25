// The nightly card play check's browser level (scripts/card-play/browser-check.mjs):
// mounts a game's real table from a snapshot the engine run saved. Actions the
// table sends are recorded on window.sent; nothing reaches an engine.
import type { ReactElement } from "react";

import { GundamTable } from "../src/games/gundam/table/GundamTable";
import { LorcanaTable } from "../src/games/lorcana/table/LorcanaTable";
import { OnePieceTable } from "../src/games/onepiece/table/OnePieceTable";
import { mountPage } from "./harness";

declare global {
  interface Window {
    sent?: unknown[];
    ready?: boolean;
  }
}

const params = new URLSearchParams(location.search);
const record = (...args: unknown[]) => {
  (window.sent ??= []).push(args);
};
const names = { player_one: "You", player_two: "Opponent" } as never;

function table(game: string, { view, cards }: { view: never; cards: never }): ReactElement {
  const common = { view, cards, names, rejection: null, onAct: record, onConcede: () => {} };
  switch (game) {
    case "lorcana":
      return <LorcanaTable {...common} onAlterHand={record} onChoose={record} onPass={record} />;
    case "onepiece":
      return <OnePieceTable {...common} onAnswer={record} />;
    case "gundam":
      return <GundamTable {...common} />;
    default:
      return <p>no table for {game}</p>;
  }
}

const snapshot = await fetch(params.get("snapshot") ?? "").then((r) => r.json());
mountPage(table(params.get("game") ?? "", snapshot));
requestAnimationFrame(() => setTimeout(() => (window.ready = true), 200));
