import { test, expect } from "@playwright/test";
import { changeSettings, showStories } from "./menu.js";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const errors = new WeakMap();
async function dismissOpening(page) {
  await expect(page.locator("#story-screen")).toBeVisible();
  await page.locator("#story-skip").click();
  await expect(page.locator("#main-menu")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  const messages = [];
  errors.set(page, messages);
  page.on("pageerror", (error) => messages.push(error.message));
  await page.goto("/");
  await dismissOpening(page);
  await showStories(page, false);
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test("renders Three.js meshes and navigates controls", async ({ page }) => {
  expect(await page.evaluate(() => window.koulesGame.view.renderer.isWebGLRenderer)).toBe(true);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("#main-menu")).not.toContainText(/upgrade|more mass|more thrust/i);
  await expect(page.locator('input[value="direct"]')).toBeChecked();
  await expect(page.locator("#controls-info")).toContainText("Steer + thrust");
  await page.getByRole("button", { name: "How to play" }).click();
  await expect(page.getByRole("heading", { name: "Stay in control." })).toBeVisible();
  await expect(page.locator("#controls-menu")).not.toContainText(/upgrade|letter ball|\+0\.8|\+0\.13/i);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator("#main-menu")).toBeVisible();
  await page.screenshot({ path: "test-results/main-menu.png" });
});

test("thrust, steering, braking, pause, restart, debug, and mute work", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const initial = await page.evaluate(() => ({ ...window.koulesGame.gameEngine.ship }));
  await page.keyboard.down("ArrowUp");
  await expect.poll(() => page.evaluate((initial) => initial.y - window.koulesGame.gameEngine.ship.y, initial)).toBeGreaterThan(4);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBe(0);
  await page.keyboard.up("ArrowUp");
  await page.keyboard.down("ArrowLeft");
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeCloseTo(Math.PI * 1.5);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("Space");
  await expect.poll(() => page.evaluate(() => window.koulesGame.inputManager.getControls().brake)).toBe(true);
  await page.keyboard.up("Space");
  await page.keyboard.press("?");
  await expect.poll(() => page.evaluate(() => [...window.koulesGame.view.views.values()].some((view) => view.userData.label?.visible))).toBe(true);
  await page.keyboard.press("Escape");
  const frozenX = await page.evaluate(() => window.koulesGame.gameEngine.ship.x);
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.x)).toBe(frozenX);
  await expect(page.getByRole("button", { name: "Resume flight" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#main-menu")).toBeHidden();
  const oldId = await page.evaluate(() => window.koulesGame.gameEngine.ship.id);
  await page.keyboard.press("r");
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.id)).toBeGreaterThan(oldId);
  await page.getByRole("button", { name: "Sound on" }).click();
  await expect(page.locator("#toggle-audio")).toHaveText("Sound off");
  await page.keyboard.down("ArrowUp");
  expect(await page.evaluate(() => window.koulesGame.inputManager.getControls().up)).toBe(true);
  await page.keyboard.up("ArrowUp");
  await page.screenshot({ path: "test-results/flight.png" });
});

test("rotate steering: arrows turn without strafing and down flips only once per press", async ({ page }) => {
  await changeSettings(page, (settings) => settings.getByRole("radio", { name: "Rotate — turn" }).check());
  await expect(page.locator("#controls-info")).toContainText("Flip + thrust");
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    // Advance real physics explicitly so enemy encounters cannot reset the ship
    // between keyboard assertions on slower rendering machines.
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 480, y: 360, rotation: Math.PI / 2 });
    engine.createGameObject({ type: "ball_small", x: 600, y: 400 });
    engine.pause();
  });
  const initial = await page.evaluate(() => ({ ...window.koulesGame.gameEngine.ship }));
  await page.keyboard.down("ArrowRight");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 25));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeGreaterThan(initial.rotation);
  await page.keyboard.up("ArrowRight");
  const turned = await page.evaluate(() => ({ ...window.koulesGame.gameEngine.ship }));
  expect(turned.x).toBe(initial.x);
  expect(turned.y).toBe(initial.y);
  expect(turned.thrusting).toBe(false);
  await page.keyboard.press("q");
  await page.keyboard.press("e");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBe(turned.rotation);
  await page.keyboard.down("ArrowDown");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  const flipped = (turned.rotation + Math.PI) % (Math.PI * 2);
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeCloseTo(flipped);
  await page.waitForTimeout(120);
  await page.keyboard.down("ArrowDown"); // Repeated keydown while held must not flip again.
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 25));
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeCloseTo(flipped);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.thrusting)).toBe(true);
  await page.keyboard.up("ArrowDown");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.reverseHeld)).toBe(false);
  await page.keyboard.down("ArrowDown");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeCloseTo(turned.rotation);
  await page.keyboard.up("ArrowDown");
  await page.keyboard.press("ArrowDown"); // A tap must flip even between physics steps.
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeCloseTo(flipped);
});

test("direct steering points the ship at once, and the menu switches steering mid-mission", async ({ page }) => {
  await expect(page.locator('input[value="direct"]')).toBeChecked();
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#controls-info")).toContainText("Steer + thrust");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    // Advance physics explicitly so enemies cannot interfere with the assertions.
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 480, y: 360, rotation: 1 });
    engine.createGameObject({ type: "ball_small", x: 850, y: 620 });
    engine.pause();
  });
  const step = () => page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.step(1 / 25);
    const { rotation, thrusting, vx, vy } = engine.ship;
    return { rotation, thrusting, vx, vy };
  });
  await page.keyboard.down("ArrowDown");
  await page.keyboard.down("ArrowLeft");
  let ship = await step();
  expect(ship.rotation).toBeCloseTo(Math.PI * 1.25);
  expect(ship.thrusting).toBe(true);
  expect(ship.vx).toBeLessThan(0);
  expect(ship.vy).toBeCloseTo(-ship.vx);
  await page.keyboard.up("ArrowLeft");
  ship = await step();
  expect(ship.rotation).toBeCloseTo(Math.PI);
  await page.keyboard.up("ArrowDown");
  ship = await step();
  expect(ship.rotation).toBeCloseTo(Math.PI);
  expect(ship.thrusting).toBe(false);
  await page.evaluate(() => {
    const game = window.koulesGame;
    game.gameEngine.resume();
    game.pauseGame();
  });
  await expect(page.getByRole("button", { name: "Resume flight" })).toBeVisible();
  await changeSettings(page, (settings) => settings.getByRole("radio", { name: "Rotate — turn" }).check());
  await expect(page.locator("#controls-info")).toContainText("Flip + thrust");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.controlMode)).toBe("rotate");
  await page.getByRole("button", { name: "Resume flight" }).click();
  await page.evaluate(() => window.koulesGame.gameEngine.pause());
  await page.keyboard.down("ArrowLeft");
  ship = await step();
  expect(ship.rotation).toBeCloseTo(Math.PI - Math.PI / 18); // Rotation turns 10° per 40 ms instead of snapping.
  expect(ship.thrusting).toBe(false);
  await page.keyboard.up("ArrowLeft");
});

