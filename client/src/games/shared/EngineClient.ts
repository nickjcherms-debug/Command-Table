type Reply<S> =
  | { type: "result"; id: number; value: unknown }
  | { type: "error"; id: number; message: string }
  | { type: "snapshot"; snapshot: S };

type Pending = { resolve: (value: unknown) => void; reject: (reason: Error) => void };

/** One worker per match page. Never replay an action after losing its acknowledgement. */
export abstract class EngineClient<Request extends object, Snapshot> {
  private readonly worker: Worker;
  private readonly name: string;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners = new Set<(snapshot: Snapshot) => void>();
  private stopped?: Error;
  private failure?: (reason: Error) => void;

  onFailure(listener: (reason: Error) => void): void {
    if (this.stopped) listener(this.stopped);
    else this.failure = listener;
  }

  /** A UI command has no waiting caller. Report transport errors to the owning page. */
  dispatch(command: Promise<unknown>): void {
    void command.catch((reason: unknown) => {
      this.failure?.(reason instanceof Error ? reason : new Error(String(reason)));
    });
  }

  protected constructor(worker: Worker, name: string) {
    this.worker = worker;
    this.name = name;
    worker.onmessage = (event: MessageEvent<Reply<Snapshot>>) => {
      if (this.stopped) return;
      const message = event.data;
      if (message.type === "snapshot") {
        for (const listener of this.listeners) listener(message.snapshot);
        return;
      }
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      if (message.type === "result") entry.resolve(message.value);
      else entry.reject(new Error(message.message));
    };
    worker.onerror = (event) => this.stop(new Error(event.message || `The ${name} engine stopped`));
    worker.onmessageerror = () => this.stop(new Error(`Could not read the ${name} engine response`));
  }

  protected request<T>(body: Request): Promise<T> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      try {
        this.worker.postMessage({ ...body, id });
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  onSnapshot(listener: (snapshot: Snapshot) => void): () => void {
    if (!this.stopped) this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private stop(reason: Error): void {
    if (this.stopped) return;
    this.stopped = reason;
    this.worker.terminate();
    for (const entry of this.pending.values()) entry.reject(reason);
    this.pending.clear();
    this.listeners.clear();
    const notify = this.failure;
    this.failure = undefined;
    notify?.(reason);
  }

  terminate(): void {
    this.failure = undefined;
    this.stop(new Error(`The ${this.name} engine was closed`));
  }
}

/** Keep async session creation ordered with subsequent commands, even after a rejected request. */
export function orderedRequests<R>(handle: (request: R) => Promise<unknown>) {
  let tail = Promise.resolve();
  return (request: R) => {
    const result = tail.then(() => handle(request));
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}
