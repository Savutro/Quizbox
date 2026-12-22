import { phone } from "../table-phone";
import { view } from "./view";
import { button, controller } from "../table";
import { word } from "../words";
import { element as el } from "../../display/dom";
import { tr } from "../../i18n";
import template from "./phone.html?raw";
export { template };
export const mount = phone("bluff", (area, s, team, send) => {
  const r = s.round;
  if (!r) return;
  view(
    area,
    s,
    r.phase === "voting" && s.controller && !r.solved ? (choiceId) => send("vote", { choiceId }) : undefined,
  );
  if (r.phase === "voting" && r.solved) {
    area.append(word("solved"));
    return;
  }
  if (r.phase === "writing") {
    if (r.retry >= 0 && r.retry !== team) {
      area.append(word("wait"));
      return;
    }
    if (s.controller) {
      const input = el("input");
      input.maxLength = 120;
      input.placeholder = word("writer");
      input.value = r.ownText ?? "";
      const submit = () => {
        input.blur();
        void send("write", { text: input.value });
      };
      input.onkeydown = (e) => {
        if (e.key === "Enter") submit();
      };
      area.append(
        el("small", "", word("primaryLanguage")),
        input,
        button(word("submit"), submit, "primary-button"),
      );
    }
    if (r.ownText) area.append(el("p", "", tr("✓ Gespeichert") + " · " + r.ownText));
  }
  if (["writing", "voting"].includes(r.phase)) controller(area, s, send);
});