test("slow rendering frames retain full game speed and paused time stays excluded", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const game = window.koulesGame;
    game.view.renderer.setAnimationLoop(null);
    game.setControlMode("rotate"); // Measures frame-rate independence through turn rate.
    const engine = game.gameEngine;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    engine.createGameObject({ type: "ball_small", x: 850, y: 600 });
    engine.gameState = "running";
    game.lastTime = 0;
  });
  await page.keyboard.down("ArrowRight");
  const elapsed = await page.evaluate(() => {
    const game = window.koulesGame;
    for (let time = 200; time <= 1000; time += 200) game.frame(time);
    return { rotation: game.gameEngine.ship.rotation, seconds: game.gameEngine.sectorElapsed };
  });
  await page.keyboard.up("ArrowRight");
  expect(elapsed.rotation * 180 / Math.PI).toBeCloseTo(250);
  expect(elapsed.seconds).toBeCloseTo(1);
  const resumed = await page.evaluate(() => {
    const game = window.koulesGame;
    game.pauseGame();
    game.frame(10000);
    game.resumeGame();
    game.frame(50000);
    const before = game.gameEngine.sectorElapsed;
    game.frame(50200);
    return { before, after: game.gameEngine.sectorElapsed };
  });
  expect(resumed.before).toBeCloseTo(1);
  expect(resumed.after).toBeCloseTo(1.2);
});

test("wall knockouts return quiet colored letter balls that the pilot collects by touch", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const { ids, textureBaseline } = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    const textureBaseline = window.koulesGame.view.renderer.info.memory.textures;
    engine.gameState = "paused"; // Hold the arena still while inspecting both letters.
    engine.createGameObject({ type: "rocket", x: 180, y: 360 });
    const ids = [];
    for (const [y, roll] of [[300, 0.3], [500, 0.1]]) {
      engine.random = () => roll;
      const ball = engine.createGameObject({ type: "ball_small", x: 12, y, vx: -150 });
      engine.destroyObject(ball, "wall");
      ids.push(ball.id);
    }
    return { ids, textureBaseline };
  });
  await expect.poll(() => page.evaluate((ids) => ids.map((id) => window.koulesGame.view.views.get(id)?.userData.upgrade), ids)).toEqual(["M", "A"]);
  expect(await page.evaluate((ids) => ids.map((id) => {
    const view = window.koulesGame.view.views.get(id);
    let sprites = 0;
    view.traverse((object) => { if (object.isSprite) sprites++; });
    return { color: view.userData.body.children[0].material.color.getHex(), sprites };
  }), ids)).toEqual([{ color: 0x54b6ff, sprites: 0 }, { color: 0x62ed96, sprites: 0 }]);
  await expect(page.locator("#pilot-upgrades, .upgrade-legend")).toHaveCount(0);
  expect(await page.evaluate((ids) => ids.map((id) => {
    const { x, vx, mass, acceleration } = window.koulesGame.gameEngine.balls.find((ball) => ball.id === id);
    return { x, vx, mass, acceleration };
  }), ids)).toEqual([{ x: 13, vx: 150, mass: 3, acceleration: 1.2 }, { x: 13, vx: 150, mass: 3, acceleration: 1.2 }]);
  await expect(page.locator("#balls-left")).toHaveText("2");
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.renderer.info.memory.textures)).toBe(textureBaseline);
  await page.screenshot({ path: "test-results/letters.png" });
  await page.evaluate((ids) => {
    const engine = window.koulesGame.gameEngine;
    ids.forEach((id) => {
      const ball = engine.balls.find((ball) => ball.id === id);
      Object.assign(ball, { x: engine.ship.x, y: engine.ship.y - 20 });
      engine.checkCollisions();
    });
  }, ids);
  const ship = await page.evaluate(() => (({ mass, acceleration }) => ({ mass, acceleration }))(window.koulesGame.gameEngine.ship));
  expect(ship.mass).toBeCloseTo(4.8);
  expect(ship.acceleration).toBeCloseTo(1.33);
  await expect(page.locator("#notification")).toBeHidden();
  // Two knockouts and two letters, plus a bump point for each pickup.
  await expect(page.locator("#score")).toHaveText("000032");
  await expect(page.locator("#balls-left")).toHaveText("2");
  await expect.poll(() => page.evaluate((ids) => ids.map((id) => {
    const view = window.koulesGame.view.views.get(id);
    return view && { upgrade: view.userData.upgrade, color: view.userData.body.children[0].material.color.getHex() };
  }), ids)).toEqual([{ upgrade: null, color: 0x7f9aae }, { upgrade: null, color: 0x7f9aae }]);
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.random = () => 0.999;
    engine.balls.filter((ball) => ball.live).forEach((ball) => engine.destroyObject(ball, "wall"));
  });
  await expect(page.locator("#score")).toHaveText("000042");
  await expect(page.locator("#balls-left")).toHaveText("0");
  await expect.poll(() => page.evaluate((ids) => ids.map((id) => window.koulesGame.view.views.has(id)), ids)).toEqual([false, false]);
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.renderer.info.memory.textures)).toBe(textureBaseline);
});

test("level-clear and game-over screens preserve the right state", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.ship.mass += 0.8;
    engine.ship.acceleration = 1.46;
    engine.ships = 3;
    engine.balls.forEach((ball) => { ball.live = false; });
  });
  await expect(page.locator("#level-complete")).toBeVisible();
  await expect(page.locator("#level-bonus")).toHaveText("ARENA CLEARED / +100 + 3 SHIPS × 20");
  await expect(page.locator("#level-score")).toHaveText("160");
  await expect(page.locator("#level-note")).toHaveText("Flight control found you 2 more ships.");
  await page.getByRole("button", { name: "Next sector" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.level)).toBe(2);
  expect(await page.evaluate(() => {
    const { mass, baseMass, acceleration } = window.koulesGame.gameEngine.ship;
    return { extraMass: mass - baseMass, acceleration };
  })).toEqual({ extraMass: 0, acceleration: 1.2 }); // Upgrades last for one sector.
  await expect(page.locator("#ships")).toHaveText("5");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.score = 230;
    engine.ships = 1;
    engine.destroyObject(engine.ship, "wall");
  });
  await expect(page.locator("#game-over")).toBeVisible();
  await expect(page.locator("#final-sector")).toHaveText("LOST IN SECTOR 2");
  await expect(page.locator("#final-score")).toHaveText("230");
  await expect(page.locator("#game-status")).toHaveText("GAME OVER");
  await expect(page.locator("#fly-again")).toBeFocused();
  await expect(page.locator("#fly-again")).toContainText("Fly again from sector 2");
  await expect(page.locator("#notification")).toBeHidden();
  await page.screenshot({ path: "test-results/game-over.png" });
  await page.keyboard.press("Enter");
  await expect(page.locator("#game-over")).toBeHidden();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toMatchObject({ score: 0, ships: 5, level: 2 });
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("running");
  await expect(page.locator("#ships")).toHaveText("5");
  await expect(page.locator("#game-status")).toHaveText("FLIGHT IN PROGRESS");
  // Starting past sector 1 pays its bonus with the first clear.
  await page.evaluate(() => window.koulesGame.gameEngine.balls.forEach((ball) => { ball.live = false; }));
  await expect(page.locator("#level-note")).toHaveText("Start bonus: +250 points.");
  await expect(page.locator("#level-score")).toHaveText("450");
});

