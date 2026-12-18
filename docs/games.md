# Adding a game

Use one stable lowercase identifier for the configuration key, Go definition
and frontend directory. The four built-in games are registered at compile time.
Use Order Up as a reference for a timed game, or the buzzer for immediate input.

## Go

1. Add an internal/games package with a Definition factory returning
   game.Definition. Supply ID, Label, Channel, Logo, Validate and New. For a new game use the
   ID as its channel. Append the factory result to the registry in cmd/quizbox.
2. Implement game.Module on a pointer to a fresh state object. Export the Go
   fields that should survive JSON storage. Keep transient handles outside it.
   Use game.Context for time in milliseconds, device, role and team index.
   An unassigned player has team index -1.
3. Apply receives a decoded command. Use Command.Fields to decode additional
   module fields locally. Check player permissions and phase on every command.
   Return game.Stale for obsolete rounds. The server discards a rejected
   candidate. Keep filesystem, networking and UI logic outside the module.
4. Snapshot returns a new game.View for the specified role. Expose only
   deliberate public fields. Keep correct answers private until reveal and
   team submissions private until review. Expire changes state once when due.
   The server persists the transition and publishes snapshots.
5. Set Timed for modules that resolve prepared or started questions from
   the variation by ID. Use quiz.ReadTimed in Validate and check any extra
   constraints there. Embed game.Round for deadlines and shared controls.
   For automatic awards implement game.Scorable with RoundID, Points in
   team order and Analytics. The host sends a distribute request with the
   current ledger revision and round ID. Go calculates the award and saves
   the history, event and internal confirm-distribution transition together.
   A module without automatic scoring only needs game.Module. See the probe
   in internal/session/session_test.go for a small example.

## Vite

Under frontend/src/games create a directory named after the ID. Vite discovers
the files when it builds the three browser entry points.

| File | Contract |
| --- | --- |
| index.ts | Default export satisfying GameDefinition including order, label, logo, template and scoreboard |
| config.ts | Export validate(config) to check this game's variation data |
| rules.ts | Export rules(gameId, title, config) returning the rules model |
| host.ts | Export mount(root, options) and return a cleanup function |
| display.ts | Export scenes keyed by screen name, with a function receiving presentation, root and the channel snapshot. Optional sceneKey and animation hooks control redraws and award animations |
| player.ts | Export template and mount(root, ctx) returning update(snapshot) and optional tick() and destroy() |

Put the host template under frontend/public/views. Import module CSS from the
relevant entry. Shared data contracts live in frontend/src/contracts.ts.
Import the phone template from phone.html?raw. Use ctx.send(payload) for
device identity and ctx.signal to clean up listeners. Export screens or
channel for names that differ from the directory ID. The phone controller
remounts on a game, session or team change. A new statistics category or
custom rules graphic can require an additional shared renderer.

Send host actions with hostCommand(channel, payload). Publish public
presentation data through publishPresentation with the desired screen.
The live client uses /api/v1/live. Extend the relevant role snapshot types
in frontend/src/live-client.ts when adding fields.

Test a new module with the other games absent and present. Cover invalid input,
concurrent submissions, stale rounds, privacy before reveal, saved session
restore and repeated scoring. Then run the three-screen browser suite.
