import type { QuizConfig } from "../../host/types";
import { requireString } from "../../validation";
export function validate(config: QuizConfig) {
  const g = config.games.riskit!;
  if (!g?.questions?.length) throw new Error("Risk It · questions");
  for (const k of [
    "timeLimitSeconds",
    "bank",
    "minBid",
    "step",
    "maxBid",
    "extensionSeconds",
    "answerSeconds",
  ] as const)
    if (!Number.isInteger(g[k]) || g[k] < 1) throw new Error("Risk It · " + k);
  const ids = new Set<string>();
  for (const q of g.questions) {
    for (const k of ["title", "prompt", "answer", "id"] as const) requireString(q[k], "riskit." + k);
    if (ids.has(q.id)) throw new Error("Risk It · " + q.id);
    ids.add(q.id);
    requireString(q.clue, "riskit.clue");
  }
}
