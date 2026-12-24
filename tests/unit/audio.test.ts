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
  await vi.advanceTimersByTimeAsync(1700);
  lobby.currentTime = 10;
  void syncBackgroundMusic("selection");
  await vi.advanceTimersByTimeAsync(800);
  expect(lobby.volume).toBeCloseTo(0.18 * Math.SQRT1_2, 2);
  expect(chooser.volume).toBeCloseTo(0.16 * Math.SQRT1_2, 2);
  const levels = [lobby.volume, chooser.volume];
  void syncBackgroundMusic("lobby");
  expect([lobby.volume, chooser.volume]).toEqual(levels);
  await vi.advanceTimersByTimeAsync(1700);
  expect(chooser.paused).toBe(true);
  expect(lobby.paused).toBe(false);
  const silent = syncBackgroundMusic("silent");
  await vi.advanceTimersByTimeAsync(300);
  await silent;
  expect(lobby.paused).toBe(true);
  expect(lobby.volume).toBe(0);
  void syncBackgroundMusic("lobby");
  expect(lobby.currentTime).toBe(10);
  setDisplaySoundsEnabled(false);
  await vi.advanceTimersByTimeAsync(1700);
  expect(lobby.volume).toBe(0);
});

it("limits each drumroll to one waiting period and never unlocks it in the lobby", async () => {
  vi.useFakeTimers();
  const tracks = new Map<string, Track>();
  class Track {
    muted = false;
    paused = true;
    play = vi.fn(async () => {
      this.paused = false;
    });
    pause() {
      this.paused = true;
    }
    constructor(src: string) {
      tracks.set(src, this);
    }
  }
  vi.stubGlobal("Audio", Track);
  const audio = await import("../../frontend/src/display-sounds");
  const drum = tracks.get("assets/Sounds/drumroll-loop.mp3")!;
  const winner = tracks.get("assets/Sounds/winner.mp3")!;
  const waiting = {
    screen: "victory",
    steps: [{ kind: "podium", rank: 1 }],
    revealedCount: 0,
  } as import("../../frontend/src/contracts").Presentation;
  const done = { ...waiting, revealedCount: 1 };
  const hub = { ...waiting, screen: "hub" };
  await audio.unlockDisplaySounds();
  expect(drum.play).not.toHaveBeenCalled();
  winner.play.mockClear();
  audio.setDisplaySoundsEnabled(true);
  audio.syncVictorySounds(hub, waiting);
  expect(drum.paused).toBe(false);
  await vi.advanceTimersByTimeAsync(12000);
  audio.syncVictorySounds(waiting, waiting);
  await vi.advanceTimersByTimeAsync(8000);
  expect(drum.paused).toBe(true);
  audio.syncVictorySounds(waiting, waiting);
  expect(drum.play).toHaveBeenCalledTimes(1);
  audio.syncVictorySounds(waiting, done);
  audio.syncVictorySounds(done, done);
  expect(winner.play).toHaveBeenCalledTimes(1);
  audio.syncVictorySounds(done, waiting);
  expect(drum.paused).toBe(false);
  audio.suspendVictorySounds();
  expect(drum.paused).toBe(true);
  audio.syncVictorySounds(waiting, waiting);
  audio.setDisplaySoundsEnabled(false);
  expect(drum.paused).toBe(true);
  audio.setDisplaySoundsEnabled(true);
  audio.syncVictorySounds(waiting, waiting);
  audio.syncVictorySounds(waiting, hub);
  expect(drum.paused).toBe(true);
  let finish!: () => void;
  drum.play.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = () => {
          drum.paused = false;
          resolve();
        };
      }),
  );
  audio.syncVictorySounds(hub, waiting);
  audio.syncVictorySounds(waiting, done);
  finish();
  await vi.advanceTimersByTimeAsync(1);
  expect(drum.paused).toBe(true);
});
