import type { SessionCommand } from "./generated/session";
import type { Team, SavedState, HostState, Library, QuizConfig } from "./host/types";
const validators = import.meta.glob<{ validate: (config: QuizConfig) => void }>("./games/*/config.ts", {
  eager: true,
});
import { requireString } from "./validation.js";
import { GAME_CATALOG, hasConfiguredGame } from "./game-catalog.js";
import { hostCommand, hostFetch } from "./slot-api.js";
import { TEAM_COLORS } from "./team-colors.js";

export const state: HostState = {
  config: null,
  library: null,
  teams: [],
  usedTiles: new Set(),
  activeValue: 0,
  activeQuestion: null,
  gameStarted: false,
  savedState: null,
  saveChain: Promise.resolve(),
  revision: 0,
  appliedAwards: new Set(),
  scoreHistory: [],
  scoreHistoryGame: null,
  shownRuleGameIds: new Set(),
  revealVisitedGameIds: new Set(),
  jeopardyVisibleCategoryCount: 0,
  orderingVisibleQuestionCount: 0,
  listingVisibleQuestionCount: 0,
  analyticsEvents: [],
};

const SCORE_HISTORY_GAMES = new Set(GAME_CATALOG.map(({ id }) => id));

export function validateConfig(config: QuizConfig) {
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error("quiz-config.json muss ein Objekt enthalten.");
  requireString(config.title, "title");
  if (!Array.isArray(config.teams) || !config.teams.length)
    throw new Error("teams muss mindestens ein Team enthalten.");
  const configuredColors = new Set();
  config.teams.forEach((team, index) => {
    requireString(team?.name, `teams[${index}].name`);
    if (!Number.isInteger(team.startingScore))
      throw new Error(`teams[${index}].startingScore muss eine Ganzzahl sein.`);
    if (team.color !== undefined) {
      if (!TEAM_COLORS.some(({ id }) => id === team.color) || configuredColors.has(team.color)) {
        throw new Error(`teams[${index}].color muss eine eindeutige Teamfarbe sein.`);
      }
      configuredColors.add(team.color);
    }
  });
  if (!config.games || typeof config.games !== "object" || Array.isArray(config.games)) {
    throw new Error("games muss ein Objekt sein.");
  }
  const supportedGameIds = new Set(GAME_CATALOG.map(({ id }) => id));
  const gameIds = Object.keys(config.games);
  if (!gameIds.length) throw new Error("games muss mindestens ein Spiel enthalten.");
  const unknownGame = gameIds.find((id) => !supportedGameIds.has(id));
  if (unknownGame) throw new Error(`games enthält ein unbekanntes Spiel: ${unknownGame}.`);

  for (const id of gameIds) validators["./games/" + id + "/config.ts"].validate(config);
  return config;
}

