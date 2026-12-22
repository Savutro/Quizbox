import { scheduleTextFit } from "./fit-text";
import { tr } from "./i18n.js";
import { setCountdown } from "./components/timer";
import type { Team } from "./host/types";
import type * as Api from "./contracts";
import { transitionOverlay } from "./display/dom";
import { displayModule } from "./display/modules";
import { animateScoreDistribution } from "./display-score-animation.js";
import { applyTeamColor } from "./team-colors.js";
import { chooserLogo, gameDefinition } from "./game-catalog.js";
import qrcode from "./vendor/qrcode.js";
import { formatInteger } from "./format-number.js";
import { createScoreHistoryChart } from "./score-history-chart.js";
import { element, retryingLogo } from "./display/dom.js";
import { connectDisplaySession } from "./display/live-session.js";
import {
  gameTransitionPlan,
  manualScoreChanges,
  scoreChanges as calculateScoreChanges,
} from "./display/scene.js";
import {
  gameMusic,
  playCue,
  rampAudio,
  playWinnerFanfare,
  setDisplaySoundBlockedHandler,
  setDisplaySoundSettings,
  setDisplaySoundsEnabled,
  startVictoryDrumroll,
  stopVictoryDrumroll,
  stopVictorySounds,
  syncBackgroundMusic,
  unlockDisplaySounds,
} from "./display-sounds.js";
import { renderExample } from "./display/examples";

let liveSnapshot: import("./live-client").DisplaySnapshot;

const root = document.querySelector<HTMLElement>("#display-root")!;
const connection = document.querySelector<HTMLElement>("#display-connection")!;
const audioUnlock = document.querySelector<HTMLButtonElement>("#display-audio-unlock")!;
const sceneAudio = new Audio();
const CLIP_VOLUME = 0.6;
sceneAudio.volume = CLIP_VOLUME;
let sceneGeneration = 0;
let sceneRequested = false;
let sceneAudioSource: string | null = null;
let lastSceneAudioCommandId: string | null = null;
let pendingSceneAudioCommand: Api.AudioCommand | null = null;
let displayAudioEnabled = true;
let audioInteractionRequired = false;
let resumeSceneAudioAfterEnable = false;
let presentation: Api.Presentation;
let teamLobbyState: Api.Lobby;
let highlightedLobbyTeamIds = new Set<string>();
let displayScoreAnimationActive = false;
const SCREEN_TRANSITION_DURATION_MS = 320;
const GAME_TRANSITION_DURATION_MS = 450;
let lastRenderedSceneKey: string | null = null;
let lastRendered: Api.Presentation | null = null;
function cancelModuleTransition() {
  if (lastRendered) displayModule(lastRendered.screen)?.module.cancelTransition?.(root);
}
let activeScreenTransition: ViewTransition | null = null;
let activeGameTransition: Api.Transition | null = null;
let fallbackTransitionTimer: number;
const presentationQueue: Api.Presentation[] = [];
const logoImage = retryingLogo;

function scoreboard(teams: Team[]) {
  const board = element("aside", "display-scoreboard");
  board.setAttribute("aria-label", tr("Punktestände der Teams"));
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
  const content = element("div", "display-standby-content");
  const stage = element("div", "display-standby-logo-stage");
  if (presentation.logos.introVideo) {
    stage.append(standbyVideo("display-standby-logo-video", presentation.logos.introVideo));
  }
  stage.append(logoImage("display-standby-logo", presentation.logos.main));
  content.append(stage);
  screen.append(content);
  return screen;
}

