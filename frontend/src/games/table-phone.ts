import { word } from "./words";
import { element as el } from "../display/dom";
import type { PlayerContext, PlayerView } from "../player/modules";
import type { PlayerSnapshot } from "../live-client";
import { tick, type Send } from "./table";

export function phone<K extends "bluff" | "riskit">(
  id: K,
  render: (area: HTMLElement, s: PlayerSnapshot[K], team: number, send: Send) => void,
) {
  return (root: HTMLElement, ctx: PlayerContext<K>): PlayerView => {
    const area = root.querySelector<HTMLElement>("main")!;
    const error = root.querySelector<HTMLElement>("[role=status]")!;
    let current: PlayerSnapshot[K];
    const send: Send = async (action, data = {}) => {
      error.textContent = "";
      try {
        await ctx.send({
          action,
          teamIndex: ctx.teamIndex,
          teamsRevision: current.teamsRevision,
          roundId: current.round?.id,
          ...data,
        });
      } catch (e) {
        error.textContent = String(e);
      }
    };
    return {
      tick: () => tick(area),
      update(snapshot) {
        const s = snapshot[id];
        const editing = area.querySelector("input");
        if (
          editing &&
          s.round?.phase === "writing" &&
          s.round.id === current?.round?.id &&
          s.controller &&
          editing === document.activeElement
        )
          return;
        current = s;
        area.replaceChildren(el("small", "", s.teams[ctx.teamIndex]));
        if (!s.round) area.append(el("h2", "", word("wait")));
        render(area, s, ctx.teamIndex, send);
      },
    };
  };
}
