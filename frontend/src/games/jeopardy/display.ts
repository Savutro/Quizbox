import type { AnimationContext, SceneContext } from "../../display/modules";
import type { Picture } from "../../media.js";
import { element } from "../../display/dom.js";
import { formatInteger } from "../../format-number.js";
import { scheduleTextFit } from "../../fit-text.js";
import { renderMedia } from "../../media.js";
import type { DisplaySnapshot } from "../../live-client";
import type { Presentation } from "../../contracts";
import { playBuzzerSound } from "../../display-sounds";

interface Board {
  categories: string[];
  values: number[];
  usedTiles: string[];
  highlightedTile: string | null;
  revealedCategoryCount: number;
}
interface Question {
  value: number;
  answerRevealed: boolean;
  question: string | null;
  answer: string | null;
  questionImage: Picture | null;
  answerImage: Picture | null;
  questionAudio: { label: string } | null;
  answerAudio: { label: string } | null;
}
export function jeopardyBoard(presentation: { board: Board }, root: HTMLElement) {
  const screen = element("section", "display-screen display-board-screen");
  screen.append(element("h1", "display-game-title", "Jeopardy"));
  const board = element("div", "display-board");
  const { categories, values, usedTiles, highlightedTile } = presentation.board;
  const revealedCount = presentation.board.revealedCategoryCount ?? categories.length;
  const previousCount =
    root.querySelector(".display-board")?.querySelectorAll(".display-category:not(.concealed)").length ??
    revealedCount;
  const used = new Set(usedTiles);
  board.style.gridTemplateColumns = `repeat(${categories.length}, minmax(0, 1fr))`;
  board.style.gridTemplateRows = `minmax(0, 1.1fr) repeat(${values.length}, minmax(0, 1fr))`;
  categories.forEach((category, index) => {
    const heading = element(
      "div",
      `display-category${index >= revealedCount ? " concealed" : ""}${index >= previousCount && index < revealedCount ? " newly-revealed" : ""}`,
      index < revealedCount ? category : "?",
    );
    heading.style.setProperty("--reveal-delay", `${Math.max(0, index - previousCount) * 80}ms`);
    board.append(heading);
  });
  values.forEach((value, row) =>
    categories.forEach((_, category) => {
      const tileId = `${category}:${row}`;
      const concealed = category >= revealedCount;
      const tile = element(
        "div",
        `display-tile${concealed ? " concealed" : ""}${!concealed && category >= previousCount ? " newly-revealed" : ""}${used.has(tileId) ? " used" : ""}${!concealed && highlightedTile === tileId ? " highlighted" : ""}`,
        concealed ? "" : formatInteger(value),
      );
      tile.style.setProperty("--reveal-delay", `${Math.max(0, category - previousCount) * 80}ms`);
      tile.dataset.tileId = tileId;
      board.append(tile);
    }),
  );
  screen.append(board);
  requestAnimationFrame(() => fitBoard(board, categories.length, values.length));
  return screen;
}

export function fitBoard(board: HTMLElement, columns: number, rows: number) {
  const columnWidth = board.clientWidth / columns;
  const rowHeight = board.clientHeight / (rows + 1.1);
  board.style.setProperty(
    "--category-font-size",
    `${Math.max(6, Math.min(21, columnWidth * 0.15, rowHeight * 0.32))}px`,
  );
  board.style.setProperty(
    "--tile-font-size",
    `${Math.max(8, Math.min(35, columnWidth * 0.27, rowHeight * 0.48))}px`,
  );
  board.style.setProperty(
    "--board-gap",
    `${Math.max(1, Math.min(5, columnWidth * 0.02, rowHeight * 0.04))}px`,
  );
  board.style.setProperty(
    "--cell-padding",
    `${Math.max(1, Math.min(12, columnWidth * 0.05, rowHeight * 0.1))}px`,
  );
}

