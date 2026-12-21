import test from "node:test";
import assert from "node:assert/strict";
import {
  GameEngine, PHYSICS_STEP, WORLD, SHIPS_PER_SECTOR, START_SHIELD_SECONDS, ARRIVAL_SHIELD_SECONDS,
} from "../src/game/GameEngine.js";
import { getStartingShipMass, SPAWN_WARNING_SECONDS } from "../src/game/progression.js";
import { selectKouleTarget } from "../src/game/steering.js";

function arena({ crew = 1, controlMode } = {}) {
  const controls = {};
  const flips = {};
  const input = {
    resetKeys() {},
    getPlayerControls(id) { return controls[id] || {}; },
    consumeReversePresses(id) { const count = flips[id] || 0; flips[id] = 0; return count; },
  };
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const sounds = [];
  const engine = new GameEngine(input, { playSound(name) { sounds.push(name); } }, random);
  if (controlMode) engine.setControlMode(controlMode);
  engine.startGame({ playerCount: crew });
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

test("every pilot starts each sector, restart, and mission with five ships", () => {
  for (let crew = 1; crew <= 5; crew++) {
    const { engine } = arena({ crew });
    assert.equal(SHIPS_PER_SECTOR, 5);
    assert.deepEqual(engine.ships, Array(crew).fill(5));
    assert.deepEqual(engine.snapshot().ships, engine.ships);
    assert.notEqual(engine.snapshot().ships, engine.ships); // A copy, not live state.
    engine.ships[0] = 2;
    engine.restartLevel();
    assert.deepEqual(engine.ships, Array(crew).fill(5));
    engine.ships[0] = 1;
    engine.gameState = "levelComplete";
    engine.nextLevel();
    assert.deepEqual(engine.ships, Array(crew).fill(5));
    engine.ships[0] = 3;
    engine.startGame({ playerCount: crew });
    assert.deepEqual(engine.ships, Array(crew).fill(5));
    assert.equal(engine.score, 0);
    assert.equal(engine.level, 1);
  }
});

test("a wreck costs that pilot one ship while the rest of the crew flies on", () => {
  const { engine } = arena({ crew: 3 });
  const events = [];
  engine.on("shipLost", (event) => events.push(event));
  engine.on("shipArrived", (event) => events.push({ arrived: event }));
  const [lost, ...others] = engine.rockets;
  engine.destroyObject(lost, "wall");
  assert.deepEqual(events, [{ playerId: 0, ships: 4 }]);
  assert.deepEqual(engine.ships, [4, 5, 5]);
  assert.deepEqual(shipArrivals(engine).map(({ playerId, remaining }) => ({ playerId, remaining })),
    [{ playerId: 0, remaining: SPAWN_WARNING_SECONDS }]);
  run(engine, SPAWN_WARNING_SECONDS - 0.1);
  assert.equal(engine.gameState, "running");
  assert.ok(others.every((ship) => ship.live && engine.rockets.includes(ship)));
  assert.equal(engine.rockets[0], lost);
  assert.equal(lost.live, false);
  run(engine, 0.2);
  const replacement = engine.rockets[0];
  assert.notEqual(replacement, lost);
  assert.equal(replacement.live, true);
  assert.equal(replacement.playerId, 0);
  assert.deepEqual(engine.rockets.map((ship) => ship.playerId), [0, 1, 2]);
  assert.deepEqual(engine.ships, [4, 5, 5]); // Landing does not cost another ship.
  assert.deepEqual(events.at(-1), { arrived: { playerId: 0, ships: 4 } });
  close(replacement.mass, getStartingShipMass(1));
  assert.equal(replacement.acceleration, 1.2);
  assert.ok(replacement.shield > ARRIVAL_SHIELD_SECONDS - 0.2 && replacement.shield <= ARRIVAL_SHIELD_SECONDS);
});

test("a pilot out of ships sits out the sector while teammates keep playing", () => {
  const { engine, controls } = arena({ crew: 2 });
  engine.ships = [1, 5];
  const out = engine.rockets[0];
  engine.destroyObject(out, "wall");
  assert.deepEqual(engine.ships, [0, 5]);
  assert.equal(shipArrivals(engine).length, 0);
  controls[0] = { up: true, right: true };
  run(engine, 3);
  assert.equal(engine.gameState, "running");
  assert.equal(engine.rockets[0], out);
  assert.equal(out.live, false);
  assert.equal(engine.rockets[1].live, true);
  assert.equal(engine.snapshot().pilots[0].live, false);
});

test("a ship waiting in its arrival ring keeps a solo sector alive", () => {
  const { engine } = arena();
  engine.destroyObject(engine.rockets[0], "wall");
  assert.equal(engine.rockets.some((ship) => ship.live), false);
  run(engine, SPAWN_WARNING_SECONDS / 2);
  assert.equal(engine.gameState, "running");
  run(engine, SPAWN_WARNING_SECONDS / 2 + 0.05);
  assert.equal(engine.rockets[0].live, true);
  assert.equal(engine.gameState, "running");
});

test("losing every ship loses the sector, bills 100 points per pilot, and retries with five ships", () => {
  const { engine, sounds } = arena({ crew: 2 });
  const losses = [];
  engine.on("sectorLost", (event) => losses.push(event));
  engine.level = 4;
  engine.score = 640;
  engine.ships = [1, 1];
  engine.queueReinforcement("ball_small");
  engine.destroyObject(engine.rockets[0], "wall");
  engine.update(PHYSICS_STEP);
  assert.equal(engine.gameState, "running");
  engine.destroyObject(engine.rockets[1], "hole");
  engine.update(PHYSICS_STEP);
  assert.equal(engine.gameState, "sectorLost");
  assert.equal(engine.score, 440);
  assert.equal(engine.pendingSpawns.length, 0);
  assert.equal(losses.length, 1);
  assert.equal(losses[0].penalty, 200);
  assert.equal(losses[0].score, 440);
  assert.deepEqual(losses[0].ships, [0, 0]);
  assert.equal(sounds.at(-1), "gameOver");
  run(engine, 1);
  assert.equal(losses.length, 1); // The loss is charged once, and the arena stays frozen.
  assert.equal(engine.score, 440);
  engine.restartLevel();
  assert.equal(engine.gameState, "running");
  assert.equal(engine.level, 4);
  assert.equal(engine.score, 440);
  assert.deepEqual(engine.ships, [5, 5]);
  assert.ok(engine.rockets.every((ship) => ship.live && ship.shield === START_SHIELD_SECONDS));
  assert.equal(engine.balls.filter((ball) => ball.live).length, engine.sectorPlan.initialSmall + engine.sectorPlan.initialHeavy);
});

test("the sector-loss bill never takes the score below zero", () => {
  for (const [score, crew, expected] of [[0, 1, 0], [60, 1, 0], [150, 2, 0], [250, 2, 50], [100, 1, 0]]) {
    const { engine } = arena({ crew });
    engine.score = score;
    engine.ships = Array(crew).fill(1);
    engine.rockets.forEach((ship) => engine.destroyObject(ship, "wall"));
    engine.checkGameState();
    assert.equal(engine.gameState, "sectorLost");
    assert.equal(engine.score, expected);
  }
});

test("clearing a sector pays 100 plus 20 for every ship left, including ships still arriving", () => {
  for (const [crew, ships, arriving, bonus] of [[1, [5], [], 200], [1, [3], [], 160], [2, [0, 3], [1], 160], [3, [5, 5, 5], [], 400]]) {
    const { engine } = arena({ crew });
    const cleared = [];
    engine.on("levelComplete", (event) => cleared.push(event));
    engine.ships = [...ships];
    arriving.forEach((playerId) => engine.destroyObject(engine.rockets[playerId], "wall"));
    ships.forEach((count, playerId) => { if (!count) engine.rockets[playerId].live = false; });
    engine.ships = [...ships]; // Restore the counts the wrecks above just spent.
    engine.balls.forEach((ball) => { ball.live = false; });
    engine.update(PHYSICS_STEP);
    assert.equal(engine.gameState, "levelComplete");
    assert.equal(engine.score, bonus);
    const shipsLeft = ships.reduce((sum, count) => sum + count, 0);
    assert.deepEqual(
      { sectorBonus: cleared[0].sectorBonus, shipsLeft: cleared[0].shipsLeft, shipBonus: cleared[0].shipBonus },
      { sectorBonus: 100, shipsLeft, shipBonus: shipsLeft * 20 },
    );
  }
});

test("restarting by choice costs the loss bill and restores five ships and base stats", () => {
  const { engine } = arena({ crew: 2 });
  engine.score = 450;
  engine.ships = [2, 4];
  engine.rockets[0].mass += 0.8;
  engine.rockets[1].acceleration = 1.33;
  assert.equal(engine.abandonSector(), 200);
  assert.equal(engine.score, 250);
  assert.equal(engine.gameState, "running");
  assert.deepEqual(engine.ships, [5, 5]);
  engine.rockets.forEach((ship) => {
    close(ship.mass, getStartingShipMass(1));
    assert.equal(ship.acceleration, 1.2);
  });
  for (const state of ["paused", "levelComplete", "sectorLost", "menu"]) {
    engine.gameState = state;
    engine.ships = [1, 1];
    assert.equal(engine.abandonSector(), 0);
    assert.equal(engine.score, 250);
    assert.deepEqual(engine.ships, [1, 1]);
    assert.equal(engine.gameState, state);
  }
});

test("balls ignore a shielded ship until it thrusts, then hunt it at once", () => {
  const { engine, controls } = arena();
  const [ship] = engine.rockets;
  const ball = emptyField(engine);
  assert.equal(ship.shield, START_SHIELD_SECONDS);
  assert.equal(selectKouleTarget(ball, engine.rockets), null);
  run(engine, 1);
  close(ship.shield, START_SHIELD_SECONDS - 1, 1e-6);
  assert.equal(selectKouleTarget(ball, engine.rockets), null);
  // With no unshielded ship, balls fall back toward the center.
  const before = Math.hypot(ball.x - WORLD.width / 2, ball.y - WORLD.height / 2);
  run(engine, 0.5);
  assert.ok(Math.hypot(ball.x - WORLD.width / 2, ball.y - WORLD.height / 2) < before);
  controls[0] = { up: true };
  engine.update(PHYSICS_STEP);
  assert.equal(ship.shield, 0);
  assert.equal(selectKouleTarget(ball, engine.rockets), ship);
  controls[0] = {};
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
  assert.ok(engine.rockets[0].shield > 0);
  run(engine, 0.2);
  assert.equal(engine.rockets[0].shield, 0);
  engine.destroyObject(engine.rockets[0], "hole");
  run(engine, SPAWN_WARNING_SECONDS + PHYSICS_STEP);
  run(engine, 8 - 0.1);
  assert.ok(engine.rockets[0].shield > 0);
  run(engine, 0.2);
  assert.equal(engine.rockets[0].shield, 0);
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
    controls[0] = keys;
    engine.update(PHYSICS_STEP);
    assert.equal(engine.rockets[0].shield > 0, kept, `${mode} ${JSON.stringify(keys)}`);
  }
});

