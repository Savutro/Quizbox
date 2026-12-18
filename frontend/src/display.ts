import type { Team } from "./host/types";
import type * as Api from "./contracts";
import { fitBoard } from "./games/jeopardy/display.js";
const scenes = Object.assign(
  {},
  ...Object.values(import.meta.glob("./games/*/display.ts", { eager: true, import: "scenes" })),
);
let liveSnapshot: Partial<import("./live-client").Snapshot> = {};
import { animateScoreDistribution } from "./display-score-animation.js";
import { applyTeamColor } from "./team-colors.js";
import { gameDefinition } from "./game-catalog.js";
import qrcode from "./vendor/qrcode.js";
import { scheduleTextFit } from "./fit-text.js";
import { formatInteger } from "./format-number.js";
import {
  createGameBreakdownView,
  createHighlightCardsView,
  createHighlightsView,
  createScoreHistoryChart,
} from "./score-history-chart.js";
import { element, retryingLogo } from "./display/dom.js";
import { connectDisplaySession } from "./display/live-session.js";
import {
  displaySceneKey,
  gameTransitionPlan,
  jeopardyTransitionPlan,
  manualScoreChanges,
  scoreChanges as calculateScoreChanges,
} from "./display/scene.js";
import {
  playBuzzerSound,
  playWinnerCheer,
  setDisplaySoundBlockedHandler,
  setDisplaySoundSettings,
  setDisplaySoundsEnabled,
  startVictoryDrumroll,
  stopVictoryDrumroll,
  stopVictorySounds,
  syncBackgroundMusic,
  unlockDisplaySounds,
} from "./display-sounds.js";

const root = document.querySelector<HTMLElement>("#display-root")!;
const connection = document.querySelector<HTMLElement>("#display-connection")!;
const audioUnlock = document.querySelector<HTMLButtonElement>("#display-audio-unlock")!;
const jeopardyAudio = new Audio();
jeopardyAudio.volume = 0.6;
let jeopardyAudioSource: string | null = null;
let lastJeopardyAudioCommandId: string | null = null;
let pendingJeopardyAudioCommand: Api.AudioCommand | null = null;
let displayAudioEnabled = false;
let audioInteractionRequired = true;
let resumeJeopardyAudioAfterEnable = false;
let presentation: Api.Presentation;
let buzzer: Api.Buzzer;
let buzzerInitialized = false;
let orderingState: Api.Ordering;
let listingState: Api.Listing;
let syncState: Api.Sync;
let teamLobbyState: Api.Lobby;
let highlightedLobbyTeamIds = new Set<string>();
let displayScoreAnimationActive = false;
const SCREEN_TRANSITION_DURATION_MS = 320;
const GAME_TRANSITION_DURATION_MS = 450;
const JEOPARDY_TRANSITION_DURATION_MS = 900;
let lastRenderedSceneKey: string | null = null;
let lastRenderedScreen: string | null = null;
let lastRenderedQuestionId: string | null = null;
let activeScreenTransition: ViewTransition | null = null;
let activeGameTransition: Api.Transition | null = null;
let activeJeopardyAnimation: Animation | null = null;
let fallbackTransitionTimer: number;
const presentationQueue: Api.Presentation[] = [];
const animatedOrderingRounds = new Set<string>();
const animatedListingRounds = new Set<string>();
const animatedSyncRounds = new Set<string>();
const logoImage = retryingLogo;

function scoreboard(teams: Team[]) {
  const board = element("aside", "display-scoreboard");
  board.setAttribute("aria-label", "Punktestände der Teams");
  teams.forEach((team, teamIndex) => {
    const rank = 1 + teams.filter((candidate) => candidate.score > team.score).length;
    const card = element("section", `display-team rank-${rank}`);
    card.dataset.teamIndex = String(teamIndex);
    applyTeamColor(card, team.color, teamIndex);
    card.append(
      element("div", "display-team-name", team.name),
      element("div", "display-team-score", formatInteger(team.score)),
    );
    board.append(card);
  });
  return board;
}

const standbyMotion = matchMedia("(prefers-reduced-motion: reduce)");

function syncStandbyPlayback() {
  root.querySelectorAll<HTMLVideoElement>(".display-standby video").forEach((video) => {
    if (document.hidden || standbyMotion.matches) {
      video.pause();
      return;
    }
    if (!video.hasAttribute("src")) video.src = video.dataset.src!;
    video.play().catch(() => video.classList.remove("is-playing"));
  });
}

document.addEventListener("visibilitychange", syncStandbyPlayback);
standbyMotion.addEventListener("change", syncStandbyPlayback);

function standbyVideo(className: string, src: string) {
  const video = element("video", className);
  video.defaultMuted = true;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.dataset.src = src;
  video.setAttribute("aria-hidden", "true");
  video.addEventListener("playing", () => video.classList.add("is-playing"));
  video.addEventListener("error", () => video.classList.remove("is-playing"));
  return video;
}

function standby() {
  const screen = element("section", "display-screen display-standby");
  const background = standbyVideo("display-standby-video", "/assets/standby-background.mp4");
  const content = element("div", "display-standby-content");
  const stage = element("div", "display-standby-logo-stage");
  if (presentation.logos.introVideo) {
    stage.append(standbyVideo("display-standby-logo-video", presentation.logos.introVideo));
  }
  stage.append(logoImage("display-standby-logo", presentation.logos.main));
  content.append(stage);
  screen.append(background, content);
  return screen;
}

