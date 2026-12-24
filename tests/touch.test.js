import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, PHYSICS_STEP } from "../src/game/GameEngine.js";
import { getStickHeading, STICK_DEAD_ZONE } from "../src/input/TouchControls.js";

test("a drag points clockwise from straight up, and a resting thumb points nowhere", () => {
  assert.equal(getStickHeading(0, -30), 0);
  assert.equal(getStickHeading(30, 0), Math.PI / 2);
  assert.equal(getStickHeading(0, 30), Math.PI);
  assert.equal(getStickHeading(STICK_DEAD_ZONE - 1, 0), null);
});

test("a stick heading turns and thrusts the ship at any angle in either steering mode", () => {
  for (const mode of ["direct", "rotate"]) {
    const controls = { heading: 0.3 };
    const engine = new GameEngine({ resetKeys() {}, getControls: () => controls }, null, () => 0.5);
    engine.setControlMode(mode);
    engine.gameState = "running";
    const ship = engine.createGameObject({ type: "rocket", x: 480, y: 360, shield: 5 });
    engine.fleet = [ship];
    engine.processInput(PHYSICS_STEP);
    assert.ok(Math.abs(ship.rotation - 0.3) < 1e-9);
    assert.ok(ship.thrusting && ship.fx > 0 && ship.fy < 0);
    assert.equal(ship.shield, 0);
    controls.heading = null;
    engine.processInput(PHYSICS_STEP);
    assert.equal(ship.thrusting, false);
    assert.ok(Math.abs(ship.rotation - 0.3) < 1e-9, "keeps its heading when the thumb lifts");
  }
});
