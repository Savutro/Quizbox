# Quizbox architecture

Quizbox runs one active instance in one Go process. The executable serves
embedded Vite output and reads a writable quiz-data directory. The intended
workload is a host, an audience display and roughly 50 phones on a trusted LAN.
Run a single writer per data directory. There is no database or external service.

## State and responsibilities

- The host selects screens and questions, controls reveals, reviews answers
  and requests score adjustments. TypeScript handles interaction, media,
  animations, charts, PNG rendering and temporary form state.
- Go validates commands against the lobby, module state and variation.
  It owns deadlines, accepted submissions, points, score history and events.
  A host can explicitly correct a score. The session revision protects the
  ledger against stale edits. A round ID identifies a distribution.
- The server serializes changes, evaluates them on private copies and publishes
  durable changes after replacing session.json. Player requests arriving
  together share a save over a window of up to 8 ms plus processing time.
  Host changes and instance switches flush pending votes first. A failed
  write rejects the batch. The recent command ID list is bounded to 256.
- Presentation updates can be broadcast without writing a file. The next
  durable change saves the presentation without transient effects. Presence
  is connection state and has a separate revision. New sockets receive
  an immediate snapshot. Existing sockets share connection updates over a
  25 ms window. A game change still triggers an immediate broadcast.
- Each WebSocket receives a current snapshot for its role. Slow readers can
  skip intermediate updates. Reconnection restores the latest view. Device
  identifiers associate phones with submissions and are not authentication.

## Internal HTTP API

All paths below are relative to `/api/v1`. The host requires loopback access.
Player commands and the player and display WebSockets are available on the LAN.

| Method and path | Use |
| --- | --- |
| GET /info, /library | Join URLs and quiz selection |
| POST /instances | Create and activate an instance |
| POST /instances/{name}/activate | Switch to an existing instance |
| PATCH or DELETE /instances/{name} | Rename or archive an instance |
| GET /session, /snapshot | Restore the host ledger or read live channels |
| POST /commands, /player/commands | Submit a host or player command |
| GET /live | Upgrade to WebSocket with role and optional deviceId |
| POST /exports | Save results |

Commands use type, payload and an optional request ID. The host includes
instanceName. Stale commands return HTTP 409. On a conflict, read the current
state before issuing a new command. Run `make generate` after editing the
schemas in contracts. They define the session command variants, command
envelopes, error codes, join information, library, lobby, roster and score
ledger. CI checks for drift in the generated files. Game payloads, analytics
and role-specific live views still use hand-written types. Type generation
provides compile-time checks. Go validates incoming commands at runtime.

## Frontend decision

Keep TypeScript and Vite. Each screen has a defined lifecycle, the clients
share one live connection per page, and game-specific renderers are discovered
at build time. A UI framework would also work inside the embedded bundle.
Reconsider one if new games frequently duplicate DOM reconciliation or
lifecycle handling. Start with one self-contained screen and measure the
maintenance benefit before converting other screens.

The host exposes a read-only top-level view of runtime state. The store
queues session edits and checks the instance before sending and accepting
each response. Game modules own their rule examples, screen behavior and
temporary UI state. Jeopardy uses a progress hook for its board. A new
persisted field or analytics category can still require schema, Go and
reporting changes. See [Adding a game](games.md).

## Verification

`make test` runs the Go race detector and frontend unit tests. `make e2e`
runs all four modules and verifies a 50-player Sync Up burst, reconnect and
four vote changes per player. It reports the single-tab burst separately
from the first and subsequent bursts on independent connections. The reported p95 includes HTTP
and the personalized live acknowledgement. Loopback timings vary with load
and exclude Wi-Fi and physical phone rendering. `make benchmark` measures
server snapshot work separately.
