# Create a quiz

Copy the [TEMPLATE folder](../quiz-data/variations/template) to `quiz-data/variations/my-quiz/`. Its [quiz-config.json](../quiz-data/variations/template/quiz-config.json) shows all supported fields with placeholders and working media. Replace the sample text and files, remove unused fields and keep only the games you want. For a complete game, open [DEMO](../quiz-data/variations/beispiel-quiz/quiz-config.json).

Use lowercase letters, digits and hyphens for folder and instance names. Create a new instance for each playthrough. Leave the variation unchanged during play.

## Field guide

- **Quiz** — Set `title`, at least one entry in `teams` and at least one module in `games`. Each team has a `name` and integer `startingScore`. Optional `color` IDs must be unique. Choose from `sun`, `cyan`, `rose`, `green`, `violet`, `orange`, `blue`, `pink`, `lime`, `coral`, `mint` and `lavender`.
- **Jeopardy** — Each category has a `name` and one question per entry in `values`, in matching order. Both question and answer require text, an image, audio or a combination. Set `reviewQuestionAfterAnswer` to allow a second look at the clue.
- **Order Up** — Set `maxPoints` and choose `relative` for correctly ordered pairs or `exact` for correct positions. Provide 3 to 7 distinct `items` in solution order. Both `itemMaps` and `solutionImage` are optional.
- **List It** — Use `displayCategory` for the hint players see before the question opens.
- **Sync Up** — Set `maxPoints`, `maxParticipants` (default 4) and `timeLimitSeconds` once for the module. Each question needs only an `id` and `prompt`.

- **Bluff** — Supply a title, prompt, answer and at least three distinct `decoys` per question. Keep answers and decoys within 120 characters. Set `timeLimitSeconds` and `voteSeconds` for writing and voting.
- **Risk It** — Supply a category in `title`, a short `clue`, a full `prompt` and an `answer`. Set `timeLimitSeconds` up to 60 for bidding and `answerSeconds` for the oral response.

Use unique question IDs within each timed module. Order Up and List It also require a `title`, `prompt` and `timeLimitSeconds` per question. Use positive whole numbers for timers, point awards and board values. All `translation` objects are optional.

## Participation and scoring

- **Jeopardy, Order Up and List It** use as many phones per team as the smallest connected team. Empty teams sit out. Connect before the question opens. Larger teams rotate, giving priority to phones with fewer turns. Order Up and List It keep a shared team response. Coordinate edits because the latest submitted list replaces the previous one.
- **Jeopardy** adds or subtracts the selected board value.
- **Order Up** multiplies `maxPoints` by the square of the fraction of correct pairs (relative) or positions (exact). Two correct pairs out of three earn 133 of 300. Untouched orders score zero.
- **List It** awards 75% of `maxPoints` in proportion to the best net count. The other 25% decreases evenly by rank, from full bonus to zero. Ties average the occupied bonuses. Round once, after combining both parts. Nonpositive counts earn zero. With two teams on five and four entries, the scores are 300 and 180.
- **Sync Up** needs at least one registered player per team and two people overall. Register everyone before locking the roster. The host sees which mode will be used. Unlock between questions to change the roster.
  - **Within teams** applies when every team has at least two players. The smallest roster and `maxParticipants` set the number of rotating voters per team. Each picks an active teammate, including themselves. With n voters, matching pairs above the random baseline of 1/n earn points up to full unanimity. Missing votes never match. With four voters, two pairs earn 33 of 300, three matching votes earn 100 and unanimity earns 300.
  - **Whole room** applies when any team has one player. Teams may discuss their pick. One rotating representative per team votes for anyone registered, including themselves and people between turns. The timer defaults to 15 seconds and the host can adjust it. Teams picking the most popular person get `maxPoints`. Tied leaders count if they each receive at least two votes. There are no points for missing votes or when every pick is different. With two teams, matching picks earn both teams full points.
- **Bluff and Risk It** use one phone per team. Solo phones take control automatically. Teammates can claim a free seat, release it or take over five seconds after a disconnect. The host can release a seat immediately.
- **Bluff** needs at least two teams. Review privately, mark true submissions correct and save equivalent bluffs with identical wording to merge them. Clear an entry to reject it or request a 30-second rewrite. Correct writers earn `correctPoints` (300) and skip voting. Finding the truth earns `guessPoints` (150). A bluff earns the fraction of eligible opponents it fooled times `foolCap` (150), split equally among coauthors. Exclude correct writers and coauthors from that fraction. Abstentions still count as eligible. The guessing and bluff rewards together cannot exceed the writing reward. Older configs can drop `foolPoints` and set both `guessPoints` and `foolCap` to 150.

### Risk It

