import type * as Api from "./contracts";
export function requireString(value: unknown, path: string) {
  if (typeof value !== "string" || value.trim() === "")
    throw new Error(`${path} muss eine nicht leere Zeichenfolge sein.`);
}

export function validateImage(image: import("./media").Picture | undefined, path: string) {
  if (image === undefined) return;
  if (!image || typeof image !== "object" || Array.isArray(image))
    throw new Error(`${path} muss ein Objekt sein.`);
  requireString(image.src, `${path}.src`);
  requireString(image.alt, `${path}.alt`);
  const src = image.src.replaceAll("\\", "/");
  if (!src.startsWith("assets/") || src.split("/").includes("..") || /^[a-z]+:/i.test(src)) {
    throw new Error(`${path}.src muss ein relativer Pfad innerhalb von assets/ sein.`);
  }
}

export function validateAudio(audio: Api.Track | undefined, path: string) {
  if (audio === undefined) return;
  if (!audio || typeof audio !== "object" || Array.isArray(audio))
    throw new Error(`${path} muss ein Objekt sein.`);
  requireString(audio.src, `${path}.src`);
  requireString(audio.label, `${path}.label`);
  const src = audio.src.replaceAll("\\", "/");
  if (!src.startsWith("assets/") || src.split("/").includes("..") || /^[a-z]+:/i.test(src)) {
    throw new Error(`${path}.src muss ein relativer Pfad innerhalb von assets/ sein.`);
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
    throw new Error(`${path}.${textKey} muss eine Zeichenfolge sein.`);
  validateImage(item[imageKey], `${path}.${imageKey}`);
  validateAudio(item[audioKey], `${path}.${audioKey}`);
  if (
    !(typeof item[textKey] === "string" && item[textKey].trim()) &&
    item[imageKey] === undefined &&
    item[audioKey] === undefined
  ) {
    throw new Error(`${path} benötigt ${textKey}, ${imageKey}, ${audioKey} oder eine Kombination daraus.`);
  }
}
