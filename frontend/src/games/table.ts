import { element as el } from "../display/dom";
import { setCountdown } from "../components/timer";
import type { RoundState } from "../contracts";
import type { TimedRound } from "../display/types";
import { word } from "./words";

export interface Table<R extends TimedRound> extends RoundState<R> {
  controller?: boolean;
  canClaim?: boolean;
  controlled?: boolean[];
}
export type Send = (action: string, data?: object) => Promise<void>;
export function button(label: string, fn: () => void, style = "secondary-button") {
  const b = el("button", style, label);
  b.type = "button";
  b.onclick = fn;
  return b;
}
export function tick(root: HTMLElement) {
  for (const t of root.querySelectorAll<HTMLElement>("[data-deadline]")) {
    setCountdown(t, String(Math.max(0, Math.ceil((Number(t.dataset.deadline) - Date.now()) / 1000))));
  }
}
export function heading(area: HTMLElement, r: TimedRound, caption: string, text: string) {
  const head = el("header", "table-head");
  const title = el("div");
  const meta = el("div", "table-meta");
  meta.append(el("small", "", r.title), el("small", "", caption));
  title.append(meta, el("h2", "", text));
  head.append(title);
  if (r.deadlineAt) {
    const clock = el("output", "table-clock");
    clock.dataset.deadline = String(r.deadlineAt);
    head.append(clock);
    tick(head);
  }
  area.append(head);
}
export function teamCards(
  area: HTMLElement,
  names: string[],
  values: number[],
  selected = -1,
  detail?: (i: number) => string,
) {
  const grid = el("div", "table-grid");
  names.forEach((name, i) => {
    const team = el("div", "table-tile" + (i === selected ? " leading" : ""));
    team.append(el("small", "", name), el("strong", "", String(values[i])));
    if (detail) team.append(el("small", "", detail(i)));
    grid.append(team);
  });
  area.append(grid);
}
export function controller(area: HTMLElement, s: Table<TimedRound>, send: Send) {
  const controls = el("div", "table-actions");
  if (s.controller) controls.append(button(word("release"), () => send("release")));
  else if (s.canClaim) controls.append(button(word("claim"), () => send("claim"), "primary-button"));
  else controls.append(el("small", "", word("bench")));
  area.append(controls);
}
