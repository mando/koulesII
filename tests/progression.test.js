import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, WORLD } from "../src/game/GameEngine.js";
import { getSectorPlan, getStartingShipMass } from "../src/game/progression.js";
import { getSectorStory } from "../src/ui/storyContent.js";

function arena(sector = 1, crew = 1) {
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const input = { resetKeys() {}, getPlayerControls() { return {}; } };
  const engine = new GameEngine(input, null, random);
  engine.level = sector;
  engine.playerCount = crew;
  engine.initLevel();
  engine.gameState = "running";
  return engine;
}

function pastGrace(engine) {
  engine.updateReinforcements(engine.sectorPlan.graceSeconds);
  assert.equal(engine.pendingSpawns.length, 0);
  engine.random = () => 0;
  engine.updateReinforcements(1 / 25);
}

test("starting mass follows the original sector assistance curve", () => {
  for (const [sector, expected] of [[1, 16 / 3], [2, 2299 / 450], [5, 992 / 225], [6, 25 / 6], [25, 4.8], [26, 4], [99, 4]]) {
    assert.ok(Math.abs(getStartingShipMass(sector) - expected) < 1e-10, `sector ${sector}`);
  }
});

test("every sector and restart starts ships at that sector's assisted mass with no carried upgrades", () => {
  const engine = arena();
  for (const sector of [1, 2, 6, 25, 26, 99]) {
    engine.rockets[0].mass += 1.6;
    engine.rockets[0].acceleration += 0.13;
    engine.level = sector;
    engine.initLevel();
    for (let restart = 0; restart < 3; restart++) {
      engine.rockets[0].mass += 0.8;
      engine.restartLevel();
      for (const ship of engine.rockets) {
        assert.equal(ship.baseMass, getStartingShipMass(sector));
        assert.equal(ship.mass, ship.baseMass);
        assert.equal(ship.acceleration, 1.2);
      }
    }
  }
});

test("starting formations respect unlocks, crew safety, and the 30-object cap", () => {
  for (const crew of [1, 2, 5]) {
    for (const sector of [6, 7, 11, 12, 13, 14, 91, 99]) {
      const engine = arena(sector, crew);
      assert.equal(engine.holes.length, 0);
      assert.equal(engine.balls.filter((ball) => ball.type === "ball_large").length, sector >= 91 ? 1 : 0);
      assert.ok(engine.objects.length <= 30);
      for (const obj of engine.objects) {
        assert.ok(obj.x > obj.radius && obj.x < WORLD.width - obj.radius);
        assert.ok(obj.y > obj.radius && obj.y < WORLD.height - obj.radius);
        for (const other of engine.objects) {
          if (obj !== other) assert.ok(engine.distance(obj, other) > obj.radius + other.radius);
        }
      }
    }
  }
});

test("collected upgrades never change sector pressure, spawn odds, or the next sector's roster", () => {
  const plain = arena(14, 2);
  const engine = arena(14, 2);
  for (const ship of engine.rockets) { ship.mass += 8; ship.acceleration += 1.3; }
  assert.deepEqual(engine.sectorPlan, plain.sectorPlan);
  engine.rockets.forEach((ship) => { ship.live = false; });
  engine.checkGameState();
  assert.deepEqual(engine.sectorPlan, plain.sectorPlan);
  engine.gameState = plain.gameState = "levelComplete";
  for (const ship of engine.rockets) ship.mass += 8;
  engine.nextLevel();
  plain.nextLevel();
  assert.deepEqual(engine.sectorPlan, plain.sectorPlan);
  assert.equal(engine.holes.length, 0);
  assert.ok(engine.balls.every((ball) => ball.type === "ball_small"));
});

test("solo starting crowds match the original standard-arena sectors", () => {
  for (const [sector, count] of [[1, 4], [10, 7], [25, 8], [50, 11], [90, 13], [99, 13]]) {
    const plan = getSectorPlan(sector);
    assert.equal(plan.initialSmall + plan.initialHeavy, count);
  }
  assert.equal(getSectorPlan(1, 2).initialSmall, 5);
  assert.equal(getSectorPlan(1, 5).initialSmall, 8);
  assert.equal(getSectorPlan(99, 5).initialSmall + getSectorPlan(99, 5).initialHeavy, 25);
});

test("holes and heavy reinforcements use the displayed-sector gates", () => {
  const types = (sector, crew = 1) => getSectorPlan(sector, crew).reinforcements.map((rule) => rule.type);
  assert.deepEqual(types(1), []);
  assert.deepEqual(types(6), ["ball_small"]);
  assert.deepEqual(types(7), ["ball_small", "hole"]);
  assert.equal(types(13).includes("ball_large"), false);
  assert.equal(types(14).includes("ball_large"), true);
  assert.equal(types(11, 2).includes("ball_large"), false);
  assert.equal(types(12, 2).includes("ball_large"), true);
  assert.equal(getSectorPlan(90).initialHeavy, 0);
  assert.equal(getSectorPlan(91).initialHeavy, 1);
});

test("heavy balls start at sector 91 and have the original mass of 8", () => {
  for (const sector of [1, 7, 14, 90, 91]) {
    const engine = arena(sector);
    assert.equal(engine.holes.length, 0);
    assert.equal(engine.balls.filter((ball) => ball.type === "ball_large").length, sector === 91 ? 1 : 0);
    if (sector === 91) assert.equal(engine.balls.find((ball) => ball.type === "ball_large").mass, 8);
  }
});

