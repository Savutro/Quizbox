import { tr } from "../../i18n.js";
import type { QuizConfig } from "../../host/types";
import { requireString } from "../../validation.js";
export function validate(config: QuizConfig) {
  const listing = config.games.listing;
  if (!listing || typeof listing !== "object" || Array.isArray(listing))
    throw new Error(tr("games.listing muss ein Objekt sein."));
  if (!Array.isArray(listing.questions) || !listing.questions.length) {
    throw new Error(tr("games.listing.questions muss mindestens eine Frage enthalten."));
  }
  const listingIds = new Set<string>();
  listing.questions.forEach((question, index) => {
    const path = `games.listing.questions[${index}]`;
    requireString(question?.id, `${path}.id`);
    requireString(question?.title, `${path}.title`);
    requireString(question?.displayCategory, `${path}.displayCategory`);
    requireString(question?.prompt, `${path}.prompt`);
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(question.id) || listingIds.has(question.id)) {
      throw new Error(
        tr("{1}.id muss eindeutig sein und darf nur Buchstaben, Zahlen und Bindestriche enthalten.", path),
      );
    }
    listingIds.add(question.id);
    if (!Number.isInteger(question.timeLimitSeconds) || question.timeLimitSeconds <= 0) {
      throw new Error(tr("{1}.timeLimitSeconds muss eine positive Ganzzahl sein.", path));
    }
  });
}
