import { tr } from "./i18n.js";
import { haptic } from "./player/feedback";
import type * as Api from "./contracts";
import { playerModules } from "./player/modules.js";
import { playerCommands } from "./player/commands.js";
import { loadPlayerIdentity, saveTeamSelection, clearTeamSelection } from "./player/identity.js";
import { connectPlayerSession } from "./player/live-session.js";
import { applyTeamColor } from "./team-colors.js";

const waitingStep = document.querySelector<HTMLElement>("#waiting-step")!;
const waitingLogo = document.querySelector<HTMLImageElement>(".player-waiting-logo")!;
const waitingTitle = document.querySelector<HTMLElement>("#waiting-title")!;
const waitingStatus = document.querySelector<HTMLElement>("#waiting-status")!;
const waitingTeamRow = document.querySelector<HTMLElement>("#waiting-team-row")!;
const waitingTeam = document.querySelector<HTMLElement>("#waiting-team")!;
const teamStep = document.querySelector<HTMLElement>("#team-step")!;
const teamLobbyStep = document.querySelector<HTMLElement>("#team-lobby-step")!;
const teamLobbyChoices = document.querySelector<HTMLElement>("#team-lobby-choices")!;
const teamLobbyCreateForm = document.querySelector<HTMLFormElement>("#team-lobby-create-form")!;
const teamLobbyName = document.querySelector<HTMLInputElement>("#team-lobby-name")!;
const teamLobbyStatus = document.querySelector<HTMLElement>("#team-lobby-status")!;
const choices = document.querySelector<HTMLElement>("#team-choices")!;
const connectionStatus = document.querySelector<HTMLElement>("#connection-status")!;
let currentState: Api.Roster;
let presentationState: Api.Presentation;
let teamLobbyState: Api.Lobby;
let selectedTeamIndex: number | null = null;
let wasConnected = false;
let playerConnected = false;
const playerIdentity = loadPlayerIdentity();
const deviceId = playerIdentity.deviceId;

let changingTeam = false;
function showTeamSelection() {
  changingTeam = true;
  selectedTeamIndex = null;
  clearTeamSelection();
  playerIdentity.teamSelection = null;
  waitingStep.hidden = true;
  teamStep.hidden = false;
  teamLobbyStep.hidden = true;
  modules.clear();
}

function showNoGameWaiting() {
  selectedTeamIndex = null;
  clearTeamSelection();
  playerIdentity.teamSelection = null;
  waitingTeamRow.hidden = true;
  waitingTitle.textContent = tr("Warten auf ein Spiel");
  waitingStatus.hidden = false;
  waitingStatus.textContent = tr(
    "Die Spielleitung hat noch kein Spiel gestartet. Lasst diese Seite geöffnet.",
  );
  waitingStep.hidden = false;
  teamStep.hidden = true;
  teamLobbyStep.hidden = true;
  modules.clear();
}

function showActivityWaiting() {
  waitingTeam.textContent = currentState.teams[selectedTeamIndex!];
  waitingTeamRow.hidden = false;
  waitingTitle.textContent = tr("Warten auf das nächste Spiel");
  waitingStatus.hidden = true;
  waitingStatus.textContent = "";
  waitingStep.hidden = false;
  teamStep.hidden = true;
  teamLobbyStep.hidden = true;
  modules.clear();
}

function selectTeam(index: number) {
  changingTeam = false;
  selectedTeamIndex = index;
  playerIdentity.teamSelection = { index, revision: currentState.teamsRevision };
  saveTeamSelection(playerIdentity.teamSelection);
  waitingStep.hidden = true;
  teamStep.hidden = true;
  render();
}

function renderTeams() {
  choices.replaceChildren();
  currentState.teams.forEach((team, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "team-choice";
    button.textContent = team;
    button.addEventListener("click", async () => {
      await playerCommands.teamLobby({ action: "select", teamIndex: index, deviceId });
      selectTeam(index);
    });
    choices.append(button);
  });
}

async function teamLobbyAction(action: string, extra = {}) {
  if (!playerConnected) return false;
  teamLobbyStatus.textContent = "";
  try {
    const payload = await playerCommands.teamLobby({ action, deviceId, ...extra });
    if (payload.state) teamLobbyState = payload.state;
    else if (payload.phase && Array.isArray(payload.teams)) teamLobbyState = payload;
    render();
    return true;
  } catch (error) {
    teamLobbyStatus.textContent = error instanceof Error ? error.message : String(error);
    haptic([80, 40, 80]);
    return false;
  }
}

