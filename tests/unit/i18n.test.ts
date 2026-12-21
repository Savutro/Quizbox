import { expect, it } from "vitest";
import { messages } from "../../frontend/src/messages";
import { localizeTemplate, tr } from "../../frontend/src/i18n";

it("preserves interpolation arguments in every language", () => {
  const slots = (s: string) => s.match(/\{\d+\}/g)?.sort() ?? [];
  for (const [key, translations] of Object.entries(messages)) {
    for (const text of translations) {
      expect(text.trim(), key).not.toBe("");
      expect(slots(text), key).toEqual(slots(key));
    }
  }
});

it("localizes static labels without interpreting user names as markup or placeholders", () => {
  const root = document.createElement("section");
  root.innerHTML = '<button aria-label="Spiel erstellen">Spiel erstellen</button>';
  localizeTemplate(root);
  expect(root.textContent).toBe("Create game");
  expect(root.firstElementChild?.getAttribute("aria-label")).toBe("Create game");
  expect(tr("{1} entfernen", "Rot {2}")).toBe("Remove Rot {2}");
});
