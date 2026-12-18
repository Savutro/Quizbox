import type { Snapshot } from "../live-client.js";
type Subscription = {
  key: string;
  onState: (value: unknown, snapshot: Snapshot) => void;
  onConnectionChange: (online: boolean) => void;
  revision?: string;
};
import { createLiveConnection } from "../live-client.js";

const subscriptions = new Map<symbol, Subscription>();
let latest: Snapshot | null = null;
let connection: ReturnType<typeof createLiveConnection> | null = null;
let connected = false;

function deliver(subscription: Subscription, snapshot: Snapshot) {
  const value = snapshot?.[subscription.key];
  if (value === undefined) return;

  const version = value && typeof value === "object" && "version" in value ? value.version : undefined;
  if (version !== undefined) {
    const serverSessionId = snapshot.presentation?.serverSessionId || null;
    const revision = `${serverSessionId}:${version}:${snapshot.presenceRevision}`;
    if (subscription.revision === revision) return;
    subscription.revision = revision;
  }

  subscription.onState(value, snapshot);
}

function ensureConnection() {
  if (connection) return;
  connection = createLiveConnection({
    role: "host",
    onConnectionChange(value) {
      connected = value;
      subscriptions.forEach(({ onConnectionChange }) => onConnectionChange(value));
    },
    onSnapshot(snapshot) {
      latest = snapshot;
      subscriptions.forEach((subscription) => deliver(subscription, snapshot));
    },
  });
}

export function subscribeHostState<K extends keyof Snapshot & string>(
  key: K,
  onState: (value: Snapshot[K], snapshot: Snapshot) => void,
  onConnectionChange: Subscription["onConnectionChange"] = () => {},
) {
  const id = Symbol(key);
  const subscription: Subscription = {
    key,
    onState: (value, snapshot) => onState(value as Snapshot[K], snapshot),
    onConnectionChange,
    revision: undefined,
  };
  subscriptions.set(id, subscription);
  ensureConnection();
  onConnectionChange(connected);
  if (latest?.[key] !== undefined) {
    queueMicrotask(() => {
      if (latest && subscriptions.get(id) === subscription) deliver(subscription, latest);
    });
  }
  return () => subscriptions.delete(id);
}

export function latestHostSnapshot() {
  return latest;
}
