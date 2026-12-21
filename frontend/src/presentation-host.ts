import type { ScoreEntry } from "./host/types";
import type * as Api from "./contracts";
import { state } from "./store.js";
import { configuredGameIds } from "./game-catalog.js";
import { hostCommand, readChannel } from "./slot-api.js";

let publishChain = Promise.resolve();
let latestPresentation: Record<string, unknown> | null = null;
let joinOverlay: { joinUrl: string } | null = null;

const AUDIO_SETTINGS_STORAGE_KEY = "quiz-display-audio-settings-v1";
const defaultAudioSettings = {
  effectsEnabled: true,
  tensionMusicEnabled: true,
  ambientMusicEnabled: true,
};

function cleanAudioSettings(value: Partial<Api.AudioSettings>): Api.AudioSettings {
  if (!value || typeof value !== "object") return { ...defaultAudioSettings };
  const settings = { ...defaultAudioSettings };
  for (const key of Object.keys(settings) as (keyof Api.AudioSettings)[]) {
    if (typeof value[key] === "boolean") settings[key] = value[key];
  }
  return settings;
}

function loadAudioSettings() {
  try {
    return cleanAudioSettings(JSON.parse(localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY) ?? "null"));
  } catch {
    return { ...defaultAudioSettings };
  }
}

let audioSettings = loadAudioSettings();

function teams() {
  return state.teams.map(({ name, score, color }) => ({ name, score, color }));
}

export function base(screen: string) {
  return {
    screen,
    title: "Quizbox",
    teams: teams(),
    logos: state.library?.activeLogoUrls,
    joinOverlay,
    audioSettings,
  };
}

export function publishPresentation(snapshot: Record<string, unknown>) {
  const nextPresentation = { ...snapshot, audioSettings };
  latestPresentation = nextPresentation;
  publishChain = publishChain
    .catch(() => undefined)
    .then(async () => {
      const response = await hostCommand("presentation", nextPresentation);
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.error || `HTTP ${response.status}`);
      }
    })
    .catch((error) => {
      console.error("Could not update the audience display:", error);
      throw error;
    });
  return publishChain;
}

export function publishManualScoreAdjustment({ teamIndex, amount }: { teamIndex: number; amount: number }) {
  if (!latestPresentation || !Number.isInteger(teamIndex) || !Number.isInteger(amount) || amount === 0) {
    return Promise.resolve();
  }
  return publishPresentation({
    ...latestPresentation,
    teams: teams(),
    scoreAdjustment: { id: crypto.randomUUID(), teamIndex, amount },
  });
}

export function publishStandby() {
  return publishPresentation(base("standby"));
}

export function getDisplayAudioSettings() {
  return { ...audioSettings };
}

export async function setDisplayAudioSettings(nextSettings: Api.AudioSettings) {
  audioSettings = cleanAudioSettings(nextSettings);
  try {
    localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(audioSettings));
  } catch (error) {
    console.warn("Could not persist display audio settings:", error);
  }
  if (latestPresentation) return publishPresentation({ ...latestPresentation, audioSettings });
  const { version: _version, ...current } = await readChannel("presentation");
  return publishPresentation({ ...current, audioSettings });
}

export function publishTeamLobby(joinUrl: string) {
  return publishPresentation({ ...base("team-lobby"), joinUrl });
}

export function publishHub(highlightedGame: string | null = null) {
  return publishPresentation({ ...base("hub"), games: configuredGameIds(state.config!), highlightedGame });
}

export function publishRulesExample(graphic: import("./game-rules").Graphic) {
  const example = graphic.example;
  return publishPresentation({ ...base("rules-example"), example });
}

export async function setJoinOverlay(joinUrl: string | null = null) {
  joinOverlay = typeof joinUrl === "string" && joinUrl ? { joinUrl } : null;
  const { version: _version, ...current } = await readChannel("presentation");
  return publishPresentation({ ...current, joinOverlay });
}

export function publishVictory(steps: Api.Step[], revealedCount: number) {
  return publishPresentation({ ...base("victory"), steps, revealedCount });
}

export function publishScoreHistory(scoreHistory: ScoreEntry[]) {
  return publishPresentation({
    ...base("score-history"),
    scoreHistory: scoreHistory.map(({ scores, game }) => ({ scores: [...scores], game })),
  });
}

function publishFinalStatisticsScreen(screen: string, scoreHistory: ScoreEntry[], gameIds: string[]) {
  return publishPresentation({
    ...base(screen),
    scoreHistory: scoreHistory.map(({ scores, game }) => ({ scores: [...scores], game })),
    gameIds: [...gameIds],
  });
}

export function publishFinalHighlights(scoreHistory: ScoreEntry[], gameIds: string[]) {
  return publishFinalStatisticsScreen("final-highlights", scoreHistory, gameIds);
}

export function publishHighlightSlide(slide: Api.Slide) {
  return publishPresentation({
    ...base(slide.id),
    cards: slide.cards.map(({ title, names, value, detail }) => ({
      title,
      names,
      value,
      detail: detail || "",
    })),
  });
}

export function publishGameBreakdown(scoreHistory: ScoreEntry[], gameIds: string[]) {
  return publishFinalStatisticsScreen("game-breakdown", scoreHistory, gameIds);
}
