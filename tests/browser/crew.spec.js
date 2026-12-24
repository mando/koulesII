import { test, expect } from "@playwright/test";
import { showStories } from "./menu.js";

const errors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const messages = [];
  errors.set(page, messages);
  page.on("pageerror", (error) => messages.push(error.message));
  await page.goto("/");
  await page.locator("#story-skip").click();
  await showStories(page, false);
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

const engine = (page, read) => page.evaluate(read);

test("two pilots fly their own ships from one keyboard", async ({ page }) => {
  await page.getByRole("button", { name: "Play together" }).click();
  await page.getByRole("button", { name: "Two players, one keyboard" }).click();
  await expect(page.locator("#ships")).toHaveText("10");
  await expect(page.locator("#controls-info")).toContainText("Pilot 2");
  await page.evaluate(() => {
    const { gameEngine } = window.koulesGame;
    gameEngine.objects = gameEngine.objects.filter((obj) => obj.type === "rocket");
    gameEngine.createGameObject({ type: "ball_small", x: 60, y: 60 });
    gameEngine.sectorPlan = { ...gameEngine.sectorPlan, reinforcements: [] };
    Object.assign(gameEngine.fleet[0], { x: 300, y: 500, shield: 0 });
    Object.assign(gameEngine.fleet[1], { x: 650, y: 500, shield: 0 });
  });
  await page.keyboard.down("ArrowLeft");
  await page.keyboard.down("d");
  await expect.poll(() => engine(page, () => window.koulesGame.gameEngine.fleet.map((ship) => Math.sign(Math.round(ship.vx))))).toEqual([-1, 1]);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.up("d");
  // Holding Shift changes letters, but not where the keys are.
  await page.keyboard.down("Shift");
  await page.keyboard.down("W");
  expect(await engine(page, () => window.koulesGame.inputManager.getControls(1))).toMatchObject({ up: true, brake: true });
  expect(await engine(page, () => window.koulesGame.inputManager.getControls(0))).toMatchObject({ up: false, brake: false });
  await page.keyboard.up("W");
  await page.keyboard.up("Shift");
});

test("R does nothing for a crew, which restarts from the pause menu", async ({ page }) => {
  await page.getByRole("button", { name: "Play together" }).click();
  await page.getByRole("button", { name: "Two players, one keyboard" }).click();
  await page.keyboard.press("r");
  await expect(page.locator("#ships")).toHaveText("10");
  await page.keyboard.press("Escape");
  await page.locator("#restart-sector").click();
  await expect(page.locator("#ships")).toHaveText("9");
  await page.evaluate(() => { window.koulesGame.gameEngine.ships = 2; });
  await page.keyboard.press("Escape");
  await expect(page.locator("#restart-sector")).toBeDisabled();
});

test("a crew's game over offers no solo board, and flying again keeps the crew", async ({ page }) => {
  const lose = () => page.evaluate(() => {
    const { gameEngine } = window.koulesGame;
    gameEngine.score = 500;
    gameEngine.ships = gameEngine.crewSize;
    gameEngine.fleet.forEach((ship) => gameEngine.destroyObject(ship, "wall"));
  });
  await page.getByRole("button", { name: "Play together" }).click();
  await page.getByRole("button", { name: "Two players, one keyboard" }).click();
  await lose();
  await expect(page.locator("#game-over")).toBeVisible();
  await expect(page.locator("#score-form")).toBeHidden();
  await page.locator("#fly-again").click();
  expect(await engine(page, () => window.koulesGame.gameEngine.crewSize)).toBe(2);
  // Back to one pilot, with the solo hints, supply, and high score form.
  await page.keyboard.press("Escape");
  await expect(page.locator("#restart-sector")).toBeVisible();
  await page.locator("#main-menu .return-menu").click();
  await page.locator("#start-game").click();
  await expect(page.locator("#ships")).toHaveText("5");
  await expect(page.locator("#controls-info")).not.toContainText("Pilot 2");
  await page.keyboard.press("Escape");
  await expect(page.locator("#restart-sector")).toBeHidden();
  await page.keyboard.press("Escape");
  await lose();
  await expect(page.locator("#score-form")).toBeVisible();
});
