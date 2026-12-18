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

## Build and test

Use Go 1.24 or later and Node.js 22.23 with npm. Build the frontend before
compiling Go because go:embed reads frontend/dist. Rebuild the executable
after changing frontend files. The dev script watches for Vite changes.

```sh
npm ci
npm run build
go build -o bin/quizbox ./cmd/quizbox
go test -race ./...
go vet ./...
npx playwright install chromium
npm test
```

`npm test` builds the frontend and a temporary Go executable. Playwright
uses port 18422 and a separate copy of the demo. It exercises the host,
display and phone together, checks 30 simultaneous player connections and
decodes the demo media. Set `CHROMIUM` to use an existing Chromium executable.
Run `npm run check` for type checking alone. On Windows build with
`go build -o bin/quizbox.exe ./cmd/quizbox`.
A Linux host can also cross-compile with the following command.

```sh
GOOS=windows GOARCH=amd64 go build -o bin/quizbox.exe ./cmd/quizbox
```

## Quiz files

Use [the example](quiz-data/variations/beispiel-quiz/quiz-config.json)
or [the original template](questions.example.json). The latter references an optional Earth picture you supply yourself. Use lowercase letters,
digits and hyphens in names. Only configured games appear in the hub.

- Each variation has a quiz-config.json and an optional assets directory.
- Each instance holds instance.json, logos, session.json and results.
- Existing variations, instance metadata, logo overrides and results can
  be copied from Quiz-Show. Python state.json files are ignored. Go sessions
  start fresh, then resume from session.json. Stop the server before backing
  up or replacing quiz-data. Keep the variation unchanged during a quiz.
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
