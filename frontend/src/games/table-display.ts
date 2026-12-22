import { element as el } from "../display/dom";
import type { DisplaySnapshot } from "../live-client";
import type { AnimationContext, SceneContext } from "../display/modules";
export function stage<K extends "bluff" | "riskit">(
  id: K,
  view: (area: HTMLElement, s: DisplaySnapshot[K]) => void,
) {
  return (_p: unknown, _root: HTMLElement, s: DisplaySnapshot[K]) => {
    const area = el("section", "display-screen module-surface table-stage " + id);
    view(area, s);
    return area;
  };
}
export function sceneKey({ presentation, snapshot }: SceneContext) {
  const id = presentation.screen as "bluff" | "riskit";
  const r = snapshot[id].round;
  return id + "-" + r?.id + "-" + r?.phase;
}
export function animation({ presentation, nextPresentation, root, awards }: AnimationContext) {
  if (presentation?.screen !== nextPresentation.screen || !awards.length) return null;
  const origins = Array.from(root.querySelectorAll(".table-grid:last-child .table-tile"));
  return { awards, origins: awards.map((a) => origins[a.teamIndex]?.getBoundingClientRect() ?? null) };
}
