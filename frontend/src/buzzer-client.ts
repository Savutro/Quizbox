import { serverError } from "./i18n.js";
import { hostCommand } from "./slot-api.js";
import { subscribeHostState } from "./host/live-state.js";

async function request(path: string, options = {}) {
  const response = await hostCommand(path, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(serverError(payload.error) || `HTTP ${response.status}`);
  return payload;
}

export function connectToBuzzer(
  onState: (state: import("./contracts").Buzzer) => void,
  onConnectionChange: (online: boolean) => void = () => {},
) {
  return subscribeHostState("buzzer", onState, onConnectionChange);
}

export function controlBuzzer(action: string, details = {}) {
  return request("buzzer", { action, ...details });
}
