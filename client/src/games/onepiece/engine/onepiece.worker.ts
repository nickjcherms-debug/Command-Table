import { loadOnePieceCards } from "../data/catalogProvider";
import { OnePieceSession } from "./OnePieceSession";
import type { GameSnapshot, OnePieceWorkerRequest, OnePieceWorkerResponse } from "./types";

let session: OnePieceSession | null = null;
// Requests run one at a time, in order: a start waits for the card list, and nothing may overtake it.
let queue = Promise.resolve();

self.addEventListener("message", (event: MessageEvent<OnePieceWorkerRequest>) => {
  queue = queue.then(() => handle(event.data));
});

async function handle(request: OnePieceWorkerRequest) {
  try {
    let snapshot: GameSnapshot | null = null;
    if (request.type === "start") {
      await loadOnePieceCards();
      session = new OnePieceSession(request.decks, request.firstSeat);
      snapshot = session.snapshot(request.firstSeat);
    } else if (request.type === "snapshot") {
      if (!session) throw new Error("Start a match before requesting a game snapshot.");
      snapshot = session.snapshot(request.viewer);
    } else if (request.type === "submit") {
      if (!session) throw new Error("Start a match before submitting game actions.");
      snapshot = session.submit(request.action);
    } else {
      session = null;
    }
    const response: OnePieceWorkerResponse = { id: request.id, type: "result", snapshot };
    self.postMessage(response);
  } catch (error) {
    const response: OnePieceWorkerResponse = {
      id: request.id,
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(response);
  }
}
