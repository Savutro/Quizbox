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
              logos: { main: "/assets/Logos/logo_Quiz.png" },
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