function renderTeamLobby() {
  waitingStep.hidden = true;
  teamStep.hidden = true;
  modules.clear();
  teamLobbyStep.hidden = false;
  teamLobbyChoices.replaceChildren();
  teamLobbyState.teams.forEach((team) => {
    const card = document.createElement("section");
    card.className = `team-lobby-phone-team${teamLobbyState.selectedTeamId === team.id ? " selected" : ""}`;
    applyTeamColor(card, team.color);
    const name = document.createElement("strong");
    name.textContent = team.name;
    card.append(name);
    const meta = document.createElement("span");
    meta.textContent = `${team.memberCount} ${team.memberCount === 1 ? tr("Handy") : tr("Handys")}`;
    const join = document.createElement("button");
    join.type = "button";
    join.textContent = teamLobbyState.selectedTeamId === team.id ? tr("Beigetreten") : tr("Beitreten");
    join.disabled = teamLobbyState.selectedTeamId === team.id;
    join.addEventListener("click", () => teamLobbyAction("join", { teamId: team.id }));
    card.append(meta, join);
    if (teamLobbyState.selectedTeamId === team.id) {
      const colors = document.createElement("div");
      colors.className = "team-lobby-phone-colors";
      const currentColor =
        teamLobbyState.colorPalette.find((color) => color.id === team.color) ??
        teamLobbyState.colorPalette[0];
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "team-lobby-color-trigger";
      trigger.style.setProperty("--choice-color", currentColor.value);
      trigger.title = tr("Teamfarbe: {1}", currentColor.label);
      trigger.setAttribute("aria-label", tr("Teamfarbe ändern. Aktuell {1}", currentColor.label));
      trigger.setAttribute("aria-expanded", "false");
      const options = document.createElement("div");
      options.className = "team-lobby-color-options";
      options.hidden = true;
      trigger.addEventListener("click", () => {
        const opening = options.hidden;
        options.hidden = !opening;
        trigger.setAttribute("aria-expanded", String(opening));
      });
      teamLobbyState.colorPalette.forEach((color) => {
        const button = document.createElement("button");
        button.type = "button";
        button.style.setProperty("--choice-color", color.value);
        button.className = team.color === color.id ? "selected" : "";
        const owner = teamLobbyState.teams.find(
          (candidate) => candidate.id !== team.id && candidate.color === color.id,
        );
        button.disabled = Boolean(owner);
        button.title = owner ? `${color.label}: ${owner.name}` : color.label;
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-pressed", String(team.color === color.id));
        button.addEventListener("click", () =>
          teamLobbyAction("set-color", { teamId: team.id, color: color.id }),
        );
        options.append(button);
      });
      colors.append(trigger, options);
      card.append(colors);
    }
    teamLobbyChoices.append(card);
  });
  teamLobbyCreateForm.hidden =
    Boolean(teamLobbyState.ownedTeamId) || teamLobbyState.teams.length >= teamLobbyState.maxTeams;
}

function render() {
  if (
    presentationState?.logos?.main &&
    waitingLogo.src !== new URL(presentationState.logos.main, location.href).href
  ) {
    waitingLogo.src = presentationState.logos.main;
  }
  if (!currentState) return;
  if (teamLobbyState?.phase === "open") {
    renderTeamLobby();
    return;
  }
  if (
    !changingTeam &&
    teamLobbyState?.phase === "locked" &&
    selectedTeamIndex === null &&
    teamLobbyState.selectedTeamId
  ) {
    const selectedIndex = teamLobbyState.teams.findIndex((team) => team.id === teamLobbyState.selectedTeamId);
    const rosterReady =
      currentState.teams.length === teamLobbyState.teams.length &&
      currentState.teams.every((name, index) => name === teamLobbyState.teams[index].name);
    if (rosterReady && selectedIndex >= 0) selectTeam(selectedIndex);
  }
  if (!currentState.teams.length) {
    showNoGameWaiting();
    return;
  }
  waitingStep.hidden = true;
  teamLobbyStep.hidden = true;
  const saved = playerIdentity.teamSelection;
  if (
    selectedTeamIndex === null &&
    saved?.revision === currentState.teamsRevision &&
    Number.isInteger(saved.index) &&
    saved.index >= 0 &&
    saved.index < currentState.teams.length
  ) {
    selectedTeamIndex = saved.index;
  }
  if (
    selectedTeamIndex !== null &&
    (saved?.revision !== currentState.teamsRevision || selectedTeamIndex >= currentState.teams.length)
  ) {
    showTeamSelection();
  }
  renderTeams();
  if (selectedTeamIndex === null) {
    teamStep.hidden = false;
    modules.clear();
    return;
  }

  teamStep.hidden = true;
  if (!modules.update(latest, selectedTeamIndex)) showActivityWaiting();
}
document
  .querySelector<HTMLButtonElement>("#waiting-change-team")!
  .addEventListener("click", showTeamSelection);
teamLobbyCreateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = teamLobbyName.value.trim();
  if (!name) return;
  teamLobbyAction("create", { name }).then((created) => {
    if (created) teamLobbyName.value = "";
  });
});
function setPlayerConnection(connected: boolean) {
  playerConnected = connected;
  connectionStatus.textContent = connected
    ? wasConnected
      ? tr("Wieder verbunden")
      : tr("Verbunden")
    : tr("Verbindung wird wiederhergestellt…");
  connectionStatus.classList.toggle("connected", connected);
  document.body.classList.toggle("player-disconnected", !connected);
  if (connected) {
    if (wasConnected) {
      connectionStatus.classList.add("reconnected");
      setTimeout(() => {
        connectionStatus.classList.remove("reconnected");
        connectionStatus.textContent = tr("Verbunden");
      }, 1800);
    }
    wasConnected = true;
  }
}

let latest: import("./live-client").PlayerSnapshot;
const modules = playerModules(document.querySelector<HTMLElement>("#module-step")!, {
  deviceId,
  connected: () => playerConnected,
  changeTeam: showTeamSelection,
});
const liveConnection = connectPlayerSession({
  identity: () => ({ deviceId }),
  onConnectionChange: setPlayerConnection,
  onSnapshot(snapshot) {
    latest = snapshot;
    currentState = snapshot.roster;
    teamLobbyState = snapshot.teamLobby;
    presentationState = snapshot.presentation;
    render();
  },
});
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    modules.clear();
    liveConnection.close();
  }
});
