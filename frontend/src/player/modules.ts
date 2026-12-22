import { word } from "../games/words";
import { localizeTemplate } from "../i18n.js";
import type { PlayerSnapshot as Snapshot } from "../live-client.js";
import { sendPlayerCommand } from "./commands.js";

export interface PlayerView {
  update(snapshot: Snapshot): void;
  tick?(): void;
  destroy?(): void;
}
export interface PlayerContext<K extends keyof Snapshot = string> {
  teamIndex: number;
  deviceId: string;
  connected: () => boolean;
  changeTeam: () => void;
  signal: AbortSignal;
  send: (payload: Record<string, unknown>) => Promise<{ state?: Snapshot[K] }>;
}
type Module = {
  template: string;
  screens?: string[];
  channel?: string;
  mount: (root: HTMLElement, ctx: PlayerContext) => PlayerView;
};
const modules = import.meta.glob<Module>("../games/*/player.ts", { eager: true });
const screens = new Map<string, { id: string; module: Module }>();
for (const [path, module] of Object.entries(modules)) {
  const id = path.split("/")[2];
  for (const screen of module.screens ?? [id]) {
    if (screens.has(screen)) throw new Error("Duplicate player screen " + screen);
    screens.set(screen, { id, module });
  }
}
export function playerModules(
  container: HTMLElement,
  context: Pick<PlayerContext, "deviceId" | "connected" | "changeTeam">,
) {
  let current: PlayerView | undefined;
  let key = "";
  let controller: AbortController | undefined;
  function clear() {
    controller?.abort();
    current?.destroy?.();
    container.parentElement?.querySelector("#bench")?.remove();
    container.inert = false;
    current = undefined;
    key = "";
    container.replaceChildren();
    container.hidden = true;
  }
  function update(snapshot: Snapshot, teamIndex: number) {
    const entry = screens.get(snapshot.presentation.screen);
    if (!entry) {
      clear();
      return false;
    }
    const { id, module } = entry;
    const next = [snapshot.presentation.serverSessionId, id, teamIndex].join(":");
    if (next !== key) {
      clear();
      controller = new AbortController();
      container.innerHTML = module.template;
      localizeTemplate(container);
      container.hidden = false;
      const ctx = {
        ...context,
        teamIndex,
        signal: controller.signal,
        send: (payload: Record<string, unknown>) =>
          sendPlayerCommand(module.channel ?? id, { ...payload, deviceId: context.deviceId }),
      };
      current = module.mount(container, ctx);
      key = next;
      if (current.tick) {
        const timer = window.setInterval(current.tick, 150);
        controller.signal.addEventListener("abort", () => window.clearInterval(timer), { once: true });
      }
    }
    const state = snapshot[module.channel ?? id] as {
      eligible?: boolean;
      round?: { phase?: string; open?: boolean };
    };
    const inactive = state?.eligible === false && (state.round?.phase === "active" || state.round?.open);
    container.inert = !!inactive;
    let note = container.parentElement?.querySelector<HTMLElement>("#bench");
    if (!note) {
      note = document.createElement("p");
      note.id = "bench";
      note.className = "player-card";
      note.textContent = word("bench");
      container.before(note);
    }
    note.hidden = !inactive;
    current?.update(snapshot);
    return true;
  }
  return { clear, update };
}
