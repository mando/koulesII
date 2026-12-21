import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP, WORLD } from "../src/game/GameEngine.js";
import { getStartingShipMass } from "../src/game/progression.js";
import { getContact } from "../src/game/collisions.js";

const WORLD_SCALE = WORLD.width / 640;
const BASE_CRUISE_SPEED = 120 * WORLD_SCALE;
const ORIGINAL_BUMP_SPEED = 20 * 25 * WORLD_SCALE / 0.8;

function fixture() {
  const controls = {};
  const input = { resetKeys() {}, getPlayerControls(id) { return controls[id] || {}; } };
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const engine = new GameEngine(input, { playSound() {} }, random);
  return { engine, controls };
}

function emptyArena(engine) {
  engine.clearGame();
  engine.gameState = "running";
  const rocket = engine.createGameObject({ type: "rocket", playerId: 0, x: 150, y: 350 });
  engine.createGameObject({ type: "ball_small", x: 550, y: 400 });
  return rocket;
}

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should equal ${expected}`);
}

test("each supported crew spawns clear of hazards, balls, and walls", () => {
  for (let count = 1; count <= 5; count++) {
    const { engine } = fixture();
    engine.startGame({ playerCount: count });
    assert.equal(engine.rockets.length, count);
    assert.equal(engine.balls.length, 3 + count);
    assert.equal(engine.holes.length, 0);
    assert.ok(engine.balls.every((ball) => ball.type === "ball_small"));
    for (const rocket of engine.rockets) {
      assert.equal(rocket.playerId, engine.rockets.indexOf(rocket));
      assert.ok(engine.holes.every((hole) => engine.distance(rocket, hole) > 185));
    }
    for (const obj of engine.objects) {
      assert.ok(obj.x > obj.radius && obj.x < WORLD.width - obj.radius);
      assert.ok(obj.y > obj.radius && obj.y < WORLD.height - obj.radius);
      for (const other of engine.objects) {
        if (obj !== other) assert.ok(engine.distance(obj, other) >= obj.radius + other.radius);
      }
    }
  }
});

test("frame rate does not change thrust, position, or rotation", () => {
  const a = fixture();
  const rocketA = emptyArena(a.engine);
  a.controls[0] = { up: true, right: true };
  for (let i = 0; i < 120; i++) a.engine.update(1 / 120);
  for (const fps of [1, 2, 5, 10, 60, 144]) {
    const b = fixture();
    const rocketB = emptyArena(b.engine);
    b.controls[0] = { up: true, right: true };
    for (let i = 0; i < fps; i++) b.engine.update(1 / fps);
    close(rocketB.rotation, 250 * Math.PI / 180);
    for (const key of ["x", "y", "vx", "vy", "rotation"]) close(rocketA[key], rocketB[key]);
  }
});

test("forward thrust follows heading and has the same acceleration at any mass", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.rotation = Math.PI / 2;
  rocket.mass = 20;
  controls[0] = { up: true };
  engine.processInput(1);
  close(rocket.fx / rocket.mass, BASE_CRUISE_SPEED * -Math.log(0.8) * 25);
  close(rocket.fy, 0);
  rocket.mass = 4;
  engine.processInput(1);
  close(rocket.fx / rocket.mass, BASE_CRUISE_SPEED * -Math.log(0.8) * 25);
  close(rocket.fy, 0);
});

test("left and right rotate without thrust or strafing", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.rotation = 1;
  controls[0] = { left: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, 1 - Math.PI / 18);
  close(rocket.fx, 0);
  close(rocket.fy, 0);
  assert.equal(rocket.thrusting, false);
  controls[0] = { right: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, 1);
  close(rocket.fx, 0);
  close(rocket.fy, 0);
});

test("down flips once while held, thrusts backward, and flips again on the next press", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.vx = 2;
  controls[0] = { down: true };
  for (let i = 0; i < 10; i++) engine.processInput(0.5);
  close(rocket.rotation, Math.PI);
  close(rocket.fx, 0);
  close(rocket.fy / rocket.mass, BASE_CRUISE_SPEED * -Math.log(0.8) * 25);
  close(rocket.vx, 2); // Flipping preserves existing momentum.
  assert.equal(rocket.thrusting, true);
  controls[0] = {};
  engine.processInput(0.5);
  close(rocket.fy, 0);
  controls[0] = { down: true };
  engine.processInput(0.5);
  close(rocket.rotation, 0);
  close(rocket.fy / rocket.mass, -BASE_CRUISE_SPEED * -Math.log(0.8) * 25);
});

test("a reverse press after pause still flips the ship", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  controls[0] = { down: true };
  engine.processInput(0.5);
  engine.pause();
  engine.resume();
  engine.processInput(0.5);
  close(rocket.rotation, 0);
});

test("braking slows momentum and pause freezes the simulation", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.vx = 5;
  controls[0] = { brake: true };
  engine.update(1 / 60);
  assert.ok(rocket.vx < 4.8);
  const x = rocket.x;
  engine.pause();
  engine.update(0.1);
  assert.equal(rocket.x, x);
  engine.resume();
  engine.update(1 / 60);
  assert.ok(rocket.x > x);
});

test("Medium drag retains 80% of velocity after 40 ms and halves speed in 0.124 seconds", () => {
  const { engine } = fixture();
  const rocket = emptyArena(engine);
  rocket.vx = 120;
  engine.updatePhysics(1 / 25);
  close(rocket.vx, 96);
  rocket.vx = 120;
  engine.updatePhysics(Math.log(0.5) / (25 * Math.log(0.8)));
  close(rocket.vx, 60);
});

test("thrust matches the original Medium 40 ms velocity increment and scaled cruising speed", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.rotation = Math.PI / 2;
  const startX = rocket.x;
  controls[0] = { up: true };
  engine.processInput(1 / 25);
  engine.updatePhysics(1 / 25);
  close(rocket.vx, 24 * WORLD_SCALE); // 1.2 * 0.8 velocity/tick * 25 Hz, scaled to arena width.
  close(rocket.x - startX, 1.2 * 0.8 * WORLD_SCALE);
  for (let i = 0; i < 360; i++) {
    engine.processInput(PHYSICS_STEP);
    engine.updatePhysics(PHYSICS_STEP);
  }
  close(rocket.vx, BASE_CRUISE_SPEED, 0.001);
});

test("thrust, release, and reverse traces match the original 25 Hz movement loop", () => {
  for (const steps of [[1 / 25], [0.01, 0.01, 0.01, 0.01], [0.001, 0.039]]) {
    const { engine, controls } = fixture();
    const rocket = engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360 });
    let originalX = rocket.x;
    let originalVelocity = 0;
    for (const [thrust, ticks] of [[1, 12], [0, 7], [-1, 9], [0, 6], [1, 8]]) {
      rocket.rotation = thrust < 0 ? Math.PI * 1.5 : Math.PI / 2;
      controls[0] = { up: thrust !== 0 };
      for (let tick = 0; tick < ticks; tick++) {
        // Independent source reference: accel(), update_forces(), move_objects().
        originalVelocity += thrust * 1.2;
        originalVelocity *= 0.8;
        originalX += originalVelocity * WORLD_SCALE;
        for (const seconds of steps) {
          engine.processInput(seconds);
          engine.updatePhysics(seconds);
        }
        close(rocket.vx, originalVelocity * 25 * WORLD_SCALE);
        close(rocket.x, originalX);
        close(rocket.y, 360);
      }
    }
  }
});

test("initial thrust movement matches the source with acceleration upgrades at any mass", () => {
  for (const mass of [4, 12]) {
    for (const acceleration of [1.2, 1.33, 1.46, 2.5]) {
      const { engine, controls } = fixture();
      const rocket = engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360, mass, acceleration, rotation: Math.PI / 2 });
      controls[0] = { up: true };
      engine.processInput(1 / 25);
      engine.updatePhysics(1 / 25);
      close(rocket.x - 480, acceleration * 0.8 * WORLD_SCALE);
      close(rocket.vx, acceleration * 0.8 * 25 * WORLD_SCALE);
    }
  }
});

test("turning is 250 degrees/second and does not redirect existing momentum", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.vx = 100;
  rocket.vy = 20;
  controls[0] = { right: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI / 18);
  engine.updatePhysics(1 / 25);
  close(rocket.vx, 80);
  close(rocket.vy, 16);
});

test("collision bursts can exceed cruising speed without a hard speed cap", () => {
  const { engine } = fixture();
  const rocket = emptyArena(engine);
  rocket.vx = 900;
  engine.updatePhysics(PHYSICS_STEP);
  assert.ok(rocket.vx > 800);
});

test("motion does not change when collision detection subdivides a step", () => {
  const a = fixture();
  const b = fixture();
  const rocketA = emptyArena(a.engine);
  const rocketB = emptyArena(b.engine);
  a.controls[0] = b.controls[0] = { up: true };
  rocketA.vx = rocketB.vx = 600;
  a.engine.processInput(PHYSICS_STEP);
  a.engine.updatePhysics(PHYSICS_STEP);
  for (let i = 0; i < 8; i++) {
    b.engine.processInput(PHYSICS_STEP / 8);
    b.engine.updatePhysics(PHYSICS_STEP / 8);
  }
  for (const key of ["x", "y", "vx", "vy"]) close(rocketA[key], rocketB[key]);
});

test("ordinary holes do not attract ships or balls", () => {
  const { engine } = fixture();
  const rocket = emptyArena(engine);
  const ball = engine.createGameObject({ type: "ball_small", x: 400, y: 350 });
  const hole = engine.createGameObject({ type: "hole", x: 500, y: 350 });
  engine.updatePhysics(1 / 25);
  assert.equal(rocket.vx, 0);
  assert.equal(rocket.vy, 0);
  assert.ok(ball.vx < 0); // Chases the ship to its left, ignoring the hole to its right.
  assert.equal(hole.x, 500);
  assert.equal(hole.y, 350);
});

test("both ball sizes chase the nearest living ship, ignoring dead ships", () => {
  for (const type of ["ball_small", "ball_large"]) {
    const { engine } = fixture();
    emptyArena(engine);
    const near = engine.createGameObject({ type: "rocket", playerId: 1, x: 550, y: 350 });
    const ball = engine.createGameObject({ type, x: 500, y: 350 });
    engine.updatePhysics(1 / 25);
    close(ball.vx, 24 * WORLD_SCALE);
    near.live = false;
    ball.vx = ball.vy = 0;
    engine.updatePhysics(1 / 25);
    assert.ok(ball.vx < 0);
    close(ball.vy, 0);
  }
});

test("balls head toward the arena center when no ships survive", () => {
  const { engine } = fixture();
  const ball = engine.createGameObject({ type: "ball_small", x: 200, y: WORLD.height / 2 });
  engine.updatePhysics(1 / 25);
  close(ball.vx, 24 * WORLD_SCALE);
  close(ball.vy, 0);
});

test("hole absorption transfers mass and awards the correct ball scores exactly once", () => {
  for (const [type, points] of [["ball_small", 10], ["ball_large", 20]]) {
    const { engine } = fixture();
    emptyArena(engine);
    const hole = engine.createGameObject({ type: "hole", x: 400, y: 350 });
    const ball = engine.createGameObject({ type, x: 400, y: 350 });
    const mass = ball.mass;
    engine.checkCollisions();
    engine.checkCollisions();
    assert.equal(engine.score, points);
    assert.equal(hole.mass, 100 + mass);
    assert.equal(ball.live, false);
  }
});

test("walls award 5/10 points and destroy the whole collision radius", () => {
  const { engine } = fixture();
  emptyArena(engine);
  const small = engine.createGameObject({ type: "ball_small", x: 8, y: 100, vx: -300 });
  const large = engine.createGameObject({ type: "ball_large", x: 16, y: 200, vx: -300 });
  engine.updatePhysics(PHYSICS_STEP);
  assert.equal(small.live, false);
  assert.equal(large.live, false);
  assert.equal(engine.score, 15);
});

test("collisions apply original mass-ratio repulsion without transferring mass", () => {
  for (const speed of [0, 100]) {
    const { engine } = fixture();
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100, vx: speed, rotation: Math.PI / 2 });
    const ball = engine.createGameObject({ type: "ball_small", x: 120, y: 100 });
    engine.handleCollision(ship, ball);
    close(ship.mass, 4);
    close(ball.mass, 3);
    close(ship.vx, speed - (3 / 4) * ORIGINAL_BUMP_SPEED);
    close(ball.vx, (4 / 3) * ORIGINAL_BUMP_SPEED);
    assert.equal(getContact(ship, ball), null);
  }
});

test("a bump coasts the same distance as the original 25 Hz geometric decay", () => {
  const { engine } = fixture();
  const a = engine.createGameObject({ type: "rocket", playerId: 0, x: 280, y: 230 });
  const b = engine.createGameObject({ type: "rocket", playerId: 1, x: 300, y: 230 });
  engine.handleCollision(a, b);
  const starts = [a.x, b.x];
  engine.updatePhysics(1);
  // Original equal-mass bump: 20 + 20*.8 + ... over 25 ticks.
  const originalDistance = 20 * (1 - 0.8 ** 25) / (1 - 0.8) * WORLD_SCALE;
  close(starts[0] - a.x, originalDistance);
  close(b.x - starts[1], originalDistance);
});

test("opening mass assistance enables a knockout from the scaled original 90-unit distance", () => {
  for (const assisted of [false, true]) {
    const { engine } = fixture();
    engine.gameState = "running";
    engine.random = () => 0.999; // Keep drops from obscuring the knockout.
    const mass = assisted ? getStartingShipMass(1) : 4;
    const ship = engine.createGameObject({
      type: "rocket", playerId: 0, x: WORLD.width - 90 * WORLD_SCALE - 20, y: WORLD.height / 2,
      mass, baseMass: mass, vx: BASE_CRUISE_SPEED, rotation: Math.PI / 2,
    });
    const ball = engine.createGameObject({
      type: "ball_small", x: WORLD.width - 90 * WORLD_SCALE, y: ship.y, vx: -BASE_CRUISE_SPEED,
    });
    engine.handleCollision(ship, ball);
    for (let i = 0; i < 60; i++) engine.update(PHYSICS_STEP);
    assert.equal(ball.live, !assisted);
    assert.equal(ship.live, true);
    assert.equal(engine.score, assisted ? 105 : 0);
  }
});

test("coincident object centers never produce NaN physics", () => {
  const { engine } = fixture();
  const a = engine.createGameObject({ type: "ball_small", x: 100, y: 100, vx: 2 });
  const b = engine.createGameObject({ type: "ball_large", x: 100, y: 100 });
  engine.handleCollision(a, b);
  for (const obj of [a, b]) {
    for (const key of ["x", "y", "vx", "vy", "mass"]) assert.ok(Number.isFinite(obj[key]));
  }
});

test("Koule contacts have a 1% chance of changing one random participant, split evenly by color", () => {
  for (const types of [["ball_small", "ball_small"], ["ball_small", "ball_large"], ["ball_large", "ball_large"]]) {
    for (const chance of [0, 0.009999, 0.01, 0.049999, 0.05, 0.999]) {
      for (const selection of [0, 0.999]) {
        for (const color of [0, 0.499999, 0.5, 0.999]) {
          const { engine } = fixture();
          const balls = types.map((type, i) => engine.createGameObject({ type, x: 300 + i * 15, y: 230 }));
          const dimensions = balls.map(({ type, radius, mass }) => ({ type, radius, mass }));
          const rolls = [chance, selection, color];
          engine.random = () => { assert.ok(rolls.length); return rolls.shift(); };
          engine.checkCollisions();
          const chosen = selection < 0.5 ? 0 : 1;
          balls.forEach((ball, i) => {
            const changes = chance < 0.01 && i === chosen;
            assert.equal(ball.upgrade, changes ? color < 0.5 ? "M" : "A" : null);
            assert.equal(ball.hasChangedColor, changes);
            assert.equal(ball.live, true);
            close(ball.mass, dimensions[i].mass + (changes && color < 0.5 ? 0.8 : 0));
            close(ball.acceleration, 1.2 + (changes && color >= 0.5 ? 0.13 : 0));
          });
          assert.deepEqual(balls.map(({ type, radius }) => ({ type, radius })), dimensions.map(({ type, radius }) => ({ type, radius })));
          assert.equal(engine.objects.length, 2);
          assert.equal(engine.score, 0);
        }
      }
    }
  }
});

test("ongoing Koule contact rolls once, while separation allows a fresh collision roll", () => {
  const { engine } = fixture();
  const a = engine.createGameObject({ type: "ball_small", x: 300, y: 230 });
  const b = engine.createGameObject({ type: "ball_small", x: 315, y: 230 });
  let calls = 0;
  engine.random = () => { calls++; return 0.9; };
  for (let i = 0; i < 50; i++) {
    a.x = 300;
    b.x = 315;
    engine.checkCollisions();
  }
  engine.handleCollision(b, a); // Pair order cannot create another attempt.
  assert.equal(calls, 1);
  assert.equal(a.upgrade, null);
  assert.equal(b.upgrade, null);
  b.x = 500;
  engine.checkCollisions();
  a.x = 300;
  b.x = 315;
  const rolls = [0.005, 0, 0.5];
  engine.random = () => { assert.ok(rolls.length); return rolls.shift(); };
  engine.checkCollisions();
  assert.equal(a.upgrade, "A");
  assert.equal(b.upgrade, null);
  engine.clearGame();
  assert.equal(engine.kouleContacts.size, 0);
});

test("two traitors keep their own bonuses and do not trigger new random changes", () => {
  const { engine } = fixture();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const a = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 300, y: 230 });
  const b = engine.createGameObject({ type: "ball_large", upgrade: "A", x: 320, y: 230 });
  engine.random = () => { throw new Error("Two traitors cannot roll another change"); };
  engine.checkCollisions();
  assert.equal(a.upgrade, "M");
  assert.equal(b.upgrade, "A");
  b.x = 500;
  engine.checkCollisions();
  b.x = a.x + 20;
  engine.checkCollisions();
  close(ship.mass, 4);
  close(ship.acceleration, 1.2);
  assert.equal(a.upgrade, "M");
  assert.equal(b.upgrade, "A");
  for (const carrier of [a, b]) {
    carrier.x = ship.x + 12;
    carrier.y = ship.y;
    engine.handleCollision(ship, carrier);
  }
  engine.destroyObject(a, "wall");
  engine.destroyObject(b, "hole");
  close(ship.mass, 4.8);
  close(ship.acceleration, 1.33);
  assert.equal(engine.balls.length, 2);
  assert.ok(engine.balls.every((ball) => !ball.live));
});

test("ship and hole contacts do not trigger the Koule collision color roll", () => {
  const { engine } = fixture();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const ball = engine.createGameObject({ type: "ball_small", x: 120, y: 100 });
  engine.random = () => { throw new Error("Only a new Koule-to-Koule contact can roll"); };
  engine.checkCollisions();
  assert.equal(ball.upgrade, null);
  assert.equal(ship.hasChangedColor, false);
  ball.hasChangedColor = true; // Suppress its separate destruction-drop roll.
  engine.createGameObject({ type: "hole", x: ball.x, y: ball.y });
  engine.checkCollisions();
  assert.equal(ball.live, false);
  assert.equal(engine.kouleContacts.size, 0);
});

test("a fast ball cannot tunnel through a black hole", () => {
  const { engine } = fixture();
  emptyArena(engine);
  const ball = engine.createGameObject({ type: "ball_small", x: 300, y: 300, vx: 24000 });
  engine.createGameObject({ type: "hole", x: 450, y: 300 });
  engine.update(PHYSICS_STEP);
  assert.equal(ball.live, false);
  assert.equal(engine.score, 10);
});

test("level progression awards a single bonus and preserves each pilot's upgrades", () => {
  const { engine } = fixture();
  engine.startGame({ playerCount: 2 });
  engine.rockets[0].mass += 1.6;
  engine.rockets[1].mass += 3.2;
  engine.rockets[0].acceleration = 1.46;
  engine.rockets[1].acceleration = 1.33;
  engine.score = 425;
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.update(PHYSICS_STEP);
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.score, 525);
  assert.equal(engine.lives, 4);
  engine.update(0.1);
  assert.equal(engine.score, 525);
  engine.nextLevel();
  assert.equal(engine.level, 2);
  assert.equal(engine.score, 525);
  assert.equal(engine.lives, 4);
  engine.rockets.forEach((rocket, i) => close(rocket.mass, getStartingShipMass(2) + [1.6, 3.2][i]));
  assert.deepEqual(engine.rockets.map((rocket) => rocket.acceleration), [1.46, 1.33]);
});

test("losing all ships consumes one shared life; game over and a new game reset correctly", () => {
  const { engine } = fixture();
  engine.startGame({ playerCount: 2 });
  engine.score = 100;
  engine.rockets[0].live = false;
  engine.update(PHYSICS_STEP);
  assert.equal(engine.lives, 3);
  engine.rockets[1].live = false;
  engine.update(PHYSICS_STEP);
  assert.equal(engine.lives, 2);
  assert.equal(engine.score, 100);
  assert.deepEqual(engine.rockets.map((rocket) => rocket.mass), [getStartingShipMass(1), getStartingShipMass(1)]);
  for (let i = 0; i < 2; i++) {
    engine.rockets.forEach((rocket) => { rocket.live = false; });
    engine.update(PHYSICS_STEP);
  }
  assert.equal(engine.gameState, "gameOver");
  assert.equal(engine.lives, 0);
  engine.startGame({ playerCount: 1 });
  assert.equal(engine.score, 0);
  assert.equal(engine.lives, 3);
  assert.equal(engine.level, 1);
});

test("extra lives handle crossing multiple 500-point thresholds", () => {
  const { engine } = fixture();
  engine.addScore(1100);
  assert.equal(engine.lives, 5);
  assert.equal(engine.nextLifeAt, 1500);
});

test("destruction changes have 10% A / 10% M / 80% none odds for both sizes and death causes", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const cause of ["wall", "hole"]) {
      for (const [roll, expected] of [[0, "A"], [0.099999, "A"], [0.1, "M"], [0.199999, "M"], [0.2, null], [0.25, null], [0.5, null], [0.999, null]]) {
        const { engine } = fixture();
        engine.random = () => roll;
        const ball = engine.createGameObject({ type, x: 400, y: 350 });
        engine.destroyObject(ball, cause);
        const remaining = engine.balls.filter((obj) => obj.live);
        assert.equal(remaining.length, expected ? 1 : 0);
        assert.equal(remaining[0]?.upgrade ?? null, expected);
        assert.equal(engine.score, (type === "ball_large" ? 10 : 5) * (cause === "hole" ? 2 : 1));
      }
    }
  }
});

test("blue Koules keep their mass on contact and improve later shoves only after destruction", () => {
  const { engine } = fixture();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100, rotation: Math.PI / 2 });
  const ball = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 120, y: 100 });
  const awarded = [];
  engine.on("upgradeCollected", (event) => awarded.push(event));
  engine.handleCollision(ship, ball);
  close(ship.mass, 4);
  close(ball.mass, 3.8);
  close(ball.vx, (4 / 3.8) * ORIGINAL_BUMP_SPEED);
  close(ship.vx, -(3.8 / 4) * ORIGINAL_BUMP_SPEED);
  assert.equal(ball.upgrade, "M");
  assert.equal(ball.live, true);
  assert.equal(engine.score, 0);
  assert.equal(awarded.length, 0);
  engine.destroyObject(ball, "wall");
  close(ship.mass, 4.8);
  close(ball.mass, 3);
  assert.equal(ball.live, false);
  assert.equal(engine.score, 15);
  assert.equal(awarded.length, 1);
  assert.equal(awarded[0].upgrade, "M");
  engine.destroyObject(ball, "wall");
  assert.equal(engine.score, 15);
  const ordinary = engine.createGameObject({ type: "ball_small", x: ship.x + 20, y: ship.y });
  ship.vx = ship.vy = 0;
  engine.handleCollision(ship, ordinary);
  close(ordinary.vx, (4.8 / 3) * ORIGINAL_BUMP_SPEED);
  close(ship.vx, -(3 / 4.8) * ORIGINAL_BUMP_SPEED);
});

test("green Koules retain acceleration on contact and transfer it on destruction", () => {
  const { engine, controls } = fixture();
  const ship = emptyArena(engine);
  ship.rotation = Math.PI / 2;
  const ball = engine.createGameObject({ type: "ball_small", upgrade: "A", x: ship.x + 20, y: ship.y });
  engine.handleCollision(ball, ship);
  close(ship.acceleration, 1.2);
  close(ball.acceleration, 1.33);
  assert.equal(ball.upgrade, "A");
  assert.equal(engine.score, 0);
  engine.destroyObject(ball, "wall");
  close(ship.acceleration, 1.33);
  close(ship.mass, 4);
  close(ball.acceleration, 1.2);
  assert.equal(engine.score, 15);
  ship.vx = ship.vy = 0;
  controls[0] = { up: true };
  engine.processInput(1 / 25);
  engine.updatePhysics(1 / 25);
  close(ship.vx, 26.6 * WORLD_SCALE);
});

test("all color-change paths carry physical attributes until one destruction payout", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of ["M", "A"]) {
      for (const path of ["factory", "collision", "wall", "hole"]) {
        const { engine } = fixture();
        const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 230 });
        let ball = engine.createGameObject({ type, x: 400, y: 230, upgrade: path === "factory" ? upgrade : null });
        if (path === "collision") {
          const other = engine.createGameObject({ type: "ball_small", x: 415, y: 230 });
          const rolls = [0.005, 0, upgrade === "M" ? 0 : 0.5];
          engine.random = () => rolls.shift();
          engine.handleCollision(ball, other);
        } else if (path !== "factory") {
          engine.random = () => upgrade === "M" ? 0.15 : 0.05;
          engine.destroyObject(ball, path);
          ball = engine.balls.find((obj) => obj.live && obj.upgrade === upgrade);
        }
        const baseMass = ball.type === "ball_large" ? 8 : 3;
        close(ball.mass, baseMass + (upgrade === "M" ? 0.8 : 0));
        close(ball.acceleration, upgrade === "A" ? 1.33 : 1.2);
        const enemies = engine.balls.filter((obj) => obj.live && !obj.upgrade);
        if (!enemies.length) enemies.push(engine.createGameObject({ type: "ball_small" }));
        enemies.forEach((enemy) => { enemy.x = ball.x - 100; enemy.y = ball.y; });
        ball.vx = ball.vy = 0;
        engine.updatePhysics(1 / 25);
        close(ball.vx, (upgrade === "A" ? -26.6 : -24) * WORLD_SCALE);
        engine.awardDestructionBonus(ball); // A live Koule cannot pay out.
        close(ship.mass, 4);
        close(ship.acceleration, 1.2);
        // This payout is claimed by the ship rather than the Koule that
        // triggered the initial random color change.
        ball.x = ship.x + 12;
        ball.y = ship.y;
        engine.handleCollision(ship, ball);
        const totalMass = ship.mass + ball.mass;
        const totalAcceleration = ship.acceleration + ball.acceleration;
        engine.destroyObject(ball, "wall");
        close(ship.mass + ball.mass, totalMass);
        close(ship.acceleration + ball.acceleration, totalAcceleration);
        close(ship.mass, upgrade === "M" ? 4.8 : 4);
        close(ship.acceleration, upgrade === "A" ? 1.33 : 1.2);
        close(ball.mass, baseMass);
        close(ball.acceleration, 1.2);
        assert.equal(ball.upgrade, null);
        assert.equal(ball.live, false);
        assert.equal(ball.hasChangedColor, true);
        engine.changeKouleColor(ball, upgrade);
        engine.destroyObject(ball, "wall");
        engine.awardDestructionBonus(ball);
        close(ship.mass, upgrade === "M" ? 4.8 : 4);
        close(ship.acceleration, upgrade === "A" ? 1.33 : 1.2);
      }
    }
  }
});

test("a carrier keeps its mass and collision strength until destruction", () => {
  const { engine } = fixture();
  engine.random = () => { throw new Error("Theft does not need a random roll"); };
  const blue = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 300, y: 230 });
  const ordinary = engine.createGameObject({ type: "ball_small", x: 315, y: 230 });
  engine.handleCollision(blue, ordinary);
  close(blue.mass, 3.8);
  close(ordinary.mass, 3);
  close(blue.vx, -(3 / 3.8) * ORIGINAL_BUMP_SPEED);
  close(ordinary.vx, (3.8 / 3) * ORIGINAL_BUMP_SPEED);
  assert.equal(blue.upgrade, "M");
  assert.equal(ordinary.upgrade, null);
  assert.equal(engine.score, 0);
});

test("black holes absorb the physical mass carried by uncollected blue Koules", () => {
  for (const type of ["ball_small", "ball_large"]) {
    const { engine } = fixture();
    const hole = engine.createGameObject({ type: "hole", x: 400, y: 230 });
    const ball = engine.createGameObject({ type, upgrade: "M", x: hole.x, y: hole.y });
    const carriedMass = ball.mass;
    engine.random = () => { throw new Error("An already-changed Koule cannot drop again"); };
    engine.checkCollisions();
    close(hole.mass, 100 + carriedMass);
    assert.equal(ball.live, false);
    assert.equal(engine.balls.filter((obj) => obj.live).length, 0);
  }
});

test("destruction bonuses stack and remain specific to the credited pilot", () => {
  const { engine } = fixture();
  engine.playerCount = 2;
  const a = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const b = engine.createGameObject({ type: "rocket", playerId: 1, x: 550, y: 100 });
  for (const upgrade of ["M", "M", "A", "A"]) {
    const ball = engine.createGameObject({ type: "ball_small", upgrade, lastHitPlayerId: a.playerId, x: 120, y: 100 });
    engine.destroyObject(ball, "wall");
  }
  close(a.mass, 5.6);
  close(a.acceleration, 1.46);
  close(b.mass, 4);
  close(b.acceleration, 1.2);
  assert.equal(engine.score, 60);
});

test("real wall and hole deaths award the last pilot to hit a colored Koule", () => {
  for (const upgrade of ["M", "A"]) {
    for (const cause of ["wall", "hole"]) {
      const { engine } = fixture();
      engine.playerCount = 2;
      const pilots = [100, 600].map((x, playerId) => engine.createGameObject({ type: "rocket", playerId, x, y: 100, rotation: Math.PI / 2 }));
      const ball = engine.createGameObject({ type: "ball_small", upgrade, x: 120, y: 100 });
      for (const pilot of pilots) {
        ball.x = pilot.x + 20;
        ball.y = pilot.y;
        engine.handleCollision(pilot, ball);
        close(pilot.mass, 4);
        close(pilot.acceleration, 1.2);
        assert.equal(ball.upgrade, upgrade);
      }
      assert.equal(ball.lastHitPlayerId, 1);
      if (cause === "wall") {
        ball.x = 0;
        ball.y = 350;
        ball.vx = ball.vy = 0;
        engine.updatePhysics(PHYSICS_STEP);
      } else {
        const hole = engine.createGameObject({ type: "hole", x: 800, y: 600 });
        ball.x = hole.x;
        ball.y = hole.y;
        engine.handleCollision(hole, ball);
        close(hole.mass, 103); // The awarded mass bonus is transferred to the pilot.
      }
      assert.equal(ball.live, false);
      close(pilots[0].mass, 4);
      close(pilots[0].acceleration, 1.2);
      close(pilots[1].mass, upgrade === "M" ? 4.8 : 4);
      close(pilots[1].acceleration, upgrade === "A" ? 1.33 : 1.2);
      assert.equal(engine.score, cause === "wall" ? 15 : 20);
    }
  }
});

test("co-op credit survives a destruction color change and never pays an unrelated or dead pilot", () => {
  for (const lastHitPlayerId of [null, 0, 1]) {
    const { engine } = fixture();
    engine.playerCount = 2;
    const a = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
    const b = engine.createGameObject({ type: "rocket", playerId: 1, x: 600, y: 100 });
    const source = engine.createGameObject({ type: "ball_small", x: 400, y: 350, lastHitPlayerId });
    engine.random = () => 0.15;
    engine.destroyObject(source, "wall");
    const colored = engine.balls.find((ball) => ball.live);
    assert.equal(colored.lastHitPlayerId, lastHitPlayerId);
    close(a.mass, 4);
    close(b.mass, 4);
    if (lastHitPlayerId === 0) a.live = false;
    engine.destroyObject(colored, "wall");
    close(a.mass, 4);
    close(b.mass, lastHitPlayerId === 1 ? 4.8 : 4);
    assert.equal(engine.score, lastHitPlayerId === 1 ? 20 : 10);
    engine.destroyObject(colored, "wall");
    close(b.mass, lastHitPlayerId === 1 ? 4.8 : 4);
  }
});

test("destroyed colored Koules pay out once and never generate replacements", () => {
  const { engine } = fixture();
  const ship = emptyArena(engine);
  const ball = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 400, y: 350 });
  engine.random = () => { throw new Error("A colored ball must not roll another drop"); };
  engine.destroyObject(ball, "wall");
  engine.awardDestructionBonus(ball);
  engine.destroyObject(ball, "wall");
  close(ship.mass, 4.8);
  assert.equal(engine.score, 15);
  assert.equal(engine.balls.filter((obj) => obj.live && obj.upgrade).length, 0);
});

test("each Koule can change color only once and awards its bonus only on its final destruction", () => {
  for (const type of ["ball_small", "ball_large"]) {
    for (const upgrade of ["M", "A"]) {
      for (const firstCause of ["wall", "hole"]) {
        for (const finalCause of ["wall", "hole"]) {
          const { engine } = fixture();
          engine.gameState = "running";
          const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
          const original = engine.createGameObject({ type, x: 400, y: 350 });
          engine.random = () => upgrade === "M" ? 0.15 : 0.05;
          engine.destroyObject(original, firstCause);
          const colored = engine.balls.find((ball) => ball.live);
          assert.equal(colored.upgrade, upgrade);
          assert.equal(colored.hasChangedColor, true);
          close(ship.mass, 4);
          close(ship.acceleration, 1.2);
          const score = engine.score;
          engine.random = () => { throw new Error("A changed Koule cannot roll again"); };
          engine.destroyObject(colored, finalCause);
          engine.destroyObject(colored, finalCause);
          close(ship.mass, upgrade === "M" ? 4.8 : 4);
          close(ship.acceleration, upgrade === "A" ? 1.33 : 1.2);
          assert.equal(engine.balls.length, 2);
          assert.equal(engine.balls.filter((ball) => ball.live).length, 0);
          assert.equal(engine.score, score + 10 + (finalCause === "hole" ? 10 : 5));
          engine.checkGameState();
          assert.equal(engine.gameState, "levelComplete");
        }
      }
    }
  }
});

test("drops appear safely inside walls and outside the hole that absorbed their source", () => {
  for (const cause of ["wall", "hole"]) {
    const { engine } = fixture();
    engine.random = () => 0.15;
    const hole = engine.createGameObject({ type: "hole", x: 400, y: 350 });
    const ball = engine.createGameObject({ type: "ball_large", x: cause === "wall" ? 10 : hole.x, y: hole.y, vx: -1000 });
    engine.destroyObject(ball, cause);
    const pickup = engine.balls.find((obj) => obj.live);
    assert.equal(pickup.upgrade, "M");
    assert.ok(pickup.x > pickup.radius && pickup.x < WORLD.width - pickup.radius);
    assert.ok(engine.distance(pickup, hole) > pickup.radius + hole.radius);
    if (cause === "wall") assert.ok(pickup.vx > 0);
    else assert.equal(pickup.vx, 0);
    engine.updatePhysics(PHYSICS_STEP);
    engine.checkCollisions();
    assert.equal(pickup.live, true);
  }
});

test("letter balls count toward clearing the sector and can be destroyed without collection", () => {
  const { engine } = fixture();
  engine.random = () => 0.15;
  engine.gameState = "running";
  engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const ball = engine.createGameObject({ type: "ball_small", x: 400, y: 350 });
  engine.destroyObject(ball, "wall");
  engine.checkGameState();
  assert.equal(engine.gameState, "running");
  assert.equal(engine.snapshot().remainingBalls, 1);
  const pickup = engine.balls.find((obj) => obj.live);
  engine.destroyObject(pickup, "wall");
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.snapshot().remainingBalls, 0);
});

test("upgrade score can award an extra life, and restart retains both upgrade types", () => {
  const { engine } = fixture();
  engine.startGame({ playerCount: 1 });
  engine.score = 490;
  const ship = engine.rockets[0];
  const massBall = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 300, y: 300 });
  const accelBall = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 400, y: 300 });
  engine.destroyObject(massBall, "wall");
  engine.destroyObject(accelBall, "wall");
  assert.equal(engine.lives, 4);
  assert.equal(engine.nextLifeAt, 1000);
  engine.restartLevel();
  close(engine.rockets[0].mass, getStartingShipMass(1) + 0.8);
  close(engine.rockets[0].acceleration, 1.33);
  assert.equal(engine.score, 520);
  assert.equal(engine.lives, 4);
});

test("losing a shared life or starting a new mission resets mass and acceleration upgrades", () => {
  const { engine } = fixture();
  engine.startGame({ playerCount: 2 });
  for (const ship of engine.rockets) { ship.mass = 8; ship.acceleration = 2; ship.live = false; }
  engine.checkGameState();
  assert.equal(engine.lives, 2);
  assert.deepEqual(engine.rockets.map((ship) => [ship.mass, ship.acceleration]), [[getStartingShipMass(1), 1.2], [getStartingShipMass(1), 1.2]]);
  engine.rockets[0].mass = 10;
  engine.rockets[0].acceleration = 3;
  engine.persistUpgrades();
  engine.startGame({ playerCount: 1 });
  close(engine.rockets[0].mass, getStartingShipMass(1));
  close(engine.rockets[0].acceleration, 1.2);
});
