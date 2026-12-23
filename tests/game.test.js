import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP, WORLD, GRAVITY_REACH } from "../src/game/GameEngine.js";
import { getSectorPlan, getStartingShipMass } from "../src/game/progression.js";
import { getContact } from "../src/game/collisions.js";

const WORLD_SCALE = WORLD.width / 640;
const BASE_CRUISE_SPEED = 120 * WORLD_SCALE;
const ORIGINAL_BUMP_SPEED = 20 * 25 * WORLD_SCALE / 0.8;

function fixture(controlMode) {
  // Tests steer by setting controls.held.
  const controls = { held: {} };
  const input = { resetKeys() {}, getControls() { return controls.held; } };
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const engine = new GameEngine(input, { playSound() {} }, random);
  if (controlMode) engine.setControlMode(controlMode);
  return { engine, controls };
}

function emptyArena(engine) {
  engine.clearGame();
  engine.gameState = "running";
  const rocket = engine.createGameObject({ type: "rocket", x: 150, y: 350 });
  engine.createGameObject({ type: "ball_small", x: 550, y: 400 });
  return rocket;
}

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should equal ${expected}`);
}

test("the ship spawns clear of balls and walls", () => {
  for (let run = 0; run < 5; run++) {
    const { engine } = fixture();
    for (let skip = 0; skip < run; skip++) engine.random();
    engine.startGame();
    assert.equal(engine.objects.filter((obj) => obj.type === "rocket").length, 1);
    assert.equal(engine.ship.type, "rocket");
    assert.equal(engine.balls.length, 4);
    assert.equal(engine.holes.length, 0);
    assert.ok(engine.balls.every((ball) => ball.type === "ball_small"));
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
  a.controls.held = { up: true, right: true };
  for (let i = 0; i < 120; i++) a.engine.update(1 / 120);
  for (const fps of [1, 2, 5, 10, 60, 144]) {
    const b = fixture("rotate");
    const rocketB = emptyArena(b.engine);
    b.controls.held = { up: true, right: true };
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
  controls.held = { up: true };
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
  controls.held = { left: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, 1 - Math.PI / 18);
  close(rocket.fx, 0);
  close(rocket.fy, 0);
  assert.equal(rocket.thrusting, false);
  controls.held = { right: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, 1);
  close(rocket.fx, 0);
  close(rocket.fy, 0);
});

test("down flips once while held, thrusts backward, and flips again on the next press", () => {
  const { engine, controls } = fixture("rotate");
  const rocket = emptyArena(engine);
  rocket.vx = 2;
  controls.held = { down: true };
  for (let i = 0; i < 10; i++) engine.processInput(0.5);
  close(rocket.rotation, Math.PI);
  close(rocket.fx, 0);
  close(rocket.fy / rocket.mass, BASE_CRUISE_SPEED * -Math.log(0.8) * 25);
  close(rocket.vx, 2); // Flipping preserves existing momentum.
  assert.equal(rocket.thrusting, true);
  controls.held = {};
  engine.processInput(0.5);
  close(rocket.fy, 0);
  controls.held = { down: true };
  engine.processInput(0.5);
  close(rocket.rotation, 0);
  close(rocket.fy / rocket.mass, -BASE_CRUISE_SPEED * -Math.log(0.8) * 25);
});

test("a reverse press after pause still flips the ship", () => {
  const { engine, controls } = fixture("rotate");
  const rocket = emptyArena(engine);
  controls.held = { down: true };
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
    controls.held = keys;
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
  controls.held = { right: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI / 2);
  for (const keys of [{}, { left: true, right: true }, { up: true, down: true }, { up: true, down: true, left: true, right: true }]) {
    controls.held = keys;
    engine.processInput(1 / 25);
    close(rocket.rotation, Math.PI / 2);
    assert.equal(rocket.thrusting, false);
    close(rocket.fx, 0);
    close(rocket.fy, 0);
  }
  controls.held = { up: true, down: true, left: true };
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI * 1.5);
  assert.equal(rocket.thrusting, true);
});

test("direct steering reverses instantly and matches the original keyboard movement trace", () => {
  for (const steps of [[1 / 25], [0.01, 0.01, 0.01, 0.01], [0.001, 0.039]]) {
    const { engine, controls } = fixture();
    const rocket = engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    let originalX = rocket.x;
    let originalVelocity = 0;
    for (const [thrust, ticks] of [[1, 12], [-1, 9], [0, 6], [1, 8]]) {
      controls.held = thrust > 0 ? { right: true } : thrust < 0 ? { left: true } : {};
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
  a.controls.held = { up: true, right: true };
  for (let i = 0; i < 120; i++) a.engine.update(1 / 120);
  for (const fps of [1, 2, 5, 10, 60, 144]) {
    const b = fixture();
    const rocketB = emptyArena(b.engine);
    b.controls.held = { up: true, right: true };
    for (let i = 0; i < fps; i++) b.engine.update(1 / fps);
    for (const key of ["x", "y", "vx", "vy", "rotation"]) close(rocketA[key], rocketB[key]);
  }
});

test("down presses made while steering directly never flip the ship after switching to rotate", () => {
  const controls = { held: {} };
  let reversePresses = 0;
  const input = {
    resetKeys() {},
    getControls() { return controls.held; },
    consumeReversePresses() { const count = reversePresses; reversePresses = 0; return count; },
  };
  const engine = new GameEngine(input, null, () => 0.5);
  const rocket = engine.createGameObject({ type: "rocket", x: 480, y: 360 });
  controls.held = { down: true };
  reversePresses = 1;
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI);
  engine.setControlMode("rotate");
  controls.held = {};
  engine.processInput(1 / 25);
  close(rocket.rotation, Math.PI);
  controls.held = { down: true };
  reversePresses = 1;
  engine.processInput(1 / 25);
  close(rocket.rotation, 0);
});

test("unknown control modes fall back to direct steering", () => {
  const { engine } = fixture("rotate");
  assert.equal(engine.controlMode, "rotate");
  engine.setControlMode("joystick");
  assert.equal(engine.controlMode, "direct");
  engine.startGame();
  engine.setControlMode("rotate");
  engine.startGame();
  assert.equal(engine.controlMode, "rotate"); // A setting, not mission state.
});

test("braking slows momentum and pause freezes the simulation", () => {
  const { engine, controls } = fixture();
  const rocket = emptyArena(engine);
  rocket.vx = 5;
  controls.held = { brake: true };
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
  controls.held = { up: true };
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
    const rocket = engine.createGameObject({ type: "rocket", x: 480, y: 360 });
    let originalX = rocket.x;
    let originalVelocity = 0;
    for (const [thrust, ticks] of [[1, 12], [0, 7], [-1, 9], [0, 6], [1, 8]]) {
      rocket.rotation = thrust < 0 ? Math.PI * 1.5 : Math.PI / 2;
      controls.held = { up: thrust !== 0 };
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
      const rocket = engine.createGameObject({ type: "rocket", x: 480, y: 360, mass, acceleration, rotation: Math.PI / 2 });
      controls.held = { up: true };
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
  controls.held = { right: true };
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
  a.controls.held = b.controls.held = { up: true };
  rocketA.vx = rocketB.vx = 600;
  a.engine.processInput(PHYSICS_STEP);
  a.engine.updatePhysics(PHYSICS_STEP);
  for (let i = 0; i < 8; i++) {
    b.engine.processInput(PHYSICS_STEP / 8);
    b.engine.updatePhysics(PHYSICS_STEP / 8);
  }
  for (const key of ["x", "y", "vx", "vy"]) close(rocketA[key], rocketB[key]);
});

// The acceleration gravity gives one object, in original pixels a tick per tick.
function gravityOn(engine, obj) {
  const pull = engine.collectPulls().get(obj) ?? { x: 0, y: 0 };
  const unit = engine.tickForce(1, obj.mass);
  return { x: pull.x / unit, y: pull.y / unit };
}

test("ordinary holes pull ships and balls alike, only within reach, and never move", () => {
  const { engine } = fixture();
  const rocket = emptyArena(engine);
  engine.sectorPlan = getSectorPlan(21);
  const reach = GRAVITY_REACH * WORLD_SCALE;
  const hole = engine.createGameObject({ type: "hole", x: 500, y: 350 });
  Object.assign(rocket, { x: hole.x - reach / 2, y: hole.y });
  const ball = engine.createGameObject({ type: "ball_large", x: hole.x + reach / 2, y: hole.y });
  const far = engine.createGameObject({ type: "ball_small", x: hole.x, y: hole.y + reach });
  close(gravityOn(engine, rocket).x, 0.3);
  close(gravityOn(engine, ball).x, -0.3);
  assert.deepEqual(gravityOn(engine, far), { x: 0, y: 0 });
  rocket.shield = 1;
  assert.deepEqual(gravityOn(engine, rocket), { x: 0, y: 0 });
  engine.updatePhysics(1 / 25);
  assert.deepEqual([hole.x, hole.y], [500, 350]);
});

test("a ship can always out-thrust crowded holes, even beside a magnet", () => {
  const { engine } = fixture();
  const rocket = emptyArena(engine);
  engine.sectorPlan = getSectorPlan(99);
  Object.assign(rocket, { x: 480, y: 360 });
  for (const dy of [-40, 0, 40]) engine.createGameObject({ type: "hole", x: 530, y: 360 + dy });
  const crowd = gravityOn(engine, rocket);
  assert.ok(Math.hypot(crowd.x, crowd.y) <= 0.6 + 1e-9);
  engine.createGameObject({ type: "magnet", x: 530, y: 400 });
  const both = gravityOn(engine, rocket);
  assert.ok(Math.hypot(both.x, both.y) <= 0.96 + 1e-9);
});

test("heavy balls start out rare at sector 14 and reach the original rate by sector 30", () => {
  const roll = (n) => getSectorPlan(n).reinforcements.find(({ type }) => type === "ball_large").roll;
  const original = (n) => 700 + Math.floor((111 - n) / 3) + Math.floor(2024 / (n - 1));
  assert.equal(roll(14), Math.round(original(14) * 2.5));
  assert.equal(roll(22), Math.round(original(22) * 1.75));
  for (const n of [30, 50, 99]) assert.equal(roll(n), original(n));
});

test("hole gravity grows from sector 7 to 21, and few holes can be open at once", () => {
  assert.deepEqual([7, 14, 21, 99].map((n) => Number(getSectorPlan(n).gravity.toFixed(2))), [0.3, 0.45, 0.6, 0.6]);
  assert.equal(getSectorPlan(100).gravity, 0);
  const limit = (n) => getSectorPlan(n).reinforcements.find(({ type }) => type === "hole").limit;
  assert.deepEqual([7, 16, 21, 99].map(limit), [4, 4, 5, 8]);
});

test("both ball sizes chase the living ship, and head for the center once it is wrecked", () => {
  for (const type of ["ball_small", "ball_large"]) {
    const { engine } = fixture();
    const ship = engine.createGameObject({ type: "rocket", x: 700, y: WORLD.height / 2 });
    const ball = engine.createGameObject({ type, x: 600, y: WORLD.height / 2 });
    engine.updatePhysics(1 / 25);
    close(ball.vx, 24 * WORLD_SCALE);
    ship.live = false;
    ball.vx = ball.vy = 0;
    engine.updatePhysics(1 / 25);
    close(ball.vx, -24 * WORLD_SCALE);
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
  const small = engine.createGameObject({ type: "ball_small", x: 8 * WORLD_SCALE, y: 100, vx: -300 });
  const large = engine.createGameObject({ type: "ball_large", x: 16 * WORLD_SCALE, y: 200, vx: -300 });
  engine.updatePhysics(PHYSICS_STEP);
  assert.equal(small.live, false);
  assert.equal(large.live, false);
  assert.equal(engine.score, 15);
});

test("collisions apply original mass-ratio repulsion without transferring mass", () => {
  for (const speed of [0, 100]) {
    const { engine } = fixture();
    const ship = engine.createGameObject({ type: "rocket", x: 100, y: 100, vx: speed, rotation: Math.PI / 2 });
    const ball = engine.createGameObject({ type: "ball_small", x: 100 + 20 * WORLD_SCALE, y: 100 });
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
  // Inspectors have equal masses and never move on their own.
  const a = engine.createGameObject({ type: "inspector", x: 280, y: 230 });
  const b = engine.createGameObject({ type: "inspector", x: 300, y: 230 });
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
      type: "rocket", x: WORLD.width - 110 * WORLD_SCALE, y: WORLD.height / 2,
      mass, baseMass: mass, vx: BASE_CRUISE_SPEED, rotation: Math.PI / 2,
    });
    const ball = engine.createGameObject({
      type: "ball_small", x: WORLD.width - 90 * WORLD_SCALE, y: ship.y, vx: -BASE_CRUISE_SPEED,
    });
    engine.handleCollision(ship, ball);
    for (let i = 0; i < 60; i++) engine.update(PHYSICS_STEP);
    assert.equal(ball.live, !assisted);
    assert.equal(ship.live, true);
    // The bump, then the wall knockout, sector bonus, and 20 points for each
    // of the five ships left.
    assert.equal(engine.score, 1 + (assisted ? 5 + 100 + 5 * 20 : 0));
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

test("level progression awards a single bonus and starts the next sector with base stats and two more ships", () => {
  const { engine } = fixture();
  engine.startGame();
  engine.ship.mass += 1.6;
  engine.ship.acceleration = 1.46;
  engine.ships = 2;
  engine.score = 425;
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.update(PHYSICS_STEP);
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.score, 425 + 100 + 2 * 20);
  engine.update(0.1);
  assert.equal(engine.score, 565);
  engine.nextLevel();
  assert.equal(engine.level, 2);
  assert.equal(engine.score, 565);
  assert.equal(engine.ships, 4);
  close(engine.ship.mass, getStartingShipMass(2));
  assert.equal(engine.ship.acceleration, 1.2);
});

