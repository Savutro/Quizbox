import { setQuizText } from "../../quiz-text";
import { tr } from "../../i18n.js";
import { setCountdown, timerControl, timerSeconds } from "../../components/timer";
import type * as Api from "../../contracts";
import { base, publishPresentation } from "../../presentation-host";
import { firstReveal, state, commitSession } from "../../store.js";
import { renderScoreboard } from "../../scoreboard.js";
import { formatInteger } from "../../format-number.js";
import { readChannel } from "../../slot-api.js";
import { confirmAction } from "../../confirm-dialog.js";
import { subscribeHostState } from "../../host/live-state.js";
import { moduleCommands } from "../control-state.js";
import { word } from "../words";
import { listingPlacementPoints } from "../../listing-points.js";

let visibleQuestionCount = 0;
let root: HTMLElement;
let content: HTMLElement;
let statusLine: HTMLElement;
let listingState: Api.Listing;
let events: () => void;
let ticker: number;
let selectedQuestion: Api.ListTask | null = null;
let rulesButton: HTMLButtonElement;

function questionSelection(highlightedQuestionId = selectedQuestion?.id || null) {
  return {
    questions: state.config!.games.listing!.questions.map(({ id, displayCategory }) => ({
      id,
      displayCategory,
      completed: listingState?.completedQuestionIds.includes(id) || false,
    })),
    highlightedQuestionId,
    revealedQuestionCount: visibleQuestionCount,
    selectedQuestion: selectedQuestion
      ? {
          id: selectedQuestion.id,
          title: selectedQuestion.title,
          prompt: selectedQuestion.prompt,
        }
      : null,
  };
}

function publishQuestionSelection(highlightedQuestionId: string | null) {
  publishListing(questionSelection(highlightedQuestionId)).catch(() => undefined);
}

const request = moduleCommands("listing", render);

