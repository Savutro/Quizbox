import { tr } from "./i18n.js";
import { element } from "./display/dom";
import type { QuizConfig } from "./host/types";
import { gameDefinition } from "./game-catalog.js";

export interface Graphic {
  kind: string;
  example: { gameId: string } & Partial<import("./contracts").Example>;
  render(area: HTMLElement): void;
}
interface Model {
  gameId: string;
  title: string;
  summary: string;
  steps: string[];
  graphic: Graphic;
}
interface Options {
  actionLabel: string;
  onAction: (trigger: HTMLButtonElement) => Promise<void>;
  onBack: () => void;
  onShowExample: () => Promise<void>;
}

const modules = import.meta.glob<{ rules: (id: string, title: string, config: QuizConfig) => Model }>(
  "./games/*/rules.ts",
  { eager: true },
);
export function buildGameRules(gameId: string, config: QuizConfig | null) {
  if (!config) throw new Error(tr("Quiz fehlt."));
  return modules["./games/" + gameId + "/rules.ts"].rules(gameId, gameDefinition(gameId)!.label, config);
}

function renderGraphic(graphic: Graphic, onShowExample: Options["onShowExample"]) {
  const area = element("div", `game-rules-graphic ${graphic.kind}`);
  graphic.render(area);
  const show = element(
    "button",
    `secondary-button rules-example-toggle rules-${graphic.kind}-example-toggle`,
    tr("Beispiel auf Display zeigen"),
  );
  show.type = "button";
  show.addEventListener("click", async () => {
    show.disabled = true;
    try {
      await onShowExample?.();
      show.textContent = tr("Beispiel wird angezeigt");
    } catch (error) {
      show.textContent = tr("Erneut versuchen");
      console.error(tr("Spielbeispiel konnte nicht angezeigt werden:"), error);
    } finally {
      show.disabled = false;
    }
  });
  const example = element("div", "rules-example");
  example.append(area, show);
  return example;
}

export function renderGameRules(model: Model, { actionLabel, onAction, onBack, onShowExample }: Options) {
  const screen = element(
    "section",
    `game-rules-screen module-surface ${model.gameId} game-rules-${model.gameId}`,
  );
  const panel = element("div", "game-rules-panel");
  const eyebrow = element("p", "game-rules-eyebrow", tr("So wird gespielt"));
  const title = element("h1", "", model.title);
  const summary = element("p", "game-rules-summary", model.summary);
  const steps = element("ol", "game-rules-steps");
  model.steps.forEach((step) => steps.append(element("li", "", step)));
  panel.append(eyebrow, title, summary, renderGraphic(model.graphic, onShowExample), steps);
  if (actionLabel && onAction) {
    const actions = element("div", "game-rules-actions");
    if (onBack) {
      const back = element("button", "secondary-button", tr("Zurück zur Spielauswahl"));
      back.type = "button";
      back.addEventListener("click", onBack);
      actions.append(back);
    }
    const action = element("button", "primary-button", actionLabel);
    action.type = "button";
    action.addEventListener("click", () => onAction(action));
    actions.append(action);
    panel.append(actions);
  }
  screen.append(panel);
  return screen;
}
