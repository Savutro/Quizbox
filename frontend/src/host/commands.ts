import { commandId } from "../core-command";
export interface HostCommand {
  type: string;
  instanceName: string;
  payload: unknown;
}

export function sendHostCommand(command: HostCommand, keepalive = false) {
  return fetch("/api/v1/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...command, id: commandId() }),
    keepalive,
  });
}
