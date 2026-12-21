# Create a quiz

Copy the [TEMPLATE folder](../quiz-data/variations/template) to `quiz-data/variations/my-quiz/`. Its [quiz-config.json](../quiz-data/variations/template/quiz-config.json) shows all supported fields with placeholders and working media. Replace the sample text and files, remove unused fields and keep only the games you want. For a complete game, open [DEMO](../quiz-data/variations/beispiel-quiz/quiz-config.json).

Use lowercase letters, digits and hyphens for folder and instance names. Create a new instance for each playthrough. Leave the variation unchanged during play.

## Field guide

- **Quiz** — Set `title`, at least one entry in `teams` and at least one module in `games`. Each team has a `name` and integer `startingScore`. Optional `color` IDs must be unique. Choose from `sun`, `cyan`, `rose`, `green`, `violet`, `orange`, `blue`, `pink`, `lime`, `coral`, `mint` and `lavender`.
- **Jeopardy** — Each category has a `name` and one question per entry in `values`, in matching order. Both question and answer require text, an image, audio or a combination. Set `reviewQuestionAfterAnswer` to allow a second look at the clue.
- **Order Up** — Set `pointsPerCorrect` and choose `relative` for correctly ordered pairs or `exact` for correct positions. Provide 3 to 7 distinct `items` in solution order. Both `itemMaps` and `solutionImage` are optional.
- **List It** — Use `displayCategory` for the hint players see before the question opens.
- **Sync Up** — Set `pointsPerSync` and `timeLimitSeconds` once for the module. Each question needs only an `id` and `prompt`.

Use unique question IDs within each timed module. Order Up and List It also require a `title`, `prompt` and `timeLimitSeconds` per question. Use positive whole numbers for timers, point awards and board values. All `translation` objects are optional.

## Try the demo

DEMO has 50 bilingual German–English questions and prompts. Its folder keeps the original `beispiel-quiz` ID for saved games. Join **Team Rot** in the [phone view](http://localhost:8000/player) and return to the hub between games.

| Game | Questions | Try this |
| --- | ---: | --- |
| Jeopardy | 25 | Open the buzzer for **Augen auf** at 100. Try **Klang & Musik** at 500 with display audio enabled. |
| Order Up | 7 | Drag the values or move them with the arrows in **Zahlenfolge**, lock answers and reveal each position. **Am Rhein** includes a solution image. |
| List It | 7 | Submit colours for **Farben des Regenbogens**, end the timer and review answers. |
| Sync Up | 11 | Select **Default setup**, **Add test players** and **Lock roster**. Start a prompt and press **Simulate votes** before time runs out. |

## Bilingual questions

Write the main text in the usual fields. To show a second language alongside it, add a `translation` object to the question. Here is a Sync Up example.

```json
{
  "id": "late",
  "prompt": "Who is most likely to be late?",
  "translation": { "prompt": "Wer kommt am ehesten zu spät?" }
}
```

Everyone sees both texts in that order, separated by **·**. You can use any two languages, regardless of the interface setting. Supply your own translations and keep them short enough to read on a phone. Each translated field needs a nonempty original. Omit fields you want to show only once.

| Module | Fields you can translate |
| --- | --- |
| Jeopardy | `question`, `answer` and the category’s `name` in its own `translation` object. Both answers appear at reveal. |
| Order Up | `title`, `prompt`, `items`. Supply one translation per item in the original order. Keep the original names as keys in `itemMaps`. |
| List It | `title`, `displayCategory`, `prompt` |
| Sync Up | `prompt` |

See [examples for all four games](../quiz-data/variations/template/quiz-config.json). Keep IDs, scoring, media and time limits on the original question.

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
