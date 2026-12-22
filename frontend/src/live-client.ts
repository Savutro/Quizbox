import { syncLanguage } from "./i18n.js";
import type * as Api from "./contracts";
import type { Role } from "./generated/api";
export type { Role } from "./generated/api";
export type PlayerOrdering = Api.RoundState<
  Omit<Api.OrderRound, "teamOrders" | "correctItems" | "rowPoints" | "roundPoints">
>;
export type PlayerListing = Api.RoundState<Omit<Api.ListRound, "drafts" | "review">>;
export type PlayerSync = Api.Sync;
export interface Channels {
  bluff: import("./games/bluff/types").Bluff;
  riskit: import("./games/riskit/types").Risk;
  revision: number;
  presenceRevision: number;
  presentation: Api.Presentation;
  roster: Api.Roster;
  buzzer: Api.Buzzer;
  teamLobby: Api.Lobby;

  [channel: string]: unknown;
}
export interface Snapshot extends Channels {
  ordering: Api.Ordering;
  listing: Api.Listing;
  sync: Api.Sync;
}
export interface PlayerSnapshot extends Channels {
  ordering: PlayerOrdering;
  listing: PlayerListing;
  sync: PlayerSync;
}
export interface DisplaySnapshot extends Channels {
  ordering: Api.RoundState<Omit<Api.OrderRound, "correctItems" | "teamOrder">>;
  listing: Api.RoundState<Omit<Api.ListRound, "drafts" | "teamItems" | "teamSubmitted">>;
  sync: Omit<Api.Sync, "connectedParticipantIds" | "selfParticipantId">;
}
export interface LiveOptions<S extends Channels = Snapshot> {
  role: Role;
  identity?: () => Record<string, string | number | null>;
  onSnapshot: (snapshot: S) => void;
  onConnectionChange?: (connected: boolean) => void;
}
export function createLiveConnection<S extends Channels = Snapshot>({
  role,
  identity = () => ({}),
  onSnapshot,
  onConnectionChange = () => {},
}: LiveOptions<S>) {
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
    const url = new URL("/api/v1/live", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    url.search = signature;
    socket = new WebSocket(url);
    let ready = false;
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        socket.close();
        return;
      }
      if (
        message?.type !== "snapshot" ||
        typeof message.data?.presentation?.screen !== "string" ||
        !message.data.roster ||
        !message.data.teamLobby
      ) {
        socket.close();
        return;
      }
      syncLanguage(message.data.language);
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
