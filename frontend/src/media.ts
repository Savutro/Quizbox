import { setQuizText } from "./quiz-text";
import { tr } from "./i18n.js";
export interface Picture {
  src: string;
  alt: string;
}
export function renderMedia(
  container: HTMLElement,
  text: string | null | undefined,
  image: Picture | null | undefined,
  refit: () => void,
) {
  container.replaceChildren();
  if (text?.trim()) {
    const label = document.createElement("div");
    setQuizText(label, text);
    label.className = text.length > 280 ? "auto-fit-text long-text" : "auto-fit-text";
    container.append(label);
  }
  if (!image) return;
  const picture = document.createElement("img");
  picture.alt = image.alt;
  picture.className = "quiz-picture";
  picture.addEventListener("load", refit, { once: true });
  picture.addEventListener(
    "error",
    () => {
      const error = document.createElement("span");
      error.className = "image-error";
      error.textContent = tr("Bild nicht verfügbar · ") + image.alt;
      picture.replaceWith(error);
      refit();
    },
    { once: true },
  );
  picture.src = image.src;
  container.append(picture);
}

// Check only the active variation. Browsers can read image dimensions before
// the game starts, including WebP files and rotated phone photographs.
export async function inspectPictures(config: unknown): Promise<string[]> {
  const sources = new Set<string>();
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    if ("src" in value && "alt" in value && typeof value.src === "string") sources.add(value.src);
    else Object.values(value).forEach(visit);
  }
  visit(config);
  const queue = [...sources];
  const warnings: string[] = [];
  async function worker() {
    while (queue.length) {
      const url = queue.shift()!;
      const file = url.split("/").pop();
      if (!/\.(png|jpe?g|webp|gif)$/i.test(url)) {
        warnings.push(file + tr(" – unbekanntes Bildformat"));
        continue;
      }
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
        const { naturalWidth: w, naturalHeight: h } = img;
        if (w < 1280 || h < 720 || Math.abs(w / h - 16 / 9) > 0.2) {
          warnings.push(file + " – " + w + " × " + h + tr(" px, empfohlen 1600 × 900 px"));
        }
      } catch {
        warnings.push(file + tr(" – Bild konnte nicht geladen werden"));
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
  return warnings;
}