test("the ship count, shields that show until thrust, and R costing a ship", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const shield = () => page.evaluate(() => {
    const { gameEngine: engine, view } = window.koulesGame;
    return view.views.get(engine.ship.id)?.userData.shield.visible;
  });
  await expect.poll(shield).toBe(true);
  await page.keyboard.down("ArrowUp");
  await expect.poll(shield).toBe(false);
  await page.keyboard.up("ArrowUp");
  await page.evaluate(() => window.koulesGame.gameEngine.destroyObject(window.koulesGame.gameEngine.ship, "wall"));
  await expect(page.locator("#ships")).toHaveText("4");
  await expect(page.locator("#notification")).toHaveText("Ship lost · 4 ships left");
  // The ring's view appears on the next rendered frame, in the ship's color.
  await expect.poll(() => page.evaluate(() => {
    const { gameEngine: engine, view } = window.koulesGame;
    const spawn = engine.pendingSpawns.find((entry) => entry.type === "rocket");
    return view.spawnViews.get(spawn?.id)?.userData.circle.material.color.getHex();
  })).toBe(0x54c7ff);
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.live), { timeout: 4000 }).toBe(true);
  await expect.poll(shield).toBe(true); // The replacement arrives shielded.
  await page.evaluate(() => { window.koulesGame.gameEngine.score = 340; });
  await page.keyboard.press("r");
  await expect(page.locator("#notification")).toHaveText("Sector restarted · −1 ship");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toMatchObject({ score: 340, ships: 3 });
  await expect(page.locator("#ships")).toHaveText("3");
  await page.evaluate(() => { window.koulesGame.gameEngine.ships = 1; });
  await page.keyboard.press("r");
  await expect(page.locator("#notification")).toHaveText("Last ship · no restarts");
});

test("a heavy ball knocked into a wall can return in place as a small letter ball", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const id = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.gameState = "paused";
    engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    return engine.createGameObject({ type: "ball_large", x: 936, y: 200, vx: 300 }).id;
  });
  const look = (id) => page.evaluate((id) => {
    const mesh = window.koulesGame.view.views.get(id)?.userData.body.children[0];
    return mesh && { radius: mesh.geometry.parameters.radius, color: mesh.material.color.getHex() };
  }, id);
  await expect.poll(() => look(id)).toEqual({ radius: 24, color: 0xc0a17b });
  await page.evaluate((id) => {
    const engine = window.koulesGame.gameEngine;
    engine.random = () => 0.1;
    engine.destroyObject(engine.balls.find((ball) => ball.id === id), "wall");
  }, id);
  await expect.poll(() => look(id)).toEqual({ radius: 12, color: 0x62ed96 });
  expect(await page.evaluate(() => {
    const { type, x, vx, mass } = window.koulesGame.gameEngine.balls[0];
    return { type, x, vx, mass };
  })).toEqual({ type: "ball_small", x: 947, vx: -300, mass: 3 });
  await expect(page.locator("#score")).toHaveText("000010");
  await page.screenshot({ path: "test-results/heavy-letter.png" });
  await page.evaluate((id) => {
    const engine = window.koulesGame.gameEngine;
    Object.assign(engine.balls.find((ball) => ball.id === id), { x: 480, y: 340 });
    engine.checkCollisions();
  }, id);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.acceleration)).toBeCloseTo(1.33);
  await expect.poll(() => look(id)).toEqual({ radius: 12, color: 0x7f9aae });
  await expect(page.locator("#notification")).toBeHidden();
});

test("Koules pass the empty space beside a ship and repel at its visible hull", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const ids = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.gameState = "paused";
    const ship = engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    const ball = engine.createGameObject({ type: "ball_small", x: 510, y: 360 });
    engine.checkCollisions();
    engine.notify();
    return { shipId: ship.id, ballId: ball.id };
  });
  expect(await page.evaluate(() => window.koulesGame.gameEngine.objects.map(({ vx, vy }) => ({ vx, vy })))).toEqual([{ vx: 0, vy: 0 }, { vx: 0, vy: 0 }]);
  await expect.poll(() => page.evaluate(({ ballId }) => window.koulesGame.view.views.get(ballId)?.position.x, ids)).toBe(510);
  await page.screenshot({ path: "test-results/ship-side-gap.png" });
  const contact = await page.evaluate(({ ballId }) => {
    const engine = window.koulesGame.gameEngine;
    const ball = engine.balls.find((ball) => ball.id === ballId);
    ball.x = 502.5;
    engine.checkCollisions();
    return { shipVx: engine.ship.vx, ballVx: ball.vx, ballX: ball.x };
  }, ids);
  expect(contact.shipVx).toBeLessThan(0);
  expect(contact.ballVx).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(({ ballId }) => window.koulesGame.view.views.get(ballId)?.position.x, ids)).toBe(contact.ballX);
  await page.screenshot({ path: "test-results/ship-side-contact.png" });
});

test("resizing preserves the arena and repeated restarts release GPU resources", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.keyboard.press("Escape");
  const before = await page.evaluate(() => {
    const game = window.koulesGame;
    return { x: game.gameEngine.ship.x, geometries: game.view.renderer.info.memory.geometries };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator("canvas").evaluate((canvas) => canvas.width)).toBeGreaterThan(100);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.x)).toBe(before.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/mobile-menu.png" });
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const game = window.koulesGame;
    for (let i = 0; i < 20; i++) {
      game.gameEngine.restartLevel();
      game.view.sync(game.gameEngine, 0, false);
      game.view.render();
    }
    game.pauseGame();
  });
  expect(await page.evaluate(() => window.koulesGame.view.renderer.info.memory.geometries)).toBeLessThan(before.geometries + 40);
  await page.evaluate(() => window.koulesGame.destroy());
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("the smoke page uses the shared renderer", async ({ page }) => {
  await page.goto("/test.html");
  await expect(page.locator("#smoke-result")).toHaveAttribute("data-result", "pass");
});

test("the built site starts and runs without the development server", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173/");
  await dismissOpening(page);
  await showStories(page, false);
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#ui-overlay")).toBeVisible();
  expect(await page.evaluate(() => window.koulesGame.view.renderer.info.render.calls)).toBeGreaterThan(0);
});

test("the single-file export runs from disk with the network disabled", async ({ page }) => {
  const networkRequests = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) networkRequests.push(request.url());
  });
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(resolve("dist/koules-standalone.html")).href);
  await dismissOpening(page);
  await showStories(page, false);
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#ui-overlay")).toBeVisible();
  expect(await page.evaluate(() => window.koulesGame.view.renderer.isWebGLRenderer)).toBe(true);
  expect(networkRequests).toEqual([]);
});

test("startup plays a perspective opening over the starfield and Enter skips cleanly", async ({ page }) => {
  await page.reload();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "opening");
  await expect(page.locator("#story-title")).toHaveText("An unreasonable little war.");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("interlude");
  expect(await page.evaluate(() => window.koulesGame.inputManager.disabled)).toBe(true);
  expect(await page.evaluate(() => window.koulesGame.view.arena.visible)).toBe(false);
  const x = await page.evaluate(() => window.koulesGame.gameEngine.ship.x);
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(120);
  await page.keyboard.up("ArrowUp");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.ship.x)).toBe(x);
  await expect.poll(() => page.evaluate(() => Boolean(window.koulesGame.story.animation))).toBe(true);
  await page.evaluate(() => {
    const animation = window.koulesGame.story.animation;
    animation.pause();
    animation.currentTime = animation.effect.getTiming().duration * 0.35;
  });
  await page.screenshot({ path: "test-results/opening-crawl.png" });
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-menu")).toBeVisible();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("menu");
  expect(await page.evaluate(() => window.koulesGame.inputManager.disabled)).toBe(false);
  expect(await page.evaluate(() => window.koulesGame.inputManager.getControls().up)).toBe(false);
});

