import { test, expect } from "@playwright/test";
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
  await page.locator("#show-stories").uncheck();
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test("renders Three.js meshes and navigates controls", async ({ page }) => {
  expect(await page.evaluate(() => window.koulesGame.view.renderer.isWebGLRenderer)).toBe(true);
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("#main-menu")).not.toContainText(/upgrade|more mass|more thrust/i);
  await page.getByRole("button", { name: "Flight manual / controls" }).click();
  await expect(page.getByRole("heading", { name: "Stay in control." })).toBeVisible();
  await expect(page.locator("#controls-menu")).not.toContainText(/upgrade|letter ball|\+0\.8|\+0\.13/i);
  await page.getByRole("button", { name: "Back to mission" }).click();
  await expect(page.locator("#main-menu")).toBeVisible();
  await page.screenshot({ path: "test-results/main-menu.png" });
});

test("thrust, rotation, braking, pause, restart, debug, and mute work", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const initial = await page.evaluate(() => ({ ...window.koulesGame.gameEngine.rockets[0] }));
  await page.keyboard.down("ArrowUp");
  await expect.poll(() => page.evaluate((initial) => {
    const ship = window.koulesGame.gameEngine.rockets[0];
    return (ship.x - initial.x) * Math.sin(initial.rotation) - (ship.y - initial.y) * Math.cos(initial.rotation);
  }, initial)).toBeGreaterThan(4);
  await page.keyboard.up("ArrowUp");
  await page.keyboard.down("ArrowLeft");
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).not.toBe(initial.rotation);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("Space");
  await expect.poll(() => page.evaluate(() => window.koulesGame.inputManager.getPlayerControls(0).brake)).toBe(true);
  await page.keyboard.up("Space");
  await page.keyboard.press("?");
  await expect.poll(() => page.evaluate(() => [...window.koulesGame.view.views.values()].some((view) => view.userData.label?.visible))).toBe(true);
  await page.keyboard.press("Escape");
  const frozenX = await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].x);
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].x)).toBe(frozenX);
  await expect(page.getByRole("button", { name: "Resume flight" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#main-menu")).toBeHidden();
  const oldId = await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].id);
  await page.keyboard.press("r");
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].id)).toBeGreaterThan(oldId);
  await page.getByRole("button", { name: "Sound on" }).click();
  await expect(page.locator("#toggle-audio")).toHaveText("Sound off");
  await page.keyboard.down("ArrowUp");
  expect(await page.evaluate(() => window.koulesGame.inputManager.getPlayerControls(0).up)).toBe(true);
  await page.keyboard.up("ArrowUp");
  await page.screenshot({ path: "test-results/flight.png" });
});

test("arrows turn without strafing and down flips only once per press", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    // Advance real physics explicitly so enemy encounters cannot reset the ship
    // between keyboard assertions on slower rendering machines.
    engine.clearGame();
    engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360, rotation: Math.PI / 2 });
    engine.createGameObject({ type: "ball_small", x: 600, y: 400 });
    engine.pause();
  });
  const initial = await page.evaluate(() => ({ ...window.koulesGame.gameEngine.rockets[0] }));
  await page.keyboard.down("ArrowRight");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 25));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).toBeGreaterThan(initial.rotation);
  await page.keyboard.up("ArrowRight");
  const turned = await page.evaluate(() => ({ ...window.koulesGame.gameEngine.rockets[0] }));
  expect(turned.x).toBe(initial.x);
  expect(turned.y).toBe(initial.y);
  expect(turned.thrusting).toBe(false);
  await page.keyboard.press("q");
  await page.keyboard.press("e");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).toBe(turned.rotation);
  await page.keyboard.down("ArrowDown");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  const flipped = (turned.rotation + Math.PI) % (Math.PI * 2);
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).toBeCloseTo(flipped);
  await page.waitForTimeout(120);
  await page.keyboard.down("ArrowDown"); // Repeated keydown while held must not flip again.
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 25));
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).toBeCloseTo(flipped);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].thrusting)).toBe(true);
  await page.keyboard.up("ArrowDown");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].reverseHeld)).toBe(false);
  await page.keyboard.down("ArrowDown");
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).toBeCloseTo(turned.rotation);
  await page.keyboard.up("ArrowDown");
  await page.keyboard.press("ArrowDown"); // A tap must flip even between physics steps.
  await page.evaluate(() => window.koulesGame.gameEngine.step(1 / 120));
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].rotation)).toBeCloseTo(flipped);
});

