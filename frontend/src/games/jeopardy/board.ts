import { scheduleTextFit } from "../../fit-text";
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
  board.querySelectorAll<HTMLElement>(".category, .display-category").forEach((cell) => {
    scheduleTextFit(cell, ".quiz-copy");
  });
}
