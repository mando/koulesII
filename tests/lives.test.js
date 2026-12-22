import test from "node:test";
import assert from "node:assert/strict";
import {
  GameEngine, PHYSICS_STEP, WORLD, SHIPS_PER_SECTOR, START_SHIELD_SECONDS, ARRIVAL_SHIELD_SECONDS,
} from "../src/game/GameEngine.js";
import { getStartingShipMass, SPAWN_WARNING_SECONDS } from "../src/game/progression.js";
import { selectKouleTarget } from "../src/game/steering.js";

function arena({ controlMode } = {}) {
  // Tests steer by setting controls.held, and queue rotate-mode flips in flips.count.
  const controls = { held: {} };
  const flips = { count: 0 };
  const input = {
    resetKeys() {},
    getControls() { return controls.held; },
    consumeReversePresses() { const { count } = flips; flips.count = 0; return count; },
  };
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const sounds = [];
  const engine = new GameEngine(input, { playSound(name) { sounds.push(name); } }, random);
  if (controlMode) engine.setControlMode(controlMode);
  engine.startGame();
  return { engine, controls, flips, sounds };
}

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should equal ${expected}`);
}

function run(engine, seconds) {
  for (let i = 0; i < Math.round(seconds / PHYSICS_STEP); i++) engine.update(PHYSICS_STEP);
}

// Remove the opening crowd so a test controls every contact.
function emptyField(engine) {
  engine.balls.forEach((ball) => { ball.live = false; });
  return engine.createGameObject({ type: "ball_small", x: 60, y: 60 }); // Keeps the sector open.
}

const shipArrivals = (engine) => engine.pendingSpawns.filter((spawn) => spawn.type === "rocket");

test("the pilot starts each sector, restart, and mission with five ships", () => {
  const { engine } = arena();
  assert.equal(SHIPS_PER_SECTOR, 5);
  assert.equal(engine.ships, 5);
  assert.equal(engine.snapshot().ships, 5);
  engine.ships = 2;
  engine.restartLevel();
  assert.equal(engine.ships, 5);
  engine.ships = 1;
  engine.gameState = "levelComplete";
  engine.nextLevel();
  assert.equal(engine.ships, 5);
  engine.ships = 3;
  engine.startGame();
  assert.equal(engine.ships, 5);
  assert.equal(engine.score, 0);
  assert.equal(engine.level, 1);
});

test("a wreck costs one ship, and the next arrives in a warning ring with base stats", () => {
  const { engine } = arena();
  const events = [];
  engine.on("shipLost", (event) => events.push(event));
  engine.on("shipArrived", (event) => events.push({ arrived: event }));
  const lost = engine.ship;
  engine.destroyObject(lost, "wall");
  assert.deepEqual(events, [{ ships: 4 }]);
  assert.equal(engine.ships, 4);
  assert.deepEqual(shipArrivals(engine).map(({ remaining }) => remaining), [SPAWN_WARNING_SECONDS]);
  run(engine, SPAWN_WARNING_SECONDS - 0.1);
  assert.equal(engine.gameState, "running");
  assert.equal(engine.ship, lost);
  assert.equal(lost.live, false);
  run(engine, 0.2);
  const replacement = engine.ship;
  assert.notEqual(replacement, lost);
  assert.equal(replacement.live, true);
  assert.deepEqual(engine.objects.filter((obj) => obj.type === "rocket"), [replacement]); // The wreck is gone.
  assert.equal(engine.ships, 4); // Landing does not cost another ship.
  assert.deepEqual(events.at(-1), { arrived: { ships: 4 } });
  close(replacement.mass, getStartingShipMass(1));
  assert.equal(replacement.acceleration, 1.2);
  assert.ok(replacement.shield > ARRIVAL_SHIELD_SECONDS - 0.2 && replacement.shield <= ARRIVAL_SHIELD_SECONDS);
});

test("a ship waiting in its arrival ring keeps the sector alive", () => {
  const { engine } = arena();
  engine.destroyObject(engine.ship, "wall");
  assert.equal(engine.ship.live, false);
  run(engine, SPAWN_WARNING_SECONDS / 2);
  assert.equal(engine.gameState, "running");
  run(engine, SPAWN_WARNING_SECONDS / 2 + 0.05);
  assert.equal(engine.ship.live, true);
  assert.equal(engine.gameState, "running");
});

test("losing every ship loses the sector, bills 100 points, and retries with five ships", () => {
  const { engine, sounds } = arena();
  const losses = [];
  engine.on("sectorLost", (event) => losses.push(event));
  engine.level = 4;
  engine.score = 640;
  engine.ships = 1;
  engine.queueReinforcement("ball_small");
  engine.destroyObject(engine.ship, "wall");
  engine.update(PHYSICS_STEP);
  assert.equal(engine.gameState, "sectorLost");
  assert.equal(engine.score, 540);
  assert.equal(engine.pendingSpawns.length, 0);
  assert.equal(losses.length, 1);
  assert.equal(losses[0].penalty, 100);
  assert.equal(losses[0].score, 540);
  assert.equal(losses[0].ships, 0);
  assert.equal(sounds.at(-1), "shipExplode"); // The interface plays the sector-lost jingle.
  run(engine, 1);
  assert.equal(losses.length, 1); // The loss is charged once, and the arena stays frozen.
  assert.equal(engine.score, 540);
  engine.restartLevel();
  assert.equal(engine.gameState, "running");
  assert.equal(engine.level, 4);
  assert.equal(engine.score, 540);
  assert.equal(engine.ships, 5);
  assert.ok(engine.ship.live && engine.ship.shield === START_SHIELD_SECONDS);
  assert.equal(engine.balls.filter((ball) => ball.live).length, engine.sectorPlan.initialSmall + engine.sectorPlan.initialHeavy);
});

test("the sector-loss bill never takes the score below zero", () => {
  for (const [score, expected] of [[0, 0], [60, 0], [100, 0], [250, 150]]) {
    const { engine } = arena();
    engine.score = score;
    engine.ships = 1;
    engine.destroyObject(engine.ship, "wall");
    engine.checkGameState();
    assert.equal(engine.gameState, "sectorLost");
    assert.equal(engine.score, expected);
  }
});

test("clearing a sector pays 100 plus 20 for every ship left, including a ship still arriving", () => {
  for (const [ships, arriving, bonus] of [[5, false, 200], [3, false, 160], [3, true, 160]]) {
    const { engine } = arena();
    const cleared = [];
    engine.on("levelComplete", (event) => cleared.push(event));
    if (arriving) engine.destroyObject(engine.ship, "wall");
    engine.ships = ships; // Restore the count the wreck above just spent.
    engine.balls.forEach((ball) => { ball.live = false; });
    engine.update(PHYSICS_STEP);
    assert.equal(engine.gameState, "levelComplete");
    assert.equal(engine.score, bonus);
    assert.deepEqual(
      { sectorBonus: cleared[0].sectorBonus, shipsLeft: cleared[0].shipsLeft, shipBonus: cleared[0].shipBonus },
      { sectorBonus: 100, shipsLeft: ships, shipBonus: ships * 20 },
    );
  }
});

test("restarting by choice costs the loss bill and restores five ships and base stats", () => {
  const { engine } = arena();
  engine.score = 450;
  engine.ships = 2;
  engine.ship.mass += 0.8;
  engine.ship.acceleration = 1.33;
  assert.equal(engine.abandonSector(), 100);
  assert.equal(engine.score, 350);
  assert.equal(engine.gameState, "running");
  assert.equal(engine.ships, 5);
  close(engine.ship.mass, getStartingShipMass(1));
  assert.equal(engine.ship.acceleration, 1.2);
  for (const state of ["paused", "levelComplete", "sectorLost", "menu"]) {
    engine.gameState = state;
    engine.ships = 1;
    assert.equal(engine.abandonSector(), 0);
    assert.equal(engine.score, 350);
    assert.equal(engine.ships, 1);
    assert.equal(engine.gameState, state);
  }
});

test("balls ignore a shielded ship until it thrusts, then hunt it at once", () => {
  const { engine, controls } = arena();
  const ship = engine.ship;
  const ball = emptyField(engine);
  assert.equal(ship.shield, START_SHIELD_SECONDS);
  assert.equal(selectKouleTarget(ship), null);
  run(engine, 1);
  close(ship.shield, START_SHIELD_SECONDS - 1, 1e-6);
  assert.equal(selectKouleTarget(ship), null);
  // With no unshielded ship, balls fall back toward the center.
  const before = Math.hypot(ball.x - WORLD.width / 2, ball.y - WORLD.height / 2);
  run(engine, 0.5);
  assert.ok(Math.hypot(ball.x - WORLD.width / 2, ball.y - WORLD.height / 2) < before);
  controls.held = { up: true };
  engine.update(PHYSICS_STEP);
  assert.equal(ship.shield, 0);
  assert.equal(selectKouleTarget(ship), ship);
  controls.held = {};
  run(engine, 1);
  assert.equal(ship.shield, 0); // Gone for good once dropped.
});

test("an untouched shield runs out after four seconds at sector start and eight after arriving", () => {
  // The source's 100 and 200 ticks at 25 Hz.
  assert.equal(START_SHIELD_SECONDS, 4);
  assert.equal(ARRIVAL_SHIELD_SECONDS, 8);
  const { engine } = arena();
  emptyField(engine);
  run(engine, 4 - 0.1);
  assert.ok(engine.ship.shield > 0);
  run(engine, 0.2);
  assert.equal(engine.ship.shield, 0);
  engine.destroyObject(engine.ship, "hole");
  run(engine, SPAWN_WARNING_SECONDS + PHYSICS_STEP);
  run(engine, 8 - 0.1);
  assert.ok(engine.ship.shield > 0);
  run(engine, 0.2);
  assert.equal(engine.ship.shield, 0);
});

test("only engine thrust drops the shield: turning and braking keep it", () => {
  for (const [mode, keys, kept] of [
    ["direct", { up: true }, false], ["direct", { left: true }, false], ["direct", { down: true, right: true }, false],
    ["direct", { brake: true }, true], ["direct", { left: true, right: true }, true],
    ["rotate", { up: true }, false], ["rotate", { down: true }, false],
    ["rotate", { left: true }, true], ["rotate", { right: true, brake: true }, true],
  ]) {
    const { engine, controls } = arena({ controlMode: mode });
    emptyField(engine);
    controls.held = keys;
    engine.update(PHYSICS_STEP);
    assert.equal(engine.ship.shield > 0, kept, `${mode} ${JSON.stringify(keys)}`);
  }
});

test("a shielded ship holds still when bumped and the ball takes the whole bump", () => {
  const results = {};
  for (const shield of [START_SHIELD_SECONDS, 0]) {
    const { engine } = arena();
    emptyField(engine);
    const ship = engine.ship;
    Object.assign(ship, { x: 480, y: 360, vx: 0, vy: 0, rotation: Math.PI / 2, shield });
    const ball = engine.createGameObject({ type: "ball_small", x: 480 + 20, y: 360 });
    engine.handleCollision(ship, ball);
    results[shield] = { ship: { x: ship.x, vx: ship.vx, vy: ship.vy }, ball: { x: ball.x, vx: ball.vx } };
  }
  const shielded = results[START_SHIELD_SECONDS];
  const open = results[0];
  assert.deepEqual(shielded.ship, { x: 480, vx: 0, vy: 0 });
  assert.ok(open.ship.x < 480 && open.ship.vx < 0);
  assert.ok(shielded.ball.x > open.ball.x); // The ball also takes the ship's share of separation.
  close(shielded.ball.vx, open.ball.vx); // The kick it receives is unchanged.
});

test("a shield does not protect against walls or holes, and still collects letters", () => {
  const { engine } = arena();
  emptyField(engine);
  // Keep the hole off the remaining ball's path to the center.
  const ship = Object.assign(engine.ship, { x: 800, y: 150 });
  const letter = engine.createGameObject({ type: "ball_small", upgrade: "M", x: ship.x + 12, y: ship.y });
  engine.handleCollision(ship, letter);
  assert.equal(letter.upgrade, null);
  close(ship.mass, getStartingShipMass(1) + 0.8);
  assert.ok(ship.shield > 0);
  const hole = engine.createGameObject({ type: "hole", x: ship.x, y: ship.y + 20 });
  engine.handleCollision(ship, hole);
  assert.equal(ship.live, false);
  assert.equal(engine.ships, 4);
  run(engine, SPAWN_WARNING_SECONDS + PHYSICS_STEP);
  const next = engine.ship;
  // Whatever its heading, the hull now reaches the wall.
  Object.assign(next, { x: 2, vx: -1 });
  engine.update(PHYSICS_STEP);
  assert.equal(next.live, false);
  assert.equal(engine.ships, 3);
});

test("an arriving ship lands even when a ball drifts onto its ring, and shoves the ball off", () => {
  const { engine } = arena();
  emptyField(engine);
  engine.destroyObject(engine.ship, "wall");
  const [ring] = shipArrivals(engine);
  run(engine, SPAWN_WARNING_SECONDS - 0.05);
  const intruder = engine.createGameObject({ type: "ball_small", x: ring.x + 10, y: ring.y });
  run(engine, 0.1);
  const ship = engine.ship;
  assert.equal(ship.live, true);
  close(ship.x, ring.x, 1e-9);
  close(ship.y, ring.y, 1e-9);
  assert.equal(ship.vx, 0);
  assert.equal(ship.vy, 0);
  assert.ok(intruder.live);
  assert.ok(engine.distance(ship, intruder) > 10);
});

test("flips pressed while waiting for a ship are dropped before it arrives", () => {
  const { engine, flips } = arena({ controlMode: "rotate" });
  emptyField(engine);
  engine.destroyObject(engine.ship, "wall");
  flips.count = 3;
  run(engine, SPAWN_WARNING_SECONDS / 2);
  assert.equal(flips.count, 0);
  run(engine, SPAWN_WARNING_SECONDS / 2 + PHYSICS_STEP);
  const ship = engine.ship;
  const heading = ship.rotation;
  engine.update(PHYSICS_STEP);
  close(ship.rotation, heading, 1e-9); // No queued half-turn fired on arrival.
  assert.ok(ship.shield > 0);
});

test("only ball rings count toward the balls left", () => {
  const { engine } = arena();
  const live = engine.balls.filter((ball) => ball.live).length;
  engine.destroyObject(engine.ship, "wall");
  engine.queueReinforcement("hole");
  assert.equal(engine.snapshot().remainingBalls, live);
  engine.queueReinforcement("ball_large");
  assert.equal(engine.snapshot().remainingBalls, live + 1);
});
