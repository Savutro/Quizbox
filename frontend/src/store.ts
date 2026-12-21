import { tr, serverError } from "./i18n.js";
import type { SessionCommand } from "./generated/session";
import type { Team, SavedState, HostState, Library, QuizConfig } from "./host/types";
import { requireString } from "./validation.js";
import { GAME_CATALOG, hasConfiguredGame } from "./game-catalog.js";
import { hostCommand, hostFetch } from "./slot-api.js";
import { TEAM_COLORS } from "./team-colors.js";

const validators = import.meta.glob<{ validate: (config: QuizConfig) => void }>("./games/*/config.ts", {
  eager: true,
});

const runtime: HostState = {
  config: null,
  library: null,
  teams: [],
  gameStarted: false,
  savedState: null,
  revision: 0,
  scoreHistory: [],
  scoreHistoryGame: null,
  shownRuleGameIds: new Set(),
  revealVisitedGameIds: new Set(),
  analyticsEvents: [],
};

export const state: Readonly<HostState> = runtime;
let saveChain = Promise.resolve();
type ModuleProgress = Pick<SavedState, "usedTiles" | "activeQuestion">;
interface ProgressModule {
  validate(saved: SavedState, config: QuizConfig | null): void;
  restore(saved?: SavedState): void;
  snapshot(): Partial<ModuleProgress>;
}
const progressModules = Object.values(
  import.meta.glob<ProgressModule>("./games/*/progress.ts", { eager: true }),
);
export function clearConfig() {
  runtime.config = null;
}
export function setLibrary(library: Library) {
  runtime.library = library;
}
export function setGameStarted(started: boolean) {
  runtime.gameStarted = started;
}
export function forgetGameRules(id: string) {
  runtime.shownRuleGameIds.delete(id);
}
export async function firstReveal(id: string) {
  if (runtime.revealVisitedGameIds.has(id)) return false;
  runtime.revealVisitedGameIds.add(id);
  try {
    await saveState();
    return true;
  } catch (error) {
    runtime.revealVisitedGameIds.delete(id);
    throw error;
  }
}
const SCORE_HISTORY_GAMES = new Set(GAME_CATALOG.map(({ id }) => id));

export function validateConfig(config: QuizConfig) {
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error(tr("quiz-config.json muss ein Objekt enthalten."));
  requireString(config.title, "title");
  if (!Array.isArray(config.teams) || !config.teams.length)
    throw new Error(tr("teams muss mindestens ein Team enthalten."));
  const configuredColors = new Set();
  config.teams.forEach((team, index) => {
    requireString(team?.name, `teams[${index}].name`);
    if (!Number.isInteger(team.startingScore))
      throw new Error(tr("teams[{1}].startingScore muss eine Ganzzahl sein.", index));
    if (team.color !== undefined) {
      if (!TEAM_COLORS.some(({ id }) => id === team.color) || configuredColors.has(team.color)) {
        throw new Error(tr("teams[{1}].color muss eine eindeutige Teamfarbe sein.", index));
      }
      configuredColors.add(team.color);
    }
  });
  if (!config.games || typeof config.games !== "object" || Array.isArray(config.games)) {
    throw new Error(tr("games muss ein Objekt sein."));
  }
  const supportedGameIds = new Set(GAME_CATALOG.map(({ id }) => id));
  const gameIds = Object.keys(config.games);
  if (!gameIds.length) throw new Error(tr("games muss mindestens ein Spiel enthalten."));
  const unknownGame = gameIds.find((id) => !supportedGameIds.has(id));
  if (unknownGame) throw new Error(tr("games enthält ein unbekanntes Spiel: {1}.", unknownGame));

  for (const id of gameIds) validators["./games/" + id + "/config.ts"].validate(config);
  return config;
}