test("slow rendering frames retain full game speed and paused time stays excluded", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const game = window.koulesGame;
    game.view.renderer.setAnimationLoop(null);
    const engine = game.gameEngine;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360 });
    engine.createGameObject({ type: "ball_small", x: 850, y: 600 });
    engine.gameState = "running";
    game.lastTime = 0;
  });
  await page.keyboard.down("ArrowRight");
  const elapsed = await page.evaluate(() => {
    const game = window.koulesGame;
    for (let time = 200; time <= 1000; time += 200) game.frame(time);
    return { rotation: game.gameEngine.rockets[0].rotation, seconds: game.gameEngine.sectorElapsed };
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

test("two pilots have independent controls, and five pilots keep R for braking", async ({ page }) => {
  await page.locator("#player-count").selectOption("2");
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.keyboard.down("w");
  expect(await page.evaluate(() => window.koulesGame.inputManager.getPlayerControls(1).up)).toBe(true);
  expect(await page.evaluate(() => window.koulesGame.inputManager.getPlayerControls(0).up)).toBe(false);
  await page.keyboard.up("w");
  await page.keyboard.press("Escape");
  await page.locator("#player-count").selectOption("5");
  await page.getByRole("button", { name: "Launch mission" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets.length)).toBe(5);
  const oldId = await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].id);
  await page.keyboard.down("r");
  expect(await page.evaluate(() => window.koulesGame.inputManager.getPlayerControls(4).brake)).toBe(true);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].id)).toBe(oldId);
  await page.keyboard.up("r");
  await page.keyboard.press("Shift+r");
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.rockets[0].id)).toBeGreaterThan(oldId);
});

