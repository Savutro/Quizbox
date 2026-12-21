import { serverError } from "../i18n.js";
import type { PlayerCommand, ApiFailure } from "../generated/api";
import { commandId } from "../core-command";
export async function sendPlayerCommand(type: string, payload: PlayerCommand["payload"], fetchApi = fetch) {
  const command: PlayerCommand = { id: commandId(), type, payload };
  const response = await fetchApi("/api/v1/player/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failure: Partial<ApiFailure> = result;
    const error = new Error(serverError(failure.error) || `HTTP ${response.status}`);
    throw Object.assign(error, { payload: result, status: response.status });
  }
  return result;
}

export const playerCommands = {
  teamLobby: (payload: PlayerCommand["payload"]) => sendPlayerCommand("team-lobby", payload),
};
