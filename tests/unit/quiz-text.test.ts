import { expect, test } from "vitest";
import { setQuizText } from "../../frontend/src/quiz-text";
import { element } from "../../frontend/src/display/dom";

test("translated questions keep a single layout cell and treat both languages as text", () => {
  const card = element("button", "", "1 · 2 < 3\u2028<em>Übersetzung</em>");
  expect(card.children).toHaveLength(1);
  expect(card.firstChild?.firstChild?.textContent).toBe("1 · 2 < 3");
  expect(card.querySelector(".quiz-translation")?.textContent).toBe("<em>Übersetzung</em>");
  expect(card.querySelector("em")).toBeNull();
  setQuizText(card, "Title · Subtitle");
  expect(card.children).toHaveLength(0);
  expect(card.textContent).toBe("Title · Subtitle");
});
