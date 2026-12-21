import { tr } from "./i18n.js";
import { state, commitSession } from "./store.js";
import { formatInteger } from "./format-number.js";
import { applyTeamColor } from "./team-colors.js";

let container: HTMLElement;
let scoreDialog: HTMLDialogElement;
let scoreForm: HTMLFormElement;
let scoreInput: HTMLInputElement;
let scoreError: HTMLElement;
let editedTeamIndex: number | null = null;

export function initializeScoreboard(element: HTMLElement) {
  container = element;
  scoreDialog = document.querySelector<HTMLDialogElement>("#score-editor-dialog")!;
  scoreForm = document.querySelector<HTMLFormElement>("#score-editor-form")!;
  scoreInput = document.querySelector<HTMLInputElement>("#score-editor-input")!;
  scoreError = document.querySelector<HTMLElement>("#score-editor-error")!;

  document.querySelector("#score-editor-cancel")!.addEventListener("click", () => scoreDialog.close());
  scoreForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (editedTeamIndex === null || !state.teams[editedTeamIndex]) {
      scoreDialog.close();
      return;
    }
    const nextScore = scoreInput.valueAsNumber;
    if (!Number.isSafeInteger(nextScore)) {
      scoreError.textContent = tr("Gebt eine gültige Ganzzahl ein.");
      scoreError.hidden = false;
      scoreInput.focus();
      return;
    }
    const previousScore = state.teams[editedTeamIndex].score;
    scoreDialog.close();
    if (nextScore !== previousScore) updateTeamScore(editedTeamIndex, nextScore, "manual");
  });
  scoreDialog.addEventListener("close", () => {
    editedTeamIndex = null;
    scoreError.hidden = true;
    scoreError.textContent = "";
  });
}

export function renderScoreboard() {
  if (!container) return;
  container.replaceChildren();
  state.teams.forEach((team, index) => {
    const card = document.createElement("section");
    card.className = "team";
    card.dataset.teamIndex = String(index);
    applyTeamColor(card, team.color, index);
    card.title = tr("Punktestand von {1} mit Rechtsklick bearbeiten", team.name);
    card.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      openScoreEditor(index);
    });

    const name = document.createElement("button");
    name.addEventListener("click", () => openScoreEditor(index));
    name.className = "team-name";
    name.textContent = team.name;
    name.title = tr("Punktestand bearbeiten");
    name.setAttribute("aria-label", team.name + tr(" – Punktestand bearbeiten"));

    const subtract = scoreButton("subtract", index, () => changeScore(index, -activeValue));
    const score = document.createElement("output");
    score.className = "score";
    score.id = `team-score-${index}`;
    score.textContent = formatInteger(team.score);
    score.setAttribute("aria-label", tr("Punktestand von {1}", team.name));
    const add = scoreButton("add", index, () => changeScore(index, activeValue));

    card.append(name, subtract, score, add);
    container.append(card);
  });
  updateStandings();
  updateScoreControls();
}

function scoreButton(action: string, teamIndex: number, handler: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `score-button ${action}`;
  button.dataset.teamIndex = String(teamIndex);
  button.dataset.action = action;
  button.addEventListener("click", handler);
  return button;
}

function openScoreEditor(teamIndex: number) {
  const team = state.teams[teamIndex];
  if (!team) return;
  editedTeamIndex = teamIndex;
  scoreDialog.querySelector("#score-editor-title")!.textContent = tr(
    "Punktestand von {1} bearbeiten",
    team.name,
  );
  scoreInput.value = String(team.score);
  scoreError.hidden = true;
  scoreDialog.showModal();
  scoreInput.select();
}

async function updateTeamScore(teamIndex: number, nextScore: number, source: string) {
  const previous = state.teams[teamIndex].score;

  try {
    await commitSession(
      source === "manual"
        ? { action: "manual", teamIndex, score: nextScore, game: state.scoreHistoryGame ?? "" }
        : {
            action: "question",
            teamIndex,
            sign: nextScore > previous ? 1 : -1,
            roundId: roundId,
          },
    );
  } catch {
    return;
  }
  renderScoreboard();
  const amount = state.teams[teamIndex].score - previous;
  window.dispatchEvent(new CustomEvent("quiz-score-changed", { detail: { teamIndex, amount, source } }));
}

function changeScore(teamIndex: number, amount: number) {
  if (!activeValue) return;
  updateTeamScore(teamIndex, state.teams[teamIndex].score + amount, "question");
}

export function updateStandings() {
  if (!container) return;
  container.querySelectorAll<HTMLElement>(".team")!.forEach((card) => {
    const team = state.teams[Number(card.dataset.teamIndex)];
    const rank = 1 + state.teams.filter((candidate) => candidate.score > team.score).length;
    card.classList.toggle("rank-first", rank === 1);
    card.classList.toggle("rank-second", rank === 2);
    card.classList.toggle("rank-third", rank === 3);
  });
}

let activeValue = 0;
let roundId = "";
export function setScoreTarget(target: { value: number; roundId: string } | null) {
  activeValue = target?.value ?? 0;
  roundId = target?.roundId ?? "";
  updateScoreControls();
}
function updateScoreControls() {
  if (!container) return;
  const active = activeValue > 0;
  container.querySelectorAll<HTMLButtonElement>(".score-button")!.forEach((button) => {
    const team = state.teams[Number(button.dataset.teamIndex)];
    const isAdd = button.dataset.action === "add";
    const sign = isAdd ? "+" : "−";
    button.disabled = !active;
    button.textContent = sign;
    button.setAttribute(
      "aria-label",
      active
        ? tr(
            "{1} Punkte bei {2} {3}",
            formatInteger(activeValue),
            team.name,
            isAdd ? tr("hinzufügen") : "abziehen",
          )
        : tr("Keine aktive Frage; Punktevergabe für {1} nicht verfügbar", team.name),
    );
  });
}

export function setScoreboard(mode: string) {
  if (!container) return;
  if (mode === "hidden") {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  container.classList.toggle("standings-only", mode === "standings");
  updateScoreControls();
}
