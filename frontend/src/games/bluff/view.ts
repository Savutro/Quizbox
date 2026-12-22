import { element as el } from "../../display/dom";
import { heading, teamCards } from "../table";
import { word } from "../words";
import type { Bluff } from "./types";
export function view(area: HTMLElement, s: Bluff, vote?: (id: string) => void) {
  const r = s.round;
  if (!r) {
    area.append(el("h2", "", "Bluff"));
    return;
  }
  const phase = r.phase as "writing" | "review" | "reveal" | "voting";
  heading(area, r, r.title + " · " + (r.points ? word("done") : word(phase)), r.prompt);
  if (r.phase === "writing" || r.phase === "voting") {
    area.append(
      el(
        "strong",
        "table-count",
        (r.phase === "writing" ? r.written : r.voted) +
          " / " +
          (r.phase === "writing" ? s.teams.length : r.votersNeeded),
      ),
    );
  }
  if (r.choices.length) {
    const grid = el("div", "table-grid");
    for (const [i, choice] of r.choices.entries()) {
      const card = el(vote ? "button" : "div", "table-tile");
      card.append(el("small", "", String.fromCharCode(65 + i)), el("strong", "", choice.text));
      if (card instanceof HTMLButtonElement) {
        card.disabled = !!choice.own;
        card.onclick = () => vote?.(choice.id);
        card.classList.toggle("leading", r.selection === choice.id);
      }
      if (choice.voters) {
        card.classList.add(choice.truth ? "leading" : "uncovered");
        const authors = choice.truth
          ? [word("truth"), ...s.teams.filter((_, i) => r.correct?.[i])].join(" · ")
          : choice.authors?.map((t) => s.teams[t]).join(" + ") || word("house");
        card.append(
          el(
            "small",
            "",
            authors + " · " + word("fooled") + " " + (choice.voters.map((t) => s.teams[t]).join(", ") || "–"),
          ),
        );
      }
      grid.append(card);
    }
    area.append(grid);
  }
  if (r.explanation) area.append(el("p", "", r.explanation));
  if (r.points) teamCards(area, s.teams, r.points);
}
