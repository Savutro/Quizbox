import { phone } from "../table-phone";
import { view } from "./view";
import { button, controller } from "../table";
import { word } from "../words";
import { element as el } from "../../display/dom";
import template from "./phone.html?raw";
export { template };
export const mount = phone("riskit", (area, s, team, send) => {
  const r = s.round;
  const controls = el("div", "table-actions");
  if (r?.phase === "auction" && s.balances) {
    const bank = s.balances[team];
    if (s.controller && r.canBid) {
      const last = r.nextBid + Math.floor((Math.min(bank, r.maxBid) - r.nextBid) / r.step) * r.step;
      const bid = (amount: number) => {
        if (amount !== bank || confirm(word("allin"))) void send("bid", { amount });
      };
      if (last - r.nextBid >= 8 * r.step) {
        const slider = el("input");
        slider.type = "range";
        slider.min = String(r.nextBid);
        slider.max = String(last);
        slider.step = String(r.step);
        slider.value = slider.min;
        slider.setAttribute("aria-label", word("bid"));
        const submit = button(
          word("bid") + " " + slider.value,
          () => bid(slider.valueAsNumber),
          "primary-button",
        );
        slider.oninput = () => {
          submit.textContent = word("bid") + " " + slider.value;
        };
        controls.append(slider, submit);
      } else
        for (let amount = r.nextBid; amount <= last; amount += r.step) {
          const b = button(
            (r.top === amount ? word("match") : word("bid")) + " " + amount,
            () => bid(amount),
            "primary-button",
          );
          controls.append(b);
        }
    }
  }
  const stage = el("section", "table-content");
  view(stage, s);
  if (r?.phase === "auction") {
    stage.querySelector(".top-bid")?.after(controls);
    controller(stage, s, send);
  }
  area.append(stage);
});
