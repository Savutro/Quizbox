import { test, expect } from "@playwright/test";
test("play all four games with host, phone and display", async ({ page: host, browser }) => {
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const screen = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  for (const page of [host, phone, screen]) {
    page.on("pageerror", (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    page.on("response", async (r) => {
      if (r.status() >= 400 && !r.url().includes("/api/state"))
        console.log(
          r.url(),
          r.request().postData()?.slice(0, 110),
          r.status(),
          (await r.text().catch(() => "")).slice(0, 120),
        );
    });
  }
  const click = (name: string) => host.getByRole("button", { name, exact: true }).click();
  const enter = async (id: string) => {
    await host.locator('a[href="#/' + id + '"]').click();
    await host.locator(".game-rules-actions .primary-button").click();
  };
  const hub = () => host.locator(".back-to-hub:visible").first().click();
  await host.goto("/");
  await host.fill("#master-slot-name", "night");
  await click("Spiel erstellen");
  await host.click(".start-continue");
  await expect(host.locator("#team-editors li")).toHaveCount(4);
  await phone.goto("/player");
  await screen.goto("/display");
  await phone.getByText("Beitreten", { exact: true }).first().click();
  await expect(phone.getByText("Beigetreten")).toBeVisible();
  await host.click("#start-button");
  await expect(screen.locator(".display-hub-game")).toHaveCount(4);
  await enter("jeopardy");
  await host.locator(".tile").first().click();
  await host.click("#buzzer-control-button");
  for (const page of [screen, host]) {
    const picture = page.locator(".quiz-picture:visible").first();
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(picture).toHaveCSS("object-fit", "contain");
    await expect(picture).toBeInViewport({ ratio: 0.98 });
    await expect(page.locator(".jeopardy-transition-overlay")).toHaveCount(0);
    await page.screenshot({ path: "test-results/" + (page === host ? "host" : "display") + ".png" });
  }
  await phone.click("#buzz-button");
  await expect(host.locator("#buzzer-active-team")).toHaveText("Team Rot");
  await host.click("#reveal-button");
  await host.click("#continue-button");
  await hub();
  await enter("ordering");
  await host.locator(".ordering-question-card").first().click();
  await click("Starten");
  await expect(phone.locator("#ordering-list li")).toHaveCount(5);
  await click("Antworten sperren");
  for (let i = 0; i < 5; i++) await host.locator(".solution-cell:not(.revealed)").first().click();
  await click("Punkte anzeigen");
  await click("Punkte verteilen");
  await click("Zurück zu den Fragen");
  await hub();
  await enter("listing");
  await host.locator(".listing-question-card").first().click();
  await click("Starten");
  await phone.fill("#listing-entry", "Rot");
  await phone.press("#listing-entry", "Enter");
  await expect(phone.locator("#listing-items")).toContainText("Rot");
  await click("Jetzt auswerten");
  await host.click(".listing-accept");
  await click("Prüfung abschliessen");
  await click("Punkte verteilen");
  await click("Zurück zu den Aufgaben");
  await hub();
  await enter("sync");
  await click("Standardverteilung");
  await click("Testspieler hinzufügen");
  await click("Teilnehmerliste sperren");
  await host.locator(".sync-question-card").first().click();
  await click("Timer starten");
  await click("Testspieler abstimmen lassen");
  await expect(host.getByText("Punkte verteilen", { exact: true })).toBeVisible({ timeout: 12000 });
  await click("Punkte verteilen");
  await click("Weiter");
  await host.reload();
  await expect(host.locator(".sync-question-card.completed")).toBeVisible();
  host.once("dialog", (dialog) => dialog.accept());
  await host.keyboard.press("Control+Shift+v");
  // The template loads before the save completes. Tied teams share a reveal.
  const winner = host.locator("#podium .rank-1");
  await expect(winner).toBeAttached();
  const placements = await host.locator("#standing-reveals .standing-reveal, #podium .podium-place").count();
  for (let i = 0; i < placements; i++) await host.keyboard.press("ArrowRight");
  await expect(winner).toHaveClass(/is-revealed/);
  await expect(host.locator("#final-export-status")).toContainText("Export gespeichert", { timeout: 12000 });
  expect(errors).toEqual([]);
});

test("30 live phone connections, snapshot privacy and viewport widths", async ({ page }) => {
  await page.goto("/player");
  const count = await page.evaluate(async () => {
    const connections = Array.from(
      { length: 30 },
      (_, i) => new WebSocket("ws://" + location.host + "/ws/live?role=player&deviceId=mobile-test-" + i),
    );
    const snapshots = await Promise.all(
      connections.map(
        (ws) =>
          new Promise<boolean>((resolve, reject) => {
            ws.onmessage = (e) => {
              const msg = JSON.parse(e.data);
              resolve(
                msg.type === "snapshot" &&
                  !!msg.data.teamLobby &&
                  !msg.data.state &&
                  !e.data.includes("ownerDeviceId"),
              );
            };
            ws.onerror = reject;
          }),
      ),
    );
    connections.forEach((ws) => ws.close());
    return snapshots.filter(Boolean).length;
  });
  expect(count).toBe(30);
  for (const width of [320, 360, 390, 430, 844]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("the demo includes all four games and decodable pictures and audio", async ({ page, request }) => {
  const path = "/quiz-content/beispiel-quiz/";
  const response = await request.get(path + "quiz-config.json");
  expect(response.ok()).toBeTruthy();
  const { games, teams }: import("../frontend/src/host/types").QuizConfig = await response.json();
  expect(teams).toHaveLength(4);
  expect(games.jeopardy!.categories).toHaveLength(5);
  const tiles = games.jeopardy!.categories.flatMap((category) => category.questions);
  expect(tiles).toHaveLength(25);
  expect(games.ordering!.questions.length).toBeGreaterThanOrEqual(6);
  expect(games.listing!.questions.length).toBeGreaterThanOrEqual(6);
  expect(games.sync!.questions.length).toBeGreaterThanOrEqual(10);
  const images = [
    ...tiles.flatMap((q) => [q.questionImage, q.answerImage]),
    ...games.ordering!.questions.map((q) => q.solutionImage),
  ].filter((img) => img !== undefined);
  const tracks = tiles
    .flatMap((q) => [q.questionAudio, q.answerAudio])
    .filter((track) => track !== undefined);
  expect(images.length).toBeGreaterThanOrEqual(3);
  expect(tracks.length).toBeGreaterThanOrEqual(2);
  await page.goto("/player");
  for (const image of images) {
    expect(image.alt.trim()).not.toBe("");
    const [width, height] = await page.evaluate(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, path + image.src);
    expect(width).toBeGreaterThanOrEqual(1600);
    expect(width / height).toBeCloseTo(16 / 9);
  }
  for (const track of tracks) {
    const duration = await page.evaluate(async (url) => {
      const bytes = await (await fetch(url)).arrayBuffer();
      const context = new OfflineAudioContext(1, 1, 44100);
      return (await context.decodeAudioData(bytes)).duration;
    }, path + track.src);
    expect(duration).toBeGreaterThan(0);
  }
});
