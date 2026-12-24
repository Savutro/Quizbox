import { test, expect } from "@playwright/test";
test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/language", { data: JSON.stringify("de") })).ok()).toBe(true);
});
test("play all six games with host, phone and display", async ({ page: host, browser }) => {
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const screen = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  if (process.env.QUIZBOX_VISUALS) await screen.emulateMedia({ reducedMotion: "reduce" });
  const capture = async (scene: string) => {
    if (!process.env.QUIZBOX_VISUALS) return;
    const pages = ["master", "intro"].includes(scene) ? { host } : { host, screen, phone };
    await Promise.all(
      Object.entries(pages).map(async ([role, page]) => {
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.allSettled([...document.images].map((image) => image.decode()));
          await Promise.allSettled(
            document
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
              .map((animation) => animation.finished),
          );
        });
        await page.screenshot({
          path: "test-results/visuals/" + scene + "-" + role + ".png",
          animations: "disabled",
        });
      }),
    );
  };
  test.setTimeout(100000);
  const errors: string[] = [];
  for (const page of [host, phone, screen]) {
    page.on("pageerror", (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    page.on("response", async (r) => {
      if (r.status() >= 400 && !r.url().includes("/api/v1/session"))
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
    await host.locator(".rules-example-toggle").click();
    const example = id === "ordering" ? ".display-ordering-example" : ".display-rules-example-" + id;
    await expect(screen.locator(example)).toBeVisible();
    await capture("tutorial-" + id);
    await host.locator(".game-rules-actions .primary-button").click();
  };
  const hub = async () => {
    await host.locator(".back-to-hub:visible").first().click();
    // The audience sees each score award in order before changing screens.
    await expect(screen.locator(".display-hub-game")).toHaveCount(6, { timeout: 15000 });
  };
  await host.goto("/");
  await host.locator("#master-config option").first().waitFor({ state: "attached" });
  await expect(host.locator("#master-config option:enabled")).toHaveText([
    "DEMO — Quiznacht · Quiz Night",
    "TEMPLATE — All fields",
  ]);
  await capture("master");
  await host.fill("#master-slot-name", "night");
  await click("Spiel erstellen");
  await host.locator(".start-continue").first().waitFor({ state: "attached" });
  await expect(host.locator("#ui-language")).toBeVisible();
  await capture("intro");
  await host.click(".start-continue");
  await expect(host.locator("#team-editors li").first()).toBeVisible();
  await phone.goto("/player");
  // Record actual, unmuted playback, excluding the browser's audio unlock pass.
  await screen.addInitScript(() => {
    const loops = new Set<HTMLMediaElement>();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.loop && !this.muted) loops.add(this);
      const audible = !this.muted;
      return play.call(this).then(() => {
        if (audible) {
          const root = document.documentElement;
          if (this.src.endsWith("signal.wav")) {
            root.dataset.clueBackground = String(
              Math.max(0, ...Array.from(loops, (el) => (el.paused || el.muted ? 0 : el.volume))),
            );
            this.addEventListener(
              "ended",
              () => {
                root.dataset.clueEnded = "true";
              },
              { once: true },
            );
          }
          if (root.dataset.clueEnded && this.loop && this.src.includes("/music-"))
            root.dataset.musicReturned = "true";
          root.dataset.played = (root.dataset.played ?? "") + " " + this.src;
        }
      });
    };
  });
  await screen.goto("/display");
  const audio = screen.locator("#display-audio-unlock");
  await expect
    .poll(
      async () =>
        (await audio.getAttribute("aria-pressed")) === "false" ||
        !!(await screen.locator("html").getAttribute("data-played")),
    )
    .toBe(true);
  if ((await audio.getAttribute("aria-pressed")) === "false") {
    await expect(audio).toHaveText(/Ton aktivieren/);
    await audio.click();
  }
  await expect(screen.locator("html")).toHaveAttribute("data-played", /lobby\.mp3/);
  await phone.getByText("Beitreten", { exact: true }).first().click();
  await expect(phone.getByText("Beigetreten")).toBeVisible();
  await capture("lobby");
  await host.click("#start-button");
  await expect(screen.locator(".display-hub-game")).toHaveCount(6);
  for (const logos of [host.locator(".game-card img"), screen.locator(".display-hub-game img")]) {
    await expect(logos).toHaveCount(6);
    const sources = await logos.evaluateAll(async (images: HTMLImageElement[]) =>
      Promise.all(
        images.map(async (image) => {
          await image.decode();
          return image.naturalWidth === image.naturalHeight ? image.src : "";
        }),
      ),
    );
    expect(new Set(sources).size).toBe(6);
    for (const src of sources) expect(src).toMatch(/\/assets\/Logos\/Logo_\w+\.svg$/);
  }
  await host.locator(".team-name").first().click();
  await expect(host.locator("#score-editor-dialog")).toBeVisible();
  await host.click("#score-editor-cancel");
  await host.locator(".game-card").first().hover();
  await expect(screen.locator(".display-hub-game.highlighted")).toHaveCount(1);
  for (const [page, selector] of [
    [host, ".game-card:hover img"],
    [screen, ".display-hub-game.highlighted img"],
  ] as const) {
    const image = page.locator(selector);
    await expect(image).toHaveCSS("outline-style", "solid");
    await expect
      .poll(() => image.evaluate((img) => Math.abs(img.clientWidth - img.clientHeight)))
      .toBeLessThanOrEqual(1);
  }
  await capture("hub");
  await enter("jeopardy");
  await host.locator(".tile").first().waitFor({ state: "attached" });
  await capture("board");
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
  await capture("buzz");
  await phone.click("#buzz-button");
  await expect(host.locator("#buzzer-active-team")).toHaveText("Team Rot");
  await host.locator(".score-button.add").first().click();
  await expect(host.locator("#team-score-0")).toHaveText("100");
  await expect(screen.locator(".display-scoreboard")).toContainText("100");
  await host.click("#reveal-button");
  await host.click("#continue-button");
  await host.click('.tile[data-category="2"][data-row="0"]');
  await host.getByRole("button", { name: /Abspielen/ }).click();
  await expect(screen.locator("html")).toHaveAttribute("data-clue-background", "0");
  await expect(screen.locator("html")).toHaveAttribute("data-music-returned", "true");
  await host.click("#continue-button");
  await hub();
  await enter("ordering");
  await host.locator(".ordering-question-card").first().waitFor({ state: "attached" });
  await capture("ordering");
  await host.locator(".ordering-question-card").first().click();
  await host.locator(".ordering-time-control input").fill("120");
  await click("Starten");
  await expect(phone.locator("#ordering-list li")).toHaveCount(5);
  for (const timer of [
    host.locator(".ordering-timer"),
    phone.locator("#ordering-countdown"),
    screen.locator(".display-ordering-timer"),
  ]) {
    await expect(timer).toBeVisible();
    const size = await timer.boundingBox();
    expect(size!.width).toBeCloseTo(size!.height, 0);
    expect(await timer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  for (const view of [host, screen, phone]) {
    const translation = view.getByText("Sort from smallest to largest.", { exact: true }).first();
    await expect(translation).toBeVisible();
    await expect(translation).toHaveClass("quiz-translation");
    await expect(translation.locator("..")).toContainText("Sortiert vom kleinsten zum grössten Wert.");
    await expect(translation).toHaveCSS("display", "block");
  }
  await capture("order");
  const rows = phone.locator("#ordering-list .ordering-item-text");
  const first = await rows.first().innerText();
  await phone
    .getByRole("button", { name: /nach unten$/ })
    .first()
    .click();
  await expect(rows.nth(1)).toHaveText(first);
  await click("Antworten sperren");
  for (let i = 0; i < 5; i++) await host.locator(".solution-cell:not(.revealed)").first().click();
  await capture("solution");
  await click("Punkte anzeigen");
  await click("Punkte verteilen");
  await click("Zurück zu den Fragen");
  await hub();
  await enter("listing");
  await host.locator(".listing-question-card").first().waitFor();
  await capture("pick-listing");
  await host.locator(".listing-question-card").first().click();
  await click("Starten");
  await phone.fill("#listing-entry", "Rot");
  await phone.press("#listing-entry", "Enter");
  await expect(phone.locator("#listing-items")).toContainText("Rot");
  await capture("list");
  await click("Jetzt auswerten");
  await host.click(".listing-accept");
  await click("Prüfung abschliessen");
  await click("Punkte verteilen");
  await click("Zurück zu den Aufgaben");
  await hub();
  await enter("bluff");
  await host.locator(".bluff main .table-tile").first().waitFor();
  await capture("pick-bluff");
  await host.locator(".bluff main .table-tile").first().click();
  await phone.locator(".bluff input").fill("A fake answer");
  await phone.getByRole("button", { name: "Abgeben", exact: true }).click();
  await expect(phone.locator(".bluff")).toContainText("A fake answer");
  await click("Jetzt schliessen");
  await expect(screen.locator(".bluff")).not.toContainText("A fake answer");
  await click("Findet die Wahrheit");
  await expect(phone.locator(".bluff button.table-tile:disabled")).toHaveCount(1);
  await phone.locator(".bluff button.table-tile:enabled").first().click();
  await expect(phone.locator(".bluff button.leading")).toHaveCount(1);
  await capture("bluff");
  await click("Jetzt schliessen");
  for (let i = 0; i < 4; i++) await click("Weiter aufdecken");
  await click("Punkte verteilen");
  await click("Weiter");
  await hub();
  await enter("riskit");
  await host.locator(".riskit main .table-tile").first().waitFor();
  await capture("pick-riskit");
  await host.locator(".riskit main .table-tile").first().click();
  await phone.getByRole("button", { name: "Bieten 300" }).click();
  await expect(screen.locator(".top-bid")).toContainText("300");
  await capture("auction");
  await expect(host.getByRole("button", { name: "Richtig", exact: true })).toBeVisible({ timeout: 10000 });
  await expect(host.getByRole("button", { name: "Richtig", exact: true })).toBeInViewport({ ratio: 1 });
  await capture("risk-answer");
  await click("Richtig");
  await expect(phone.locator(".riskit")).toContainText("Auszahlung 800");
  await click("Weiter");
  await host.locator(".riskit .question-picker button:enabled").first().click();
  const bidSlider = phone.getByRole("slider", { name: "Bieten" });
  await expect(bidSlider).toHaveAttribute("max", "450");
  await bidSlider.press("End");
  await phone.getByRole("button", { name: "Bieten 450" }).click();
  await expect(screen.locator(".top-bid")).toContainText("450");
  await expect(host.getByRole("button", { name: "Richtig", exact: true })).toBeVisible({ timeout: 10000 });
  await click("Richtig");
  for (const page of [host, phone, screen]) {
    await expect(page.locator(".table-tile").filter({ hasText: "Auszahlung 912" }).first()).toContainText(
      "1250",
    );
  }
  host.once("dialog", (dialog) => dialog.accept());
  await click("Guthaben auszahlen");
  await expect(host.getByText("Guthaben auszahlen", { exact: true })).toHaveCount(0);
  await hub();
  await enter("sync");
  await host.locator(".sync-actions").first().waitFor({ state: "attached" });
  await capture("register");

  await click("Testspieler hinzufügen");
  await click("Teilnehmerliste sperren");
  await host.locator(".sync-question-card").first().waitFor();
  await capture("pick-sync");
  await host.locator(".sync-question-card").first().click();
  await host.locator(".sync-time-control").first().waitFor({ state: "attached" });
  await capture("sync");
  await host.locator(".sync-time-control input").fill("4");
  await click("Timer starten");
  await click("Testspieler abstimmen lassen");
  await expect(host.getByText("Punkte verteilen", { exact: true })).toBeVisible({ timeout: 12000 });
  await click("Punkte verteilen");
  await capture("sync-result");
  await click("Weiter");
  // Let the close command finish before the reload can cancel its request.
  await expect(host.locator(".sync-question-card.completed")).toBeVisible();
  await host.reload();
  await expect(host.locator(".sync-question-card.completed")).toBeVisible();
  host.once("dialog", (dialog) => dialog.accept());
  await host.keyboard.press("Control+Shift+v");
  // The template loads before the save completes. Tied teams share a reveal.
  const winner = host.locator("#podium .rank-1");
  await expect(winner).toBeAttached();
  // Wait for the projector to enter the finale before advancing through the standings.
  await expect(screen.locator("html")).toHaveAttribute("data-played", /drumroll-loop\.mp3/, {
    timeout: 15000,
  });
  const placements = await host.locator("#standing-reveals .standing-reveal, #podium .podium-place").count();
  for (let i = 0; i < placements; i++) await host.keyboard.press("ArrowRight");
  await expect(winner).toHaveClass(/is-revealed/);
  await expect(screen.locator("html")).toHaveAttribute("data-played", /winner\.mp3/);
  await expect(host.locator("#final-export-status")).toContainText("Export gespeichert", { timeout: 12000 });
  await capture("final");
  await host.locator('#final-navigation [data-direction="next"]').click();
  await expect(screen.locator(".display-score-history")).toBeVisible();
  await expect(host.locator('#final-navigation [data-direction="next"]')).toBeDisabled();
  await host.keyboard.press("ArrowLeft");
  await expect(screen.locator(".display-victory")).toBeVisible();
  const played = (await screen.locator("html").getAttribute("data-played")) ?? "";
  for (const file of ["selection", "tension", "buzzer", "winner", "start", "points-positive"])
    expect(played).toContain(file + ".mp3");
  expect(new Set(played.split(" ").filter((url) => url.includes("/music-"))).size).toBe(6);
  expect(errors).toEqual([]);
});

test("50 live phone connections, snapshot privacy and viewport widths", async ({ page }) => {
  await page.goto("/player");
  const count = await page.evaluate(async () => {
    const connections = Array.from(
      { length: 50 },
      (_, i) => new WebSocket("ws://" + location.host + "/api/v1/live?role=player&deviceId=mobile-test-" + i),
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
  expect(count).toBe(50);
  for (const width of [320, 360, 390, 430, 844]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("the demo includes all six games and decodable pictures and audio", async ({ page, request }) => {
  const path = "/quiz-content/beispiel-quiz/";
  const response = await request.get(path + "quiz-config.json");
  expect(response.ok()).toBeTruthy();
  const { games, teams }: import("../frontend/src/host/types").QuizConfig = await response.json();
  expect(teams.length).toBeGreaterThanOrEqual(2);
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

test("50 connected devices submit distinct Sync Up votes and reconnect", async ({
  page,
  request,
  baseURL,
}) => {
  const instanceName = "burst";
  const instance = "/api/v1/instances";
  const created = await request.post(instance, {
    data: { name: instanceName, variationId: "beispiel-quiz" },
  });
  expect(created.ok()).toBe(true);
  const command = async (type: string, payload: object) => {
    const response = await request.post("/api/v1/commands", { data: { type, payload, instanceName } });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  await command("initialize", { teams: [{ name: "All" }] });
  await command("team-lobby", { action: "lock" });
  await command("session", {
    action: "begin",
    revision: 0,
    usedTiles: [],
    shownRuleGameIds: [],
    revealVisitedGameIds: [],
  });
  const roster = (await (await request.get("/api/v1/snapshot")).json()).roster;
  const devices = Array.from({ length: 50 }, (_, i) => "test-phone-" + i);
  await Promise.all(
    devices.map(async (deviceId) => {
      expect(
        (
          await request.post("/api/v1/player/commands", {
            data: { type: "team-lobby", payload: { deviceId, action: "select", teamIndex: 0 } },
          })
        ).ok(),
      ).toBe(true);
      const res = await request.post("/api/v1/player/commands", {
        data: {
          type: "sync",
          payload: {
            action: "register",
            name: deviceId,
            deviceId,
            teamsRevision: roster.teamsRevision,
          },
        },
      });
      expect(res.ok()).toBe(true);
    }),
  );
  await command("sync", { action: "lock-roster" });
  await command("sync", { action: "prepare", question: { id: "quizabend-planen" } });
  const started = await command("sync", { action: "start", timeLimitSeconds: 60 });
  await page.goto("/player");
  const times = await page.evaluate(
    async ({ devices, roundId, choice }) => {
      const connect = (id: string) =>
        new WebSocket("ws://" + location.host + "/api/v1/live?role=player&deviceId=" + id);
      const sockets = devices.map(connect);
      function wait(ws: WebSocket, submitted: boolean) {
        return new Promise<void>((resolve, reject) => {
          ws.onerror = () => reject(new Error("connection lost"));
          ws.onmessage = (event) => {
            const round = JSON.parse(event.data).data.sync.round;
            if (round.results || round.votes) reject(new Error("unrevealed results"));
            if (!submitted || round.ownSelectionId === choice) resolve();
          };
        });
      }
      await Promise.all(sockets.map((ws) => wait(ws, false)));
      const start = performance.now();
      const times = await Promise.all(
        sockets.map(async (ws, i) => {
          const acknowledged = wait(ws, true);
          const response = await fetch("/api/v1/player/commands", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "sync",
              payload: { action: "vote", roundId, deviceId: devices[i], selectedParticipantId: choice },
            }),
          });
          if (!response.ok) throw Error(await response.text());
          await acknowledged;
          return performance.now() - start;
        }),
      );
      sockets.forEach((ws) => ws.close());
      const reconnected = connect(devices[0]);
      await wait(reconnected, true);
      reconnected.close();
      return times;
    },
    { devices, roundId: started.round.id, choice: started.participants[0].id },
  );
  console.log("50 votes, loopback burst p95 (ms)", Math.round(times.sort((a, b) => a - b)[47]));
  // A single browser tab queues same-origin HTTP requests. Give each simulated
  // phone an independent connection for a second burst with changed votes.
  const sockets = devices.map(
    (id) =>
      new WebSocket(new URL("/api/v1/live?role=player&deviceId=" + id, baseURL!.replace("http:", "ws:"))),
  );
  const waitForVote = (socket: WebSocket, selection: string) =>
    new Promise<void>((resolve, reject) => {
      socket.onerror = () => reject(new Error("connection failed"));
      socket.onmessage = ({ data }) => {
        const round = JSON.parse(data).data.sync.round;
        if (round.results || round.votes) reject(new Error("unrevealed results"));
        if (round.ownSelectionId === selection) resolve();
      };
    });
  try {
    await Promise.all(sockets.map((socket) => waitForVote(socket, started.participants[0].id)));
    // Keep the connections open as a phone does during a round. Alternate
    // choices so an old frame cannot acknowledge the next change.
    for (const [index, participant] of started.participants.slice(1, 5).entries()) {
      const choice = participant.id;
      const start = performance.now();
      const independent = await Promise.all(
        sockets.map(async (socket, i) => {
          const acknowledged = waitForVote(socket, choice);
          const response = await fetch(new URL("/api/v1/player/commands", baseURL), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "sync",
              payload: {
                action: "vote",
                deviceId: devices[i],
                roundId: started.round.id,
                selectedParticipantId: choice,
              },
            }),
          });
          if (!response.ok) throw new Error(await response.text());
          await response.arrayBuffer();
          await acknowledged;
          return performance.now() - start;
        }),
      );
      console.log(
        "50 changed votes, independent connections p95 (ms), burst " + (index + 1),
        Math.round(independent.sort((a, b) => a - b)[47]),
      );
    }
  } finally {
    sockets.forEach((socket) => socket.close());
  }
  const snapshot = await (await request.get("/api/v1/snapshot")).json();
  expect(snapshot.sync.round.submittedCount).toBe(50);
  expect((await request.patch(instance + "/burst", { data: { newName: "archived" } })).ok()).toBe(true);
  expect((await request.delete(instance + "/archived")).ok()).toBe(true);
});

test("manage a saved quiz with the host dialogs", async ({ page }) => {
  await page.goto("/#/master");
  await expect(page.locator("#module-strip img")).toHaveCount(6);
  await page.selectOption("#master-config", "template");
  await page.fill("#master-slot-name", "management-test");
  await page.getByRole("button", { name: "Spiel erstellen" }).click();
  await expect(page.locator(".start-master")).toBeVisible();
  await page.selectOption("#ui-language", "fr");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.selectOption("#ui-language", "de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await page.locator(".start-master").click();
  const saved = page.locator(".master-save-card").filter({ hasText: "management-test" });
  await saved.getByRole("button", { name: "Umbenennen" }).click();
  await page.locator("#rename-game input").fill("management-test-new");
  await page.locator("#rename-game .primary-button").click();
  await expect(saved.locator("h4")).toHaveText("management-test-new");
  await saved.getByRole("button", { name: "Löschen" }).click();
  await page.locator("#confirmation-dialog-cancel").click();
  await expect(saved).toBeVisible();
  await saved.getByRole("button", { name: "Löschen" }).click();
  await page.locator("#confirmation-dialog-confirm").click();
  await expect(saved).toHaveCount(0);
});

test("solo roster rotates one voter per team and offers the whole room", async ({ page, request }) => {
  const name = "sync-room";
  const post = async (path: string, data: object) => {
    const res = await request.post("/api/v1/" + path, { data });
    expect(res.ok(), await res.text()).toBe(true);
    return res.json();
  };
  const host = (type: string, payload: object) => post("commands", { type, payload, instanceName: name });
  const snapshot = async () => await (await request.get("/api/v1/snapshot")).json();
  await post("instances", { name, variationId: "beispiel-quiz" });
  await host("initialize", { teams: [{ name: "Solo" }, { name: "Group" }] });
  await host("team-lobby", { action: "lock" });
  await host("session", {
    action: "begin",
    revision: 0,
    usedTiles: [],
    shownRuleGameIds: [],
    revealVisitedGameIds: [],
  });
  const teamsRevision = (await snapshot()).roster.teamsRevision;
  await Promise.all(
    Array.from({ length: 50 }, async (_, i) => {
      const deviceId = "room-phone-" + i;
      await post("player/commands", {
        type: "team-lobby",
        payload: { deviceId, action: "select", teamIndex: i === 0 ? 0 : 1 },
      });
      await post("player/commands", {
        type: "sync",
        payload: { deviceId, action: "register", name: "Person " + i, teamsRevision },
      });
    }),
  );
  await host("sync", { action: "lock-roster" });
  await host("presentation", { screen: "sync" });
  await host("sync", { action: "prepare", question: { id: "quizabend-planen" } });
  const prepared = (await snapshot()).sync;
  expect(prepared.votingMode).toBe("room");
  expect(prepared.round.timeLimitSeconds).toBe(15);
  expect(prepared.round.activeIds.map((ids: string[]) => ids.length)).toEqual([1, 1]);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript((revision) => {
    localStorage.setItem("quiz-buzzer-device", "room-phone-0");
    localStorage.setItem("quiz-buzzer-team", JSON.stringify({ index: 0, revision }));
  }, teamsRevision);
  await page.goto("/player");
  await host("sync", { action: "start", timeLimitSeconds: 60 });
  const choices = page.locator(".sync-account-choice");
  await expect(choices).toHaveCount(50);
  await choices.last().click();
  await expect(choices.last()).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(choices.last()).toHaveAttribute("aria-pressed", "true");
  const active = (await snapshot()).sync.round;
  expect(active.submittedCount).toBe(1);
  expect(active.voteCounts).toBeUndefined();
  expect(active.favouriteIds).toBeUndefined();
  expect((await request.delete("/api/v1/instances/" + name)).ok()).toBe(true);
});
