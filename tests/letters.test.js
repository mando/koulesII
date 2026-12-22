import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, LETTER_COLORS, PHYSICS_STEP, WORLD, OBJECT_RADII } from "../src/game/GameEngine.js";
import { getStartingShipMass, SPAWN_WARNING_SECONDS } from "../src/game/progression.js";
import { touchesWall } from "../src/game/collisions.js";

const WORLD_SCALE = WORLD.width / 640;
const ORIGINAL_BUMP_SPEED = 20 * 25 * WORLD_SCALE / 0.8;

function arena() {
  let seed = 42;
  const sounds = [];
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const audio = { playSound(name) { sounds.push(name); } };
  const engine = new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, audio, random);
  return { engine, sounds };
}

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should equal ${expected}`);
}

const noRoll = () => { throw new Error("No letter roll expected"); };

function touch(engine, ship, ball) {
  Object.assign(ball, { x: ship.x + 12 * WORLD_SCALE, y: ship.y }); // Overlaps the hull at any heading.
  engine.handleCollision(ship, ball);
  assert.equal(ball.upgrade, null, "touching must collect the letter");
}

test("a wall knockout returns an ordinary Koule as a letter: 25% A, 25% M, 50% destroyed", () => {
  for (const [type, points] of [["ball_small", 5], ["ball_large", 10]]) {
    const radius = OBJECT_RADII[type];
    for (const [roll, expected] of [[0, "A"], [0.249999, "A"], [0.25, "M"], [0.499999, "M"], [0.5, null], [0.999, null]]) {
      const { engine } = arena();
      engine.random = () => roll;
      const ball = engine.createGameObject({ type, x: radius, y: 300, vx: -200 });
      engine.destroyObject(ball, "wall");
      assert.equal(engine.score, points);
      assert.equal(engine.balls.length, 1); // The same Koule returns; nothing new is spawned.
      assert.equal(ball.live, Boolean(expected));
      if (!expected) continue;
      assert.equal(ball.upgrade, expected);
      assert.deepEqual({ type: ball.type, radius: ball.radius, mass: ball.mass, acceleration: ball.acceleration },
        { type: "ball_small", radius: OBJECT_RADII.ball_small, mass: 3, acceleration: 1.2 });
    }
  }
});

test("black holes swallow Koules whole without rolling for a letter", () => {
  for (const [type, points] of [["ball_small", 10], ["ball_large", 20]]) {
    const { engine } = arena();
    engine.random = noRoll;
    const hole = engine.createGameObject({ type: "hole", x: 400, y: 350 });
    const ball = engine.createGameObject({ type, x: 400, y: 350 });
    engine.checkCollisions();
    assert.equal(ball.live, false);
    assert.equal(engine.score, points);
    assert.equal(hole.mass, 100 + (type === "ball_large" ? 8 : 3));
    assert.equal(engine.balls.filter((obj) => obj.live).length, 0);
  }
});

test("a returning letter ball bounces just inside the wall it hit and moves away from it", () => {
  const cases = [
    { type: "ball_small", x: 15, y: 300, vx: -900, vy: 40 },
    { type: "ball_large", x: WORLD.width - 27, y: 300, vx: 900, vy: -40 },
    { type: "ball_small", x: 300, y: 15, vx: 30, vy: -900 },
    { type: "ball_large", x: 300, y: WORLD.height - 27, vx: -30, vy: 900 },
    { type: "ball_small", x: 15, y: 15, vx: -900, vy: -900 },
  ];
  for (const start of cases) {
    const { engine } = arena();
    engine.random = () => 0.1;
    const ball = engine.createGameObject(start);
    engine.updatePhysics(PHYSICS_STEP);
    assert.equal(ball.live, true);
    assert.equal(ball.upgrade, "A");
    assert.equal(touchesWall(ball, WORLD), false);
    const inside = OBJECT_RADII.ball_small + 1;
    if (start.x < 100) { close(ball.x, inside); assert.ok(ball.vx > 0); }
    if (start.x > WORLD.width - 100) { close(ball.x, WORLD.width - inside); assert.ok(ball.vx < 0); }
    if (start.y < 100) { close(ball.y, inside); assert.ok(ball.vy > 0); }
    if (start.y > WORLD.height - 100) { close(ball.y, WORLD.height - inside); assert.ok(ball.vy < 0); }
    for (let i = 0; i < 10; i++) engine.updatePhysics(PHYSICS_STEP);
    assert.equal(ball.live, true);
  }
});

test("touching a letter collects it once: A adds 0.13 acceleration, M adds 0.8 mass, both +10 points", () => {
  for (const upgrade of ["A", "M"]) {
    const { engine, sounds } = arena();
    const collected = [];
    const effects = [];
    engine.on("upgradeCollected", (data) => collected.push(data));
    engine.on("effect", (data) => effects.push(data));
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100, rotation: Math.PI / 2 });
    const ball = engine.createGameObject({ type: "ball_small", upgrade, x: 100 + 20 * WORLD_SCALE, y: 100 });
    engine.random = noRoll;
    engine.checkCollisions();
    close(ship.mass, upgrade === "M" ? 4.8 : 4);
    close(ship.acceleration, upgrade === "A" ? 1.33 : 1.2);
    assert.equal(engine.score, 10 + 1); // The letter, plus the bump point.
    assert.equal(ball.upgrade, null);
    assert.equal(ball.live, true);
    assert.equal(ball.mass, 3);
    // The collection bump uses the pilot's new mass, as in the source.
    close(ball.vx, ship.mass / 3 * ORIGINAL_BUMP_SPEED);
    assert.deepEqual(collected, [{ playerId: 0, upgrade, mass: ship.mass, acceleration: ship.acceleration, thief: false }]);
    assert.deepEqual(effects.map(({ color }) => color), [LETTER_COLORS[upgrade]]);
    assert.deepEqual(sounds.filter((name) => name === "powerUp"), ["powerUp"]);
    touch(engine, ship, ball);
    close(ship.mass, upgrade === "M" ? 4.8 : 4);
    close(ship.acceleration, upgrade === "A" ? 1.33 : 1.2);
    assert.equal(engine.score, 10 + 1); // Same tick, so the contact pays no second bump point.
    assert.equal(collected.length, 1);
  }
});

test("side gaps beside the hull do not collect a letter", () => {
  const { engine } = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 400, y: 360, rotation: 0 });
  const ball = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 400 + 20 * WORLD_SCALE, y: 360 });
  engine.checkCollisions();
  assert.equal(ball.upgrade, "M");
  assert.equal(ship.mass, 4);
  assert.equal(engine.score, 0);
});

test("a collected Koule is ordinary again and its next wall knockout can drop another letter", () => {
  const { engine } = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const ball = engine.createGameObject({ type: "ball_small", upgrade: "A", x: 120, y: 100 });
  touch(engine, ship, ball);
  assert.equal(ball.upgrade, null);
  engine.random = () => 0.3;
  Object.assign(ball, { x: OBJECT_RADII.ball_small, y: 400 });
  engine.destroyObject(ball, "wall");
  assert.equal(ball.live, true);
  assert.equal(ball.upgrade, "M");
  touch(engine, ship, ball);
  close(ship.mass, 4.8);
  close(ship.acceleration, 1.33);
  // Both touches fall in one tick, so they share a single bump point.
  assert.equal(engine.score, 1 + 10 + 5 + 10);
});

test("uncollected letters are destroyed at walls and in holes without dropping replacements", () => {
  for (const cause of ["wall", "hole"]) {
    const { engine } = arena();
    engine.random = noRoll;
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
    const ball = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 400, y: 350 });
    engine.destroyObject(ball, cause);
    assert.equal(ball.live, false);
    assert.equal(engine.balls.length, 1);
    assert.equal(engine.score, cause === "hole" ? 10 : 5);
    assert.equal(ship.mass, 4); // Destroying a letter never pays out.
  }
});

test("ball-to-ball and ship contacts never roll for letters", () => {
  const { engine } = arena();
  engine.random = noRoll;
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const a = engine.createGameObject({ type: "ball_small", x: 300, y: 230 });
  const b = engine.createGameObject({ type: "ball_large", x: 320, y: 230 });
  const c = engine.createGameObject({ type: "ball_small", x: 120, y: 100 });
  engine.checkCollisions();
  assert.deepEqual([a, b, c].map((ball) => ball.upgrade), [null, null, null]);
  assert.equal(ship.mass, 4);
});

test("in co-op, a letter goes to whichever pilot touches it", () => {
  const { engine } = arena();
  const pilots = [0, 1].map((playerId) => engine.createGameObject({ type: "rocket", playerId, x: 100 + playerId * 300, y: 100 }));
  const ball = engine.createGameObject({ type: "ball_small", upgrade: "M" });
  touch(engine, pilots[1], ball);
  assert.deepEqual(pilots.map((ship) => ship.mass), [4, 4.8]);
});

test("letters count toward clearing the sector", () => {
  const { engine } = arena();
  engine.gameState = "running";
  engine.createGameObject({ type: "rocket", playerId: 0, x: 100, y: 100 });
  const ball = engine.createGameObject({ type: "ball_small", x: 400, y: 350 });
  engine.random = () => 0;
  engine.destroyObject(ball, "wall");
  engine.checkGameState();
  assert.equal(engine.gameState, "running");
  assert.equal(engine.snapshot().remainingBalls, 1);
  engine.destroyObject(ball, "wall");
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.snapshot().remainingBalls, 0);
});

test("upgrades stack within a sector and reset on the next sector, a restart, and a replacement ship", () => {
  const { engine } = arena();
  engine.startGame({ playerCount: 2 });
  const collectAll = () => {
    const [ship] = engine.rockets;
    for (const upgrade of ["M", "M", "A"]) touch(engine, ship, engine.createGameObject({ type: "ball_small", upgrade }));
    close(ship.mass, ship.baseMass + 1.6);
    close(ship.acceleration, 1.33);
  };
  const assertBase = () => engine.rockets.forEach((ship) => {
    close(ship.mass, getStartingShipMass(engine.level));
    assert.equal(ship.baseMass, getStartingShipMass(engine.level));
    assert.equal(ship.acceleration, 1.2);
  });
  collectAll();
  engine.restartLevel();
  assertBase();
  collectAll();
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete");
  engine.nextLevel();
  assert.equal(engine.level, 2);
  assertBase();
  collectAll();
  engine.destroyObject(engine.rockets[0], "wall");
  engine.updateReinforcements(SPAWN_WARNING_SECONDS);
  assert.equal(engine.rockets[0].live, true);
  assert.deepEqual(engine.ships, [4, 5]);
  assertBase();
});
