import { commandId } from "../core-command";
import type { HostCommand } from "../generated/api";
export function sendHostCommand(command: HostCommand, keepalive = false) {
  return fetch("/api/v1/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...command, id: commandId() }),
    keepalive,
  });
}