function validateSavedState(saved: SavedState) {
  if (!saved || typeof saved !== "object" || saved.version !== 7)
    throw new Error("Das gespeicherte Spiel hat ein nicht unterstütztes Format.");
  if (typeof saved.gameStarted !== "boolean")
    throw new Error("Im gespeicherten Spiel fehlen erforderliche Felder.");
  if (!Number.isInteger(saved.revision) || saved.revision < 1)
    throw new Error("Das gespeicherte Spiel hat eine ungültige Revision.");
  if (!Array.isArray(saved.teams) || !saved.teams.length)
    throw new Error("Das gespeicherte Spiel muss mindestens ein Team enthalten.");
  saved.teams.forEach((team) => {
    if (!team || typeof team.name !== "string" || !Number.isInteger(team.score))
      throw new Error("Das gespeicherte Spiel enthält ein ungültiges Team.");
  });
  if (!Array.isArray(saved.usedTiles))
    throw new Error("Das gespeicherte Spiel enthält ungültige verwendete Fragen.");
  const jeopardy = state.config?.games.jeopardy;
  saved.usedTiles.forEach((tileId) => {
    if (typeof tileId !== "string" || !/^\d+:\d+$/.test(tileId))
      throw new Error("Das gespeicherte Spiel enthält eine ungültige Frage-ID.");
    const [categoryIndex, rowIndex] = tileId.split(":").map(Number);
    if (!jeopardy || categoryIndex >= jeopardy.categories.length || rowIndex >= jeopardy.values.length) {
      throw new Error("Das gespeicherte Spiel verweist auf eine Frage, die nicht mehr existiert.");
    }
  });
  if (saved.activeQuestion !== null) {
    const active = saved.activeQuestion;
    if (
      !active ||
      !Number.isInteger(active.categoryIndex) ||
      !Number.isInteger(active.rowIndex) ||
      typeof active.answerRevealed !== "boolean" ||
      !jeopardy ||
      active.categoryIndex < 0 ||
      active.categoryIndex >= jeopardy.categories.length ||
      active.rowIndex < 0 ||
      active.rowIndex >= jeopardy.values.length
    ) {
      throw new Error("Das gespeicherte Spiel enthält eine ungültige aktive Frage.");
    }
  }
  if (
    !Array.isArray(saved.appliedAwards) ||
    saved.appliedAwards.some((id) => typeof id !== "string" || !id)
  ) {
    throw new Error("Das gespeicherte Spiel enthält ungültige Punktevergaben.");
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
    throw new Error("Das gespeicherte Spiel enthält ungültige Analysedaten.");
  }
  const savedColors = saved.teams.map(({ color }) => color);
  if (
    savedColors.some((color) => !TEAM_COLORS.some(({ id }) => id === color)) ||
    savedColors.length !== new Set(savedColors).size
  ) {
    throw new Error("Das gespeicherte Spiel enthält ungültige Teamfarben.");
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
          (!SCORE_HISTORY_GAMES.has(entry.game) || !hasConfiguredGame(state.config, entry.game))),
    )
  ) {
    throw new Error("Das gespeicherte Spiel enthält einen ungültigen Punkteverlauf.");
  }
  if (
    saved.scoreHistoryGame !== null &&
    (!SCORE_HISTORY_GAMES.has(saved.scoreHistoryGame) ||
      !hasConfiguredGame(state.config, saved.scoreHistoryGame))
  ) {
    throw new Error("Das gespeicherte Spiel enthält einen ungültigen Spielkontext.");
  }
  if (
    !Array.isArray(saved.shownRuleGameIds) ||
    saved.shownRuleGameIds.length !== new Set(saved.shownRuleGameIds).size ||
    saved.shownRuleGameIds.some(
      (gameId) => !SCORE_HISTORY_GAMES.has(gameId) || !hasConfiguredGame(state.config, gameId),
    )
  ) {
    throw new Error("Das gespeicherte Spiel enthält ungültige Regelanzeigen.");
  }
  const revealVisitedGameIds = saved.revealVisitedGameIds ?? [];
  if (
    !Array.isArray(revealVisitedGameIds) ||
    revealVisitedGameIds.length !== new Set(revealVisitedGameIds).size ||
    revealVisitedGameIds.some(
      (gameId) =>
        !["jeopardy", "ordering", "listing"].includes(gameId) || !hasConfiguredGame(state.config, gameId),
    )
  ) {
    throw new Error("Das gespeicherte Spiel enthält ungültige Kategorieanzeigen.");
  }
  if (!saved.scoreHistory.at(-1)!.scores.every((score, index) => score === saved.teams[index].score)) {
    throw new Error("Der letzte Punkteverlauf stimmt nicht mit dem aktuellen Punktestand überein.");
  }
  return { ...saved, revealVisitedGameIds };
}

async function loadSavedState(): Promise<HostState["savedState"]> {
  const response = await hostFetch("/api/v1/session", { cache: "no-store" });
  if (response.status === 404) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return { invalid: true, error: payload.error || `HTTP ${response.status}` };
  try {
    return validateSavedState(payload);
  } catch (error) {
    return { invalid: true, error: String(error) };
  }
}

export async function loadQuizConfig(configUrl: string) {
  const response = await fetch(configUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`${configUrl} konnte nicht geladen werden (HTTP ${response.status}).`);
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
  if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
  state.library = payload;
  return payload;
}

export async function loadApplicationData(configUrl: string) {
  state.config = await loadQuizConfig(configUrl);
  state.savedState = await loadSavedState();
  document.title = "Quizzy";
}