function teamLobby() {
  const screen = element("section", "display-screen display-team-lobby");
  const heading = element("header", "display-team-lobby-heading");
  heading.append(
    element("h1", "", "Teams erstellen und beitreten"),
    element("p", "", `${teamLobbyState?.teams?.length || 0} von ${teamLobbyState?.maxTeams || 12} Teams`),
  );
  const join = element("aside", "display-team-lobby-join");
  const code = element("div", "display-team-lobby-qr");
  const qr = qrcode(0, "M");
  qr.addData(presentation.joinUrl);
  qr.make();
  code.innerHTML = qr.createSvgTag({
    cellSize: 10,
    margin: 14,
    scalable: true,
    title: "QR-Code für Quizspieler",
  });
  join.append(element("h2", "", "QR-Code scannen"), code, element("p", "", presentation.joinUrl));
  const roster = element("main", "display-team-lobby-roster");
  if (teamLobbyState?.teams?.length) {
    teamLobbyState.teams.forEach((team, index) => {
      const card = element("section", "display-team-lobby-team");
      applyTeamColor(card, team.color, index);
      card.classList.toggle("fresh-activity", highlightedLobbyTeamIds.has(team.id));
      card.append(
        element("strong", "", team.name),
        element("span", "", `${team.memberCount} ${team.memberCount === 1 ? "Handy" : "Handys"}`),
      );
      roster.append(card);
    });
  } else {
    roster.append(element("p", "display-team-lobby-empty", "Noch keine Teams vorhanden"));
  }
  screen.append(heading, join, roster);
  return screen;
}

function receiveTeamLobbyState(nextState: Api.Lobby) {
  const previousTeams = new Map((teamLobbyState?.teams || []).map((team) => [team.id, team]));
  highlightedLobbyTeamIds = new Set<string>();
  if (teamLobbyState) {
    nextState.teams.forEach((team) => {
      const previous = previousTeams.get(team.id);
      if (!previous || team.memberCount > previous.memberCount) highlightedLobbyTeamIds.add(team.id);
    });
  }
  teamLobbyState = nextState;
}

function hub() {
  const screen = element("section", "display-screen display-hub");
  screen.append(element("h1", "", "Quizzy"));
  const area = element("div", "display-hub-game-area");
  const games = element("div", "display-hub-games");
  const availableGames = presentation.games
    .map((id) => gameDefinition(id, presentation.logos))
    .filter((game) => game !== null);
  games.style.setProperty("--game-count", String(availableGames.length));
  games.style.setProperty("--game-width", `${availableGames.length * 100}cqh`);
  games.style.setProperty("--game-max-width", `${availableGames.length * 24}rem`);
  availableGames.forEach((game) => {
    const card = element(
      "div",
      `display-hub-game${presentation.highlightedGame === game.id ? " highlighted" : ""}`,
    );
    card.dataset.game = game.id;
    const image = element("img");
    image.src = game.logo;
    image.alt = game.label;
    card.append(image);
    games.append(card);
  });
  area.append(games);
  screen.append(area);
  return screen;
}

function orderingScoringExample(example: Api.Example) {
  const relative = example.scoringMode === "relative";
  const screen = element("section", "display-screen display-ordering-example");
  const content = element("div", "display-ordering-example-card");
  const heading = element("header", "display-ordering-example-heading");
  heading.append(
    element("span", "display-ordering-example-kicker", "ORDER UP · WERTUNGSBEISPIEL"),
    element("h1", "", "Alter – älteste Person zuerst"),
    element(
      "p",
      "",
      relative ? "Jedes Personenpaar wird miteinander verglichen." : "Nur die exakt richtige Position zählt.",
    ),
  );

  const rows = element("div", "display-ordering-example-rows");
  const row = (label: string, values: { name: string; age: number }[], attempt = false) => {
    const section = element("section", `display-ordering-example-row${attempt ? " attempt" : " correct"}`);
    section.append(element("h2", "", label));
    const cards = element("div", "display-ordering-example-cards");
    values.forEach(({ name, age }, index) => {
      const card = element("div", "display-ordering-example-person");
      if (attempt && !relative) card.classList.add(index === 0 ? "match" : "miss");
      card.append(element("strong", "", name), element("span", "", `${age} Jahre`));
      cards.append(card);
    });
    section.append(cards);
    return section;
  };
  rows.append(
    row("Richtige Reihenfolge", [
      { name: "Anna", age: 40 },
      { name: "Ben", age: 30 },
      { name: "Clara", age: 20 },
    ]),
    row(
      "Reihenfolge des Teams",
      [
        { name: "Anna", age: 40 },
        { name: "Clara", age: 20 },
        { name: "Ben", age: 30 },
      ],
      true,
    ),
  );

  const evaluation = element("div", "display-ordering-example-evaluation");
  if (relative) {
    [
      ["Anna vor Ben", true],
      ["Anna vor Clara", true],
      ["Ben vor Clara", false],
    ].forEach(([label, correct]) => {
      evaluation.append(
        element(
          "span",
          `display-ordering-example-check ${correct ? "correct" : "wrong"}`,
          `${correct ? "✓" : "✕"} ${label}`,
        ),
      );
    });
  } else {
    evaluation.append(
      element("span", "display-ordering-example-check correct", "✓ Anna: Position 1"),
      element("span", "display-ordering-example-check wrong", "✕ Clara: Position 2"),
      element("span", "display-ordering-example-check wrong", "✕ Ben: Position 3"),
    );
  }
  const correctCount = relative ? 2 : 1;
  const total = 3;
  const result = element(
    "strong",
    "display-ordering-example-result",
    `${correctCount} von ${total} ${relative ? "Paaren" : "Positionen"} richtig  ×  ${formatInteger(example.pointsPerCorrect)}  =  ${formatInteger(correctCount * example.pointsPerCorrect)} Punkte`,
  );
  content.append(heading, rows, evaluation, result);
  screen.append(content);
  return screen;
}

function rulesExampleShell(gameId: string, kicker: string, title: string, subtitle: string) {
  const screen = element("section", `display-screen display-rules-example display-rules-example-${gameId}`);
  const card = element("div", "display-rules-example-card");
  const heading = element("header", "display-rules-example-heading");
  heading.append(
    element("span", "display-rules-example-kicker", kicker),
    element("h1", "", title),
    element("p", "", subtitle),
  );
  card.append(heading);
  screen.append(card);
  return { screen, card };
}

function jeopardyRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "jeopardy",
    "JEOPARDY · BEISPIEL",
    "Allgemeinwissen",
    "So laufen Frage, Buzzer und Wertung ab.",
  );
  const flow = element("div", "display-rules-example-flow jeopardy");
  const tile = element("section", "display-rules-example-block tile");
  tile.append(element("small", "", "Gewähltes Feld"), element("strong", "", formatInteger(example.value)));
  const question = element("section", "display-rules-example-block question");
  question.append(element("small", "", "Frage"), element("strong", "", "Wie viele Minuten hat eine Stunde?"));
  const answer = element("section", "display-rules-example-block answer");
  answer.append(element("small", "", "BUZZ · Antwort"), element("strong", "", "60 Minuten"));
  flow.append(
    tile,
    element("span", "display-rules-example-arrow", "→"),
    question,
    element("span", "display-rules-example-arrow", "→"),
    answer,
  );
  const results = element("div", "display-rules-example-results");
  results.append(
    element("strong", "correct", `Richtig: +${formatInteger(example.value)}`),
    element("strong", "wrong", `Falsch: −${formatInteger(example.value)}`),
  );
  card.append(flow, results);
  return screen;
}

function listingRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "listing",
    "LIST IT · BEISPIEL",
    "Nennt Obstsorten",
    "Doppelte und ungültige Antworten bringen keinen zusätzlichen Treffer.",
  );
  const answers = element("div", "display-rules-example-answers");
  [
    ["Apfel", "correct", "gültig"],
    ["Birne", "correct", "gültig"],
    ["Apfel", "duplicate", "doppelt"],
    ["Auto", "wrong", "ungültig"],
  ].forEach(([answer, status, label]) => {
    const item = element("div", `display-rules-example-answer ${status}`);
    item.append(element("strong", "", answer), element("span", "", label));
    answers.append(item);
  });
  const summary = element("strong", "display-rules-example-summary", "2 gültige Begriffe");
  const podium = element("div", "display-rules-example-podium");
  example.placementPoints.forEach((points, index) => {
    const place = element("div", `place-${index + 1}`);
    place.append(
      element("span", "", `${index + 1}. Platz`),
      element("strong", "", `+${formatInteger(points)}`),
    );
    podium.append(place);
  });
  card.append(answers, summary, podium);
  return screen;
}

function syncRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "sync",
    "SYNC UP · BEISPIEL",
    "Wer organisiert am ehesten einen Quizabend?",
    "Alle wählen heimlich eine Person aus dem eigenen Team.",
  );
  const votes = element("div", "display-rules-example-votes");
  ["Lea", "Noah", "Mia"].forEach((name) => {
    const vote = element("section", "display-rules-example-vote");
    vote.append(element("span", "", name), element("strong", "", "Lea"));
    votes.append(vote);
  });
  const result = element("div", "display-rules-example-sync-result");
  result.append(
    element("span", "", "3 von 3 wählen Lea"),
    element("strong", "", `Kompletter Sync: +${formatInteger(example.pointsPerSync)} Punkte`),
  );
  card.append(votes, result);
  return screen;
}

function rulesExample() {
  const example = presentation.example;
  if (example.gameId === "ordering") return orderingScoringExample(example);
  if (example.gameId === "jeopardy") return jeopardyRulesExample(example);
  if (example.gameId === "listing") return listingRulesExample(example);
  return syncRulesExample(example);
}

function audioTrackFor(command: Api.AudioCommand) {
  if (!presentation?.question || !command?.target) return null;
  return command.target === "answer"
    ? presentation.question.answerAudio
    : presentation.question.questionAudio;
}

function backgroundMusicMode() {
  if (
    !presentation ||
    !displayAudioEnabled ||
    !jeopardyAudio.paused ||
    ["standby", "victory"].includes(presentation.screen)
  )
    return "silent";
  if (
    presentation.screen === "jeopardy-question" &&
    (presentation.question?.questionAudio || presentation.question?.answerAudio)
  )
    return "silent";
  if (presentation.screen === "jeopardy-question" && !presentation.question?.answerRevealed) {
    const round = buzzer?.round;
    const hasBuzz = round?.questionId === presentation.question?.id && Boolean(round.buzzes?.length);
    return hasBuzz ? "silent" : "tension";
  }
  if (presentation.screen === "ordering" && orderingState?.round?.phase === "active") return "tension";
  if (presentation.screen === "listing" && listingState?.round?.phase === "active") return "tension";
  if (presentation.screen === "sync" && syncState?.round?.phase === "active") return "tension";
  return "ambient";
}

function syncDisplayBackgroundMusic(immediate = false) {
  syncBackgroundMusic(backgroundMusicMode(), immediate);
}

function updateAudioButton() {
  audioUnlock.hidden = false;
  audioUnlock.classList.toggle("needs-interaction", audioInteractionRequired);
  audioUnlock.textContent = displayAudioEnabled ? "🔊 Audio an" : "🔇 Audio aus";
  audioUnlock.setAttribute("aria-pressed", String(displayAudioEnabled));
  audioUnlock.title = displayAudioEnabled
    ? "Gesamtes Display-Audio ausschalten"
    : "Gesamtes Display-Audio einschalten";
}

async function executeJeopardyAudio(command: Api.AudioCommand) {
  if (command.action === "stop") {
    jeopardyAudio.pause();
    jeopardyAudio.currentTime = 0;
    pendingJeopardyAudioCommand = null;
    resumeJeopardyAudioAfterEnable = false;
    syncDisplayBackgroundMusic();
    return;
  }
  if (command.action === "pause") {
    jeopardyAudio.pause();
    pendingJeopardyAudioCommand = null;
    resumeJeopardyAudioAfterEnable = false;
    syncDisplayBackgroundMusic();
    return;
  }
  const track = audioTrackFor(command);
  if (!track) return;
  if (jeopardyAudioSource !== track.src) {
    jeopardyAudio.src = track.src;
    jeopardyAudioSource = track.src;
  }
  if (command.action === "restart") jeopardyAudio.currentTime = 0;
  if (!displayAudioEnabled) {
    pendingJeopardyAudioCommand = command;
    return;
  }
  try {
    await jeopardyAudio.play();
    pendingJeopardyAudioCommand = null;
    resumeJeopardyAudioAfterEnable = false;
    syncDisplayBackgroundMusic();
  } catch (error) {
    console.warn("Audio playback needs audience interaction:", error);
    pendingJeopardyAudioCommand = command;
    displayAudioEnabled = false;
    audioInteractionRequired = true;
    setDisplaySoundsEnabled(false);
    updateAudioButton();
  }
}

