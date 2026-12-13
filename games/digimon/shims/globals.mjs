// Node globals the Aegis engine touches at runtime, for the browser build.
// Injected into the bundle before any engine code runs.
import { Buffer } from "buffer";

globalThis.Buffer ??= Buffer;

globalThis.process ??= {
  env: {},
  argv: [],
  platform: "browser",
  version: "v22.0.0",
  versions: {},
  exitCode: undefined,
  cwd: () => "/",
  exit() {},
  on() {},
  once() {},
  off() {},
  emitWarning() {},
  cpuUsage: () => ({ user: 0, system: 0 }),
  memoryUsage: () => ({ heapUsed: 0, rss: 0 }),
  hrtime: Object.assign(() => [0, 0], {
    bigint: () => BigInt(Math.round(globalThis.performance.now() * 1e6)),
  }),
  nextTick: (callback, ...args) => queueMicrotask(() => callback(...args)),
  // Aegis's logger writes JSON lines to stdout/stderr; surface warnings and errors.
  stdout: { write: () => true, isTTY: false },
  stderr: {
    write: (chunk) => {
      console.warn("[digimon:engine]", String(chunk).trimEnd());
      return true;
    },
    isTTY: false,
  },
};

// Node timers return handles with unref()/ref(); browser timers return numbers.
// Wrap them so engine code that calls handle.unref() keeps working.
if (!globalThis.process.versions?.node) {
  const { setTimeout: st, clearTimeout: ct, setInterval: si, clearInterval: ci } = globalThis;
  const idOf = (handle) => (handle && typeof handle === "object" && "id" in handle ? handle.id : handle);
  const wrap = (id) => ({
    id,
    unref() {
      return this;
    },
    ref() {
      return this;
    },
    hasRef: () => false,
    refresh() {
      return this;
    },
    [Symbol.toPrimitive]: () => id,
  });
  globalThis.setTimeout = (callback, ms, ...args) => wrap(st(callback, ms, ...args));
  globalThis.clearTimeout = (handle) => ct(idOf(handle));
  globalThis.setInterval = (callback, ms, ...args) => wrap(si(callback, ms, ...args));
  globalThis.clearInterval = (handle) => ci(idOf(handle));
  globalThis.setImmediate ??= (callback, ...args) => wrap(st(callback, 0, ...args));
  globalThis.clearImmediate ??= (handle) => ct(idOf(handle));
}
