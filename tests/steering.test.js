import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, WORLD, PHYSICS_STEP } from "../src/game/GameEngine.js";
import { selectKouleTarget, getKouleSteering } from "../src/game/steering.js";

function arena() {
  return new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, null, () => 0.9);
}

test("both factions weigh players and opposing Koules identically, ignoring allies and dead targets", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of [null, "M", "A"]) {
      const engine = arena();
      const hunter = engine.createGameObject({ type, upgrade, x: 400, y: 360 });
      engine.createGameObject({ type: "ball_small", upgrade: upgrade ? "A" : null, x: 390, y: 360 });
      engine.createGameObject({ type: "rocket", x: 395, y: 360, live: false });
      const ship = engine.createGameObject({ type: "rocket", x: 200, y: 360 });
      const opponent = engine.createGameObject({ type: "ball_large", upgrade: upgrade ? null : "M", x: 600, y: 360 });
      assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), opponent);
      ship.x = 350;
      assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), ship);
      opponent.x = 430;
      assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), opponent);
    }
  }
});

test("both factions keep a target until another scores 20% better and immediately replace dead targets", () => {
  for (const upgrade of [null, "M", "A"]) {
    const engine = arena();
    const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 400, y: 360 });
    const first = engine.createGameObject({ type: "rocket", x: 200, y: 360 });
    const second = engine.createGameObject({ type: "rocket", x: 610, y: 360 });
    assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), first);
    for (const x of [595, 590, 580, 560]) {
      second.x = x;
      assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), first);
    }
    second.x = 550;
    assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), second);
    first.x = 220;
    assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), second);
    second.live = false;
    assert.equal(selectKouleTarget(hunter, engine.balls, engine.rockets), first);
  }
});

test("conversion keeps players eligible and invalidates newly allied Koules", () => {
  const engine = arena();
  const koule = engine.createGameObject({ type: "ball_small", x: 400, y: 360 });
  const ship = engine.createGameObject({ type: "rocket", x: 350, y: 360 });
  const enemy = engine.createGameObject({ type: "ball_large", x: 650, y: 360 });
  assert.equal(selectKouleTarget(koule, engine.balls, engine.rockets), ship);
  engine.changeKouleColor(koule, "M");
  assert.equal(selectKouleTarget(koule, engine.balls, engine.rockets), ship);
  ship.live = false;
  assert.equal(selectKouleTarget(koule, engine.balls, engine.rockets), enemy);
  engine.changeKouleColor(enemy, "A");
  assert.equal(selectKouleTarget(koule, engine.balls, engine.rockets), null);
  assert.equal(koule.targetId, null);
});

test("ordinary Koules and traitors charge nearby players, then switch to opposing Koules", () => {
  for (const upgrade of [null, "M", "A"]) {
    const engine = arena();
    const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 400, y: 360 });
    const ship = engine.createGameObject({ type: "rocket", x: 350, y: 360 });
    const opponent = engine.createGameObject({ type: "ball_small", upgrade: upgrade ? null : "M", x: 650, y: 360 });
    engine.updatePhysics(PHYSICS_STEP);
    assert.equal(hunter.targetId, ship.id);
    assert.ok(hunter.vx < 0);
    ship.x = 900;
    hunter.vx = hunter.vy = 0;
    engine.updatePhysics(PHYSICS_STEP);
    assert.equal(hunter.targetId, opponent.id);
    assert.ok(hunter.vx > 0);
  }
});

test("traitors use equal full thrust against players and ordinary Koules", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of ["M", "A"]) {
      const results = [];
      for (const targetType of ["rocket", "ball_small"]) {
        const engine = arena();
        const hunter = engine.createGameObject({ type, upgrade, x: 400, y: 360 });
        const target = engine.createGameObject({ type: targetType, x: 650, y: 360 });
        engine.updatePhysics(1 / 25);
        assert.equal(hunter.targetId, target.id);
        assert.ok(hunter.vx > 35);
        results.push({ speed: Math.hypot(hunter.vx, hunter.vy), thrust: Math.hypot(hunter.fx, hunter.fy) });
      }
      assert.ok(Math.abs(results[0].speed - results[1].speed) < 1e-9);
      assert.ok(Math.abs(results[0].thrust - results[1].thrust) < 1e-9);
    }
  }
});

test("steering pursues directly with no special player or wall avoidance for either faction", () => {
  const engine = arena();
  const ship = engine.createGameObject({ type: "rocket", x: 0, y: 360, vx: 1000 });
  for (const upgrade of [null, "M", "A"]) {
    const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 28, y: 360, vx: -180 });
    assert.deepEqual(getKouleSteering(hunter, ship), { x: -1, y: 0 });
    assert.deepEqual(getKouleSteering(hunter, hunter), { x: 0, y: 0 });
    assert.deepEqual(getKouleSteering(hunter, null), { x: 0, y: 0 });
  }
});

test("both factions fall back to the center when no living opponents or players remain", () => {
  for (const upgrade of [null, "M", "A"]) {
    const engine = arena();
    const hunter = engine.createGameObject({ type: "ball_small", upgrade, x: 200, y: WORLD.height / 2 });
    engine.createGameObject({ type: "ball_large", upgrade: upgrade ? "A" : null, x: 100, y: WORLD.height / 2 });
    engine.createGameObject({ type: "rocket", x: 190, y: WORLD.height / 2, live: false });
    engine.updatePhysics(1 / 25);
    assert.equal(hunter.targetId, null);
    assert.ok(hunter.vx > 35);
    assert.equal(hunter.vy, 0);
  }
});

test("pause freezes a traitor's attack and resume continues pursuing the same player", () => {
  const engine = arena();
  engine.gameState = "running";
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const traitor = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 480, y: 360 });
  engine.update(1);
  assert.equal(traitor.targetId, ship.id);
  engine.pause();
  const frozen = structuredClone(traitor);
  engine.update(3);
  assert.deepEqual(traitor, frozen);
  engine.resume();
  engine.update(PHYSICS_STEP);
  assert.equal(traitor.targetId, ship.id);
  assert.ok(engine.distance(traitor, frozen) > 0);
});
