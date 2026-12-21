import { tr } from "../../i18n.js";
import type { QuizConfig } from "../../host/types";
import { requireString, validateSide } from "../../validation.js";
export function validate(config: QuizConfig) {
  const jeopardy = config.games.jeopardy;
  if (!jeopardy || typeof jeopardy !== "object" || Array.isArray(jeopardy))
    throw new Error(tr("games.jeopardy muss ein Objekt sein."));
  if (!Array.isArray(jeopardy.values) || !jeopardy.values.length)
    throw new Error(tr("games.jeopardy.values muss mindestens einen Punktewert enthalten."));
  jeopardy.values.forEach((value, index) => {
    if (!Number.isInteger(value) || value <= 0)
      throw new Error(tr("games.jeopardy.values[{1}] muss eine positive Ganzzahl sein.", index));
  });
  if (!Array.isArray(jeopardy.categories) || !jeopardy.categories.length)
    throw new Error(tr("games.jeopardy.categories muss mindestens eine Kategorie enthalten."));
  jeopardy.categories.forEach((category, categoryIndex) => {
    const path = `games.jeopardy.categories[${categoryIndex}]`;
    requireString(category?.name, `${path}.name`);
    if (
      category.reviewQuestionAfterAnswer !== undefined &&
      typeof category.reviewQuestionAfterAnswer !== "boolean"
    ) {
      throw new Error(tr("{1}.reviewQuestionAfterAnswer muss ein Wahrheitswert sein.", path));
    }
    if (!Array.isArray(category.questions) || category.questions.length !== jeopardy.values.length) {
      throw new Error(tr("{1}.questions muss genau {2} Einträge enthalten.", path, jeopardy.values.length));
    }
    category.questions.forEach((item, rowIndex) => {
      const itemPath = `${path}.questions[${rowIndex}]`;
      if (!item || typeof item !== "object" || Array.isArray(item))
        throw new Error(tr("{1} muss ein Objekt sein.", itemPath));
      validateSide(item, "question", "questionImage", "questionAudio", itemPath);
      validateSide(item, "answer", "answerImage", "answerAudio", itemPath);
    });
  });
}
