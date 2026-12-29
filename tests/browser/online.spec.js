import { showStories } from "./menu.js";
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

async function startOnline(page) {
  await press(page, "Play together");
  await page.locator("#pilot-name").fill("Ada");
  await press(page, "New private game");
  await expect(page.locator("#ui-overlay")).toBeVisible();
  const link = await page.locator("#room-link").inputValue();
  return { link, path: new URL(link).pathname + new URL(link).hash, code: link.split("#room=")[1] };
}

const state = (page) => page.evaluate(() => window.koulesGame.gameEngine.gameState);
const ships = (page) => page.evaluate(() => window.koulesGame.gameEngine.fleet.map((ship) => ship && { x: ship.x, y: ship.y, thrusting: ship.thrusting }));

/** Types a name, and joins with whatever code is there. */
async function joinAs(page, name) {
  await page.locator("#pilot-name").fill(name);
  await page.locator("#join-room").click();
}

/** Room to fly in peace: one ball, which never moves, keeps the sector open. */
const calm = (host) => host.evaluate(() => {
  const engine = window.koulesGame.gameEngine;
  engine.objects = engine.objects.filter((obj) => obj.type === "rocket");
  engine.sectorPlan = { ...engine.sectorPlan, reinforcements: [] };
  const ball = engine.createGameObject({ type: "ball_small", x: 60, y: 60 });
  for (const speed of ["vx", "vy"]) Object.defineProperty(ball, speed, { get: () => 0, set() {} });
  Object.assign(engine.fleet[0], { x: 200, y: 550, vx: 0, vy: 0 });
});

/** A host already flying, and a guest who drops in. */
async function flyTogether(players, options, hostOptions) {
  const host = await players.join("/", hostOptions);
  const { path } = await startOnline(host);
  await expect(host.locator("#ships")).toHaveText("5");
  await calm(host);
  const guest = await players.join(path, options);
  await joinAs(guest, "Bob");
  await expect(guest.locator("#ui-overlay")).toBeVisible();
  await expect(host.locator("#notification")).toContainText("Bob (red) joined");
  await expect.poll(async () => (await ships(host))[1]?.x).toBeGreaterThan(0);
  await host.evaluate(() => Object.assign(window.koulesGame.gameEngine.fleet[1], { x: 400, y: 550 }));
  return { host, guest };
}

test("a friend drops into a game through a link, flies along, pauses, finishes a sector, and leaves", async ({ players }) => {
  test.slow();
  const { host, guest } = await flyTogether(players);
  await expect(guest.locator("#ships")).toHaveText("10");
  await expect(guest.locator("#controls-info")).toContainText("You are Bob (red)");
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
  // A goodbye can get lost; then the silence gives it away.
  await expect(host.locator("#notification")).toContainText("Bob (red) left", { timeout: 40_000 });
  expect(await state(guest)).toBe("menu");
  // The one who left can fly alone again.
  await press(guest, "← Back");
  await guest.locator("#start-game").click();
  await expect(guest.locator("#ships")).toHaveText("5");
});

test("the code and link are at hand, a typed code works, and losing the host gives a reason", async ({ players }) => {
  test.slow();
  const host = await players.join();
  const { code } = await startOnline(host);
  await expect(host.locator("#copy-code")).toHaveText(`${code.slice(0, 3)} ${code.slice(3)}`);
  // Alone, looking away to send the link pauses the game.
  await host.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(host.locator("#room-panel")).toBeVisible();
  await expect(host.locator("#room-pilots li")).toHaveCount(1);

  const guest = await players.join();
  await press(guest, "Play together");
  await guest.locator("#pilot-name").fill("Bob");
  await guest.locator("#room-code").fill(code.toLowerCase());
  await guest.keyboard.press("Enter");
  // Joining a paused game shows the pause menu, where either can resume.
  await expect(guest.locator("#resume-game")).toBeVisible();
  await expect(guest.locator("#room-code-shown")).toContainText(code.slice(0, 3));
  await expect(host.locator("#room-pilots li")).toHaveCount(2);
  await guest.locator("#resume-game").click();
  await expect(host.locator("#main-menu")).toBeHidden();
  // With company, looking away does not.
  await host.evaluate(() => window.dispatchEvent(new Event("blur")));
  expect(await state(host)).toBe("running");

  // Some browsers say goodbye when a page closes; the rest are missed after ten
  // quiet seconds, or thirty if the game paused as the page went away.
  await host.close();
  await expect(guest.locator("#together-status")).toContainText("lost the connection to the host", { timeout: 40_000 });
  expect(await state(guest)).toBe("menu");
  await expect(guest.locator("#hud-room")).toHaveClass(/hidden/);
});