test("sector briefings freeze progress, auto-complete, and do not replay on restart", async ({ page }) => {
  await showStories(page, true);
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "sector-1");
  await expect.poll(() => page.evaluate(() => Boolean(window.koulesGame.story.animation))).toBe(true);
  await page.evaluate(() => window.koulesGame.story.animation.finish());
  await expect(page.locator("#story-screen")).toBeHidden();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("running");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.score = 650;
    engine.ships = 2;
    engine.ship.mass += 1.6;
    engine.ship.acceleration = 1.46;
    engine.level = 6;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "sector-7");
  const before = await page.evaluate(() => window.koulesGame.gameEngine.snapshot());
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toEqual(before);
  expect(before).toMatchObject({ score: 650, ships: 2, level: 7 });
  expect(before.ship.mass - before.ship.baseMass).toBe(0); // Upgrades last one sector.
  expect(before.ship.acceleration).toBe(1.2);
  await page.keyboard.press("Escape");
  await expect(page.locator("#ui-overlay")).toBeVisible();
  await page.keyboard.press("r");
  await expect(page.locator("#story-screen")).toBeHidden();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.level)).toBe(7);
});

test("non-milestone sectors and the story preference launch directly", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#story-screen")).toBeHidden();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 4;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  await expect(page.locator("#story-screen")).toBeHidden();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.level)).toBe(5);
});

test("reduced motion offers a scrollable transcript with keyboard access on mobile", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 620 });
  await page.reload();
  await expect(page.locator("#story-screen")).toHaveClass(/reading/);
  await expect(page.locator("#story-viewport")).toBeHidden();
  expect(await page.evaluate(() => window.koulesGame.story.animation)).toBe(null);
  await page.keyboard.press("Tab");
  await expect(page.locator("#story-readable")).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => page.locator("#story-readable").evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/story-reading-mobile.png" });
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#story-skip")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-menu")).toBeVisible();
});

test("replaying a crawl preserves a paused mission and pauses its animation on blur", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.keyboard.press("Escape");
  const before = await page.evaluate(() => window.koulesGame.gameEngine.snapshot());
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Replay opening transmission" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.koulesGame.story.animation))).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  expect(await page.evaluate(() => window.koulesGame.story.animation.playState)).toBe("paused");
  // A pause takes effect on the next frame.
  const time = await page.evaluate(async () => (await window.koulesGame.story.animation.ready).currentTime);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.koulesGame.story.animation.currentTime)).toBe(time);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "Read without motion" }).click();
  await expect(page.locator("#story-screen")).toHaveClass(/reading/);
  await page.locator("#story-skip").click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toEqual(before);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("paused");
  await expect(page.getByRole("button", { name: "Resume flight" })).toBeVisible();
});

test("the menu offers launching or, while paused, resuming, with everything else in Settings", async ({ page }) => {
  const buttons = () => page.locator("#main-menu button:visible").evaluateAll((all) => all.map((button) => button.textContent.trim()));
  expect(await buttons()).toEqual(["Launch mission ↗", "Settings", "How to play", "Play together", "High scores"]);
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.keyboard.press("Escape");
  expect(await buttons()).toEqual(["Resume flight ↗", "Settings", "How to play", "Main menu"]);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator("#settings-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#main-menu")).toBeVisible();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("paused");
  await page.locator("#main-menu").getByRole("button", { name: "Main menu" }).click();
  expect(await buttons()).toEqual(["Launch mission ↗", "Settings", "How to play", "Play together", "High scores"]);
});

test("steering, difficulty, and the story preference are remembered, and a damaged save is ignored", async ({ page }) => {
  const read = () => page.evaluate(() => ({
    mode: window.koulesGame.gameEngine.controlMode,
    difficulty: window.koulesGame.gameEngine.difficulty,
    shown: [...document.querySelectorAll("#settings-menu input:checked")].map((input) => input.value),
  }));
  await changeSettings(page, async (settings) => {
    await settings.getByRole("radio", { name: "Rotate — turn" }).check();
    await settings.getByRole("radio", { name: "Very easy" }).check();
  });
  // Changing the sound keeps the rest.
  await page.locator("#toggle-music").click();
  await page.reload();
  await dismissOpening(page);
  expect(await read()).toEqual({ mode: "rotate", difficulty: "very-easy", shown: ["rotate", "very-easy"] });
  await expect(page.locator("#controls-info")).toContainText("Flip + thrust");
  await page.getByRole("button", { name: "Launch mission" }).click();
  // No briefing, since stories were turned off before the reload.
  expect(await page.evaluate(() => [window.koulesGame.gameEngine.gameState, window.koulesGame.gameEngine.tuning.rocketSpeed])).toEqual(["running", 2]);

  await page.evaluate(() => localStorage.setItem("koulesII.settings", JSON.stringify({ controlMode: "warp", difficulty: "toString", stories: "no" })));
  await page.reload();
  await dismissOpening(page);
  expect(await read()).toEqual({ mode: "direct", difficulty: "medium", shown: ["direct", "medium", "on"] });
});

test("the furthest sector is saved, and the menu can start any sector up to it", async ({ page }) => {
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("koulesII.progress")));
  const stepper = page.locator("#start-sector");
  const sector = page.getByRole("spinbutton", { name: "Starting sector" });
  const earlier = page.getByRole("button", { name: "Earlier sector" });
  const later = page.getByRole("button", { name: "Later sector" });
  // A first mission has nothing to choose.
  await expect(stepper).toBeHidden();
  await page.getByRole("button", { name: "Launch mission" }).click();
  expect(await saved()).toEqual({ maxSector: 1, lastSector: 1 });
  // Clearing a sector earns the next one, even when the pilot stops there.
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  expect(await saved()).toEqual({ maxSector: 2, lastSector: 2 });
  await page.locator("#level-complete").getByRole("button", { name: "Main menu" }).click();
  await expect(stepper).toBeVisible();
  await expect(sector).toHaveValue("2");
  await expect(later).toBeDisabled();
  await earlier.click();
  await expect(sector).toHaveValue("1");
  await expect(earlier).toBeDisabled();
  await expect(later).toBeEnabled();

  // A returning pilot starts where they left off, or anywhere before the furthest sector.
  await page.evaluate(() => localStorage.setItem("koulesII.progress", JSON.stringify({ maxSector: 37, lastSector: 12 })));
  await page.reload();
  await dismissOpening(page);
  await showStories(page, false);
  await expect(sector).toHaveAttribute("max", "37");
  await expect(sector).toHaveValue("12");
  await expect(page.locator("#start-bonus")).toHaveText("+2,750 points when you clear sector 12");
  await page.screenshot({ path: "test-results/sector-picker.png" });
  await later.click();
  await expect(sector).toHaveValue("13");
  // A typed sector is kept to the ones reached, and Enter launches it.
  await sector.fill("80");
  await sector.blur();
  await expect(sector).toHaveValue("37");
  await expect(later).toBeDisabled();
  await sector.fill("33");
  await sector.press("Enter");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toMatchObject({ level: 33, score: 0, ships: 5 });
  await expect(page.locator("#level")).toHaveText("33");
  expect(await saved()).toEqual({ maxSector: 37, lastSector: 33 });

  // Finishing the mission starts the next one at sector 1 but keeps the furthest sector.
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.gameState = "missionComplete";
    engine.emit("missionComplete", { ...engine.snapshot(), sectorBonus: 100, shipBonus: 0 });
  });
  await expect(page.locator("#mission-complete")).toBeVisible();
  expect(await saved()).toEqual({ maxSector: 37, lastSector: 1 });
  await page.getByRole("button", { name: "Fly again" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.level)).toBe(1);
  await page.keyboard.press("Escape");
  await page.locator("#main-menu").getByRole("button", { name: "Main menu" }).click();
  await expect(sector).toHaveValue("1");

  // A damaged save starts over quietly.
  await page.evaluate(() => localStorage.setItem("koulesII.progress", "{"));
  await page.reload();
  await dismissOpening(page);
  await expect(stepper).toBeHidden();
});

