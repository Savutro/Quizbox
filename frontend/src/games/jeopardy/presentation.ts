import { board as boardState } from "./progress";
import { base, publishPresentation } from "../../presentation-host";
import type * as Api from "../../contracts";
import { state } from "../../store";
let jeopardyAudioCommand: Api.AudioCommand | null = null;
function media(image: import("../../media").Picture | undefined) {
  return image ? { src: image.src, alt: image.alt } : null;
}

function audio(track: Api.Track | undefined) {
  return track ? { src: track.src, label: track.label } : null;
}

export function commandJeopardyAudio(action: string, target: string | null = null) {
  jeopardyAudioCommand = { id: crypto.randomUUID(), action, target };
  return publishJeopardy();
}

export function publishJeopardy(highlightedTile: string | null = null) {
  if (!boardState.activeQuestion) {
    return publishPresentation({
      ...base("jeopardy-board"),
      board: {
        categories: state.config!.games.jeopardy!.categories.map(({ name }) => name),
        revealedCategoryCount: boardState.visibleCategories,
        values: [...state.config!.games.jeopardy!.values],
        usedTiles: Array.from(boardState.usedTiles).sort(),
        highlightedTile,
      },
    });
  }
  const { categoryIndex, rowIndex, answerRevealed } = boardState.activeQuestion;
  const item = state.config!.games.jeopardy!.categories[categoryIndex].questions[rowIndex];
  return publishPresentation({
    ...base("jeopardy-question"),
    question: {
      id: `${categoryIndex}:${rowIndex}`,
      value: state.config!.games.jeopardy!.values[rowIndex],
      question: typeof item.question === "string" ? item.question : null,
      questionImage: media(item.questionImage),
      questionAudio: audio(item.questionAudio),
      answerRevealed,
      answer: answerRevealed && typeof item.answer === "string" ? item.answer : null,
      answerImage: answerRevealed ? media(item.answerImage) : null,
      answerAudio: answerRevealed ? audio(item.answerAudio) : null,
      audioCommand: jeopardyAudioCommand,
    },
  });
}
