import { messages } from "./messages.js";

type Language = "en" | "de" | "fr" | "it";
type Message = keyof typeof messages;
const columns = { en: 0, fr: 1, it: 2 } as const;

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "de" || value === "fr" || value === "it";
}

async function preference(): Promise<Language> {
  if (import.meta.env.TEST || typeof document === "undefined") return "en";
  try {
    const response = await fetch("/api/v1/language", { cache: "no-store" });
    const value = response.ok && (await response.json());
    if (isLanguage(value)) return value;
  } catch {
    // Live snapshots can restore the setting after a connection failure.
  }
  const previous = sessionStorage.getItem("ui-language");
  return isLanguage(previous) ? previous : "en";
}

export const language = await preference();

export function syncLanguage(value: unknown) {
  if (!isLanguage(value) || value === language) return;
  sessionStorage.setItem("ui-language", value);
  location.reload();
}

export function tr(key: Message, ...values: unknown[]): string {
  const template = language === "de" ? key : messages[key][columns[language]];
  return template.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index) - 1]));
}

function translate(text: string) {
  const key = text.trim();
  return Object.hasOwn(messages, key) ? text.replace(key, () => tr(key as Message)) : text;
}

// Run only on static markup, before inserting quiz content or player input.
export function localizeTemplate(root: Document | Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.trim()) node.data = translate(node.data);
  }
  for (const element of root.querySelectorAll("[title],[aria-label],[alt],[placeholder]")) {
    for (const name of ["title", "aria-label", "alt", "placeholder"]) {
      const value = element.getAttribute(name);
      if (value) element.setAttribute(name, translate(value));
    }
  }
}

if (typeof document !== "undefined") {
  document.documentElement.lang = language;
  localizeTemplate(document);
  const labels = {
    active: tr("Aktiv"),
    offline: tr("Offline"),
    unlock: tr("↶ Freischalten"),
    disconnected: tr("Verbindung unterbrochen · Eingaben sind kurz gesperrt"),
  };
  for (const [name, label] of Object.entries(labels)) {
    document.documentElement.style.setProperty("--label-" + name, JSON.stringify(label));
  }
}

export function serverError(message?: string) {
  return message && Object.hasOwn(messages, message) ? tr(message as Message) : message;
}