function teamLobby() {
  const screen = element("section", "display-screen display-team-lobby");
  const heading = element("header", "display-team-lobby-heading");
  heading.append(
    element("h1", "", tr("Teams erstellen und beitreten")),
    element(
      "p",
      "",
      tr("{1} von {2} Teams", teamLobbyState?.teams?.length || 0, teamLobbyState?.maxTeams || 12),
    ),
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
    title: tr("QR-Code für Quizspieler"),
  });
  join.append(element("h2", "", tr("QR-Code scannen")), code, element("p", "", presentation.joinUrl));
  const roster = element("main", "display-team-lobby-roster");
  if (teamLobbyState?.teams?.length) {
    teamLobbyState.teams.forEach((team, index) => {
      const card = element("section", "display-team-lobby-team");
      applyTeamColor(card, team.color, index);
      card.classList.toggle("fresh-activity", highlightedLobbyTeamIds.has(team.id));
      card.append(
        element("strong", "", team.name),
        element("span", "", `${team.memberCount} ${team.memberCount === 1 ? tr("Handy") : tr("Handys")}`),
      );
      roster.append(card);
    });
  } else {
    roster.append(element("p", "display-team-lobby-empty", tr("Noch keine Teams vorhanden")));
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
  const heading = element("h1", "");
  const logo = logoImage("display-wordmark", presentation.logos.main);
  logo.alt = "Quizbox";
  heading.append(logo);
  screen.append(heading);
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
    card.append(chooserLogo(game));
    games.append(card);
  });
  area.append(games);
  screen.append(area);
  return screen;
}

function rulesExample() {
  return renderExample(presentation.example);
}
function backgroundMusicMode() {
  if (
    !presentation ||
    !displayAudioEnabled ||
    sceneRequested ||
    !sceneAudio.paused ||
    presentation.screen === "victory"
  )
    return "silent";
  if (presentation.screen === "team-lobby" || presentation.screen === "score-history") return "lobby";
  const game = displayModule(presentation.screen);
  const override = game?.module.music?.({ presentation, snapshot: liveSnapshot });
  if (override) return override;
  const id = game?.id ?? (presentation.screen === "rules-example" ? presentation.example?.gameId : null);
  return id ? gameMusic(id) : "selection";
}

function roundPhase(snapshot: typeof liveSnapshot, screen: string) {
  const channel = displayModule(screen)?.module.channel ?? screen;
  return (snapshot[channel] as { round?: { phase?: string } } | undefined)?.round?.phase;
}

function syncCues(previous: typeof liveSnapshot | undefined, next: typeof liveSnapshot) {
  if (
    !previous ||
    !sceneAudio.paused ||
    previous.presentation.serverSessionId !== next.presentation.serverSessionId
  )
    return;
  const before = previous.presentation;
  const after = next.presentation;
  if (before.screen !== after.screen) {
    if (before.screen === "hub" && displayModule(after.screen)) playCue("select");
    return;
  }
  if (after.screen === "team-lobby" && highlightedLobbyTeamIds.size) playCue("join");
  if (
    after.screen === "victory" &&
    after.revealedCount > before.revealedCount &&
    after.steps[after.revealedCount - 1]?.rank !== 1
  )
    playCue("place");
  if (
    after.screen === "jeopardy-question" &&
    after.question?.answerRevealed &&
    !before.question?.answerRevealed &&
    !after.question.answerAudio
  )
    playCue("reveal");
  const from = roundPhase(previous, before.screen);
  const to = roundPhase(next, after.screen);
  const timed = ["active", "writing", "voting", "auction"];
  if (from !== to && to && timed.includes(to)) playCue("start");
  else if (from && timed.includes(from) && to && from !== to) playCue("lock");
  else if (
    after.screen === "riskit" &&
    to === "auction" &&
    (next.riskit.round?.bids?.length ?? 0) > (previous.riskit.round?.bids?.length ?? 0)
  )
    playCue("place");
  else if ((after.screen === "riskit" || after.screen === "bluff") && to === "results" && from !== to)
    playCue("reveal");
}

function syncDisplayBackgroundMusic(immediate = false) {
  return syncBackgroundMusic(backgroundMusicMode(), immediate);
}

