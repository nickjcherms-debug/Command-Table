import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function mockMatchMedia(matching: string[]): void {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: matching.some((m) => query.includes(m)),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function mockScreen(width: number, height: number, lock = vi.fn(() => Promise.resolve())) {
  vi.stubGlobal("screen", { width, height, orientation: { lock } });
  Object.defineProperty(window, "screen", { value: globalThis.screen, configurable: true });
  return lock;
}

describe("tablet orientation and install", () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("treats a coarse pointer with a 600px+ short side as a tablet, and phones as not", async () => {
    mockMatchMedia(["pointer: coarse"]);
    mockScreen(800, 1280);
    const { isTouchTablet } = await import("../tabletOrientation");
    expect(isTouchTablet()).toBe(true);
    mockScreen(412, 915);
    expect(isTouchTablet()).toBe(false);
  });

  it("locks landscape only when installed on a touch tablet", async () => {
    mockMatchMedia(["pointer: coarse"]);
    const lock = mockScreen(800, 1280);
    const { lockTabletLandscape } = await import("../tabletOrientation");
    lockTabletLandscape();
    expect(lock).not.toHaveBeenCalled();

    mockMatchMedia(["pointer: coarse", "display-mode: standalone"]);
    lockTabletLandscape();
    expect(lock).toHaveBeenCalledWith("landscape");
  });

  it("swallows a refused lock", async () => {
    mockMatchMedia(["pointer: coarse", "display-mode: standalone"]);
    const lock = mockScreen(800, 1280, vi.fn(() => Promise.reject(new Error("NotSupportedError"))));
    const { lockTabletLandscape } = await import("../tabletOrientation");
    expect(() => lockTabletLandscape()).not.toThrow();
    await Promise.resolve();
    expect(lock).toHaveBeenCalled();
  });

  it("keeps the browser's install offer and uses it once", async () => {
    mockMatchMedia([]);
    const { installInstallPromptCapture, promptInstall } = await import("../installPrompt");
    installInstallPromptCapture();
    expect(await promptInstall()).toBe("unavailable");

    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted" }>;
    };
    event.prompt = vi.fn(() => Promise.resolve());
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    expect(await promptInstall()).toBe("accepted");
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(await promptInstall()).toBe("unavailable");
  });
});
