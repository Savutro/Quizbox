import { tr, serverError } from "../i18n.js";
import type * as Api from "../contracts";
import { inspectPictures } from "../media.js";
import qrcode from "../vendor/qrcode.js";
import { state, startRuntime, resumeRuntime, saveState, deleteSavedState } from "../store.js";
import { renderScoreboard } from "../scoreboard.js";
import { publishTeamLobby } from "../presentation-host.js";
import { hostCommand, joinInfo } from "../slot-api.js";
import { confirmAction } from "../confirm-dialog.js";
import { subscribeHostState } from "../host/live-state.js";
import { applyTeamColor } from "../team-colors.js";

async function post(path: string, payload: object) {
  const response = await hostCommand(path, payload);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(serverError(result.error) || `HTTP ${response.status}`);
  return result;
}

export async function mount(root: HTMLElement, { navigate }: { navigate: (name: string) => void }) {
  const title = root.querySelector<HTMLElement>("#setup-title")!;
  const mediaNotes = root.querySelector<HTMLElement>("#media-notes")!;
  inspectPictures(state.config).then((warnings) => {
    if (!warnings.length || !mediaNotes.isConnected) return;
    mediaNotes.hidden = false;
    mediaNotes.querySelector<HTMLElement>("summary")!.textContent =
      tr("Bildhinweise (") + warnings.length + ")";
    mediaNotes.querySelector<HTMLElement>("p")!.textContent = warnings.join("\n");
  });
  const list = root.querySelector<HTMLElement>("#team-editors")!;
  const count = root.querySelector<HTMLElement>("#team-count")!;
  const message = root.querySelector<HTMLElement>("#setup-message")!;
  const addButton = root.querySelector<HTMLButtonElement>("#add-team-button")!;
  const startButton = root.querySelector<HTMLButtonElement>("#start-button")!;
  const resumeButton = root.querySelector<HTMLButtonElement>("#resume-button")!;
  const newButton = root.querySelector<HTMLButtonElement>("#new-game-button")!;
  const saved = state.savedState;
  const compatible = saved && !saved.invalid;
  let lobby: Api.Lobby;
  let busy = false;
  const nameDrafts = new Map<string, string>();
  const nameErrors = new Map<string, string>();
  const pendingNameSaves = new Map<string, Promise<unknown>>();

  title.textContent = state.library?.activeInstanceName || "Quizbox";
  const seed = (compatible ? saved.teams : state.config!.teams).map((team, index) => ({
    name: team.name,
    currentScore: "score" in team ? team.score : team.startingScore || 0,
    startingScore: state.config!.teams[index]?.startingScore ?? 0,
    color: team.color,
  }));
  lobby = await post("initialize", {
    teams: seed,
    force: !state.gameStarted,
  });
  const editingActiveGame = state.gameStarted && lobby.phase === "locked";

  const info = await joinInfo();
  const joinLink = root.querySelector<HTMLAnchorElement>("#setup-join-url")!;
  joinLink.href = info.joinUrl;
  joinLink.textContent = info.joinUrl;
  const code = qrcode(0, "M");
  code.addData(info.joinUrl);
  code.make();
  root.querySelector<HTMLElement>("#setup-qr")!.innerHTML = code.createSvgTag({
    cellSize: 8,
    margin: 12,
    scalable: true,
    title: tr("QR-Code für Quizspieler"),
  });
  await publishTeamLobby(info.joinUrl);

  async function control(action: string, extra: object = {}) {
    message.textContent = "";
    try {
      lobby = await post("team-lobby", { action, ...extra });
      render();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }

  async function saveTeamName(teamId: string) {
    if (pendingNameSaves.has(teamId)) await pendingNameSaves.get(teamId);
    const team = lobby.teams.find((item) => item.id === teamId);
    const draft = nameDrafts.get(teamId);
    if (!team || draft === undefined) return;
    if (draft.trim().replace(/\s+/g, " ") === team.name) {
      nameDrafts.delete(teamId);
      nameErrors.delete(teamId);
      render();
      return;
    }

    nameErrors.delete(teamId);
    const submitted = draft;
    const request = post("team-lobby", { action: "rename", teamId, name: submitted });
    pendingNameSaves.set(teamId, request);
    render();
    try {
      lobby = await request;
      if (nameDrafts.get(teamId) === submitted) nameDrafts.delete(teamId);
      nameErrors.delete(teamId);
    } catch (error) {
      nameErrors.set(teamId, error instanceof Error ? error.message : String(error));
      message.textContent = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      pendingNameSaves.delete(teamId);
      render();
    }
  }

  async function flushTeamNames() {
    for (const teamId of [...nameDrafts.keys()]) await saveTeamName(teamId);
    await Promise.all(pendingNameSaves.values());
  }

  function render() {
    const focused =
      document.activeElement instanceof HTMLInputElement &&
      document.activeElement.classList.contains("team-name-editor")
        ? { id: document.activeElement.dataset.teamId, value: document.activeElement.value }
        : null;
    count.textContent = tr("{1} von {2}", lobby.teams.length, lobby.maxTeams);
    list.replaceChildren();
    lobby.teams.forEach((team) => {
      const item = document.createElement("li");
      applyTeamColor(item, team.color);
      const input = document.createElement("input");
      input.className = "team-name-editor";
      input.dataset.teamId = team.id;
      input.maxLength = 40;
      input.disabled = lobby.phase !== "open";
      input.value = focused?.id === team.id ? focused.value : (nameDrafts.get(team.id) ?? team.name);
      input.setAttribute("aria-label", tr("Name von {1}", team.name));
      input.setAttribute("aria-invalid", String(nameErrors.has(team.id)));
      input.addEventListener("input", () => {
        nameDrafts.set(team.id, input.value);
        nameErrors.delete(team.id);
      });
      input.addEventListener("blur", () => saveTeamName(team.id).catch(() => undefined));
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          saveTeamName(team.id).catch(() => undefined);
        } else if (event.key === "Escape") {
          event.preventDefault();
          nameDrafts.delete(team.id);
          nameErrors.delete(team.id);
          input.value = team.name;
          input.blur();
        }
      });
      const saveStatus = document.createElement("span");
      saveStatus.className = "team-name-status";
      if (pendingNameSaves.has(team.id)) {
        saveStatus.textContent = tr("Wird gespeichert…");
      } else if (nameErrors.has(team.id)) {
        saveStatus.textContent = tr("Nicht gespeichert");
        saveStatus.classList.add("error");
        saveStatus.title = nameErrors.get(team.id)!;
      } else if (nameDrafts.has(team.id)) {
        saveStatus.textContent = tr("Ungespeichert");
      } else {
        saveStatus.textContent = tr("Gespeichert");
      }
      const members = document.createElement("span");
      members.className = `team-member-count${team.memberCount ? " connected" : ""}`;
      members.textContent =
        team.memberCount === 0
          ? tr("Keine Handys")
          : tr("{1} {2} verbunden", team.memberCount, team.memberCount === 1 ? tr("Handy") : tr("Handys"));
      const colors = document.createElement("div");
      colors.className = "team-color-picker";
      const currentColor =
        lobby.colorPalette.find((color) => color.id === team.color) ?? lobby.colorPalette[0];
      const colorTrigger = document.createElement("button");
      colorTrigger.type = "button";
      colorTrigger.className = "team-color-trigger";
      colorTrigger.style.setProperty("--choice-color", currentColor.value);
      colorTrigger.disabled = lobby.phase !== "open";
      colorTrigger.title = tr("Teamfarbe: {1}", currentColor.label);
      colorTrigger.setAttribute(
        "aria-label",
        tr("{1}: Farbe ändern. Aktuell {2}", team.name, currentColor.label),
      );
      colorTrigger.setAttribute("aria-expanded", "false");
      const colorOptions = document.createElement("div");
      colorOptions.className = "team-color-options";
      colorOptions.hidden = true;
      colorTrigger.addEventListener("click", () => {
        const opening = colorOptions.hidden;
        root.querySelectorAll<HTMLElement>(".team-color-options:not([hidden])").forEach((panel) => {
          panel.hidden = true;
        });
        root
          .querySelectorAll<HTMLElement>(".team-color-trigger[aria-expanded='true']")
          .forEach((button) => button.setAttribute("aria-expanded", "false"));
        colorOptions.hidden = !opening;
        colorTrigger.setAttribute("aria-expanded", String(opening));
      });
      lobby.colorPalette.forEach((color) => {
        const choice = document.createElement("button");
        choice.type = "button";
        choice.className = `team-color-choice${team.color === color.id ? " selected" : ""}`;
        choice.style.setProperty("--choice-color", color.value);
        const owner = lobby.teams.find(
          (candidate) => candidate.id !== team.id && candidate.color === color.id,
        );
        choice.disabled = lobby.phase !== "open" || Boolean(owner);
        choice.title = owner ? tr("{1} wird von {2} verwendet", color.label, owner.name) : color.label;
        choice.setAttribute("aria-label", choice.title);
        choice.setAttribute("aria-pressed", String(team.color === color.id));
        choice.addEventListener("click", () => control("set-color", { teamId: team.id, color: color.id }));
        colorOptions.append(choice);
      });
      colors.append(colorTrigger, colorOptions);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-team-button";
      remove.textContent = "×";
      remove.disabled = lobby.phase !== "open";
      remove.setAttribute("aria-label", tr("{1} entfernen", team.name));
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          await flushTeamNames();
          await control("remove", { teamId: team.id });
          nameDrafts.delete(team.id);
          nameErrors.delete(team.id);
        } catch {
          remove.disabled = false;
        }
      });
      item.append(input, saveStatus, colors, members, remove);
      list.append(item);
    });
    if (focused) {
      const input = list.querySelector<HTMLInputElement>(`[data-team-id="${CSS.escape(focused.id!)}"]`);
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(focused.value.length, focused.value.length);
    }
    addButton.disabled = lobby.phase !== "open" || lobby.teams.length >= lobby.maxTeams;
    startButton.disabled = busy || lobby.phase !== "open" || !lobby.teams.length;
    resumeButton.disabled = editingActiveGame ? false : startButton.disabled;
    newButton.disabled = busy || !lobby.teams.length || (!editingActiveGame && lobby.phase !== "open");
  }

  addButton.addEventListener("click", async () => {
    try {
      await flushTeamNames();
      const names = new Set(lobby.teams.map((team) => team.name.toLocaleLowerCase()));
      let number = 1;
      while (names.has(tr("Team {1}", number).toLocaleLowerCase())) number += 1;
      await control("add", { name: tr("Team {1}", number) });
      const input = list.lastElementChild?.querySelector<HTMLInputElement>("input");
      input?.focus();
      input?.select();
    } catch {
      /* The field-level or lobby message already explains the error. */
    }
  });

  async function begin(mode: string) {
    if (busy) return;
    busy = true;
    render();
    try {
      if (mode === "new" && lobby.phase === "locked") {
        lobby = await post("team-lobby", { action: "unlock" });
      }
      await flushTeamNames();
      lobby = await post("team-lobby", { action: "lock" });
      const teams = lobby.teams.map(({ name, color, currentScore, startingScore }) => {
        const score = mode === "resume" ? currentScore : startingScore;
        if (score === undefined) throw new Error(tr("Punktestand fehlt."));
        return { name, color, score };
      });
      if (mode === "resume") resumeRuntime(teams);
      else {
        if (saved) await deleteSavedState();
        startRuntime(teams);
      }
      renderScoreboard();
      await saveState({ newGame: mode === "new" });
      navigate("hub");
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : String(error);
      await post("team-lobby", { action: "unlock" })
        .then((value) => {
          lobby = value;
        })
        .catch(() => undefined);
      busy = false;
      render();
    }
  }

  startButton.addEventListener("click", () => begin("new"));
  resumeButton.addEventListener("click", () => (editingActiveGame ? navigate("hub") : begin("resume")));
  newButton.addEventListener("click", async () => {
    const confirmed = await confirmAction({
      title: tr("Neues Spiel starten?"),
      message: tr(
        "Der aktuelle Spielstand und alle bisherigen Runden werden gelöscht. Diese Aktion kann nicht rückgängig gemacht werden.",
      ),
      confirmLabel: tr("Neues Spiel starten"),
      cancelLabel: tr("Abbrechen"),
    });
    if (confirmed) await begin("new");
  });
  if (editingActiveGame) {
    startButton.hidden = true;
    resumeButton.hidden = false;
    resumeButton.disabled = false;
    resumeButton.textContent = tr("Spiel fortsetzen");
    newButton.hidden = false;
    message.textContent = tr("Während des laufenden Spiels ist die Teamliste gesperrt.");
  } else if (compatible) {
    startButton.hidden = true;
    resumeButton.hidden = false;
    newButton.hidden = false;
    message.textContent = tr(
      "Gespeichertes Spiel verfügbar: Teams dürfen vor dem Fortsetzen noch bearbeitet werden.",
    );
  } else if (saved) {
    message.textContent = tr(
      "Der alte Spielstand passt nicht mehr zur Quizkonfiguration; es kann nur ein neues Spiel gestartet werden.",
    );
  }
  render();
  const events = subscribeHostState("teamLobby", (snapshot) => {
    lobby = snapshot;
    render();
  });
  return () => events?.();
}