test("the opening sector has a small ordinary-ball crowd without early hazards", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.balls.map((ball) => ball.type))).toEqual(Array(4).fill("ball_small"));
  expect(await page.evaluate(() => window.koulesGame.gameEngine.holes.length)).toBe(0);
  await expect(page.locator("#pressure-status")).toHaveText("NO REINFORCEMENTS");
  await expect(page.locator("#balls-left")).toHaveText("4");
});

test("ship starts randomize while leaving a clear area even in a crowded late sector", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const starts = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 99;
    engine.initLevel();
    const starts = [];
    for (let i = 0; i < 3; i++) {
      if (i) engine.restartLevel();
      engine.pause();
      const { ship } = engine;
      starts.push({
        position: { x: ship.x, y: ship.y },
        closestWall: Math.min(ship.x, 960 - ship.x, ship.y, 720 - ship.y),
        closestEnemy: Math.min(...[...engine.balls, ...engine.holes].map((enemy) => engine.distance(ship, enemy) - enemy.radius)),
        objects: engine.objects.length,
      });
    }
    return starts;
  });
  for (const start of starts) {
    expect(start.closestWall).toBeGreaterThan(167);
    expect(start.closestEnemy).toBeGreaterThan(167);
    // The ship, twelve balls, and a heavy ball.
    expect(start.objects).toBe(14);
  }
  expect(starts[0].position).not.toEqual(starts[1].position);
  expect(starts[1].position).not.toEqual(starts[2].position);
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.views.size)).toBe(14);
  await page.screenshot({ path: "test-results/randomized-start.png" });
});

test("reinforcement warnings render before arrival and are removed afterward", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 7;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 150, y: 360 });
    engine.createGameObject({ type: "ball_small", x: 600, y: 400 });
    engine.updateReinforcements(engine.sectorPlan.graceSeconds);
    engine.random = () => 0;
    engine.updateReinforcements(1 / 25);
    engine.pendingSpawns[0].x = 320;
    engine.pendingSpawns[0].y = 230;
    engine.pendingSpawns[1].x = 450;
    engine.pendingSpawns[1].y = 230;
    engine.pause();
  });
  await expect(page.locator("#pressure-status")).toContainText("REINFORCEMENTS ACTIVE");
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.spawnViews.size)).toBe(2);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.holes.length)).toBe(0);
  await page.screenshot({ path: "test-results/reinforcement-warnings.png" });
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.resume();
    engine.random = () => 0.999;
    engine.updateReinforcements(2);
    engine.pause();
  });
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.spawnViews.size)).toBe(0);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.holes.length)).toBe(1);
  await expect(page.locator("#balls-left")).toHaveText("2");
});

test("the heavy-ball transmission plays at sector 14 without early starting heavies", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.keyboard.press("Escape");
  await showStories(page, true);
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 13;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "sector-14");
  await expect(page.locator("#story-title")).toHaveText("Heavy company.");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.balls.every((ball) => ball.type === "ball_small"))).toBe(true);
  await page.locator("#story-skip").click();
  await expect(page.locator("#pressure-status")).toContainText("REINFORCEMENTS IN");
});

test("upgrades end with the sector and never bring hazards forward", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.ship.mass += 3.2; // Four M pickups.
    engine.ship.acceleration += 0.52; // Four A pickups.
    engine.level = 13;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  const state = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.pause();
    const { mass, baseMass, acceleration } = engine.ship;
    return {
      extraMass: mass - baseMass, acceleration,
      holes: engine.holes.length,
      heavies: engine.balls.filter((ball) => ball.type === "ball_large").length,
      grace: engine.sectorPlan.graceSeconds,
    };
  });
  expect(state).toEqual({ extraMass: 0, acceleration: 1.2, holes: 0, heavies: 0, grace: 6.84 });
  await expect(page.locator("#pressure-status")).toHaveText(/REINFORCEMENTS IN [67]s/);
});

test("a lost ship returns through its own ring and leaves the last Koule and warning ring intact", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const ids = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.pause();
    engine.random = () => 0.999;
    engine.balls.slice(1).forEach((ball) => engine.destroyObject(ball, "wall"));
    const ball = engine.balls[0];
    Object.assign(ball, { upgrade: "A", x: 620, y: 360, vx: -120, vy: 45 });
    const hole = engine.createGameObject({ type: "hole", x: 100, y: 100, mass: 180 });
    engine.pendingSpawns.push({ id: 987, type: "hole", x: 820, y: 600, remaining: 0.75 });
    engine.sectorElapsed = 8;
    engine.sectorTicks = 200;
    engine.notify();
    return { ball: ball.id, hole: hole.id, ship: engine.ship.id };
  });
  await expect.poll(() => page.evaluate(({ ball, hole, ship }) => [ball, hole, ship].every((id) => window.koulesGame.view.views.has(id)), ids)).toBe(true);
  const state = await page.evaluate(({ ball, hole, ship }) => {
    const { gameEngine: engine, view } = window.koulesGame;
    const ballView = view.views.get(ball);
    const holeView = view.views.get(hole);
    const warningView = view.spawnViews.get(987);
    engine.destroyObject(engine.ship, "wall");
    engine.checkGameState();
    view.sync(engine, 0, false);
    const arrival = engine.pendingSpawns.find((spawn) => spawn.type === "rocket");
    return {
      sameBallView: view.views.get(ball) === ballView,
      sameHoleView: view.views.get(hole) === holeView,
      sameWarningView: view.spawnViews.get(987) === warningView,
      oldShipRemoved: !view.views.has(ship),
      arrivalRing: view.spawnViews.has(arrival.id),
      balls: engine.balls.filter((obj) => obj.live).map(({ id, x, y, vx, vy, upgrade, acceleration }) => ({ id, x, y, vx, vy, upgrade, acceleration })),
      holeMass: engine.holes[0].mass,
      elapsed: engine.sectorElapsed, ticks: engine.sectorTicks,
      warningTime: engine.pendingSpawns[0].remaining,
      ships: engine.ships, state: engine.gameState,
    };
  }, ids);
  expect(state).toMatchObject({ sameBallView: true, sameHoleView: true, sameWarningView: true,
    oldShipRemoved: true, arrivalRing: true, holeMass: 180, elapsed: 8, ticks: 200, warningTime: 0.75, ships: 4, state: "paused" });
  expect(state.balls).toEqual([{ id: ids.ball, x: 620, y: 360, vx: -120, vy: 45, upgrade: "A", acceleration: 1.2 }]);
  await expect(page.locator("#balls-left")).toHaveText("1");
  await expect(page.locator("#ships")).toHaveText("4");
  const landed = await page.evaluate(() => {
    const { gameEngine: engine, view } = window.koulesGame;
    engine.gameState = "running"; // Arrivals only advance in flight.
    engine.updateReinforcements(2);
    engine.pause();
    view.sync(engine, 0, false);
    const ship = engine.ship;
    return { live: ship.live, shielded: view.views.get(ship.id)?.userData.shield.visible, rings: view.spawnViews.size };
  });
  expect(landed).toEqual({ live: true, shielded: true, rings: 0 });
});

