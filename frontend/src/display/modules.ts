import type { Presentation, Award } from "../contracts";
import type { DisplaySnapshot } from "../live-client";

export interface SceneContext {
  presentation: Presentation;
  snapshot: DisplaySnapshot;
}
export interface AnimationContext extends SceneContext {
  nextPresentation: Presentation;
  root: HTMLElement;
  awards: Award[];
}
type Module = {
  scenes: Record<string, (presentation: Presentation, root: HTMLElement, state: unknown) => HTMLElement>;
  sceneKey?: (ctx: SceneContext) => string;
  animation?: (ctx: AnimationContext) => { awards: Award[]; origins: (DOMRect | null)[] } | null;
  channel?: string;
  resize?: (root: HTMLElement, presentation: Presentation) => void;
  update?: (root: HTMLElement, ctx: SceneContext) => void;
  receive?: (previous: DisplaySnapshot | undefined, next: DisplaySnapshot) => boolean;
  music?: (ctx: SceneContext) => "silent" | "tension" | undefined;
  audio?: (
    presentation: Presentation,
  ) =>
    { command: import("../contracts").AudioCommand; track?: import("../contracts").Track | null } | undefined;
  transition?: (
    previous: Presentation | null,
    next: Presentation,
    root: HTMLElement,
    render: () => void,
  ) => (() => void) | null;
  cancelTransition?: (root: HTMLElement) => void;
};
const registry = new Map<string, { id: string; module: Module }>();
for (const [path, module] of Object.entries(
  import.meta.glob<Module>("../games/*/display.ts", { eager: true }),
)) {
  const id = path.split("/")[2];
  for (const screen of Object.keys(module.scenes)) {
    if (registry.has(screen)) throw new Error("Duplicate display scene " + screen);
    registry.set(screen, { id, module });
  }
}
export function displayModule(screen: string) {
  return registry.get(screen);
}
