import { word } from "../words";
import type { Example } from "../../contracts";
import { rulesExampleShell } from "../../display/examples";
import { element as el } from "../../display/dom";
export default function example(e: Example) {
  const { screen, card } = rulesExampleShell(e.gameId, "Risk It", word("auction"), word("double"));
  const values = [
    word("bid") + " " + e.value,
    word("correct") + " +" + e.value,
    word("wrong") + " −" + e.value,
  ];
  const row = el("div", "table-actions");
  values.forEach((text, i) => {
    const tile = el("strong", "table-tile", text);
    tile.style.animationDelay = i * 300 + "ms";
    row.append(tile);
  });
  card.append(row);
  return screen;
}
