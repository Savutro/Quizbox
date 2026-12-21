import { tr } from "../../i18n.js";
import { setCountdown, timerControl, timerSeconds } from "../../components/timer";
import type * as Api from "../../contracts";
import { base, publishPresentation } from "../../presentation-host";
import { firstReveal, state, commitSession } from "../../store.js";
import { renderScoreboard } from "../../scoreboard.js";
import { readChannel } from "../../slot-api.js";
import { confirmAction } from "../../confirm-dialog.js";
import { scheduleTextFit } from "../../fit-text.js";
import { formatInteger } from "../../format-number.js";
import { subscribeHostState } from "../../host/live-state.js";
import { moduleCommands } from "../control-state.js";

let visibleQuestionCount = 0;
let root: HTMLElement;
let content: HTMLElement;
let headingTitle: HTMLElement;
let statusLine: HTMLElement;
let orderingState: Api.Ordering;
let events: () => void;
let ticker: number;
let resultFitObserver: ResizeObserver;
let previewFitFrame: number;
let selectedQuestion: Api.OrderTask | null = null;
let selectedPreviewItems: string[] = [];
let visibleMapItem: string | null = null;
let rulesButton: HTMLButtonElement;
let privateSolutionRoundId: string | null = null;
let privateSolutionPreview = false;

const request = moduleCommands("ordering", render);

function setStatus(message = "") {
  statusLine.textContent = message;
}

function button(
  label: string,
  className: string,
  onClick: (button: HTMLButtonElement) => unknown,
  disabled = false,
) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  element.disabled = disabled;
  element.addEventListener("click", async () => {
    element.disabled = true;
    try {
      await onClick(element);
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Error ? error.message : String(error));
      element.disabled = disabled;
    }
  });
  return element;
}

function itemText(itemId: string, round: Api.OrderRound) {
  return round.shuffledItems.find((item) => item.id === itemId)?.text || itemId;
}

function privateSolutionToggle(label: string) {
  const control = button(
    privateSolutionPreview ? label : tr("Lösung ansehen"),
    "secondary-button ordering-private-solution-toggle",
    () => {
      privateSolutionPreview = !privateSolutionPreview;
      render(orderingState);
    },
  );
  control.setAttribute("aria-pressed", String(privateSolutionPreview));
  return control;
}

function remaining(round: Api.OrderRound) {
  return Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000));
}

function fitResultText(scope = content) {
  scope?.querySelectorAll<HTMLElement>(".ordering-result-cell").forEach((cell) => {
    scheduleTextFit(cell, ".ordering-cell-text", { maxHeightRatio: 0.28 });
  });
}

function fitPreview() {
  const preview = content?.querySelector<HTMLElement>(".ordering-preview");
  const actions = content?.querySelector<HTMLElement>(".ordering-preview + .ordering-actions");
  if (!preview || !actions) return;
  preview.style.removeProperty("--ordering-preview-scale");
  const contentTop = content.getBoundingClientRect().top;
  const actionsTop = actions.getBoundingClientRect().top;
  const gap = Number.parseFloat(getComputedStyle(content).rowGap) || 0;
  const availableHeight = Math.max(1, actionsTop - contentTop - gap);
  const scale = Math.min(1, availableHeight / preview.offsetHeight);
  preview.style.setProperty("--ordering-preview-scale", scale.toFixed(4));
}

function schedulePreviewFit() {
  cancelAnimationFrame(previewFitFrame);
  previewFitFrame = requestAnimationFrame(fitPreview);
}