test("someone who arrives after a game over flies in the next game", async ({ players }) => {
  const host = await players.join();
  const { path } = await startOnline(host);
  await host.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.ships = 1;
    engine.destroyObject(engine.ship, "wall");
  });
  await expect(host.locator("#game-over")).toBeVisible();
  const guest = await players.join(path);
  await joinAs(guest, "Bob");
  await expect(guest.locator("#room-menu")).toBeVisible();
  await host.locator("#fly-again").click();
  await expect(guest.locator("#ui-overlay")).toBeVisible();
  await expect(guest.locator("#ships")).toHaveText("10");
});

test("the host hears about someone who could not connect", async ({ players }) => {
  const host = await players.join();
  const { path } = await startOnline(host);
  await calm(host);
  const blocked = await players.join(path);
  // Hanging up on the answer is like a network that blocks direct connections.
  await blocked.evaluate(() => {
    const accept = RTCPeerConnection.prototype.setRemoteDescription;
    RTCPeerConnection.prototype.setRemoteDescription = function (description) {
      this.close();
      return accept.call(this, description);
    };
  });
  await joinAs(blocked, "Bob");
  await expect(host.locator("#notification")).toContainText("tried to join", { timeout: 25_000 });
});

test("nothing about a player is sent before they start or join, and leaving closes the door", async ({ players }) => {
  const { service } = players;
  const page = await players.join("/#room=ABCDEF");
  await expect(page.locator("#together-menu")).toContainText("IP address");
  await expect(page.locator("#room-code")).toHaveValue("ABCDEF");
  // The menus only ask which games are open.
  expect(service.requests.filter((request) => request !== "GET /api/rooms")).toEqual([]);
  // An invitation asks for a name, and Enter goes on to join.
  await expect(page.locator("#together-status")).toContainText("Type your pilot name");
  await expect(page.locator("#pilot-name")).toBeFocused();
  await page.locator("#join-room").click();
  await expect(page.locator("#together-status")).toHaveText("Type your pilot name first.");
  await page.locator("#pilot-name").fill("Secret");
  await page.keyboard.press("Enter");
  await expect(page.locator("#together-status")).toContainText("no open room");
  await page.locator("#pilot-name").fill("Secret");
  await page.locator("#host-private").click();
  await expect(page.locator("#ui-overlay")).toBeVisible();
  const code = (await page.locator("#room-link").inputValue()).split("#room=")[1];
  await page.keyboard.press("Escape");
  await page.locator("#main-menu .return-menu").click();
  await expect.poll(() => service.requests).toContain(`POST /api/rooms/${code}/close`);
  // The name is remembered, but a private game's stays between its players.
  await expect(page.locator("#pilot-name")).toHaveValue("Secret");
  expect(service.bodies.join()).not.toContain("Secret");
  // A private game is never listed.
  expect(service.requests.some((request) => request.endsWith("/update"))).toBe(false);
  service.down = true;
  await page.locator("#host-private").click();
  await expect(page.locator("#together-status")).toContainText("Couldn’t reach");
});

const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true };
const arena = (page) => page.evaluate(() => {
  const { width, height } = document.querySelector("canvas").getBoundingClientRect();
  return { width, height, shape: Number(getComputedStyle(document.documentElement).getPropertyValue("--arena-aspect")) || 4 / 3 };
});

test("a phone hosts in an arena that fills its screen, and a computer sees the same one whole", async ({ players }) => {
  const { host, guest } = await flyTogether(players, {}, PHONE);
  const [tall, seen] = [await arena(host), await arena(guest)];
  expect(tall.shape).toBeLessThan(0.9);
  expect(tall.height).toBeGreaterThan(450);
  expect(seen.shape).toBe(tall.shape);
  expect(seen.width / seen.height).toBeCloseTo(tall.shape, 1);
  // Everyone gets their own shape back afterward.
  await guest.keyboard.press("Escape");
  await guest.locator("#quit-game").click();
  const usual = await arena(guest);
  expect(usual.shape).toBeCloseTo(4 / 3, 2);
  expect(Math.abs(usual.height - seen.height)).toBeLessThan(5);
});

