import { tr } from "../../i18n.js";
import { setCountdown } from "../../components/timer";
import type { AnimationContext, SceneContext } from "../../display/modules";
import { element } from "../../display/dom.js";
import { formatInteger } from "../../format-number.js";
import { scheduleTextFit } from "../../fit-text.js";
import type { Picture } from "../../media.js";
import type { Selection, GameState, TimedRound } from "../../display/types.js";
interface Item {
  id: string;
  text: string;
}
interface Round extends TimedRound {
  shuffledItems: Item[];
  teamOrders: string[][];
  revealed: number[];
  revealedItems: (Item | null)[];
  scoringMode: "relative" | "exact";
  pointsRevealed: boolean;
  rowPoints: number[][];
  roundPoints: number[];
}
interface Presentation {
  questionSelection?: Selection;
  orderingMap?: { image: Picture; label: string };
}
export function ordering(presentation: Presentation, root: HTMLElement, orderingState: GameState<Round>) {
  const screen = element("section", "display-screen module-surface ordering display-ordering");
  const round = orderingState?.round;
  if (!round) {
    const selection = presentation.questionSelection;
    const content = element("div", "display-ordering-selection");
    content.append(element("h1", "", "Order Up"));
    if (selection?.selectedQuestion) {
      const preview = element("section", "display-ordering-question-preview");
      preview.append(
        element("h2", "", selection.selectedQuestion.title),
        element("p", "", selection.selectedQuestion.prompt),
      );
      const items = element("div", "display-ordering-preview-items");
      selection.selectedQuestion.items.forEach((item) => {
        items.append(element("div", "display-ordering-preview-item", item));
      });
      preview.append(items);
      content.append(preview);
      screen.append(content);
    } else if (selection?.questions?.length) {
      const grid = element("div", "display-ordering-question-grid question-picker");
      const revealedCount = selection.revealedQuestionCount ?? selection.questions.length;
      const previousCount =
        root
          .querySelector(".display-ordering-question-grid")
          ?.querySelectorAll(".display-ordering-question-card:not(.concealed)").length ?? revealedCount;
      selection.questions.forEach((question, index) => {
        const concealed = index >= revealedCount;
        const card = element(
          "div",
          `display-ordering-question-card${concealed ? " concealed" : ""}${!concealed && index >= previousCount ? " newly-revealed" : ""}`,
          concealed ? "?" : question.title,
        );
        card.style.setProperty("--reveal-delay", `${Math.max(0, index - previousCount) * 80}ms`);
        card.classList.toggle("completed", !concealed && question.completed);
        card.classList.toggle("highlighted", !concealed && selection.highlightedQuestionId === question.id);
        grid.append(card);
      });
      content.append(grid);
      screen.append(content);
    } else {
      content.append(element("p", "", tr("Macht euch bereit für die nächste Herausforderung.")));
      screen.append(content);
    }
    return screen;
  }
  if (round.phase === "active") {
    const content = element("div", "display-ordering-active");
    const timer = element("output", "display-ordering-timer");
    timer.dataset.deadline = String(round.deadlineAt);
    setCountdown(timer, String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000))));
    content.append(
      element("h1", "", round.title),
      element("p", "display-ordering-prompt", round.prompt),
      timer,
      element(
        "p",
        "display-ordering-connected",
        tr("{1} von {2} Teams verbunden", orderingState.connectedTeamCount, orderingState.teams.length),
      ),
    );

    screen.append(content);
    return screen;
  }
  const heading = element("header", "display-ordering-heading");
  heading.append(element("h1", "", round.title), element("p", "", round.prompt));
  const board = element("div", "display-ordering-results");
  const split = Math.ceil(orderingState.teams.length / 2);
  const left = element("div", "display-ordering-side");
  const right = element("div", "display-ordering-side");
  const itemNames = new Map(round.shuffledItems.map((item) => [item.id, item.text]));
  orderingState.teams.forEach((name, teamIndex) => {
    const column = element("section", "display-ordering-column");
    column.dataset.teamIndex = String(teamIndex);
    column.style.setProperty("--ordering-count", String(round.teamOrders[teamIndex].length));
    const title = element("h2");
    title.append(
      element("span", "", name),
      element("strong", "", round.pointsRevealed ? `+${formatInteger(round.roundPoints[teamIndex])}` : ""),
    );
    column.append(title);
    round.teamOrders[teamIndex].forEach((id, slot) => {
      const revealed = round.revealed.includes(slot);
      const correct = revealed && id === round.revealedItems[slot]?.id;
      const resultClass = revealed
        ? round.scoringMode === "relative"
          ? " relative-revealed"
          : correct
            ? " correct"
            : " wrong"
        : "";
      const cell = element("div", `display-ordering-cell${resultClass}`);
      cell.append(element("span", "display-ordering-cell-text", itemNames.get(id)));
      if (revealed && round.scoringMode === "relative" && round.pointsRevealed) {
        const value = round.rowPoints[teamIndex][slot];
        cell.append(
          element(
            "strong",
            `display-ordering-row-points${value === 0 ? " zero" : ""}${round.phase === "distributed" ? " settled" : ""}`,
            `+${formatInteger(value)}`,
          ),
        );
      }
      column.append(cell);
    });
    (teamIndex < split ? left : right).append(column);
  });
  const solution = element("section", "display-ordering-column display-ordering-solution");
  solution.style.setProperty("--ordering-count", String(round.revealedItems.length));
  solution.append(element("h2", "", tr("Richtige Reihenfolge")));
  round.revealedItems.forEach((item, slot) => {
    const cell = element("div", `display-ordering-cell${item ? " revealed" : " hidden-answer"}`);
    cell.append(element("span", "display-ordering-cell-text", item?.text || tr("Antwort {1}", slot + 1)));
    solution.append(cell);
  });
  board.append(left, solution, right);
  if (presentation.orderingMap && round.phase !== "active") {
    const overlay = element("section", "display-ordering-map");
    const image = element("img");
    image.src = presentation.orderingMap.image.src;
    image.alt = presentation.orderingMap.image.alt;
    overlay.append(element("h2", "", presentation.orderingMap.label), image);
    screen.append(heading, overlay);
  } else {
    screen.append(heading, board);
    board.querySelectorAll(".display-ordering-cell").forEach((cell) => {
      scheduleTextFit(cell, ".display-ordering-cell-text", { maxHeightRatio: 0.28 });
    });
  }
  return screen;
}

export const scenes = { ordering };

export function sceneKey({ presentation, snapshot }: SceneContext) {
  if (presentation.screen === "ordering") {
    const round = snapshot.ordering?.round;
    const view = !round ? "waiting" : round.phase === "active" ? "active" : "results";
    return `ordering:${round?.id || "none"}:${view}`;
  }
  return presentation.screen;
}
const animatedOrderingRounds = new Set<string>();
export function animation({
  presentation,
  nextPresentation,
  root,
  awards: changes,
  snapshot,
}: AnimationContext) {
  const round = snapshot.ordering?.round;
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
  const awards = changes;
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

export function resize(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(".display-ordering-cell").forEach((cell) => {
    scheduleTextFit(cell, ".display-ordering-cell-text", { maxHeightRatio: 0.28 });
  });
}
