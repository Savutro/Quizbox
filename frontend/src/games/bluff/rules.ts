import { word } from "../words";
import type { QuizConfig } from "../../host/types";
import { element as el } from "../../display/dom";
export function rules(gameId: string, title: string, config: QuizConfig) {
  const game = config.games.bluff!;
  const summary = word("writer");
  const steps = [
    word("anonymous"),
    word("truth") + " +" + game.correctPoints + " · " + word("guess") + " +" + game.guessPoints,
    word("trick") + " +" + game.foolPoints + " · " + word("max") + " " + game.foolCap,
  ];
  const value = game.guessPoints;
  const graphic = "A  ·  B  ·  C  ·  D";
  return {
    gameId,
    title,
    summary,
    steps,
    graphic: {
      kind: gameId,
      example: { gameId, value },
      render(area: HTMLElement) {
        area.append(el("strong", "top-bid", graphic));
      },
    },
  };
}