jeopardyAudio.addEventListener("error", () => {
  console.warn("Jeopardy audio could not be loaded.");
});
jeopardyAudio.addEventListener("play", () => syncDisplayBackgroundMusic(true));
jeopardyAudio.addEventListener("pause", () => syncDisplayBackgroundMusic());
jeopardyAudio.addEventListener("ended", () => syncDisplayBackgroundMusic());

function handleJeopardyAudioCommand() {
  const command = presentation?.screen === "jeopardy-question" ? presentation.question?.audioCommand : null;
  if (!command || command.id === lastJeopardyAudioCommandId) return;
  lastJeopardyAudioCommandId = command.id;
  executeJeopardyAudio(command);
}

setDisplaySoundBlockedHandler((error) => {
  console.warn("Automatic display audio was blocked:", error);
  displayAudioEnabled = false;
  audioInteractionRequired = true;
  setDisplaySoundsEnabled(false);
  updateAudioButton();
});

async function enableAudioFromInteraction() {
  if (displayAudioEnabled) return;
  await unlockDisplaySounds();
  displayAudioEnabled = true;
  audioInteractionRequired = false;
  setDisplaySoundsEnabled(true);
  updateAudioButton();
  if (pendingJeopardyAudioCommand) await executeJeopardyAudio(pendingJeopardyAudioCommand);
  else if (resumeJeopardyAudioAfterEnable) {
    try {
      await jeopardyAudio.play();
    } catch (error) {
      console.warn("Jeopardy audio could not resume:", error);
    }
    resumeJeopardyAudioAfterEnable = false;
  }
  const winnerIndex =
    presentation?.screen === "victory"
      ? (presentation.steps?.findIndex((step) => step.kind === "podium" && step.rank === 1) ?? -1)
      : -1;
  if (winnerIndex >= 0 && presentation.revealedCount <= winnerIndex) startVictoryDrumroll();
  syncDisplayBackgroundMusic();
}

function disableDisplayAudio() {
  resumeJeopardyAudioAfterEnable = !jeopardyAudio.paused;
  displayAudioEnabled = false;
  audioInteractionRequired = false;
  jeopardyAudio.pause();
  setDisplaySoundsEnabled(false);
  updateAudioButton();
}

audioUnlock.addEventListener("click", () => {
  if (displayAudioEnabled) disableDisplayAudio();
  else enableAudioFromInteraction();
});
document.addEventListener(
  "pointerdown",
  (event) => {
    if (event.target !== audioUnlock) enableAudioFromInteraction();
  },
  { once: true, capture: true },
);
document.addEventListener(
  "keydown",
  (event) => {
    if (event.target !== audioUnlock) enableAudioFromInteraction();
  },
  { once: true, capture: true },
);
updateAudioButton();

function victory() {
  const screen = element("section", "display-screen display-victory");
  const winnerIndex = presentation.steps.findIndex((step) => step.kind === "podium" && step.rank === 1);
  if (winnerIndex >= 0 && presentation.revealedCount > winnerIndex) {
    const confetti = element("div", "display-confetti");
    confetti.setAttribute("aria-hidden", "true");
    confetti.append(
      ...Array.from({ length: 100 }, (_, index) => {
        const piece = element("i", "display-confetti-piece");
        const duration = 2400 + Math.random() * 1800;
        piece.style.setProperty("--confetti-left", `${Math.random() * 100}%`);
        piece.style.setProperty("--confetti-size", `${6 + Math.random() * 8}px`);
        piece.style.setProperty("--confetti-hue", String((index * 43) % 360));
        piece.style.setProperty("--confetti-drift", `${-18 + Math.random() * 36}vw`);
        piece.style.setProperty("--confetti-delay", `${Math.random() * duration}ms`);
        piece.style.setProperty("--confetti-duration", `${duration}ms`);
        return piece;
      }),
    );
    screen.append(confetti);
  }
  screen.append(element("h1", "", "Endstand"));
  const standings = element("div", "display-standing-reveals");
  const podium = element("div", "display-podium");
  presentation.steps.forEach((step, index) => {
    if (step.kind === "standing") {
      const row = element("div", `display-standing${index < presentation.revealedCount ? " revealed" : ""}`);
      row.append(
        document.createTextNode(`Platz ${step.rank}: ${step.names} `),
        element("span", "display-standing-score", `${formatInteger(step.score)} Punkte`),
      );
      standings.append(row);
    } else {
      const place = element(
        "section",
        `display-podium-place rank-${step.rank}${index < presentation.revealedCount ? " revealed" : ""}`,
      );
      place.append(
        element("div", "display-podium-rank", String(step.rank)),
        element("div", "display-podium-names", step.names),
        element("div", "display-podium-score", `${formatInteger(step.score)} Punkte`),
      );
      podium.append(place);
    }
  });
  screen.append(standings, podium);
  return screen;
}

function scoreHistory() {
  const screen = element("section", "display-screen display-score-history");
  screen.append(createScoreHistoryChart(presentation.teams, presentation.scoreHistory));
  return screen;
}

function finalHighlights() {
  const screen = element("section", "display-screen display-final-statistics");
  screen.append(createHighlightsView(presentation.teams, presentation.scoreHistory, presentation.gameIds));
  return screen;
}

function highlightSlide() {
  const screen = element("section", "display-screen display-final-statistics");
  screen.append(
    createHighlightCardsView({
      title: presentation.screen === "team-awards" ? "Team-Awards" : "Quiz-Rekorde",
      cards: presentation.cards,
    }),
  );
  return screen;
}

