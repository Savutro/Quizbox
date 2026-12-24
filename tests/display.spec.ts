import { expect, test } from "@playwright/test";

test("rapid display changes can interrupt a pending view transition", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.routeWebSocket("**/api/v1/live?role=display", (socket) => {
    // Deliver consecutive scenes before Chromium can finish the first transition.
    for (const [version, screen] of ["standby", "hub", "standby", "hub"].entries()) {
      socket.send(
        JSON.stringify({
          type: "snapshot",
          data: {
            roster: { teams: [] },
            teamLobby: { teams: [] },
            presentation: {
              screen,
              version,
              serverSessionId: "test",
              logos: { main: "/assets/Logos/quizbox.svg" },
              teams: [],
              games: version === 3 ? ["listing"] : [],
            },
          },
        }),
      );
    }
  });
  await page.goto("/display");
  await expect(page.locator('.display-hub-game[data-game="listing"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test("twelve teams fit on the projector with motion reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const teams = Array.from({ length: 12 }, (_, i) => ({
    name: "Quizteam " + (i + 1),
    score: (12 - i) * 125,
    memberCount: 4,
  }));
  let publish: (screen: string) => void;
  await page.routeWebSocket("**/api/v1/live?role=display", (socket) => {
    let version = 0;
    publish = (screen) =>
      socket.send(
        JSON.stringify({
          type: "snapshot",
          data: {
            roster: { teams: teams.map((t) => t.name) },
            teamLobby: { teams },
            presentation: {
              screen,
              version: ++version,
              serverSessionId: "projector",
              logos: { main: "/assets/Logos/quizbox.svg" },
              teams,
              games: ["jeopardy", "listing", "ordering", "sync"],
              joinUrl: "http://192.168.1.42:8000",
              steps: teams
                .map((team, i) => ({
                  kind: i < 3 ? "podium" : "standing",
                  names: team.name,
                  score: team.score,
                  rank: i + 1,
                }))
                .reverse(),
              revealedCount: 12,
            },
          },
        }),
      );
    publish("team-lobby");
  });
  await page.goto("/display");
  for (const [scene, selector] of [
    ["team-lobby", ".display-team-lobby-team"],
    ["hub", ".display-team"],
    ["victory", ".display-standing,.display-podium-place"],
  ]) {
    if (scene !== "team-lobby") publish!(scene);
    const cards = page.locator(selector);
    await expect(cards).toHaveCount(12);
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
      [1024, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          cards.evaluateAll((items) =>
            items.every((item) => {
              const box = item.getBoundingClientRect();
              return (
                box.width > 0 &&
                box.height > 0 &&
                box.top >= 0 &&
                box.bottom <= innerHeight + 1 &&
                box.left >= 0 &&
                box.right <= innerWidth + 1
              );
            }),
          ),
        )
        .toBe(true);
      if (process.env.QUIZBOX_VISUALS && width === 1280)
        await page.screenshot({ path: "test-results/visuals/dozen-" + scene + ".png" });
    }
  }
});

test("display tries autoplay and respects a manual mute after unlocking", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let unlocked = false;
    window.addEventListener(
      "pointerdown",
      () => {
        unlocked = true;
      },
      { capture: true, once: true },
    );
    HTMLMediaElement.prototype.play = function () {
      if (!unlocked) return Promise.reject(new DOMException("Blocked", "NotAllowedError"));
      return play.call(this);
    };
  });
  await page.goto("/display");
  const audio = page.locator("#display-audio-unlock");
  await expect(audio).toHaveText(/Ton aktivieren|Enable sound/);
  await audio.click();
  await expect(audio).toHaveAttribute("aria-pressed", "true");
  await audio.click();
  await page.keyboard.press("a");
  await page.mouse.click(40, 40);
  await expect(audio).toHaveAttribute("aria-pressed", "false");
});

test("drumroll stops at the winner and when leaving an unfinished finale", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.endsWith("/drumroll-loop.mp3")) {
        const mark = () => (document.documentElement.dataset.drumroll = this.paused ? "off" : "on");
        this.onplaying = mark;
        this.onpause = mark;
      }
      return play.call(this);
    };
  });
  let show!: (screen: string, count: number) => void;
  await page.routeWebSocket("**/api/v1/live?role=display", (ws) => {
    let version = 0;
    show = (screen, revealedCount) =>
      ws.send(
        JSON.stringify({
          type: "snapshot",
          data: {
            roster: { teams: [] },
            teamLobby: { teams: [] },
            presentation: {
              screen,
              version: ++version,
              serverSessionId: "final",
              teams: [],
              games: [],
              steps: [{ kind: "podium", rank: 1, score: 100, names: "A" }],
              revealedCount,
            },
          },
        }),
      );
    show("victory", 0);
  });
  await page.goto("/display");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-drumroll", "on");
  show("victory", 1);
  await expect(html).toHaveAttribute("data-drumroll", "off");
  show("victory", 0);
  await expect(html).toHaveAttribute("data-drumroll", "on");
  show("hub", 0);
  await expect(html).toHaveAttribute("data-drumroll", "off");
});
