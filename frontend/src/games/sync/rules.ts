import { word } from "../words";
import { tr } from "../../i18n.js";
import { element } from "../../display/dom";
import type { QuizConfig } from "../../host/types";

import { formatInteger } from "../../format-number.js";
const formatPoints = (value: number) => formatInteger(value) + tr(" Punkte");
export function rules(gameId: string, title: string, config: QuizConfig) {
  const game = config.games.sync!;
  const graphic = { kind: "sync", points: game.maxPoints };
  return {
    gameId,
    title,
    summary: tr("Wie gut seid ihr als Team auf derselben Wellenlänge?"),
    steps: [
      tr("Alle wählen heimlich eine Person aus dem eigenen Team.") +
        " " +
        word("rotate") +
        " " +
        word("pairs"),
      word("roomRule"),
      word("roomScore") + " · " + word("max") + " " + formatPoints(game.maxPoints),
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, maxPoints: graphic.points },
      render(area: HTMLElement) {
        const votes = element("div", "rules-sync-votes");
        ["●", "●", "●"].forEach((value) => votes.append(element("span", "", value)));
        area.append(
          votes,
          element("span", "rules-sync-arrow", "→"),
          element("strong", "rules-sync-result", `+${formatInteger(graphic.points)}`),
        );
      },
    },
  };
}
