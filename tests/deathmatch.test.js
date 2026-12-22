import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, OBJECT_RADII, WORLD } from "../src/game/GameEngine.js";
import { getDeathmatchPlan, rollDeathmatchLetter } from "../src/game/progression.js";

const S = WORLD.width / 640;

function deathmatch(crew) {
  let seed = 11;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const engine = new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, { playSound() {} }, random);
  engine.startGame({ playerCount: crew, mode: "deathmatch" });
  return engine;
}

function scripted(...values) {
  return () => {
    if (!values.length) throw new Error("Unexpected random roll");
    return values.shift();
  };
}

test("a deathmatch round gives each pilot one unassisted ship among 2 balls per pilot plus 3", () => {
  for (const crew of [2, 3, 5]) {
    const engine = deathmatch(crew);
    assert.equal(engine.mode, "deathmatch");
    assert.deepEqual(engine.ships, Array(crew).fill(1));
    assert.deepEqual(engine.scores, Array(crew).fill(0));
    assert.equal(engine.balls.filter((ball) => ball.type === "ball_small").length, 2 * crew + 3);
    for (const ship of engine.rockets) {
      assert.equal(ship.mass, 4, "no early-sector assistance");
      assert.ok(Math.abs(engine.distance(ship, { x: 480, y: 360 }) - WORLD.height / 3) < 1e-9);
    }
    // Holes, an inspector, and a magnetic hole arrive through warning rings.
    assert.deepEqual(engine.pendingSpawns.map((spawn) => spawn.type).sort(),
      [...Array(Math.floor(crew / 3) + 1).fill("hole"), "inspector", "magnet"].sort());
  }
});

test("each ship lost pays every survivor 100, and the last one flying 50 more", () => {
  const engine = deathmatch(3);
  const rounds = [];
  engine.on("roundOver", (data) => rounds.push(data));
  const [one, two, three] = engine.rockets;
  engine.destroyObject(two, "wall");
  assert.deepEqual(engine.scores, [100, 0, 100]);
  assert.deepEqual(engine.ships, [1, 0, 1]);
  assert.equal(engine.pendingSpawns.some((spawn) => spawn.type === "rocket"), false, "no replacement ships");
  engine.checkGameState();
  assert.equal(engine.gameState, "running");
  engine.destroyObject(three, "hole");
  assert.deepEqual(engine.scores, [250, 0, 100]);
  engine.checkGameState();
  assert.equal(engine.gameState, "roundOver");
  assert.equal(rounds.length, 1);
  assert.equal(rounds[0].winner, 0);
  assert.deepEqual(rounds[0].scores, [250, 0, 100]);
  engine.nextRound();
  assert.deepEqual([engine.level, engine.gameState, engine.scores], [2, "running", [250, 0, 100]]);
  assert.ok(engine.rockets.every((ship) => ship.live) && engine.rockets.length === 3);
  assert.notEqual(engine.rockets[0], one);
});

test("a round with no survivors has no winner", () => {
  const engine = deathmatch(2);
  const rounds = [];
  engine.on("roundOver", (data) => rounds.push(data));
  for (const ship of [...engine.rockets]) engine.destroyObject(ship, "wall");
  engine.checkGameState();
  assert.equal(rounds[0].winner, null);
  // Pilot 2 was briefly the last one flying, as in rocket_destroyed().
  assert.deepEqual(engine.scores, [0, 150]);
});

test("deathmatch pays no bump or kill points, but letters score for the pilot who takes them", () => {
  const engine = deathmatch(2);
  const [one, two] = engine.rockets;
  Object.assign(one, { x: 300, y: 300, rotation: Math.PI / 2 });
  const ball = engine.createGameObject({ type: "ball_small", x: 300 + 16 * S + OBJECT_RADII.ball_small - 2, y: 300, upgrade: "G" });
  engine.random = () => 0.999;
  engine.handleCollision(one, ball);
  engine.random = () => 0.9;
  engine.destroyObject(engine.balls.find((other) => other !== ball && other.live), "wall");
  assert.deepEqual(engine.scores, [30, 0]);
  assert.equal(engine.score, 0);
  assert.ok(two.live);
});

