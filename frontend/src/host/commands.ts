export interface HostCommand {
  type: string;
  instanceName: string;
  payload: unknown;
}

export function sendHostCommand(command: HostCommand, keepalive = false) {
  return fetch("/api/host/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
    keepalive,
  });
}
