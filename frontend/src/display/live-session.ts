import { createLiveConnection } from "../live-client.js";

export function connectDisplaySession(options: Omit<import("../live-client").LiveOptions, "role">) {
  return createLiveConnection({ role: "display", ...options });
}
