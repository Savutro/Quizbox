import { tr, localizeTemplate } from "./i18n.js";
import { word } from "./games/words";
import { latestHostSnapshot, subscribeHostState } from "./host/live-state.js";
import type { Route } from "./host/types";
import {
  clearConfig,
  forgetGameRules,
  state,
  loadApplicationData,
  loadQuizLibrary,
  resumeRuntime,
  saveState,
  setScoreHistoryGame,
  hasShownGameRules,
  markGameRulesShown,
} from "./store.js";
import { initializeScoreboard, renderScoreboard, setScoreboard, setScoreTarget } from "./scoreboard.js";
import { initializeHostControls } from "./host-controls.js";
import * as setup from "./views/setup.js";
import * as master from "./views/master.js";
import * as start from "./views/start.js";
import * as hub from "./views/hub.js";
import * as victory from "./views/victory.js";
import { gameDefinition, hasConfiguredGame } from "./game-catalog.js";
import { setActiveInstanceName } from "./slot-api.js";
import { buildGameRules, renderGameRules } from "./game-rules.js";
import { createHostRoutes } from "./host/routes.js";
import { loadTemplate } from "./host/templates.js";
import { publishManualScoreAdjustment, publishRulesExample } from "./presentation-host.js";

const app = document.querySelector<HTMLElement>("#app")!;
const scoreboardElement = document.querySelector<HTMLElement>("#scoreboard")!;
const hostControls = document.querySelector<HTMLElement>("#host-controls")!;
initializeScoreboard(scoreboardElement);
initializeHostControls({ navigate, requestEndGame });
window.addEventListener("quiz-score-changed", (event) => {
  if (!(event instanceof CustomEvent) || event.detail?.source !== "manual") return;
  publishManualScoreAdjustment(event.detail).catch((error) => {
    console.error("Could not show the manual score adjustment on the audience display:", error);
  });
});

const routes: Record<string, Route> = createHostRoutes({
  setup,
  master,
  start,
  hub,
  victory,
  games: Object.fromEntries(
    Object.entries(import.meta.glob<Route["controller"]>("./games/*/host.ts", { eager: true })).map(
      ([path, view]) => [path.split("/")[2], view],
    ),
  ),
});
let cleanup: (() => void) | undefined;
let navigationId = 0;

function routeLocation() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const name = parts[0] || "intro";
  return { name, canonical: Boolean(parts[0]) && name !== "start" };
}

function routeName() {
  const requested = routeLocation().name;
  if (requested === "intro") return "start";
  return requested;
}

export function navigate(name: string) {
  const visibleName = name === "start" ? "intro" : name;
  const hasRouteAccess = Boolean(state.library?.activeInstanceName) || visibleName === "master";
  const hash = hasRouteAccess ? `#/${visibleName}` : "#/master";
  if (location.hash === hash) renderRoute();
  else location.hash = hash;
}

function requestEndGame() {
  const auction = latestHostSnapshot()?.riskit;
  if (auction?.balances && !auction.cashed) {
    window.alert(word("pendingBank"));
    if (routeName() !== "riskit") navigate("riskit");
    return;
  }
  if (window.confirm(tr("Spiel wirklich beenden und den Endstand anzeigen?"))) navigate("victory");
}

function renderError(error: unknown) {
  setScoreboard("hidden");
  hostControls.hidden = true;
  app.innerHTML = `<section class="status-screen"><div class="panel"><h1>Quizfehler</h1><p class="error-message"></p></div></section>`;
  localizeTemplate(app);
  app.querySelector(".error-message")!.textContent = String(error);
}

async function showGameRules(gameId: string, automatic = false) {
  ++navigationId;
  if (cleanup) {
    cleanup();
    cleanup = undefined;
  }
  setScoreboard("hidden");
  const model = buildGameRules(gameId, state.config);
  app.replaceChildren(
    renderGameRules(model, {
      actionLabel: automatic ? tr("Spiel starten") : tr("Zurück zum Spiel"),
      onBack: () => navigate("hub"),
      onShowExample: () => publishRulesExample(model.graphic),
      onAction: async (trigger: HTMLButtonElement) => {
        trigger.disabled = true;
        const wasShown = hasShownGameRules(gameId);
        try {
          if (automatic && !wasShown) {
            markGameRulesShown(gameId);
            await saveState();
          }
          await renderRoute();
        } catch (error) {
          if (automatic && !wasShown) forgetGameRules(gameId);
          window.alert(tr("Die Spielregeln konnten nicht bestätigt werden: {1}", String(error)));
          trigger.disabled = false;
        }
      },
    }),
  );
}

