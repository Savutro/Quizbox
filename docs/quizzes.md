# Create a quiz

Copy the [demo variation](../quiz-data/variations/beispiel-quiz) to `quiz-data/variations/my-quiz/`. Edit `quiz-config.json` and put pictures and audio in `assets/`. The [alternative template](../questions.example.json) references an Earth picture you supply yourself.

Use lowercase letters, digits and hyphens for variation and instance names. Set the title and starting teams, then keep only the games you want under `games`. Create a new instance for each playthrough. Leave the variation unchanged during play.

## Try the demo

The German demo has four teams and 47 questions. Join **Team Rot** in the [phone view](http://localhost:8000/player) and return to the hub between games.

| Game | Questions | Try this |
| --- | ---: | --- |
| Jeopardy | 25 | Open the buzzer for **Augen auf** at 100. Try **Klang & Musik** at 500 with display audio enabled. |
| Order Up | 6 | Drag the values or move them with the arrows in **Zahlenfolge**, lock answers and reveal each position. **Am Rhein** includes a solution image. |
| List It | 6 | Submit colours for **Farben des Regenbogens**, end the timer and review answers. |
| Sync Up | 10 | Select **Standardverteilung**, **Testspieler hinzufügen** and **Teilnehmerliste sperren**. Start a prompt and press **Testspieler abstimmen lassen** before time runs out. |

## Media

Images preserve their proportions. Decorative backgrounds may crop. The lobby flags missing or unusual images.

| Use | Recommended pixels | Format |
| --- | --- | --- |
| Game logos | 1024 × 1024 | WebP or PNG |
| Custom main logo | Up to 1024 × 1024 | PNG with transparency |
| Questions and answers | 1600 × 900 | JPEG, WebP or PNG |
| Maps and solutions | 1920 × 1080 | PNG or WebP |
| Intro loop | 1024 × 1024 | WebM or MP4 |

```json
{
  "questionImage": { "src": "assets/bridge.jpg", "alt": "Bridge over the river" },
  "questionAudio": { "src": "assets/bells.mp3", "label": "Church bells" }
}
```

Order Up supports `itemMaps` and `solutionImage`. To override a logo, copy it into the instance's `logos/` folder using the [original filename and case](../frontend/public/assets/Logos). Game logos also accept the original PNG names, with WebP taking priority. For the main logo use `logo_Quiz.png`. The intro prefers `logo_Quiz.webm`, then `logo_Quiz.mp4`, then `logo_Quiz.png`.

## Saved games

Stop Quizbox before backing up or restoring `quiz-data/`. Each folder under `instances/` holds metadata, logo overrides, `session.json` and results. Revealing the winner saves two PNGs (podium and score history) and two semicolon-delimited CSVs. Removing an instance moves it to a hidden `.removed-…` folder.

You can copy Quiz-Show variations, instance metadata, logos and results. Python `state.json` files are ignored. Quizbox backs up format 1 Go sessions as `session.v1.json` before saving format 2. To roll back, stop the server and restore the backup as `session.json`.
