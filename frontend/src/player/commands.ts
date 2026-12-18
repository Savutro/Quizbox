export async function sendPlayerCommand(type: string, payload: Record<string, unknown>, fetchApi = fetch) {
  const response = await fetchApi("/api/player/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, payload }),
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
  buzz: (payload: Record<string, unknown>) => sendPlayerCommand("buzzer", payload),
  ordering: (payload: Record<string, unknown>) => sendPlayerCommand("ordering", payload),
  listing: (payload: Record<string, unknown>) => sendPlayerCommand("listing", payload),
  syncTeam: (payload: Record<string, unknown>) => sendPlayerCommand("sync", payload),
  syncRegister: (payload: Record<string, unknown>) =>
    sendPlayerCommand("sync", { ...payload, action: "register" }),
  syncVote: (payload: Record<string, unknown>) => sendPlayerCommand("sync", { ...payload, action: "vote" }),
};