test("a letter ball hunts the pilot through the real game loop and is collected on contact", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const id = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    engine.random = () => 0.999;
    return engine.createGameObject({ type: "ball_small", upgrade: "A", x: 700, y: 360 }).id;
  });
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.acceleration), { timeout: 5000, intervals: [25] }).toBeCloseTo(1.33);
  const state = await page.evaluate((id) => {
    const engine = window.koulesGame.gameEngine;
    engine.pause();
    const ball = engine.balls.find((ball) => ball.id === id);
    return { upgrade: ball.upgrade, live: ball.live, score: engine.score, ship: engine.ship.live };
  }, id);
  // The letter pays 10, and every tick of contact adds a bump point.
  expect(state).toEqual({ upgrade: null, live: true, score: expect.any(Number), ship: true });
  expect(state.score).toBeGreaterThanOrEqual(11);
});

test("explosions, exhaust and arrival clouds share one spark batch, as the original's points did", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const before = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.gameState = "paused";
    const { particles, renderer } = window.koulesGame.view;
    const geometries = renderer.info.memory.geometries;
    const ship = engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    const ball = engine.createGameObject({ type: "ball_small", x: 200, y: 200 });
    engine.createGameObject({ type: "ball_small", x: 900, y: 660 }); // Keeps the sector open.
    engine.random = () => 0.999;
    engine.destroyObject(ball, "wall");
    const afterBall = particles.active;
    engine.destroyObject(ship, "wall");
    return { geometries, afterBall, afterShip: particles.active };
  });
  // One spark per square pixel at original size: π·8² for a Koule, π·14² for a ship.
  expect(before.afterBall).toBe(202);
  expect(before.afterShip).toBe(202 + 616);
  // The replacement ship's warning gathers its own cloud onto the arrival point.
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.particles.active)).toBe(202 + 616 + 616);
  const cloud = await page.evaluate(() => {
    const { particles } = window.koulesGame.view;
    const spawn = window.koulesGame.gameEngine.pendingSpawns[0];
    const target = { x: spawn.x, y: 720 - spawn.y };
    let sparks = 0;
    let farthest = 0;
    for (let i = 0; i < particles.capacity; i++) {
      if (particles.life[i] <= 0 || particles.position[i * 3 + 2] !== 14) continue;
      sparks++;
      const x = particles.position[i * 3] + particles.velocity[i * 2] * particles.life[i];
      const y = particles.position[i * 3 + 1] + particles.velocity[i * 2 + 1] * particles.life[i];
      farthest = Math.max(farthest, Math.hypot(x - target.x, y - target.y));
    }
    return { sparks, farthest, geometries: window.koulesGame.view.renderer.info.memory.geometries };
  });
  expect(cloud.sparks).toBe(616);
  expect(cloud.farthest).toBeLessThan(0.9 * 21 + 0.01);
  // Sparks are buffer entries, not meshes: the ring is the only new geometry.
  expect(cloud.geometries - before.geometries).toBeLessThan(10);
  await page.screenshot({ path: "test-results/sparks.png" });
  // Paused sparks hold still.
  const frozen = await page.evaluate(() => Array.from(window.koulesGame.view.particles.position.slice(0, 30)));
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => Array.from(window.koulesGame.view.particles.position.slice(0, 30)))).toEqual(frozen);
  // Running again, every spark burns out within the original's 110 ticks.
  await page.evaluate(() => { window.koulesGame.gameEngine.gameState = "running"; });
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.particles.active), { timeout: 10000 }).toBe(0);

  // Thrust sprays exhaust out of the nozzle, behind the moving ship.
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 480, y: 600 });
    engine.createGameObject({ type: "ball_small", x: 60, y: 60 });
  });
  await page.keyboard.down("ArrowUp");
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.particles.active)).toBeGreaterThan(20);
  const exhaust = await page.evaluate(() => {
    const { particles } = window.koulesGame.view;
    const ship = window.koulesGame.gameEngine.ship;
    let ahead = 0;
    for (let i = 0; i < particles.capacity; i++) {
      if (particles.life[i] > 0 && particles.position[i * 3 + 1] > 720 - ship.y) ahead++;
    }
    return { ahead, thrusting: ship.thrusting };
  });
  await page.keyboard.up("ArrowUp");
  expect(exhaust).toEqual({ ahead: 0, thrusting: true });
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.particles.active)).toBe(0);

  // A new sector starts with a clear sky.
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.destroyObject(engine.ship, "wall");
    engine.restartLevel();
  });
  expect(await page.evaluate(() => window.koulesGame.view.particles.active)).toBe(0);
});

test("difficulty, later threats, spit tethers, and the Applepolisher finale run in the real game loop", async ({ page }) => {
  await changeSettings(page, (settings) => settings.getByRole("radio", { name: "Very easy" }).check());
  await page.getByRole("button", { name: "Launch mission" }).click();
  // Very easy: the original's fast, heavy ship (mass 7, with sector 1's assistance).
  expect(await page.evaluate(() => {
    const { difficulty, ship } = window.koulesGame.gameEngine;
    return [difficulty, ship.mass, ship.acceleration];
  })).toEqual(["very-easy", 7 * (1 + 5 / 15), 2]);

  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 85;
    engine.initLevel();
    engine.objects = [];
    engine.fleet = [];
    engine.pendingSpawns = [];
    const ship = engine.createShip({ x: 150, y: 360 }, Math.PI / 2, 100);
    ship.thief = true;
    engine.createGameObject({ type: "magnet", x: 480, y: 120 });
    engine.createGameObject({ type: "inspector", x: 800, y: 200 });
    engine.createGameObject({ type: "lunatic", x: 800, y: 560 });
    engine.createGameObject({ type: "ball_small", x: 260, y: 360, tether: ship.id });
    for (const [i, upgrade] of ["T", "G", "S"].entries()) {
      engine.createGameObject({ type: "ball_small", upgrade, x: 420 + i * 80, y: 600 });
    }
    engine.random = () => 0.99;
  });
  await expect.poll(() => page.evaluate(() => {
    const { view } = window.koulesGame;
    return [...view.views.values()].map((v) => v.userData.upgrade ?? v.userData.type).sort();
  })).toEqual(["G", "S", "T", "ball_small", "inspector", "lunatic", "magnet", "rocket"]);
  const scene = await page.evaluate(() => {
    const { view, gameEngine } = window.koulesGame;
    const ship = view.views.get(gameEngine.ship.id);
    return { tether: view.tethers.geometry.drawRange.count, cockpit: ship.userData.cockpit.material.color.getHex() };
  });
  expect(scene).toEqual({ tether: 2, cockpit: 0xc58cff });
  await page.screenshot({ path: "test-results/threats.png" });

  // The finale: the Applepolisher alone ends it, with the closing transmission.
  await page.evaluate(() => {
    document.getElementById("show-stories").checked = true;
    const engine = window.koulesGame.gameEngine;
    engine.level = 100;
    engine.initLevel();
    engine.gameState = "running";
  });
  await expect.poll(() => page.evaluate(() =>
    [...window.koulesGame.view.views.values()].some((v) => v.userData.type === "apple"))).toBe(true);
  await page.screenshot({ path: "test-results/finale.png" });
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    for (const ball of engine.balls) if (ball.type !== "apple") ball.live = false;
  });
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("running");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.destroyObject(engine.balls.find((ball) => ball.type === "apple"), "wall");
  });
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "finale");
  await page.locator("#story-skip").click();
  await expect(page.locator("#mission-complete")).toBeVisible();
  await expect(page.locator("#game-status")).toHaveText("MISSION COMPLETE");
  await expect(page.locator("#mission-score")).toHaveText(/\d/);
  await page.getByRole("button", { name: "Fly again" }).click();
  await page.locator("#story-skip").click();
  await expect.poll(() => page.evaluate(() => [window.koulesGame.gameEngine.level, window.koulesGame.gameEngine.gameState]))
    .toEqual([1, "running"]);
});

