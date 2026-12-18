import { commandId } from "../core-command";
export async function sendPlayerCommand(type: string, payload: Record<string, unknown>, fetchApi = fetch) {
  const response = await fetchApi("/api/v1/player/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: commandId(), type, payload }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || `HTTP ${response.status}`);
    throw Object.assign(error, { payload: result, status: response.status });
  }
  return result;
}

export const playerCommands = {
  teamLobby: (payload: Record<string, unknown>) => sendPlayerCommand("team-lobby", payload),
};
