import { addTally, modeTitle, participant, representatives } from "./room";
import { setQuizText } from "../../quiz-text";
import { word } from "../words";
import { tr } from "../../i18n.js";
import { setCountdown, timerControl, timerSeconds } from "../../components/timer";
import type * as Api from "../../contracts";
import { base, publishPresentation } from "../../presentation-host";
import { state, commitSession } from "../../store.js";
import { renderScoreboard } from "../../scoreboard.js";
import { readChannel } from "../../slot-api.js";
import { confirmAction } from "../../confirm-dialog.js";
import { subscribeHostState } from "../../host/live-state.js";
import { moduleCommands } from "../control-state.js";
import { formatInteger } from "../../format-number.js";

let root: HTMLElement;
let content: HTMLElement;
let statusLine: HTMLElement;
let syncState: Api.Sync;
let events: () => void;
let ticker: number;
let rulesButton: HTMLButtonElement;

const request = moduleCommands("sync", render);

function button(
  label: string,
  className: string,
  onClick: (button: HTMLButtonElement) => unknown,
  disabled = false,
) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = className;
  setQuizText(item, label);
  item.disabled = disabled;
  item.addEventListener("click", async () => {
    item.disabled = true;
    try {
      await onClick(item);
    } catch (error) {
      console.error(error);
      statusLine.textContent = error instanceof Error ? error.message : String(error);
      item.disabled = disabled;
    }
  });
  return item;
}

function participantName(id: string) {
  return participant(syncState, id);
}

function renderLobby() {
  const connected = new Set(syncState.connectedParticipantIds || []);
  statusLine.textContent = word("minimum");
  const ready = syncState.votingMode !== "pending";
  const teams = document.createElement("div");
  teams.className = "sync-roster";
  syncState.syncTeams.forEach((team) => {
    const card = document.createElement("section");
    card.className = "sync-roster-team";
    const title = document.createElement("h2");
    title.textContent = team.name;
    card.append(title);
    const members = syncState.participants.filter((item) => item.syncTeamId === team.id);
    if (!members.length)
      card.append(
        Object.assign(document.createElement("p"), { textContent: tr("Noch niemand registriert") }),
      );
    members.forEach((member) => {
      const row = document.createElement("div");
      row.className = `sync-roster-person${connected.has(member.id) ? " connected" : ""}`;
      const name = document.createElement("span");
      name.textContent = member.name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "sync-delete-person";
      remove.textContent = "×";
      remove.title = tr("{1} entfernen", member.name);
      remove.setAttribute("aria-label", tr("{1} aus dem Sync-Up-Team entfernen", member.name));
      remove.addEventListener("click", () => confirmDeleteParticipant(member, team, remove));
      row.append(name, remove);
      card.append(row);
    });
    teams.append(card);
  });
  const actions = document.createElement("div");
  actions.className = "sync-actions";
  if (!syncState.rosterLocked) {
    actions.append(
      button(tr("Teilnehmerliste sperren"), "primary-button", () => request("lock-roster"), !ready),
      button(tr("Testspieler hinzufügen"), "secondary-button", () => request("seed-test-players")),
    );
  } else {
    actions.append(
      button(tr("Teilnehmerliste entsperren"), "secondary-button", () => request("unlock-roster")),
    );
  }
  content.replaceChildren(teams, actions);
}

async function confirmDeleteParticipant(
  participant: Api.Member,
  team: Api.SyncTeam,
  trigger: HTMLButtonElement,
) {
  const confirmed = await confirmAction({
    title: tr("«{1}» entfernen?", participant.name),
    message: tr(
      "{1} wird aus dem Sync-Up-Team «{2}» entfernt und kann sich neu registrieren.",
      participant.name,
      team.name,
    ),
    confirmLabel: tr("Person entfernen"),
    cancelLabel: tr("Behalten"),
  });
  if (confirmed) await request("delete-participant", { participantId: participant.id });
  else trigger.disabled = false;
}

