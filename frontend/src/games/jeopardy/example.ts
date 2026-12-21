import { tr } from "../../i18n.js";
import type * as Api from "../../contracts";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
import { rulesExampleShell } from "../../display/examples";
export default function jeopardyRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "jeopardy",
    tr("JEOPARDY · BEISPIEL"),
    tr("Allgemeinwissen"),
    tr("So laufen Frage, Buzzer und Wertung ab."),
  );
  const flow = element("div", "display-rules-example-flow jeopardy");
  const tile = element("section", "display-rules-example-block tile");
  tile.append(
    element("small", "", tr("Gewähltes Feld")),
    element("strong", "", formatInteger(example.value)),
  );
  const question = element("section", "display-rules-example-block question");
  question.append(
    element("small", "", tr("Frage")),
    element("strong", "", tr("Wie viele Minuten hat eine Stunde?")),
  );
  const answer = element("section", "display-rules-example-block answer");
  answer.append(element("small", "", tr("BUZZ · Antwort")), element("strong", "", tr("60 Minuten")));
  flow.append(
    tile,
    element("span", "display-rules-example-arrow", "→"),
    question,
    element("span", "display-rules-example-arrow", "→"),
    answer,
  );
  const results = element("div", "display-rules-example-results");
  results.append(
    element("strong", "correct", tr("Richtig: +{1}", formatInteger(example.value))),
    element("strong", "wrong", tr("Falsch: −{1}", formatInteger(example.value))),
  );
  card.append(flow, results);
  return screen;
}