test("colored balls keep their attributes on contact and quietly award bonuses on destruction", async ({ page }) => {
  await page.locator("#player-count").selectOption("2");
  await page.getByRole("button", { name: "Launch mission" }).click();
  const { ids, textureBaseline } = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    const textureBaseline = window.koulesGame.view.renderer.info.memory.textures;
    engine.gameState = "paused"; // Hold the arena still while inspecting both colored balls.
    engine.createGameObject({ type: "rocket", playerId: 0, x: 180, y: 360 });
    engine.createGameObject({ type: "rocket", playerId: 1, x: 540, y: 360 });
    for (const [x, roll] of [[400, 0.15], [550, 0.05]]) {
      engine.random = () => roll;
      const source = engine.createGameObject({ type: "ball_small", x, y: 360 });
      engine.destroyObject(source, "wall");
    }
    return { ids: engine.balls.filter((ball) => ball.live).map((ball) => ball.id), textureBaseline };
  });
  await expect.poll(() => page.evaluate((ids) => ids.map((id) => window.koulesGame.view.views.get(id)?.userData.upgrade), ids)).toEqual(["M", "A"]);
  expect(await page.evaluate((ids) => ids.map((id) => {
    const view = window.koulesGame.view.views.get(id);
    let sprites = 0;
    view.traverse((object) => { if (object.isSprite) sprites++; });
    return { color: view.userData.body.children[0].material.color.getHex(), sprites };
  }), ids)).toEqual([{ color: 0x54b6ff, sprites: 0 }, { color: 0x62ed96, sprites: 0 }]);
  await expect(page.locator("#pilot-upgrades, .upgrade-legend")).toHaveCount(0);
  const carried = await page.evaluate((ids) => ids.map((id) => {
    const ball = window.koulesGame.gameEngine.balls.find((ball) => ball.id === id);
    return { mass: ball.mass, acceleration: ball.acceleration };
  }), ids);
  expect(carried[0].mass).toBeCloseTo(3.8);
  expect(carried[0].acceleration).toBe(1.2);
  expect(carried[1].mass).toBe(3);
  expect(carried[1].acceleration).toBeCloseTo(1.33);
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.renderer.info.memory.textures)).toBe(textureBaseline);
  await page.screenshot({ path: "test-results/upgrades.png" });
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    const pickup = engine.balls.find((ball) => ball.upgrade === "M");
    pickup.x = engine.rockets[0].x;
    pickup.y = engine.rockets[0].y - 20;
    engine.checkCollisions();
  });
  const masses = await page.evaluate(() => window.koulesGame.gameEngine.rockets.map((ship) => ship.mass));
  expect(masses).toEqual([4, 4]);
  await expect(page.locator("#notification")).toBeHidden();
  await expect.poll(() => page.evaluate((id) => window.koulesGame.view.views.get(id)?.userData.upgrade, ids[0])).toBe("M");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.destroyObject(engine.balls.find((ball) => ball.upgrade === "M" && ball.live), "wall");
  });
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].mass)).toBeCloseTo(4.8);
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    const pickup = engine.balls.find((ball) => ball.upgrade === "A");
    pickup.x = engine.rockets[1].x;
    pickup.y = engine.rockets[1].y - 20;
    engine.checkCollisions();
  });
  const accelerations = await page.evaluate(() => window.koulesGame.gameEngine.rockets.map((ship) => ship.acceleration));
  expect(accelerations[0]).toBe(1.2);
  expect(accelerations[1]).toBe(1.2);
  await expect(page.locator("#notification")).toBeHidden();
  await expect.poll(() => page.evaluate((id) => window.koulesGame.view.views.get(id)?.userData.upgrade, ids[1])).toBe("A");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    const ball = engine.balls.find((ball) => ball.upgrade === "A" && ball.live);
    const hole = engine.createGameObject({ type: "hole", x: 800, y: 100 });
    ball.x = hole.x;
    ball.y = hole.y;
    engine.checkCollisions();
  });
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[1].acceleration)).toBeCloseTo(1.33);
  await expect(page.locator("#score")).toHaveText("000045");
  await expect(page.locator("#balls-left")).toHaveText("0");
  await expect.poll(() => page.evaluate((ids) => ids.map((id) => window.koulesGame.view.views.has(id)), ids)).toEqual([false, false]);
  expect(await page.evaluate((ids) => ids.map((id) => {
    const ball = window.koulesGame.gameEngine.balls.find((ball) => ball.id === id);
    return { mass: ball.mass, acceleration: ball.acceleration };
  }), ids)).toEqual([{ mass: 3, acceleration: 1.2 }, { mass: 3, acceleration: 1.2 }]);

  await expect.poll(() => page.evaluate(() => window.koulesGame.view.renderer.info.memory.textures)).toBe(textureBaseline);
});

test("level and game-over screens preserve the right state", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.rockets[0].mass += 0.8;
    engine.rockets[0].acceleration = 1.46;
    engine.balls.forEach((ball) => { ball.live = false; });
  });
  await expect(page.locator("#level-complete")).toBeVisible();
  await page.getByRole("button", { name: "Next sector" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.level)).toBe(2);
  expect(await page.evaluate(() => {
    const ship = window.koulesGame.gameEngine.rockets[0];
    return ship.mass - ship.baseMass;
  })).toBeCloseTo(0.8);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].acceleration)).toBe(1.46);
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.lives = 1;
    engine.rockets.forEach((rocket) => { rocket.live = false; });
  });
  await expect(page.locator("#game-over")).toBeVisible();
  await page.getByRole("button", { name: "Fly again" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toMatchObject({ score: 0, lives: 3, level: 1 });
});

