import { test, expect } from "@playwright/test";

test("the host controls the interface language on all connected views", async ({
  page,
  context,
  request,
}) => {
  await request.post("/api/v1/language", { data: JSON.stringify("en") });
  const player = await context.newPage();
  const screen = await context.newPage();
  await Promise.all([page.goto("/"), player.goto("/player"), screen.goto("/display")]);
  const picker = page.locator("#ui-language");
  await expect(picker).toHaveValue("en");
  await expect(page.locator("#master-view h1")).toHaveText("Quiz selection");
  for (const [lang, title, phone, tv] of [
    ["fr", "Choix du quiz", "Participer", "Public"],
    ["it", "Selezione quiz", "Partecipa", "Pubblico"],
    ["de", "Quiz-Auswahl", "Mitspielen", "Publikumsansicht"],
    ["en", "Quiz selection", "Play", "Audience"],
  ]) {
    await picker.selectOption(lang);
    await expect(page.locator("#master-view h1")).toHaveText(title);
    await expect(player).toHaveTitle("Quizbox – " + phone);
    await expect(screen).toHaveTitle("Quizbox – " + tv);
    await expect(picker).toHaveValue(lang);
    await expect(picker).toBeInViewport({ ratio: 1 });
  }
});
