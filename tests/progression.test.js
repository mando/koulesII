import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, WORLD } from "../src/game/GameEngine.js";
import { getSectorPlan, getStartingShipMass } from "../src/game/progression.js";
import { getSectorStory } from "../src/ui/storyContent.js";

function arena(sector = 1, crew = 1, pilots = []) {
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const input = { resetKeys() {}, getPlayerControls() { return {}; } };
  const engine = new GameEngine(input, null, random);
  engine.level = sector;
  engine.playerCount = crew;
  pilots.forEach((pilot, id) => {
    engine.rocketMasses[id] = pilot.mass;
    engine.rocketAccelerations[id] = pilot.acceleration;
  });
  engine.initLevel();
  engine.gameState = "running";
  return engine;
}

function loadout(massPickups, accelerationPickups = 0) {
  return { mass: 4 + massPickups * 0.8, acceleration: 1.2 + accelerationPickups * 0.13 };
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

test("sector assistance changes without losing or multiplying earned mass", () => {
  const engine = arena();
  engine.rockets[0].mass += 1.6;
  engine.rockets[0].acceleration += 0.13;
  for (const sector of [1, 2, 6, 25, 26, 99]) {
    engine.persistUpgrades();
    engine.level = sector;
    engine.initLevel();
    for (let restart = 0; restart < 3; restart++) {
      engine.restartLevel();
      for (const ship of engine.rockets) {
        assert.equal(ship.baseMass, getStartingShipMass(sector));
        assert.ok(Math.abs(ship.mass - ship.baseMass - 1.6) < 1e-10);
        assert.ok(Math.abs(ship.acceleration - 1.33) < 1e-10);
      }
    }
  }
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

test("carried mass, acceleration, and mixed upgrades bring pressure forward within bounds", () => {
  for (const pilot of [loadout(8), loadout(0, 8), loadout(4, 4)]) {
    const plan = getSectorPlan(10, 1, [pilot]);
    assert.equal(plan.pressureTier, 2);
    assert.equal(plan.graceSeconds, 2.64);
    assert.ok(plan.reinforcements.find((rule) => rule.type === "hole").roll < 200);
  }
  assert.equal(getSectorPlan(10, 1, [loadout(3)]).graceSeconds, 8);
  assert.equal(getSectorPlan(10, 1, [loadout(4)]).graceSeconds, 4);
  assert.equal(getSectorPlan(10, 1, [loadout(12)]).graceSeconds, 2);
  assert.deepEqual(getSectorPlan(99, 1, [loadout(100)]), getSectorPlan(99, 1, [loadout(12)]));
  assert.ok(getSectorPlan(99, 1, [loadout(100)]).graceSeconds >= 1);
});

test("pressure uses the strongest active pilot, excluding inactive slots and starter assistance", () => {
  assert.equal(getSectorPlan(14, 2, [loadout(0), loadout(8)]).pressureTier, 2);
  assert.equal(getSectorPlan(14, 1, [loadout(0), loadout(8)]).pressureTier, 0);
  for (const sector of [1, 2, 5, 10, 25]) assert.equal(arena(sector).sectorPlan.pressureTier, 0);
  assert.deepEqual(getSectorPlan(1, 5, Array(5).fill(loadout(100))), getSectorPlan(1, 5));
});

test("upgraded starting formations respect unlocks, crew safety, and the 30-object cap", () => {
  for (const crew of [1, 2, 5]) {
    for (const sector of [6, 7, 11, 12, 13, 14, 91, 99]) {
      const engine = arena(sector, crew, Array(crew).fill(loadout(4, 4)));
      assert.equal(engine.holes.length, sector >= 7 ? 1 : 0);
      assert.equal(engine.balls.filter((ball) => ball.type === "ball_large").length, sector >= (crew === 1 ? 14 : 12) ? 1 : 0);
      assert.ok(engine.objects.length <= 30);
      for (const obj of engine.objects) {
        assert.ok(obj.x > obj.radius && obj.x < WORLD.width - obj.radius);
        assert.ok(obj.y > obj.radius && obj.y < WORLD.height - obj.radius);
        for (const other of engine.objects) {
          if (obj !== other) assert.ok(engine.distance(obj, other) > obj.radius + other.radius);
        }
      }
      for (const ship of engine.rockets) {
        assert.ok(engine.holes.every((hole) => engine.distance(ship, hole) > 100 + ship.radius + hole.radius));
      }
    }
  }
});

test("a strong build meets a heavy ball even when it clears ordinary balls immediately", () => {
  const engine = arena(13);
  const ship = engine.rockets[0];
  for (let i = 0; i < 8; i++) {
    const pickup = engine.createGameObject({ type: "ball_small", upgrade: i < 4 ? "M" : "A", x: 400, y: 300 });
    pickup.lastHitPlayerId = ship.playerId;
    engine.destroyObject(pickup, "wall");
  }
  assert.equal(engine.sectorPlan.pressureTier, 0); // Pickups apply pressure next sector.
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.checkGameState();
  engine.nextLevel();
  assert.equal(engine.level, 14);
  assert.equal(engine.sectorPlan.pressureTier, 2);
  assert.equal(engine.holes.length, 1);
  assert.equal(engine.balls.filter((ball) => ball.type === "ball_large").length, 1);
  engine.balls.filter((ball) => ball.type === "ball_small").forEach((ball) => { ball.live = false; });
  engine.checkGameState();
  assert.equal(engine.gameState, "running");
  engine.balls.forEach((ball) => { ball.live = false; });
  engine.checkGameState();
  assert.equal(engine.gameState, "levelComplete"); // No forced wait for further waves.
});

test("upgraded spawn chances increase while retaining full arrival warnings and population limits", () => {
  for (const upgraded of [false, true]) {
    const engine = arena(7, 1, upgraded ? [loadout(8)] : []);
    engine.updateReinforcements(engine.sectorPlan.graceSeconds);
    engine.random = () => 0.004; // Fails the ordinary hole roll, passes the upgraded one.
    engine.updateReinforcements(1 / 25);
    const warning = engine.pendingSpawns.find((spawn) => spawn.type === "hole");
    assert.equal(Boolean(warning), upgraded);
    if (warning) assert.equal(warning.remaining, 2);
    assert.equal(engine.sectorPlan.reinforcements.find((rule) => rule.type === "hole").limit, 4);
  }
});

test("shared life loss preserves current sector pressure; the next sector uses the reset bonuses", () => {
  const engine = arena(14, 2, [loadout(8), loadout(0)]);
  assert.equal(engine.sectorPlan.pressureTier, 2);
  const plan = engine.sectorPlan;
  const enemies = [...engine.balls, ...engine.holes];
  engine.rockets.forEach((ship) => { ship.live = false; });
  engine.checkGameState();
  assert.equal(engine.sectorPlan, plan);
  assert.deepEqual([...engine.balls, ...engine.holes], enemies);
  assert.deepEqual(engine.rocketMasses, [4, 4, 4, 4, 4]);
  engine.gameState = "levelComplete";
  engine.nextLevel();
  assert.equal(engine.sectorPlan.pressureTier, 0);
  assert.equal(engine.holes.length, 0);
  assert.ok(engine.balls.every((ball) => ball.type === "ball_small"));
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

test("post-campaign sectors use bounded late pressure until the finale is implemented", () => {
  assert.deepEqual(getSectorPlan(10000), getSectorPlan(99));
});
