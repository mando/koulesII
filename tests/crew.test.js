import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP, WORLD, MAX_CREW, STARTING_SHIPS, SHIPS_PER_CLEAR } from "../src/game/GameEngine.js";
import { SHIP_BOUNDING_RADIUS } from "../src/game/collisions.js";
import { getSectorPlan, SPAWN_WARNING_SECONDS } from "../src/game/progression.js";
import { selectKouleTarget } from "../src/game/steering.js";

function crewGame({ crew = 2, sector = 1, seed = 42 } = {}) {
  const held = Array.from({ length: MAX_CREW }, () => ({}));
  const input = { resetKeys() {}, getControls: (pilot) => held[pilot] };
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const engine = new GameEngine(input, null, random);
  engine.startGame({ crew, sector });
  return { engine, held };
}

/** Leaves only the crew, with one distant ball so the sector is not clear. */
function emptyArena(engine) {
  engine.objects = engine.objects.filter((obj) => obj.type === "rocket");
  engine.sectorPlan = { ...engine.sectorPlan, reinforcements: [], spitOdds: 0 };
  return engine.createGameObject({ type: "ball_small", x: 40, y: 40 });
}

function wait(engine, seconds) {
  for (let i = 0; i < Math.round(seconds / PHYSICS_STEP); i++) engine.step(PHYSICS_STEP);
}

test("every crew size starts apart, inside the arena, and with room from enemies, at any sector", () => {
  for (let crew = 1; crew <= MAX_CREW; crew++) {
    for (const sector of [1, 14, 50, 99, 100]) {
      for (let seed = 1; seed <= 20; seed++) {
        const { engine } = crewGame({ crew, sector, seed });
        assert.deepEqual(engine.fleet.map((ship) => ship.pilot), [...Array(crew).keys()]);
        assert.equal(engine.ships, STARTING_SHIPS * crew);
        for (const ship of engine.fleet) {
          assert.ok(ship.x > SHIP_BOUNDING_RADIUS && ship.x < WORLD.width - SHIP_BOUNDING_RADIUS);
          assert.ok(ship.y > SHIP_BOUNDING_RADIUS && ship.y < WORLD.height - SHIP_BOUNDING_RADIUS);
          for (const obj of engine.objects) {
            if (obj === ship) continue;
            const room = Math.hypot(ship.x - obj.x, ship.y - obj.y) - obj.radius - SHIP_BOUNDING_RADIUS;
            assert.ok(room > (obj.type === "rocket" ? 40 : 100), `crew ${crew}, sector ${sector}: ${obj.type} at ${room}`);
          }
        }
      }
    }
  }
});

test("crew sizes outside 1 to 5 fall back to a playable one", () => {
  for (const [asked, given] of [[0, 1], [-3, 1], [NaN, 1], ["2", 2], [2.9, 2], [9, 5]]) {
    assert.equal(crewGame({ crew: asked }).engine.crewSize, given);
  }
});

test("each pilot's controls move only their own ship", () => {
  const { engine, held } = crewGame();
  emptyArena(engine);
  const [first, second] = engine.fleet;
  const start = { x: first.x, y: first.y };
  held[1] = { right: true };
  wait(engine, 0.2);
  assert.ok(second.vx > 0 && second.shield === 0);
  assert.deepEqual({ x: first.x, y: first.y }, start);
  assert.ok(first.shield > 0);
});

test("Koules hunt the nearest ship that is flying and unshielded", () => {
  const koule = { x: 0, y: 0 };
  const near = { x: 10, y: 0, live: true, shield: 0 };
  const far = { x: 50, y: 0, live: true, shield: 0 };
  assert.equal(selectKouleTarget(koule, [far, near]), near);
  near.shield = 1;
  assert.equal(selectKouleTarget(koule, [far, near]), far);
  far.live = false;
  assert.equal(selectKouleTarget(koule, [far, near]), null);
});

test("a wreck takes a ship from the shared supply and only that pilot gets a replacement", () => {
  const { engine } = crewGame();
  emptyArena(engine);
  const [first, second] = engine.fleet;
  const events = [];
  engine.on("shipLost", (event) => events.push(event));
  engine.on("shipArrived", (event) => events.push(event));
  engine.destroyObject(second, "wall");
  assert.equal(engine.pendingSpawns[0].pilot, 1);
  wait(engine, SPAWN_WARNING_SECONDS + 0.1);
  assert.deepEqual(events, [{ pilot: 1, ships: 9, replaced: true }, { pilot: 1, ships: 9 }]);
  assert.equal(engine.fleet[0], first);
  assert.notEqual(engine.fleet[1], second);
  assert.ok(engine.fleet[1].live);
  assert.equal(engine.objects.filter((obj) => obj.type === "rocket").length, 2);
});

