import { word } from "../words";
import { tr } from "../../i18n.js";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
import type { QuizConfig } from "../../host/types";
import { listingPlacementPoints } from "../../listing-points.js";
export function rules(gameId: string, title: string, config: QuizConfig) {
  const points = listingPlacementPoints(config.teams.length, config.games.listing!.maxPoints);
  const graphic = {
    kind: "podium",
    label: tr("Platzierungspunkte"),
    points,
    note: tr(
      "Bei Gleichstand werden die Punkte aller gemeinsam belegten Plätze zusammengezählt und gleichmässig geteilt.",
    ),
  };
  return {
    gameId,
    title,
    summary:
      tr("Sammelt als Team möglichst viele unterschiedliche, gültige Begriffe.") + " " + word("rotate"),
    steps: [
      tr("Gebt eure Begriffe vor Ablauf der Zeit auf dem Team-Handy ein."),
      tr(
        "Doppelte Begriffe zählen nur einmal; ungültige Antworten können abgelehnt oder mit einem Minuspunkt gewertet werden.",
      ),
      tr("Die Teams werden nach der Zahl ihrer gültigen Begriffe platziert."),
    ],
    graphic: {
      kind: graphic.kind,
      example: { gameId, placementPoints: graphic.points },
      render(area: HTMLElement) {
        area.append(element("strong", "rules-graphic-label", graphic.label));
        const podium = element("div", "rules-podium");
        graphic.points.forEach((points, index) => {
          const place = element("div", `rules-podium-place place-${index + 1}`);
          place.append(element("span", "", `${index + 1}.`), element("strong", "", formatInteger(points)));
          podium.append(place);
        });
        area.append(podium);
        if (graphic.note) area.append(element("small", "", graphic.note));
      },
    },
  };
}