function gameBreakdown() {
  const screen = element("section", "display-screen display-final-statistics");
  screen.append(createGameBreakdownView(presentation.teams, presentation.scoreHistory, presentation.gameIds));
  return screen;
}

function syncVictorySounds(
  previousPresentation: Api.Presentation | null,
  nextPresentation: Api.Presentation,
  initial = false,
) {
  if (nextPresentation?.screen !== "victory") {
    if (previousPresentation?.screen === "victory") stopVictorySounds();
    return;
  }
  const winnerIndex =
    nextPresentation.steps?.findIndex((step) => step.kind === "podium" && step.rank === 1) ?? -1;
  if (winnerIndex < 0) return;
  const winnerRevealed = nextPresentation.revealedCount > winnerIndex;
  const previousWinnerIndex =
    previousPresentation?.screen === "victory"
      ? (previousPresentation.steps?.findIndex((step) => step.kind === "podium" && step.rank === 1) ?? -1)
      : -1;
  const winnerWasRevealed =
    previousWinnerIndex >= 0 && previousPresentation!.revealedCount > previousWinnerIndex;

  if (winnerRevealed) stopVictoryDrumroll();
  else startVictoryDrumroll();
  if (!initial && previousPresentation?.screen === "victory" && !winnerWasRevealed && winnerRevealed) {
    playWinnerCheer();
  }
}

function sceneKey() {
  return displaySceneKey(presentation, { ordering: orderingState, listing: listingState, sync: syncState });
}

function renderImmediately() {
  if (!presentation) return;
  document.title = "Quizzy — Publikumsansicht";
  document.body.classList.toggle(
    "with-scoreboard",
    ["hub", "jeopardy-board", "jeopardy-question", "ordering", "listing", "sync", "rules-example"].includes(
      presentation.screen,
    ),
  );
  const renderers: Record<string, () => HTMLElement> = {
    standby,
    "team-lobby": teamLobby,
    hub,
    "rules-example": rulesExample,
    victory,
    "score-history": scoreHistory,
    "final-highlights": finalHighlights,
    "team-awards": highlightSlide,
    "quiz-records": highlightSlide,
    "game-breakdown": gameBreakdown,
  };
  root.querySelectorAll<HTMLVideoElement>(".display-standby video").forEach((video) => video.pause());
  const gameScene = scenes[presentation.screen];
  const view = gameScene
    ? gameScene(presentation, root, liveSnapshot[presentation.screen])
    : renderers[presentation.screen]();
  root.replaceChildren(view);
  if (presentation.screen === "standby") syncStandbyPlayback();
  if (document.body.classList.contains("with-scoreboard")) root.append(scoreboard(presentation.teams));
  if (presentation.joinOverlay?.joinUrl) {
    const overlay = element("aside", "display-join-overlay");
    const card = element("div", "display-join-card");
    const code = element("div", "display-join-qr");
    const qr = qrcode(0, "M");
    qr.addData(presentation.joinOverlay.joinUrl);
    qr.make();
    code.innerHTML = qr.createSvgTag({
      cellSize: 10,
      margin: 16,
      scalable: true,
      title: "QR-Code für Quizspieler",
    });
    card.append(
      element("h1", "", "Mit dem Handy teilnehmen"),
      code,
      element("p", "", presentation.joinOverlay.joinUrl),
    );
    overlay.append(card);
    root.append(overlay);
  }
  if (presentation.screen === "team-lobby") highlightedLobbyTeamIds = new Set<string>();
  updateBuzzerBanner();
  lastRenderedScreen = presentation.screen;
  lastRenderedQuestionId = presentation.screen === "jeopardy-question" ? presentation.question?.id : null;
}

function displayTile(tileId: string) {
  return (
    Array.from(root.querySelectorAll<HTMLElement>(".display-tile")).find(
      (tile) => tile.dataset.tileId === tileId,
    ) || null
  );
}

function displayGameLogo(gameId: string) {
  return (
    Array.from(root.querySelectorAll<HTMLElement>(".display-hub-game"))
      .find((card) => card.dataset.game === gameId)
      ?.querySelector<HTMLImageElement>("img") || null
  );
}

function transitionOverlay(source: HTMLElement) {
  const bounds = source.getBoundingClientRect();
  const overlay = source.cloneNode(true) as HTMLElement;
  overlay.classList.add("jeopardy-transition-overlay");
  overlay.setAttribute("aria-hidden", "true");
  Object.assign(overlay.style, {
    position: "fixed",
    top: `${bounds.top}px`,
    left: `${bounds.left}px`,
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
  });
  return { bounds, overlay };
}

function cancelJeopardyAnimation() {
  activeJeopardyAnimation?.cancel();
  activeJeopardyAnimation = null;
  document
    .querySelectorAll<HTMLElement>(".jeopardy-transition-overlay")
    .forEach((overlay) => overlay.remove());
  root.querySelectorAll<HTMLElement>(".jeopardy-transition-target").forEach((target) => {
    target.classList.remove("jeopardy-transition-target");
  });
}

function cancelGameTransition() {
  activeGameTransition?.animations.forEach((animation) => animation.cancel());
  activeGameTransition = null;
  document.querySelectorAll<HTMLElement>(".game-transition-overlay").forEach((overlay) => overlay.remove());
  root.querySelectorAll<HTMLElement>(".game-transition-target").forEach((target) => {
    target.classList.remove("game-transition-target");
    target.style.removeProperty("opacity");
  });
}

function finishGameTransition(transition: Api.Transition) {
  if (activeGameTransition !== transition) return;
  activeGameTransition = null;
  transition.animations.forEach((animation) => animation.cancel());
  transition.nodes.forEach((node) => node.remove());
  transition.target?.classList.remove("game-transition-target");
  transition.target?.style.removeProperty("opacity");
}

