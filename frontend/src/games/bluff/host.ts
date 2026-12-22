import { tableHost } from "../table-host";
import { button } from "../table";
import { word } from "../words";
import { tr } from "../../i18n";
import { element as el } from "../../display/dom";
import { view } from "./view";
export const mount = tableHost("bluff", (area, s, send) => {
  const r = s.round;
  if (!r) return;
  view(area, s);
  const primary = (label: string, action: string) => button(label, () => send(action), "primary-button");
  switch (r.phase) {
    case "writing":
    case "voting":
      area.append(primary(word("end"), "lock"));
      break;
    case "review": {
      area.append(el("h3", "", word("truth") + " · " + r.answer), el("p", "", word("merge")));
      const list = el("div", "moderation");
      r.entries?.forEach((text, teamIndex) => {
        const row = el("div", "table-actions");
        const input = el("input");
        input.maxLength = 120;
        input.value = text;
        input.setAttribute("aria-label", s.teams[teamIndex]);
        row.append(
          el("strong", "", s.teams[teamIndex]),
          input,
          button(tr("Speichern"), () => send("edit", { teamIndex, text: input.value })),
          button(word("accept"), () => send("edit", { teamIndex, text: r.answer })),
          button(word("retry"), () => send("retry", { teamIndex })),
        );
        list.append(row);
      });
      area.append(list, primary(word("voting"), "publish"));
      break;
    }
    case "reveal":
      area.append(primary(word("reveal"), "reveal"));
      break;
    case "results":
      area.append(primary(tr("Punkte verteilen"), "distribute"));
      break;
    case "distributed":
      area.append(primary(tr("Weiter"), "close"));
  }
});