test("deathmatch letters: 80% return, 30% A, 30% M, 10% S, 10% T, 20% G", () => {
  assert.equal(rollDeathmatchLetter(scripted(0.8)), null);
  assert.equal(rollDeathmatchLetter(scripted(0.799, 0)), "A");
  assert.deepEqual([0, 0.3, 0.6, 0.7, 0.8].map((draw) => rollDeathmatchLetter(scripted(0.1, draw))), ["A", "M", "S", "T", "G"]);
  // A thief knocked into a wall always comes back as a goodie.
  const engine = deathmatch(2);
  const thief = engine.createGameObject({ type: "ball_small", upgrade: "T", x: OBJECT_RADII.ball_small - 1, y: 300, vx: -9 });
  engine.destroyObject(thief, "wall");
  assert.deepEqual([thief.live, thief.upgrade], [true, "G"]);
});

test("the second wave starts only once the small balls are gone", () => {
  const engine = deathmatch(2);
  engine.pendingSpawns = [];
  engine.random = () => 0;
  engine.updateReinforcements(1 / 25);
  assert.deepEqual(engine.pendingSpawns.map((spawn) => spawn.type), ["lunatic"]);
  for (const ball of engine.balls) ball.live = false;
  engine.pendingSpawns = [];
  engine.checkGameState();
  assert.equal(engine.secondPart, true);
  engine.updateReinforcements(1 / 25);
  assert.deepEqual(engine.pendingSpawns.map((spawn) => spawn.type),
    ["lunatic", "ball_large", "hole", "ball_large", "inspector", "magnet"]);
  assert.deepEqual(getDeathmatchPlan(4).reinforcements[0], { type: "lunatic", limit: 4, roll: 150 });
});

test("deathmatch magnets pull a quarter as hard, and ship tethers go slack below 128 pixels", () => {
  const engine = deathmatch(2);
  engine.objects = engine.objects.filter((obj) => obj.type === "rocket");
  engine.pendingSpawns = [];
  const [one, two] = engine.rockets;
  Object.assign(one, { x: 100, y: 360, shield: 0 });
  Object.assign(two, { x: 100 + 100 * S, y: 360, shield: 0, tether: one.id });
  assert.equal(engine.collectPulls().size, 0, "slack at 100 pixels");
  two.x = 100 + 200 * S;
  const pulls = engine.collectPulls();
  assert.ok(pulls.get(two).x < 0 && pulls.get(one).x > 0);
  engine.createGameObject({ type: "magnet", x: 100 + 400 * S, y: 360 - 300 * S });
  two.tether = null;
  const pull = engine.collectPulls().get(one);
  const expected = engine.tickForce(1.2 * 50 / 500, one.mass);
  assert.ok(Math.abs(Math.hypot(pull.x, pull.y) - expected) < 1e-6);
});

test("deathmatch ships tie each other together at one chance in 80 a tick", () => {
  const engine = deathmatch(2);
  const [one, two] = engine.rockets;
  Object.assign(one, { x: 300, y: 300 });
  Object.assign(two, { x: 300 + 40, y: 300 });
  engine.random = () => 1 / 80 - 1e-9;
  engine.handleCollision(one, two);
  assert.equal(two.tether, one.id);
  assert.equal(one.tether, null);
});

test("a lone deathmatch pilot fights a tied lunatic: +100 for killing it, -100 for losing the ship", () => {
  const engine = deathmatch(1);
  const lunatic = engine.balls.find((ball) => ball.type === "lunatic");
  assert.equal(engine.balls.length, 1);
  assert.equal(lunatic.tether, engine.rockets[0].id);
  assert.deepEqual(getDeathmatchPlan(1).reinforcements, [{ type: "hole", limit: Infinity, roll: 60 }]);
  const rounds = [];
  engine.on("roundOver", (data) => rounds.push(data));
  engine.random = () => 0.9;
  engine.destroyObject(lunatic, "wall");
  engine.checkGameState();
  assert.deepEqual([engine.scores, rounds[0].winner, rounds[0].points], [[100], 0, 100]);
  engine.nextRound();
  engine.destroyObject(engine.rockets[0], "wall");
  engine.checkGameState();
  assert.deepEqual([engine.scores, rounds[1].winner, rounds[1].points], [[0], null, -100]);
  // Deathmatch scores can go negative.
  engine.nextRound();
  engine.destroyObject(engine.rockets[0], "wall");
  engine.checkGameState();
  assert.deepEqual(engine.scores, [-100]);
});

test("deathmatch rounds cannot be abandoned, and modes default to cooperative", () => {
  const engine = deathmatch(2);
  assert.equal(engine.abandonSector(), 0);
  assert.equal(engine.level, 1);
  engine.startGame({ playerCount: 2, mode: "bogus" });
  assert.equal(engine.mode, "cooperative");
  assert.equal(engine.sectorPlan.deathmatch, undefined);
});
