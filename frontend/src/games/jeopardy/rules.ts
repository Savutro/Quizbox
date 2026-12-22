import { word } from "../words";
import { tr } from "../../i18n.js";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
import type { QuizConfig } from "../../host/types";

export function rules(gameId: string, title: string, config: QuizConfig) {
  const values = config.games.jeopardy!.values;
  const graphic = { kind: "jeopardy", values: [values[0], values.at(-1)!] };
  return {
    gameId,
    title,
    summary:
      tr("Wählt ein Feld, hört gut zu und buzzert, sobald ihr die Antwort wisst.") + " " + word("rotate"),
    steps: [
      tr("Ein Team wählt eine Kategorie und einen Punktewert."),
      tr("Sobald die Spielleitung den Buzzer freigibt, darf jedes Team buzzern."),
      tr("Eine richtige Antwort bringt den Feldwert, eine falsche Antwort zieht ihn ab."),
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, value: graphic.values[0] },
      render(area: HTMLElement) {
        area.append(
          element("span", "rules-tile", formatInteger(graphic.values[0])),
          element("span", "rules-buzzer", "BUZZ"),
          element("span", "rules-tile", formatInteger(graphic.values[1])),
        );
      },
    },
  };
}