function setStatus(message = "") {
  setQuizText(statusLine, message);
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
  setQuizText(element, label);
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

function renderOverview() {
  setStatus(tr("Wählt eine Aufgabe aus."));
  const revealActions = document.createElement("div");
  revealActions.className = "listing-reveal-actions";
  const questionCount = state.config!.games.listing!.questions.length;
  async function revealQuestions(count: number) {
    const previous = visibleQuestionCount;
    visibleQuestionCount = Math.min(questionCount, count);
    try {
      await publishListing(questionSelection(null));
    } catch (error) {
      visibleQuestionCount = previous;
      renderOverview();
      throw error;
    }
    renderOverview();
  }
  revealActions.append(
    Object.assign(document.createElement("span"), {
      textContent: tr("{1} von {2} Kategorien auf dem Display", visibleQuestionCount, questionCount),
    }),
    button(
      tr("Nächste Kategorie zeigen"),
      "secondary-button",
      () => revealQuestions(visibleQuestionCount + 1),
      visibleQuestionCount >= questionCount,
    ),
    button(
      tr("Alle Kategorien zeigen"),
      "secondary-button",
      () => revealQuestions(questionCount),
      visibleQuestionCount >= questionCount,
    ),
  );
  const grid = document.createElement("div");
  grid.className = "listing-question-grid question-picker";
  state.config!.games.listing!.questions.forEach((question) => {
    const complete = listingState.completedQuestionIds.includes(question.id);
    const card = button(
      question.displayCategory,
      `listing-question-card${complete ? " completed" : ""}`,
      async (trigger) => {
        if (complete) {
          trigger.disabled = false;
          return;
        }
        selectedQuestion = question;
        visibleQuestionCount = questionCount;
        renderPreview();
        await publishListing(questionSelection(question.id));
      },
    );
    if (complete) {
      card.title = tr("Erneut freischalten");

      card.setAttribute(
        "aria-label",
        tr("{1}, abgeschlossen. Erneut freischalten.", question.displayCategory),
      );
      const reopen = async (event: Event) => {
        event.preventDefault();
        try {
          await request("reopen-question", { questionId: question.id });
          setStatus(tr("{1} kann erneut gespielt werden.", question.title));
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
  setStatus(tr("Der Timer startet sofort."));
  const preview = document.createElement("section");
  preview.className = "listing-preview";
  const title = document.createElement("h2");
  setQuizText(title, question.title);
  const prompt = document.createElement("p");
  prompt.className = "listing-preview-prompt";
  setQuizText(prompt, question.prompt);
  const details = document.createElement("p");
  details.textContent =
    word("rankBonus") +
    " · " +
    listingPlacementPoints(state.teams.length, state.config!.games.listing!.maxPoints).join(" / ");
  const timer = timerControl(question.timeLimitSeconds, "listing");
  const actions = document.createElement("div");
  actions.className = "listing-actions";
  actions.append(
    button(tr("Starten"), "primary-button", () =>
      request("start", {
        question: { id: question.id, timeLimitSeconds: timerSeconds(timer.input) },
      }),
    ),
    button(tr("Zurück"), "secondary-button", async () => {
      selectedQuestion = null;
      renderOverview();
      await publishListing(questionSelection(null));
    }),
  );
  preview.append(title, prompt, details, timer.label, actions);
  content.replaceChildren(preview);
}

function renderActive(round: Api.ListRound) {
  const timer = document.createElement("output");
  timer.className = "listing-timer";
  timer.dataset.deadline = String(round.deadlineAt);
  setCountdown(timer, String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000))));
  setStatus(
    tr(
      "{1} Teams verbunden · {2} von {3} abgegeben",
      listingState.connectedTeamCount,
      round.submittedCount,
      listingState.teams.length,
    ),
  );
  const panel = document.createElement("section");
  panel.className = "listing-live";
  const title = document.createElement("h2");
  setQuizText(title, round.prompt);
  const teams = document.createElement("div");
  teams.className = "listing-team-statuses";
  listingState.teams.forEach((name, index) => {
    const row = document.createElement("div");
    row.className = round.submitted[index] ? "submitted" : "";
    const count = round.drafts[index]?.length || 0;
    row.textContent = tr(
      "{1}: {2} Einträge{3}",
      name,
      count,
      round.submitted[index] ? tr(" · abgegeben") : "",
    );
    teams.append(row);
  });
  const actions = document.createElement("div");
  actions.className = "listing-actions";
  actions.append(
    button(tr("Jetzt auswerten"), "primary-button", () => request("lock")),
    button(tr("Runde abbrechen"), "danger-button", confirmCancel),
  );
  panel.append(title, timer, teams, actions);
  content.replaceChildren(panel);
}

async function confirmCancel(trigger: HTMLButtonElement) {
  const confirmed = await confirmAction({
    title: tr("Diese Runde abbrechen?"),
    message: tr("Alle eingereichten Begriffe dieser Runde werden verworfen."),
    confirmLabel: tr("Runde abbrechen"),
    cancelLabel: tr("Runde fortsetzen"),
  });
  if (!confirmed) {
    trigger.disabled = false;
    return;
  }
  const snapshot = await request("cancel");
  selectedQuestion = null;
  render(snapshot);
  await publishListing(questionSelection(null));
}

function renderReview(round: Api.ListRound) {
  const review = round.review;
  const points = review.items.reduce(
    (total, item) => total + (item.decision === 1 ? 1 : item.decision === -1 ? -1 : 0),
    0,
  );
  setStatus(tr("Bewertet alle Begriffe des Teams."));
  const panel = document.createElement("section");
  panel.className = "listing-review";
  const header = document.createElement("header");
  header.className = "listing-review-header";
  const heading = document.createElement("div");
  const eyebrow = document.createElement("p");
  eyebrow.className = "listing-review-progress";
  eyebrow.textContent = tr("Team {1} von {2}", review.teamPosition + 1, review.teamTotal);
  const team = document.createElement("h2");
  team.textContent = listingState.teams[review.teamIndex];
  const counter = document.createElement("strong");
  counter.className = "listing-review-counter";
  const countValue = document.createElement("span");
  countValue.className = "listing-review-counter-value";
  countValue.textContent = String(points);
  const countLabel = document.createElement("span");
  countLabel.className = "listing-review-counter-label";
  countLabel.textContent = tr("gültig");
  counter.setAttribute("aria-label", tr("{1} gültige Begriffe", points));
  counter.append(countValue, countLabel);
  heading.append(eyebrow, team);
  header.append(heading, counter);

  const teamTabs = document.createElement("nav");
  teamTabs.className = "listing-review-teams";
  teamTabs.setAttribute("aria-label", tr("Teams in der Prüfung"));
  review.teams.forEach((summary) => {
    const tab = button(
      listingState.teams[summary.teamIndex],
      `listing-review-team-tab${summary.teamIndex === review.teamIndex ? " active" : ""}`,
      () => request("review-team", { teamIndex: summary.teamIndex }),
    );
    tab.setAttribute("aria-current", summary.teamIndex === review.teamIndex ? "page" : "false");
    teamTabs.append(tab);
  });

  const answers = document.createElement("div");
  answers.className = "listing-review-grid";
  review.items.forEach((item) => {
    const card = document.createElement("article");
    card.className = `listing-review-item ${decisionClass(item.decision)}`;
    const answer = document.createElement("p");
    answer.className = "listing-review-answer";
    answer.textContent = item.text;
    const controls = document.createElement("div");
    controls.className = "listing-decision-actions";
    for (const [impact, label, className, description] of [
      [1, "+1", "listing-accept", "richtig"],
      [0, "0", "listing-reject-neutral", tr("falsch ohne Abzug")],
      [-1, "−1", "listing-reject", tr("falsch mit Abzug")],
    ] as const) {
      const selected = item.decision === impact;
      const control = button(label, `${className}${selected ? " selected" : ""}`, () =>
        request("decide", { itemId: item.itemId, countImpact: impact }),
      );
      control.setAttribute(
        "aria-label",
        `${item.text}: ${description}, ${label} ${selected ? tr("ausgewählt") : "setzen"}`,
      );
      control.setAttribute("aria-pressed", String(selected));
      controls.append(control);
    }
    card.append(answer, controls);
    answers.append(card);
  });

  const navigation = document.createElement("div");
  navigation.className = "listing-actions";
  const previous = review.teams[review.teamPosition - 1]?.teamIndex;
  const next = review.teams[review.teamPosition + 1]?.teamIndex;
  navigation.append(
    button(
      tr("← Vorheriges Team"),
      "secondary-button",
      () => request("review-team", { teamIndex: previous }),
      previous === undefined,
    ),
    button(
      tr("Nächstes Team →"),
      "secondary-button",
      () => request("review-team", { teamIndex: next }),
      next === undefined,
    ),
    button(
      tr("Prüfung abschliessen"),
      "primary-button",
      () => request("finish-review"),
      review.decidedCount < review.total,
    ),
    button(tr("Runde abbrechen"), "danger-button", confirmCancel),
  );
  panel.append(header, teamTabs, answers, navigation);
  content.replaceChildren(panel);
}

function decisionClass(decision: number | null) {
  if (decision === 1) return "decision-positive";
  if (decision === -1) return "decision-negative";
  if (decision === 0) return "decision-neutral";
  return "decision-pending";
}

function resultTable(round: Api.ListRound) {
  const table = document.createElement("div");
  table.className = "listing-results";
  [...round.results]
    .sort((a, b) => a.place - b.place || a.teamIndex - b.teamIndex)
    .forEach((result) => {
      const row = document.createElement("div");
      row.className = "listing-result-row";
      const place = document.createElement("strong");
      place.textContent = `${result.place}.`;
      const name = document.createElement("span");
      name.textContent = listingState.teams[result.teamIndex];
      const count = document.createElement("span");
      count.textContent = tr("{1} gültig", result.acceptedCount);
      const points = document.createElement("strong");
      points.textContent = `+${formatInteger(result.points)}`;
      row.append(place, name, count, points);
      table.append(row);
    });
  return table;
}

function renderRanking(round: Api.ListRound) {
  setStatus(round.phase === "distributed" ? tr("Punkte wurden verteilt.") : tr("Ergebnisse bereit."));
  const panel = document.createElement("section");
  panel.className = "listing-result-panel";
  const title = document.createElement("h2");
  setQuizText(title, tr("Rangliste"));
  const actions = document.createElement("div");
  actions.className = "listing-actions";
  if (round.phase === "distributed") {
    actions.append(button(tr("Zurück zu den Aufgaben"), "primary-button", () => request("close")));
  } else {
    actions.append(
      button(tr("Punkte verteilen"), "primary-button", distribute),
      button(tr("Runde abbrechen"), "danger-button", confirmCancel),
    );
  }
  panel.append(title, resultTable(round), actions);
  content.replaceChildren(panel);
}

function renderResults(round: Api.ListRound) {
  renderRanking(round);
}

async function distribute() {
  const round = listingState.round;
  if (!round) return;
  await commitSession({ action: "distribute", game: "listing", roundId: round.id });
  renderScoreboard();
  await publishListing(questionSelection());
}

function render(snapshot: Api.Listing) {
  listingState = snapshot;
  const round = snapshot.round;
  setQuizText(root.querySelector<HTMLElement>(".listing-heading h1")!, round?.title || "List It");
  rulesButton.hidden = Boolean(round);
  if (!round && selectedQuestion) renderPreview();
  else if (!round) renderOverview();
  else if (round.phase === "active") renderActive(round);
  else if (round.phase === "review") renderReview(round);
  else renderResults(round);
}

export async function mount(element: HTMLElement, { showRules }: { showRules: () => Promise<void> }) {
  root = element;
  content = root.querySelector<HTMLElement>("#listing-content")!;
  statusLine = root.querySelector<HTMLElement>("#listing-status")!;
  rulesButton = root.querySelector<HTMLButtonElement>("#listing-rules-button")!;
  rulesButton.addEventListener("click", () =>
    showRules().catch((error) => setStatus(error instanceof Error ? error.message : String(error))),
  );
  selectedQuestion = null;
  listingState = await readChannel("listing");
  const questionCount = state.config!.games.listing!.questions.length;
  const firstRevealVisit = await firstReveal("listing");
  visibleQuestionCount = firstRevealVisit && !listingState.round ? 0 : questionCount;
  await publishListing(questionSelection(null));
  render(listingState);
  events = subscribeHostState("listing", (snapshot) => {
    render(snapshot);
    if (!snapshot.round) publishListing(questionSelection()).catch(() => undefined);
  });
  const scoreListener = (event: Event) => {
    if ((event as CustomEvent).detail?.source !== "manual")
      publishListing(questionSelection()).catch(() => undefined);
  };
  window.addEventListener("quiz-score-changed", scoreListener);
  ticker = window.setInterval(() => {
    const timer = content.querySelector<HTMLElement>(".listing-timer");
    if (timer)
      setCountdown(
        timer,
        String(Math.max(0, Math.ceil((Number(timer.dataset.deadline) - Date.now()) / 1000))),
      );
  }, 200);
  return () => {
    events?.();
    clearInterval(ticker);
    window.removeEventListener("quiz-score-changed", scoreListener);
  };
}

function publishListing(questionSelection: object | null = null) {
  return publishPresentation({ ...base("listing"), questionSelection });
}