test("Koule collisions can quietly change an existing ball in place", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const id = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.gameState = "paused";
    engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
    const ball = engine.createGameObject({ type: "ball_small", x: 320, y: 230 });
    engine.createGameObject({ type: "ball_small", x: 335, y: 230 });
    return ball.id;
  });
  await expect.poll(() => page.evaluate((id) => window.koulesGame.view.views.get(id)?.userData.body.children[0].material.color.getHex(), id)).toBe(0x7f9aae);
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    const rolls = [0.005, 0, 0.75];
    engine.random = () => {
      if (!rolls.length) throw new Error("An ongoing contact must not reroll");
      return rolls.shift();
    };
    engine.checkCollisions();
  });
  await expect.poll(() => page.evaluate((id) => window.koulesGame.view.views.get(id)?.userData.body.children[0].material.color.getHex(), id)).toBe(0x62ed96);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.balls.length)).toBe(2);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.score)).toBe(0);
  expect(await page.evaluate((id) => window.koulesGame.gameEngine.balls.find((ball) => ball.id === id).acceleration, id)).toBeCloseTo(1.33);
  await expect(page.locator("#notification")).toBeHidden();
  await page.screenshot({ path: "test-results/collision-color-change.png" });
  await page.evaluate((id) => {
    const engine = window.koulesGame.gameEngine;
    const ball = engine.balls.find((ball) => ball.id === id);
    engine.rockets[0].x = ball.x;
    engine.rockets[0].y = ball.y + 20;
    engine.checkCollisions();
  }, id);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].acceleration)).toBe(1.2);
  expect(await page.evaluate((id) => window.koulesGame.gameEngine.balls.find((ball) => ball.id === id).acceleration, id)).toBeCloseTo(1.33);
  await expect.poll(() => page.evaluate((id) => window.koulesGame.view.views.get(id)?.userData.body.children[0].material.color.getHex(), id)).toBe(0x62ed96);
  await page.evaluate((id) => {
    const engine = window.koulesGame.gameEngine;
    engine.destroyObject(engine.balls.find((ball) => ball.id === id), "wall");
  }, id);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].acceleration)).toBeCloseTo(1.33);
  await expect.poll(() => page.evaluate((id) => window.koulesGame.view.views.has(id), id)).toBe(false);
  await expect(page.locator("#notification")).toBeHidden();
});

test("Koules pass the empty space beside a ship and repel at its visible hull", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const ids = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.gameState = "paused";
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360 });
    const ball = engine.createGameObject({ type: "ball_small", x: 500, y: 360 });
    engine.checkCollisions();
    engine.notify();
    return { shipId: ship.id, ballId: ball.id };
  });
  expect(await page.evaluate(() => window.koulesGame.gameEngine.objects.map(({ vx, vy }) => ({ vx, vy })))).toEqual([{ vx: 0, vy: 0 }, { vx: 0, vy: 0 }]);
  await expect.poll(() => page.evaluate(({ ballId }) => window.koulesGame.view.views.get(ballId)?.position.x, ids)).toBe(500);
  await page.screenshot({ path: "test-results/ship-side-gap.png" });
  const contact = await page.evaluate(({ ballId }) => {
    const engine = window.koulesGame.gameEngine;
    const ball = engine.balls.find((ball) => ball.id === ballId);
    ball.x = 495;
    engine.checkCollisions();
    return { shipVx: engine.rockets[0].vx, ballVx: ball.vx, ballX: ball.x };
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
    return { x: game.gameEngine.rockets[0].x, geometries: game.view.renderer.info.memory.geometries };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator("canvas").evaluate((canvas) => canvas.width)).toBeGreaterThan(100);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].x)).toBe(before.x);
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
  await page.locator("#show-stories").uncheck();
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
  await page.locator("#show-stories").uncheck();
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
  const x = await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].x);
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(120);
  await page.keyboard.up("ArrowUp");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].x)).toBe(x);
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
  expect(await page.evaluate(() => window.koulesGame.inputManager.isKeyPressed("ArrowUp"))).toBe(false);
});

