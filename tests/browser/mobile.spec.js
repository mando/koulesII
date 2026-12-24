import { test, expect } from "@playwright/test";
import { showStories } from "./menu.js";

const SCREENS = {
  portrait: { width: 390, height: 664 },
  landscape: { width: 844, height: 340 },
  "small portrait": { width: 320, height: 454 },
  "small landscape": { width: 568, height: 270 },
};

test.use({ isMobile: true, hasTouch: true, viewport: SCREENS.portrait });

async function openMenu(page) {
  await page.goto("/");
  await page.locator("#story-skip").tap();
  await expect(page.locator("#main-menu")).toBeVisible();
  await showStories(page, false);
}

/** Sends pointer events the way fingers do, in any browser engine. */
const finger = (page, type, id, x, y) => page.evaluate(([type, id, x, y]) => {
  const target = document.elementFromPoint(x, y);
  target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
}, [type, id, x, y]);

const controls = (page) => page.evaluate(() => ({ ...window.koulesGame.inputManager.getControls() }));

test("dragging flies the ship, a second finger or the button brakes, and pausing lets go", async ({ page }) => {
  await openMenu(page);
  await page.locator("#start-game").tap();
  await expect(page.locator("#touch-stick")).toBeHidden();
  await finger(page, "pointerdown", 1, 80, 520);
  expect((await controls(page)).heading).toBe(null);
  await finger(page, "pointermove", 1, 110, 505);
  await expect(page.locator("#touch-stick")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.koulesGame.gameEngine.ship.rotation)).toBeCloseTo(Math.atan2(30, 15), 4);
  // Beyond the rim the stick follows, so a short drag back reverses the ship.
  await finger(page, "pointermove", 1, 300, 520);
  await finger(page, "pointermove", 1, 230, 520);
  expect((await controls(page)).heading).toBeLessThan(0);

  await finger(page, "pointerdown", 2, 200, 200);
  expect(await controls(page)).toMatchObject({ brake: true });
  expect((await controls(page)).heading).not.toBe(null);
  await finger(page, "pointerup", 2, 200, 200);
  expect((await controls(page)).brake).toBe(false);
  await finger(page, "pointerup", 1, 230, 520);
  expect(await controls(page)).toMatchObject({ heading: null, brake: false });
  await expect(page.locator("#touch-stick")).toBeHidden();

  const brake = await page.locator("#touch-brake").boundingBox();
  await finger(page, "pointerdown", 3, brake.x + 30, brake.y + 30);
  expect(await controls(page)).toMatchObject({ heading: null, brake: true });
  await finger(page, "pointerup", 3, brake.x + 30, brake.y + 30);

  await finger(page, "pointerdown", 4, 80, 520);
  await finger(page, "pointermove", 4, 80, 480);
  await page.locator("#pause-game").tap();
  await expect(page.locator("#resume-game")).toBeVisible();
  await expect(page.locator("#touch-stick")).toBeHidden();
  expect(await controls(page)).toMatchObject({ heading: null, brake: false });
  await finger(page, "pointermove", 4, 80, 440);
  expect((await controls(page)).heading).toBe(null);

  // A slow machine may have let the ship drift into a wall by now.
  const ships = Number(await page.locator("#ships").textContent());
  await page.locator("#restart-sector").tap();
  await expect(page.locator("#ships")).toHaveText(String(ships - 1));
  await expect(page.locator("#main-menu")).toBeHidden();
});

for (const [name, viewport] of Object.entries(SCREENS)) {
  test(`nothing is cut off or covered on a ${name} phone`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("koulesII.progress", JSON.stringify({ maxSector: 100, lastSector: 42 })));
    await openMenu(page);
    const outside = (selector) => page.locator(selector).evaluateAll((nodes) => nodes.filter((node) => {
      const box = node.getBoundingClientRect();
      return box.width && (box.left < 0 || box.right > innerWidth + 0.5);
    }).map((node) => node.id || node.textContent.trim()));
    expect(await outside(".masthead *, #main-menu *")).toEqual([]);
    // Launching never takes scrolling.
    const launch = await page.locator("#start-game").boundingBox();
    expect(launch.y + launch.height).toBeLessThanOrEqual(viewport.height);
    await page.locator("#show-settings").tap();
    expect(await outside("#settings-menu *")).toEqual([]);
    await page.getByRole("button", { name: "Done" }).tap();
    await page.locator("#start-game").tap();
    await expect(page.locator("#pause-game")).toBeVisible();
    const boxes = {};
    for (const id of ["game-container", "ui-overlay", "pause-game", "touch-brake"]) boxes[id] = await page.locator(`#${id}`).boundingBox();
    for (const box of Object.values(boxes)) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }
    const arena = boxes["game-container"];
    // The arena takes the screen's shape, undistorted, so objects stay readable.
    const { left, right, top, bottom } = await page.evaluate(() => window.koulesGame.view.camera);
    expect(arena.width / arena.height).toBeCloseTo((right - left) / (top - bottom), 1);
    if (!name.startsWith("small")) expect(arena.width / (right - left)).toBeGreaterThan(0.54);
    for (const id of ["ui-overlay", "pause-game", "touch-brake"]) {
      const box = boxes[id];
      const apart = box.x >= arena.x + arena.width || box.x + box.width <= arena.x ||
        box.y >= arena.y + arena.height || box.y + box.height <= arena.y;
      expect(apart, `${id} is clear of the arena`).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  });
}

