# Module developer guide

Use [Order Up in Go](../internal/games/ordering) and [its TypeScript clients](../frontend/src/games/ordering) as a working example of a timed game. For immediate input, see [Jeopardy's buzzer](../internal/games/jeopardy/game.go).

The walkthrough uses `trivia` as a new ID. Use it consistently in the quiz config, Go registry and frontend folder. Keep the same ID after shipping so saved sessions still resolve.

## 1. Define the quiz data

Copy the [demo](../quiz-data/variations/beispiel-quiz) into a local variation. Start with only `games.trivia` enabled. For example, a timed module can use the shared question fields.

```json
{
  "timeLimitSeconds": 20,
  "questions": [
    { "id": "capital", "title": "Geography", "prompt": "What is the capital of Italy?" }
  ]
}
```

Add the configuration type to `Games` in [contracts.ts](../frontend/src/contracts.ts). Validate the raw module config in Go and give the host useful feedback in `config.ts`. Keep solutions out of public presentation data.

## 2. Register the Go module

Create `internal/games/trivia/game.go`. Define a state type and a factory, then import the package and append `trivia.Definition()` to the registry in [main.go](../cmd/quizbox/main.go).

```go
package trivia

import (
    "encoding/json"

    "quizbox/internal/game"
    "quizbox/internal/quiz"
)

type Game struct {
    game.Round
}

func Definition() game.Definition {
    return game.Definition{
        ID: "trivia", Channel: "trivia", Label: "Trivia",
        Logo: "Logo_Trivia.svg", Timed: true,
        New: func() game.Module { return &Game{} },
        Validate: func(raw json.RawMessage) error {
            _, err := quiz.ReadTimed(raw)
            return err
        },
    }
}
```

Complete the [Module interface](../internal/game/game.go) on `*Game`. See the [small test module](../internal/session/session_test.go) for a full lifecycle without scoring.

| Method | Responsibility |
| --- | --- |
| `Apply(game.Context, game.Command) error` | Decode extra fields with `Command.Fields`. Check the role, phase, round and team. Reject malformed input with `game.Invalid` and obsolete actions with `game.Stale`. |
| `Snapshot(game.Context) game.View` | Build a fresh view per role. Start with `g.Round.View(ctx)`. Show a phone its own answer and keep solutions private until reveal. Concurrent readers share the module. |
| `Expire(now int64) bool` | Transition once at the deadline in Unix milliseconds. Return true only when state changes. |

Export persistent fields for JSON storage. Use `ctx.Now` for time and `ctx.Team` for membership. An unassigned phone has team index −1. With `Timed` enabled, Go resolves questions by ID from the variation. Use `Round.Start`, `Round.Active` and `Round.Control` for shared checks.

Choose a participation model using the [shared helpers](../internal/game/participation.go).

- For equal numbers of active phones, call `g.Rotation.Pick(ctx.Groups, 0)` once when the host opens a question. Retain the rotation across rounds. Check `Has(ctx.Team, ctx.Device)` on every submission and call `Describe` in the snapshot. For named participants, [Sync Up](../internal/games/sync/game.go) rotates registered IDs instead.
- For one team controller, initialise `game.NewControllers(ctx)` each question. Call `Handle` before accepting player input or a host release. Return immediately when it handles a command. Use `Describe` to publish control status without exposing device IDs. See [Bluff](../internal/games/bluff/game.go).
- For a bank spanning multiple questions, keep balances outside the embedded round. [Risk It](../internal/games/riskit/game.go) records each transaction and pays the ledger once. Test restoring between questions and retrying settlement.

For automatic awards, implement `game.Scorable`. The embedded round supplies `RoundID`. Return points in quiz team order from `Points`, implement `Analytics` and handle the internal `confirm-distribution` action. Go saves the award, history and round transition together.

## 3. Add the three browser views

Add interface copy to [messages.ts](../frontend/src/messages.ts) using German keys and English, French and Italian translations. Call `tr("…")` in TypeScript. Static templates are localized before mounting. Keep player input and quiz content out of the UI dictionary. [Playable](../internal/quiz/content.go) expands translated question fields for both Go and the host. Extend its field list for new content types.

Create `frontend/src/games/trivia/`. Vite discovers these files at build time.

| File | What to implement |
| --- | --- |
| [index.ts](../frontend/src/games/ordering/index.ts) | Default export satisfying `GameDefinition`. Set the ID, label, order, logo, host template and scoreboard mode. |
| [config.ts](../frontend/src/games/ordering/config.ts) | Export `validate(config)` for the variation. |
| [rules.ts](../frontend/src/games/ordering/rules.ts) and [example.ts](../frontend/src/games/ordering/example.ts) | Return instructions and a graphic from `rules`. Include `gameId` in the public example. Default-export its renderer from `example.ts`. |
| [host.ts](../frontend/src/games/ordering/host.ts) | Export `mount(root, options)`. Subscribe to the channel, send commands and publish the screen. Return cleanup for subscriptions, observers and timers. |
| [player.ts](../frontend/src/games/ordering/player.ts) | Export `template` from `./phone.html?raw` and `mount(root, ctx)`. Return `update(snapshot)` and optional `tick` and `destroy`. Use `ctx.signal` for listeners. |
| [display.ts](../frontend/src/games/ordering/display.ts) | Export `scenes` keyed by screen name. Each renderer receives presentation, root and channel state. See [optional display hooks](../frontend/src/display/modules.ts). |

Place the host template in `frontend/public/views/trivia.html` and the logo in `frontend/public/assets/Logos/`. Add the channel to the relevant [live snapshot types](../frontend/src/live-client.ts). If the screen name differs from the channel, declare the mapping in the display and player modules.

To add a game soundtrack, put a looping stereo `music.mp3` beside `display.ts`. Vite bundles it automatically. The audience hears it during the rules example and gameplay. Without a track, Quizbox continues the selection loop. The optional `music` hook can return `"silent"` or `"tension"` for individual scenes.

Keep role-specific styles with the module in `host.css`, `display.css` and `player.css`. Import them from the matching entry points in [styles](../frontend/styles) (`app.css` for the host). Reuse the colours, fonts, media sizing and reduced motion rules in [theme.css](../frontend/styles/theme.css). Scope game selectors to the module so another game can use the same layout.

### Module styling

Render authored text with `element()` from [display/dom.ts](../frontend/src/display/dom.ts) or `setQuizText(node, text)` from [quiz-text.ts](../frontend/src/quiz-text.ts). They show the second language below the first using the line separator from the playable quiz. Keep the original string for lookups such as Order Up image maps. Avoid combining an interface label and a translated field in one string.

Use [table.css](../frontend/styles/table.css) for the shared game appearance. Add `module-surface trivia` to the host and display roots and `trivia` to the phone card. Set `--accent` for headings and card edges and `--wash` for the background glow on those roots. For the chooser, use a square SVG with a 512 × 512 viewBox, a rounded gold frame, a central symbol and the game title below it. See [Bluff](../frontend/public/assets/Logos/Logo_Bluff.svg) for proportions. Reserve Quizbox gold for primary actions, selected answers, points and clocks. Reuse `table-grid`, `table-tile` and `table-clock` where possible. Keep changes inside the module so the lobby, toolbar and scoreboard stay consistent.

## 4. Trace an answer and test it

In Order Up, the [phone](../frontend/src/games/ordering/player.ts) sends `roundId`, `teamsRevision`, `teamIndex` and the ordered item IDs through `ctx.send`. The server validates the permutation and sends each role its own view. The host requests scoring with `commitSession({ action: "distribute", game: "ordering", roundId: round.id })`.

Test the new module alone and alongside the existing games. Cover wrong teams, stale rounds, duplicate submissions, hidden answers, reconnects, deadline expiry, session restore and repeated awards. Add a host, phone and display flow to [quiz.spec.ts](../tests/quiz.spec.ts).

Run `make generate` if you changed [shared schemas](../contracts), then `make check test e2e`. See the [README](../README.md#development) for setup.
