import type * as Api from "../../contracts";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
import { rulesExampleShell } from "../../display/examples";
export default function listingRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "listing",
    "LIST IT · BEISPIEL",
    "Nennt Obstsorten",
    "Doppelte und ungültige Antworten bringen keinen zusätzlichen Treffer.",
  );
  const answers = element("div", "display-rules-example-answers");
  [
    ["Apfel", "correct", "gültig"],
    ["Birne", "correct", "gültig"],
    ["Apfel", "duplicate", "doppelt"],
    ["Auto", "wrong", "ungültig"],
  ].forEach(([answer, status, label]) => {
    const item = element("div", `display-rules-example-answer ${status}`);
    item.append(element("strong", "", answer), element("span", "", label));
    answers.append(item);
  });
  const summary = element("strong", "display-rules-example-summary", "2 gültige Begriffe");
  const podium = element("div", "display-rules-example-podium");
  example.placementPoints.forEach((points, index) => {
    const place = element("div", `place-${index + 1}`);
    place.append(
      element("span", "", `${index + 1}. Platz`),
      element("strong", "", `+${formatInteger(points)}`),
    );
    podium.append(place);
  });
  card.append(answers, summary, podium);
  return screen;
}
