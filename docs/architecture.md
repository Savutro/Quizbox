# Architecture

One Go process hosts one active quiz and serves three Vite entry points. The executable embeds the built frontend and shared media. Quiz variations, sessions and exports live in `quiz-data/`.

## From a click to a saved answer

1. The browser sends a command with `type`, `payload` and a request ID. The host includes `instanceName`. Phones use a device ID to reconnect. It is not an authentication credential.
2. Go checks the role, round and team against the active session. It applies the action to a private copy. The last 256 command IDs help detect repeats. HTTP 409 means the client should refresh its state.
3. The server batches player writes for up to 8 ms plus processing time. Host actions and instance switches flush the batch. A failed save rejects the batch and leaves committed state intact.
4. Each WebSocket receives a role-specific snapshot. Slow readers may skip intermediate updates. Reconnecting clients get the current state. Presence updates are grouped over 25 ms and have their own revision.

Go owns deadlines, accepted answers, scores, history and analytics. The host queues edits against the last acknowledged ledger revision. TypeScript handles navigation, media, animations, charts and PNG rendering. Presentation changes can broadcast immediately and persist with the next save.

## Internal API

Paths are relative to `/api/v1`. Only player commands and player or display WebSockets are available over the LAN.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/info`, `/library` | Join URLs and quiz selection |
| POST | `/instances`, `/instances/{name}/activate` | Create or switch instances |
| PATCH, DELETE | `/instances/{name}` | Rename or archive |
| GET | `/session`, `/snapshot` | Restore the ledger or read live channels |
| POST | `/commands`, `/player/commands` | Host and phone actions |
| GET | `/live` | WebSocket upgrade with role and optional device ID |
| POST | `/exports` | Save results |

[JSON schemas](../contracts) generate the shared TypeScript contracts. Game payloads and role views are typed in the frontend. Go validates requests at runtime.

## Frontend

Vite discovers [game modules](games.md) at build time. Each page shares a single live connection. Screens own their DOM and cleanup. Keep plain TypeScript while those lifecycles stay simple. If several games start duplicating rendering or cleanup logic, evaluate a framework on one screen first.

## Visual checks

Run `QUIZBOX_VISUALS=1 make e2e` after installing Playwright. The playthrough saves host, projector and phone screenshots under `test-results/visuals/`. Review the main actions, picture framing and score visibility. The projector test also checks 12 teams at 1280 × 720, 1920 × 1080 and 1024 × 768 with reduced motion.

The executable serves fonts and artwork locally from the Vite build. Original artwork lives in `frontend/artwork/` outside the build. See the [media guide](quizzes.md#media) for sizes and custom logos.