async function renderRoute() {
  const thisNavigation = ++navigationId;
  const name = routeName();
  const route = routes[name];
  if (route?.requiresConfig !== false && !state.config) {
    navigate("master");
    return;
  }
  if (!route || (route.requiresGame && !state.gameStarted)) {
    navigate(state.gameStarted ? "hub" : "setup");
    return;
  }
  if (route.gameId && !hasConfiguredGame(state.config, route.gameId)) {
    navigate("hub");
    return;
  }
  try {
    if (cleanup) {
      cleanup();
      cleanup = undefined;
    }
    setScoreTarget(null);
    if (route.gameId && setScoreHistoryGame(route.gameId)) {
      saveState().catch(() => undefined);
    }
    setScoreboard(route.scoreboard);
    document.body.classList.toggle("app-active", !["setup", "master"].includes(name));
    document.body.dataset.route = name;
    hostControls.hidden = route.hostControls === "hidden";
    hostControls.classList.toggle("audio-only", route.hostControls === "audio");
    hostControls.classList.toggle("on-victory", name === "victory");
    if (route.gameId && !hasShownGameRules(route.gameId)) {
      await showGameRules(route.gameId, true);
      return;
    }
    const template = await loadTemplate(route.template);
    if (thisNavigation !== navigationId) return;
    app.innerHTML = template;
    localizeTemplate(app);
    const result = await route.controller.mount(app, {
      navigate,
      showRules: () => showGameRules(route.gameId!, false),
    });
    if (thisNavigation !== navigationId) {
      if (typeof result === "function") result();
      return;
    }
    cleanup = typeof result === "function" ? result : undefined;
  } catch (error) {
    console.error(error);
    renderError(error);
  }
}

window.addEventListener("hashchange", renderRoute);
window.addEventListener("keydown", (event) => {
  if (
    !event.ctrlKey ||
    !event.shiftKey ||
    event.key.toLowerCase() !== "v" ||
    !state.gameStarted ||
    ["setup", "victory"].includes(routeName())
  )
    return;
  event.preventDefault();
  requestEndGame();
});
try {
  const library = await loadQuizLibrary();
  const requestedLocation = routeLocation();
  const requestedRoute = routeName();
  setActiveInstanceName(library.activeInstanceName);
  if (requestedRoute === "master" || !library.activeInstanceName || !library.activeConfigUrl) {
    clearConfig();
    if (requestedRoute !== "master") navigate("master");
    else await renderRoute();
  } else {
    let loaded = true;
    try {
      await loadApplicationData(library.activeConfigUrl);
    } catch (error) {
      console.error(error);
      clearConfig();
      library.configError = String(error);
      loaded = false;
      navigate("master");
    }
    if (loaded) {
      const saved = state.savedState;
      const compatibleSave = saved && !saved.invalid;
      if (!["setup", "start"].includes(requestedRoute) && compatibleSave) {
        resumeRuntime(saved.teams);
        renderScoreboard();
      }
      if (!requestedLocation.canonical) navigate(requestedRoute);
      else await renderRoute();
    }
  }
} catch (error) {
  console.error(error);
  renderError(error);
}

window.addEventListener("quiz-save-error", (event) => {
  if (event instanceof CustomEvent)
    window.alert(tr("Spielstand konnte nicht gespeichert werden. ") + event.detail);
});

const stageStatus = document.querySelector<HTMLElement>("#stage-status")!;
for (const channel of ["buzzer", "ordering", "listing"] as const) {
  subscribeHostState(channel, (value, snapshot) => {
    const screen = snapshot.presentation.screen;
    if (channel === "buzzer" ? screen !== "jeopardy-question" : screen !== channel) return;
    const counts = (value as { activeCounts?: number[] }).activeCounts;
    stageStatus.title = counts?.map((n, i) => value.teams[i] + " · " + n).join("\n") ?? "";
  });
}
const scenes: Record<string, string> = {
  standby: tr("Bereit"),
  "jeopardy-board": "Jeopardy",
  "jeopardy-question": tr("Frage"),
  hub: tr("Spielauswahl"),
  "team-lobby": tr("Teams"),
  "rules-example": tr("Regeln"),
  "score-history": tr("Punkteverlauf"),
  victory: tr("Finale"),
  intro: tr("Intro"),
  lobby: tr("Lobby"),
  statistics: tr("Statistik"),
};
subscribeHostState(
  "presentation",
  (stage) => {
    if (stage)
      stageStatus.textContent = scenes[stage.screen] ?? gameDefinition(stage.screen)?.label ?? tr("Live");
  },
  (online) => {
    stageStatus.dataset.online = String(online);
  },
);