function validateSavedState(saved: SavedState) {
  if (!saved || typeof saved !== "object" || saved.version !== 7)
    throw new Error(tr("Das gespeicherte Spiel hat ein nicht unterstütztes Format."));
  if (typeof saved.gameStarted !== "boolean")
    throw new Error(tr("Im gespeicherten Spiel fehlen erforderliche Felder."));
  if (!Number.isInteger(saved.revision) || saved.revision < 1)
    throw new Error(tr("Das gespeicherte Spiel hat eine ungültige Revision."));
  if (!Array.isArray(saved.teams) || !saved.teams.length)
    throw new Error(tr("Das gespeicherte Spiel muss mindestens ein Team enthalten."));
  saved.teams.forEach((team) => {
    if (!team || typeof team.name !== "string" || !Number.isInteger(team.score))
      throw new Error(tr("Das gespeicherte Spiel enthält ein ungültiges Team."));
  });
  for (const module of progressModules) module.validate(saved, runtime.config);
  if (
    !Array.isArray(saved.appliedAwards) ||
    saved.appliedAwards.some((id) => typeof id !== "string" || !id)
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält ungültige Punktevergaben."));
  }
  if (
    !Array.isArray(saved.analyticsEvents) ||
    saved.analyticsEvents.length > 5000 ||
    saved.analyticsEvents.some(
      (event) =>
        !event ||
        typeof event !== "object" ||
        typeof event.id !== "string" ||
        !event.id ||
        typeof event.type !== "string" ||
        !event.type,
    )
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält ungültige Analysedaten."));
  }
  const savedColors = saved.teams.map(({ color }) => color);
  if (
    savedColors.some((color) => !TEAM_COLORS.some(({ id }) => id === color)) ||
    savedColors.length !== new Set(savedColors).size
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält ungültige Teamfarben."));
  }
  if (
    !Array.isArray(saved.scoreHistory) ||
    !saved.scoreHistory.length ||
    saved.scoreHistory.some(
      (entry) =>
        !entry ||
        !Array.isArray(entry.scores) ||
        entry.scores.length !== saved.teams.length ||
        entry.scores.some((score) => !Number.isInteger(score)) ||
        (entry.game !== null &&
          (!SCORE_HISTORY_GAMES.has(entry.game) || !hasConfiguredGame(runtime.config, entry.game))),
    )
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält einen ungültigen Punkteverlauf."));
  }
  if (
    saved.scoreHistoryGame !== null &&
    (!SCORE_HISTORY_GAMES.has(saved.scoreHistoryGame) ||
      !hasConfiguredGame(runtime.config, saved.scoreHistoryGame))
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält einen ungültigen Spielkontext."));
  }
  if (
    !Array.isArray(saved.shownRuleGameIds) ||
    saved.shownRuleGameIds.length !== new Set(saved.shownRuleGameIds).size ||
    saved.shownRuleGameIds.some(
      (gameId) => !SCORE_HISTORY_GAMES.has(gameId) || !hasConfiguredGame(runtime.config, gameId),
    )
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält ungültige Regelanzeigen."));
  }
  const revealVisitedGameIds = saved.revealVisitedGameIds ?? [];
  if (
    !Array.isArray(revealVisitedGameIds) ||
    revealVisitedGameIds.length !== new Set(revealVisitedGameIds).size ||
    revealVisitedGameIds.some(
      (gameId) => !SCORE_HISTORY_GAMES.has(gameId) || !hasConfiguredGame(runtime.config, gameId),
    )
  ) {
    throw new Error(tr("Das gespeicherte Spiel enthält ungültige Kategorieanzeigen."));
  }
  if (!saved.scoreHistory.at(-1)!.scores.every((score, index) => score === saved.teams[index].score)) {
    throw new Error(tr("Der letzte Punkteverlauf stimmt nicht mit dem aktuellen Punktestand überein."));
  }
  return { ...saved, revealVisitedGameIds };
}

async function loadSavedState(): Promise<HostState["savedState"]> {
  const response = await hostFetch("/api/v1/session", { cache: "no-store" });
  if (response.status === 404) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return { invalid: true, error: serverError(payload.error) || `HTTP ${response.status}` };
  try {
    return validateSavedState(payload);
  } catch (error) {
    return { invalid: true, error: String(error) };
  }
}

export async function loadQuizConfig(configUrl: string) {
  const url = new URL(configUrl, location.href);
  url.searchParams.set("view", "play");
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 400) throw new Error((await response.json()).error);
  if (!response.ok)
    throw new Error(tr("{1} konnte nicht geladen werden (HTTP {2}).", configUrl, response.status));
  const config = validateConfig(await response.json());
  const configLocation = new URL(configUrl, window.location.href);
  const resolveAssets = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(resolveAssets);
    else if (value && typeof value === "object") {
      if ("src" in value && typeof value.src === "string" && value.src.startsWith("assets/")) {
        value.src = new URL(value.src, configLocation).pathname;
      }
      Object.values(value).forEach(resolveAssets);
    }
  };
  resolveAssets(config);
  return config;
}

