import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, DIFFICULTIES, LETTER_COLORS, OBJECT_RADII, WORLD } from "../src/game/GameEngine.js";
import { getSectorPlan, rollLetter, getStartingShipMass } from "../src/game/progression.js";
import { getContact } from "../src/game/collisions.js";

const S = WORLD.width / 640;
// Medium: 1.2 pixels a tick per tick of thrust settles at 4.8 pixels a tick.
const CRUISE = 120 * S;
const DAMPING = -Math.log(0.8) * 25;
const KICK = 20 * 25 * S / 0.8;
// The speed a force settles at, in original pixels a tick, for a steady pull of
// this many pixels a tick per tick (drag 0.8 multiplies it by four).
const pixelsPerTick = (acceleration) => acceleration / DAMPING / S / 25;

function sector(level, { crew = 1, difficulty } = {}) {
  let seed = 7;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const engine = new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, { playSound() {} }, random);
  if (difficulty) engine.setDifficulty(difficulty);
  engine.level = level;
  engine.playerCount = crew;
  engine.initLevel();
  engine.gameState = "running";
  return engine;
}

function empty(engine) {
  engine.objects = [];
  engine.rockets = [];
  engine.pendingSpawns = [];
  return engine;
}

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should equal ${expected}`);
}

// Just touching the nose of a ship facing +x: the contact normal is +x.
const nose = (ship, radius) => ship.x + 16 * S + radius - 2;

function scripted(...values) {
  return () => {
    if (!values.length) throw new Error("Unexpected random roll");
    return values.shift();
  };
}

test("later threats join the reinforcements at the original's sectors and limits", () => {
  const rules = (n, crew = 1) => Object.fromEntries(getSectorPlan(n, crew).reinforcements.map((rule) => [rule.type, rule]));
  assert.equal(rules(20).magnet, undefined);
  assert.deepEqual(rules(21).magnet, { type: "magnet", limit: 2, roll: 550 });
  assert.equal(rules(41).magnet.limit, 3);
  assert.equal(rules(70).inspector, undefined);
  assert.deepEqual(rules(71).inspector, { type: "inspector", limit: 1, roll: 1900 });
  assert.equal(rules(81).lunatic, undefined);
  assert.deepEqual([82, 83, 84, 99].map((n) => rules(n).lunatic.limit), [1, 2, 3, 3]);
  assert.equal(rules(82).lunatic.roll, 800 + 110 - 81);
  assert.equal(rules(82, 2).lunatic.roll, 450 + 110 - 81);
  // update_game() order: balls, lunatics, holes, heavy balls, inspectors, magnets.
  assert.deepEqual(getSectorPlan(99).reinforcements.map((rule) => rule.type),
    ["ball_small", "lunatic", "hole", "ball_large", "inspector", "magnet"]);
});

test("spit starts at sector 32, one chance in 30 a tick, and grows to one in 7 at the finale", () => {
  assert.equal(getSectorPlan(31).spitOdds, 0);
  assert.equal(getSectorPlan(32).spitOdds, 30);
  assert.equal(getSectorPlan(99).spitOdds, 8);
  assert.equal(getSectorPlan(100).spitOdds, 7);
});

test("the last quarter of letter rolls brings T from 42, S from 62, and G from 52 after the grace period", () => {
  assert.equal(rollLetter(42, scripted(0.75, 0), true), "T");
  assert.equal(rollLetter(41, scripted(0.75), true), null);
  // T is tried first: 0.999 × 400 fails it at any campaign sector.
  assert.equal(rollLetter(62, scripted(0.9, 0.999, 0), true), "S");
  assert.equal(rollLetter(61, scripted(0.9, 0.999, 0), true), "G");
  assert.equal(rollLetter(52, scripted(0.9, 0.999, 0), true), "G");
  assert.equal(rollLetter(52, scripted(0.9, 0.999), false), null);
  assert.equal(rollLetter(51, scripted(0.9, 0.999), true), null);
  // Thresholds scale with the sector: T needs a roll below level / 400.
  assert.equal(rollLetter(81, scripted(0.8, 80 / 400 - 1e-9), true), "T");
  assert.equal(rollLetter(81, scripted(0.8, 80 / 400, 0.999, 0.999), true), null);
  // The first three quarters are unchanged: A, M, and nothing.
  assert.equal(rollLetter(99, scripted(0.1), true), "A");
  assert.equal(rollLetter(99, scripted(0.3), true), "M");
  assert.equal(rollLetter(99, scripted(0.6), true), null);
});

test("T strips upgrades and costs 30 points, G pays up to 4 A and 9 M bonuses, S arms a thief", () => {
  const engine = empty(sector(60));
  const ship = engine.createRocket({ x: 300, y: 300 }, 0, 0);
  Object.assign(ship, { mass: 7.2, acceleration: 1.59 });
  engine.score = 50;
  engine.collectLetter(ship, engine.createGameObject({ type: "ball_small", upgrade: "T", x: 330, y: 300 }));
  assert.deepEqual([ship.mass, ship.acceleration, engine.score], [4, 1.2 - 0.13, 20]);
  engine.collectLetter(ship, engine.createGameObject({ type: "ball_small", upgrade: "T", x: 330, y: 300 }));
  assert.equal(engine.score, 0, "the crew score never goes negative");
  engine.random = scripted(0.999, 0.999);
  engine.collectLetter(ship, engine.createGameObject({ type: "ball_small", upgrade: "G", x: 330, y: 300 }));
  close(ship.acceleration, 1.07 + 4 * 0.13);
  close(ship.mass, 4 + 9 * 0.8);
  engine.random = scripted(0, 0);
  engine.collectLetter(ship, engine.createGameObject({ type: "ball_small", upgrade: "G", x: 330, y: 300 }));
  close(ship.mass, 4 + 9 * 0.8);
  assert.equal(ship.thief, false);
  engine.collectLetter(ship, engine.createGameObject({ type: "ball_small", upgrade: "S", x: 330, y: 300 }));
  assert.equal(ship.thief, true);
  assert.equal(engine.score, 90);
  assert.equal(engine.snapshot().pilots[0].thief, true);
});

test("a thief steals once: a heavy ball's extra mass, another ship's upgrades, or a swap with a thief", () => {
  const engine = empty(sector(62, { crew: 2 }));
  engine.random = () => 0.999;
  const thief = engine.createRocket({ x: 300, y: 300 }, 0, Math.PI / 2);
  thief.thief = true;
  const heavy = engine.createGameObject({ type: "ball_large", x: nose(thief, OBJECT_RADII.ball_large), y: 300 });
  engine.handleCollision(thief, heavy);
  assert.deepEqual([thief.mass, heavy.mass, thief.thief], [9, 3, false]);
  // Without the toolkit, nothing more is taken.
  engine.bumpContacts.clear();
  Object.assign(heavy, { x: nose(thief, OBJECT_RADII.ball_large), y: 300 });
  engine.handleCollision(thief, heavy);
  assert.equal(thief.mass, 9);

  const victim = engine.createRocket({ x: 600, y: 300 }, 1, -Math.PI / 2);
  Object.assign(victim, { mass: 6.4, acceleration: 1.46 });
  thief.thief = true;
  // Ships meet as circles of the ship's radius.
  Object.assign(thief, { x: 600 - 40, y: 300, mass: 4, acceleration: 1.2, rotation: Math.PI / 2 });
  assert.ok(getContact(thief, victim));
  engine.bumpContacts.clear();
  engine.handleCollision(thief, victim);
  close(thief.mass, 6.4);
  close(thief.acceleration, 1.46);
  assert.deepEqual([victim.mass, victim.acceleration, thief.thief], [4, 1.2 - 0.13, false]);

  thief.thief = victim.thief = true;
  engine.bumpContacts.clear();
  Object.assign(thief, { x: 600 - 40, y: 300 });
  Object.assign(victim, { x: 600, y: 300 });
  engine.handleCollision(thief, victim);
  assert.deepEqual([thief.mass, victim.mass, thief.thief, victim.thief], [4, 6.4, false, false]);
});

test("from sector 52 a thief letter knocked into a wall comes back as a goodie", () => {
  for (const [level, survives] of [[51, false], [52, true]]) {
    const engine = empty(sector(level));
    const effects = [];
    engine.on("effect", (effect) => effects.push(effect));
    const ball = engine.createGameObject({ type: "ball_small", upgrade: "T", x: OBJECT_RADII.ball_small - 1, y: 300, vx: -50 });
    engine.random = () => { throw new Error("A thief never rolls a new letter"); };
    engine.destroyObject(ball, "wall");
    assert.equal(ball.live, survives);
    assert.equal(ball.upgrade, survives ? "G" : "T");
    assert.deepEqual(effects.map(({ kind, color }) => [kind, color]), [["explosion", LETTER_COLORS.T]]);
    if (survives) assert.ok(ball.vx > 0 && ball.x > ball.radius);
  }
});

test("magnetic holes pull unshielded ships at up to 80% of a ball's thrust, and nothing else", () => {
  const engine = empty(sector(21));
  const magnet = engine.createGameObject({ type: "magnet", x: 480, y: 360 });
  const far = engine.createRocket({ x: 480 - 400 * S, y: 360 }, 0, 0);
  const near = engine.createRocket({ x: 480 + 100 * S, y: 360 }, 1, 0);
  const shielded = engine.createRocket({ x: 480, y: 360 - 150 * S }, 2, 0, 3);
  const ball = engine.createGameObject({ type: "ball_small", x: 480, y: 360 + 150 * S });
  const pulls = engine.collectPulls();
  // 1.2 × 200 / 400 = 0.6 pixels a tick per tick, settling at 2.4 pixels a tick.
  close(pixelsPerTick(pulls.get(far).x / far.mass), 0.6 * 4);
  close(pulls.get(far).y, 0);
  // Within 250 pixels the pull is capped at 0.96, settling at 3.84 pixels a tick.
  close(pixelsPerTick(-pulls.get(near).x / near.mass), 0.96 * 4);
  assert.equal(pulls.has(shielded), false);
  assert.equal(pulls.has(ball), false);
  assert.equal(pulls.has(magnet), false);
});

test("a magnetic hole collapses after one meal and may return as a letter; neither hole takes the Applepolisher", () => {
  for (const [roll, letter] of [[0, "A"], [0.6, null]]) {
    const engine = empty(sector(30));
    const effects = [];
    engine.on("effect", (effect) => effects.push(effect));
    const magnet = engine.createGameObject({ type: "magnet", x: 400, y: 400 });
    const ball = engine.createGameObject({ type: "ball_large", x: 400 + 25 * S, y: 400 });
    engine.random = scripted(roll);
    engine.handleCollision(magnet, ball);
    assert.equal(ball.live, false);
    assert.equal(engine.score, 20, "a heavy ball in any hole pays 20");
    assert.equal(magnet.live, Boolean(letter));
    if (letter) assert.deepEqual([magnet.type, magnet.upgrade, magnet.radius, magnet.mass], ["ball_small", "A", OBJECT_RADII.ball_small, 3]);
    assert.deepEqual(effects.map(({ kind }) => kind), ["explosion", letter ? "spark" : "explosion"]);
  }
  const engine = empty(sector(30));
  const apple = engine.createGameObject({ type: "apple", x: 480, y: 360 });
  const hole = engine.createGameObject({ type: "hole", x: 480 + 40 * S, y: 360 });
  const magnet = engine.createGameObject({ type: "magnet", x: 480 - 40 * S, y: 360 });
  engine.random = () => 0.6;
  engine.checkCollisions();
  assert.deepEqual([apple.live, hole.live, magnet.live], [true, true, false]);
});

test("magnetic holes count as holes, not as enemies a sector must clear", () => {
  const engine = empty(sector(21));
  engine.createRocket({ x: 200, y: 200 }, 0, 0);
  const magnet = engine.createGameObject({ type: "magnet", x: 600, y: 400 });
  assert.deepEqual(engine.holes, [magnet]);
  assert.deepEqual(engine.balls, []);
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete");
});

test("from sector 32 a ball can spit a tether at a ship, at most once a tick", () => {
  for (const [level, tethered] of [[31, false], [32, true]]) {
    const engine = empty(sector(level));
    const ship = engine.createRocket({ x: 300, y: 300 }, 0, Math.PI / 2);
    const ball = engine.createGameObject({ type: "ball_small", x: nose(ship, OBJECT_RADII.ball_small), y: 300 });
    let rolls = 0;
    engine.random = () => { rolls++; return 0; };
    engine.handleCollision(ship, ball);
    assert.equal(engine.score, 1);
    Object.assign(ball, { x: nose(ship, OBJECT_RADII.ball_small), y: 300 });
    engine.handleCollision(ship, ball);
    assert.equal(ball.tether, tethered ? ship.id : null);
    assert.equal(rolls, tethered ? 1 : 0);
  }
  // Heavy balls never spit.
  const engine = empty(sector(60));
  const ship = engine.createRocket({ x: 300, y: 300 }, 0, Math.PI / 2);
  const heavy = engine.createGameObject({ type: "ball_large", x: nose(ship, OBJECT_RADII.ball_large), y: 300 });
  engine.random = () => 0;
  engine.handleCollision(ship, heavy);
  assert.equal(engine.score, 1);
  assert.equal(heavy.tether, null);
});

test("a tether is a 64-pixel spring, stiffer when squeezed, and breaks when its ship goes", () => {
  const engine = empty(sector(40));
  const ship = engine.createRocket({ x: 300, y: 300 }, 0, 0);
  const ball = engine.createGameObject({ type: "ball_small", x: 300 + 200 * S, y: 300, tether: ship.id });
  let pulls = engine.collectPulls();
  // 136 pixels stretched: 17 pixels a tick per tick, shared out by mass.
  close(pixelsPerTick(-pulls.get(ball).x / ball.mass), (200 - 64) / 8 * 1.2 / 3 * 4);
  close(pulls.get(ball).x, -pulls.get(ship).x);
  ball.x = 300 + 40 * S;
  pulls = engine.collectPulls();
  close(pixelsPerTick(pulls.get(ball).x / ball.mass), (64 - 40) * 3 / 8 * 1.2 / 3 * 4);
  ship.live = false;
  pulls = engine.collectPulls();
  assert.equal(ball.tether, null);
  assert.equal(pulls.size, 0);
});

test("ships cannot push an inspector: it holds still and sends them back at twice the speed", () => {
  const engine = empty(sector(71));
  const ship = engine.createRocket({ x: 300, y: 300 }, 0, Math.PI / 2);
  const inspector = engine.createGameObject({ type: "inspector", x: nose(ship, OBJECT_RADII.inspector), y: 300, vx: 30 });
  const spot = inspector.x;
  ship.vx = 200;
  const contact = getContact(ship, inspector);
  assert.ok(contact);
  close(contact.nx, 1);
  engine.handleCollision(ship, inspector, contact);
  assert.deepEqual([inspector.vx, inspector.vy, inspector.x], [0, 0, spot]);
  close(ship.vx, -2 * 200 - KICK * 2 / 4);
  // Balls shove it like anything else.
  const ball = engine.createGameObject({ type: "ball_small", x: inspector.x + 30, y: 300 });
  engine.handleCollision(inspector, ball);
  assert.ok(inspector.vx < 0 && ball.vx > 0);
});

test("lunatics shove whatever they touch and chase it in, whatever its mass", () => {
  for (const mass of [4, 12]) {
    const engine = empty(sector(82));
    const ship = engine.createRocket({ x: 300, y: 300 }, 0, Math.PI / 2);
    ship.mass = mass;
    const lunatic = engine.createGameObject({ type: "lunatic", x: nose(ship, OBJECT_RADII.lunatic), y: 300 });
    engine.handleCollision(ship, lunatic);
    // The ship is shoved back, away from the lunatic, which lunges after it.
    const ratio = 4 / 3.14;
    close(ship.vx, -KICK / ratio);
    close(lunatic.vx, -KICK * ratio);
  }
  // Against a newer object, both head back toward the lunatic's side.
  const engine = empty(sector(82));
  const lunatic = engine.createGameObject({ type: "lunatic", x: 300, y: 300 });
  const ball = engine.createGameObject({ type: "ball_small", x: 300 + 18, y: 300 });
  engine.handleCollision(lunatic, ball);
  assert.ok(ball.vx < 0 && lunatic.vx < 0);
});

test("lunatics chase ships like Koules, and inspectors do not move on their own", () => {
  const engine = empty(sector(90));
  const ship = engine.createRocket({ x: 700, y: 360 }, 0, 0);
  const lunatic = engine.createGameObject({ type: "lunatic", x: 400, y: 360 });
  const inspector = engine.createGameObject({ type: "inspector", x: 400, y: 200 });
  engine.updatePhysics(1 / 25);
  close(lunatic.vx, 24 * S);
  assert.deepEqual([inspector.vx, inspector.vy], [0, 0]);
  assert.ok(ship.live);
});

test("inspectors and lunatics must leave before a sector is clear", () => {
  for (const type of ["inspector", "lunatic"]) {
    const engine = empty(sector(85));
    engine.createRocket({ x: 200, y: 200 }, 0, 0);
    const foe = engine.createGameObject({ type, x: 600, y: 400 });
    engine.checkGameState();
    assert.equal(engine.gameState, "running");
    assert.equal(engine.snapshot().remainingBalls, 1);
    engine.random = () => 0.6;
    engine.destroyObject(foe, "wall");
    engine.checkGameState();
    assert.equal(engine.gameState, "levelComplete");
    assert.equal(engine.score, (type === "inspector" ? 20 : 10) + 100 + 5 * 20);
  }
});

test("lunatics, inspectors, and magnetic holes can come back from the wall as letters", () => {
  for (const type of ["lunatic", "inspector", "magnet"]) {
    const engine = empty(sector(85));
    const foe = engine.createGameObject({ type, x: OBJECT_RADII[type] - 1, y: 300, vx: -10 });
    engine.random = scripted(0.3);
    engine.destroyObject(foe, "wall");
    assert.deepEqual([foe.live, foe.type, foe.upgrade], [true, "ball_small", "M"]);
  }
});

test("sector 100 sets the Applepolisher among nine balls, with the crew a third of the arena away", () => {
  for (const crew of [1, 2, 3, 4, 5]) {
    const engine = sector(100, { crew });
    const apples = engine.objects.filter((obj) => obj.type === "apple");
    assert.equal(apples.length, 1);
    assert.deepEqual([apples[0].x, apples[0].y, apples[0].mass, apples[0].radius], [480, 360, 34, 48]);
    assert.equal(engine.objects.filter((obj) => obj.type === "ball_small").length, 9);
    assert.equal(engine.rockets.length, crew);
    for (const ship of engine.rockets) {
      close(engine.distance(ship, apples[0]), WORLD.height / 3);
      assert.equal(ship.mass, 4);
      assert.ok(ship.shield > 0);
    }
    for (const obj of engine.objects) {
      for (const other of engine.objects) {
        if (obj !== other) assert.ok(!getContact(obj, other), `${obj.type} overlaps ${other.type}`);
      }
    }
  }
  assert.equal(sector(100, { difficulty: "very-easy" }).balls.find((obj) => obj.type === "apple").mass, 24);
});

test("the finale keeps sending balls at once and ends only when the Applepolisher hits a wall", () => {
  const engine = sector(100);
  const apple = engine.balls.find((obj) => obj.type === "apple");
  assert.equal(engine.pressureStatus().reinforcementsActive, false);
  engine.random = () => 0;
  engine.updateReinforcements(1 / 25);
  assert.equal(engine.pressureStatus().reinforcementsActive, true);
  assert.equal(engine.pendingSpawns.filter((spawn) => spawn.type === "ball_small").length, 1);
  engine.random = () => 0.6;
  for (const ball of engine.balls) if (ball !== apple) ball.live = false;
  engine.pendingSpawns = [];
  engine.checkGameState();
  assert.equal(engine.gameState, "running", "running out of balls does not end the finale");
  const done = [];
  engine.on("missionComplete", (data) => done.push(data));
  engine.on("levelComplete", () => assert.fail("the finale has no next sector"));
  const score = engine.score;
  Object.assign(apple, { x: apple.radius - 1 });
  engine.destroyObject(apple, "wall");
  engine.checkGameState();
  assert.equal(engine.gameState, "missionComplete");
  assert.equal(engine.score, score + 500 + 100 + 5 * 20);
  assert.equal(done.length, 1);
  engine.nextLevel();
  assert.equal(engine.level, 100);
});

test("a light ship bounces hard off the Applepolisher, which barely moves", () => {
  const engine = empty(sector(100));
  const ship = engine.createRocket({ x: 300, y: 360 }, 0, Math.PI / 2);
  const apple = engine.createGameObject({ type: "apple", x: nose(ship, OBJECT_RADII.apple), y: 360 });
  engine.handleCollision(ship, apple);
  close(apple.vx, KICK * 4 / 34);
  close(ship.vx, -KICK * 34 / 4);
});

test("difficulty sets ship thrust and mass, drag, and bump strength from the original's five settings", () => {
  assert.deepEqual(Object.keys(DIFFICULTIES), ["very-hard", "hard", "medium", "easy", "very-easy"]);
  for (const [name, mass, acceleration, cruise, kick] of [
    ["very-hard", 2, 0.8, 1.2 * 9 * 25 * S, 20 * 25 * S / 0.9],
    ["hard", 4, 1.0, 1.2 * 9 * 25 * S, 20 * 25 * S / 0.9],
    ["medium", 4, 1.2, CRUISE, KICK],
    ["easy", 5, 2.0, CRUISE, KICK],
    ["very-easy", 7, 2.0, CRUISE, 15 * 25 * S / 0.8],
  ]) {
    const engine = sector(30, { difficulty: name });
    assert.equal(engine.difficulty, name);
    assert.deepEqual([engine.rockets[0].mass, engine.rockets[0].acceleration], [mass, acceleration]);
    close(engine.physics.cruise, cruise, 1e-6);
    close(engine.physics.kick, kick, 1e-6);
    // Early sectors still add the original's mass assistance on top.
    close(getStartingShipMass(1, mass), mass * 4 / 3);
  }
});

test("a new difficulty takes effect when the next sector starts or restarts", () => {
  const engine = sector(30);
  const medium = engine.physics;
  engine.setDifficulty("very-hard");
  assert.equal(engine.physics, medium);
  assert.equal(engine.rockets[0].mass, 4);
  engine.restartLevel();
  assert.equal(engine.rockets[0].mass, 2);
  close(engine.physics.cruise, 1.2 * 9 * 25 * S);
  engine.setDifficulty("nonsense");
  assert.equal(engine.difficulty, "medium");
  engine.startGame({ playerCount: 1, difficulty: "easy" });
  assert.deepEqual([engine.level, engine.rockets[0].acceleration], [1, 2]);
});
