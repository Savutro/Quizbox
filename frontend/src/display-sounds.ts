import type * as Api from "./contracts";
const definitions: Record<string, [string, number, boolean]> = {
  join: ["assets/Sounds/join.mp3", 0.32, false],
  select: ["assets/Sounds/select.mp3", 0.44, false],
  start: ["assets/Sounds/start.mp3", 0.45, false],
  lock: ["assets/Sounds/lock.mp3", 0.45, false],
  reveal: ["assets/Sounds/reveal.mp3", 0.44, false],
  place: ["assets/Sounds/place.mp3", 0.45, false],
  buzzer: ["assets/Sounds/buzzer.mp3", 0.8, false],
  pointsPositive: ["assets/Sounds/points-positive.mp3", 0.55, false],
  pointsNegative: ["assets/Sounds/points-negative.mp3", 0.55, false],
  drumroll: ["assets/Sounds/drumroll-loop.mp3", 0.5, true],
  winner: ["assets/Sounds/winner.mp3", 0.58, false],
};

const musicDefinitions: Record<string, [string, number]> = {
  lobby: ["assets/Sounds/lobby.mp3", 0.18],
  selection: ["assets/Sounds/selection.mp3", 0.16],
  tension: ["assets/Sounds/tension.mp3", 0.2],
};

// Match the measured loudness of each loop to the selection music.
const loopVolumes: Record<string, number> = { jeopardy: 0.184, listing: 0.197, ordering: 0.231, sync: 0.184 };
// The directory is the game ID, just as it is for display modules.
for (const [path, src] of Object.entries(
  import.meta.glob<string>("./games/*/music.mp3", { eager: true, import: "default", query: "?url" }),
)) {
  const id = path.split("/")[2];
  musicDefinitions["game:" + id] = [src, loopVolumes[id] ?? 0.16];
}

export function gameMusic(id: string) {
  return Object.hasOwn(musicDefinitions, "game:" + id) ? "game:" + id : "selection";
}

const sounds = Object.fromEntries(
  Object.entries(definitions).map(([name, [src, volume, loop]]) => {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.volume = volume;
    audio.loop = loop;
    return [name, audio];
  }),
);

const music = Object.fromEntries(
  Object.entries(musicDefinitions).map(([name, [src, volume]]) => {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.volume = 0;
    audio.loop = true;
    return [name, { audio, volume }];
  }),
);

let blockedHandler: (error: unknown) => void = () => undefined;
let buzzerStopTimer: number;
let duckRestoreTimer: number;
let musicSettled = Promise.resolve();
let fadeGeneration = 0;
let soundsEnabled = false;
let channelSettings = {
  effectsEnabled: true,
  tensionMusicEnabled: true,
  ambientMusicEnabled: true,
};
let desiredMusicMode = "silent";
let musicDuck = 1;
const MUSIC_FADE_MS = 1600;
const CLIP_FADE_MS = 280;

function reportFailure(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return;
  console.warn("Display sound could not be played:", error);
  if (soundsEnabled && error instanceof Error && error.name === "NotAllowedError") blockedHandler(error);
}

function playFromStart(audio: HTMLAudioElement) {
  if (!soundsEnabled || !channelSettings.effectsEnabled) return Promise.resolve();
  audio.currentTime = 0;
  return audio.play().catch(reportFailure);
}

function musicAllowed(name: string) {
  return name === "tension" ? channelSettings.tensionMusicEnabled : channelSettings.ambientMusicEnabled;
}

function musicTarget(name: string, mode = desiredMusicMode) {
  return soundsEnabled && musicAllowed(name) && name === mode ? music[name].volume * musicDuck : 0;
}

function stopMusicTrack(track: { audio: HTMLAudioElement; volume: number }) {
  track.audio.pause();
  // Preserve the playhead so returning to a menu continues its loop.
  track.audio.volume = 0;
}

