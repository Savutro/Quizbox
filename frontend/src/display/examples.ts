import { tr } from "../i18n.js";
import type { Example } from "../contracts";
import { element } from "./dom";
const examples = import.meta.glob<(example: Example) => HTMLElement>("../games/*/example.ts", {
  eager: true,
  import: "default",
});
export function renderExample(example: Example) {
  const render = examples["../games/" + example.gameId + "/example.ts"];
  if (!render) throw new Error(tr("Unbekanntes Spielbeispiel: ") + example.gameId);
  return render(example);
}
export function rulesExampleShell(gameId: string, kicker: string, title: string, subtitle: string) {
  const screen = element(
    "section",
    `display-screen module-surface ${gameId} display-rules-example display-rules-example-${gameId}`,
  );
  const card = element("div", "display-rules-example-card");
  const heading = element("header", "display-rules-example-heading");
  heading.append(
    element("span", "display-rules-example-kicker", kicker),
    element("h1", "", title),
    element("p", "", subtitle),
  );
  card.append(heading);
  screen.append(card);
  return { screen, card };
}
