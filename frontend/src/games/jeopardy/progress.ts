import { tr } from "../../i18n.js";
import type { QuizConfig, SavedState } from "../../host/types";
export const board = {
  activeQuestion: null as SavedState["activeQuestion"],
  usedTiles: new Set<string>(),
  visibleCategories: 0,
};
export function restore(saved?: SavedState) {
  board.activeQuestion = saved?.activeQuestion ? { ...saved.activeQuestion } : null;
  board.usedTiles = new Set(saved?.usedTiles);
  board.visibleCategories = 0;
}
export function snapshot() {
  return {
    usedTiles: [...board.usedTiles],
    activeQuestion: board.activeQuestion ? { ...board.activeQuestion } : null,
  };
}
export function validate(saved: SavedState, config: QuizConfig | null) {
  if (!Array.isArray(saved.usedTiles))
    throw new Error(tr("Das gespeicherte Spiel enthält ungültige verwendete Fragen."));
  const jeopardy = config?.games.jeopardy;
  saved.usedTiles.forEach((tileId) => {
    if (typeof tileId !== "string" || !/^\d+:\d+$/.test(tileId))
      throw new Error(tr("Das gespeicherte Spiel enthält eine ungültige Frage-ID."));
    const [categoryIndex, rowIndex] = tileId.split(":").map(Number);
    if (!jeopardy || categoryIndex >= jeopardy.categories.length || rowIndex >= jeopardy.values.length) {
      throw new Error(tr("Das gespeicherte Spiel verweist auf eine Frage, die nicht mehr existiert."));
    }
  });
  if (saved.activeQuestion !== null) {
    const active = saved.activeQuestion;
    if (
      !active ||
      !Number.isInteger(active.categoryIndex) ||
      !Number.isInteger(active.rowIndex) ||
      typeof active.answerRevealed !== "boolean" ||
      !jeopardy ||
      active.categoryIndex < 0 ||
      active.categoryIndex >= jeopardy.categories.length ||
      active.rowIndex < 0 ||
      active.rowIndex >= jeopardy.values.length
    ) {
      throw new Error(tr("Das gespeicherte Spiel enthält eine ungültige aktive Frage."));
    }
  }
}
