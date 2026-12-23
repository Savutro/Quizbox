import { word } from "../words";
import type { QuizConfig } from "../../host/types";
import { element as el } from "../../display/dom";
export function rules(gameId: string, title: string, config: QuizConfig) {
  const game = config.games.riskit!;
  const summary = word("pool");
  const peak = game.maxBid + Math.floor(game.maxBid / (2 * game.step)) * game.step;
  const steps = [
    word("wallet") + " " + game.bank + " · " + word("max") + " " + game.maxBid + " → " + peak,
    word("double"),
    word("take")
      .replace("{full}", String(game.bank + game.maxBid))
      .replace("{cap}", String(game.bank + 2 * game.maxBid)),
  ];
  const value = game.maxBid;
  const graphic = game.bank + " → " + (game.bank + value) + " / " + (game.bank - value);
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
