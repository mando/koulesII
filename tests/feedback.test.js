import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP, WORLD, OBJECT_RADII, PLAYER_COLORS, LETTER_COLORS } from "../src/game/GameEngine.js";
import { WORLD_SCALE } from "../src/game/world.js";
import { SHIP_OUTLINE } from "../src/game/collisions.js";

function arena() {
  const engine = new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, null, () => 0.999);
  engine.gameState = "running";
  const effects = [];
  engine.on("effect", (data) => effects.push(data));
  return { engine, effects };
}

test("objects keep koules.h proportions to the arena, so it is as crowded as the original", () => {
  // koules.h ROCKET 14, BALL 8, BBALL 16, HOLE and EHOLE 12, INSPECTOR 14, LUNATIC 5, APPLE 32.
  assert.deepEqual(OBJECT_RADII, {
    rocket: 21, ball_small: 12, ball_large: 24, hole: 18, magnet: 18, inspector: 21, lunatic: 7.5, apple: 48,
  });
  assert.equal(WORLD_SCALE, 1.5);
  assert.equal(SHIP_OUTLINE[0].y, 16 * WORLD_SCALE);
  // Room per Koule, in Koule areas: 640 × 460 with radius 8 in the original.
  const room = (width, height, radius) => width * height / (Math.PI * radius * radius);
  const ratio = room(WORLD.width, WORLD.height, OBJECT_RADII.ball_small) / room(640, 460, 8);
  assert.ok(ratio > 1 && ratio < 1.05, `ratio ${ratio}`);
});

test("a ship's contact pays one point per 25 Hz tick, however many substeps it spans", () => {
  const { engine } = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 300, y: 360, rotation: Math.PI / 2 });
  const ball = engine.createGameObject({ type: "ball_small", x: 330, y: 360 });
  const press = () => {
    Object.assign(ship, { x: 300, y: 360, vx: 0, vy: 0 });
    Object.assign(ball, { x: 330, y: 360, vx: 0, vy: 0 });
    engine.handleCollision(ship, ball);
  };
  press();
  press();
  assert.equal(engine.score, 1);
  // Once the tick has passed, the same contact pays again.
  Object.assign(ball, { x: 700, y: 600 });
  engine.update(2 / 25);
  press();
  assert.equal(engine.score, 2);
});

test("each object a ship touches pays, ship pairs pay once, and Koule pairs pay nothing", () => {
  const { engine } = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 300, y: 360, rotation: Math.PI / 2 });
  const other = engine.createGameObject({ type: "rocket", playerId: 1, x: 300, y: 330 });
  const a = engine.createGameObject({ type: "ball_small", x: 330, y: 360 });
  const b = engine.createGameObject({ type: "ball_small", x: 600, y: 200 });
  const c = engine.createGameObject({ type: "ball_large", x: 620, y: 200 });
  engine.handleCollision(ship, a);
  engine.handleCollision(ship, other);
  // Put the pair back in contact: a second touch in the same tick pays nothing.
  Object.assign(ship, { x: 300, y: 360 });
  Object.assign(other, { x: 300, y: 330 });
  engine.handleCollision(other, ship);
  engine.handleCollision(b, c);
  assert.equal(engine.score, 2);
});

test("bump points come from the running simulation, and holes pay only their own score", () => {
  const { engine } = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 300, y: 360, rotation: Math.PI / 2 });
  engine.createGameObject({ type: "ball_small", x: 330, y: 360 });
  engine.createGameObject({ type: "ball_small", x: 600, y: 200 });
  engine.createGameObject({ type: "ball_small", x: 620, y: 200 });
  engine.update(PHYSICS_STEP);
  assert.equal(engine.score, 1);
  const { engine: holed } = arena();
  const pilot = holed.createGameObject({ type: "rocket", playerId: 0, x: 300, y: 360 });
  holed.createGameObject({ type: "hole", x: 300, y: 360 });
  holed.handleCollision(pilot, holed.holes[0]);
  assert.equal(pilot.live, false);
  assert.equal(holed.score, 0);
  assert.ok(ship.live);
});

test("deaths explode at the object's size and color; a letter return only sparks", () => {
  const { engine, effects } = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 2, x: 300, y: 360 });
  engine.ships = [5, 5, 5];
  engine.destroyObject(ship, "wall");
  const large = engine.createGameObject({ type: "ball_large", x: 24, y: 300 });
  engine.destroyObject(large, "wall");
  const letter = engine.createGameObject({ type: "ball_small", upgrade: "M", x: 12, y: 300 });
  engine.destroyObject(letter, "wall");
  engine.random = () => 0; // The next knockout returns as an A letter.
  const returning = engine.createGameObject({ type: "ball_large", x: 24, y: 500 });
  engine.destroyObject(returning, "wall");
  assert.equal(returning.live, true);
  assert.deepEqual(effects, [
    { kind: "explosion", x: 300, y: 360, radius: OBJECT_RADII.rocket, color: PLAYER_COLORS[2] },
    { kind: "explosion", x: 24, y: 300, radius: OBJECT_RADII.ball_large, color: 0xffbf69 },
    { kind: "explosion", x: 12, y: 300, radius: OBJECT_RADII.ball_small, color: LETTER_COLORS.M },
    { kind: "spark", x: 24, y: 500, radius: OBJECT_RADII.ball_large, color: LETTER_COLORS.A },
  ]);
});