test("sector briefings freeze progress, auto-complete, and do not replay on restart", async ({ page }) => {
  await page.locator("#show-stories").check();
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "sector-1");
  await expect.poll(() => page.evaluate(() => Boolean(window.koulesGame.story.animation))).toBe(true);
  await page.evaluate(() => window.koulesGame.story.animation.finish());
  await expect(page.locator("#story-screen")).toBeHidden();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("running");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.score = 650;
    engine.lives = 4;
    engine.rockets[0].mass += 1.6;
    engine.rockets[0].acceleration = 1.46;
    engine.level = 6;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "sector-7");
  const before = await page.evaluate(() => window.koulesGame.gameEngine.snapshot());
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.snapshot())).toEqual(before);
  expect(before).toMatchObject({ score: 650, lives: 4, level: 7 });
  expect(before.pilots[0].mass - before.pilots[0].baseMass).toBeCloseTo(1.6);
  expect(before.pilots[0].acceleration).toBe(1.46);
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
  await page.getByRole("button", { name: "Replay opening transmission" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.koulesGame.story.animation))).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  expect(await page.evaluate(() => window.koulesGame.story.animation.playState)).toBe("paused");
  const time = await page.evaluate(() => window.koulesGame.story.animation.currentTime);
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

test("the opening sector has a small ordinary-ball crowd without early hazards", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  expect(await page.evaluate(() => window.koulesGame.gameEngine.balls.map((ball) => ball.type))).toEqual(Array(4).fill("ball_small"));
  expect(await page.evaluate(() => window.koulesGame.gameEngine.holes.length)).toBe(0);
  await expect(page.locator("#pressure-status")).toHaveText("NO REINFORCEMENTS");
  await page.keyboard.press("Escape");
  await page.locator("#player-count").selectOption("2");
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect(page.locator("#balls-left")).toHaveText("5");
});

test("crew starts randomize while leaving a clear area even in a crowded late sector", async ({ page }) => {
  await page.locator("#player-count").selectOption("5");
  await page.getByRole("button", { name: "Launch mission" }).click();
  const starts = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.rocketMasses.fill(10.4);
    engine.level = 99;
    engine.initLevel();
    const starts = [];
    for (let i = 0; i < 3; i++) {
      if (i) engine.restartLevel();
      engine.pause();
      starts.push({
        positions: engine.rockets.map(({ x, y }) => ({ x, y })),
        closestWall: Math.min(...engine.rockets.map((ship) => Math.min(ship.x, 960 - ship.x, ship.y, 720 - ship.y))),
        closestEnemy: Math.min(...engine.rockets.flatMap((ship) => [...engine.balls, ...engine.holes].map((enemy) => engine.distance(ship, enemy) - enemy.radius))),
        objects: engine.objects.length,
      });
    }
    return starts;
  });
  for (const start of starts) {
    expect(start.closestWall).toBeGreaterThan(167);
    expect(start.closestEnemy).toBeGreaterThan(167);
    expect(start.objects).toBe(30);
  }
  expect(starts[0].positions).not.toEqual(starts[1].positions);
  expect(starts[1].positions).not.toEqual(starts[2].positions);
  await expect.poll(() => page.evaluate(() => window.koulesGame.view.views.size)).toBe(30);
  await page.screenshot({ path: "test-results/randomized-crew-start.png" });
});