export async function loadQuizLibrary(): Promise<Library> {
  const response = await fetch("/api/v1/library", { cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(serverError(payload.error) || `HTTP ${response.status}`);
  runtime.library = payload;
  return payload;
}

export async function loadApplicationData(configUrl: string) {
  runtime.config = await loadQuizConfig(configUrl);
  runtime.savedState = await loadSavedState();
  document.title = "Quizbox";
}

// Serialize host edits against the last acknowledged ledger revision.
type Intent<T> = T extends SessionCommand ? Omit<T, "revision"> : never;
export function commitSession(command: Intent<SessionCommand>) {
  const instance = runtime.library?.activeInstanceName;
  const operation = saveChain
    .catch(() => undefined)
    .then(async () => {
      if (instance !== runtime.library?.activeInstanceName)
        throw new Error(tr("Spielstand wurde gewechselt."));
      const payload: SessionCommand = { ...command, revision: runtime.revision };
      const response = await hostCommand("session", payload);
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) location.reload();
        throw new Error(serverError(result.error) || tr("Speichern fehlgeschlagen"));
      }
      if (instance !== runtime.library?.activeInstanceName)
        throw new Error(tr("Spielstand wurde gewechselt."));
      const saved = validateSavedState(result.state);
      runtime.savedState = saved;
      runtime.revision = saved.revision;
      runtime.teams = saved.teams;
      runtime.scoreHistory = saved.scoreHistory;
      runtime.analyticsEvents = saved.analyticsEvents;
    });
  saveChain = operation;
  operation.catch((error) => {
    console.error(error);
    window.dispatchEvent(new CustomEvent("quiz-save-error", { detail: String(error) }));
  });
  return operation;
}

export function saveState({ newGame = false } = {}) {
  if (!runtime.gameStarted) return saveChain;
  const progress: ModuleProgress = { usedTiles: [], activeQuestion: null };
  for (const module of progressModules) Object.assign(progress, module.snapshot());
  return commitSession({
    action: newGame ? "begin" : "progress",
    ...progress,
    scoreHistoryGame: runtime.scoreHistoryGame,
    shownRuleGameIds: [...runtime.shownRuleGameIds],
    revealVisitedGameIds: [...runtime.revealVisitedGameIds],
  });
}

export async function deleteSavedState() {
  const response = await hostCommand("reset", {});
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(serverError(detail.error) || `HTTP ${response.status}`);
  }
  runtime.savedState = null;
}

export function startRuntime(teams: Team[]) {
  runtime.teams = teams.map((team) => ({ ...team }));
  for (const module of progressModules) module.restore();
  runtime.gameStarted = true;
  runtime.revision = 0;
  runtime.scoreHistory = [{ scores: runtime.teams.map(({ score }) => score), game: null }];
  runtime.scoreHistoryGame = null;
  runtime.shownRuleGameIds = new Set();
  runtime.revealVisitedGameIds = new Set();
  runtime.analyticsEvents = [];
}

export function resumeRuntime(teams: Team[]) {
  const saved = runtime.savedState;
  if (!saved || saved.invalid) throw new Error(tr("Ungültiger Spielstand."));
  runtime.teams = teams.map((team) => ({ ...team }));
  for (const module of progressModules) module.restore(saved);
  runtime.gameStarted = saved.gameStarted;
  runtime.revision = saved.revision;
  runtime.scoreHistory = saved.scoreHistory.map(({ scores, game }) => ({ scores: [...scores], game }));
  runtime.scoreHistoryGame = saved.scoreHistoryGame;
  runtime.shownRuleGameIds = new Set(saved.shownRuleGameIds);
  runtime.revealVisitedGameIds = new Set(saved.revealVisitedGameIds || []);
  runtime.analyticsEvents = saved.analyticsEvents.map((event) => structuredClone(event));
}

export function hasShownGameRules(gameId: string) {
  return runtime.shownRuleGameIds.has(gameId);
}

export function markGameRulesShown(gameId: string) {
  if (!SCORE_HISTORY_GAMES.has(gameId) || !hasConfiguredGame(runtime.config, gameId)) {
    throw new Error(tr("Die Regeln gehören zu keinem verfügbaren Spiel."));
  }
  runtime.shownRuleGameIds.add(gameId);
}

export function setScoreHistoryGame(game: string) {
  if (!SCORE_HISTORY_GAMES.has(game) || !hasConfiguredGame(runtime.config, game)) return false;
  if (runtime.scoreHistoryGame === game) return false;
  runtime.scoreHistoryGame = game;
  return true;
}