function shuffled(items: string[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function questionSelection(highlightedQuestionId = selectedQuestion?.id || null) {
  return {
    questions: state.config!.games.ordering!.questions.map(({ id, title }) => ({
      id,
      title,
      completed: orderingState.completedQuestionIds.includes(id),
    })),
    highlightedQuestionId,
    revealedQuestionCount: visibleQuestionCount,
    selectedQuestion: selectedQuestion
      ? {
          id: selectedQuestion.id,
          title: selectedQuestion.title,
          prompt: selectedQuestion.prompt,
          items: selectedPreviewItems,
        }
      : null,
  };
}

function publishQuestionSelection(highlightedQuestionId: string | null) {
  publishOrdering(questionSelection(highlightedQuestionId), orderingMap()).catch(() => undefined);
}

function orderingMap() {
  const question =
    selectedQuestion ||
    state.config!.games.ordering!.questions.find((item) => item.id === orderingState?.round?.questionId);
  if (visibleMapItem === "__solution__" && question?.solutionImage) {
    return { label: tr("Auswertung"), image: question.solutionImage };
  }
  const image = visibleMapItem && question?.itemMaps?.[visibleMapItem];
  return image ? { label: visibleMapItem, image } : null;
}

async function toggleMap(item: string) {
  visibleMapItem = visibleMapItem === item ? null : item;
  render(orderingState);
  await publishOrdering(questionSelection(), orderingMap());
}

function renderOverview() {
  setStatus(tr("Wählt eine Frage aus."));
  const revealActions = document.createElement("div");
  revealActions.className = "ordering-reveal-actions";
  const questionCount = state.config!.games.ordering!.questions.length;
  async function revealQuestions(count: number) {
    const previous = visibleQuestionCount;
    visibleQuestionCount = Math.min(questionCount, count);
    try {
      await publishOrdering(questionSelection(null), orderingMap());
    } catch (error) {
      visibleQuestionCount = previous;
      renderOverview();
      throw error;
    }
    renderOverview();
  }
  revealActions.append(
    Object.assign(document.createElement("span"), {
      textContent: tr("{1} von {2} Fragen auf dem Display", visibleQuestionCount, questionCount),
    }),
    button(
      tr("Nächste Frage zeigen"),
      "secondary-button",
      () => revealQuestions(visibleQuestionCount + 1),
      visibleQuestionCount >= questionCount,
    ),
    button(
      tr("Alle Fragen zeigen"),
      "secondary-button",
      () => revealQuestions(questionCount),
      visibleQuestionCount >= questionCount,
    ),
  );
  const grid = document.createElement("div");
  grid.className = "ordering-question-grid";
  state.config!.games.ordering!.questions.forEach((question) => {
    const complete = orderingState.completedQuestionIds.includes(question.id);
    const card = button(
      question.title,
      `ordering-question-card${complete ? " completed" : ""}`,
      async (trigger) => {
        if (complete) {
          trigger.disabled = false;
          return;
        }
        selectedQuestion = question;
        visibleQuestionCount = questionCount;
        selectedPreviewItems = shuffled(question.items);
        visibleMapItem = null;
        renderPreview();
        publishQuestionSelection(question.id);
      },
    );
    if (complete) {
      card.title = tr("Erneut freischalten");

      card.setAttribute("aria-label", tr("{1}, abgeschlossen. Erneut freischalten.", question.title));
      const reopen = async (event: Event) => {
        event.preventDefault();
        try {
          orderingState = await request("reopen-question", { questionId: question.id });
          renderOverview();
          setStatus(tr("{1} kann erneut gespielt werden.", question.title));
          await publishOrdering(questionSelection(null), null);
        } catch (error) {
          console.error(error);
          setStatus(error instanceof Error ? error.message : String(error));
        }
      };
      card.addEventListener("contextmenu", reopen);
      card.addEventListener("click", reopen);
    }
    if (!complete) {
      card.addEventListener("pointerenter", () => publishQuestionSelection(question.id));
      card.addEventListener("pointerleave", () => publishQuestionSelection(null));
      card.addEventListener("focus", () => publishQuestionSelection(question.id));
      card.addEventListener("blur", () => publishQuestionSelection(null));
    }
    grid.append(card);
  });
  content.replaceChildren(revealActions, grid);
}

function renderPreview() {
  const question = selectedQuestion!;
  const scoringMode = state.config!.games.ordering!.scoringMode || "relative";
  const points = state.config!.games.ordering!.pointsPerCorrect;
  const maximum =
    scoringMode === "relative"
      ? ((question.items.length * (question.items.length - 1)) / 2) * points
      : question.items.length * points;
  setStatus();
  const preview = document.createElement("section");
  preview.className = "ordering-preview";
  const title = document.createElement("h2");
  title.textContent = question.title;
  const prompt = document.createElement("p");
  prompt.textContent = question.prompt;
  const unit = scoringMode === "relative" ? tr("richtigem Paar") : tr("richtiger Position");
  const details = document.createElement("p");
  details.textContent = tr(
    "{1} Elemente · {2} Punkte pro {3} · maximal {4} Punkte",
    question.items.length,
    formatInteger(points),
    unit,
    formatInteger(maximum),
  );
  const timer = timerControl(question.timeLimitSeconds, "ordering");
  const list = document.createElement("ol");
  question.items.forEach((text) => {
    const item = document.createElement("li");
    item.textContent = text;
    list.append(item);
  });
  preview.append(title, prompt, details, timer.label, list);
  const actions = document.createElement("div");
  actions.className = "ordering-actions";
  actions.append(
    button(tr("Starten"), "primary-button", () =>
      request("start", {
        question: { id: question.id, timeLimitSeconds: timerSeconds(timer.input) },
      }),
    ),
    button(tr("Zurück"), "secondary-button", async () => {
      selectedQuestion = null;
      selectedPreviewItems = [];
      visibleMapItem = null;
      renderOverview();
      publishQuestionSelection(null);
    }),
  );
  content.replaceChildren(preview, actions);
  schedulePreviewFit();
}

function renderActive(round: Api.OrderRound) {
  const timer = document.createElement("div");
  timer.className = "ordering-timer";
  timer.dataset.deadline = String(round.deadlineAt);
  setCountdown(timer, String(remaining(round)));
  setStatus(round.prompt);
  const connected = document.createElement("p");
  connected.className = "ordering-connected";
  connected.textContent = `${orderingState.connectedTeamCount} ${orderingState.connectedTeamCount === 1 ? tr("Team verbunden") : tr("Teams verbunden")}`;
  const columns = document.createElement("div");
  columns.className = "ordering-live-columns";
  orderingState.teams.forEach((name, teamIndex) => {
    const column = document.createElement("section");
    column.className = "ordering-live-team";
    const heading = document.createElement("h2");
    heading.textContent = name;
    const list = document.createElement("ol");
    round.teamOrders[teamIndex].forEach((id) => {
      const item = document.createElement("li");
      item.textContent = itemText(id, round);
      list.append(item);
    });
    column.append(heading, list);
    columns.append(column);
  });
  const actions = document.createElement("div");
  actions.className = "ordering-actions";
  actions.append(
    privateSolutionToggle(tr("Teams ansehen")),
    button(tr("Antworten sperren"), "primary-button", () => request("lock")),
    button(tr("Runde abbrechen"), "danger-button", confirmCancel),
  );
  content.replaceChildren(timer, connected, columns, actions);
}

function teamColumn(round: Api.OrderRound, teamIndex: number) {
  const column = document.createElement("section");
  column.className = "ordering-result-column";
  column.style.setProperty("--ordering-count", String(round.correctItems.length));
  const heading = document.createElement("h2");
  heading.innerHTML = `<span></span><strong></strong>`;
  heading.querySelector<HTMLElement>("span")!.textContent = orderingState.teams[teamIndex];
  heading.querySelector<HTMLElement>("strong")!.textContent = round.pointsRevealed
    ? `+${formatInteger(round.roundPoints[teamIndex])}`
    : "";
  column.append(heading);
  const correct = round.correctItems.map((item) => item.id);
  round.teamOrders[teamIndex].forEach((id, slot) => {
    const cell = document.createElement("div");
    cell.className = "ordering-result-cell";
    const revealed = round.revealed.includes(slot);
    if (revealed && round.scoringMode === "exact")
      cell.classList.add(id === correct[slot] ? "correct" : "wrong");
    if (revealed && round.scoringMode === "relative") cell.classList.add("relative-revealed");
    const label = document.createElement("span");
    label.className = "ordering-cell-text";
    label.textContent = itemText(id, round);
    cell.append(label);
    if (revealed && round.scoringMode === "relative" && round.pointsRevealed) {
      const points = document.createElement("strong");
      points.className = `ordering-row-points${round.phase === "distributed" ? " settled" : ""}`;
      const value = round.rowPoints[teamIndex][slot];
      if (value === 0) points.classList.add("zero");
      points.textContent = `+${formatInteger(value)}`;
      cell.append(points);
    }
    column.append(cell);
  });
  return column;
}

function renderResults(round: Api.OrderRound) {
  const allRevealed = round.revealed.length === round.correctItems.length;
  setStatus(round.prompt);
  const layout = document.createElement("div");
  layout.className = "ordering-results-layout";
  const board = document.createElement("div");
  board.className = "ordering-results";
  const split = Math.ceil(orderingState.teams.length / 2);
  const left = document.createElement("div");
  left.className = "ordering-result-side";
  const right = document.createElement("div");
  right.className = "ordering-result-side";
  orderingState.teams.forEach((_, index) => (index < split ? left : right).append(teamColumn(round, index)));
  const solution = document.createElement("section");
  solution.className = "ordering-result-column ordering-solution";
  solution.style.setProperty("--ordering-count", String(round.correctItems.length));
  const title = document.createElement("h2");
  if (privateSolutionPreview) {
    const label = document.createElement("span");
    label.textContent = tr("Richtige Reihenfolge");
    const privateLabel = document.createElement("strong");
    privateLabel.textContent = tr("Nur Spielleitung");
    title.append(label, privateLabel);
    solution.classList.add("private-preview");
  } else {
    title.textContent = tr("Richtige Reihenfolge");
  }
  solution.append(title);
  round.correctItems.forEach((item, slot) => {
    const revealed = round.revealed.includes(slot);
    const privatelyVisible = privateSolutionPreview && !revealed;
    const control = button(
      "",
      `ordering-result-cell solution-cell${revealed ? " revealed" : ""}${privatelyVisible ? " private-preview" : ""}`,
      () => request("reveal", { slot }),
      revealed || privatelyVisible || round.phase === "distributed",
    );
    const label = document.createElement("span");
    label.className = "ordering-cell-text";
    label.textContent = revealed || privatelyVisible ? item.text : tr("Position {1} aufdecken", slot + 1);
    control.append(label);
    solution.append(control);
  });
  board.append(left, solution, right);
  const mapQuestion =
    selectedQuestion || state.config!.games.ordering!.questions.find((item) => item.id === round.questionId);
  const mapItems = mapQuestion?.itemMaps
    ? round.correctItems.filter((item) => mapQuestion.itemMaps![item.text])
    : [];
  const mapActions = document.createElement("div");
  mapActions.className = "ordering-actions ordering-map-actions";
  mapItems.forEach((item) => {
    const active = visibleMapItem === item.text;
    const control = button(
      active ? tr("{1} ausblenden", item.text) : tr("{1} zeigen", item.text),
      active ? "primary-button" : "secondary-button",
      () => toggleMap(item.text),
    );
    control.setAttribute("aria-pressed", String(active));
    mapActions.append(control);
  });
  if (mapQuestion?.solutionImage) {
    const active = visibleMapItem === "__solution__";
    const control = button(
      active ? tr("Bild ausblenden") : tr("Bild zeigen"),
      active ? "primary-button" : "secondary-button",
      () => toggleMap("__solution__"),
    );
    control.setAttribute("aria-pressed", String(active));
    mapActions.append(control);
  }
  const actions = document.createElement("div");
  actions.className = "ordering-actions";
  if (round.phase === "active") {
    actions.append(
      privateSolutionToggle(tr("Teams ansehen")),
      button(tr("Antworten sperren"), "primary-button", () => request("lock")),
      button(tr("Runde abbrechen"), "danger-button", confirmCancel),
    );
  } else if (round.phase === "distributed") {
    actions.append(
      button(tr("Zurück zu den Fragen"), "primary-button", async () => {
        visibleMapItem = null;
        await publishOrdering(questionSelection(), null);
        await request("close");
      }),
    );
  } else {
    if (round.pointsRevealed) actions.append(button(tr("Punkte verteilen"), "primary-button", distribute));
    else
      actions.append(
        button(tr("Punkte anzeigen"), "primary-button", () => request("reveal-points"), !allRevealed),
      );
    actions.append(button(tr("Runde abbrechen"), "danger-button", confirmCancel));
  }
  const footer = document.createElement("div");
  footer.className = "ordering-results-footer";
  if (mapItems.length || mapQuestion?.solutionImage) footer.append(mapActions);
  if (round.phase !== "active" && !allRevealed)
    actions.prepend(privateSolutionToggle(tr("Ergebnisse ansehen")));
  footer.append(actions);
  layout.append(board, footer);
  content.replaceChildren(layout);
  fitResultText();
}

async function distribute() {
  const round = orderingState.round;
  if (!round) return;
  await commitSession({ action: "distribute", game: "ordering", roundId: round.id });
  renderScoreboard();
  await publishOrdering(questionSelection(), orderingMap());
}

async function confirmCancel(trigger: HTMLButtonElement) {
  const confirmed = await confirmAction({
    title: tr("Diese Runde abbrechen?"),
    message: tr("Alle für diese Frage eingereichten Reihenfolgen werden verworfen."),
    confirmLabel: tr("Runde abbrechen"),
    cancelLabel: tr("Runde fortsetzen"),
  });
  if (!confirmed) {
    trigger.disabled = false;
    return;
  }
  const snapshot = await request("cancel");
  selectedQuestion = null;
  selectedPreviewItems = [];
  visibleMapItem = null;
  render(snapshot);
  await publishOrdering(questionSelection(null), null);
}

function render(snapshot: Api.Ordering) {
  orderingState = snapshot;
  const round = snapshot.round;
  const nextRoundId = round?.id || null;
  if (nextRoundId !== privateSolutionRoundId) {
    privateSolutionRoundId = nextRoundId;
    privateSolutionPreview = false;
  }
  if (round && round.revealed.length === round.correctItems.length) privateSolutionPreview = false;
  headingTitle.textContent = round?.title || "Order Up";
  rulesButton.hidden = Boolean(round);
  if (!round && selectedQuestion) renderPreview();
  else if (!round) renderOverview();
  else if (round.phase === "active" && !privateSolutionPreview) renderActive(round);
  else renderResults(round);
}

export async function mount(element: HTMLElement, { showRules }: { showRules: () => Promise<void> }) {
  root = element;
  content = root.querySelector<HTMLElement>("#ordering-content")!;
  headingTitle = root.querySelector<HTMLElement>(".ordering-heading h1")!;
  statusLine = root.querySelector<HTMLElement>("#ordering-status")!;
  rulesButton = root.querySelector<HTMLButtonElement>("#ordering-rules-button")!;
  rulesButton.addEventListener("click", () =>
    showRules().catch((error) => setStatus(error instanceof Error ? error.message : String(error))),
  );
  orderingState = await readChannel("ordering");
  const questionCount = state.config!.games.ordering!.questions.length;
  const firstRevealVisit = await firstReveal("ordering");
  visibleQuestionCount = firstRevealVisit && !orderingState.round ? 0 : questionCount;
  selectedQuestion = null;
  selectedPreviewItems = [];
  visibleMapItem = null;
  await publishOrdering(questionSelection(null));
  render(orderingState);
  events = subscribeHostState("ordering", (snapshot) => {
    render(snapshot);
    if (!snapshot.round) publishOrdering(questionSelection()).catch(() => undefined);
  });
  const handleScoreChange = (event: Event) => {
    if ((event as CustomEvent).detail?.source !== "manual") {
      publishOrdering(questionSelection(), orderingMap()).catch(() => undefined);
    }
  };
  window.addEventListener("quiz-score-changed", handleScoreChange);
  ticker = window.setInterval(() => {
    const timer = content.querySelector<HTMLElement>(".ordering-timer");
    if (timer)
      setCountdown(
        timer,
        String(Math.max(0, Math.ceil((Number(timer.dataset.deadline) - Date.now()) / 1000))),
      );
  }, 200);
  resultFitObserver = new ResizeObserver(() => {
    fitResultText();
    schedulePreviewFit();
  });
  resultFitObserver.observe(content);
  return () => {
    events?.();
    clearInterval(ticker);
    cancelAnimationFrame(previewFitFrame);
    resultFitObserver?.disconnect();
    window.removeEventListener("quiz-score-changed", handleScoreChange);
  };
}

function publishOrdering(questionSelection: object | null = null, orderingMap: object | null = null) {
  return publishPresentation({ ...base("ordering"), questionSelection, orderingMap });
}
