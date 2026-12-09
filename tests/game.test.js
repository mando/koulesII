import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP, WORLD } from "../src/game/GameEngine.js";
import { getStartingShipMass } from "../src/game/progression.js";
import { getContact } from "../src/game/collisions.js";

const WORLD_SCALE = WORLD.width / 640;
const BASE_CRUISE_SPEED = 120 * WORLD_SCALE;
const ORIGINAL_BUMP_SPEED = 20 * 25 * WORLD_SCALE / 0.8;

function fixture(controlMode) {
  const controls = {};
  const input = { resetKeys() {}, getPlayerControls(id) { return controls[id] || {}; } };
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const engine = new GameEngine(input, { playSound() {} }, random);
  if (controlMode) engine.setControlMode(controlMode);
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
  const a = fixture("rotate");
  const rocketA = emptyArena(a.engine);
  a.controls[0] = { up: true, right: true };
  for (let i = 0; i < 120; i++) a.engine.update(1 / 120);
  for (const fps of [1, 2, 5, 10, 60, 144]) {
    const b = fixture("rotate");
    const rocketB = emptyArena(b.engine);
    b.controls[0] = { up: true, right: true };
    for (let i = 0; i < fps; i++) b.engine.update(1 / fps);
    close(rocketB.rotation, 250 * Math.PI / 180);
    for (const key of ["x", "y", "vx", "vy", "rotation"]) close(rocketA[key], rocketB[key]);
  }
});

test("forward thrust follows heading and has the same acceleration at any mass", () => {
  const { engine, controls } = fixture("rotate");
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
  const { engine, controls } = fixture("rotate");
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
  const { engine, controls } = fixture("rotate");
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
  const { engine, controls } = fixture("rotate");
  const rocket = emptyArena(engine);
  controls[0] = { down: true };
  engine.processInput(0.5);
  engine.pause();
  engine.resume();
  engine.processInput(0.5);
  close(rocket.rotation, 0);
});

test("direct steering is the default: each key or diagonal points the ship that way and thrusts", () => {
  const thrust = BASE_CRUISE_SPEED * -Math.log(0.8) * 25;
  const headings = [
    [{ up: true }, 0], [{ up: true, right: true }, 1], [{ right: true }, 2], [{ down: true, right: true }, 3],
    [{ down: true }, 4], [{ down: true, left: true }, 5], [{ left: true }, 6], [{ up: true, left: true }, 7],
  ];
  for (const [keys, eighths] of headings) {
    const { engine, controls } = fixture();
    assert.equal(engine.controlMode, "direct");
    const rocket = emptyArena(engine);
    rocket.rotation = 2; // Any previous heading is replaced at once.
    controls[0] = keys;
    engine.processInput(1 / 25);
    close(rocket.rotation, eighths * Math.PI / 4);
    close(rocket.fx / rocket.mass, Math.sin(eighths * Math.PI / 4) * thrust);
    close(rocket.fy / rocket.mass, -Math.cos(eighths * Math.PI / 4) * thrust);
    assert.equal(rocket.thrusting, true);
  }
});

test("direct steering keeps the last heading on release, and opposing keys cancel", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  controls[0] = { right: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI / 2);
  for (const keys of [{}, { left: true, right: true }, { up: true, down: true }, { up: true, down: true, left: true, right: true }]) {
    controls[0] = keys;
    engine.processInput(1 / 25);
    close(rocket.rotation, Math.PI / 2);
    assert.equal(rocket.thrusting, false);
    close(rocket.fx, 0);
    close(rocket.fy, 0);
  }
  controls[0] = { up: true, down: true, left: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI * 1.5);
  assert.equal(rocket.thrusting, true);
});

test("direct steering reverses instantly and matches the original keyboard movement trace", () => {
  for (const steps of [[1 / 25], [0.01, 0.01, 0.01, 0.01], [0.001, 0.039]]) {
    const { engine, controls } = fixture();
    const rocket = engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360 });
    let originalX = rocket.x;
    let originalVelocity = 0;
    for (const [thrust, ticks] of [[1, 12], [-1, 9], [0, 6], [1, 8]]) {
      controls[0] = thrust > 0 ? { right: true } : thrust < 0 ? { left: true } : {};
      for (let tick = 0; tick < ticks; tick++) {
        // Source keyboard mode: rotation snaps to the key's direction, then accel().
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

test("frame rate does not change direct-steering movement", () => {
  const a = fixture();
  const rocketA = emptyArena(a.engine);
  a.controls[0] = { up: true, right: true };
  for (let i = 0; i < 120; i++) a.engine.update(1 / 120);
  for (const fps of [1, 2, 5, 10, 60, 144]) {
    const b = fixture();
    const rocketB = emptyArena(b.engine);
    b.controls[0] = { up: true, right: true };
    for (let i = 0; i < fps; i++) b.engine.update(1 / fps);
    for (const key of ["x", "y", "vx", "vy", "rotation"]) close(rocketA[key], rocketB[key]);
  }
});

test("down presses made while steering directly never flip the ship after switching to rotate", () => {
  const controls = {};
  const reversePresses = [0];
  const input = {
    resetKeys() {},
    getPlayerControls(id) { return controls[id] || {}; },
    consumeReversePresses(id) { const count = reversePresses[id] || 0; reversePresses[id] = 0; return count; },
  };
  const engine = new GameEngine(input, null, () => 0.5);
  const rocket = engine.createGameObject({ type: "rocket", playerId: 0, x: 480, y: 360 });
  controls[0] = { down: true };
  reversePresses[0] = 1;
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI);
  engine.setControlMode("rotate");
  controls[0] = {};
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI);
  controls[0] = { down: true };
  reversePresses[0] = 1;
  engine.processInput(1 / 25);
  close(rocket.rotation, 0);
});

test("unknown control modes fall back to direct steering", () => {
  const { engine } = fixture("rotate");
  assert.equal(engine.controlMode, "rotate");
  engine.setControlMode("joystick");
  assert.equal(engine.controlMode, "direct");
  engine.startGame({ playerCount: 1 });
  engine.setControlMode("rotate");
  engine.startGame({ playerCount: 2 });
  assert.equal(engine.controlMode, "rotate"); // A setting, not mission state.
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
  const { engine, controls } = fixture("rotate");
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
    const { engine, controls } = fixture("rotate");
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
      const { engine, controls } = fixture("rotate");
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
  const { engine, controls } = fixture("rotate");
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
  engine.random = () => 0.999; // No letter returns from these knockouts.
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

test("a fast ball cannot tunnel through a black hole", () => {
  const { engine } = fixture();
  emptyArena(engine);
  const ball = engine.createGameObject({ type: "ball_small", x: 300, y: 300, vx: 24000 });
  engine.createGameObject({ type: "hole", x: 450, y: 300 });
  engine.update(PHYSICS_STEP);
  assert.equal(ball.live, false);
  assert.equal(engine.score, 10);
});

test("level progression awards a single bonus and starts each pilot with base stats", () => {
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
  engine.rockets.forEach((rocket) => close(rocket.mass, getStartingShipMass(2)));
  assert.deepEqual(engine.rockets.map((rocket) => rocket.acceleration), [1.2, 1.2]);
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