function renderOverview() {
  statusLine.textContent =
    syncState.votingMode === "room"
      ? word("roomScore")
      : tr("Wählt den nächsten Prompt oder beendet Sync Up.");
  const layout = document.createElement("div");
  layout.className = "sync-overview";
  const prompts = document.createElement("div");
  prompts.className = "sync-question-grid question-picker";
  state.config!.games.sync!.questions.forEach((question) => {
    const complete = syncState.completedQuestionIds.includes(question.id);
    const card = button(
      question.prompt,
      `sync-question-card${complete ? " completed" : ""}`,
      async (trigger) => {
        if (complete) {
          trigger.disabled = false;
          return;
        }
        await request("prepare", {
          question: { id: question.id },
        });
      },
    );
    if (complete) {
      card.title = tr("Erneut freischalten");

      card.setAttribute("aria-label", tr("{1}, abgeschlossen. Erneut freischalten.", question.prompt));
      const reopen = async (event: Event) => {
        event.preventDefault();
        try {
          syncState = await request("reopen-question", { questionId: question.id });
          renderOverview();
          statusLine.textContent = tr("Der Prompt kann erneut gespielt werden.");
          await publishSync();
        } catch (error) {
          console.error(error);
          statusLine.textContent = error instanceof Error ? error.message : String(error);
        }
      };
      card.addEventListener("contextmenu", reopen);
      card.addEventListener("click", reopen);
    }
    prompts.append(card);
  });
  const actions = document.createElement("div");
  actions.className = "sync-actions";
  actions.append(
    button(tr("Teilnehmerliste entsperren"), "secondary-button", () => request("unlock-roster")),
  );
  layout.append(prompts);
  content.replaceChildren(layout, actions);
}

function renderPrepared(round: Api.SyncRound) {
  statusLine.textContent = tr("Lest den Prompt vor. Der Countdown beginnt erst mit «Timer starten».");
  const panel = document.createElement("section");
  panel.className = "sync-prompt-panel";
  const prompt = document.createElement("h2");
  setQuizText(prompt, round.prompt);
  const timer = timerControl(round.timeLimitSeconds, "sync");
  const actions = document.createElement("div");
  actions.className = "sync-actions";
  actions.append(
    button(tr("Timer starten"), "primary-button", () =>
      request("start", {
        timeLimitSeconds: timerSeconds(timer.input),
      }),
    ),
    button(tr("Abbrechen"), "danger-button", confirmCancel),
  );
  const players = document.createElement("p");
  players.textContent =
    word("active") + " · " + round.activeIds.map((ids) => ids.map(participantName).join(", ")).join(" / ");
  panel.append(prompt, players, timer.label, actions);
  content.replaceChildren(panel);
}

function renderActive(round: Api.SyncRound) {
  statusLine.textContent = tr(
    "{1} von {2} Antworten gewählt",
    round.submittedCount,
    round.activeIds.flat().length,
  );
  const panel = document.createElement("section");
  panel.className = "sync-prompt-panel";
  const prompt = document.createElement("h2");
  setQuizText(prompt, round.prompt);
  const timer = document.createElement("output");
  timer.className = "sync-host-timer";
  timer.dataset.deadline = String(round.deadlineAt);
  setCountdown(timer, String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000))));
  const actions = document.createElement("div");
  actions.className = "sync-actions";
  actions.append(
    button(tr("Testspieler abstimmen lassen"), "secondary-button", () => request("vote-test-players")),
    button(tr("Runde abbrechen"), "danger-button", confirmCancel),
  );
  panel.replaceChildren(prompt, timer, actions);
  if (syncState.votingMode === "room") {
    const voters = document.createElement("p");
    voters.textContent = representatives(syncState, round);
    panel.prepend(voters);
  }
  content.replaceChildren(panel);
}

