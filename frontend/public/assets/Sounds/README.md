# Quizbox audio

Except for the three Mixkit effects below, these original stereo recordings were synthesized for Quizbox at 44.1 kHz and encoded as MP3. They use oscillators, filtered noise and envelopes, with no sampled tracks or external audio dependencies.

- `lobby` plays during team setup and score history. `selection` plays on standby and in the game chooser. `tension` accompanies open Jeopardy questions.
- Each game owns `frontend/src/games/<id>/music.mp3`. The display discovers these loops at build time and falls back to selection music.
- Short cues cover joins, game selection, timed rounds, buzzes, answer reveals, point changes, placements, drumroll and the winning fanfare.

Only the audience display plays audio. Sound starts enabled. Click **Ton aktivieren** if the browser blocks autoplay. Adjust channels from the host toolbar.

## Original Mixkit effects

These recordings use the [Mixkit Sound Effects Free License](https://mixkit.co/license/#sfxFree).

- `buzzer.mp3`: “Game show buzz in” — https://mixkit.co/free-sound-effects/buzzer/
- `points-positive.mp3`: “Correct answer reward” — https://mixkit.co/free-sound-effects/game-show/
- `points-negative.mp3`: “Wrong answer fail notification” — https://mixkit.co/free-sound-effects/game-show/
