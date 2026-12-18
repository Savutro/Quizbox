import type { QuizConfig } from "../../host/types";

export function rules(gameId: string, title: string, config: QuizConfig) {
  const values = config.games.jeopardy!.values;
  return {
    gameId,
    title,
    summary: "Wählt ein Feld, hört gut zu und buzzert, sobald ihr die Antwort wisst.",
    steps: [
      "Ein Team wählt eine Kategorie und einen Punktewert.",
      "Sobald die Spielleitung den Buzzer freigibt, darf jedes Team buzzern.",
      "Eine richtige Antwort bringt den Feldwert, eine falsche Antwort zieht ihn ab.",
    ],
    graphic: { kind: "jeopardy", values: [values[0], values.at(-1)!] },
  };
}
