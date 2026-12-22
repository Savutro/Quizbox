import { word } from "../words";
import type { Example } from "../../contracts";
import { rulesExampleShell } from "../../display/examples";
import { element as el } from "../../display/dom";
export default function example(e: Example) {
  const { screen, card } = rulesExampleShell(e.gameId, "Bluff", word("writer"), word("anonymous"));
  const values = ["A · 42", "B · 17 ✓", "C · 81", "D · 25", "+" + e.value];
  const row = el("div", "table-actions");
  values.forEach((text, i) => {
    const tile = el("strong", "table-tile", text);
    tile.style.animationDelay = i * 300 + "ms";
    row.append(tile);
  });
  card.append(row);
  return screen;
}
