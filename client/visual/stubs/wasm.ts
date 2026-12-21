// Stand-in for the Rust-built WASM engines in the visual test harness: the
// pages it renders never reach the engine, but their import graph does.
export default function init(): Promise<void> {
  return Promise.resolve();
}
