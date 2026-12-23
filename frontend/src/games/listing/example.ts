import { word } from "../words";
import { tr } from "../../i18n.js";
import type * as Api from "../../contracts";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
import { rulesExampleShell } from "../../display/examples";
export default function listingRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "listing",
    tr("LIST IT · BEISPIEL"),
    tr("Nennt Obstsorten"),
    tr("Doppelte und ungültige Antworten bringen keinen zusätzlichen Treffer."),
  );
  const answers = element("div", "display-rules-example-answers");
  [
    [tr("Apfel"), "correct", tr("gültig")],
    [tr("Birne"), "correct", tr("gültig")],
    [tr("Apfel"), "duplicate", tr("doppelt")],
    [tr("Auto"), "wrong", tr("ungültig")],
  ].forEach(([answer, status, label]) => {
    const item = element("div", `display-rules-example-answer ${status}`);
    item.append(element("strong", "", answer), element("span", "", label));
    answers.append(item);
  });
  const summary = element(
    "strong",
    "display-rules-example-summary",
    tr("2 gültige Begriffe") + " · " + word("rankBonus"),
  );
  const podium = element("div", "display-rules-example-podium");
  example.placementPoints.forEach((points, index) => {
    const place = element("div", `place-${index + 1}`);
    place.append(
      element("span", "", tr("{1}. Platz", index + 1)),
      element("strong", "", `+${formatInteger(points)}`),
    );
    podium.append(place);
  });
  card.append(answers, summary, podium);
  return screen;
}