// Serialize host edits against the last acknowledged ledger revision.
export function commitSession(command: Omit<SessionCommand, "revision">) {
  const operation = state.saveChain
    .catch(() => undefined)
    .then(async () => {
      const payload: SessionCommand = { ...command, revision: state.revision };
      const response = await hostCommand("session", payload);
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) location.reload();
        throw new Error(result.error || "Speichern fehlgeschlagen");
      }
      const saved = validateSavedState(result.state);
      state.savedState = saved;
      state.revision = saved.revision;
      state.teams = saved.teams;
      state.scoreHistory = saved.scoreHistory;
      state.analyticsEvents = saved.analyticsEvents;
      state.appliedAwards = new Set(saved.appliedAwards);
    });
  state.saveChain = operation;
  operation.catch((error) => {
    console.error(error);
    window.dispatchEvent(new CustomEvent("quiz-save-error", { detail: String(error) }));
  });
  return operation;
}

export function saveState({ newGame = false } = {}) {
  if (!state.gameStarted) return state.saveChain;
  return commitSession({
    action: newGame ? "begin" : "progress",
    usedTiles: [...state.usedTiles],
    activeQuestion: state.activeQuestion ? { ...state.activeQuestion } : null,
    scoreHistoryGame: state.scoreHistoryGame,
    shownRuleGameIds: [...state.shownRuleGameIds],
    revealVisitedGameIds: [...state.revealVisitedGameIds],
  });
}

export async function deleteSavedState() {
  const response = await hostCommand("reset", {});
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error || `HTTP ${response.status}`);
  }
  state.savedState = null;
}

export function startRuntime(teams: Team[]) {
  state.teams = teams.map((team) => ({ ...team }));
  state.usedTiles = new Set();
  state.activeValue = 0;
  state.activeQuestion = null;
  state.gameStarted = true;
  state.revision = 0;
  state.appliedAwards = new Set();
  state.scoreHistory = [{ scores: state.teams.map(({ score }) => score), game: null }];
  state.scoreHistoryGame = null;
  state.shownRuleGameIds = new Set();
  state.revealVisitedGameIds = new Set();
  state.jeopardyVisibleCategoryCount = 0;
  state.orderingVisibleQuestionCount = 0;
  state.listingVisibleQuestionCount = 0;
  state.analyticsEvents = [];
}

export function resumeRuntime(teams: Team[]) {
  const saved = state.savedState;
  if (!saved || saved.invalid) throw new Error("Ungültiger Spielstand.");
  state.teams = teams.map((team) => ({ ...team }));
  state.usedTiles = new Set(saved.usedTiles);
  state.activeQuestion = saved.activeQuestion ? { ...saved.activeQuestion } : null;
  state.activeValue = 0;
  state.gameStarted = saved.gameStarted;
  state.revision = saved.revision;
  state.appliedAwards = new Set(saved.appliedAwards || []);
  state.scoreHistory = saved.scoreHistory.map(({ scores, game }) => ({ scores: [...scores], game }));
  state.scoreHistoryGame = saved.scoreHistoryGame;
  state.shownRuleGameIds = new Set(saved.shownRuleGameIds);
  state.revealVisitedGameIds = new Set(saved.revealVisitedGameIds || []);
  state.jeopardyVisibleCategoryCount = 0;
  state.orderingVisibleQuestionCount = 0;
  state.listingVisibleQuestionCount = 0;
  state.analyticsEvents = saved.analyticsEvents.map((event) => structuredClone(event));
}

export function hasShownGameRules(gameId: string) {
  return state.shownRuleGameIds.has(gameId);
}

export function markGameRulesShown(gameId: string) {
  if (!SCORE_HISTORY_GAMES.has(gameId) || !hasConfiguredGame(state.config, gameId)) {
    throw new Error("Die Regeln gehören zu keinem verfügbaren Spiel.");
  }
  state.shownRuleGameIds.add(gameId);
}

export function setScoreHistoryGame(game: string) {
  if (!SCORE_HISTORY_GAMES.has(game) || !hasConfiguredGame(state.config, game)) return false;
  if (state.scoreHistoryGame === game) return false;
  state.scoreHistoryGame = game;
  return true;
}