test("a shielded ship holds still when bumped and the ball takes the whole bump", () => {
  const results = {};
  for (const shield of [START_SHIELD_SECONDS, 0]) {
    const { engine } = arena();
    emptyField(engine);
    const ship = engine.rockets[0];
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
  const ship = engine.rockets[0];
  const letter = engine.createGameObject({ type: "ball_small", upgrade: "M", x: ship.x + 12, y: ship.y });
  engine.handleCollision(ship, letter);
  assert.equal(letter.upgrade, null);
  close(ship.mass, getStartingShipMass(1) + 0.8);
  assert.ok(ship.shield > 0);
  const hole = engine.createGameObject({ type: "hole", x: ship.x, y: ship.y + 20 });
  engine.handleCollision(ship, hole);
  assert.equal(ship.live, false);
  assert.deepEqual(engine.ships, [4]);
  run(engine, SPAWN_WARNING_SECONDS + PHYSICS_STEP);
  const next = engine.rockets[0];
  Object.assign(next, { x: next.radius, vx: -1 });
  engine.update(PHYSICS_STEP);
  assert.equal(next.live, false);
  assert.deepEqual(engine.ships, [3]);
});

test("an arriving ship lands even when a ball drifts onto its ring, and shoves the ball off", () => {
  const { engine } = arena();
  emptyField(engine);
  engine.destroyObject(engine.rockets[0], "wall");
  const [ring] = shipArrivals(engine);
  run(engine, SPAWN_WARNING_SECONDS - 0.05);
  const intruder = engine.createGameObject({ type: "ball_small", x: ring.x + 10, y: ring.y });
  run(engine, 0.1);
  const ship = engine.rockets[0];
  assert.equal(ship.live, true);
  close(ship.x, ring.x, 1e-9);
  close(ship.y, ring.y, 1e-9);
  assert.equal(ship.vx, 0);
  assert.equal(ship.vy, 0);
  assert.ok(intruder.live);
  assert.ok(engine.distance(ship, intruder) > 10);
});

test("flips pressed while a pilot waits for a ship are dropped before it arrives", () => {
  const { engine, flips } = arena({ controlMode: "rotate" });
  emptyField(engine);
  engine.destroyObject(engine.rockets[0], "wall");
  flips[0] = 3;
  run(engine, SPAWN_WARNING_SECONDS / 2);
  assert.equal(flips[0], 0);
  run(engine, SPAWN_WARNING_SECONDS / 2 + PHYSICS_STEP);
  const ship = engine.rockets[0];
  const heading = ship.rotation;
  engine.update(PHYSICS_STEP);
  close(ship.rotation, heading, 1e-9); // No queued half-turn fired on arrival.
  assert.ok(ship.shield > 0);
});

test("only ball rings count toward the balls left", () => {
  const { engine } = arena({ crew: 2 });
  const live = engine.balls.filter((ball) => ball.live).length;
  engine.destroyObject(engine.rockets[0], "wall");
  engine.queueReinforcement("hole");
  assert.equal(engine.snapshot().remainingBalls, live);
  engine.queueReinforcement("ball_large");
  assert.equal(engine.snapshot().remainingBalls, live + 1);
});