test("reinforcement warnings render before arrival and are removed afterward", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 7;
    engine.clearGame();
    engine.createGameObject({ type: "rocket", playerId: 0, x: 150, y: 360 });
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

test("a crew gets the heavy-ball transmission at sector 12 without early starting heavies", async ({ page }) => {
  await page.locator("#player-count").selectOption("2");
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.keyboard.press("Escape");
  await page.locator("#show-stories").check();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.level = 11;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  await expect(page.locator("#story-screen")).toHaveAttribute("data-story", "sector-12");
  await expect(page.locator("#story-title")).toHaveText("Heavy company.");
  expect(await page.evaluate(() => window.koulesGame.gameEngine.balls.every((ball) => ball.type === "ball_small"))).toBe(true);
  await page.locator("#story-skip").click();
  await expect(page.locator("#pressure-status")).toContainText("REINFORCEMENTS IN");
});

test("a strong pilot starts an unlocked sector with hazards and an earlier countdown", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.rockets[0].mass += 3.2; // Four earned M pickups, excluding starting assistance.
    engine.rockets[0].acceleration += 0.52; // Four A pickups.
    engine.level = 13;
    engine.gameState = "levelComplete";
    engine.emit("levelComplete", engine.snapshot());
  });
  await page.getByRole("button", { name: "Next sector" }).click();
  const state = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.pause();
    return {
      tier: engine.sectorPlan.pressureTier,
      holes: engine.holes.length,
      heavies: engine.balls.filter((ball) => ball.type === "ball_large").length,
      grace: engine.sectorPlan.graceSeconds,
      pressure: engine.pressureStatus(),
      holeId: engine.holes[0].id,
      heavyId: engine.balls.find((ball) => ball.type === "ball_large").id,
    };
  });
  expect(state).toMatchObject({ tier: 2, holes: 1, heavies: 1, grace: 2.28 });
  await expect(page.locator("#pressure-status")).toHaveText(state.pressure.reinforcementsActive ?
    "REINFORCEMENTS ACTIVE · WATCH THE ARRIVAL RINGS" : `REINFORCEMENTS IN ${state.pressure.reinforcementSeconds}s`);
  await expect.poll(() => page.evaluate(({ holeId, heavyId }) => {
    const views = window.koulesGame.view.views;
    return views.has(holeId) && views.has(heavyId);
  }, state)).toBe(true);
  await page.screenshot({ path: "test-results/upgraded-sector.png" });
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.balls.filter((ball) => ball.type === "ball_small").forEach((ball) => { ball.live = false; });
    engine.checkGameState();
  });
  expect(await page.evaluate(() => window.koulesGame.gameEngine.gameState)).toBe("paused");
  await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.balls.forEach((ball) => { ball.live = false; });
    engine.checkGameState();
  });
  await expect(page.locator("#level-complete")).toBeVisible();
});

test("losing a life replaces the ship and leaves the last Koule and warning ring intact", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const ids = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.pause();
    engine.random = () => 0.999;
    engine.balls.slice(1).forEach((ball) => engine.destroyObject(ball, "wall"));
    const ball = engine.balls[0];
    engine.changeKouleColor(ball, "A");
    Object.assign(ball, { x: 620, y: 360, vx: -120, vy: 45 });
    const hole = engine.createGameObject({ type: "hole", x: 100, y: 100, mass: 180 });
    engine.pendingSpawns.push({ id: 987, type: "hole", x: 820, y: 600, remaining: 0.75 });
    engine.sectorElapsed = 8;
    engine.sectorTicks = 200;
    engine.notify();
    return { ball: ball.id, hole: hole.id, ship: engine.rockets[0].id };
  });
  await expect.poll(() => page.evaluate(({ ball, hole, ship }) => [ball, hole, ship].every((id) => window.koulesGame.view.views.has(id)), ids)).toBe(true);
  const state = await page.evaluate(({ ball, hole, ship }) => {
    const { gameEngine: engine, view } = window.koulesGame;
    const ballView = view.views.get(ball);
    const holeView = view.views.get(hole);
    const warningView = view.spawnViews.get(987);
    engine.destroyObject(engine.rockets[0], "wall");
    engine.checkGameState();
    view.sync(engine, 0, false);
    return {
      sameBallView: view.views.get(ball) === ballView,
      sameHoleView: view.views.get(hole) === holeView,
      sameWarningView: view.spawnViews.get(987) === warningView,
      oldShipRemoved: !view.views.has(ship),
      newShipVisible: view.views.has(engine.rockets[0].id),
      balls: engine.balls.filter((obj) => obj.live).map(({ id, x, y, vx, vy, upgrade, acceleration }) => ({ id, x, y, vx, vy, upgrade, acceleration })),
      holeMass: engine.holes[0].mass,
      elapsed: engine.sectorElapsed, ticks: engine.sectorTicks,
      warningTime: engine.pendingSpawns[0].remaining,
      lives: engine.lives,
    };
  }, ids);
  expect(state).toMatchObject({ sameBallView: true, sameHoleView: true, sameWarningView: true,
    oldShipRemoved: true, newShipVisible: true, holeMass: 180, elapsed: 8, ticks: 200, warningTime: 0.75, lives: 2 });
  expect(state.balls).toEqual([{ id: ids.ball, x: 620, y: 360, vx: -120, vy: 45, upgrade: "A", acceleration: 1.33 }]);
  await expect(page.locator("#balls-left")).toHaveText("1");
  await expect(page.locator("#lives")).toHaveText("2");
});

