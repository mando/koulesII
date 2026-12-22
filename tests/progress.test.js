import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine } from "../src/game/GameEngine.js";
import { getSectorPlan, getStartingShipMass } from "../src/game/progression.js";
import { PROGRESS_KEY, readProgress, recordSector, writeProgress } from "../src/game/progress.js";

function memoryStorage(initial) {
  const items = new Map(initial === undefined ? [] : [[PROGRESS_KEY, initial]]);
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
  };
}

const refusing = {
  getItem() { throw new Error("SecurityError"); },
  setItem() { throw new Error("QuotaExceededError"); },
};

test("a missing, damaged, or refused save starts from sector 1", () => {
  const fresh = { maxSector: 1, lastSector: 1 };
  assert.deepEqual(readProgress(null), fresh);
  assert.deepEqual(readProgress(memoryStorage()), fresh);
  assert.deepEqual(readProgress(refusing), fresh);
  for (const damaged of ["{", "null", "7", "[]", '"sector"', '{"maxSector":"12","lastSector":3}']) {
    assert.deepEqual(readProgress(memoryStorage(damaged)), fresh, damaged);
  }
});

test("saved sectors outside 1–100, or a last sector past the furthest, are not trusted", () => {
  const read = (saved) => readProgress(memoryStorage(JSON.stringify(saved)));
  assert.deepEqual(read({ maxSector: 37, lastSector: 12 }), { maxSector: 37, lastSector: 12 });
  assert.deepEqual(read({ maxSector: 100, lastSector: 100 }), { maxSector: 100, lastSector: 100 });
  assert.deepEqual(read({ maxSector: 101, lastSector: 12 }), { maxSector: 1, lastSector: 1 });
  assert.deepEqual(read({ maxSector: 0, lastSector: 0 }), { maxSector: 1, lastSector: 1 });
  assert.deepEqual(read({ maxSector: 12.5, lastSector: 3 }), { maxSector: 1, lastSector: 1 });
  // As in the original, an impossible last sector falls back to the first.
  assert.deepEqual(read({ maxSector: 12, lastSector: 30 }), { maxSector: 12, lastSector: 1 });
  assert.deepEqual(read({ maxSector: 12, lastSector: -4 }), { maxSector: 12, lastSector: 1 });
});

test("reaching a sector makes it the next start and extends the furthest only forward", () => {
  let progress = { maxSector: 1, lastSector: 1 };
  progress = recordSector(progress, 2);
  assert.deepEqual(progress, { maxSector: 2, lastSector: 2 });
  progress = recordSector(progress, 40);
  assert.deepEqual(progress, { maxSector: 40, lastSector: 40 });
  progress = recordSector(progress, 7);
  assert.deepEqual(progress, { maxSector: 40, lastSector: 7 });
  for (const invalid of [0, 101, 3.5, "9", undefined]) {
    assert.equal(recordSector(progress, invalid), progress, String(invalid));
  }
});

test("progress round-trips through storage, and a refused write is reported, not thrown", () => {
  const storage = memoryStorage();
  assert.equal(writeProgress(storage, { maxSector: 64, lastSector: 52 }), true);
  assert.deepEqual(JSON.parse(storage.items.get(PROGRESS_KEY)), { maxSector: 64, lastSector: 52 });
  assert.deepEqual(readProgress(storage), { maxSector: 64, lastSector: 52 });
  assert.equal(writeProgress(refusing, { maxSector: 2, lastSector: 2 }), false);
  assert.equal(writeProgress(null, { maxSector: 2, lastSector: 2 }), false);
});

test("a mission can start at any sector, with that sector's plan, a zero score, and five ships", () => {
  const input = { resetKeys() {}, getControls() { return {}; } };
  const engine = new GameEngine(input, null, () => 0.5);
  engine.score = 900;
  engine.startGame({ sector: 37 });
  assert.equal(engine.level, 37);
  assert.deepEqual(engine.sectorPlan, getSectorPlan(37));
  assert.equal(engine.score, 0);
  assert.equal(engine.ships, 5);
  assert.equal(engine.ship.mass, getStartingShipMass(37));
  assert.equal(engine.balls.length, getSectorPlan(37).initialSmall + getSectorPlan(37).initialHeavy);
  engine.startGame({ sector: 100 });
  assert.ok(engine.objects.some((obj) => obj.type === "apple"));
  for (const [sector, expected] of [[undefined, 1], [0, 1], [250, 100], [12.5, 1], ["40", 1]]) {
    engine.startGame({ sector });
    assert.equal(engine.level, expected, String(sector));
  }
});
