import { afterEach, expect, it, vi } from "vitest";
import { moveOrder } from "../../frontend/src/games/ordering/player";
import { appendUniqueItem } from "../../frontend/src/games/listing/player";
import { playerModules } from "../../frontend/src/player/modules";
import type { Snapshot } from "../../frontend/src/live-client";

afterEach(() => vi.useRealTimers());
it("reorders without mutating the last server snapshot", () => {
  const old = ["a", "b", "c"];
  expect(moveOrder(old, 2, 0)).toEqual(["c", "a", "b"]);
  expect(old).toEqual(["a", "b", "c"]);
  expect(moveOrder(old, 0, -1)).toBe(old);
});
it("trims answers and rejects duplicate entries", () => {
  expect(appendUniqueItem(["Rot"], " rot ").error).toBe("duplicate");
  expect(appendUniqueItem([], " ").error).toBe("empty");
  expect(appendUniqueItem([], " Blau ").items).toEqual(["Blau"]);
});
it("keeps one countdown and disposes the mounted player on exit", () => {
  vi.useFakeTimers();
  const container = document.createElement("div");
  const changeTeam = vi.fn();
  const views = playerModules(container, { deviceId: "test-device", connected: () => true, changeTeam });
  const state = {
    presentation: { screen: "ordering", serverSessionId: "1" },
    roster: { teams: ["Rot"] },
    ordering: { teams: ["Rot"], round: null },
  } as Snapshot;
  expect(views.update(state, 0)).toBe(true);
  const button = container.querySelector<HTMLButtonElement>("#ordering-change-team")!;
  views.update(state, 0);
  expect(container.querySelector("#ordering-change-team")).toBe(button);
  button.click();
  expect(changeTeam).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(1);
  state.presentation.screen = "hub";
  expect(views.update(state, 0)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
  expect(container.childElementCount).toBe(0);
});
