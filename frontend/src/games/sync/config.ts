import { tr } from "../../i18n.js";
import type { QuizConfig } from "../../host/types";
import { requireString } from "../../validation.js";
export function validate(config: QuizConfig) {
  const sync = config.games.sync;
  if (!sync || typeof sync !== "object" || Array.isArray(sync))
    throw new Error(tr("games.sync muss ein Objekt sein."));
  if (!Number.isInteger(sync.timeLimitSeconds) || sync.timeLimitSeconds <= 0) {
    throw new Error(tr("games.sync.timeLimitSeconds muss eine positive Ganzzahl sein."));
  }
  if (!Number.isInteger(sync.pointsPerSync) || sync.pointsPerSync <= 0) {
    throw new Error(tr("games.sync.pointsPerSync muss eine positive Ganzzahl sein."));
  }
  if (!Array.isArray(sync.questions) || !sync.questions.length) {
    throw new Error(tr("games.sync.questions muss mindestens einen Prompt enthalten."));
  }
  const syncIds = new Set<string>();
  sync.questions.forEach((question, index) => {
    const path = `games.sync.questions[${index}]`;
    requireString(question?.id, `${path}.id`);
    requireString(question?.prompt, `${path}.prompt`);
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(question.id) || syncIds.has(question.id)) {
      throw new Error(
        tr("{1}.id muss eindeutig sein und darf nur Buchstaben, Zahlen und Bindestriche enthalten.", path),
      );
    }
    syncIds.add(question.id);
  });
}
