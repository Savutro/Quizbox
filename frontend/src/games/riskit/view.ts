import { element as el } from "../../display/dom";
import { heading, teamCards } from "../table";
import { word } from "../words";
import type { Risk } from "./types";
export function view(area: HTMLElement, s: Risk) {
  const r = s.round;
  if (r) {
    const auction = r.phase === "auction";
    const label = r.result ? word("done") : word(r.phase as "answer" | "auction" | "judge");
    heading(area, r, label, auction ? r.clue : r.prompt);
    const top = r.bids
      ?.filter((b) => b.amount === r.top)
      .map((b) => s.teams[b.team])
      .join(" / ");
    const name = r.winner >= 0 ? s.teams[r.winner] : top;
    const outcome = r.result
      ? r.result.void
        ? word("void")
        : r.winner < 0
          ? word("pass")
          : word(r.result.correct ? "correct" : "wrong")
      : word("lead");
    area.append(el("div", "top-bid", [outcome, name, r.top].filter(Boolean).join(" · ")));
    if (r.answer) area.append(el("h3", "", r.answer));
    if (r.explanation) area.append(el("p", "", r.explanation));
    if (auction && r.rest >= 0) area.append(el("p", "", word("rest") + " · " + s.teams[r.rest]));
  } else if (!s.balances) area.append(el("h2", "", "Risk It"));
  if (s.balances) {
    area.append(el("small", "", s.cashed ? word("payout") : word("wallet")));
    const payouts = s.payouts ?? s.balances;
    teamCards(
      area,
      s.teams,
      s.cashed ? payouts : s.balances,
      r?.winner ?? -1,
      s.cashed
        ? undefined
        : (i) => {
            const limit = r?.phase === "auction" ? word("max") + " " + r.bidLimits[i] + " · " : "";
            return limit + word("payout") + " " + payouts[i];
          },
    );
  }
}