function updateAudioButton() {
  audioUnlock.hidden = false;
  audioUnlock.classList.toggle("needs-interaction", audioInteractionRequired);
  audioUnlock.textContent = audioInteractionRequired
    ? tr("🔊 Ton aktivieren")
    : displayAudioEnabled
      ? tr("🔊 Audio an")
      : tr("🔇 Audio aus");
  audioUnlock.setAttribute("aria-pressed", String(displayAudioEnabled));
  audioUnlock.title = displayAudioEnabled
    ? tr("Gesamtes Display-Audio ausschalten")
    : tr("Gesamtes Display-Audio einschalten");
}

async function executeSceneAudio(command: Api.AudioCommand | null) {
  const generation = ++sceneGeneration;
  const current = () => generation === sceneGeneration;
  const stopping = !command || command.action === "stop" || command.action === "pause";
  pendingSceneAudioCommand = null;
  resumeSceneAudioAfterEnable = false;
  if (!sceneAudio.paused) {
    const volume = sceneAudio.volume;
    await rampAudio(95, current, (t) => {
      sceneAudio.volume = volume * (1 - t);
    });
    if (!current()) return;
    sceneAudio.pause();
  }
  sceneAudio.volume = CLIP_VOLUME;
  sceneRequested = false;
  if (stopping) {
    if (command?.action !== "pause") sceneAudio.currentTime = 0;
    syncDisplayBackgroundMusic();
    return;
  }
  const request = displayModule(presentation.screen)?.module.audio?.(presentation);
  const track = request?.command.id === command.id ? request.track : null;
  if (!track) {
    syncDisplayBackgroundMusic();
    return;
  }
  if (sceneAudioSource !== track.src) {
    sceneAudio.src = track.src;
    sceneAudioSource = track.src;
  }
  if (command.action === "restart") sceneAudio.currentTime = 0;
  pendingSceneAudioCommand = command;
  if (!displayAudioEnabled) return;
  // Preload the clue during the fade. Play it at full level from its first sample.
  sceneRequested = true;
  await syncDisplayBackgroundMusic();
  if (!current() || !displayAudioEnabled) return;
  try {
    await sceneAudio.play();
    if (current()) pendingSceneAudioCommand = null;
  } catch (error) {
    if (!current()) return;
    sceneRequested = false;
    if (error instanceof Error && error.name === "NotAllowedError") requireAudioInteraction();
    else {
      pendingSceneAudioCommand = null;
      console.warn("Could not play quiz audio", error);
      syncDisplayBackgroundMusic();
    }
  }
}

function finishClip() {
  sceneRequested = false;
  syncDisplayBackgroundMusic();
}
sceneAudio.addEventListener("ended", finishClip);
sceneAudio.addEventListener("error", finishClip);

function handleSceneAudioCommand() {
  const command = displayModule(presentation.screen)?.module.audio?.(presentation)?.command ?? null;
  const id = command?.id ?? null;
  if (id === lastSceneAudioCommandId) return;
  lastSceneAudioCommandId = id;
  void executeSceneAudio(command);
}

function requireAudioInteraction() {
  displayAudioEnabled = false;
  audioInteractionRequired = true;
  setDisplaySoundsEnabled(false);
  updateAudioButton();
}
setDisplaySoundBlockedHandler(requireAudioInteraction);
setDisplaySoundsEnabled(true);

async function enableAudioFromInteraction() {
  if (displayAudioEnabled) return;
  await unlockDisplaySounds();
  displayAudioEnabled = true;
  audioInteractionRequired = false;
  setDisplaySoundsEnabled(true);
  updateAudioButton();
  if (pendingSceneAudioCommand) await executeSceneAudio(pendingSceneAudioCommand);
  else if (resumeSceneAudioAfterEnable) {
    try {
      await sceneAudio.play();
    } catch (error) {
      console.warn("Scene audio could not resume:", error);
    }
    resumeSceneAudioAfterEnable = false;
  }
  const winnerIndex =
    presentation?.screen === "victory"
      ? (presentation.steps?.findIndex((step) => step.kind === "podium" && step.rank === 1) ?? -1)
      : -1;
  if (winnerIndex >= 0 && presentation.revealedCount <= winnerIndex) startVictoryDrumroll();
  syncDisplayBackgroundMusic();
}