test("sound and music switches are remembered, and the music follows the game", async ({ page }) => {
  const audio = (read) => page.evaluate(read);
  // The title theme plays in the menu.
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.cue.song)).toBe("title");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.audioContext.state)).toBe("running");
  await page.getByRole("button", { name: "Music on" }).click();
  await page.getByRole("button", { name: "Sound on" }).click();
  await expect(page.locator("#toggle-music")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await dismissOpening(page);
  await expect(page.locator("#toggle-music")).toHaveText("Music off");
  await expect(page.locator("#toggle-audio")).toHaveText("Sound off");
  expect(await audio(() => [window.koulesGame.audioManager.soundEnabled, window.koulesGame.audioManager.musicEnabled])).toEqual([false, false]);
  expect(await audio(() => window.koulesGame.audioManager.music.song)).toBe(null);
  await page.getByRole("button", { name: "Music off" }).click();
  await page.getByRole("button", { name: "Sound off" }).click();
  await showStories(page, false);

  // A launch jingle, then the first flight theme.
  await page.getByRole("button", { name: "Launch mission" }).click();
  expect(await audio(() => window.koulesGame.audioManager.music.jingleUntil)).toBeGreaterThan(0);
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.song?.id), { timeout: 5000 }).toBe("flight-a");
  // The engine rumbles only while thrusting.
  await page.keyboard.down("ArrowUp");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.engine?.on)).toBe(true);
  await page.keyboard.up("ArrowUp");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.engine.on)).toBe(false);
  // Pausing muffles the music; resuming opens it up again.
  await page.keyboard.press("Escape");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.cue.muffled)).toBe(true);
  await page.keyboard.press("Escape");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.cue.muffled)).toBe(false);
  // The last ship drives the music to its most intense layer.
  await page.evaluate(() => { window.koulesGame.gameEngine.ships = 1; });
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.intensity), { timeout: 5000 }).toBe(3);
  // A cleared sector plays its jingle and leaves the result screen quiet.
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  expect(await audio(() => window.koulesGame.audioManager.music.song)).toBe(null);
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.cue.song)).toBe(null);
});

test("the soundtrack picker changes the music and effects mid-flight and is remembered", async ({ page }) => {
  const audio = (read) => page.evaluate(read);
  const picker = page.getByLabel("Soundtrack");
  await expect(picker).toHaveValue("acid");
  await expect(picker.locator("option")).toHaveText(["Chiptune", "Synthwave", "Acid pulse", "Resonance", "Deep space", "Industrial", "Lo-fi"]);
  // Chromium draws the open list in the game's style instead of the system menu.
  expect(await picker.evaluate((select) => getComputedStyle(select).appearance)).toBe("base-select");
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.song?.id), { timeout: 5000 }).toBe("flight-a");

  // While the list is open, the keys belong to it: they neither steer nor pause.
  const focused = () => audio(() => document.activeElement === document.body ? "body" : document.activeElement.id || document.activeElement.tagName);
  await picker.click();
  await expect(page.getByRole("option", { name: "Synthwave" })).toBeVisible();
  await page.keyboard.down("ArrowDown");
  expect(await audio(() => window.koulesGame.inputManager.keys.ArrowDown)).toBeFalsy();
  await page.keyboard.up("ArrowDown");
  await page.keyboard.press("Escape");
  expect(await audio(() => window.koulesGame.gameEngine.gameState)).toBe("running");
  // Closing the list, clicking outside it, or picking a soundtrack hands the keys back to the ship.
  await expect.poll(focused).toBe("body");
  await picker.focus();
  await page.mouse.click(640, 600);
  await expect.poll(focused).toBe("body");
  await picker.click();
  await page.getByRole("option", { name: "Lo-fi" }).click();
  await expect.poll(focused).toBe("body");
  await expect.poll(() => audio(() => {
    const manager = window.koulesGame.audioManager;
    return [manager.style.id, manager.music.style.id, manager.music.song?.id];
  }), { timeout: 5000 }).toEqual(["lofi", "lofi", "flight-a"]);
  // The picker hands the keys straight back to the ship, and the engine sound follows the soundtrack.
  expect(await audio(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.down("ArrowUp");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.engine?.on)).toBe(true);
  await page.keyboard.up("ArrowUp");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.engine.on)).toBe(false);
  // A Koule flying into the ship in the real game loop bumps in the new soundtrack.
  await page.evaluate(() => {
    const game = window.koulesGame;
    const manager = game.audioManager;
    const playSound = manager.playSound.bind(manager);
    game.soundLog = [];
    manager.playSound = (name, data) => {
      const played = playSound(name, data);
      game.soundLog.push([name, played, manager.style.id]);
      return played;
    };
    const { ship } = game.gameEngine;
    game.gameEngine.createGameObject({ type: "ball_small", x: ship.x + 70, y: ship.y, vx: -320, vy: 0 });
  });
  await expect.poll(() => audio(() => window.koulesGame.soundLog.some(([name, played, style]) =>
    name === "bump" && played && style === "lofi"))).toBe(true);

  // The choice survives a reload.
  await page.reload();
  await dismissOpening(page);
  await expect(picker).toHaveValue("lofi");
  expect(await audio(() => [window.koulesGame.audioManager.style.id, window.koulesGame.audioManager.music.style.id])).toEqual(["lofi", "lofi"]);
  // An unknown soundtrack falls back to the default, Acid pulse, and keeps the other switches.
  await page.evaluate(() => localStorage.setItem("koulesII.settings", JSON.stringify({ sound: false, music: true, soundtrack: "polka" })));
  await page.reload();
  await dismissOpening(page);
  await expect(picker).toHaveValue("acid");
  await expect(page.locator("#toggle-audio")).toHaveText("Sound off");
  // Damaged settings fall back to everything on.
  await page.evaluate(() => localStorage.setItem("koulesII.settings", "{"));
  await page.reload();
  await dismissOpening(page);
  await expect(picker).toHaveValue("acid");
  await expect(page.locator("#toggle-audio")).toHaveText("Sound on");
  await expect(page.locator("#toggle-music")).toHaveText("Music on");
});

