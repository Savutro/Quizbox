import type { QuizConfig } from "../../host/types";
import { requireString, validateImage } from "../../validation.js";
export function validate(config: QuizConfig) {
  const ordering = config.games.ordering;
  if (!ordering || typeof ordering !== "object" || Array.isArray(ordering))
    throw new Error("games.ordering muss ein Objekt sein.");
  if (!Number.isInteger(ordering.pointsPerCorrect) || ordering.pointsPerCorrect <= 0) {
    throw new Error("games.ordering.pointsPerCorrect muss eine positive Ganzzahl sein.");
  }
  if (ordering.scoringMode !== undefined && !["relative", "exact"].includes(ordering.scoringMode)) {
    throw new Error("games.ordering.scoringMode muss relative oder exact sein.");
  }
  if (!Array.isArray(ordering.questions) || !ordering.questions.length) {
    throw new Error("games.ordering.questions muss mindestens eine Frage enthalten.");
  }
  const orderingIds = new Set<string>();
  ordering.questions.forEach((question, index) => {
    const path = `games.ordering.questions[${index}]`;
    requireString(question?.id, `${path}.id`);
    requireString(question?.title, `${path}.title`);
    requireString(question?.prompt, `${path}.prompt`);
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(question.id) || orderingIds.has(question.id)) {
      throw new Error(
        `${path}.id muss eindeutig sein und darf nur Buchstaben, Zahlen und Bindestriche enthalten.`,
      );
    }
    orderingIds.add(question.id);
    if (!Number.isInteger(question.timeLimitSeconds) || question.timeLimitSeconds <= 0) {
      throw new Error(`${path}.timeLimitSeconds muss eine positive Ganzzahl sein.`);
    }
    if (!Array.isArray(question.items) || question.items.length < 3 || question.items.length > 7) {
      throw new Error(`${path}.items muss 3 bis 7 Einträge in der richtigen Reihenfolge enthalten.`);
    }
    const unique = new Set<string>();
    question.items.forEach((item, itemIndex) => {
      requireString(item, `${path}.items[${itemIndex}]`);
      const key = item.trim().toLocaleLowerCase();
      if (unique.has(key)) throw new Error(`${path}.items muss eindeutige Einträge enthalten.`);
      unique.add(key);
    });
    if (question.itemMaps !== undefined) {
      if (!question.itemMaps || typeof question.itemMaps !== "object" || Array.isArray(question.itemMaps)) {
        throw new Error(`${path}.itemMaps muss ein Objekt sein.`);
      }
      Object.entries(question.itemMaps).forEach(([item, image]) => {
        if (!question.items.includes(item))
          throw new Error(`${path}.itemMaps enthält ein unbekanntes Element: ${item}.`);
        validateImage(image, `${path}.itemMaps[${JSON.stringify(item)}]`);
      });
    }
    validateImage(question.solutionImage, `${path}.solutionImage`);
  });
}
