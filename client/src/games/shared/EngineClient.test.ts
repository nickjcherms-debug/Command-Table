import { describe, expect, it, vi } from "vitest";
import { EngineClient, orderedRequests } from "./EngineClient";

class TestClient extends EngineClient<{ type: "move" }, number> {
  constructor(worker: Worker) { super(worker, "test"); }
  move() { return this.request<number>({ type: "move" }); }
}

function setup() {
  const worker = { postMessage: vi.fn(), terminate: vi.fn() } as unknown as Worker;
  return { worker, client: new TestClient(worker) };
}

describe("match workers", () => {
  it("keeps replies paired and drops snapshots after close", async () => {
    const { client, worker } = setup();
    const listener = vi.fn();
    client.onSnapshot(listener);
    const moves = [client.move(), client.move()];
    const send = (data: unknown) => worker.onmessage?.(new MessageEvent("message", { data }));
    send({ type: "snapshot", snapshot: 7 });
    send({ type: "result", id: 2, value: 9 });
    send({ type: "result", id: 1, value: 8 });
    expect(await Promise.all(moves)).toEqual([8, 9]);
    client.terminate();
    send({ type: "snapshot", snapshot: 10 });
    expect(listener).toHaveBeenCalledTimes(1);
    await expect(client.move()).rejects.toThrow("closed");
  });

  it("rejects outstanding and future moves after a lost reply without replaying", async () => {
    const { client, worker } = setup();
    const pending = Promise.allSettled([client.move(), client.move()]);
    worker.onmessageerror?.(new MessageEvent("messageerror"));
    expect((await pending).map((r) => r.status)).toEqual(["rejected", "rejected"]);
    await expect(client.move()).rejects.toThrow("Could not read");
    client.terminate();
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("signals a crash once and ignores deliberate cleanup", async () => {
    const { client, worker } = setup();
    const notify = vi.fn();
    client.onFailure(notify);
    client.dispatch(client.move());
    worker.onerror?.(new ErrorEvent("error", { message: "offline" }));
    await Promise.resolve();
    expect(notify).toHaveBeenCalledTimes(1);
    const next = setup();
    next.client.onFailure(notify);
    next.client.terminate();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("does not let end overtake start or block new matches after a rejection", async () => {
    const calls: string[] = [];
    let ready!: () => void;
    const start = new Promise<void>((resolve) => { ready = resolve; });
    const enqueue = orderedRequests(async (cmd: string) => {
      if (cmd === "start") await start;
      calls.push(cmd);
      if (cmd === "bad") throw new Error("invalid");
    });
    const results = Promise.allSettled(["start", "end", "bad", "next"].map(enqueue));
    await Promise.resolve();
    expect(calls).toEqual([]);
    ready();
    expect((await results).map((r) => r.status)).toEqual(["fulfilled", "fulfilled", "rejected", "fulfilled"]);
    expect(calls).toEqual(["start", "end", "bad", "next"]);
  });
});
