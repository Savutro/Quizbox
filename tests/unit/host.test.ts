import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commitSession, saveState, setLibrary, startRuntime, state } from "../../frontend/src/store";
import { board, restore, snapshot, validate } from "../../frontend/src/games/jeopardy/progress";
import { setActiveInstanceName } from "../../frontend/src/slot-api";
import type { SavedState } from "../../frontend/src/host/types";
import type { HostCommand } from "../../frontend/src/generated/api";

const teams = [{ name: "Rot", score: 0, color: "sun" }];
const library = { variations: [], instances: [], activeInstanceName: "test" };
function ledger(revision: number): SavedState {
  return {
    version: 7,
    gameStarted: true,
    revision,
    teams,
    usedTiles: [],
    activeQuestion: null,
    scoreHistoryGame: null,
    shownRuleGameIds: [],
    revealVisitedGameIds: [],
    appliedAwards: [],
    analyticsEvents: [],
    scoreHistory: [{ scores: [0], game: null }],
  };
}
beforeEach(() => {
  setLibrary(library);
  setActiveInstanceName("test");
  startRuntime(teams);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("serializes overlapping saves against the acknowledged revision", async () => {
  const sent: HostCommand[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options: RequestInit) => {
      sent.push(JSON.parse(String(options.body)));
      return Response.json({ state: ledger(sent.length) });
    }),
  );
  await Promise.all([saveState({ newGame: true }), saveState()]);
  expect(sent.map((c) => c.payload.revision)).toEqual([0, 1]);
  expect(sent[0].instanceName).toBe("test");
  expect(sent[0].id).not.toBe(sent[1].id);
  expect(state.revision).toBe(2);
});
it("keeps the last acknowledged revision on failure and permits a retry", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "disk full" }, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ state: ledger(1) }));
  vi.stubGlobal("fetch", send);
  await expect(saveState({ newGame: true })).rejects.toThrow("disk full");
  expect(state.revision).toBe(0);
  await saveState({ newGame: true });
  expect(state.revision).toBe(1);
});
it("drops a queued edit when a different instance becomes active", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const pending = commitSession({ action: "manual", game: "", score: 10, teamIndex: 0 });
  setLibrary({ ...library, activeInstanceName: "replacement" });
  await expect(pending).rejects.toThrow("Game changed.");
  expect(send).not.toHaveBeenCalled();
});
it("keeps board snapshots independent and rejects missing questions", () => {
  const saved = ledger(1);
  saved.activeQuestion = { categoryIndex: 0, rowIndex: 0, answerRevealed: false };
  saved.usedTiles = ["0:0"];
  restore(saved);
  const taken = snapshot();
  board.activeQuestion!.answerRevealed = true;
  board.usedTiles.clear();
  expect(taken.activeQuestion?.answerRevealed).toBe(false);
  expect(taken.usedTiles).toEqual(["0:0"]);
  expect(() => validate(saved, null)).toThrow();
  restore();
  expect(snapshot()).toEqual({ usedTiles: [], activeQuestion: null });
});
