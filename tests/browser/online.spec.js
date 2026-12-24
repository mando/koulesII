import { test as base, expect } from "@playwright/test";
import { startService } from "./service.js";

// Each player gets a browser context of their own, and they connect for real.
const test = base.extend({
  players: async ({ browser }, use) => {
    const service = await startService();
    const contexts = [];
    const errors = [];
    const join = async (path = "/", options = {}) => {
      const context = await browser.newContext(options);
      contexts.push(context);
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      await service.serve(page);
      await page.goto(path);
      if (!path.includes("#room=")) await page.locator("#story-skip").click();
      return page;
    };
    await use({ join, service });
    await Promise.all(contexts.map((context) => context.close()));
    service.stop();
    expect(errors).toEqual([]);
  },
});

const press = (page, name) => page.getByRole("button", { name, exact: true }).click();

async function openRoom(page) {
  await press(page, "Play together");
  await press(page, "Host an online room");
  await expect(page.locator("#room-menu")).toBeVisible();
  const link = await page.locator("#room-link").inputValue();
  return { link, path: new URL(link).pathname + new URL(link).hash, code: link.split("#room=")[1] };
}

const state = (page) => page.evaluate(() => window.koulesGame.gameEngine.gameState);
const ships = (page) => page.evaluate(() => window.koulesGame.gameEngine.fleet.map((ship) => ship && { x: ship.x, y: ship.y, thrusting: ship.thrusting }));

async function flyTogether(players, options) {
  const host = await players.join();
  const { path } = await openRoom(host);
  const guest = await players.join(path, options);
  await guest.locator("#join-room").click();
  await expect(guest.locator("#room-menu")).toBeVisible();
  await expect(host.locator("#room-pilots li")).toHaveCount(2);
  await host.locator("#launch-room").click();
  await expect(guest.locator("#ui-overlay")).toBeVisible();
  // Room to fly in peace.
  await host.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.objects = engine.objects.filter((obj) => obj.type === "rocket");
    engine.sectorPlan = { ...engine.sectorPlan, reinforcements: [] };
    engine.createGameObject({ type: "ball_small", x: 60, y: 60 });
    Object.assign(engine.fleet[0], { x: 300, y: 550 });
    Object.assign(engine.fleet[1], { x: 600, y: 550 });
  });
  return { host, guest };
}

test("two browsers meet through a link, fly together, pause, finish a sector, and part", async ({ players }) => {
  const { host, guest } = await flyTogether(players);
  await expect(guest.locator("#ships")).toHaveText("10");
  await expect(guest.locator("#controls-info")).toContainText("You are Pilot 2 (red)");
  await guest.keyboard.down("ArrowUp");
  await expect.poll(async () => (await ships(host))[1].y).toBeLessThan(540);
  await guest.keyboard.up("ArrowUp");
  await expect.poll(async () => (await ships(host))[1].thrusting).toBe(false);
  // Once still, both see the ship in the same place.
  await expect.poll(async () => {
    const [[, there], [, here]] = [await ships(host), await ships(guest)];
    return Math.hypot(there.x - here.x, there.y - here.y);
  }).toBeLessThan(2);

  await guest.keyboard.press("Escape");
  await expect(host.locator("#resume-game")).toBeVisible();
  await expect(guest.locator("#resume-game")).toBeVisible();
  await expect(guest.locator("#restart-sector")).toBeHidden();
  await host.locator("#resume-game").click();
  await expect(guest.locator("#main-menu")).toBeHidden();
  expect(await state(guest)).toBe("running");

  await host.evaluate(() => window.koulesGame.gameEngine.balls.forEach((ball) => { ball.live = false; }));
  await expect(guest.locator("#level-complete")).toBeVisible();
  await guest.locator("#next-level").click();
  await expect(host.locator("#level")).toHaveText("02");
  await expect(guest.locator("#level")).toHaveText("02");

  await guest.keyboard.press("Escape");
  await guest.locator("#main-menu .return-menu").click();
  await expect(host.locator("#notification")).toContainText("Pilot 2 (red) left");
  expect(await state(guest)).toBe("menu");
  // The one who left can fly alone again.
  await press(guest, "← Back");
  await guest.locator("#start-game").click();
  await expect(guest.locator("#ships")).toHaveText("5");
});

test("losing the host ends the game with a reason, and a room in flight turns people away", async ({ players }) => {
  const host = await players.join();
  const { code } = await openRoom(host);
  await expect(host.locator("#launch-room")).toBeDisabled();
  const guest = await players.join();
  await press(guest, "Play together");
  await guest.locator("#room-code").fill(code.toLowerCase());
  await guest.keyboard.press("Enter");
  await expect(host.locator("#room-pilots li")).toHaveCount(2);
  await host.locator("#launch-room").click();
  await expect(guest.locator("#ui-overlay")).toBeVisible();

  const late = await players.join(`/#room=${code}`);
  await late.locator("#join-room").click();
  await expect(late.locator("#together-status")).toContainText("already flying");

  // Some browsers say goodbye when a page closes; the rest are missed after ten quiet seconds.
  await host.close();
  await expect(guest.locator("#together-status")).toContainText("lost the connection to the host", { timeout: 15_000 });
  expect(await state(guest)).toBe("menu");
});

test("nothing is sent before a player hosts or joins, and leaving closes the room", async ({ players }) => {
  const { service } = players;
  const guest = await players.join("/#room=ABCDEF");
  await expect(guest.locator("#together-menu")).toContainText("IP address");
  await expect(guest.locator("#room-code")).toHaveValue("ABCDEF");
  expect(service.requests).toEqual([]);
  await guest.locator("#join-room").click();
  await expect(guest.locator("#together-status")).toContainText("no open room");
  const { code } = await openRoomFromPanel(guest);
  await press(guest, "Leave room");
  await expect.poll(() => service.requests.at(-1)).toBe(`POST /api/rooms/${code}/close`);
  service.down = true;
  await guest.locator("#host-room").click();
  await expect(guest.locator("#together-status")).toContainText("Couldn’t reach");
});

async function openRoomFromPanel(page) {
  await page.locator("#host-room").click();
  await expect(page.locator("#room-menu")).toBeVisible();
  return { code: (await page.locator("#room-link").inputValue()).split("#room=")[1] };
}

test("a phone can join a game and flies the original arena", async ({ players }) => {
  const { host, guest } = await flyTogether(players, { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
  expect(await guest.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--arena-aspect"))).toMatch(/^1\.333|^$/);
  const start = (await ships(host))[1].x;
  await guest.evaluate(() => {
    const finger = (type, x, y) => document.elementFromPoint(x, y).dispatchEvent(
      new PointerEvent(type, { pointerId: 1, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
    finger("pointerdown", 100, 550);
    finger("pointermove", 140, 550);
  });
  await expect.poll(async () => (await ships(host))[1].x).toBeGreaterThan(start + 5);
});