function disableDisplayAudio() {
  ++sceneGeneration;
  sceneRequested = false;
  resumeSceneAudioAfterEnable = !sceneAudio.paused;
  displayAudioEnabled = false;
  audioInteractionRequired = false;
  sceneAudio.pause();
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
    if (audioInteractionRequired && event.target !== audioUnlock) enableAudioFromInteraction();
  },
  { once: true, capture: true },
);
document.addEventListener(
  "keydown",
  (event) => {
    if (audioInteractionRequired && event.target !== audioUnlock) enableAudioFromInteraction();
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
  screen.append(element("h1", "", tr("Endstand")));
  const standings = element("div", "display-standing-reveals");
  const podium = element("div", "display-podium");
  presentation.steps.forEach((step, index) => {
    if (step.kind === "standing") {
      const row = element("div", `display-standing${index < presentation.revealedCount ? " revealed" : ""}`);
      row.append(
        document.createTextNode(tr("Platz {1}: {2} ", step.rank, step.names)),
        element("span", "display-standing-score", tr("{1} Punkte", formatInteger(step.score))),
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
        element("div", "display-podium-score", tr("{1} Punkte", formatInteger(step.score))),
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
    playWinnerFanfare();
  }
}

function sceneKey() {
  if (!presentation) return null;
  if (presentation.screen === "rules-example") return "rules-example:" + presentation.example?.gameId;
  return (
    displayModule(presentation.screen)?.module.sceneKey?.({ presentation, snapshot: liveSnapshot }) ??
    presentation.screen
  );
}

// Jeopardy media and Order Up result cells have their own fitting rules.
function fitModuleScene(view: Element | null) {
  if (!view?.matches(".module-surface")) return;
  scheduleTextFit(
    view,
    [
      ".table-head h2",
      ".table-stage h3",
      ".table-stage p",
      ".table-stage .table-tile",
      ".display-listing-prompt",
      ".display-ordering-prompt",
      ".sync-prompt-panel h2",
      ".sync-result-prompt",
      ".display-listing-question-preview p",
      ".display-ordering-question-preview p",
      ".question-picker > *",
    ].join(","),
  );
}

function renderImmediately() {
  if (!presentation) return;
  document.body.classList.toggle(
    "with-scoreboard",
    !!displayModule(presentation.screen) || ["hub", "rules-example"].includes(presentation.screen),
  );
  const renderers: Record<string, () => HTMLElement> = {
    standby,
    "team-lobby": teamLobby,
    hub,
    "rules-example": rulesExample,
    victory,
    "score-history": scoreHistory,
  };
  root.querySelectorAll<HTMLVideoElement>(".display-standby video").forEach((video) => video.pause());
  const module = displayModule(presentation.screen)?.module;
  const gameScene = module?.scenes[presentation.screen];
  const view = gameScene
    ? gameScene(presentation, root, liveSnapshot[module?.channel ?? presentation.screen])
    : (renderers[presentation.screen] ?? standby)();
  root.replaceChildren(view);
  fitModuleScene(view);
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
      title: tr("QR-Code für Quizspieler"),
    });
    card.append(
      element("h1", "", tr("Mit dem Handy teilnehmen")),
      code,
      element("p", "", presentation.joinOverlay.joinUrl),
    );
    overlay.append(card);
    root.append(overlay);
  }
  if (presentation.screen === "team-lobby") highlightedLobbyTeamIds = new Set<string>();
  module?.update?.(root, { presentation, snapshot: liveSnapshot });
  lastRendered = presentation;
}

function displayGameLogo(gameId: string) {
  return (
    Array.from(root.querySelectorAll<HTMLElement>(".display-hub-game"))
      .find((card) => card.dataset.game === gameId)
      ?.querySelector<HTMLImageElement>("img") || null
  );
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

function render() {
  if (!presentation) return;
  syncDisplayBackgroundMusic();
  const nextSceneKey = sceneKey();
  const shouldAnimate = lastRenderedSceneKey !== null && nextSceneKey !== lastRenderedSceneKey;
  lastRenderedSceneKey = nextSceneKey;

  if (!shouldAnimate || standbyMotion.matches) {
    renderImmediately();
    return;
  }

  const gamePlan = gameTransitionPlan(lastRendered?.screen ?? null, presentation.screen);
  if (gamePlan) {
    cancelModuleTransition();
    activeScreenTransition?.skipTransition();
    activeScreenTransition = null;
    runGameTransition(gamePlan);
    return;
  }

  const transition = displayModule(presentation.screen)?.module.transition?.(
    lastRendered,
    presentation,
    root,
    renderImmediately,
  );
  if (transition) {
    cancelGameTransition();
    activeScreenTransition?.skipTransition();
    activeScreenTransition = null;
    transition();
    return;
  }

  if (typeof document.startViewTransition === "function") {
    cancelGameTransition();
    cancelModuleTransition();
    activeScreenTransition?.skipTransition();
    const transition = document.startViewTransition(renderImmediately);
    activeScreenTransition = transition;
    // A newer scene can skip this transition before its first frame.
    transition.ready.catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
    });
    transition.finished.finally(() => {
      if (activeScreenTransition === transition) {
        activeScreenTransition = null;
      }
    });
    return;
  }

  cancelGameTransition();
  cancelModuleTransition();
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

function audienceAnimationPlan(nextPresentation: Api.Presentation) {
  if (!presentation) return null;
  const manual = manualScoreChanges(presentation, nextPresentation);
  if (manual.length) return { awards: manual, origins: [] };
  return (
    displayModule(nextPresentation.screen)?.module.animation?.({
      root,
      presentation,
      nextPresentation,
      snapshot: liveSnapshot,
      awards: calculateScoreChanges(presentation, nextPresentation),
    }) ?? null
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
      handleSceneAudioCommand();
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

function setDisplayConnection(connected: boolean) {
  connection.textContent = connected
    ? tr("Verbunden")
    : tr("Verbindung zur Spielleitung wird wiederhergestellt…");
  connection.classList.toggle("connected", connected);
}

function channelVersion(value: unknown) {
  return value && typeof value === "object" && "version" in value ? value.version : undefined;
}

const liveConnection = connectDisplaySession({
  onConnectionChange: setDisplayConnection,
  onSnapshot: (snapshot) => {
    const key = presentation?.screen === "team-lobby" ? "teamLobby" : presentation?.screen;
    const gameStateChanged =
      key &&
      (channelVersion(liveSnapshot?.[key]) !== channelVersion(snapshot[key]) ||
        liveSnapshot?.presenceRevision !== snapshot.presenceRevision);
    const module = presentation && displayModule(presentation.screen)?.module;
    const immediate = module?.receive?.(liveSnapshot, snapshot);
    receiveTeamLobbyState(snapshot.teamLobby);
    syncCues(liveSnapshot, snapshot);
    liveSnapshot = snapshot;
    if (module?.update) module.update(root, { presentation, snapshot });
    syncDisplayBackgroundMusic(immediate);
    const presentationQueued = receivePresentation(snapshot.presentation);
    if (!presentationQueued && gameStateChanged && !displayScoreAnimationActive) render();
  },
});

window.setInterval(() => {
  for (const timer of root.querySelectorAll<HTMLElement>("[data-deadline]")) {
    const seconds = Math.ceil((Number(timer.dataset.deadline) - Date.now()) / 1000);
    setCountdown(timer, String(Math.max(0, seconds)));
  }
}, 200);

window.addEventListener("resize", () => {
  fitModuleScene(root.querySelector(".display-screen"));
  if (presentation) displayModule(presentation.screen)?.module.resize?.(root, presentation);
});
window.addEventListener("pagehide", () => liveConnection.close());
