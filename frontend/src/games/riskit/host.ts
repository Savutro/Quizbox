import { tableHost } from "../table-host";
import { button } from "../table";
import { word } from "../words";
import { tr } from "../../i18n";
import { view } from "./view";
import { state } from "../../store";
import { element } from "../../display/dom";

export const mount = tableHost("riskit", (area, s, send) => {
  const r = s.round;
  if (!r && !s.balances) return;
  view(area, s);
  if (s.cashed) return;

  const actions = element("div", "table-actions");
  if (r && !r.result) {
    if (r.winner >= 0)
      actions.append(
        button(word("correct"), () => send("correct"), "primary-button"),
        button(word("wrong"), () => send("wrong"), "danger-button"),
      );
    actions.append(
      button(word("void"), () => {
        if (confirm(word("void") + "?")) void send("void");
      }),
    );
  } else {
    if (r && r.solvent > 0 && s.completedQuestionIds.length < state.config!.games.riskit!.questions.length)
      actions.append(button(tr("Weiter"), () => send("next"), "primary-button"));
    if (s.balances) actions.append(button(word("cash"), () => send("distribute"), "primary-button"));
  }
  area.append(actions);
});
