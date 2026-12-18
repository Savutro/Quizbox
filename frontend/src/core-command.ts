// getRandomValues is also available to phones joining over plain LAN HTTP.
export function commandId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join(
    "",
  );
}