test("lone traitors pursue distant players and keep their attack frozen while paused", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const result = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    const samples = [];
    for (const upgrade of ["M", "A"]) {
      engine.clearGame();
      engine.gameState = "paused";
      const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
      const traitor = engine.createGameObject({ type: "ball_small", upgrade, x: 480, y: 360 });
      for (let step = 0; step < 120; step++) engine.updatePhysics(1 / 120);
      const frozen = { x: traitor.x, y: traitor.y, vx: traitor.vx, vy: traitor.vy };
      engine.update(2);
      samples.push({ id: traitor.id, x: traitor.x, y: traitor.y, live: traitor.live,
        attacksPlayer: traitor.targetId === ship.id, vx: traitor.vx, vy: traitor.vy,
        frozen: Object.entries(frozen).every(([key, value]) => traitor[key] === value),
        playerMass: ship.mass, playerAcceleration: ship.acceleration, score: engine.score });
    }
    engine.notify();
    return samples;
  });
  for (const sample of result) {
    expect(sample).toMatchObject({ live: true, attacksPlayer: true, frozen: true, playerMass: 4, playerAcceleration: 1.2, score: 0 });
    expect(sample.x).toBeLessThan(450);
    expect(sample.y).toBeLessThan(330);
    expect(sample.vx).toBeLessThan(0);
    expect(sample.vy).toBeLessThan(0);
  }
  const last = result.at(-1);
  await expect.poll(() => page.evaluate(({ id }) => window.koulesGame.view.views.get(id)?.position.x, last)).toBe(last.x);
  await expect(page.locator("#balls-left")).toHaveText("1");
});

test("both factions attack nearby players and switch to opposing Koules using the same rules", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const results = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    const samples = [];
    for (const upgrade of [null, "M", "A"]) {
      engine.clearGame();
      engine.gameState = "paused";
      const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 350, y: 360 });
      const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 400, y: 360 });
      const opponent = engine.createGameObject({ type: "ball_small", upgrade: upgrade ? null : "M", x: 650, y: 360 });
      engine.updatePhysics(1 / 25);
      const playerAttack = { target: hunter.targetId, vx: hunter.vx };
      ship.x = 900;
      hunter.vx = hunter.vy = 0;
      engine.updatePhysics(1 / 25);
      samples.push({ id: hunter.id, x: hunter.x, shipId: ship.id, opponentId: opponent.id,
        playerAttack, kouleAttack: { target: hunter.targetId, vx: hunter.vx }, score: engine.score });
    }
    engine.notify();
    return samples;
  });
  for (const sample of results) {
    expect(sample.playerAttack.target).toBe(sample.shipId);
    expect(sample.playerAttack.vx).toBeLessThan(0);
    expect(sample.kouleAttack.target).toBe(sample.opponentId);
    expect(sample.kouleAttack.vx).toBeGreaterThan(0);
    expect(sample.score).toBe(0);
  }
  const last = results.at(-1);
  await expect.poll(() => page.evaluate(({ id }) => window.koulesGame.view.views.get(id)?.position.x, last)).toBe(last.x);
  await expect(page.locator("#balls-left")).toHaveText("2");
});

