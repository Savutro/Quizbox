import type * as Api from "./contracts";
export type Role = "host" | "display" | "player";
export interface Snapshot {
  revision: number;
  presentation: Api.Presentation;
  buzzer: Api.Buzzer;
  teamLobby: Api.Lobby;
  ordering: Api.Ordering;
  listing: Api.Listing;
  sync: Api.Sync;
  [channel: string]: unknown;
}
export interface LiveOptions {
  role: Role;
  identity?: () => Record<string, string | number | null>;
  onSnapshot: (snapshot: Snapshot) => void;
  onConnectionChange?: (connected: boolean) => void;
}
export function createLiveConnection({
  role,
  identity = () => ({}),
  onSnapshot,
  onConnectionChange = () => {},
}: LiveOptions) {
  let socket: WebSocket;
  let stopped = false;
  let retryTimer: number | undefined;
  let attempts = 0;
  let signature = "";

  function query() {
    const parameters = new URLSearchParams({ role });
    const { deviceId } = identity();
    if (deviceId) parameters.set("deviceId", String(deviceId));
    return parameters.toString();
  }

  function connect() {
    if (stopped) return;
    signature = query();
    const url = new URL("/ws/live", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    url.search = signature;
    socket = new WebSocket(url);
    let ready = false;
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type !== "snapshot") return;
      attempts = 0;
      if (!ready) onConnectionChange(true);
      ready = true;
      onSnapshot(message.data);
    };
    socket.onclose = () => {
      if (stopped) return;
      onConnectionChange(false);
      retryTimer = window.setTimeout(connect, Math.min(5000, 250 * 2 ** attempts++));
    };
  }
  connect();
  return {
    refresh() {
      if (query() !== signature) socket.close();
    },
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      socket.close();
    },
  };
}