function runGameTransition(plan: NonNullable<ReturnType<typeof gameTransitionPlan>>) {
  cancelGameTransition();
  const opening = plan.direction === "opening";
  const sourceLogo = opening ? displayGameLogo(plan.gameId) : null;
  const sourceScreen = root.querySelector<HTMLElement>(".display-screen");
  if (!sourceScreen || (opening && !sourceLogo)) {
    renderImmediately();
    return;
  }

  const sourceScreenOverlay = transitionOverlay(sourceScreen).overlay;
  const sourceLogoOverlay = sourceLogo ? transitionOverlay(sourceLogo).overlay : null;
  renderImmediately();
  const targetScreen = root.querySelector<HTMLElement>(".display-screen");
  const targetLogo = opening ? null : displayGameLogo(plan.gameId);
  if (!targetScreen || (!opening && !targetLogo)) {
    sourceScreenOverlay.remove();
    sourceLogoOverlay?.remove();
    return;
  }

  sourceScreenOverlay.classList.add("game-transition-overlay", "game-transition-backdrop");
  if (opening) {
    const backdropLogo = Array.from(sourceScreenOverlay.querySelectorAll<HTMLElement>(".display-hub-game"))
      .find((card) => card.dataset.game === plan.gameId)
      ?.querySelector<HTMLImageElement>("img");
    if (backdropLogo) backdropLogo.style.opacity = "0";
  }
  document.body.append(sourceScreenOverlay);
  const animations = [];
  const nodes = [sourceScreenOverlay];
  targetScreen.classList.add("game-transition-target");

  if (sourceLogoOverlay) {
    sourceLogoOverlay.classList.add("game-transition-overlay", "game-transition-logo");
    document.body.append(sourceLogoOverlay);
    nodes.push(sourceLogoOverlay);
    animations.push(
      sourceLogoOverlay.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: "scale(1.09)", opacity: 1, offset: 0.46 },
          { transform: "scale(1.1)", opacity: 0 },
        ],
        { duration: GAME_TRANSITION_DURATION_MS, easing: "cubic-bezier(.22,.72,.2,1)", fill: "both" },
      ),
    );
    animations.push(
      sourceScreenOverlay.animate([{ opacity: 1 }, { opacity: 0.78, offset: 0.32 }, { opacity: 0 }], {
        duration: GAME_TRANSITION_DURATION_MS,
        easing: "ease-out",
        fill: "both",
      }),
    );
    animations.push(
      targetScreen.animate(
        [
          { opacity: 0, transform: "scale(1.015)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        { duration: GAME_TRANSITION_DURATION_MS, easing: "ease-out", fill: "both" },
      ),
    );
  } else {
    animations.push(
      targetLogo!.animate(
        [
          { transform: "scale(1.1)", opacity: 0.25 },
          { transform: "scale(1)", opacity: 1 },
        ],
        { duration: GAME_TRANSITION_DURATION_MS, easing: "cubic-bezier(.22,.72,.2,1)", fill: "both" },
      ),
    );
    animations.push(
      sourceScreenOverlay.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: GAME_TRANSITION_DURATION_MS,
        easing: "ease-out",
        fill: "both",
      }),
    );
    animations.push(
      targetScreen.animate(
        [
          { opacity: 0, transform: "scale(.99)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        { duration: GAME_TRANSITION_DURATION_MS, easing: "ease-out", fill: "both" },
      ),
    );
  }

  const transition = { animations, nodes, target: targetScreen };
  activeGameTransition = transition;
  Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))).finally(() =>
    finishGameTransition(transition),
  );
}