function resultTeams(round: Api.SyncRound) {
  const grid = document.createElement("div");
  grid.className = "sync-result-teams";
  round.results.forEach((result) => {
    const card = document.createElement("section");
    card.className = `sync-result-team${result.synced ? " synced" : ""}`;
    const title = document.createElement("h2");
    title.textContent = syncState.syncTeams.find((team) => team.id === result.syncTeamId)?.name || "?";
    const points = document.createElement("strong");
    points.className = "sync-result-points";
    points.textContent = `+${formatInteger(result.points)}`;
    card.dataset.syncTeamId = result.syncTeamId;
    card.append(title, points);
    result.votes.forEach((vote) => {
      const voter = participantName(vote.participantId);
      const choice = participantName(vote.selectedParticipantId);
      const row = document.createElement("div");
      row.className = "sync-result-vote";
      row.textContent = `${voter} → ${choice}`;
      card.append(row);
    });
    grid.append(card);
  });
  return grid;
}

function renderResults(round: Api.SyncRound) {
  root.querySelector<HTMLElement>(".sync-heading")!.hidden = true;
  statusLine.textContent = "";
  const heading = document.createElement("h2");
  heading.className = "sync-result-prompt";
  setQuizText(heading, round.prompt);
  const actions = document.createElement("div");
  actions.className = "sync-actions";
  if (round.phase === "distributed") {
    actions.append(button(tr("Weiter"), "primary-button", () => request("close")));
  } else {
    actions.append(
      button(tr("Punkte verteilen"), "primary-button", distribute),
      button(tr("Frage abbrechen"), "danger-button", confirmCancel),
    );
  }
  content.replaceChildren(heading);
  addTally(content, syncState, round);
  content.append(resultTeams(round), actions);
}

async function confirmCancel(trigger: HTMLButtonElement) {
  const confirmed = await confirmAction({
    title: tr("Diese Frage abbrechen?"),
    message: tr("Alle Antworten und Ergebnisse dieser Frage werden verworfen."),
    confirmLabel: tr("Frage abbrechen"),
    cancelLabel: tr("Frage fortsetzen"),
  });
  if (confirmed) await request("cancel");
  else trigger.disabled = false;
}

async function distribute() {
  const round = syncState.round;
  if (!round) return;
  await commitSession({ action: "distribute", game: "sync", roundId: round.id });
  renderScoreboard();
  await publishSync();
}

function render(snapshot: Api.Sync) {
  syncState = snapshot;
  root.querySelector(".sync-heading h1")!.textContent = modeTitle(syncState);
  rulesButton.hidden = Boolean(syncState.round);
  root.querySelector<HTMLElement>(".sync-heading")!.hidden = false;
  if (syncState.round?.phase === "prepared") renderPrepared(syncState.round);
  else if (syncState.round?.phase === "active") renderActive(syncState.round);
  else if (syncState.round && ["results", "distributed"].includes(syncState.round.phase))
    renderResults(syncState.round);
  else if (!syncState.rosterLocked) renderLobby();
  else renderOverview();
}

export async function mount(element: HTMLElement, { showRules }: { showRules: () => Promise<void> }) {
  root = element;
  content = root.querySelector<HTMLElement>("#sync-content")!;
  statusLine = root.querySelector<HTMLElement>("#sync-status")!;
  rulesButton = root.querySelector<HTMLButtonElement>("#sync-rules-button")!;
  rulesButton.addEventListener("click", () =>
    showRules().catch((error) => {
      statusLine.textContent = error instanceof Error ? error.message : String(error);
    }),
  );
  await publishSync();
  render(await readChannel("sync"));
  events = subscribeHostState("sync", (snapshot) => {
    render(snapshot);
  });
  ticker = window.setInterval(() => {
    const timer = content.querySelector<HTMLElement>(".sync-host-timer[data-deadline]");
    if (timer)
      setCountdown(
        timer,
        String(Math.max(0, Math.ceil((Number(timer.dataset.deadline) - Date.now()) / 1000))),
      );
  }, 100);
  return () => {
    events?.();
    clearInterval(ticker);
  };
}

function publishSync() {
  return publishPresentation(base("sync"));
}
