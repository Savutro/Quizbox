import { tr } from "../../i18n.js";
import type * as Api from "../../contracts";
import { element } from "../../display/dom";
import { formatInteger } from "../../format-number";
export default function orderingScoringExample(example: Api.Example) {
  const relative = example.scoringMode === "relative";
  const screen = element("section", "display-screen display-ordering-example");
  const content = element("div", "display-ordering-example-card");
  const heading = element("header", "display-ordering-example-heading");
  heading.append(
    element("span", "display-ordering-example-kicker", tr("ORDER UP · WERTUNGSBEISPIEL")),
    element("h1", "", tr("Alter – älteste Person zuerst")),
    element(
      "p",
      "",
      relative
        ? tr("Jedes Personenpaar wird miteinander verglichen.")
        : tr("Nur die exakt richtige Position zählt."),
    ),
  );

  const rows = element("div", "display-ordering-example-rows");
  const row = (label: string, values: { name: string; age: number }[], attempt = false) => {
    const section = element("section", `display-ordering-example-row${attempt ? " attempt" : " correct"}`);
    section.append(element("h2", "", label));
    const cards = element("div", "display-ordering-example-cards");
    values.forEach(({ name, age }, index) => {
      const card = element("div", "display-ordering-example-person");
      if (attempt && !relative) card.classList.add(index === 0 ? "match" : "miss");
      card.append(element("strong", "", name), element("span", "", tr("{1} Jahre", age)));
      cards.append(card);
    });
    section.append(cards);
    return section;
  };
  rows.append(
    row(tr("Richtige Reihenfolge"), [
      { name: "Anna", age: 40 },
      { name: "Ben", age: 30 },
      { name: "Clara", age: 20 },
    ]),
    row(
      tr("Reihenfolge des Teams"),
      [
        { name: "Anna", age: 40 },
        { name: "Clara", age: 20 },
        { name: "Ben", age: 30 },
      ],
      true,
    ),
  );

  const evaluation = element("div", "display-ordering-example-evaluation");
  if (relative) {
    [
      [tr("Anna vor Ben"), true],
      [tr("Anna vor Clara"), true],
      [tr("Ben vor Clara"), false],
    ].forEach(([label, correct]) => {
      evaluation.append(
        element(
          "span",
          `display-ordering-example-check ${correct ? "correct" : "wrong"}`,
          `${correct ? "✓" : "✕"} ${label}`,
        ),
      );
    });
  } else {
    evaluation.append(
      element("span", "display-ordering-example-check correct", tr("✓ Anna: Position 1")),
      element("span", "display-ordering-example-check wrong", tr("✕ Clara: Position 2")),
      element("span", "display-ordering-example-check wrong", tr("✕ Ben: Position 3")),
    );
  }
  const correctCount = relative ? 2 : 1;
  const total = 3;
  const result = element(
    "strong",
    "display-ordering-example-result",
    tr(
      "{1} von {2} {3} richtig  ×  {4}  =  {5} Punkte",
      correctCount,
      total,
      relative ? tr("Paaren") : tr("Positionen"),
      formatInteger(example.pointsPerCorrect),
      formatInteger(correctCount * example.pointsPerCorrect),
    ),
  );
  content.append(heading, rows, evaluation, result);
  screen.append(content);
  return screen;
}
