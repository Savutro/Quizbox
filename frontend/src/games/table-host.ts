import { word } from "./words";
import { tr } from "../i18n";
import { moduleCommands } from "./control-state";
import { state, commitSession } from "../store";
import { subscribeHostState } from "../host/live-state";
import { base, publishPresentation } from "../presentation-host";
import { renderScoreboard } from "../scoreboard";
import { readChannel } from "../slot-api";
import { element as el } from "../display/dom";
import { button, tick, type Send } from "./table";
import type { Snapshot } from "../live-client";

export function tableHost<K extends "bluff" | "riskit">(
  id: K,
  renderRound: (area: HTMLElement, s: Snapshot[K], send: Send) => void,
) {
  return async (root: HTMLElement, { showRules }: { showRules: () => Promise<void> }) => {
    const panel = root.querySelector<HTMLElement>("main")!;
    const error = root.querySelector<HTMLElement>("[role=status]")!;
    const rules = root.querySelector<HTMLButtonElement>(".game-rules-button")!;
    rules.onclick = () => void showRules();
    const announce = () => publishPresentation(base(id));
    let current: Snapshot[K];
    const request = moduleCommands(id, render);
    const send: Send = async (action, data = {}) => {
      error.textContent = "";
      try {
        if (action === "distribute") {
          const roundId = "settlementId" in current ? current.settlementId : current.round!.id;
          if (id === "riskit" && !confirm(word("confirm"))) return;
          await commitSession({ action, game: id, roundId });
          renderScoreboard();
          await announce();
        } else await request(action, { roundId: current.round?.id, ...data });
      } catch (e) {
        error.textContent = String(e);
      }
    };
    function render(s: Snapshot[K]) {
      if (current && current.version > s.version) return;
      current = s;
      const r = s.round;
      rules.hidden = !!r;
      const area = el("div", "table-content");
      if (!r && !("cashed" in s && s.cashed)) {
        const grid = el("div", "table-grid");
        const questions = state.config!.games[id]!.questions;
        for (const [i, q] of questions.entries()) {
          const b = button(
            i + 1 + " · " + q.title,
            () => send("start", { question: { id: q.id } }),
            "table-tile",
          );
          b.disabled = s.completedQuestionIds.includes(q.id) || (id === "bluff" && s.teams.length < 2);
          grid.append(b);
        }
        area.append(grid);
      }
      renderRound(area, s, send);
      if (r && s.controlled && ["writing", "voting", "auction"].includes(r.phase)) {
        const bar = el("div", "table-actions");
        s.controlled.forEach((taken, i) => {
          if (taken)
            bar.append(button(s.teams[i] + " · " + word("release"), () => send("release", { teamIndex: i })));
        });
        area.append(bar);
      }
      if (id === "bluff" && r && r.phase !== "distributed") {
        const cancel = tr("Runde abbrechen");
        area.append(
          button(
            cancel,
            () => {
              if (confirm(cancel + "?")) void send("cancel");
            },
            "danger-button",
          ),
        );
      }
      // A connection update must not erase an edit awaiting host review.
      if (
        panel.contains(document.activeElement) &&
        document.activeElement instanceof HTMLInputElement &&
        r?.phase === "review"
      )
        return;
      panel.replaceChildren(area);
    }
    await announce();
    render(await readChannel(id));
    const off = subscribeHostState(id, render);
    const timer = window.setInterval(() => tick(panel), 150);
    return () => {
      off();
      clearInterval(timer);
    };
  };
}
