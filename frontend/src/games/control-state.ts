import { tr, serverError } from "../i18n.js";
export function isGameSnapshot(payload: unknown) {
  return (
    !!payload &&
    typeof payload === "object" &&
    "teams" in payload &&
    "completedQuestionIds" in payload &&
    Array.isArray(payload.teams) &&
    Array.isArray(payload.completedQuestionIds) &&
    Object.hasOwn(payload, "round")
  );
}

import { hostCommand } from "../slot-api";
import type { Snapshot } from "../live-client";

export function moduleCommands<K extends keyof Snapshot & string>(
  channel: K,
  render: (state: Snapshot[K]) => void,
) {
  return async (action: string, extra: object = {}) => {
    const response = await hostCommand(channel, { action, ...extra });
    const data = await response.json();
    if (!response.ok) throw new Error(serverError(data.error) || "HTTP " + response.status);
    if (!isGameSnapshot(data)) throw new Error(tr("Ungültiger Spielstand"));
    const snapshot: Snapshot[K] = data;
    render(snapshot);
    return snapshot;
  };
}