function runJeopardyTransition(plan: NonNullable<ReturnType<typeof jeopardyTransitionPlan>>) {
  cancelJeopardyAnimation();
  if (!plan.tileId) return renderImmediately();
  const source =
    plan.direction === "opening"
      ? displayTile(plan.tileId)
      : root.querySelector<HTMLElement>(".display-question");
  if (!source) {
    renderImmediately();
    return;
  }

  const sourceBounds = source.getBoundingClientRect();
  const overlaySource =
    plan.direction === "opening" ? root.querySelector<HTMLElement>(".display-board-screen") : source;
  const { overlay } = transitionOverlay(overlaySource ?? source);
  renderImmediately();
  const target =
    plan.direction === "opening"
      ? root.querySelector<HTMLElement>(".display-question")
      : displayTile(plan.tileId);
  if (!target) return;
  const targetBounds = target.getBoundingClientRect();

  if (plan.direction === "opening") {
    const backdrop = overlay;
    backdrop.classList.add("jeopardy-transition-backdrop");
    document.body.append(backdrop);
    target.classList.add("jeopardy-transition-target");
    const dx = sourceBounds.left - targetBounds.left;
    const dy = sourceBounds.top - targetBounds.top;
    const scaleX = sourceBounds.width / targetBounds.width;
    const scaleY = sourceBounds.height / targetBounds.height;
    activeJeopardyAnimation = target.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`, borderRadius: ".15rem" },
        { transform: "none", borderRadius: "0" },
      ],
      { duration: JEOPARDY_TRANSITION_DURATION_MS, easing: "cubic-bezier(.2,.78,.18,1)", fill: "both" },
    );
  } else {
    document.body.append(overlay);
    const dx = targetBounds.left - sourceBounds.left;
    const dy = targetBounds.top - sourceBounds.top;
    const scaleX = targetBounds.width / sourceBounds.width;
    const scaleY = targetBounds.height / sourceBounds.height;
    activeJeopardyAnimation = overlay.animate(
      [
        { transform: "none", opacity: 1, borderRadius: "0" },
        {
          transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
          opacity: 0.35,
          borderRadius: ".15rem",
        },
      ],
      { duration: JEOPARDY_TRANSITION_DURATION_MS, easing: "cubic-bezier(.2,.78,.18,1)", fill: "both" },
    );
  }

  const animation = activeJeopardyAnimation;
  animation.finished
    .catch(() => undefined)
    .finally(() => {
      if (activeJeopardyAnimation !== animation) return;
      activeJeopardyAnimation = null;
      overlay.remove();
      target.classList.remove("jeopardy-transition-target");
    });
}

function render() {
  if (!presentation) return;
  syncDisplayBackgroundMusic();
  const nextSceneKey = sceneKey();
  const shouldAnimate = lastRenderedSceneKey !== null && nextSceneKey !== lastRenderedSceneKey;
  lastRenderedSceneKey = nextSceneKey;

  if (!shouldAnimate) {
    renderImmediately();
    return;
  }

  const gamePlan = gameTransitionPlan(lastRenderedScreen, presentation.screen);
  if (gamePlan) {
    cancelJeopardyAnimation();
    activeScreenTransition?.skipTransition();
    activeScreenTransition = null;
    runGameTransition(gamePlan);
    return;
  }

  const jeopardyPlan = jeopardyTransitionPlan(lastRenderedScreen, lastRenderedQuestionId, presentation);
  if (jeopardyPlan) {
    cancelGameTransition();
    activeScreenTransition?.skipTransition();
    activeScreenTransition = null;
    runJeopardyTransition(jeopardyPlan);
    return;
  }

  if (typeof document.startViewTransition === "function") {
    cancelGameTransition();
    cancelJeopardyAnimation();
    activeScreenTransition?.skipTransition();
    const transition = document.startViewTransition(renderImmediately);
    activeScreenTransition = transition;
    transition.finished.finally(() => {
      if (activeScreenTransition === transition) {
        activeScreenTransition = null;
      }
    });
    return;
  }

  cancelGameTransition();
  cancelJeopardyAnimation();
  renderImmediately();
  clearTimeout(fallbackTransitionTimer);
  root
    .querySelectorAll<HTMLElement>(":scope > *")
    .forEach((node) => node.classList.add("display-transition-enter"));
  fallbackTransitionTimer = window.setTimeout(() => {
    root
      .querySelectorAll<HTMLElement>(".display-transition-enter")
      .forEach((node) => node.classList.remove("display-transition-enter"));
  }, SCREEN_TRANSITION_DURATION_MS);
}

function scoreChanges(nextPresentation: Api.Presentation) {
  return calculateScoreChanges(presentation, nextPresentation);
}

function manualScoreAnimationPlan(nextPresentation: Api.Presentation) {
  const awards = manualScoreChanges(presentation, nextPresentation);
  return awards.length ? { awards, origins: [] } : null;
}

function orderingAnimationPlan(nextPresentation: Api.Presentation) {
  const round = orderingState?.round;
  if (
    !presentation ||
    presentation.screen !== "ordering" ||
    nextPresentation.screen !== "ordering" ||
    !round ||
    animatedOrderingRounds.has(round.id) ||
    round.phase !== "distributed" ||
    round.revealed?.length !== round.shuffledItems?.length
  )
    return null;
  const awards = scoreChanges(nextPresentation);
  if (
    !awards.some(({ points }) => points > 0) ||
    awards.some(({ points, teamIndex }) => points !== (round.roundPoints?.[teamIndex] || 0))
  )
    return null;
  const origins = awards.map(
    ({ teamIndex }) =>
      root
        .querySelector(`.display-ordering-column[data-team-index="${teamIndex}"] h2 strong`)
        ?.getBoundingClientRect() || null,
  );
  animatedOrderingRounds.add(round.id);
  return { awards: awards.filter(({ points }) => points > 0), origins };
}

function listingAnimationPlan(nextPresentation: Api.Presentation) {
  const round = listingState?.round;
  if (
    !presentation ||
    presentation.screen !== "listing" ||
    nextPresentation.screen !== "listing" ||
    !round ||
    animatedListingRounds.has(round.id) ||
    !["results", "distributed"].includes(round.phase) ||
    !Array.isArray(round.results)
  )
    return null;
  const expectedPoints = new Map(round.results.map(({ teamIndex, points }) => [teamIndex, points]));
  const awards = scoreChanges(nextPresentation);
  if (
    !awards.some(({ points }) => points > 0) ||
    awards.some(({ points, teamIndex }) => points !== (expectedPoints.get(teamIndex) || 0))
  )
    return null;
  const origins = awards.map(
    ({ teamIndex }) =>
      root
        .querySelector(`.display-listing-result-row[data-team-index="${teamIndex}"] .display-listing-points`)
        ?.getBoundingClientRect() || null,
  );
  animatedListingRounds.add(round.id);
  return { awards: awards.filter(({ points }) => points > 0), origins };
}

function syncAnimationPlan(nextPresentation: Api.Presentation) {
  const round = syncState?.round;
  if (
    !presentation ||
    presentation.screen !== "sync" ||
    nextPresentation.screen !== "sync" ||
    !round ||
    animatedSyncRounds.has(round.id) ||
    !["results", "distributed"].includes(round.phase) ||
    !Array.isArray(round.results)
  )
    return null;
  const resultBySyncTeam = new Map(round.results.map((result) => [result.syncTeamId, result]));
  const expectedPoints = new Map<number, number>();
  syncState.syncTeams.forEach((team) =>
    team.quizTeamIndices.forEach((teamIndex) => {
      expectedPoints.set(teamIndex, resultBySyncTeam.get(team.id)?.points || 0);
    }),
  );
  const awards = scoreChanges(nextPresentation);
  if (
    !awards.some(({ points }) => points > 0) ||
    awards.some(({ points, teamIndex }) => points !== (expectedPoints.get(teamIndex) || 0))
  )
    return null;
  const origins = awards.map(({ teamIndex }) => {
    const syncTeam = syncState.syncTeams.find((team) => team.quizTeamIndices.includes(teamIndex));
    return (
      root
        .querySelector(`.sync-result-team[data-sync-team-id="${syncTeam?.id}"] .sync-result-points`)
        ?.getBoundingClientRect() || null
    );
  });
  animatedSyncRounds.add(round.id);
  return { awards: awards.filter(({ points }) => points > 0), origins };
}

function jeopardyAnimationPlan(nextPresentation: Api.Presentation) {
  if (
    !presentation ||
    presentation.screen !== "jeopardy-question" ||
    nextPresentation.screen !== "jeopardy-question" ||
    presentation.question?.id !== nextPresentation.question?.id
  )
    return null;
  const awards = scoreChanges(nextPresentation).filter(({ points }) => points !== 0);
  if (!awards.length) return null;
  const origin = root.querySelector<HTMLElement>(".display-question-value")?.getBoundingClientRect() || null;
  return { awards, origins: nextPresentation.teams.map(() => origin) };
}

function audienceAnimationPlan(nextPresentation: Api.Presentation) {
  return (
    manualScoreAnimationPlan(nextPresentation) ||
    jeopardyAnimationPlan(nextPresentation) ||
    orderingAnimationPlan(nextPresentation) ||
    listingAnimationPlan(nextPresentation) ||
    syncAnimationPlan(nextPresentation)
  );
}

async function drainPresentationQueue() {
  if (displayScoreAnimationActive) return;
  displayScoreAnimationActive = true;
  try {
    while (presentationQueue.length) {
      const nextPresentation = presentationQueue.shift()!;
      if (
        presentation?.serverSessionId === nextPresentation.serverSessionId &&
        presentation?.version !== undefined &&
        nextPresentation.version <= presentation.version
      )
        continue;
      const plan = audienceAnimationPlan(nextPresentation);
      const previousPresentation = presentation;
      presentation = nextPresentation;
      setDisplaySoundSettings(presentation.audioSettings);
      syncVictorySounds(previousPresentation, nextPresentation, previousPresentation === null);
      handleJeopardyAudioCommand();
      render();
      if (plan) {
        await animateScoreDistribution({ root, ...plan });
        render();
      }
    }
  } finally {
    displayScoreAnimationActive = false;
  }
}

function receivePresentation(nextPresentation: Api.Presentation) {
  const latest = presentationQueue.at(-1) ?? presentation;
  if (
    latest?.serverSessionId === nextPresentation.serverSessionId &&
    latest?.version !== undefined &&
    nextPresentation.version <= latest.version
  )
    return false;
  if (latest?.serverSessionId && latest.serverSessionId !== nextPresentation.serverSessionId) {
    presentationQueue.length = 0;
  }
  presentationQueue.push(nextPresentation);
  drainPresentationQueue().catch((error) => {
    console.error(error);
    presentation = nextPresentation;
    render();
  });
  return true;
}

function receiveBuzzerState(nextBuzzer: Api.Buzzer, initial = false) {
  const previousRound = buzzer?.round;
  const nextRound = nextBuzzer?.round;
  const sameRound = previousRound?.questionId && previousRound.questionId === nextRound?.questionId;
  const previousBuzzCount = sameRound ? previousRound.buzzes?.length || 0 : 0;
  const nextBuzzCount = nextRound?.buzzes?.length || 0;
  buzzer = nextBuzzer;
  const firstBuzz = !initial && buzzerInitialized && previousBuzzCount === 0 && nextBuzzCount > 0;
  syncDisplayBackgroundMusic(firstBuzz);
  if (firstBuzz) playBuzzerSound();
  buzzerInitialized = true;
  updateBuzzerBanner();
}

function updateBuzzerBanner() {
  const order = root.querySelector<HTMLElement>(".display-buzz-order");
  const list = order?.querySelector<HTMLElement>(".display-buzz-list");
  const round = buzzer?.round;
  if (
    !order ||
    !list ||
    !presentation?.question ||
    round?.questionId !== presentation.question.id ||
    !round.buzzes.length
  ) {
    if (order) {
      order.hidden = true;
      scheduleTextFit(root.querySelector<HTMLElement>(".display-question-content"));
    }
    return;
  }
  const activePosition = round.buzzes.findIndex((entry) => entry.teamIndex === round.activeTeamIndex);
  list.style.setProperty("--team-count", String(Math.max(1, presentation.teams.length)));
  list.replaceChildren(
    ...round.buzzes.map((entry, index) => {
      const item = element("li", "", entry.teamName);
      item.classList.toggle("active", index === activePosition);
      item.classList.toggle("answered", activePosition === -1 ? true : index < activePosition);
      return item;
    }),
  );
  order.hidden = false;
  scheduleTextFit(root.querySelector<HTMLElement>(".display-question-content"));
}

window.addEventListener("resize", () => {
  scheduleTextFit(root.querySelector<HTMLElement>(".display-question-content"));
  root.querySelectorAll<HTMLElement>(".display-ordering-cell").forEach((cell) => {
    scheduleTextFit(cell, ".display-ordering-cell-text", { maxHeightRatio: 0.28 });
  });
});

function setDisplayConnection(connected: boolean) {
  connection.textContent = connected ? "Verbunden" : "Verbindung zur Spielleitung wird wiederhergestellt…";
  connection.classList.toggle("connected", connected);
}

function channelVersion(value: unknown) {
  return value && typeof value === "object" && "version" in value ? value.version : undefined;
}

const liveConnection = connectDisplaySession({
  onConnectionChange: setDisplayConnection,
  onSnapshot: (snapshot) => {
    const key = presentation?.screen === "team-lobby" ? "teamLobby" : presentation?.screen;
    const gameStateChanged = key && channelVersion(liveSnapshot[key]) !== channelVersion(snapshot[key]);
    liveSnapshot = snapshot;
    receiveTeamLobbyState(snapshot.teamLobby);
    orderingState = snapshot.ordering;
    listingState = snapshot.listing;
    syncState = snapshot.sync;
    receiveBuzzerState(snapshot.buzzer, !buzzerInitialized);
    const presentationQueued = receivePresentation(snapshot.presentation);
    if (!presentationQueued && gameStateChanged && !displayScoreAnimationActive) render();
  },
});

window.setInterval(() => {
  for (const timer of root.querySelectorAll<HTMLElement>("[data-deadline]")) {
    const seconds = Math.ceil((Number(timer.dataset.deadline) - Date.now()) / 1000);
    timer.textContent = String(Math.max(0, seconds));
  }
}, 200);

window.addEventListener("resize", () => {
  const board = root.querySelector<HTMLElement>(".display-board");
  if (board && presentation?.board)
    fitBoard(board, presentation.board.categories.length, presentation.board.values.length);
});
window.addEventListener("pagehide", () => liveConnection.close());
