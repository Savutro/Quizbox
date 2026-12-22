import { tr } from "../../i18n.js";
import { setCountdown } from "../../components/timer";
import type { AnimationContext, SceneContext } from "../../display/modules";
import { element } from "../../display/dom.js";
import { formatInteger } from "../../format-number.js";
import type { Selection, GameState, TimedRound } from "../../display/types.js";
interface Round extends TimedRound {
  submittedCount: number;
  review?: {
    teamIndex: number;
    teamPosition: number;
    teamTotal: number;
    items: { text: string; decision: number | boolean | null }[];
  };
  results?: { place: number; teamIndex: number; points: number; acceptedCount: number }[];
}
export function listing(
  presentation: { questionSelection?: Selection },
  root: HTMLElement,
  listingState: GameState<Round>,
) {
  const screen = element("section", "display-screen module-surface listing display-listing");
  const round = listingState?.round;
  if (!round) {
    const selection = presentation.questionSelection;
    const content = element("div", "display-listing-selection");
    content.append(element("h1", "", "List It"));
    if (selection?.selectedQuestion) {
      const preview = element("section", "display-listing-question-preview");
      preview.append(
        element("h2", "", selection.selectedQuestion.title),
        element("p", "", selection.selectedQuestion.prompt),
      );
      content.append(preview);
      screen.append(content);
    } else if (selection?.questions?.length) {
      const grid = element("div", "display-listing-question-grid question-picker");
      const revealedCount = selection.revealedQuestionCount ?? selection.questions.length;
      const previousCount =
        root
          .querySelector(".display-listing-question-grid")
          ?.querySelectorAll(".display-listing-question-card:not(.concealed)").length ?? revealedCount;
      selection.questions.forEach((question, index) => {
        const concealed = index >= revealedCount;
        const card = element(
          "div",
          `display-listing-question-card${concealed ? " concealed" : ""}${!concealed && index >= previousCount ? " newly-revealed" : ""}`,
          concealed ? "?" : question.displayCategory,
        );
        card.style.setProperty("--reveal-delay", `${Math.max(0, index - previousCount) * 80}ms`);
        card.classList.toggle("completed", !concealed && question.completed);
        card.classList.toggle("highlighted", !concealed && selection.highlightedQuestionId === question.id);
        grid.append(card);
      });
      content.append(grid);
      screen.append(content);
    } else {
      content.append(element("p", "", tr("Macht euch bereit für die nächste Aufgabe.")));
      screen.append(content);
    }
    return screen;
  }
  if (round.phase === "active") {
    const content = element("div", "display-listing-active");
    const timer = element("output", "display-listing-timer");
    setCountdown(timer, String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000))));
    timer.dataset.deadline = String(round.deadlineAt);
    content.append(
      element("h1", "", round.title),
      element("p", "display-listing-prompt", round.prompt),
      timer,
      element(
        "p",
        "display-listing-progress",
        tr("{1} von {2} Teams haben abgegeben", round.submittedCount, listingState.teams.length),
      ),
    );
    screen.append(content);
    return screen;
  }
  if (round.phase === "review" && round.review) {
    const content = element("div", "display-listing-review");
    const points = round.review.items.reduce(
      (total, item) => total + (item.decision === 1 ? 1 : item.decision === -1 ? -1 : 0),
      0,
    );
    const header = element("header", "display-listing-review-header");
    const title = element("div", "");
    title.append(
      element(
        "p",
        "display-listing-review-progress",
        tr("Team {1} von {2}", round.review.teamPosition + 1, round.review.teamTotal),
      ),
      element("h1", "display-listing-team", listingState.teams[round.review.teamIndex]),
    );
    const score = element("strong", "display-listing-review-count");
    score.setAttribute("aria-label", tr("{1} gültige Begriffe", points));
    score.append(
      element("span", "display-listing-review-count-value", String(points)),
      element("span", "display-listing-review-count-label", tr("gültig")),
    );
    header.append(title, score);
    const answers = element("div", "display-listing-review-grid");
    round.review.items.forEach((item) => {
      let state = "pending";
      if (item.decision === 1 || item.decision === true) state = "positive";
      else if (item.decision === -1) state = "negative";
      else if (item.decision === 0 || item.decision === false) state = "neutral";
      const card = element("article", `display-listing-review-item decision-${state}`);
      card.append(element("span", "display-listing-review-answer", item.text));
      answers.append(card);
    });
    content.append(header, answers);
    screen.append(content);
    return screen;
  }
  const content = element("div", "display-listing-results");
  content.append(element("h1", "", tr("Rangliste")));
  const rows = element("div", "display-listing-result-rows");
  [...(round.results || [])]
    .sort((a, b) => a.place - b.place || a.teamIndex - b.teamIndex)
    .forEach((result) => {
      const row = element("section", "display-listing-result-row");
      row.dataset.teamIndex = String(result.teamIndex);
      row.append(
        element("strong", "display-listing-place", `${result.place}.`),
        element("span", "display-listing-result-team", listingState.teams[result.teamIndex]),
        element("span", "display-listing-count", tr("{1} gültig", result.acceptedCount)),
        element("strong", "display-listing-points", `+${formatInteger(result.points)}`),
      );
      rows.append(row);
    });
  content.append(rows);
  screen.append(content);
  return screen;
}

export const scenes = { listing };

export function sceneKey({ presentation, snapshot }: SceneContext) {
  if (presentation.screen === "listing") {
    const round = snapshot.listing?.round;
    if (!round)
      return `listing:waiting:${presentation.questionSelection?.selectedQuestion?.id || "overview"}`;
    if (round.phase === "review") return `listing:${round.id}:review:${round.review?.teamIndex ?? 0}`;
    if (["results", "distributed"].includes(round.phase)) {
      const resultView = round.resultView;
      return `listing:${round.id}:results:${resultView?.mode || "ranking"}:${resultView?.teamPosition ?? 0}`;
    }
    return `listing:${round.id}:${round.phase}`;
  }
  return presentation.screen;
}
const animatedListingRounds = new Set<string>();
export function animation({
  presentation,
  nextPresentation,
  root,
  awards: changes,
  snapshot,
}: AnimationContext) {
  const round = snapshot.listing?.round;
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
  const awards = changes;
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