test("Koules weigh players and traitors while bonuses transfer only on destruction", async ({ page }) => {
  await page.getByRole("button", { name: "Launch mission" }).click();
  const ids = await page.evaluate(() => {
    const engine = window.koulesGame.gameEngine;
    engine.clearGame();
    engine.gameState = "paused";
    engine.createGameObject({ type: "rocket", playerId: 0, x: 550, y: 360 });
    const hunter = engine.createGameObject({ type: "ball_small", x: 400, y: 360 });
    const traitor = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 650, y: 360 });
    engine.updatePhysics(1 / 25);
    engine.notify();
    return { hunterId: hunter.id, traitorId: traitor.id, hunterVx: hunter.vx, traitorVx: traitor.vx,
      hunterTarget: hunter.targetId, traitorTarget: traitor.targetId, shipId: engine.rockets[0].id };
  });
  expect(ids.hunterVx).toBeGreaterThan(0);
  expect(ids.hunterTarget).toBe(ids.shipId); // The nearby player beats the more distant traitor.
  expect(ids.traitorVx).toBeLessThan(0);
  expect(ids.traitorTarget).toBe(ids.shipId);
  await expect.poll(() => page.evaluate(({ traitorId }) => window.koulesGame.view.views.get(traitorId)?.userData.body.children[0].material.color.getHex(), ids)).toBe(0x54b6ff);
  await page.evaluate(({ hunterId, traitorId }) => {
    const engine = window.koulesGame.gameEngine;
    const hunter = engine.balls.find((ball) => ball.id === hunterId);
    const traitor = engine.balls.find((ball) => ball.id === traitorId);
    hunter.x = traitor.x - 15;
    hunter.y = traitor.y;
    engine.random = () => { throw new Error("Theft must not roll for another bonus"); };
    engine.checkCollisions();
  }, ids);
  await expect.poll(() => page.evaluate(({ hunterId, traitorId }) => [hunterId, traitorId].map((id) => window.koulesGame.view.views.get(id)?.userData.body.children[0].material.color.getHex()), ids)).toEqual([0x7f9aae, 0x54b6ff]);
  const state = await page.evaluate(({ hunterId, traitorId }) => {
    const engine = window.koulesGame.gameEngine;
    return {
      masses: [hunterId, traitorId].map((id) => engine.balls.find((ball) => ball.id === id).mass),
      playerMass: engine.rockets[0].mass,
      score: engine.score,
    };
  }, ids);
  expect(state.masses[0]).toBe(3);
  expect(state.masses[1]).toBeCloseTo(3.8);
  expect(state.playerMass).toBe(4);
  expect(state.score).toBe(0);
  await expect(page.locator("#notification")).toBeHidden();
  await expect(page.locator("#pilot-upgrades, .upgrade-legend")).toHaveCount(0);
  await page.evaluate(({ traitorId }) => {
    const engine = window.koulesGame.gameEngine;
    engine.destroyObject(engine.balls.find((ball) => ball.id === traitorId), "wall");
  }, ids);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].mass)).toBe(4);
  await expect.poll(() => page.evaluate(({ hunterId, traitorId }) => {
    const { gameEngine: engine, view } = window.koulesGame;
    return {
      hunterColor: view.views.get(hunterId)?.userData.body.children[0].material.color.getHex(),
      hunterMass: engine.balls.find((ball) => ball.id === hunterId).mass,
      traitorRemoved: !view.views.has(traitorId),
    };
  }, ids)).toEqual({ hunterColor: 0x54b6ff, hunterMass: 3.8, traitorRemoved: true });
  await expect(page.locator("#score")).toHaveText("000005");
  await page.evaluate(({ hunterId }) => {
    const engine = window.koulesGame.gameEngine;
    const hunter = engine.balls.find((ball) => ball.id === hunterId);
    const ship = engine.rockets[0];
    hunter.x = ship.x + 12;
    hunter.y = ship.y;
    engine.handleCollision(ship, hunter);
    if (ship.mass !== 4 || hunter.upgrade !== "M") throw new Error("Ship contact must not pay a live carrier");
    engine.destroyObject(hunter, "wall");
  }, ids);
  expect(await page.evaluate(() => window.koulesGame.gameEngine.rockets[0].mass)).toBeCloseTo(4.8);
  await expect(page.locator("#score")).toHaveText("000020");
  await expect(page.locator("#notification")).toBeHidden();
});