test("turning the phone keeps the arena until the next sector start", async ({ page }) => {
  await openMenu(page);
  await page.locator("#start-game").tap();
  const arena = () => page.evaluate(() => {
    const { right, top } = window.koulesGame.view.camera;
    const { width, height } = document.getElementById("game-container").getBoundingClientRect();
    return { world: right / top, shown: width / height };
  });
  const upright = await arena();
  expect(upright.world).toBeLessThan(1);
  await page.setViewportSize(SCREENS.landscape);
  await expect.poll(async () => (await arena()).shown).toBeCloseTo(upright.world, 1);
  expect((await arena()).world).toBe(upright.world);
  await page.evaluate(() => window.koulesGame.gameEngine.restartLevel());
  const sideways = await arena();
  expect(sideways.world).toBeGreaterThan(1.5);
  expect(sideways.shown).toBeCloseTo(sideways.world, 1);
});

test("coming back from another app brings sound and music back at the first tap", async ({ page }) => {
  await page.goto("/");
  await page.locator("#story-skip").tap();
  const audio = (run) => page.evaluate(run);
  const look = (hidden) => page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  const heard = () => audio(async () => {
    const { audioContext: ctx, master } = window.koulesGame.audioManager;
    const analyser = ctx.createAnalyser();
    master.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      analyser.getFloatTimeDomainData(samples);
      peak = Math.max(peak, ...samples.map(Math.abs));
    }
    return peak;
  });
  await expect.poll(heard).toBeGreaterThan(0.01);

  await look(true);
  await look(false);
  // The old audio says it is running, but the phone no longer plays it.
  await audio(() => {
    const manager = window.koulesGame.audioManager;
    window.stuck = manager.audioContext;
    manager.master.disconnect();
  });
  await page.locator("#show-settings").tap();
  expect(await audio(() => window.koulesGame.audioManager.audioContext !== window.stuck)).toBe(true);
  await expect.poll(() => audio(() => window.stuck.state)).toBe("closed");
  await expect.poll(heard).toBeGreaterThan(0.01);
  expect(await audio(() => window.koulesGame.audioManager.playSound("bump", { x: 400, strength: 1, other: "ball_small" }))).toBe(true);

  // Later taps leave working audio alone, and music that was off stays off.
  await audio(() => { window.fresh = window.koulesGame.audioManager.audioContext; });
  await page.locator("#toggle-music").tap();
  expect(await audio(() => window.koulesGame.audioManager.audioContext === window.fresh)).toBe(true);
  await look(true);
  await look(false);
  await page.locator("#settings-menu .back-to-menu").tap();
  expect(await audio(() => window.koulesGame.audioManager.audioContext !== window.fresh)).toBe(true);
  await page.waitForTimeout(300);
  expect(await audio(() => window.koulesGame.audioManager.music.song)).toBe(null);
});

test("new audio that starts out interrupted is kept, and a call's interruption is not", async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    window.made = 0;
    window.interrupt = (ctx) => {
      Object.defineProperty(ctx, "state", { value: "interrupted", configurable: true });
      ctx.onstatechange?.();
      delete ctx.state;
    };
    window.AudioContext = class extends Real {
      constructor(...options) {
        super(...options);
        window.made++;
        setTimeout(() => window.interrupt(this));
      }
    };
  });
  await openMenu(page);
  await page.locator("#start-game").tap();
  for (let i = 0; i < 3; i++) {
    await finger(page, "pointerdown", 1, 200, 300);
    await finger(page, "pointerup", 1, 200, 300);
  }
  const state = () => page.evaluate(() => window.koulesGame.audioManager.audioContext.state);
  await expect.poll(state).toBe("running");
  expect(await page.evaluate(() => window.made)).toBe(1);
  await page.evaluate(() => {
    const ctx = window.koulesGame.audioManager.audioContext;
    ctx.onstatechange();
    window.interrupt(ctx);
  });
  await page.locator("#pause-game").tap();
  expect(await page.evaluate(() => window.made)).toBe(2);
  await expect.poll(state).toBe("running");
});
