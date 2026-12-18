# Quizbox
A quiz app based upon "quizzy" by @Patertuck

## Local quiz night

Quizbox runs one quiz at a time. The Go executable contains the Vite build,
logos, sounds, standby videos and QR generator. Keep the writable quiz-data
directory in your working directory, or supply its path with -data.

For a fresh clone, [build the executable](#build-and-test) first. Run from the project directory on Linux.

```sh
./bin/quizbox
```

On Windows use PowerShell.

```powershell
.\bin\quizbox.exe
```

Open [the host](http://localhost:8000) on the computer running the process.
Select a quiz variation, create an instance and continue to the team lobby.
Open [the audience display](http://localhost:8000/display) on the projector
and enable sound there. On the same Wi-Fi, phones can scan the displayed
QR code or enter the printed HTTP address, for example http://192.168.1.42:8000.
The LAN root opens the phone UI. The explicit /player and /display URLs work
locally and on the LAN. Only loopback requests can operate the host.

The server listens on all interfaces. Use a trusted LAN with no public
port forwarding. HTTP traffic is unencrypted and players choose their own
teams. If the computer has several network adapters, choose the Wi-Fi address
for the QR code with the following command.

```sh
./bin/quizbox -ip 192.168.1.42 -port 8000 -data ./quiz-data
```

## Try every module

Choose **Quizzy – Der grosse Quizabend** and create an instance such as
`probe`. The [German demo](quiz-data/variations/beispiel-quiz/quiz-config.json)
has four teams and 47 playable questions. To try it alone, open
[the player](http://localhost:8000/player) in another browser window, join
Team Rot and start the quiz from the host window.

| Game | Examples | What to try |
| --- | ---: | --- |
| Jeopardy | 25 | Pick **Augen auf** for 100 points and open the buzzer. The 500-point tile shows a diagram on reveal. Enable display audio for **Klang & Musik** at 100 and 500 points. |
| Order Up | 6 | Drag the five values in **Zahlenfolge**. Lock answers and reveal each position. **Am Rhein** also has a solution diagram under **Bild zeigen**. |
| List It | 6 | Enter colours in **Farben des Regenbogens**, end the timer and review the submissions. Try **Quer durchs Land** for a longer round. |
| Sync Up | 10 | Select **Standardverteilung**, **Testspieler hinzufügen** and **Teilnehmerliste sperren**. Choose a prompt, start the timer and press **Testspieler abstimmen lassen** before the eight seconds expire. |

Return to the hub between games. To replay from scratch without changing an
earlier run or its exports, create another instance of the same variation.

## Windows host with WSL development

Run `make windows` in WSL. From the repository root in WSL, launch the
Windows executable directly. The first command only reads network settings.

```sh
./bin/quizbox.exe -diagnose
./bin/quizbox.exe
```

Use the Windows Wi-Fi IPv4 address printed by the diagnostic on phones.
If automatic selection picks a different adapter, use
`./bin/quizbox.exe -ip 192.168.1.42` with your actual Wi-Fi address.
The flag sets the QR address. It does not change firewall rules or bind
to a particular interface. If localhost works but the phone cannot load
`http://192.168.1.42:8000/player`, check the Windows network profile, inbound
access for Quizbox on your trusted private network and guest Wi-Fi isolation.
Only run one copy against a given data directory.

## Build and test

Use Go 1.24 or later, Node.js 22.23 and npm. Run these targets from Linux
or WSL. Production machines only need the executable and quiz-data.

| Command | Purpose |
| --- | --- |
| `make setup` | Install dependencies and Playwright Chromium |
| `make dev` | Start Go on port 8000 and Vite on 127.0.0.1 port 5173 with API and WebSocket proxying |
| `make generate` | Regenerate TypeScript after editing the API schemas |
| `make check test` | Run type, lint, formatting, vet, Go race and frontend unit checks |
| `make coverage` | Measure Go coverage across internal packages and write bin/coverage.out |
| `make e2e` | Build and run browser tests with temporary quiz data on port 18422 |
| `make benchmark` | Measure Go snapshot generation with 50 viewers |
| `make build windows` | Build the local executable and Windows amd64 executable in bin |
| `make release` | Package Linux and Windows amd64 builds with the example variation under release |

For frontend development open http://127.0.0.1:5173. Restart `make dev` for Go
changes. Use the production build for phone testing. Vite only serves loopback.
Build targets bundle the frontend before Go embeds it. For a release, copy the
appropriate release folder, run the executable from that folder and retain
your own quiz-data directory on upgrades. The release target skips existing
example files. Use a fresh release directory to refresh the demo.

See [architecture](docs/architecture.md) for the API and state boundaries.

## Quiz files

Use [the example](quiz-data/variations/beispiel-quiz/quiz-config.json)
or [the original template](questions.example.json). The latter references an optional Earth picture you supply yourself. Use lowercase letters,
digits and hyphens in names. Only configured games appear in the hub.

- Each variation has a quiz-config.json and an optional assets directory.
- Each instance holds instance.json, logos, session.json and results.
- Existing variations, instance metadata, logo overrides and results can
  be copied from Quiz-Show. Python state.json files are ignored. Go sessions
  start fresh, then resume from session.json. Stop the server before backing
  up or replacing quiz-data. On activation, Quizbox keeps a copy of a
  format 1 session as session.v1.json and uses format 2 on the next save.
  To roll back, stop Quizbox and restore the older session backup. Keep the variation unchanged during a quiz.
- Removing an instance moves it to a hidden .removed-… folder under instances.
- Revealing the winning team creates five PNGs and two semicolon-delimited
  CSV files. Existing results are retained.

### Media guide

Use the following source sizes as recommendations. Existing images keep their
proportions. Only decorative backgrounds fill and crop. The lobby lists
missing or unusual quiz pictures. Use a descriptive alt field for images.

| Use | Recommended pixels | Format |
| --- | --- | --- |
| Main and game logos | 1024 × 1024 | PNG |
| Questions and answers | 1600 × 900 | JPEG, WebP or PNG |
| Maps and solutions | 1920 × 1080 | PNG or WebP |
| Intro logo loop | 1024 × 1024 | WebM or MP4 |
| Standby background | 1920 × 1080 | JPEG or MP4 |

For example, put a file in the variation's assets folder and use
`"questionImage": {"src":"assets/bridge.jpg","alt":"Bridge over the river"}`.
Audio uses src and label. Order Up accepts itemMaps and solutionImage.
Override an instance logo using the same case-sensitive filename as in
[the logo folder](frontend/public/assets/Logos). Intro video selection
prefers logo_Quiz.webm, then logo_Quiz.mp4, with logo_Quiz.png as fallback.

See [Adding a game](docs/games.md) for the module contracts.
