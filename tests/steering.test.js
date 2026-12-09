import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, WORLD, PHYSICS_STEP } from "../src/game/GameEngine.js";
import { selectKouleTarget, getKouleSteering } from "../src/game/steering.js";

function arena() {
  return new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, null, () => 0.9);
}

test("ordinary and letter Koules target the nearest living ship and never another Koule", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of [null, "M", "A"]) {
      const engine = arena();
      const hunter = engine.createGameObject({ type, upgrade, x: 400, y: 360 });
      engine.createGameObject({ type: "ball_small", upgrade: upgrade ? null : "A", x: 390, y: 360 });
      const dead = engine.createGameObject({ type: "rocket", x: 395, y: 360, live: false });
      const far = engine.createGameObject({ type: "rocket", x: 100, y: 360 });
      const near = engine.createGameObject({ type: "rocket", x: 650, y: 360 });
      assert.equal(selectKouleTarget(hunter, engine.rockets), near);
      far.x = 200;
      assert.equal(selectKouleTarget(hunter, engine.rockets), far);
      far.live = false;
      assert.equal(selectKouleTarget(hunter, engine.rockets), near);
      near.live = false;
      assert.equal(selectKouleTarget(hunter, engine.rockets), null);
      assert.equal(dead.live, false);
    }
  }
});

test("Koules switch to a closer ship immediately, as in the original", () => {
  const engine = arena();
  const hunter = engine.createGameObject({ type: "ball_small", x: 400, y: 360 });
  const first = engine.createGameObject({ type: "rocket", x: 200, y: 360 });
  const second = engine.createGameObject({ type: "rocket", x: 610, y: 360 });
  assert.equal(selectKouleTarget(hunter, engine.rockets), first);
  second.x = 599;
  assert.equal(selectKouleTarget(hunter, engine.rockets), second);
  first.x = 202;
  assert.equal(selectKouleTarget(hunter, engine.rockets), first);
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
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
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
