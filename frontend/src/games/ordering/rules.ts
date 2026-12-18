import { element } from "../../display/dom";
import type { QuizConfig } from "../../host/types";

import { formatInteger } from "../../format-number.js";
const formatPoints = (value: number) => formatInteger(value) + " Punkte";
export function rules(gameId: string, title: string, config: QuizConfig) {
  const game = config.games.ordering!;
  const relative = (game.scoringMode || "relative") === "relative";
  const graphic = {
    kind: "ordering",
    scoringMode: relative ? "relative" : "exact",
    pointsPerCorrect: game.pointsPerCorrect,
  };
  return {
    gameId,
    title,
    summary: "Bringt die vorgegebenen Elemente auf eurem Handy in die richtige Reihenfolge.",
    steps: [
      "Zieht die Karten vor Ablauf der Zeit an die richtige Position.",
      "Die zuletzt gespeicherte Reihenfolge wird automatisch gewertet.",
      relative
        ? `Jedes mögliche Kartenpaar wird einzeln verglichen: Stehen beide Karten relativ zueinander richtig, erhaltet ihr ${formatPoints(game.pointsPerCorrect)} – auch wenn sie nicht an der exakten Position liegen.`
        : `Für jede exakt richtige Position erhaltet ihr ${formatPoints(game.pointsPerCorrect)}.`,
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, scoringMode: graphic.scoringMode, pointsPerCorrect: graphic.pointsPerCorrect },
      render(area: HTMLElement) {
        area.append(
          element("span", "rules-ordering-example-hint", "Beispiel: Alter – älteste Person zuerst"),
        );
      },
    },
  };
}
