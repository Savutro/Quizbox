# Adding a game

Use one stable lowercase identifier for the configuration key, Go definition
and frontend directory. The four built-in games are registered at compile time.
Use Order Up as a reference for a timed game, or the buzzer for immediate input.

## Go

1. Add an internal/games package with a Definition factory returning
   game.Definition. Supply ID, Channel, Logo and New. For a new game use the
   ID as its channel. Append the factory result to the registry in cmd/quizbox.
2. Implement game.Module on a pointer to a fresh state object. Export the Go
   fields that should survive JSON storage. Keep transient handles outside it.
   Use game.Context for time in milliseconds, device, role and team index.
   An unassigned player has team index -1.
3. Apply receives a decoded command. Use Command.Raw to decode additional
   module fields locally. Check player permissions and phase on every command.
   Return game.Stale for obsolete rounds. The server discards a rejected
   candidate. Keep filesystem, networking and UI logic outside the module.
4. Snapshot returns a new game.View for the specified role. Expose only
   deliberate public fields. Keep correct answers private until reveal and
   team submissions private until review. Expire changes state once when due.
   The server persists the transition and publishes snapshots.
5. For timed scoring, embed game.Round and implement Points in quiz team order.
   The host requests awards, updates score history and submits its state. Go
   checks the round ID, award ID and score deltas and applies the internal
   confirm-distribution action in the same saved session. Manual adjustments
   and question presentation currently originate on the host.

## Vite

Under frontend/src/games create a directory named after the ID. Vite discovers
the files when it builds the three browser entry points.

| File | Contract |
| --- | --- |
| index.ts | Default export satisfying GameDefinition including order, label, logo, template and scoreboard |
| config.ts | Export validate(config) to check this game's variation data |
| rules.ts | Export rules(gameId, title, config) returning the rules model |
| host.ts | Export mount(root, options) and return a cleanup function |
| display.ts | Export scenes keyed by screen name, with a function receiving presentation, root and the channel snapshot |
| player.ts | Export mount(container, send) returning update(snapshot) and optional destroy() |

Put the host template under frontend/public/views. Import module CSS from the
relevant entry. Shared data contracts live in frontend/src/contracts.ts.
The built-in games share a phone controller with game-specific helpers.
New phone modules can use the independent mount interface. A custom rules graphic
or new statistics category also needs a renderer in the shared presentation code.

Use hostCommand(channel, payload) and subscribeHostState(channel, callback)
for a live host view. Send public presentation data through publishPresentation
with screen equal to the module ID. Each tab shares one /ws/live connection.
Use the supplied phone send callback so the device identity is included.

Test a new module with the other games absent and present. Cover invalid input,
concurrent submissions, stale rounds, privacy before reveal, saved session
restore and repeated scoring. Then run the three-screen browser suite.
