import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameEngine, PHYSICS_STEP, WORLD, OBJECT_RADII } from "../src/game/GameEngine.js";
import { WORLD_SCALE } from "../src/game/world.js";
import { getContact, touchesWall, SHIP_OUTLINE, SHIP_BEVEL_SIZE } from "../src/game/collisions.js";

function arena() {
  return new GameEngine({ resetKeys() {}, getPlayerControls() { return {}; } }, null, () => 0.9);
}

function worldPoint(ship, x, y) {
  const cos = Math.cos(ship.rotation);
  const sin = Math.sin(ship.rotation);
  return { x: ship.x + x * cos + y * sin, y: ship.y + x * sin - y * cos };
}

test("ship contacts match the actual extruded mesh bevel at every edge and rotation", () => {
  const shape = new THREE.Shape();
  shape.moveTo(SHIP_OUTLINE[0].x, SHIP_OUTLINE[0].y);
  SHIP_OUTLINE.slice(1).forEach(({ x, y }) => shape.lineTo(x, y));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 5 * WORLD_SCALE, bevelEnabled: true, bevelSize: SHIP_BEVEL_SIZE, bevelThickness: 0.8 * WORLD_SCALE, bevelSegments: 1, steps: 1 });
  const positions = geometry.attributes.position;
  const outer = [];
  for (let i = 0; i < positions.count; i++) {
    if (Math.abs(positions.getZ(i)) < 1e-6) outer.push({ x: positions.getX(i), y: positions.getY(i) });
  }
  const hull = SHIP_OUTLINE.map((point) => outer.reduce((nearest, candidate) =>
    Math.hypot(candidate.x - point.x, candidate.y - point.y) < Math.hypot(nearest.x - point.x, nearest.y - point.y) ? candidate : nearest,
  ));
  for (const rotation of [0, Math.PI / 2, Math.PI, Math.PI * 1.5, 0.73]) {
    const ship = { type: "rocket", x: 400, y: 360, rotation };
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const nx = (b.y - a.y) / length;
      const ny = (a.x - b.x) / length;
      for (const gap of [-0.01, 0.01]) {
        const ball = { type: "ball_small", radius: 0.2, ...worldPoint(ship, (a.x + b.x) / 2 + nx * (0.2 + gap), (a.y + b.y) / 2 + ny * (0.2 + gap)) };
        const contact = getContact(ship, ball);
        assert.equal(Boolean(contact), gap < 0, `rotation ${rotation}, edge ${i}, gap ${gap}`);
        if (contact) {
          assert.ok(Math.abs(contact.overlap - 0.01) < 1e-5);
          const reverse = getContact(ball, ship);
          assert.ok(Math.abs(contact.nx + reverse.nx) < 1e-10);
          assert.ok(Math.abs(contact.ny + reverse.ny) < 1e-10);
        }
      }
    }
  }
  geometry.dispose();
});

test("side gaps do not repel Koules or collect letters before hull contact", () => {
  for (const rotation of [0, Math.PI / 2, Math.PI, Math.PI * 1.5, 0.73]) {
    for (const [type, gap, contact] of [["ball_small", 30, 22.5], ["ball_large", 42, 34.5]]) {
      const engine = arena();
      const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 400, y: 360, rotation });
      const ball = engine.createGameObject({ type, upgrade: "A", ...worldPoint(ship, gap, 0) });
      engine.checkCollisions();
      assert.equal(ship.vx, 0);
      assert.equal(ship.vy, 0);
      assert.equal(ball.vx, 0);
      assert.equal(ball.vy, 0);
      assert.equal(ship.acceleration, 1.2);
      assert.equal(ball.upgrade, "A");
      assert.equal(engine.score, 0);
      Object.assign(ball, worldPoint(ship, contact, 0));
      engine.checkCollisions();
      assert.ok(Math.hypot(ship.vx, ship.vy) > 0);
      assert.ok(Math.abs(ship.acceleration - 1.33) < 1e-12);
      assert.equal(ball.upgrade, null);
      assert.equal(engine.score, 10 + 1); // The letter, plus the bump point.
      assert.equal(getContact(ship, ball), null);
    }
  }
});

test("nose and rear contacts follow the outline rather than the old circle", () => {
  const ship = { type: "rocket", x: 400, y: 360, rotation: 0 };
  const radius = OBJECT_RADII.ball_small;
  assert.ok(getContact(ship, { type: "ball_small", radius, x: 400, y: 360 - 24.5 * WORLD_SCALE }));
  assert.equal(getContact(ship, { type: "ball_small", radius, x: 400, y: 360 + 20 * WORLD_SCALE }), null);
});

test("contacts at the ship center and exactly on its bevel remain finite", () => {
  for (const position of [{ x: 400, y: 360 }, { x: 400, y: 360 - SHIP_OUTLINE[0].y - SHIP_BEVEL_SIZE * Math.SQRT2 }]) {
    const engine = arena();
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 400, y: 360 });
    const ball = engine.createGameObject({ type: "ball_small", ...position });
    engine.checkCollisions();
    for (const obj of [ship, ball]) {
      for (const key of ["x", "y", "vx", "vy"]) assert.ok(Number.isFinite(obj[key]));
    }
    assert.equal(getContact(ship, ball), null);
  }
});

test("ship-wall deaths follow rotated visible edges", () => {
  // At original size the hull reaches 11.7–12 units to the side and 17–17.2
  // ahead; it scales with the arena.
  const [sideClear, sideHit] = [12 * WORLD_SCALE, 11.7 * WORLD_SCALE];
  const [noseClear, noseHit] = [17.2 * WORLD_SCALE, 17 * WORLD_SCALE];
  for (const [x, y, rotation, hits] of [
    [sideClear, 200, 0, false], [sideHit, 200, 0, true],
    [200, noseClear, 0, false], [200, noseHit, 0, true],
    [WORLD.width - noseClear, 200, Math.PI / 2, false], [WORLD.width - noseHit, 200, Math.PI / 2, true],
    [200, WORLD.height - noseClear, Math.PI, false], [200, WORLD.height - noseHit, Math.PI, true],
  ]) {
    const engine = arena();
    const ship = engine.createGameObject({ type: "rocket", playerId: 0, x, y, rotation });
    assert.equal(touchesWall(ship, WORLD), hits);
    engine.updatePhysics(PHYSICS_STEP);
    assert.equal(ship.live, !hits);
  }
});

test("black holes do not absorb ships across a visible side gap", () => {
  const engine = arena();
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 400, y: 360 });
  const hole = engine.createGameObject({ type: "hole", x: 400 + 25 * WORLD_SCALE, y: 360 });
  engine.checkCollisions();
  assert.equal(ship.live, true);
  assert.equal(hole.mass, 100);
  hole.x = ship.x + 19 * WORLD_SCALE;
  engine.checkCollisions();
  assert.equal(ship.live, false);
  assert.equal(hole.mass, 104);
});

test("fast Koules still hit the narrower hull during adaptive motion steps", () => {
  const engine = arena();
  engine.gameState = "running";
  const ship = engine.createGameObject({ type: "rocket", playerId: 0, x: 300, y: 360 });
  engine.createGameObject({ type: "ball_small", x: 100, y: 360, vx: 24000 });
  engine.update(PHYSICS_STEP * 2);
  assert.equal(ship.live, true);
  assert.ok(ship.vx > 0);
});
