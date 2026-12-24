import test from "node:test";
import assert from "node:assert/strict";
import { WORLD, GRID_SPACING, fitWorld, isArena, resizeWorld } from "../src/game/world.js";
import { GameEngine } from "../src/game/GameEngine.js";
import { FINAL_SECTOR } from "../src/game/progression.js";

const ORIGINAL = { width: 960, height: 720 };
const SPACES = [[376, 482], [376, 660], [640, 326], [306, 272], [364, 256], [1010, 518], [754, 900]];

test("without a touch screen the arena keeps the original's shape", () => {
  assert.deepEqual(fitWorld({ width: 0, height: 0 }), ORIGINAL);
});

test("a fitted arena follows the screen's shape in whole grid cells and keeps most of its area", () => {
  for (const [width, height] of SPACES) {
    const world = fitWorld({ width, height });
    assert.equal(world.width % GRID_SPACING + world.height % GRID_SPACING, 0);
    const share = world.width * world.height / (960 * 720);
    assert.ok(share > 0.63 && share < 1.07, `${width}x${height}: ${share}`);
    const aspect = Math.min(16 / 9, Math.max(0.6, width / height));
    assert.ok(Math.abs(world.width / world.height / aspect - 1) < 0.09, `${width}x${height}`);
    const scale = ({ width: w, height: h }) => Math.min(width / w, height / h);
    assert.ok(scale(world) >= scale(ORIGINAL), "never smaller than the original arena would be");
  }
});

test("every sector can be set up, with everything inside the walls, in every fitted arena", () => {
  try {
    for (const [width, height] of SPACES) {
      resizeWorld(fitWorld({ width, height }));
      const engine = new GameEngine({ resetKeys() {}, getControls: () => ({}) }, null);
      for (const sector of [1, 14, 50, 99, FINAL_SECTOR]) {
        engine.startGame({ sector });
        for (const obj of engine.objects) {
          assert.ok(obj.x > obj.radius && obj.x < WORLD.width - obj.radius);
          assert.ok(obj.y > obj.radius && obj.y < WORLD.height - obj.radius);
        }
        engine.update(1);
        assert.ok(engine.ship.live);
      }
    }
  } finally {
    resizeWorld(ORIGINAL);
  }
});

test("an arena from another player must be a size a screen could give", () => {
  for (const [width, height] of [[0, 0], ...SPACES]) assert.ok(isArena(fitWorld({ width, height })));
  for (const size of [undefined, null, {}, { width: 960 }, { width: 961, height: 720 }, { width: 96000, height: 720 }, { width: "960", height: 720 }]) {
    assert.ok(!isArena(size), JSON.stringify(size));
  }
});