export function jeopardyQuestion(presentation: { question: Question }) {
  const screen = element("section", "display-screen display-question");
  const content = element("div", "display-question-content");
  content.append(
    element("div", "display-question-value", `±${formatInteger(presentation.question.value)} Punkte`),
  );
  if (presentation.question.answerRevealed) {
    const answer = element("div", "display-media answer answer-only");
    renderMedia(answer, presentation.question.answer, presentation.question.answerImage, () =>
      scheduleTextFit(content),
    );
    if (presentation.question.answerAudio) {
      answer.append(element("div", "display-audio-label", `🎵 ${presentation.question.answerAudio.label}`));
    }
    content.append(answer);
  } else {
    const question = element("div", "display-media");
    renderMedia(question, presentation.question.question, presentation.question.questionImage, () =>
      scheduleTextFit(content),
    );
    if (presentation.question.questionAudio) {
      question.append(
        element("div", "display-audio-label", `🎵 ${presentation.question.questionAudio.label}`),
      );
    }
    content.append(question);
  }
  const buzzOrder = element("aside", "display-buzz-order");
  buzzOrder.setAttribute("aria-label", "Buzzer-Reihenfolge");
  buzzOrder.append(
    element("strong", "display-buzz-label", "Buzzer-Reihenfolge"),
    element("ol", "display-buzz-list"),
  );
  screen.append(content, buzzOrder);
  scheduleTextFit(content);
  return screen;
}

export const scenes = { "jeopardy-board": jeopardyBoard, "jeopardy-question": jeopardyQuestion };

export function sceneKey({ presentation }: SceneContext) {
  if (presentation.screen === "jeopardy-question") {
    return `${presentation.screen}:${presentation.question?.id}:${presentation.question?.answerRevealed ? "answer" : "question"}`;
  }
  return presentation.screen;
}
export const channel = "buzzer";
export function animation({ presentation, nextPresentation, root, awards: changes }: AnimationContext) {
  if (
    !presentation ||
    presentation.screen !== "jeopardy-question" ||
    nextPresentation.screen !== "jeopardy-question" ||
    presentation.question?.id !== nextPresentation.question?.id
  )
    return null;
  const awards = changes.filter(({ points }) => points !== 0);
  if (!awards.length) return null;
  const origin = root.querySelector<HTMLElement>(".display-question-value")?.getBoundingClientRect() || null;
  return { awards, origins: nextPresentation.teams.map(() => origin) };
}

export { transition, cancelTransition } from "./transition";
export function receive(previous: DisplaySnapshot | undefined, next: DisplaySnapshot) {
  const before = previous?.buzzer?.round;
  const current = next.buzzer?.round;
  const first =
    !!previous &&
    !!current?.buzzes.length &&
    (before?.questionId !== current.questionId || !before?.buzzes.length);
  if (first) playBuzzerSound();
  return first;
}
export function audio(presentation: Presentation) {
  const command = presentation.screen === "jeopardy-question" ? presentation.question?.audioCommand : null;
  if (!command) return;
  return {
    command,
    track:
      command.target === "answer" ? presentation.question.answerAudio : presentation.question.questionAudio,
  };
}
export function music({ presentation, snapshot }: SceneContext) {
  const buzzer = snapshot.buzzer;
  if (
    presentation.screen === "jeopardy-question" &&
    (presentation.question?.questionAudio || presentation.question?.answerAudio)
  )
    return "silent";
  if (presentation.screen === "jeopardy-question" && !presentation.question?.answerRevealed) {
    const round = buzzer?.round;
    const hasBuzz = round?.questionId === presentation.question?.id && Boolean(round.buzzes?.length);
    return hasBuzz ? "silent" : "tension";
  }
}
export function resize(root: HTMLElement, presentation: Presentation) {
  scheduleTextFit(root.querySelector<HTMLElement>(".display-question-content"));
  const board = root.querySelector<HTMLElement>(".display-board");
  if (board && presentation.board)
    fitBoard(board, presentation.board.categories.length, presentation.board.values.length);
}
export function update(root: HTMLElement, { presentation, snapshot }: SceneContext) {
  const buzzer = snapshot.buzzer;
  const order = root.querySelector<HTMLElement>(".display-buzz-order");
  const list = order?.querySelector<HTMLElement>(".display-buzz-list");
  const round = buzzer?.round;
  if (
    !order ||
    !list ||
    !presentation?.question ||
    round?.questionId !== presentation.question.id ||
    !round.buzzes.length
  ) {
    if (order) {
      order.hidden = true;
      scheduleTextFit(root.querySelector<HTMLElement>(".display-question-content"));
    }
    return;
  }
  const activePosition = round.buzzes.findIndex((entry) => entry.teamIndex === round.activeTeamIndex);
  list.style.setProperty("--team-count", String(Math.max(1, presentation.teams.length)));
  list.replaceChildren(
    ...round.buzzes.map((entry, index) => {
      const item = element("li", "", entry.teamName);
      item.classList.toggle("active", index === activePosition);
      item.classList.toggle("answered", activePosition === -1 ? true : index < activePosition);
      return item;
    }),
  );
  order.hidden = false;
  scheduleTextFit(root.querySelector<HTMLElement>(".display-question-content"));
}