test("deaths, arrivals, bumps, letters, theft, tethers, and the shield each sound in every soundtrack", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect.poll(() => page.evaluate(() => window.koulesGame.audioManager.audioContext.state)).toBe("running");
  const { results, radius } = await page.evaluate(async () => {
    const { SPAWN_WARNING_SECONDS } = await import("/src/game/progression.js");
    const { OBJECT_RADII, PHYSICS_STEP } = await import("/src/game/GameEngine.js");
    const { SOUNDTRACKS } = await import("/src/audio/styles/index.js");
    const game = window.koulesGame;
    const engine = game.gameEngine;
    const manager = game.audioManager;
    const playSound = manager.playSound.bind(manager);
    let log = [];
    manager.playSound = (name, data = {}) => {
      const played = playSound(name, data);
      log.push({ name, played, ...data });
      return played;
    };
    const random = engine.random;
    const held = {};
    const getControls = engine.inputManager.getControls.bind(engine.inputManager);
    engine.inputManager.getControls = () => held;
    // A fixed random source and a full set of ships keep every soundtrack's run identical.
    const arena = (level) => {
      engine.random = () => 0.9;
      engine.level = level;
      engine.ships = 5;
      engine.clearGame();
      engine.gameState = "running";
    };
    const scenes = () => {
      // Deaths by cause and type, at the object's position.
      arena(5);
      const at = (type, x) => engine.createGameObject({ type, x, y: 360 });
      engine.destroyObject(at("ball_small", OBJECT_RADII.ball_small), "wall");
      engine.destroyObject(at("ball_large", 300), "hole");
      engine.destroyObject(at("magnet", 500), "collapse");
      engine.random = () => 0; // The next wall knockout returns as an A.
      engine.destroyObject(at("ball_large", 940), "wall");
      engine.destroyObject(engine.createShip({ x: 400, y: 200 }, 0), "wall");
      engine.destroyObject(at("apple", 480), "wall");
      // Arrival rings warn when they appear and pop when they land; a replacement ship has its own.
      arena(7);
      engine.createShip({ x: 100, y: 100 }, 0);
      engine.queueReinforcement("ball_small");
      engine.queueReinforcement("hole");
      engine.updateReinforcements(SPAWN_WARNING_SECONDS);
      engine.destroyObject(engine.ship, "wall");
      engine.updateReinforcements(SPAWN_WARNING_SECONDS);
      // A resting touch is silent; a hard bump and Koules knocking are not.
      arena(1);
      const ship = engine.createShip({ x: 300, y: 360 }, Math.PI / 2, 0);
      const ball = engine.createGameObject({ type: "ball_large", x: 330, y: 360 });
      engine.handleCollision(ship, ball);
      Object.assign(ship, { x: 300, vx: 180, vy: 0 });
      Object.assign(ball, { x: 330, vx: 0, vy: 0 });
      engine.handleCollision(ship, ball);
      const small = engine.createGameObject({ type: "ball_small", x: 600, y: 360, vx: 100 });
      engine.handleCollision(small, engine.createGameObject({ type: "ball_small", x: 615, y: 360, vx: -100 }));
      // Letters, theft, and the shield dropping on the first thrust.
      arena(62);
      const pilot = engine.createShip({ x: 300, y: 360 }, Math.PI / 2, 2);
      engine.handleCollision(pilot, engine.createGameObject({ type: "ball_small", upgrade: "S", x: 320, y: 360 }));
      engine.bumpContacts.clear();
      const heavy = engine.createGameObject({ type: "ball_large", x: 500, y: 360 });
      engine.handleCollision(pilot, Object.assign(heavy, { x: pilot.x + 30 }));
      held.right = true;
      engine.update(PHYSICS_STEP);
      engine.update(PHYSICS_STEP);
      held.right = false;
      // From sector 32, a touched Koule may spit a tether.
      arena(32);
      engine.random = () => 0;
      const spat = engine.createShip({ x: 300, y: 360 }, Math.PI / 2, 0);
      engine.handleCollision(spat, engine.createGameObject({ type: "ball_small", x: 320, y: 360 }));
    };
    const results = {};
    for (const { id } of SOUNDTRACKS) {
      manager.setSoundtrack(id);
      log = [];
      scenes();
      results[id] = log;
    }
    engine.random = random;
    engine.inputManager.getControls = getControls;
    engine.clearGame();
    engine.gameState = "paused";
    return { results, radius: OBJECT_RADII.ball_small };
  });
  const sequence = (log) => log.map(({ name }) => name);
  for (const [id, log] of Object.entries(results)) {
    // The game asks for the same sounds whatever the soundtrack.
    expect(sequence(log), id).toEqual(sequence(results.chiptune));
    // Each kind of sound plays at least once; repeats inside a sound's cooldown may be skipped.
    for (const name of new Set(sequence(log))) {
      expect(log.some((entry) => entry.name === name && entry.played), `${id} ${name}`).toBe(true);
    }
  }
  const { chiptune } = results;
  const first = (name) => chiptune.find((entry) => entry.name === name);
  expect(chiptune.filter(({ name }) => ["wallKill", "swallow", "collapse", "letterReturn", "shipExplode", "appleExplode"].includes(name))
    .map(({ name, type, letter, x }) => [name, type, letter, Math.round(x)])).toEqual([
    ["wallKill", "ball_small", null, Math.round(radius)],
    ["swallow", "ball_large", null, 300],
    ["collapse", "magnet", null, 500],
    ["letterReturn", "ball_large", "A", 940],
    ["shipExplode", "rocket", null, 400],
    ["appleExplode", "apple", null, 480],
    ["shipExplode", "rocket", null, 100],
  ]);
  expect(sequence(chiptune).filter((name) => ["warn", "arrive", "shipWarn", "shipArrive"].includes(name)))
    .toEqual(["shipWarn", "warn", "warn", "arrive", "arrive", "shipWarn", "shipArrive"]);
  expect(first("bump")).toMatchObject({ other: "ball_large" });
  expect(first("bump").strength).toBeCloseTo(0.75);
  expect(first("knock").strength).toBeCloseTo(200 / 240);
  expect(first("letter")).toMatchObject({ letter: "S" });
  expect(sequence(chiptune).filter((name) => name === "bump")).toHaveLength(1);
  for (const name of ["steal", "tether"]) expect(sequence(chiptune)).toContain(name);
  expect(sequence(chiptune).filter((name) => name === "shieldDrop")).toHaveLength(1);
});

test("the background bends around holes, ripples on explosions, freezes on pause, and respects reduced motion", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    engine.createGameObject({ type: "ball_small", x: 900, y: 60 }); // Keeps the sector open.
    engine.createGameObject({ type: "hole", x: 200, y: 600 });
    engine.createGameObject({ type: "magnet", x: 760, y: 600 });
    window.koulesGame.view.createExplosion({ x: 480, y: 100, color: 0xffffff });
  });
  const read = () => page.evaluate(() => {
    const { time, ripples, wells } = window.koulesGame.view.background;
    return { time, ripples: ripples.map(({ age }) => age), magnets: [...wells.values()].map(({ magnet }) => magnet) };
  });
  await expect.poll(async () => (await read()).magnets.sort()).toEqual([false, true]);
  expect((await read()).ripples).toHaveLength(1);
  await page.evaluate(() => { window.koulesGame.gameEngine.gameState = "paused"; });
  const frozen = await read();
  await page.waitForTimeout(150);
  expect(await read()).toEqual(frozen);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    window.koulesGame.gameEngine.gameState = "running";
    window.koulesGame.view.createExplosion({ x: 480, y: 100, color: 0xffffff });
  });
  await page.waitForTimeout(150);
  const still = await read();
  expect(still.ripples).toEqual([]);
  expect(still.time).toBe(frozen.time);
});
