import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP, WORLD } from "../src/game/GameEngine.js";
import { getContact, touchesWall, SHIP_BOUNDING_RADIUS } from "../src/game/collisions.js";

function arena(sector, crew, seed, upgraded = false) {
  let state = seed;
  const random = typeof seed === "function" ? seed : () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const engine = new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, null, random);
  engine.level = sector;
  engine.playerCount = crew;
  if (upgraded) engine.rocketMasses.fill(10.4);
  engine.initLevel();
  engine.gameState = "running";
  return engine;
}

function checkClearance(engine) {
  assert.equal(engine.balls.length, engine.sectorPlan.initialSmall + engine.sectorPlan.initialHeavy);
  assert.equal(engine.holes.length, engine.sectorPlan.initialHoles);
  for (const ship of engine.rockets) {
    const wallDistance = Math.min(ship.x, WORLD.width - ship.x, ship.y, WORLD.height - ship.y);
    assert.ok(wallDistance - SHIP_BOUNDING_RADIUS >= 150 - 1e-7);
    for (const enemy of [...engine.balls, ...engine.holes]) {
      assert.ok(engine.distance(ship, enemy) - SHIP_BOUNDING_RADIUS - enemy.radius >= 150 - 1e-7);
    }
    for (const other of engine.rockets) {
      if (ship !== other) assert.ok(engine.distance(ship, other) >= 130 - 1e-7);
    }
    // Each pilot can immediately move 120 units along their starting heading
    // without hitting walls, enemies, or a fellow pilot.
    const ahead = { ...ship, x: ship.x + Math.sin(ship.rotation) * 120, y: ship.y - Math.cos(ship.rotation) * 120 };
    assert.equal(touchesWall(ahead, WORLD), false);
    for (const other of engine.objects) {
      if (other !== ship) assert.equal(getContact(ahead, other), null);
    }
  }
}

test("random starts reserve maneuvering room for every crew and initial enemy roster", () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (let crew = 1; crew <= 5; crew++) {
      for (const sector of [1, 7, 14, 99]) {
        for (const upgraded of [false, true]) checkClearance(arena(sector, crew, seed, upgraded));
      }
    }
  }
});

test("repeated random values still produce full, safely placed late-sector crowds", () => {
  for (const value of [0, 0.5, 0.999999]) {
    for (let crew = 1; crew <= 5; crew++) {
      for (const sector of [1, 7, 14, 99]) checkClearance(arena(sector, crew, () => value, true));
    }
  }
});

test("sector changes, manual restarts, and lost lives reroll starting positions", () => {
  for (let crew = 1; crew <= 5; crew++) {
    const engine = arena(14, crew, 42, true);
    const positions = () => engine.rockets.map(({ x, y }) => ({ x, y }));
    let previous = positions();
    engine.restartLevel();
    assert.notDeepEqual(positions(), previous);
    checkClearance(engine);
    previous = positions();
    engine.gameState = "levelComplete";
    engine.nextLevel();
    assert.notDeepEqual(positions(), previous);
    checkClearance(engine);
    previous = positions();
    const enemies = structuredClone([...engine.balls, ...engine.holes]);
    engine.rockets.forEach((ship) => { ship.live = false; });
    engine.checkGameState();
    assert.equal(engine.lives, 2);
    assert.notDeepEqual(positions(), previous);
    assert.deepEqual([...engine.balls, ...engine.holes], enemies);
    for (const ship of engine.rockets) {
      assert.equal(touchesWall(ship, WORLD), false);
      for (const other of engine.objects) {
        if (other !== ship && other.live) assert.equal(getContact(ship, other), null);
      }
    }
  }
});

