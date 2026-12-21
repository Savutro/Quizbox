import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("crossfades from current levels, preserves loop positions and cancels obsolete fades", async () => {
  vi.useFakeTimers();
  const sources = new Map<string, Track>();
  class Track {
    volume = 0;
    currentTime = 0;
    paused = true;
    constructor(src: string) {
      sources.set(src, this);
    }
    play() {
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }
  vi.stubGlobal("Audio", Track);
  const { syncBackgroundMusic, setDisplaySoundsEnabled } = await import("../../frontend/src/display-sounds");
  setDisplaySoundsEnabled(true);
  const lobby = sources.get("assets/Sounds/lobby.mp3")!;
  const chooser = sources.get("assets/Sounds/selection.mp3")!;
  void syncBackgroundMusic("lobby");
  await vi.advanceTimersByTimeAsync(1500);
  lobby.currentTime = 10;
  void syncBackgroundMusic("selection");
  await vi.advanceTimersByTimeAsync(625);
  expect(lobby.volume).toBeCloseTo(0.18 * Math.SQRT1_2, 2);
  expect(chooser.volume).toBeCloseTo(0.16 * Math.SQRT1_2, 2);
  const levels = [lobby.volume, chooser.volume];
  void syncBackgroundMusic("lobby");
  expect([lobby.volume, chooser.volume]).toEqual(levels);
  await vi.advanceTimersByTimeAsync(1500);
  expect(chooser.paused).toBe(true);
  expect(lobby.paused).toBe(false);
  const silent = syncBackgroundMusic("silent");
  await vi.advanceTimersByTimeAsync(260);
  await silent;
  expect(lobby.paused).toBe(true);
  expect(lobby.volume).toBe(0);
  void syncBackgroundMusic("lobby");
  expect(lobby.currentTime).toBe(10);
  setDisplaySoundsEnabled(false);
  await vi.advanceTimersByTimeAsync(1500);
  expect(lobby.volume).toBe(0);
});
