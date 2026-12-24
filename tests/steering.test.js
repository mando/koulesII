import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, WORLD, PHYSICS_STEP } from "../src/game/GameEngine.js";
import { selectKouleTarget, getKouleSteering } from "../src/game/steering.js";

function arena() {
  return new GameEngine({ resetKeys() {}, getControls() { return {}; } }, null, () => 0.9);
}

test("ordinary and letter Koules target the living, unshielded ship and never another Koule", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of [null, "M", "A"]) {
      const engine = arena();
      const hunter = engine.createGameObject({ type, upgrade, x: 400, y: 360 });
      engine.createGameObject({ type: "ball_small", upgrade: upgrade ? null : "A", x: 390, y: 360 });
      const ship = engine.createGameObject({ type: "rocket", x: 650, y: 360 });
      assert.equal(selectKouleTarget({ x: 0, y: 0 }, [ship]), ship);
      engine.updatePhysics(1 / 25);
      assert.ok(hunter.vx > 0, "heads for the ship, not the nearer Koule");
      ship.shield = 1;
      assert.equal(selectKouleTarget({ x: 0, y: 0 }, [ship]), null);
      ship.shield = 0;
      ship.live = false;
      assert.equal(selectKouleTarget({ x: 0, y: 0 }, [ship]), null);
      assert.equal(selectKouleTarget({ x: 0, y: 0 }, [null]), null);
    }
  }
});

test("Koules turn toward the ship's new position at once, as in the original", () => {
  const engine = arena();
  const hunter = engine.createGameObject({ type: "ball_small", x: 400, y: 360 });
  const ship = engine.createGameObject({ type: "rocket", x: 200, y: 360 });
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx < 0);
  hunter.vx = hunter.vy = 0;
  ship.x = 610;
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx > 0);
});

test("letter balls chase ships with the same full thrust as ordinary Koules", () => {
  for (const type of ["ball_small", "ball_large"]) {
    const results = [];
    for (const upgrade of [null, "M", "A"]) {
      const engine = arena();
      const hunter = engine.createGameObject({ type, upgrade, x: 400, y: 360 });
      engine.createGameObject({ type: "rocket", x: 650, y: 360 });
      engine.updatePhysics(1 / 25);
      assert.ok(hunter.vx > 35);
      results.push(Math.hypot(hunter.vx, hunter.vy));
    }
    results.forEach((speed) => assert.ok(Math.abs(speed - results[0]) < 1e-9));
  }
});

test("steering pursues directly with no special player or wall avoidance", () => {
  const engine = arena();
  const ship = engine.createGameObject({ type: "rocket", x: 0, y: 360, vx: 1000 });
  for (const upgrade of [null, "M", "A"]) {
    const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 28, y: 360, vx: -180 });
    assert.deepEqual(getKouleSteering(hunter, ship), { x: -1, y: 0 });
    assert.deepEqual(getKouleSteering(hunter, hunter), { x: 0, y: 0 });
    assert.deepEqual(getKouleSteering(hunter, null), { x: 0, y: 0 });
  }
});

test("Koules fall back to the center when no living ship remains, ignoring other Koules", () => {
  for (const upgrade of [null, "M", "A"]) {
    const engine = arena();
    const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 200, y: WORLD.height / 2 });
    engine.createGameObject({ type: "ball_large", upgrade: upgrade ? null : "A", x: 100, y: WORLD.height / 2 });
    engine.createGameObject({ type: "rocket", x: 190, y: WORLD.height / 2, live: false });
    engine.updatePhysics(1 / 25);
    assert.ok(hunter.vx > 35);
    assert.equal(hunter.vy, 0);
  }
});

test("pause freezes a letter ball's pursuit and resume continues toward the same ship", () => {
  const engine = arena();
  engine.gameState = "running";
  const ship = engine.createGameObject({ type: "rocket", x: 100, y: 100 });
  const letter = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 480, y: 360 });
  engine.update(0.5);
  const before = engine.distance(letter, ship);
  engine.pause();
  const frozen = structuredClone(letter);
  engine.update(3);
  assert.deepEqual(letter, frozen);
  engine.resume();
  engine.update(PHYSICS_STEP);
  assert.ok(engine.distance(letter, frozen) > 0);
  assert.ok(engine.distance(letter, ship) < before);
});