test("with no spare ship a pilot sits out, the other flies on, and the last wreck ends the game", () => {
  const { engine } = crewGame();
  emptyArena(engine);
  engine.ships = 2;
  const losses = [];
  engine.on("shipLost", (event) => losses.push(event));
  engine.destroyObject(engine.fleet[0], "wall");
  wait(engine, 3);
  assert.equal(engine.gameState, "running");
  assert.equal(engine.fleet[0].live, false);
  engine.destroyObject(engine.fleet[1], "wall");
  engine.step(PHYSICS_STEP);
  assert.equal(engine.gameState, "gameOver");
  assert.deepEqual(losses, [{ pilot: 0, ships: 1, replaced: false }, { pilot: 1, ships: 0, replaced: false }]);
});

test("both ships lost at once share the last spare", () => {
  const { engine } = crewGame();
  emptyArena(engine);
  engine.ships = 3;
  engine.fleet.forEach((ship) => engine.destroyObject(ship, "wall"));
  assert.equal(engine.ships, 1);
  assert.equal(engine.pendingSpawns.length, 1);
  wait(engine, SPAWN_WARNING_SECONDS + 0.1);
  assert.equal(engine.gameState, "running");
  assert.equal(engine.shipsInPlay, 1);
});

test("clearing a sector returns ships for each pilot, so everyone flies again", () => {
  const { engine } = crewGame();
  emptyArena(engine);
  engine.ships = 1;
  engine.fleet[1].live = false;
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.step(PHYSICS_STEP);
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.ships, 1 + SHIPS_PER_CLEAR * 2);
  engine.nextLevel();
  assert.ok(engine.fleet.length === 2 && engine.fleet.every((ship) => ship.live));
});

test("a restart must leave a ship for every pilot", () => {
  const { engine } = crewGame();
  engine.ships = 3;
  assert.equal(engine.abandonSector(), true);
  assert.equal(engine.ships, 2);
  assert.equal(engine.abandonSector(), false);
});

test("crewmates bounce off each other for no points", () => {
  const { engine } = crewGame();
  emptyArena(engine);
  const [first, second] = engine.fleet;
  Object.assign(first, { x: 460, y: 360, shield: 0 });
  Object.assign(second, { x: 485, y: 360, shield: 0 });
  engine.checkCollisions();
  assert.ok(first.vx < 0 && second.vx > 0);
  assert.equal(engine.score, 0);
});

test("letters upgrade the ship that touches them, and tethers follow their own ship", () => {
  const { engine } = crewGame();
  emptyArena(engine);
  const [first, second] = engine.fleet;
  const events = [];
  engine.on("upgradeCollected", (event) => events.push(event));
  const base = first.acceleration;
  engine.collectLetter(second, engine.createGameObject({ type: "ball_small", upgrade: "A", x: 100, y: 100 }));
  assert.equal(first.acceleration, base);
  assert.ok(second.acceleration > base);
  assert.equal(events[0].pilot, 1);
  const ball = engine.createGameObject({ type: "ball_small", x: 100, y: 300, tether: second.id });
  engine.destroyObject(first, "wall");
  engine.collectPulls();
  assert.equal(ball.tether, second.id);
  engine.destroyObject(second, "wall");
  engine.collectPulls();
  assert.equal(ball.tether, null);
});

test("crews meet the original's larger, faster crowds, and solo plans are unchanged by default", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((crew) => getSectorPlan(1, crew).initialSmall), [4, 5, 6, 7, 8]);
  assert.deepEqual([1, 2, 3, 4, 5].map((crew) => getSectorPlan(26, crew).initialSmall), [9, 10, 16, 17, 23]);
  const roll = (crew, type) => getSectorPlan(85, crew).reinforcements.find((rule) => rule.type === type).roll;
  for (const type of ["ball_small", "ball_large", "lunatic"]) assert.ok(roll(2, type) < roll(1, type));
  assert.equal(roll(2, "hole"), roll(1, "hole"));
  for (const sector of [1, 14, 85, 100]) assert.deepEqual(getSectorPlan(sector), getSectorPlan(sector, 1));
});
