import { word } from "../words";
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
    maxPoints: game.maxPoints,
  };
  return {
    gameId,
    title,
    summary:
      tr("Bringt die vorgegebenen Elemente auf eurem Handy in die richtige Reihenfolge.") +
      " " +
      word("rotate"),
    steps: [
      tr("Zieht die Karten vor Ablauf der Zeit an die richtige Position."),
      tr("Die zuletzt gespeicherte Reihenfolge wird automatisch gewertet."),
      word(relative ? "relative" : "exact") + " · " + word("max") + " " + formatPoints(game.maxPoints),
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, scoringMode: graphic.scoringMode, maxPoints: graphic.maxPoints },
      render(area: HTMLElement) {
        area.append(
          element("span", "rules-ordering-example-hint", tr("Beispiel: Alter – älteste Person zuerst")),
        );
      },
    },
  };
}
