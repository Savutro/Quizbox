import { tr } from "../../i18n.js";
import type { QuizConfig } from "../../host/types";
import { requireString, validateImage } from "../../validation.js";
export function validate(config: QuizConfig) {
  const ordering = config.games.ordering;
  if (!ordering || typeof ordering !== "object" || Array.isArray(ordering))
    throw new Error(tr("games.ordering muss ein Objekt sein."));
  if (!Number.isInteger(ordering.pointsPerCorrect) || ordering.pointsPerCorrect <= 0) {
    throw new Error(tr("games.ordering.pointsPerCorrect muss eine positive Ganzzahl sein."));
  }
  if (ordering.scoringMode !== undefined && !["relative", "exact"].includes(ordering.scoringMode)) {
    throw new Error(tr("games.ordering.scoringMode muss relative oder exact sein."));
  }
  if (!Array.isArray(ordering.questions) || !ordering.questions.length) {
    throw new Error(tr("games.ordering.questions muss mindestens eine Frage enthalten."));
  }
  const orderingIds = new Set<string>();
  ordering.questions.forEach((question, index) => {
    const path = `games.ordering.questions[${index}]`;
    requireString(question?.id, `${path}.id`);
    requireString(question?.title, `${path}.title`);
    requireString(question?.prompt, `${path}.prompt`);
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(question.id) || orderingIds.has(question.id)) {
      throw new Error(
        tr("{1}.id muss eindeutig sein und darf nur Buchstaben, Zahlen und Bindestriche enthalten.", path),
      );
    }
    orderingIds.add(question.id);
    if (!Number.isInteger(question.timeLimitSeconds) || question.timeLimitSeconds <= 0) {
      throw new Error(tr("{1}.timeLimitSeconds muss eine positive Ganzzahl sein.", path));
    }
    if (!Array.isArray(question.items) || question.items.length < 3 || question.items.length > 7) {
      throw new Error(tr("{1}.items muss 3 bis 7 Einträge in der richtigen Reihenfolge enthalten.", path));
    }
    const unique = new Set<string>();
    question.items.forEach((item, itemIndex) => {
      requireString(item, `${path}.items[${itemIndex}]`);
      const key = item.trim().toLocaleLowerCase();
      if (unique.has(key)) throw new Error(tr("{1}.items muss eindeutige Einträge enthalten.", path));
      unique.add(key);
    });
    if (question.itemMaps !== undefined) {
      if (!question.itemMaps || typeof question.itemMaps !== "object" || Array.isArray(question.itemMaps)) {
        throw new Error(tr("{1}.itemMaps muss ein Objekt sein.", path));
      }
      Object.entries(question.itemMaps).forEach(([item, image]) => {
        if (!question.items.includes(item))
          throw new Error(tr("{1}.itemMaps enthält ein unbekanntes Element: {2}.", path, item));
        validateImage(image, `${path}.itemMaps[${JSON.stringify(item)}]`);
      });
    }
    validateImage(question.solutionImage, `${path}.solutionImage`);
  });
}
