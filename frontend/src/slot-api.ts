import { sendHostCommand } from "./host/commands.js";

let activeInstanceName = "";

export function setActiveInstanceName(name: string | null) {
  activeInstanceName = name || "";
}

export function slotUrl(path: string) {
  const url = new URL(path, location.origin);
  if (activeInstanceName) url.searchParams.set("instance", activeInstanceName);
  return url.pathname + url.search;
}

export function hostFetch(path: string, options?: RequestInit) {
  return fetch(slotUrl(path), options);
}

export function hostCommand(type: string, payload: unknown, keepalive = false) {
  return sendHostCommand({ instanceName: activeInstanceName, type, payload }, keepalive);
}

export async function readChannel(key: string) {
  const response = await hostFetch("/api/host/snapshot", { cache: "no-store" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return (await response.json())[key];
}
