import type { QuizConfig } from "../../host/types";
import { requireString } from "../../validation";
export function validate(config: QuizConfig) {
  const g = config.games.bluff!;
  if (!g?.questions?.length) throw new Error("Bluff · questions");
  for (const k of [
    "timeLimitSeconds",
    "voteSeconds",
    "correctPoints",
    "guessPoints",
    "foolPoints",
    "foolCap",
  ] as const)
    if (!Number.isInteger(g[k]) || g[k] < 1) throw new Error("Bluff · " + k);
  const ids = new Set<string>();
  for (const q of g.questions) {
    for (const k of ["title", "prompt", "answer", "id"] as const) requireString(q[k], "bluff." + k);
    if (ids.has(q.id)) throw new Error("Bluff · " + q.id);
    ids.add(q.id);
    if (!Array.isArray(q.decoys) || q.decoys.length < 3) throw new Error("Bluff · decoys");
  }
}
