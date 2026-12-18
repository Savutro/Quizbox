import type * as Api from "../../contracts";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
import { rulesExampleShell } from "../../display/examples";
export default function syncRulesExample(example: Api.Example) {
  const { screen, card } = rulesExampleShell(
    "sync",
    "SYNC UP · BEISPIEL",
    "Wer organisiert am ehesten einen Quizabend?",
    "Alle wählen heimlich eine Person aus dem eigenen Team.",
  );
  const votes = element("div", "display-rules-example-votes");
  ["Lea", "Noah", "Mia"].forEach((name) => {
    const vote = element("section", "display-rules-example-vote");
    vote.append(element("span", "", name), element("strong", "", "Lea"));
    votes.append(vote);
  });
  const result = element("div", "display-rules-example-sync-result");
  result.append(
    element("span", "", "3 von 3 wählen Lea"),
    element("strong", "", `Kompletter Sync: +${formatInteger(example.pointsPerSync)} Punkte`),
  );
  card.append(votes, result);
  return screen;
}
