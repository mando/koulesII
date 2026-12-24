import { test as base, expect } from "@playwright/test";
import { showStories } from "./menu.js";
import { ScoreStore } from "../../server/ScoreStore.js";
import { createApp } from "../../server/app.js";

// Each test gets the real service with an empty database.
const test = base.extend({
  scores: async ({ page }, use) => {
    const store = new ScoreStore(":memory:");
    const server = createApp(store);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const service = { store, requests: [], down: false };
    await page.route("**/api/**", async (route) => {
      const { pathname, search } = new URL(route.request().url());
      service.requests.push(`${route.request().method()} ${pathname}${search}`);
      if (service.down) return route.abort();
      const response = await route.fetch({ url: `http://127.0.0.1:${server.address().port}${pathname}${search}` });
      return route.fulfill({ response });
    });
    await use(service);
    server.close();
    server.closeAllConnections();
    store.close();
  },
});

async function openMenu(page) {
  await page.goto("/");
  await page.locator("#story-skip").click();
  await showStories(page, false);
}

const loseGame = (page, score) => page.evaluate((score) => {
  const engine = window.koulesGame.gameEngine;
  engine.score = score;
  engine.ships = 1;
  engine.destroyObject(engine.ship, "wall");
}, score);

test("a finished game can be posted, seen on its board, and removed, and nothing is sent before that", async ({ page, scores }) => {
  scores.store.add({ mode: "solo", difficulty: "medium", names: ["<b>Bo</b>"], score: 900, sector: 4 }, "2026-12-01");
  await openMenu(page);
  await page.locator("#start-game").click();
  await loseGame(page, 500);
  await expect(page.locator("#score-form")).toBeVisible();
  // Enter still flies again, and a phone's keyboard stays closed.
  await expect(page.locator("#fly-again")).toBeFocused();
  expect(scores.requests).toEqual([]);

  await page.locator("#score-post").click();
  await expect(page.locator("#score-message")).toHaveText("Type a name first.");
  await page.locator("#score-name").fill("  Ada ");
  await page.locator("#score-name").press("Enter");
  await expect(page.locator("#score-message")).toHaveText("You’re number 2 on this board.");
  expect(scores.requests).toEqual(["POST /api/scores"]);
  await expect(page.locator("#game-over")).toBeVisible();

  await page.getByRole("button", { name: "See the board" }).click();
  const rows = page.locator("#scores-list li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("<b>Bo</b>");
  await expect(rows.nth(1)).toHaveClass("mine");
  await expect(rows.nth(0).getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: "test-results/high-scores.png" });
  await rows.nth(1).getByRole("button", { name: "Remove" }).click();
  await rows.nth(1).getByRole("button", { name: "Really remove?" }).click();
  await expect(rows).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#game-over")).toBeVisible();

  // The next game starts with a fresh offer and remembers the name.
  await page.locator("#fly-again").click();
  await loseGame(page, 20);
  await expect(page.locator("#score-name")).toHaveValue("Ada");
  await expect(page.locator("#score-post")).toBeEnabled();
});

test("a score goes to the difficulty the game was flown on, even if the setting changed", async ({ page, scores }) => {
  await openMenu(page);
  await page.locator("#start-game").click();
  await page.evaluate(() => {
    window.koulesGame.pauseGame();
    document.querySelector('input[name="difficulty"][value="very-easy"]').click();
    window.koulesGame.resumeGame();
  });
  await loseGame(page, 300);
  await page.locator("#score-name").fill("Ada");
  await page.locator("#score-post").click();
  await expect(page.locator("#score-view")).toBeVisible();
  expect(scores.store.list({ mode: "solo", difficulty: "medium" })).toHaveLength(1);
  expect(scores.store.list({ mode: "solo", difficulty: "very-easy" })).toHaveLength(0);
});

test("the boards open from the menu, switch difficulty, and survive the service being down", async ({ page, scores }) => {
  scores.store.add({ mode: "solo", difficulty: "easy", names: ["Cy"], score: 80, sector: 1 }, "2026-12-01");
  await openMenu(page);
  await page.getByRole("button", { name: "High scores" }).click();
  await expect(page.locator("#scores-status")).toContainText("No scores yet");
  await page.locator("#score-tabs").getByRole("radio", { name: "Easy", exact: true }).check();
  await expect(page.locator("#scores-list li")).toHaveCount(1);
  scores.down = true;
  await page.locator("#score-tabs").getByRole("radio", { name: "Hard", exact: true }).check();
  await expect(page.locator("#scores-status")).toContainText("Couldn't reach the high scores");
  await expect(page.locator("#scores-list li")).toHaveCount(0);
  await page.locator("#scores-back").click();
  await expect(page.locator("#main-menu")).toBeVisible();
  await page.locator("#start-game").click();
  await loseGame(page, 70);
  await page.locator("#score-name").fill("Ada");
  await page.locator("#score-post").click();
  await expect(page.locator("#score-message")).toContainText("Couldn't reach the high scores");
  await expect(page.locator("#score-post")).toBeEnabled();
  scores.down = false;
  await page.locator("#score-post").click();
  await expect(page.locator("#score-message")).toHaveText("You’re number 1 on this board.");
});

test("finishing the mission offers to post, and a scoreless game does not", async ({ page, scores }) => {
  await openMenu(page);
  await page.locator("#start-game").click();
  await loseGame(page, 0);
  await expect(page.locator("#game-over")).toBeVisible();
  await expect(page.locator("#score-form")).toBeHidden();
  await page.locator("#fly-again").click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.gameState = "missionComplete";
    engine.emit("missionComplete", { ...engine.snapshot(), score: 9000, level: 100, sectorBonus: 100, shipBonus: 0 });
  });
  await expect(page.locator("#mission-complete #score-form")).toBeVisible();
  expect(scores.requests).toEqual([]);
});