test("a phone can join a computer's game, in the computer's arena", async ({ players }) => {
  const { host, guest } = await flyTogether(players, PHONE);
  expect((await arena(guest)).shape).toBeCloseTo(4 / 3, 2);
  const start = (await ships(host))[1].x;
  await guest.evaluate(() => {
    const finger = (type, x, y) => document.elementFromPoint(x, y).dispatchEvent(
      new PointerEvent(type, { pointerId: 1, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
    finger("pointerdown", 100, 550);
    finger("pointermove", 140, 550);
  });
  await expect.poll(async () => (await ships(host))[1].x).toBeGreaterThan(start + 5);
});

test("anyone can see an open game and join it without a code", async ({ players }) => {
  test.slow();
  const visitor = await players.join("/", PHONE);
  await press(visitor, "Play together");
  await expect(visitor.locator("#no-open-games")).toBeVisible();
  await press(visitor, "← Back");
  await expect(visitor.locator("#show-open-games")).toBeHidden();

  const host = await players.join();
  await press(host, "Play together");
  // A game needs its pilot's name.
  await press(host, "New open game");
  await expect(host.locator("#together-status")).toHaveText("Type your pilot name first.");
  await expect(host.locator("#pilot-name")).toBeFocused();
  await host.locator("#pilot-name").fill("H1tler");
  await press(host, "New open game");
  await expect(host.locator("#together-status")).toHaveText("Please pick another name.");
  await host.locator("#pilot-name").fill(" Grace <b> ");
  await press(host, "New open game");
  await expect(host.locator("#ui-overlay")).toBeVisible();
  await calm(host);
  await expect(host.locator("#notification")).toContainText("Anyone can join");
  // The menu notices by itself, within ten seconds or so.
  await expect(visitor.locator("#show-open-games")).toHaveText("1 pilot playing now · Join in", { timeout: 15_000 });
  await visitor.locator("#show-open-games").tap();
  await expect(visitor.locator("#open-games-list li")).toHaveText("Grace <b>’s game1 pilot · Sector 1 · MediumJoin");
  await visitor.locator("#open-games-list button").tap();
  await expect(visitor.locator("#together-status")).toHaveText("Type your pilot name first.");
  await visitor.locator("#pilot-name").fill("<i>Eve");
  await visitor.locator("#open-games-list button").tap();
  await expect(visitor.locator("#ui-overlay")).toBeVisible();
  await expect(host.locator("#notification")).toContainText("<i>Eve (red) joined");
  await expect(visitor.locator("#controls-info span")).toHaveText("You are <i>Eve (red)");
  // Only the host's name goes to the server.
  expect(players.service.bodies.join()).not.toContain("Eve");

  // The list follows the crew and the sector.
  await host.evaluate(() => window.koulesGame.gameEngine.balls.forEach((ball) => { ball.live = false; }));
  await host.locator("#next-level").click();
  const third = await players.join();
  await press(third, "Play together");
  await expect(third.locator("#open-games-list li")).toContainText("2 pilots · Sector 2 · Medium");
  await host.keyboard.press("Escape");
  await expect(host.locator("#room-open")).toBeVisible();
  await expect(visitor.locator("#room-open")).toBeVisible();
  await expect(visitor.locator("#room-name")).toHaveText("Grace <b>’s game");
  await expect(visitor.locator("#room-pilots li")).toHaveText(["Grace <b> (blue) · host", "<i>Eve (red) · you"]);
  await host.locator("#quit-game").click();
  await expect(host.locator("#open-games-list li")).toHaveCount(0);
  await expect(third.locator("#open-games-list li")).toHaveCount(0, { timeout: 15_000 });
});

test("a crew restarts from the pause menu, posts no solo score, and leaves the solo game as it was", async ({ players }) => {
  test.slow();
  const { host, guest } = await flyTogether(players);
  const lose = () => host.evaluate(() => {
    const { gameEngine } = window.koulesGame;
    gameEngine.score = 500;
    gameEngine.ships = gameEngine.pilots.length;
    gameEngine.fleet.forEach((ship) => ship && gameEngine.destroyObject(ship, "wall"));
  });
  await host.keyboard.press("r");
  await expect(host.locator("#ships")).toHaveText("10");
  await host.keyboard.press("Escape");
  await host.locator("#restart-sector").click();
  await expect(host.locator("#ships")).toHaveText("9");
  await expect(guest.locator("#ships")).toHaveText("9");
  await host.evaluate(() => { window.koulesGame.gameEngine.ships = 2; });
  await host.keyboard.press("Escape");
  await expect(host.locator("#restart-sector")).toBeDisabled();
  await host.keyboard.press("Escape");
  await expect.poll(() => state(host)).toBe("running");
  await lose();
  await expect(host.locator("#game-over")).toBeVisible();
  await expect(host.locator("#score-form")).toBeHidden();
  await host.locator("#fly-again").click();
  await expect(host.locator("#ships")).toHaveText("10");
  // Back to one pilot, with the solo hints, supply, and high score form.
  await host.keyboard.press("Escape");
  await host.locator("#quit-game").click();
  await press(host, "← Back");
  await showStories(host, false);
  await host.locator("#start-game").click();
  await expect(host.locator("#ships")).toHaveText("5");
  await expect(host.locator("#controls-info")).not.toContainText("Pilot");
  await host.keyboard.press("Escape");
  await expect(host.locator("#restart-sector")).toBeHidden();
  await host.keyboard.press("Escape");
  await lose();
  await expect(host.locator("#score-form")).toBeVisible();
});
