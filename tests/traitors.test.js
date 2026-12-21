import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine } from "../src/game/GameEngine.js";

function arena() {
  return new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, null, () => 0.9);
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should equal ${expected}`);
}

test("ordinary Koules and traitors both attack closer players", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of ["M", "A"]) {
      for (const previouslyChanged of [false, true]) {
        const engine = arena();
        engine.createGameObject({ type: "rocket", playerId: 0, x: 250, y: 360 });
        engine.createGameObject({ type: "rocket", playerId: 1, x: 750, y: 360 });
        const hunter = engine.createGameObject({ type, x: 300, y: 360, hasChangedColor: previouslyChanged });
        const traitor = engine.createGameObject({ type, upgrade, x: 700, y: 360 });
        engine.updatePhysics(1 / 25);
        assert.ok(hunter.vx < 0);
        assert.ok(traitor.vx > 0);
        close(hunter.vy, 0);
        close(traitor.vy, 0);
      }
    }
  }
});

test("traitors select ordinary enemies, ignore fellow traitors, and attack players when enemies are gone", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of ["M", "A"]) {
      const engine = arena();
      const traitor = engine.createGameObject({ type, upgrade, x: 400, y: 360 });
      const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 400, y: 100 });
      engine.createGameObject({ type: "ball_small", upgrade: upgrade === "M" ? "A" : "M", x: 360, y: 360 });
      engine.createGameObject({ type: "ball_small", x: 390, y: 360, live: false });
      const left = engine.createGameObject({ type: "ball_large", x: 100, y: 360 });
      const right = engine.createGameObject({ type: "ball_small", x: 650, y: 360 });
      engine.updatePhysics(1 / 25);
      assert.ok(traitor.vx > 0);
      engine.destroyObject(right, "wall");
      traitor.vx = traitor.vy = 0;
      engine.updatePhysics(1 / 25);
      assert.ok(traitor.vx < 0);
      engine.destroyObject(left, "wall");
      traitor.vx = traitor.vy = 0;
      engine.updatePhysics(1 / 25);
      assert.equal(traitor.targetId, ship.id);
      assert.ok(Math.hypot(traitor.fx, traitor.fy) > 0);
      assert.ok(traitor.vy < 0);
    }
  }
});

test("newly converted and destruction-inherited traitors immediately pursue enemy Koules", () => {
  for (const path of ["random", "inheritance"]) {
    const engine = arena();
    const convert = engine.createGameObject({ type: "ball_small", x: 300, y: 360 });
    const enemy = engine.createGameObject({ type: "ball_large", x: 650, y: 360 });
    engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
    if (path === "random") engine.changeKouleColor(convert, "A");
    else {
      const source = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 315, y: 360 });
      engine.handleCollision(convert, source);
      engine.destroyObject(source, "wall");
    }
    convert.vx = convert.vy = 0;
    engine.updatePhysics(1 / 25);
    assert.ok(convert.vx > 0);
    assert.ok(enemy.vx < 0);
    assert.ok(convert.upgrade);
  }
});

test("a traitor ignores an enemy destroyed earlier in the same physics update", () => {
  const engine = arena();
  const enemy = engine.createGameObject({ type: "ball_small", x: 7, y: 360, vx: -100, hasChangedColor: true });
  const traitor = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 300, y: 360 });
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 360 });
  engine.updatePhysics(1 / 25);
  assert.equal(enemy.live, false);
  assert.equal(traitor.targetId, ship.id);
  assert.ok(traitor.vx < 0);
});

test("hunters select the nearest living traitor and return to ships when traitors disappear", () => {
  const engine = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 360 });
  const hunter = engine.createGameObject({ type: "ball_small", x: 400, y: 360 });
  const left = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 150, y: 360 });
  const right = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 600, y: 360 });
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx > 0);
  engine.destroyObject(right, "wall");
  hunter.vx = hunter.vy = 0;
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx < 0);
  engine.destroyObject(left, "wall");
  ship.x = 800;
  hunter.vx = hunter.vy = 0;
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx > 0);
});

test("hunters can pursue traitors without surviving ships and then fall back to the center", () => {
  const engine = arena();
  const hunter = engine.createGameObject({ type: "ball_small", x: 300, y: 360 });
  const traitor = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 200, y: 360 });
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx < 0);
  engine.destroyObject(traitor, "wall");
  hunter.vx = hunter.vy = 0;
  engine.updatePhysics(1 / 25);
  assert.ok(hunter.vx > 0);
});

test("a traitor destroyed earlier in a physics update is no longer a target", () => {
  const engine = arena();
  const traitor = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 7, y: 360, vx: -100 });
  const hunter = engine.createGameObject({ type: "ball_small", x: 300, y: 360 });
  engine.createGameObject({ type: "rocket", playerId: 0, x: 500, y: 360 });
  engine.updatePhysics(1 / 25);
  assert.equal(traitor.live, false);
  assert.ok(hunter.vx > 0);
});

test("contacts retain bonuses; only a carrier's wall or hole death transfers to the last Koule", () => {
  for (const sourceType of ["ball_small", "ball_large"]) {
    for (const targetType of ["ball_small", "ball_large"]) {
      for (const upgrade of ["M", "A"]) {
        for (const cause of ["wall", "hole"]) {
          for (const reversed of [false, true]) {
            const engine = arena();
            const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
            const traitor = engine.createGameObject({ type: sourceType, upgrade, x: 300, y: 360 });
            const hunter = engine.createGameObject({ type: targetType, x: 315, y: 360 });
            if (upgrade === "M") traitor.mass += 0.6;
            else traitor.acceleration += 0.07;
            const totalMass = traitor.mass + hunter.mass;
            const totalAcceleration = traitor.acceleration + hunter.acceleration;
            let payouts = 0;
            engine.on("upgradeCollected", () => payouts++);
            engine.random = () => { throw new Error("An existing bonus must not roll for another"); };
            engine.handleCollision(...(reversed ? [hunter, traitor] : [traitor, hunter]));
            assert.equal(traitor.upgrade, upgrade);
            assert.equal(hunter.upgrade, null);
            close(hunter.mass, hunter.baseMass);
            close(hunter.acceleration, hunter.baseAcceleration);
            assert.equal(engine.transferKouleBonus(traitor, hunter), false);
            assert.equal(engine.transferKouleBonus(traitor, ship), false);
            assert.equal(engine.score, 0);
            assert.equal(payouts, 0);
            let hole;
            if (cause === "wall") {
              traitor.x = 0;
              engine.updatePhysics(1 / 120);
            } else {
              hole = engine.createGameObject({ type: "hole", x: 850, y: 600 });
              traitor.x = hole.x;
              traitor.y = hole.y;
              engine.handleCollision(hole, traitor);
              close(hole.mass, 100 + traitor.baseMass);
            }
            assert.equal(traitor.live, false);
            assert.equal(traitor.upgrade, null);
            assert.equal(hunter.live, true);
            assert.equal(hunter.upgrade, upgrade);
            assert.equal(hunter.hasChangedColor, true);
            close(traitor.mass, traitor.baseMass);
            close(traitor.acceleration, traitor.baseAcceleration);
            close(hunter.mass, hunter.baseMass + (upgrade === "M" ? 1.4 : 0));
            close(hunter.acceleration, hunter.baseAcceleration + (upgrade === "A" ? 0.2 : 0));
            close(traitor.mass + hunter.mass, totalMass);
            close(traitor.acceleration + hunter.acceleration, totalAcceleration);
            close(ship.mass, 4);
            close(ship.acceleration, 1.2);
            assert.equal(payouts, 0);
            const score = engine.score;
            assert.equal(score, (sourceType === "ball_large" ? 10 : 5) * (hole ? 2 : 1));
            engine.destroyObject(traitor, cause);
            engine.awardDestructionBonus(traitor);
            assert.equal(engine.score, score);
            assert.equal(engine.balls.length, 2);
          }
        }
      }
    }
  }
});

test("repeated contact and separation never steal a living carrier's bonus", () => {
  const engine = arena();
  const carrier = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 300, y: 360 });
  const hunter = engine.createGameObject({ type: "ball_small", x: 315, y: 360 });
  engine.random = () => { throw new Error("A carrier contact cannot generate another bonus"); };
  for (let i = 0; i < 20; i++) {
    carrier.x = 300;
    hunter.x = 315;
    engine.checkCollisions();
    assert.equal(carrier.upgrade, "A");
    assert.equal(hunter.upgrade, null);
    hunter.x = 700;
    engine.checkCollisions();
  }
  close(carrier.acceleration, 1.33);
  close(hunter.acceleration, 1.2);
  assert.equal(engine.score, 0);
});

test("the most recent ship or Koule shove determines the destruction recipient", () => {
  for (const finalAttacker of ["rocket", "ball_small"]) {
    const engine = arena();
    engine.playerCount = 2;
    const ship = engine.createGameObject({ type: "rocket", playerId: 1, x: 100, y: 100 });
    const hunter = engine.createGameObject({ type: "ball_small", x: 300, y: 360 });
    const carrier = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 320, y: 360 });
    const attackers = finalAttacker === "rocket" ? [hunter, ship] : [ship, hunter];
    for (const attacker of attackers) {
      carrier.x = attacker.x + 15;
      carrier.y = attacker.y;
      engine.handleCollision(attacker, carrier);
      assert.equal(carrier.upgrade, "M");
      close(ship.mass, 4);
      close(hunter.mass, 3);
    }
    engine.destroyObject(carrier, "wall");
    close(ship.mass, finalAttacker === "rocket" ? 4.8 : 4);
    close(hunter.mass, finalAttacker === "ball_small" ? 3.8 : 3);
    assert.equal(hunter.upgrade, finalAttacker === "ball_small" ? "M" : null);
    assert.equal(engine.score, finalAttacker === "rocket" ? 15 : 5);
  }
});

test("dead or already-colored killers do not duplicate bonuses or award a previous pilot", () => {
  for (const state of ["dead", "M", "A"]) {
    const engine = arena();
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
    const carrier = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 115, y: 100 });
    engine.handleCollision(ship, carrier);
    const killer = engine.createGameObject({ type: "ball_small", upgrade: state === "dead" ? null : state, x: 300, y: 360 });
    carrier.x = 315;
    carrier.y = 360;
    engine.handleCollision(killer, carrier);
    if (state === "dead") killer.live = false;
    const mass = killer.mass;
    const acceleration = killer.acceleration;
    engine.destroyObject(carrier, "wall");
    close(ship.mass, 4);
    close(killer.mass, mass);
    close(killer.acceleration, acceleration);
    assert.equal(engine.score, 5);
    assert.equal(carrier.upgrade, null);
    assert.equal(engine.balls.length, 2);
  }
});

test("a destruction-inherited bonus transfers again only when its next carrier is destroyed", () => {
  const engine = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const source = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 300, y: 360 });
  const hunter = engine.createGameObject({ type: "ball_large", x: 320, y: 360 });
  engine.handleCollision(hunter, source);
  engine.destroyObject(source, "wall");
  assert.equal(hunter.upgrade, "A");
  assert.equal(hunter.hasChangedColor, true);
  hunter.x = ship.x + 20;
  hunter.y = ship.y;
  engine.handleCollision(ship, hunter);
  close(ship.acceleration, 1.2);
  assert.equal(hunter.upgrade, "A");
  engine.random = () => { throw new Error("An inherited bonus cannot produce a replacement"); };
  engine.destroyObject(hunter, "wall");
  close(ship.acceleration, 1.33);
  close(hunter.acceleration, 1.2);
  assert.equal(engine.balls.length, 2);
  assert.equal(engine.score, 25);
});

test("destruction-created traitors retain the last attacking Koule's credit", () => {
  const engine = arena();
  const hunter = engine.createGameObject({ type: "ball_large", x: 300, y: 360 });
  const source = engine.createGameObject({ type: "ball_small", x: 320, y: 360 });
  engine.handleCollision(hunter, source);
  engine.random = () => 0.15;
  engine.destroyObject(source, "wall");
  const carrier = engine.balls.find((ball) => ball.live && ball.upgrade);
  assert.equal(carrier.lastHitObjectId, hunter.id);
  close(hunter.mass, 8);
  engine.destroyObject(carrier, "wall");
  close(hunter.mass, 8.8);
  assert.equal(hunter.upgrade, "M");
});