Each team starts with one bank of 500 for the entire module. Only the auction winner answers aloud. A correct 200 bid returns 400 including the stake, taking the bank to 700. A miss takes it to 300. Passing costs nothing.

- Bids start at 50 in steps of 50. The opening limit (`maxBid`) is 300. Half the profit above the opening bank raises that limit, up to 450, rounded down to a legal bid. Teams can never exceed their bank.
- Late raises leave five seconds to respond, up to 60 seconds total. Teams can match the highest available limit during the final window. Ties favour fewer prior auction wins, then a lower score at module entry, then the first matching bid.
- With `cooldown` enabled and at least three solvent teams, the previous winner sits out one auction. With two, a team winning two consecutive auctions has its next limit capped at the opponent’s limit. Voided auctions do not count.
- **Cash out** adds the displayed payout once. The bank pays in full through 800 (opening bank plus one base bid). Each additional four bank points add one scoreboard point, up to 1,100 (opening bank plus two base bids). A bank of 1,250 pays 912. A team passing throughout earns 500, so it can lose at most 600 points of its lead to a perfect run.

## Try the demo

DEMO has 61 bilingual German–English questions and prompts. Its folder keeps the original `beispiel-quiz` ID for saved games. Join **Team Rot** in the [phone view](http://localhost:8000/player) and return to the hub between games.

| Game | Questions | Try this |
| --- | ---: | --- |
| Jeopardy | 25 | Open the buzzer for **Augen auf** at 100. Try **Klang & Musik** at 500 with display audio enabled. |
| Order Up | 7 | Drag the values or move them with the arrows in **Zahlenfolge**, lock answers and reveal each position. **Am Rhein** includes a solution image. |
| List It | 7 | Submit colours for **Farben des Regenbogens**, end the timer and review answers. |
| Sync Up | 11 | Select **Add test players** and **Lock roster**. Start a prompt and press **Simulate votes** before time runs out. |
| Bluff | 6 | Write a bluff, close submissions, review privately, publish the choices and reveal the truth last. |
| Risk It | 5 | Bid 300, judge the answer, play another question and cash out. |

The DEMO definitions for [grawlix](https://www.dictionary.com/browse/grawlix), [muselet](https://maisons-champagne.com/en/appellation/stages-in-winemaking/article/the-history-of-the-muselet-and-its-collectable) and [aglet](https://www.dictionary.com/browse/aglet) come from Dictionary.com and the Union des Maisons de Champagne.

## Bilingual questions

Write the main text in the usual fields. To show a second language alongside it, add a `translation` object to the question. Here is a Sync Up example.

```json
{
  "id": "late",
  "prompt": "Who is most likely to be late?",
  "translation": { "prompt": "Wer kommt am ehesten zu spät?" }
}
```

The main text appears first. The translation appears beneath it in a smaller, softer shade. Identical text appears once. You can use any two languages, regardless of the interface setting. Supply your own translations and keep them short enough to read on a phone. Each translated field needs a nonempty original. Omit fields you want to show only once.

| Module | Fields you can translate |
| --- | --- |
| Jeopardy | `question`, `answer` and the category’s `name` in its own `translation` object. Both answers appear at reveal. |
| Order Up | `title`, `prompt`, `items`. Supply one translation per item in the original order. Keep the original names as keys in `itemMaps`. |
| List It | `title`, `displayCategory`, `prompt` |
| Sync Up | `prompt` |
| Bluff | `title`, `prompt`, `answer`, `explanation`. Use the main language for decoys and bluffs. The translated answer appears at reveal. |
| Risk It | `title`, `clue`, `prompt`, `answer`, `explanation` |

See [examples for all six games](../quiz-data/variations/template/quiz-config.json). Keep IDs, scoring, media and time limits on the original question.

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

Order Up supports `itemMaps` and `solutionImage`. To override a game logo, use the [bundled base filename and case](../frontend/public/assets/Logos) with a WebP or PNG extension in the instance's `logos/` folder. For example, `Logo_Order_Up.webp` takes priority over `Logo_Order_Up.png`. For the main logo use `logo_Quiz.png`. The intro prefers `logo_Quiz.webm`, then `logo_Quiz.mp4`, then `logo_Quiz.png`.

## Saved games

Stop Quizbox before backing up or restoring `quiz-data/`. Each folder under `instances/` holds metadata, logo overrides, `session.json` and results. Revealing the winner saves two PNGs (podium and score history) and two semicolon-delimited CSVs. Removing an instance moves it to a hidden `.removed-…` folder.

You can copy Quiz-Show variations, instance metadata, logos and results. Python `state.json` files are ignored. Format 3 requires fresh instances for older sessions containing game state. Keep old instances for reference. Replace `pointsPerCorrect` and `pointsPerSync` with module-level `maxPoints` and check your configuration against TEMPLATE.
