# Quizbox

Host a quiz on your computer, show it on a projector and let teams play from their phones. Quizbox runs on a local network with one executable and a writable `quiz-data/` folder. Based on Quizzy by @Patertuck.

[Preview the screens](docs/quizbox.webp) · [Create a quiz](docs/quizzes.md) · [Module developer guide](docs/games.md) · [Architecture](docs/architecture.md)

## Run a quiz

1. Download the Windows ZIP or Linux tarball from [Releases](https://github.com/Savutro/Quizbox/releases) and extract it. If no release is available yet, [build from source](#development).
2. From the extracted folder, run `.\quizbox.exe` in PowerShell or `./quizbox` on Linux.
3. Open the [host](http://localhost:8000) on that computer. Choose **DEMO — Quiznacht · Quiz Night**, create an instance and open the team lobby.
4. Open the [display](http://localhost:8000/display) on the projector. Sound starts automatically when allowed. If the browser blocks it, click **Enable sound**.
5. On the same Wi-Fi, scan the QR code or open the printed address, such as `http://192.168.1.42:8000`. To play alone, open the [phone view](http://localhost:8000/player) in another window.

Choose the language from the dropdown beside the globe in the host toolbar. Switch between rounds because connected pages reload. English is the default. German, French and Italian are also available. Quizbox saves the choice in `quiz-data/language.txt`. [Bilingual questions](docs/quizzes.md#bilingual-questions) are configured independently.

Play Jeopardy, Order Up, List It, Sync Up, Bluff or Risk It with the same teams. See [participation and scoring](docs/quizzes.md#participation-and-scoring) for uneven teams and Risk It cash-out.

The host toolbar shows the scene published by the server. Click a team name to edit its score or a completed question to unlock it again.

Only localhost can control the quiz. Use a trusted LAN because traffic uses plain HTTP. Run one copy per data folder. **When upgrading, stop Quizbox and keep your existing `quiz-data/`.** Start a fresh instance for quizzes played before the six-game update. Update scoring fields using the [field guide](docs/quizzes.md#field-guide). Use `-data PATH` to store it elsewhere.

### Windows and WSL

Build with `make windows` in WSL and run `./bin/quizbox.exe` from the repository root. Run `./bin/quizbox.exe -diagnose` to list Windows adapters and firewall profiles.

If the QR code shows the wrong adapter, pass `-ip` with the Windows Wi-Fi IPv4 address. This changes the advertised address only. If phones still cannot connect, check guest Wi-Fi isolation and Windows inbound access on your private network. The default TCP port is 8000. Change it with `-port`.

## Development

Use Linux or WSL with Go 1.24+, Node.js 22.23+, npm and Make.

| Command | Purpose |
| --- | --- |
| `make setup` | Install dependencies and Chromium |
| `make dev` | Run [Vite](http://127.0.0.1:5173) with a proxy to Go on port 8000. Restart for Go changes |
| `make build` or `make windows` | Embed the frontend and write `bin/quizbox` or `bin/quizbox.exe` |
| `make generate` | Refresh generated types after API schema changes |
| `make check test` | Run static checks, Go race tests and frontend unit tests |
| `make e2e` | Optional local browser tests for language switching, all games and 50 simulated phones |
| `make coverage` or `make benchmark` | Measure Go coverage or snapshot performance |

## Releases

From a clean, up-to-date `main`, run [`gct release`](https://github.com/Savutro/go-commit-tooling) and confirm the version. GCT updates `VERSION` and `CHANGELOG.md`, commits them and pushes the commit and `vX.Y.Z` tag.

[CI](.github/workflows/ci.yml) runs on pushes to `main` and pull requests targeting it. A version tag triggers the [release workflow](.github/workflows/go-release.yml). It checks the version and release notes, runs CI and publishes Windows and Linux amd64 archives plus `SHA256SUMS`. Each archive includes [DEMO](quiz-data/variations/beispiel-quiz) for playing and [TEMPLATE](quiz-data/variations/template) for authoring.

CI checks generated types, runs static checks and unit and race tests, then builds the frontend. Browser tests run locally on demand. GitHub Actions handles packaging. Local builds use `bin/`, which can be regenerated. The former `release/` folder is unused.
