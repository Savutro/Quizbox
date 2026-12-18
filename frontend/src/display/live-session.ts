import { createLiveConnection } from "../live-client.js";

export function connectDisplaySession(
  options: Omit<import("../live-client").LiveOptions<import("../live-client").DisplaySnapshot>, "role">,
) {
  return createLiveConnection({ role: "display", ...options });
}
