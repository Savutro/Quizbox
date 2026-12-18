import type { Snapshot } from "../live-client.js";
import { sendPlayerCommand } from "./commands.js";

export interface PlayerView {
  update(snapshot: Snapshot): void;
  destroy?(): void;
}

type Mount = (
  element: HTMLElement,
  send: (payload: Record<string, unknown>) => Promise<unknown>,
) => PlayerView;
const modules = import.meta.glob<{ mount?: Mount }>("../games/*/player.ts", { eager: true });

export function playerModules(container: HTMLElement, deviceId: string) {
  let current: PlayerView | undefined;
  let active = "";
  return (snapshot: Snapshot) => {
    const screen = snapshot.presentation.screen;
    if (screen !== active) {
      current?.destroy?.();
      container.replaceChildren();
      const mount = modules["../games/" + screen + "/player.ts"]?.mount;
      current = mount?.(container, (payload) => sendPlayerCommand(screen, { ...payload, deviceId }));
      active = screen;
    }
    container.hidden = !current;
    current?.update(snapshot);
    return Boolean(current);
  };
}
