import type { QuizConfig } from "../../host/types";
import { requireString, validateSide } from "../../validation.js";
export function validate(config: QuizConfig) {
  const jeopardy = config.games.jeopardy;
  if (!jeopardy || typeof jeopardy !== "object" || Array.isArray(jeopardy))
    throw new Error("games.jeopardy muss ein Objekt sein.");
  if (!Array.isArray(jeopardy.values) || !jeopardy.values.length)
    throw new Error("games.jeopardy.values muss mindestens einen Punktewert enthalten.");
  jeopardy.values.forEach((value, index) => {
    if (!Number.isInteger(value) || value <= 0)
      throw new Error(`games.jeopardy.values[${index}] muss eine positive Ganzzahl sein.`);
  });
  if (!Array.isArray(jeopardy.categories) || !jeopardy.categories.length)
    throw new Error("games.jeopardy.categories muss mindestens eine Kategorie enthalten.");
  jeopardy.categories.forEach((category, categoryIndex) => {
    const path = `games.jeopardy.categories[${categoryIndex}]`;
    requireString(category?.name, `${path}.name`);
    if (
      category.reviewQuestionAfterAnswer !== undefined &&
      typeof category.reviewQuestionAfterAnswer !== "boolean"
    ) {
      throw new Error(`${path}.reviewQuestionAfterAnswer muss ein Wahrheitswert sein.`);
    }
    if (!Array.isArray(category.questions) || category.questions.length !== jeopardy.values.length) {
      throw new Error(`${path}.questions muss genau ${jeopardy.values.length} Einträge enthalten.`);
    }
    category.questions.forEach((item, rowIndex) => {
      const itemPath = `${path}.questions[${rowIndex}]`;
      if (!item || typeof item !== "object" || Array.isArray(item))
        throw new Error(`${itemPath} muss ein Objekt sein.`);
      validateSide(item, "question", "questionImage", "questionAudio", itemPath);
      validateSide(item, "answer", "answerImage", "answerAudio", itemPath);
    });
  });
}
