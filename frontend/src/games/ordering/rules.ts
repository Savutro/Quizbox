import { tr } from "../../i18n.js";
import { element } from "../../display/dom";
import type { QuizConfig } from "../../host/types";

import { formatInteger } from "../../format-number.js";
const formatPoints = (value: number) => formatInteger(value) + tr(" Punkte");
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
    summary: tr("Bringt die vorgegebenen Elemente auf eurem Handy in die richtige Reihenfolge."),
    steps: [
      tr("Zieht die Karten vor Ablauf der Zeit an die richtige Position."),
      tr("Die zuletzt gespeicherte Reihenfolge wird automatisch gewertet."),
      relative
        ? tr(
            "Jedes mögliche Kartenpaar wird einzeln verglichen: Stehen beide Karten relativ zueinander richtig, erhaltet ihr {1} – auch wenn sie nicht an der exakten Position liegen.",
            formatPoints(game.pointsPerCorrect),
          )
        : tr("Für jede exakt richtige Position erhaltet ihr {1}.", formatPoints(game.pointsPerCorrect)),
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, scoringMode: graphic.scoringMode, pointsPerCorrect: graphic.pointsPerCorrect },
      render(area: HTMLElement) {
        area.append(
          element("span", "rules-ordering-example-hint", tr("Beispiel: Alter – älteste Person zuerst")),
        );
      },
    },
  };
}
