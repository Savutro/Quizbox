import type { QuizConfig } from "./host/types";
export type Graphic =
  | { kind: "jeopardy"; values: number[] }
  | { kind: "ordering"; scoringMode: string; pointsPerCorrect: number }
  | { kind: "podium"; label: string; points: number[]; note: string }
  | { kind: "sync"; points: number };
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
import { formatInteger } from "./format-number.js";

import { gameDefinition } from "./game-catalog.js";
const modules = import.meta.glob<{ rules: (id: string, title: string, config: QuizConfig) => Model }>(
  "./games/*/rules.ts",
  { eager: true },
);
export function buildGameRules(gameId: string, config: QuizConfig | null) {
  if (!config) throw new Error("Quiz fehlt.");
  return modules["./games/" + gameId + "/rules.ts"].rules(gameId, gameDefinition(gameId)!.label, config);
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text: string | null = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null) node.textContent = text;
  return node;
}

function renderGraphic(graphic: Graphic, onShowExample: Options["onShowExample"]) {
  const area = element("div", `game-rules-graphic ${graphic.kind}`);
  if (graphic.kind === "jeopardy") {
    area.append(
      element("span", "rules-tile", formatInteger(graphic.values[0])),
      element("span", "rules-buzzer", "BUZZ"),
      element("span", "rules-tile", formatInteger(graphic.values[1])),
    );
  } else if (graphic.kind === "ordering") {
    area.append(element("span", "rules-ordering-example-hint", "Beispiel: Alter – älteste Person zuerst"));
  } else if (graphic.kind === "podium") {
    area.append(element("strong", "rules-graphic-label", graphic.label));
    const podium = element("div", "rules-podium");
    graphic.points.forEach((points, index) => {
      const place = element("div", `rules-podium-place place-${index + 1}`);
      place.append(element("span", "", `${index + 1}.`), element("strong", "", formatInteger(points)));
      podium.append(place);
    });
    area.append(podium);
    if (graphic.note) area.append(element("small", "", graphic.note));
  } else if (graphic.kind === "sync") {
    const votes = element("div", "rules-sync-votes");
    ["●", "●", "●"].forEach((value) => votes.append(element("span", "", value)));
    area.append(
      votes,
      element("span", "rules-sync-arrow", "→"),
      element("strong", "rules-sync-result", `+${formatInteger(graphic.points)}`),
    );
  }
  const show = element(
    "button",
    `secondary-button rules-example-toggle rules-${graphic.kind}-example-toggle`,
    "Beispiel auf Display zeigen",
  );
  show.type = "button";
  show.addEventListener("click", async () => {
    show.disabled = true;
    try {
      await onShowExample?.();
      show.textContent = "Beispiel wird angezeigt";
    } catch (error) {
      show.textContent = "Erneut versuchen";
      console.error("Spielbeispiel konnte nicht angezeigt werden:", error);
    } finally {
      show.disabled = false;
    }
  });
  area.append(show);
  return area;
}

export function renderGameRules(model: Model, { actionLabel, onAction, onBack, onShowExample }: Options) {
  const screen = element("section", `game-rules-screen game-rules-${model.gameId}`);
  const panel = element("div", "game-rules-panel");
  const eyebrow = element("p", "game-rules-eyebrow", "So wird gespielt");
  const title = element("h1", "", model.title);
  const summary = element("p", "game-rules-summary", model.summary);
  const steps = element("ol", "game-rules-steps");
  model.steps.forEach((step) => steps.append(element("li", "", step)));
  panel.append(eyebrow, title, summary, renderGraphic(model.graphic, onShowExample), steps);
  if (actionLabel && onAction) {
    const actions = element("div", "game-rules-actions");
    if (onBack) {
      const back = element("button", "secondary-button", "Zurück zur Spielauswahl");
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
