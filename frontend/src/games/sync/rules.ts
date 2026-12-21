import { tr } from "../../i18n.js";
import { element } from "../../display/dom";
import type { QuizConfig } from "../../host/types";

import { formatInteger } from "../../format-number.js";
const formatPoints = (value: number) => formatInteger(value) + tr(" Punkte");
export function rules(gameId: string, title: string, config: QuizConfig) {
  const game = config.games.sync!;
  const graphic = { kind: "sync", points: game.pointsPerSync };
  return {
    gameId,
    title,
    summary: tr("Wie gut seid ihr als Team auf derselben Wellenlänge?"),
    steps: [
      tr("Jede Person registriert sich mit dem eigenen Namen in ihrem Team."),
      tr("Bei jedem Prompt wählt ihr heimlich eine Person aus eurem eigenen Team."),
      tr("Wählt das ganze Team dieselbe Person, erhält es {1}.", formatPoints(game.pointsPerSync)),
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, pointsPerSync: graphic.points },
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