// Timer-driven so a backgrounded projector tab can still finish a handoff.
export async function rampAudio(duration: number, current: () => boolean, apply: (progress: number) => void) {
  const start = performance.now();
  while (current()) {
    const t = duration ? Math.min(1, Math.max(0, performance.now() - start) / duration) : 1;
    apply(t);
    if (t === 1) return;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
  }
}

function fadeMusic(mode: string, duration = MUSIC_FADE_MS) {
  desiredMusicMode = Object.hasOwn(music, mode) ? mode : "silent";
  const generation = ++fadeGeneration;
  const target = music[desiredMusicMode];
  if (soundsEnabled && musicAllowed(desiredMusicMode) && target?.audio.paused) {
    // Request audible playback up front so autoplay restrictions surface immediately.
    if (!target.audio.volume) target.audio.volume = 0.0001;
    target.audio.play().catch(reportFailure);
  }
  const tracks = Object.entries(music).map(([name, track]) => ({
    track,
    from: track.audio.volume,
    to: musicTarget(name),
  }));
  if (tracks.every(({ from, to }) => from === to)) duration = 0;
  musicSettled = rampAudio(
    duration,
    () => generation === fadeGeneration,
    (progress) => {
      // Interpolate power instead of amplitude to avoid a dip at the midpoint.
      const phase = progress * progress * (3 - 2 * progress);
      const mix = Math.sin((phase * Math.PI) / 2) ** 2;
      for (const { track, from, to } of tracks) {
        track.audio.volume = Math.sqrt((1 - mix) * from * from + mix * to * to);
        if (progress === 1 && to === 0) stopMusicTrack(track);
      }
    },
  );
}

function duckMusic(duration = 1000) {
  if (!soundsEnabled || desiredMusicMode === "silent") return;
  clearTimeout(duckRestoreTimer);
  musicDuck = 0.28;
  fadeMusic(desiredMusicMode, 100);
  duckRestoreTimer = window.setTimeout(() => {
    musicDuck = 1;
    if (desiredMusicMode !== "silent") fadeMusic(desiredMusicMode, 650);
  }, duration);
}

export function setDisplaySoundBlockedHandler(handler: (error: unknown) => void) {
  blockedHandler = typeof handler === "function" ? handler : () => undefined;
}

export function unlockDisplaySounds() {
  // Never prime the looping finale effect during ordinary audio unlock.
  const audioElements = [
    ...Object.values(sounds).filter((a) => a !== sounds.drumroll),
    ...Object.values(music).map(({ audio }) => audio),
  ];
  const unlocks = audioElements.map(async (audio) => {
    const wasMuted = audio.muted;
    audio.muted = true;
    try {
      await audio.play();
      audio.pause();
      audio.currentTime = 0;
    } finally {
      audio.muted = wasMuted;
    }
  });
  return Promise.allSettled(unlocks);
}

export function setDisplaySoundsEnabled(enabled: boolean) {
  soundsEnabled = Boolean(enabled);
  if (!soundsEnabled) {
    stopDrumroll();
    clearTimeout(buzzerStopTimer);
    clearTimeout(duckRestoreTimer);
    musicDuck = 1;
    Object.values(sounds).forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
    });
    ++fadeGeneration;
    desiredMusicMode = "silent";
    Object.values(music).forEach(stopMusicTrack);
    return;
  }
  fadeMusic(desiredMusicMode);
}

export function setDisplaySoundSettings(settings: Api.AudioSettings) {
  const next = {
    effectsEnabled: settings?.effectsEnabled !== false,
    tensionMusicEnabled: settings?.tensionMusicEnabled !== false,
    ambientMusicEnabled: settings?.ambientMusicEnabled !== false,
  };
  if (
    next.effectsEnabled === channelSettings.effectsEnabled &&
    next.tensionMusicEnabled === channelSettings.tensionMusicEnabled &&
    next.ambientMusicEnabled === channelSettings.ambientMusicEnabled
  )
    return;
  channelSettings = next;
  if (!channelSettings.effectsEnabled) {
    stopDrumroll();
    clearTimeout(buzzerStopTimer);
    Object.values(sounds).forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
    });
  }
  if (desiredMusicMode !== "silent") fadeMusic(desiredMusicMode, 300);
}