test("grace periods shorten from 24s at sector 2 to 8s at 10 and 4.8s at 50", () => {
  assert.equal(getSectorPlan(2).graceSeconds, 24);
  assert.equal(getSectorPlan(10).graceSeconds, 8);
  assert.equal(getSectorPlan(50).graceSeconds, 4.8);
});

test("the first sector never generates reinforcements", () => {
  const engine = arena();
  engine.random = () => 0;
  engine.updateReinforcements(120);
  assert.equal(engine.pendingSpawns.length, 0);
  assert.equal(engine.balls.length, 4);
  assert.equal(engine.pressureStatus().reinforcementSeconds, null);
});

test("enemy density limits count pending arrivals as well as live balls", () => {
  const engine = arena(2);
  engine.balls.slice(1).forEach((ball) => { ball.live = false; });
  pastGrace(engine);
  assert.equal(engine.pendingSpawns.length, 1);
  for (let i = 0; i < 100; i++) engine.updateReinforcements(1 / 25);
  const total = engine.balls.filter((ball) => ball.live).length + engine.pendingSpawns.length;
  assert.equal(total, 4); // Source cap: four times the zero-based level (1).
});

test("arrivals are telegraphed for two seconds and materialize outside existing objects", () => {
  const engine = arena(7);
  pastGrace(engine);
  const hole = engine.pendingSpawns.find((spawn) => spawn.type === "hole");
  assert.ok(hole);
  assert.equal(hole.remaining, 2);
  engine.random = () => 0.999;
  engine.updateReinforcements(1.99);
  assert.equal(engine.holes.length, 0);
  engine.updateReinforcements(0.01);
  assert.equal(engine.holes.length, 1);
  for (const obj of engine.objects.filter((obj) => obj.live && obj !== engine.holes[0])) {
    assert.ok(engine.distance(engine.holes[0], obj) > engine.holes[0].radius + obj.radius);
  }
});

test("a blocked warning ring cancels arrival instead of spawning on a ship", () => {
  const engine = arena(7);
  pastGrace(engine);
  const warning = engine.pendingSpawns.find((spawn) => spawn.type === "hole");
  engine.rockets[0].x = warning.x;
  engine.rockets[0].y = warning.y;
  engine.random = () => 0.999;
  engine.updateReinforcements(2);
  assert.equal(engine.holes.length, 0);
  assert.equal(engine.pendingSpawns.some((spawn) => spawn.id === warning.id), false);
});

test("late and early gates hold under forced successful spawn rolls", () => {
  for (const [sector, crew, expected] of [[6, 1, ["ball_small"]], [7, 1, ["ball_small", "hole"]], [13, 1, ["ball_small", "hole"]], [14, 1, ["ball_small", "hole", "ball_large"]], [12, 2, ["ball_small", "hole", "ball_large"]]]) {
    const engine = arena(sector, crew);
    pastGrace(engine);
    assert.deepEqual(engine.pendingSpawns.map((spawn) => spawn.type), expected);
  }
});

test("pending enemies prevent sector completion; pending holes do not", () => {
  const engine = arena(7);
  pastGrace(engine);
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.checkGameState();
  assert.equal(engine.gameState, "running");
  assert.ok(engine.snapshot().remainingBalls > 0);
  engine.pendingSpawns = engine.pendingSpawns.filter((spawn) => spawn.type === "hole");
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete");
  assert.equal(engine.pendingSpawns.length, 0);
});

test("pause freezes the reinforcement timer and warnings, while restart clears them", () => {
  const engine = arena(7);
  pastGrace(engine);
  engine.pause();
  const elapsed = engine.sectorElapsed;
  const remaining = engine.pendingSpawns[0].remaining;
  engine.update(0.1);
  engine.updateReinforcements(2);
  assert.equal(engine.sectorElapsed, elapsed);
  assert.equal(engine.pendingSpawns[0].remaining, remaining);
  engine.restartLevel();
  assert.equal(engine.pendingSpawns.length, 0);
  assert.equal(engine.sectorElapsed, 0);
  assert.equal(engine.sectorTicks, 0);
});

test("reinforcement rolls are sampled at 25 Hz regardless of update frequency", () => {
  const a = arena(7);
  const b = arena(7);
  for (let i = 0; i < 840; i++) a.updateReinforcements(1 / 60);
  for (let i = 0; i < 2016; i++) b.updateReinforcements(1 / 144);
  assert.equal(a.sectorTicks, b.sectorTicks);
  assert.deepEqual(a.pendingSpawns.map(({ type, x, y }) => ({ type, x, y })), b.pendingSpawns.map(({ type, x, y }) => ({ type, x, y })));
  assert.deepEqual(a.objects.map(({ type, x, y }) => ({ type, x, y })), b.objects.map(({ type, x, y }) => ({ type, x, y })));
});

test("briefings align with holes and crew-dependent heavy-ball introductions", () => {
  assert.equal(getSectorStory(2), null);
  assert.equal(getSectorStory(4), null);
  assert.match(getSectorStory(7).paragraphs.join(" "), /holes/);
  assert.equal(getSectorStory(12, 1), null);
  assert.equal(getSectorStory(14, 2), null);
  assert.equal(getSectorStory(12, 2).title, "Heavy company.");
  assert.equal(getSectorStory(14, 1).title, "Heavy company.");
  assert.ok(getSectorStory(91));
});

test("sector 100 is the finale, and no plan goes past it", () => {
  assert.equal(getSectorPlan(99).finale, false);
  assert.equal(getSectorPlan(100).finale, true);
  assert.deepEqual(getSectorPlan(10000), getSectorPlan(100));
});
