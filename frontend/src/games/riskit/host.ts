import { tableHost } from "../table-host";
import { button } from "../table";
import { word } from "../words";
import { tr } from "../../i18n";
import { view } from "./view";
import { state } from "../../store";
export const mount = tableHost("riskit", (area, s, send) => {
  const r = s.round;
  view(area, s);
  if (s.cashed) return;
  if (r && !r.result) {
    if (r.winner >= 0)
      area.append(
        button(word("correct"), () => send("correct"), "primary-button"),
        button(word("wrong"), () => send("wrong"), "danger-button"),
      );
    area.append(
      button(word("void"), () => {
        if (confirm(word("void") + "?")) void send("void");
      }),
    );
    return;
  }
  if (r && r.solvent > 0 && s.completedQuestionIds.length < state.config!.games.riskit!.questions.length)
    area.append(button(tr("Weiter"), () => send("next"), "primary-button"));
  if (s.balances) area.append(button(word("cash"), () => send("distribute"), "primary-button"));
});
