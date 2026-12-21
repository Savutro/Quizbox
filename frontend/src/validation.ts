import { tr } from "./i18n.js";
import type * as Api from "./contracts";
export function requireString(value: unknown, path: string) {
  if (typeof value !== "string" || value.trim() === "")
    throw new Error(tr("{1} muss eine nicht leere Zeichenfolge sein.", path));
}

export function validateImage(image: import("./media").Picture | undefined, path: string) {
  if (image === undefined) return;
  if (!image || typeof image !== "object" || Array.isArray(image))
    throw new Error(tr("{1} muss ein Objekt sein.", path));
  requireString(image.src, `${path}.src`);
  requireString(image.alt, `${path}.alt`);
  const src = image.src.replaceAll("\\", "/");
  if (!src.startsWith("assets/") || src.split("/").includes("..") || /^[a-z]+:/i.test(src)) {
    throw new Error(tr("{1}.src muss ein relativer Pfad innerhalb von assets/ sein.", path));
  }
}

export function validateAudio(audio: Api.Track | undefined, path: string) {
  if (audio === undefined) return;
  if (!audio || typeof audio !== "object" || Array.isArray(audio))
    throw new Error(tr("{1} muss ein Objekt sein.", path));
  requireString(audio.src, `${path}.src`);
  requireString(audio.label, `${path}.label`);
  const src = audio.src.replaceAll("\\", "/");
  if (!src.startsWith("assets/") || src.split("/").includes("..") || /^[a-z]+:/i.test(src)) {
    throw new Error(tr("{1}.src muss ein relativer Pfad innerhalb von assets/ sein.", path));
  }
}

export function validateSide(
  item: import("./contracts").Tile,
  textKey: "question" | "answer",
  imageKey: "questionImage" | "answerImage",
  audioKey: "questionAudio" | "answerAudio",
  path: string,
) {
  if (item[textKey] !== undefined && typeof item[textKey] !== "string")
    throw new Error(tr("{1}.{2} muss eine Zeichenfolge sein.", path, textKey));
  validateImage(item[imageKey], `${path}.${imageKey}`);
  validateAudio(item[audioKey], `${path}.${audioKey}`);
  if (
    !(typeof item[textKey] === "string" && item[textKey].trim()) &&
    item[imageKey] === undefined &&
    item[audioKey] === undefined
  ) {
    throw new Error(
      tr("{1} benötigt {2}, {3}, {4} oder eine Kombination daraus.", path, textKey, imageKey, audioKey),
    );
  }
}
