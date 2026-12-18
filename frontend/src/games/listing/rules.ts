import type { QuizConfig } from "../../host/types";
import { listingPlacementPoints } from "../../listing-points.js";
export function rules(gameId: string, title: string, config: QuizConfig) {
  const points = listingPlacementPoints(config.teams.length);
  return {
    gameId,
    title,
    summary: "Sammelt als Team möglichst viele unterschiedliche, gültige Begriffe.",
    steps: [
      "Gebt eure Begriffe vor Ablauf der Zeit auf dem Team-Handy ein.",
      "Doppelte Begriffe zählen nur einmal; ungültige Antworten können abgelehnt oder mit einem Minuspunkt gewertet werden.",
      "Die Teams werden nach der Zahl ihrer gültigen Begriffe platziert.",
    ],
    graphic: {
      kind: "podium",
      label: "Platzierungspunkte",
      points,
      note: "Bei Gleichstand werden die Punkte aller gemeinsam belegten Plätze zusammengezählt und gleichmässig geteilt.",
    },
  };
}