test("replacement lives preserve the last Koule, hazards, contacts, and sector clocks", () => {
  const engine = arena(14, 1, 42, true);
  const survivor = engine.balls[0];
  engine.balls.slice(1).forEach((ball) => { ball.live = false; });
  engine.changeKouleColor(survivor, "A");
  Object.assign(survivor, { vx: 240, vy: -180, lastHitPlayerId: 0 });
  const hole = engine.createGameObject({ type: "hole", x: 80, y: 80, mass: 125 });
  const holeCount = engine.holes.length;
  const arrival = { id: 987, type: "hole", x: 850, y: 600, remaining: 0.75 };
  engine.pendingSpawns.push(arrival);
  Object.assign(engine, { score: 215, sectorElapsed: 17.25, sectorTicks: 431, spawnAccumulator: 0.01, pressureKey: "active", accumulator: 0.004 });
  const state = structuredClone({ survivor, hole, arrival });
  const plan = engine.sectorPlan;
  const objects = engine.objects.filter((obj) => obj.type !== "rocket");
  const contacts = engine.kouleContacts;
  let clears = 0;
  let losses = 0;
  engine.on("clear", () => clears++);
  engine.on("lifeLost", () => losses++);
  const oldShip = engine.rockets[0];
  oldShip.live = false;
  engine.checkGameState();
  assert.equal(engine.snapshot().remainingBalls, 1);
  assert.equal(engine.lives, 2);
  assert.equal(engine.level, 14);
  assert.equal(engine.score, 215);
  assert.equal(engine.gameState, "running");
  assert.deepEqual({ survivor, hole, arrival }, state);
  assert.equal(engine.balls[0], survivor);
  assert.ok(engine.holes.includes(hole));
  assert.equal(engine.pendingSpawns[0], arrival);
  assert.equal(engine.sectorPlan, plan);
  assert.equal(engine.sectorElapsed, 17.25);
  assert.equal(engine.sectorTicks, 431);
  assert.equal(engine.spawnAccumulator, 0.01);
  assert.equal(engine.pressureKey, "active");
  assert.equal(engine.accumulator, 0.004);
  assert.equal(engine.kouleContacts, contacts);
  assert.equal(clears, 0);
  assert.equal(losses, 1);
  objects.forEach((obj) => assert.ok(engine.objects.includes(obj)));
  assert.ok(!engine.objects.includes(oldShip));
  assert.ok(engine.rockets[0].id > oldShip.id);
  assert.equal(engine.rockets[0].vx, 0);
  assert.equal(engine.rockets[0].vy, 0);
  engine.random = () => 0.999;
  engine.updateReinforcements(0.75);
  assert.equal(engine.pendingSpawns.length, 0);
  assert.equal(engine.holes.length, holeCount + 1);
  assert.equal(engine.sectorElapsed, 18);
});

test("crowded-sector respawns keep every enemy in place and avoid occupied arrival rings", () => {
  for (const random of [0, 0.5, 0.999999]) {
    const engine = arena(99, 5, () => random, true);
    // Spread the surviving crowd across the arena, removing the opening refuge.
    engine.balls.forEach((ball, id) => {
      ball.x = 80 + (id % 5) * 190;
      ball.y = 80 + Math.floor(id / 5) * 130;
    });
    engine.pendingSpawns.push({ id: 123, type: "ball_large", x: 480, y: 360, remaining: 1 });
    const enemies = structuredClone(engine.balls);
    engine.rockets.forEach((ship) => { ship.live = false; });
    engine.checkGameState();
    assert.deepEqual(engine.balls, enemies);
    assert.equal(engine.rockets.length, 5);
    for (const ship of engine.rockets) {
      assert.equal(touchesWall(ship, WORLD), false);
      for (const other of engine.objects) {
        if (other !== ship && other.live) assert.equal(getContact(ship, other), null);
      }
      assert.ok(engine.distance(ship, engine.pendingSpawns[0]) > SHIP_BOUNDING_RADIUS + 16);
    }
  }
});

test("dying with the final Koule cleared consumes one life and completes the existing sector once", () => {
  const engine = arena(1, 1, 42);
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.rockets[0].live = false;
  engine.checkGameState();
  assert.equal(engine.lives, 2);
  assert.equal(engine.balls.filter((ball) => ball.live).length, 0);
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.score, 100);
  assert.equal(engine.lives, 2);
  engine.update(PHYSICS_STEP);
  assert.equal(engine.score, 100);
  assert.equal(engine.balls.filter((ball) => ball.live).length, 0);
});
