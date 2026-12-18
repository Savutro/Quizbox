import type { QuizConfig } from "../../host/types";

import { formatInteger } from "../../format-number.js";
const formatPoints = (value: number) => formatInteger(value) + " Punkte";
export function rules(gameId: string, title: string, config: QuizConfig) {
  const game = config.games.sync!;
  return {
    gameId,
    title,
    summary: "Wie gut seid ihr als Team auf derselben Wellenlänge?",
    steps: [
      "Jede Person registriert sich mit dem eigenen Namen in ihrem Team.",
      "Bei jedem Prompt wählt ihr heimlich eine Person aus eurem eigenen Team.",
      `Wählt das ganze Team dieselbe Person, erhält es ${formatPoints(game.pointsPerSync)}.`,
    ],
    graphic: { kind: "sync", points: game.pointsPerSync },
  };
}