export function syncBackgroundMusic(mode: string, immediate = false) {
  if (immediate || desiredMusicMode !== mode)
    fadeMusic(mode, immediate ? 65 : mode === "silent" ? CLIP_FADE_MS : MUSIC_FADE_MS);
  return musicSettled;
}

let lastJoin = -Infinity;
export function playCue(name: "select" | "join" | "start" | "lock" | "reveal" | "place") {
  if (!soundsEnabled || !channelSettings.effectsEnabled) return;
  if (name === "join") {
    const now = performance.now();
    if (now - lastJoin < 800) return;
    lastJoin = now;
  }
  void playFromStart(sounds[name]);
}

export function playBuzzerSound() {
  clearTimeout(buzzerStopTimer);
  const playback = playFromStart(sounds.buzzer);
  buzzerStopTimer = window.setTimeout(() => {
    sounds.buzzer.pause();
    sounds.buzzer.currentTime = 0;
  }, 1100);
  return playback;
}
export const playPointSound = (points: number) =>
  points && channelSettings.effectsEnabled
    ? (duckMusic(1100), playFromStart(points < 0 ? sounds.pointsNegative : sounds.pointsPositive))
    : Promise.resolve();

// A single continuous wait for first place has one budget, even when
// presentation updates, reconnects or mute toggles interrupt playback.
const DRUMROLL_LIMIT = 20_000;
let drumrollDeadline = 0;
let drumrollTimer: number | undefined;
let drumrollGeneration = 0;

function stopDrumroll() {
  ++drumrollGeneration;
  clearTimeout(drumrollTimer);
  drumrollTimer = undefined;
  sounds.drumroll.pause();
  sounds.drumroll.currentTime = 0;
}

export function suspendVictorySounds() {
  stopDrumroll();
  sounds.winner.pause();
  sounds.winner.currentTime = 0;
}

function podiumState(p?: Api.Presentation | null) {
  if (p?.screen !== "victory") return "off";
  const first = p.steps?.findIndex((step) => step.kind === "podium" && step.rank === 1) ?? -1;
  if (first < 0) return "off";
  return p.revealedCount > first ? "revealed" : "waiting";
}

export function syncVictorySounds(previous: Api.Presentation | null, current: Api.Presentation) {
  const state = podiumState(current);
  if (state !== "waiting") {
    drumrollDeadline = 0;
    if (state === "off") {
      if (previous?.screen === "victory" || drumrollTimer !== undefined) suspendVictorySounds();
      return;
    }
    stopDrumroll();
    if (podiumState(previous) === "waiting") void playFromStart(sounds.winner);
    return;
  }
  if (podiumState(previous) !== "waiting" || previous?.serverSessionId !== current.serverSessionId) {
    suspendVictorySounds();
    drumrollDeadline = 0;
  }
  if (!soundsEnabled || !channelSettings.effectsEnabled || drumrollTimer !== undefined) return;
  const now = performance.now();
  if (!drumrollDeadline) drumrollDeadline = now + DRUMROLL_LIMIT;
  if (now >= drumrollDeadline) return;
  const generation = ++drumrollGeneration;
  drumrollTimer = window.setTimeout(stopDrumroll, drumrollDeadline - now);
  const audio = sounds.drumroll;
  audio.currentTime = 0;
  void audio
    .play()
    .then(() => {
      if (generation !== drumrollGeneration && drumrollTimer === undefined) audio.pause();
    })
    .catch((error) => {
      if (generation !== drumrollGeneration) return;
      stopDrumroll();
      reportFailure(error);
    });
}
