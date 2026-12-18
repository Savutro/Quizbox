import { createLiveConnection } from "../live-client.js";

export function connectPlayerSession(
  options: Omit<import("../live-client").LiveOptions<import("../live-client").PlayerSnapshot>, "role">,
) {
  return createLiveConnection({ role: "player", ...options });
}
