import { describe, expect, it } from "vitest";

import { findOpponent } from "../quickMatch";

class FakeSocket extends EventTarget {
  closed = false;
  constructor(readonly url: string, readonly protocols: string[]) {
    super();
  }
  close() {
    this.closed = true;
  }
  say(data: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data) }));
  }
}

const start = (signal = new AbortController().signal) => {
  let socket!: FakeSocket;
  const found = findOpponent("swu-1", signal, (url, protocols) => (socket = new FakeSocket(url, protocols)) as unknown as WebSocket);
  return { found, socket };
};

describe("findOpponent", () => {
  it("waits in the game's queue and resolves with its role and room code", async () => {
    const { found, socket } = start();
    expect(new URL(socket.url).pathname).toBe("/quick-match");
    expect(new URL(socket.url).searchParams.get("queue")).toBe("swu-1");
    expect(socket.protocols[0]).toBe("commandtable-quick-match");
    socket.say({ t: "queued" });
    socket.say({ t: "matched", role: "guest", code: "AB2CD" });
    await expect(found).resolves.toEqual({ role: "guest", code: "AB2CD" });
  });

  it("ignores a malformed match and fails if the socket closes first", async () => {
    const { found, socket } = start();
    socket.say({ t: "matched", role: "boss", code: "x" });
    socket.dispatchEvent(new Event("close"));
    await expect(found).rejects.toThrow(/closed/);
  });

  it("stops waiting when cancelled", async () => {
    const controller = new AbortController();
    const { found, socket } = start(controller.signal);
    controller.abort();
    await expect(found).rejects.toThrow(/Aborted/);
    expect(socket.closed).toBe(true);
  });
});
