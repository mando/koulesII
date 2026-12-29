import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, STARTING_SHIPS } from "../src/game/GameEngine.js";
import { getSectorPlan } from "../src/game/progression.js";
import { HostSession } from "../src/net/HostSession.js";
import { GuestSession } from "../src/net/GuestSession.js";
import { addressSnapshot, packInput, packSnapshot, unpackInput, unpackSnapshot } from "../src/net/snapshot.js";

function numbers(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

/** Two linked peers over a pretend network with delay, jitter, and loss (each way, in ms). */
function link(clock, { delay = 0, jitter = 0, loss = 0, seed = 3 } = {}) {
  const random = numbers(seed);
  const ends = [{ ready: 0 }, { ready: 0 }];
  ends.forEach((end, i) => {
    const other = ends[1 - i];
    end.send = (message) => {
      // Reliable messages arrive in order.
      const text = JSON.stringify(message);
      end.ready = Math.max(end.ready, clock.time + delay + random() * jitter);
      clock.later(end.ready, () => other.onMessage?.(JSON.parse(text)));
    };
    end.sendFast = (data) => {
      if (random() >= loss) clock.later(clock.time + delay + random() * jitter, () => other.onFast?.(data));
    };
    end.close = () => { clock.later(clock.time + delay, () => other.onClose?.()); };
  });
  return ends;
}

function makeClock() {
  const clock = { time: 1000, queue: [], later(time, run) { this.queue.push({ time, run }); } };
  clock.advance = (ms) => {
    clock.time += ms;
    const due = clock.queue.filter((item) => item.time <= clock.time).sort((a, b) => a.time - b.time);
    clock.queue = clock.queue.filter((item) => item.time > clock.time);
    due.forEach((item) => item.run());
  };
  return clock;
}

function room({ guests = 1, network, sector = 1, seed = 42 } = {}) {
  const clock = makeClock();
  const held = Array.from({ length: 8 }, () => ({}));
  const inputFor = (i) => ({ resetKeys() {}, getControls: () => held[i], consumeReversePresses: () => 0 });
  const engine = new GameEngine(inputFor(0), { playSound() {} }, numbers(seed));
  const log = { requests: [], rosters: [], heard: [], ended: 0 };
  const host = new HostSession({ engine, name: "Ada", now: () => clock.time,
    onRequest: (action) => log.requests.push(action), onRoster: (pilots) => log.rosters.push(pilots) });
  const crew = [];
  const join = (name) => {
    const i = crew.length;
    const [near, far] = link(clock, { ...network, seed: 5 + i });
    // A guest's clock has nothing to do with the host's.
    const guest = new GuestSession({ peer: far, inputManager: inputFor(i + 1), now: () => clock.time + 5e6 * (i + 1),
      audioManager: { playSound: (name) => log.heard.push(name) }, onLeave: () => { log.ended++; },
      onRoster: (pilots, names) => { guest.roster = pilots.map((pilot, i) => [pilot, names[i]]); } });
    guest.start();
    host.addGuest(near, name);
    crew.push(guest);
    return guest;
  };
  for (let i = 0; i < guests; i++) join();
  const frame = (ms = 1000 / 60) => {
    clock.advance(ms);
    engine.update(ms / 1000);
    host.tick();
    for (const guest of crew) guest.engine.update(ms / 1000);
  };
  const run = (seconds, each = () => {}) => { for (let i = 0; i < seconds * 60; i++) { each(i); frame(); } };
  const launch = () => { engine.startGame({ ...host.launch(), sector }); };
  return { clock, engine, host, crew, held, log, join, frame, run, launch };
}

/** Leaves the ships and one far ball, and stops arrivals. */
function quiet({ engine }) {
  engine.objects = engine.objects.filter((obj) => obj.type === "rocket");
  engine.sectorPlan = { ...engine.sectorPlan, reinforcements: [], spitOdds: 0 };
  engine.createGameObject({ type: "ball_small", x: 60, y: 60 });
}

test("a snapshot carries everything a guest draws", () => {
  const engine = new GameEngine({ resetKeys() {}, getControls: () => ({}) }, null, numbers(9));
  engine.startGame({ crew: 3, sector: 85 });
  const ship = engine.fleet[2];
  Object.assign(ship, { thief: true, thrusting: true, rotation: 1.25, vx: -300.5 });
  engine.createGameObject({ type: "ball_small", upgrade: "G", x: 100.25, y: 200.5, tether: ship.id });
  engine.createGameObject({ type: "hole", x: 500, y: 100, mass: 4321 });
  engine.queueReinforcement("magnet");
  engine.queueShipArrival(1);
  const copy = unpackSnapshot(addressSnapshot(packSnapshot(engine, { epoch: 7, sequence: 99 }), 123456.75));
  assert.deepEqual([copy.epoch, copy.sequence, copy.echo], [7, 99, 123456.75]);
  assert.equal(copy.objects.length, engine.objects.length);
  copy.objects.forEach((obj, i) => {
    for (const [key, value] of Object.entries(obj)) {
      const original = engine.objects[i][key];
      if (typeof value === "number") assert.ok(Math.abs(value - original) < 0.001, `${obj.type} ${key}`);
      else assert.equal(value, original, `${obj.type} ${key}`);
    }
  });
  assert.deepEqual(copy.spawns.map(({ type, pilot }) => [type, pilot]), [["magnet", 0], ["rocket", 1]]);
  for (const junk of [new ArrayBuffer(0), new ArrayBuffer(19), new Uint8Array(200).fill(255).buffer, "x"]) assert.equal(unpackSnapshot(junk), null);
});

test("controls survive packing, and nonsense is ignored", () => {
  assert.deepEqual(unpackInput(packInput({ time: 5.5, ship: 70000, heading: 1.5, thrust: true, brake: false })),
    { time: 5.5, ship: 70000, heading: 1.5, thrust: true, brake: false });
  assert.equal(unpackInput(packInput({ time: NaN, ship: 1, heading: 1 })), null);
  assert.equal(unpackInput(new ArrayBuffer(3)), null);
  assert.equal(unpackInput("hello"), null);
});

test("each guest flies their own ship, and it answers before the host has heard", () => {
  const game = room({ guests: 2, network: { delay: 60 } });
  game.launch();
  quiet(game);
  game.run(0.5);
  const [, mine] = game.engine.fleet;
  const start = mine.x;
  const guest = game.crew[0].engine;
  assert.equal(guest.me, 1);
  assert.equal(game.crew[1].engine.me, 2);
  game.held[1] = { right: true };
  game.run(0.05);
  assert.equal(mine.x, start, "the host has not heard yet");
  assert.ok(guest.fleet[1].x > start + 1, "the guest's own ship already moves");
  assert.ok(guest.fleet[1].thrusting);
  game.run(0.3);
  assert.ok(mine.x > start + 5);
  assert.equal(game.engine.fleet[2].vx, 0);
});

test("a guest's guesses stay close to the host over a poor connection", () => {
  const game = room({ guests: 1, network: { delay: 50, jitter: 30, loss: 0.1 } });
  game.launch();
  quiet(game);
  game.engine.createGameObject({ type: "ball_small", x: 700, y: 400 });
  const shown = [];
  const truth = [];
  const headings = [{ right: true }, { down: true }, { left: true }, { up: true }];
  Object.assign(game.engine.fleet[1], { x: 420, y: 300 });
  Object.assign(game.engine.fleet[0], { x: 800, y: 600 });
  game.run(6, (i) => {
    game.held[1] = headings[Math.floor(i / 20) % 4];
    const ship = game.crew[0].engine.fleet[1];
    const real = game.engine.fleet[1];
    shown.push(ship?.live && { x: ship.x, y: ship.y });
    truth.push(real.live && { x: real.x, y: real.y, id: real.id });
  });
  // The guest is ahead by about the trip to the host: compare with what the host shows then.
  const lead = Math.round(65 / (1000 / 60));
  const errors = shown.flatMap((point, i) => i > 60 && point && truth[i + lead] ? [Math.hypot(point.x - truth[i + lead].x, point.y - truth[i + lead].y)] : [])
    .sort((a, b) => a - b);
  assert.ok(errors.length > 200);
  assert.ok(errors[Math.floor(errors.length / 2)] < 6, `median ${errors[Math.floor(errors.length / 2)]}`);
  assert.ok(errors[Math.floor(errors.length * 0.95)] < 20, `95% ${errors[Math.floor(errors.length * 0.95)]}`);
  // And it never lurches: even a hard bump moves the ship less than its own size in a frame.
  const steps = shown.slice(61).map((point, i) => Math.hypot(point.x - shown[60 + i].x, point.y - shown[60 + i].y));
  assert.ok(Math.max(...steps) < 25, `largest step ${Math.max(...steps)}`);
});

test("a full sector plays the same story on both sides", () => {
  const game = room({ guests: 1, sector: 30, network: { delay: 40, jitter: 20, loss: 0.05 } });
  const events = { host: [], guest: [] };
  const [guest] = game.crew;
  for (const name of ["shipLost", "levelComplete", "gameOver"]) {
    game.engine.on(name, (data) => events.host.push([name, data]));
    guest.engine.on(name, (data) => events.guest.push([name, data]));
  }
  game.launch();
  const steer = numbers(77);
  game.run(60, (i) => {
    if (i % 25 === 0) game.held.slice(0, 2).forEach((_, pilot) => { game.held[pilot] = [{ up: true }, { down: true }, { left: true }, { right: true }, {}][Math.floor(steer() * 5)]; });
  });
  assert.ok(events.host.length > 3);
  assert.deepEqual(events.guest, JSON.parse(JSON.stringify(events.host)));
  assert.equal(guest.engine.gameState, game.engine.gameState);
  assert.equal(guest.engine.score, game.engine.score);
  assert.ok(game.log.heard.includes("shipExplode"));
});

test("a replacement ship ignores controls sent to the wreck", () => {
  const game = room({ guests: 1, network: { delay: 100 } });
  game.launch();
  quiet(game);
  game.held[1] = { right: true };
  game.run(0.5);
  const old = game.engine.fleet[1];
  game.engine.destroyObject(old, "wall");
  game.held[1] = {};
  game.run(2.3);
  const ship = game.engine.fleet[1];
  assert.notEqual(ship, old);
  assert.ok(ship.shield > 0 && !ship.thrusting);
  assert.ok(Math.abs(game.crew[0].engine.fleet[1].rotation - ship.rotation) < 0.001);
});

test("a guest who stalls stops thrusting", () => {
  const game = room();
  game.launch();
  quiet(game);
  game.held[1] = { right: true };
  game.run(0.2);
  assert.ok(game.engine.fleet[1].thrusting);
  for (let i = 0; i < 40; i++) { game.clock.advance(16); game.engine.update(0.016); game.host.tick(); }
  assert.equal(game.engine.fleet[1].thrusting, false);
});

test("sector changes, pauses, and requests reach the other side", () => {
  const game = room({ network: { delay: 30, jitter: 40 } });
  const [guest] = game.crew;
  game.launch();
  game.run(0.3);
  game.engine.pause();
  game.run(0.2);
  assert.equal(guest.engine.gameState, "paused");
  guest.request("resume");
  guest.request("explode");
  game.run(0.2);
  assert.deepEqual(game.log.requests, ["resume"]);
  game.engine.resume();
  game.run(0.2);
  assert.equal(guest.engine.gameState, "running");
  game.engine.balls.forEach((ball) => { ball.live = false; });
  game.run(0.3);
  assert.equal(guest.engine.gameState, "levelComplete");
  game.engine.nextLevel();
  game.run(0.3);
  assert.deepEqual([guest.engine.gameState, guest.engine.level], ["running", 2]);
  assert.deepEqual(guest.engine.objects.map((obj) => obj.id).sort(), game.engine.objects.map((obj) => obj.id).sort());
});

test("a guest who leaves takes only their ship, and everyone else keeps their number", () => {
  const game = room({ guests: 2 });
  game.launch();
  quiet(game);
  game.run(0.2);
  assert.equal(game.engine.ships, STARTING_SHIPS * 3);
  game.crew[0].close();
  game.run(0.1);
  assert.deepEqual(game.log.rosters.at(-1), [0, 2]);
  assert.deepEqual(game.engine.pilots, [0, 2]);
  assert.deepEqual(game.engine.objects.filter((obj) => obj.type === "rocket").map((ship) => ship.pilot), [0, 2]);
  assert.equal(game.engine.ships, STARTING_SHIPS * 2, "no more ships than two pilots can hold");
  assert.equal(game.engine.gameState, "running");
  game.held[2] = { right: true };
  game.run(0.2);
  assert.ok(game.engine.fleet[2].thrusting);
  game.engine.balls.forEach((ball) => { ball.live = false; });
  game.run(0.1);
  game.engine.nextLevel();
  assert.deepEqual(game.engine.fleet.flatMap((ship) => ship?.live ? [ship.pilot] : []), [0, 2]);
  // The next game too, and a new friend takes the free number.
  game.engine.ships = 1;
  game.engine.fleet.forEach((ship) => ship && game.engine.destroyObject(ship, "wall"));
  game.run(0.1);
  game.launch();
  game.run(0.1);
  assert.deepEqual(game.engine.pilots, [0, 2]);
  assert.equal(game.engine.ships, STARTING_SHIPS * 2);
  assert.equal(game.crew[1].engine.me, 2);
  game.join();
  game.run(0.1);
  assert.equal(game.crew[2].engine.me, 1);
  assert.deepEqual(game.engine.pilots, [0, 1, 2]);
});

test("a friend can drop into a game started alone, land in a ring, and fly", () => {
  const game = room({ guests: 1, network: { delay: 40, jitter: 20 } });
  game.crew[0].close();
  game.run(0.2);
  game.launch();
  assert.deepEqual([game.engine.crewSize, game.engine.ships], [1, 5]);
  quiet(game);
  game.run(1);
  const mine = game.engine.fleet[0];
  const guest = game.join();
  game.run(0.3);
  assert.equal(game.engine.ships, 10);
  assert.equal(game.engine.fleet[0], mine, "the host's ship is untouched");
  assert.deepEqual([guest.engine.gameState, guest.engine.me, guest.engine.crewSize], ["running", 1, 2]);
  assert.deepEqual(guest.engine.pendingSpawns.map(({ type, pilot }) => [type, pilot]), [["rocket", 1]]);
  game.run(2);
  assert.ok(game.engine.fleet[1].live && guest.engine.fleet[1].live);
  game.held[2] = { left: true };
  game.run(0.3);
  assert.ok(game.engine.fleet[1].thrusting && guest.engine.fleet[1].thrusting);
  // The next sector meets two pilots with a crew's crowd.
  game.engine.balls.forEach((ball) => { ball.live = false; });
  game.run(0.1);
  game.engine.nextLevel();
  assert.equal(game.engine.sectorPlan.initialSmall, getSectorPlan(2, 2).initialSmall);
});

test("a friend can join a game paused before its first frame", () => {
  const game = room({ guests: 1 });
  game.crew[0].close();
  game.run(0.1);
  game.launch();
  game.engine.pause();
  const guest = game.join();
  game.run(1);
  assert.equal(guest.engine.gameState, "paused");
  assert.equal(guest.engine.objects.length, game.engine.objects.length);
  game.engine.resume();
  game.run(2.3);
  assert.ok(guest.engine.fleet[1].live);
});

test("everyone sees the pilots' names, which stay with their numbers", () => {
  const game = room({ guests: 0 });
  game.launch();
  const bob = game.join("Bob");
  const eve = game.join("Eve");
  game.join();
  game.run(0.1);
  assert.deepEqual(eve.roster, [[0, "Ada"], [1, "Bob"], [2, "Eve"], [3, ""]]);
  bob.close();
  game.run(0.1);
  assert.deepEqual(eve.roster, [[0, "Ada"], [2, "Eve"], [3, ""]]);
});

test("others see a pilot who joins later", () => {
  const game = room({ guests: 1 });
  game.launch();
  quiet(game);
  game.run(0.2);
  game.join();
  game.run(2.3);
  for (const guest of game.crew) assert.ok(guest.engine.fleet[2]?.live);
  game.held[2] = { down: true };
  game.run(0.2);
  assert.ok(game.crew[0].engine.fleet[2].thrusting);
  assert.equal(game.crew[0].engine.crewSize, 3);
});

test("joining works while paused, between sectors, and after a game over", () => {
  const game = room({ guests: 1 });
  game.launch();
  quiet(game);
  game.run(0.2);
  game.engine.pause();
  const second = game.join();
  game.run(1);
  assert.equal(second.engine.gameState, "paused");
  assert.equal(second.engine.objects.length, game.engine.objects.length, "the paused arena shows");
  game.engine.resume();
  game.run(2.3);
  assert.ok(second.engine.fleet[2].live);
  game.engine.balls.forEach((ball) => { ball.live = false; });
  game.run(0.1);
  assert.equal(game.engine.gameState, "levelComplete");
  const third = game.join();
  game.run(0.1);
  assert.equal(third.engine.gameState, "levelComplete");
  game.engine.nextLevel();
  game.run(0.1);
  assert.ok(third.engine.fleet[3].live);
  game.engine.ships = 1;
  game.engine.fleet.forEach((ship) => game.engine.destroyObject(ship, "wall"));
  game.run(0.1);
  assert.equal(game.engine.gameState, "gameOver");
  const fourth = game.join();
  game.run(0.1);
  assert.equal(fourth.engine.gameState, "menu", "waits for the next game");
  assert.ok(game.host.full);
  game.launch();
  game.run(0.1);
  assert.ok(fourth.engine.fleet[4].live);
  assert.equal(game.engine.ships, 25);
});

test("a pilot sitting out gets the ship of one who leaves", () => {
  const game = room({ guests: 2 });
  game.launch();
  quiet(game);
  game.engine.ships = 3;
  game.engine.destroyObject(game.engine.fleet[0], "wall");
  assert.equal(game.engine.shipsInPlay, 2);
  game.crew[1].close();
  game.run(2.3);
  assert.ok(game.engine.fleet[0].live);
});

test("leaving hands the engine back for solo play", () => {
  const game = room();
  const input = game.engine.inputManager;
  game.launch();
  game.run(0.1);
  game.host.close();
  game.run(0.1);
  assert.equal(game.log.ended, 1);
  assert.notEqual(game.engine.inputManager, input);
  game.engine.startGame();
  assert.equal(game.engine.crewSize, 1);
  game.engine.update(0.1);
});
