/** Fixed-timestep arena simulation, independent of the renderer. */
import {
  getSectorPlan, getDeathmatchPlan, getStartingShipMass, rollLetter, rollDeathmatchLetter,
  SPAWN_WARNING_SECONDS, MAX_LIVE_OBJECTS, FINAL_SECTOR,
} from "./progression.js";
import { getContact, touchesWall, SHIP_BOUNDING_RADIUS } from "./collisions.js";
import { selectKouleTarget, getKouleSteering } from "./steering.js";
import { WORLD, WORLD_SCALE } from "./world.js";
export { WORLD };
export const PHYSICS_STEP = 1 / 120;
export const PLAYER_COLORS = [0x54c7ff, 0xff6b7c, 0x89e6a4, 0xffcf70, 0xc49bff];
// A and M upgrade the ship; T (thief) strips it; G (goodie) pays a random
// bonus; S (thief toolkit) arms the ship to steal once.
export const LETTER_COLORS = { A: 0x62ed96, M: 0x54b6ff, T: 0xff5a68, G: 0xffd65a, S: 0xc58cff };
export const CONTROL_MODES = ["direct", "rotate"];
export const GAME_MODES = ["cooperative", "deathmatch"];

// The five settings of gameplan.c's init_objects(), hardest first. Ships differ
// in thrust and mass; drag and bump strength (GUMM) apply to everything. Ball
// speed and mass are the same at every setting. Medium is the original default.
export const DIFFICULTIES = {
  "very-hard": { rocketSpeed: 0.8, drag: 0.9, gumm: 20, rocketMass: 2, appleMass: 40 },
  hard: { rocketSpeed: 1.0, drag: 0.9, gumm: 20, rocketMass: 4, appleMass: 40 },
  medium: { rocketSpeed: 1.2, drag: 0.8, gumm: 20, rocketMass: 4, appleMass: 34 },
  easy: { rocketSpeed: 2.0, drag: 0.8, gumm: 20, rocketMass: 5, appleMass: 24 },
  "very-easy": { rocketSpeed: 2.0, drag: 0.8, gumm: 15, rocketMass: 7, appleMass: 24 },
};

// Koules 1.4 runs at 25 Hz in a 640-wide arena, adding thrust to velocity every
// tick before multiplying it by the drag factor (SLOWDOWN). Scale movement into
// world units per second, matching its steady speeds and exponential decay
// while integrating at 120 Hz.
const ORIGINAL_HZ = 25;
const TURN_SPEED = 10 * Math.PI / 180 * ORIGINAL_HZ;
// Balls always thrust at 1.2 pixels a tick per tick, the original BALL_SPEED.
const BASE_ACCELERATION = 1.2;

function physicsFor({ drag, gumm }) {
  const damping = -Math.log(drag) * ORIGINAL_HZ;
  const cruise = BASE_ACCELERATION * drag / (1 - drag) * ORIGINAL_HZ * WORLD_SCALE;
  return {
    damping,
    // Steady speed and thrust at BASE_ACCELERATION; both scale with it.
    cruise,
    thrust: cruise * damping,
    // Original order: add thrust, apply drag, then move using the new velocity.
    // This fractional-tick factor matches that position update at every 40 ms
    // checkpoint and composes exactly across adaptive collision substeps.
    motionScale: damping / ORIGINAL_HZ * drag / (1 - drag),
    // Bumps happen after drag in the source, so their first movement is undamped.
    kick: gumm * ORIGINAL_HZ * WORLD_SCALE / drag,
  };
}

// Letter balls follow the original cooperative create_letter() (see rollLetter).
const MASS_BONUS = 0.8;
const ACCELERATION_BONUS = 0.13;
const LETTERS = ["A", "M", "T", "G", "S"];
const LETTER_POINTS = { A: 10, M: 10, T: -30, G: 30, S: 30 };
// Magnetic holes pull every unshielded ship toward them: magnetPull / distance
// pixels a tick per tick (200 cooperative, 50 deathmatch), at most 80% of a
// ball's thrust (update_forces()).
const MAGNET_MAX_PULL = 0.8;
// A spit tether is a spring with a rest length of 64 pixels: 1/8 pixel a tick
// per tick for each pixel stretched, three times as stiff when compressed.
const SPIT_LENGTH = 64;
const SPIT_STIFFNESS = 1 / 8;
// Lunatic bumps use fixed masses: the ship's base mass against the lunatic's.
const LUNATIC_MASS = 3.14;
// Deathmatch pays every surviving pilot when a ship goes down, and the last
// pilot flying a bonus (rocket_destroyed()). A lone pilot gains or loses 100
// when the round ends.
const SURVIVOR_POINTS = 100;
const LAST_PILOT_POINTS = 50;
const SOLO_ROUND_POINTS = 100;
// Points for knocking each enemy out in cooperative play, doubled in a hole.
// The original paid only bump and letter points; this edition also pays for
// each kill.
const KILL_POINTS = { ball_small: 5, ball_large: 10, lunatic: 10, inspector: 20, apple: 500 };
// Cooperative lives follow gameplan.c: each pilot gets five ships per sector and
// flies them individually. Ships left over pay 20 points each when the sector
// is cleared; losing every ship costs each pilot 100 points and the sector restarts.
export const SHIPS_PER_SECTOR = 5;
const SHIP_BONUS = 20;
const SECTOR_LOSS_PENALTY = 100;
const SECTOR_CLEAR_BONUS = 100;
// Balls ignore a ship, and bumps cannot move it, until it first thrusts or its
// shield runs out: 100 ticks at sector start and 200 after a replacement arrives.
export const START_SHIELD_SECONDS = 100 / 25;
export const ARRIVAL_SHIELD_SECONDS = 200 / 25;
// Cooperative Koules pays a point for every tick a ship touches something.
const BUMP_POINTS = 1;
const SHIP_START_CLEARANCE = 150;
const CREW_START_SPACING = 130;
// koules.h radii (ROCKET 14, BALL 8, BBALL 16, HOLE and EHOLE 12, INSPECTOR 14,
// LUNATIC 5, APPLE 32), scaled with the arena so objects fill it as densely as
// they filled the original.
export const OBJECT_RADII = {
  rocket: 14 * WORLD_SCALE,
  ball_small: 8 * WORLD_SCALE,
  ball_large: 16 * WORLD_SCALE,
  hole: 12 * WORLD_SCALE,
  magnet: 12 * WORLD_SCALE,
  inspector: 14 * WORLD_SCALE,
  lunatic: 5 * WORLD_SCALE,
  apple: 32 * WORLD_SCALE,
};
// Ship and Applepolisher masses depend on the difficulty setting.
const TYPES = {
  rocket: { radius: OBJECT_RADII.rocket, mass: 4 },
  ball_small: { radius: OBJECT_RADII.ball_small, mass: 3 },
  ball_large: { radius: OBJECT_RADII.ball_large, mass: 8 },
  hole: { radius: OBJECT_RADII.hole, mass: 100 },
  magnet: { radius: OBJECT_RADII.magnet, mass: 8 },
  inspector: { radius: OBJECT_RADII.inspector, mass: 2 },
  lunatic: { radius: OBJECT_RADII.lunatic, mass: LUNATIC_MASS },
  apple: { radius: OBJECT_RADII.apple, mass: 34 },
};
export const HOLE_TYPES = new Set(["hole", "magnet"]);
// Everything that must leave before a sector is clear.
export const ENEMY_TYPES = new Set(["ball_small", "ball_large", "lunatic", "inspector", "apple"]);
// Koules and lunatics chase the nearest ship; inspectors and the Applepolisher
// drift only where they are bumped.
const CHASER_TYPES = new Set(["ball_small", "ball_large", "lunatic"]);
// Whatever destroy() can turn into a letter ball instead of exploding.
const LETTER_CARRIERS = new Set(["ball_small", "ball_large", "lunatic", "inspector", "magnet"]);

const EXPLOSION_COLORS = {
  ball_small: 0xffbf69, ball_large: 0xffbf69, lunatic: 0xff6ad5, inspector: 0xb7a6ff, magnet: 0x74a8ff, apple: 0xff4d4d,
};

const isEnemySpawn = (spawn) => ENEMY_TYPES.has(spawn.type);
const isHole = (obj) => HOLE_TYPES.has(obj.type);
// A ship arrival ring must hold the whole hull, which reaches past its radius.
const spawnRadius = (spawn) => spawn.type === "rocket" ? SHIP_BOUNDING_RADIUS : TYPES[spawn.type].radius;

export class GameEngine {
  constructor(inputManager, audioManager, random = Math.random) {
    this.inputManager = inputManager;
    this.audioManager = audioManager;
    this.random = random;
    this.listeners = new Map();
    this.objects = [];
    this.rockets = [];
    this.gameState = "menu";
    this.mode = "cooperative";
    this.scores = [0];
    this.secondPart = false;
    this.setDifficulty("medium");
    this.applyDifficulty();
    this.controlMode = "direct";
    this.level = 1;
    this.score = 0;
    this.playerCount = 1;
    this.ships = [SHIPS_PER_SECTOR];
    this.accumulator = 0;
    this.nextObjectId = 0;
    this.nextSpawnId = 0;
    this.pendingSpawns = [];
    this.sectorElapsed = 0;
    this.sectorTicks = 0;
    this.spawnAccumulator = 0;
    this.bumpClock = 0;
    this.bumpContacts = new Set();
    this.pressureKey = null;
    this.sectorPlan = getSectorPlan(this.level, this.playerCount);
  }

  on(name, listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(listener);
    return () => this.listeners.get(name).delete(listener);
  }

  emit(name, data) {
    this.listeners.get(name)?.forEach((listener) => listener(data));
  }

  playSound(name) {
    this.audioManager?.playSound(name);
  }

  // Balls, lunatics, inspectors, and the Applepolisher: everything a sector
  // must lose before it is clear. Both lists include destroyed objects.
  get balls() {
    return this.objects.filter((obj) => ENEMY_TYPES.has(obj.type));
  }

  get holes() {
    return this.objects.filter(isHole);
  }

  setDifficulty(name) {
    // Takes effect when the next sector starts or restarts, as in the original.
    this.difficulty = name in DIFFICULTIES ? name : "medium";
  }

  applyDifficulty() {
    this.tuning = DIFFICULTIES[this.difficulty];
    this.physics = physicsFor(this.tuning);
  }

  startGame({ playerCount = 1, difficulty = this.difficulty, mode = this.mode } = {}) {
    this.setDifficulty(difficulty);
    this.mode = GAME_MODES.includes(mode) ? mode : "cooperative";
    this.playerCount = Math.max(1, Math.min(5, Math.trunc(playerCount) || 1));
    this.level = 1;
    this.score = 0;
    this.scores = Array(this.playerCount).fill(0);
    this.initLevel();
    this.gameState = "running";
    this.playSound("gameStart");
    this.notify();
  }

  clearGame() {
    this.objects = [];
    this.rockets = [];
    this.pendingSpawns = [];
    this.sectorElapsed = 0;
    this.sectorTicks = 0;
    this.spawnAccumulator = 0;
    this.bumpClock = 0;
    this.bumpContacts.clear();
    this.pressureKey = null;
    this.secondPart = false;
    // In deathmatch, the level counts rounds and does not change the plan.
    this.sectorPlan = this.mode === "deathmatch" ? getDeathmatchPlan(this.playerCount) :
      getSectorPlan(this.level, this.playerCount);
    this.applyDifficulty();
    this.accumulator = 0;
    this.inputManager.resetKeys();
    this.emit("clear");
  }

  initLevel() {
    this.clearGame();
    const { deathmatch, solo } = this.sectorPlan;
    // Deathmatch pilots get one ship a round.
    this.ships = Array(this.playerCount).fill(deathmatch ? 1 : SHIPS_PER_SECTOR);
    if (this.sectorPlan.finale) this.placeFinaleCrew();
    else if (deathmatch && !solo) this.placeRivals();
    else this.placeCrew();
    const initialTypes = [
      ...Array(this.sectorPlan.initialHeavy).fill("ball_large"),
      ...Array(this.sectorPlan.initialSmall).fill("ball_small"),
    ];
    for (const type of initialTypes) {
      const position = this.findPosition(65, (point) =>
        this.objects.every((obj) => this.distance(point, obj) > TYPES[type].radius +
          (obj.type === "rocket" ? SHIP_BOUNDING_RADIUS + SHIP_START_CLEARANCE : obj.radius + 24)),
      );
      this.createGameObject({ type, ...position });
    }
    if (deathmatch && solo) {
      // The lone pilot's opponent starts tied to the ship.
      const position = this.findPosition(65, (point) => this.objects.every((obj) => this.distance(point, obj) >
        OBJECT_RADII.lunatic + SHIP_BOUNDING_RADIUS + SHIP_START_CLEARANCE));
      this.createGameObject({ type: "lunatic", ...position, tether: this.rockets[0].id });
    }
    for (const type of this.sectorPlan.openingArrivals ?? []) this.queueReinforcement(type);
    this.notify();
  }

  placeRivals() {
    // Rivals start spread around the arena center, facing along the circle.
    const start = this.random() * Math.PI * 2;
    for (let playerId = 0; playerId < this.playerCount; playerId++) {
      const angle = start + playerId * Math.PI * 2 / this.playerCount;
      const position = {
        x: WORLD.width / 2 + Math.sin(angle) * WORLD.height / 3,
        y: WORLD.height / 2 - Math.cos(angle) * WORLD.height / 3,
      };
      this.createRocket(position, playerId, angle + Math.PI / 2, START_SHIELD_SECONDS);
    }
  }

  placeFinaleCrew() {
    // The Applepolisher sits in the middle; ships start a third of the arena's
    // height away, evenly spread around it and facing along the circle.
    this.createGameObject({ type: "apple", x: WORLD.width / 2, y: WORLD.height / 2 });
    const start = this.random() * Math.PI * 2;
    for (let playerId = 0; playerId < this.playerCount; playerId++) {
      const angle = start + playerId * Math.PI * 2 / this.playerCount;
      const position = {
        x: WORLD.width / 2 + Math.sin(angle) * WORLD.height / 3,
        y: WORLD.height / 2 - Math.cos(angle) * WORLD.height / 3,
      };
      this.createRocket(position, playerId, angle + Math.PI / 2, START_SHIELD_SECONDS);
    }
  }

  placeCrew() {
    // Keep the crew together so enemy placement always has ample space outside
    // their reserved maneuvering area, even with a full late-sector crowd.
    const formationRadius = this.playerCount === 1 ? 0 : CREW_START_SPACING / (2 * Math.sin(Math.PI / this.playerCount));
    const margin = SHIP_START_CLEARANCE + SHIP_BOUNDING_RADIUS + formationRadius;
    const center = {
      x: margin + this.random() * (WORLD.width - margin * 2),
      y: margin + this.random() * (WORLD.height - margin * 2),
    };
    const angle = this.random() * Math.PI * 2;
    const positions = Array.from({ length: this.playerCount }, (_, playerId) => ({
      x: center.x + Math.cos(angle + playerId * Math.PI * 2 / this.playerCount) * formationRadius,
      y: center.y + Math.sin(angle + playerId * Math.PI * 2 / this.playerCount) * formationRadius,
    }));
    positions.forEach((position, playerId) => {
      this.createRocket(position, playerId, this.playerCount === 1 ?
        Math.atan2(WORLD.width / 2 - position.x, position.y - WORLD.height / 2) :
        Math.atan2(position.x - center.x, center.y - position.y), START_SHIELD_SECONDS);
    });
  }

  createRocket(position, playerId, rotation, shield = 0) {
    // Every ship starts a sector, restart, or replacement with base stats,
    // as in the original: letter upgrades last only for the current sector.
    // Deathmatch ships get no early-sector mass assistance.
    const startingMass = this.mode === "deathmatch" ? this.tuning.rocketMass :
      getStartingShipMass(this.level, this.tuning.rocketMass);
    const ship = this.createGameObject({
      type: "rocket", ...position, playerId, rotation, mass: startingMass, baseMass: startingMass, shield,
      acceleration: this.tuning.rocketSpeed,
    });
    // Keep pilots in order so rockets[n] stays pilot n after replacements.
    this.rockets.sort((a, b) => a.playerId - b.playerId);
    return ship;
  }

  setControlMode(mode) {
    this.controlMode = CONTROL_MODES.includes(mode) ? mode : "direct";
  }

  queueShipArrival(playerId) {
    // Like the source's creator_rocket(), a replacement materializes after the
    // same two-second warning as reinforcements, while the arena keeps moving.
    let position;
    // A moving crowd may no longer have room for the opening clearance.
    // Relax the buffer when needed, without moving enemies or arrival rings.
    for (const padding of [SHIP_START_CLEARANCE, 100, 50, 24, 0]) {
      position = this.tryFindPosition(SHIP_BOUNDING_RADIUS + padding, (point) =>
        this.objects.every((obj) => !obj.live || this.distance(point, obj) > SHIP_BOUNDING_RADIUS +
          (obj.type === "rocket" ? SHIP_BOUNDING_RADIUS + Math.min(padding, CREW_START_SPACING - 2 * SHIP_BOUNDING_RADIUS) :
            obj.radius + padding)) &&
        this.pendingSpawns.every((spawn) => this.distance(point, spawn) > SHIP_BOUNDING_RADIUS + spawnRadius(spawn) +
          (spawn.type === "rocket" ? Math.min(padding, CREW_START_SPACING - 2 * SHIP_BOUNDING_RADIUS) : padding)),
      );
      if (position) break;
    }
    if (!position) throw new Error("Unable to find a safe ship arrival position.");
    const spawn = { id: this.nextSpawnId++, type: "rocket", playerId, ...position, remaining: SPAWN_WARNING_SECONDS };
    this.pendingSpawns.push(spawn);
    return spawn;
  }

  landShip({ x, y, playerId }) {
    // Swap out the pilot's wrecked ship; its replacement starts at rest.
    this.objects = this.objects.filter((obj) => obj.type !== "rocket" || obj.playerId !== playerId);
    this.rockets = this.rockets.filter((obj) => obj.playerId !== playerId);
    const rotation = Math.atan2(WORLD.width / 2 - x, y - WORLD.height / 2);
    const ship = this.createRocket({ x, y }, playerId, rotation, ARRIVAL_SHIELD_SECONDS);
    // Face the longest clear route, preferring the arena center on ties.
    let bestDistance = -1;
    for (let direction = 0; direction < 16; direction++) {
      const heading = rotation + direction * Math.PI / 8;
      let distance = 0;
      for (let travel = 12; travel <= 120; travel += 12) {
        const ahead = { ...ship, rotation: heading,
          x: ship.x + Math.sin(heading) * travel, y: ship.y - Math.cos(heading) * travel };
        if (touchesWall(ahead, WORLD) || this.objects.some((obj) => obj !== ship && obj.live && getContact(ahead, obj)) ||
          this.pendingSpawns.some((spawn) => this.distance(ahead, spawn) <= SHIP_BOUNDING_RADIUS + spawnRadius(spawn))) break;
        distance = travel;
      }
      if (distance > bestDistance) { bestDistance = distance; ship.rotation = heading; }
    }
    this.emit("shipArrived", { playerId, ships: this.ships[playerId] });
    return ship;
  }

  distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  findPosition(margin, isSafe) {
    const position = this.tryFindPosition(margin, isSafe);
    if (position) return position;
    throw new Error("Unable to find a safe arena position.");
  }

  tryFindPosition(margin, isSafe) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const point = {
        x: margin + this.random() * (WORLD.width - margin * 2),
        y: margin + this.random() * (WORLD.height - margin * 2),
      };
      if (isSafe(point)) return point;
    }
    // Deterministic fallback also handles repeated random values during tests.
    for (let y = margin; y <= WORLD.height - margin; y += 24) {
      for (let x = margin; x <= WORLD.width - margin; x += 24) {
        if (isSafe({ x, y })) return { x, y };
      }
    }
    return null;
  }

  createGameObject({ type, upgrade = null, ...config }) {
    const mass = type === "apple" ? this.tuning.appleMass : TYPES[type].mass;
    const obj = {
      id: this.nextObjectId++, type, ...TYPES[type], mass,
      x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 0,
      rotation: 0, playerId: -1, live: true, thrusting: false, reverseHeld: false, shield: 0,
      acceleration: BASE_ACCELERATION,
      // Letter balls are physically ordinary Koules carrying a pickup.
      upgrade: type.startsWith("ball_") && LETTERS.includes(upgrade) ? upgrade : null,
      baseMass: mass,
      // A ship carrying the thief toolkit steals on its next contact.
      thief: false,
      // The id of the ship a spitting ball is tied to.
      tether: null,
      ...config,
    };
    this.objects.push(obj);
    if (type === "rocket") this.rockets.push(obj);
    return obj;
  }

  update(seconds) {
    if (this.gameState !== "running") return;
    this.accumulator += Math.max(seconds, 0);
    while (this.accumulator + 1e-10 >= PHYSICS_STEP && this.gameState === "running") {
      this.accumulator -= PHYSICS_STEP;
      this.step(PHYSICS_STEP);
    }
  }

  step(seconds) {
    let remaining = seconds;
    // Recheck speeds after each bump: repulsion can launch an object much faster
    // than cruising speed, and it must not skip a hole or another object.
    while (remaining > 1e-10) {
      const speed = Math.max(1, ...this.objects.filter((obj) => obj.live && !isHole(obj)).map((obj) =>
        Math.max(Math.hypot(obj.vx, obj.vy), this.physics.cruise * obj.acceleration / BASE_ACCELERATION),
      ));
      const delta = Math.min(remaining, 6 / speed);
      this.processInput(delta);
      this.updatePhysics(delta);
      this.checkCollisions();
      remaining -= delta;
      // Bump points count contacts per original 25 Hz tick, not per substep.
      this.bumpClock += delta;
      if (this.bumpClock + 1e-10 >= 1 / ORIGINAL_HZ) {
        this.bumpClock -= 1 / ORIGINAL_HZ;
        this.bumpContacts.clear();
      }
    }
    this.checkGameState();
    if (this.gameState === "running") this.updateReinforcements(seconds);
  }

  canSpawnAt(point, type, padding = 24) {
    const radius = TYPES[type].radius;
    return this.objects.every((obj) => !obj.live || this.distance(point, obj) > radius + obj.radius + padding) &&
      this.pendingSpawns.every((spawn) => this.distance(point, spawn) > radius + spawnRadius(spawn) + padding);
  }

  queueReinforcement(type) {
    if (this.objects.filter((obj) => obj.live).length + this.pendingSpawns.length >= MAX_LIVE_OBJECTS) return null;
    const position = this.tryFindPosition(40, (point) => this.canSpawnAt(point, type));
    if (!position) return null;
    const spawn = { id: this.nextSpawnId++, type, ...position, remaining: SPAWN_WARNING_SECONDS };
    this.pendingSpawns.push(spawn);
    return spawn;
  }

  updateReinforcements(seconds) {
    if (this.gameState !== "running") return;
    this.sectorElapsed += seconds;
    let changed = false;
    const arriving = [];
    this.pendingSpawns = this.pendingSpawns.filter((spawn) => {
      spawn.remaining -= seconds;
      if (spawn.remaining > 1e-10) return true;
      arriving.push(spawn);
      return false;
    });
    for (const spawn of arriving) {
      // A replacement ship always lands: no hole can arrive on its ring, and its
      // shield keeps it in place while it bumps away any ball that drifted in.
      if (spawn.type === "rocket") this.landShip(spawn);
      // A pilot or ball may have entered the warning ring. Cancel that arrival
      // instead of materializing an enemy on top of an existing object.
      else if (this.canSpawnAt(spawn, spawn.type, 4)) this.createGameObject({ type: spawn.type, x: spawn.x, y: spawn.y });
      changed = true;
    }
    this.spawnAccumulator += seconds;
    while (this.spawnAccumulator + 1e-10 >= 1 / ORIGINAL_HZ) {
      this.spawnAccumulator -= 1 / ORIGINAL_HZ;
      this.sectorTicks++;
      if (this.sectorTicks <= this.sectorPlan.graceTicks) continue;
      for (const rule of this.sectorPlan.reinforcements) {
        if (rule.afterClear && !this.secondPart) continue;
        const count = this.objects.filter((obj) => obj.live && obj.type === rule.type).length +
          this.pendingSpawns.filter((spawn) => spawn.type === rule.type).length;
        if (count < rule.limit && Math.floor(this.random() * rule.roll) === 0) {
          changed = Boolean(this.queueReinforcement(rule.type)) || changed;
        }
      }
    }
    const pressure = this.pressureStatus();
    const key = pressure.reinforcementsActive ? "active" : pressure.reinforcementSeconds;
    if (key !== this.pressureKey) {
      this.pressureKey = key;
      this.emit("pressureUpdate", pressure);
    }
    if (changed) this.notify();
  }

  pressureStatus() {
    const eligible = this.sectorPlan.reinforcements.length > 0;
    return {
      reinforcementSeconds: eligible ? Math.max(0, Math.ceil(this.sectorPlan.graceSeconds - this.sectorElapsed)) : null,
      reinforcementsActive: eligible && this.sectorTicks > this.sectorPlan.graceTicks,
    };
  }

  processInput(seconds) {
    this.objects.forEach((obj) => { obj.fx = 0; obj.fy = 0; });
    for (let playerId = 0; playerId < this.playerCount; playerId++) {
      // Drop flips pressed while a pilot waits for a ship, so none fire on arrival.
      if (!this.rockets.some((rocket) => rocket.live && rocket.playerId === playerId)) {
        this.inputManager.consumeReversePresses?.(playerId);
      }
    }
    this.rockets.forEach((rocket) => {
      if (!rocket.live) return;
      const controls = this.inputManager.getPlayerControls(rocket.playerId);
      // Always drain queued flips so a press made while steering directly
      // cannot fire later after switching to rotate mode.
      const reversePresses = this.inputManager.consumeReversePresses?.(rocket.playerId)
        ?? (controls.down && !rocket.reverseHeld ? 1 : 0);
      rocket.reverseHeld = Boolean(controls.down);
      let forward;
      if (this.controlMode === "rotate") {
        rocket.rotation += ((controls.right ? 1 : 0) - (controls.left ? 1 : 0)) * TURN_SPEED * seconds;
        // Reverse once per press, then keep thrusting along the new heading.
        rocket.rotation += reversePresses * Math.PI;
        forward = controls.up || controls.down ? 1 : 0;
      } else {
        // The original's default keyboard mode: the held keys pick one of eight
        // headings, which the ship takes at once while it thrusts. Opposing
        // keys cancel; with nothing held, the ship keeps its last heading.
        const dx = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
        const dy = (controls.down ? 1 : 0) - (controls.up ? 1 : 0);
        forward = dx || dy ? 1 : 0;
        if (forward) rocket.rotation = Math.atan2(dx, -dy);
      }
      rocket.rotation = (rocket.rotation % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const thrust = this.physics.thrust * rocket.acceleration / BASE_ACCELERATION * rocket.mass;
      const sin = Math.sin(rocket.rotation);
      const cos = Math.cos(rocket.rotation);
      rocket.fx = sin * forward * thrust;
      rocket.fy = -cos * forward * thrust;
      rocket.thrusting = forward !== 0;
      // Thrust drops the shield at once, as accel() cleared the source's timer.
      rocket.shield = rocket.thrusting ? 0 : Math.max(0, rocket.shield - seconds);
      if (controls.brake) {
        rocket.vx *= Math.pow(0.95, seconds * 60);
        rocket.vy *= Math.pow(0.95, seconds * 60);
        rocket.fx -= rocket.vx * 6;
        rocket.fy -= rocket.vy * 6;
      }
    });
  }

  // A force giving this many original pixels a tick per tick of acceleration.
  tickForce(pixelsPerTick, mass) {
    return this.physics.thrust * pixelsPerTick / BASE_ACCELERATION * mass;
  }

  // Extra forces from magnetic holes and spit tethers, added after thrust.
  collectPulls() {
    const pulls = new Map();
    const add = (obj, x, y) => {
      const pull = pulls.get(obj) ?? { x: 0, y: 0 };
      pull.x += x;
      pull.y += y;
      pulls.set(obj, pull);
    };
    this.pullMagnets(add);
    this.pullTethers(add);
    return pulls;
  }

  pullMagnets(add) {
    for (const magnet of this.objects) {
      if (!magnet.live || magnet.type !== "magnet") continue;
      for (const ship of this.rockets) {
        if (!ship.live || ship.shield > 0) continue;
        const dx = magnet.x - ship.x;
        const dy = magnet.y - ship.y;
        const distance = Math.hypot(dx, dy);
        if (distance === 0) continue;
        const pull = Math.min(BASE_ACCELERATION * this.sectorPlan.magnetPull / (distance / WORLD_SCALE),
          BASE_ACCELERATION * MAGNET_MAX_PULL);
        const force = this.tickForce(pull, ship.mass);
        add(ship, dx / distance * force, dy / distance * force);
      }
    }
  }

  pullTethers(add) {
    // The spring pulls ball and ship together with equal speed changes scaled
    // by each one's mass, so it hauls a light ship more than a heavy one.
    for (const ball of this.objects) {
      if (ball.tether === null) continue;
      // In deathmatch, the "ball" can be another ship, or the solo lunatic.
      const ship = this.rockets.find((rocket) => rocket.id === ball.tether);
      if (!ball.live || !ship?.live) { ball.tether = null; continue; }
      const dx = ship.x - ball.x;
      const dy = ship.y - ball.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) continue;
      // Deathmatch lines go slack until stretched to twice their length.
      if (this.sectorPlan.deathmatch && distance / WORLD_SCALE < 2 * SPIT_LENGTH) continue;
      let stretch = distance / WORLD_SCALE - SPIT_LENGTH;
      if (stretch < 0) stretch *= 3;
      const force = this.tickForce(stretch * SPIT_STIFFNESS * BASE_ACCELERATION, 1);
      add(ball, dx / distance * force, dy / distance * force);
      add(ship, -dx / distance * force, -dy / distance * force);
    }
  }

  updatePhysics(seconds) {
    const { damping, motionScale } = this.physics;
    const drag = Math.exp(-damping * seconds);
    const response = (1 - drag) / damping;
    const motionResponse = response * motionScale;
    const pulls = this.collectPulls();
    this.objects.forEach((obj) => {
      if (!obj.live || isHole(obj)) return;
      if (CHASER_TYPES.has(obj.type)) {
        const target = selectKouleTarget(obj, this.rockets) || { x: WORLD.width / 2, y: WORLD.height / 2 };
        const steering = getKouleSteering(obj, target);
        const thrust = this.physics.thrust * obj.acceleration / BASE_ACCELERATION * obj.mass;
        obj.fx = steering.x * thrust;
        obj.fy = steering.y * thrust;
      }
      const pull = pulls.get(obj);
      if (pull) {
        obj.fx += pull.x;
        obj.fy += pull.y;
      }
      // Fractional original ticks: velocity matches geometric drag, while
      // position includes the immediate movement caused by fresh thrust.
      const ax = obj.fx / obj.mass;
      const ay = obj.fy / obj.mass;
      obj.x += obj.vx * motionResponse + ax / damping * (seconds - motionResponse);
      obj.y += obj.vy * motionResponse + ay / damping * (seconds - motionResponse);
      obj.vx = obj.vx * drag + ax * response;
      obj.vy = obj.vy * drag + ay * response;
      if (touchesWall(obj, WORLD)) {
        this.destroyObject(obj, "wall");
      }
    });
  }

  checkCollisions() {
    for (let i = 0; i < this.objects.length; i++) {
      for (let j = i + 1; j < this.objects.length; j++) {
        const a = this.objects[i];
        const b = this.objects[j];
        // Holes never move, and arrivals keep them apart.
        if (!a.live || !b.live || (isHole(a) && isHole(b))) continue;
        const contact = getContact(a, b);
        if (contact) this.handleCollision(a, b, contact);
      }
    }
  }

  handleCollision(a, b, contact = getContact(a, b)) {
    if (!contact) return;
    const hole = isHole(a) ? a : isHole(b) ? b : null;
    if (hole) {
      // Holes swallow everything except the Applepolisher. A magnetic hole
      // collapses after one meal.
      const victim = a === hole ? b : a;
      if (victim.type !== "apple") {
        this.destroyObject(victim, "hole");
        hole.mass += victim.mass;
      }
      if (hole.type === "magnet") this.destroyObject(hole, "collapse");
      return;
    }
    // A ship collects a letter ball on contact, then bumps it like any Koule.
    const ship = a.type === "rocket" ? a : b.type === "rocket" ? b : null;
    const ball = ship === a ? b : a;
    // Ship contacts pay a point, steal, and may spit once per original tick.
    const newTick = ship ? this.scoreBump(a, b) : false;
    if (newTick) this.steal(a, b);
    if (ship && ball.upgrade) this.collectLetter(ship, ball);
    if (newTick && ball.type === "ball_small" && this.sectorPlan.spitOdds &&
      Math.floor(this.random() * this.sectorPlan.spitOdds) === 0) ball.tether = ship.id;
    // Deathmatch ships can tie each other together at half that rate; the line
    // runs from the later ship to the earlier one.
    else if (newTick && ball.type === "rocket" && this.sectorPlan.deathmatch &&
      Math.floor(this.random() * 2 * this.sectorPlan.spitOdds) === 0) {
      const [first, second] = a.id < b.id ? [a, b] : [b, a];
      second.tether = first.id;
    }
    const { nx, ny, overlap } = contact;
    // A shielded ship holds its position: the other object takes the whole
    // separation, and the ship keeps no velocity from the bump. An inspector
    // holds still against ships the same way.
    const inspector = ship && ball.type === "inspector" ? ball : null;
    const aFixed = a.shield > 0 || a === inspector;
    const bFixed = b.shield > 0 || b === inspector;
    const aShare = aFixed === bFixed ? b.mass / (a.mass + b.mass) : aFixed ? 0 : 1;
    a.x -= nx * overlap * aShare;
    a.y -= ny * overlap * aShare;
    b.x += nx * overlap * (1 - aShare);
    b.y += ny * overlap * (1 - aShare);
    const kick = this.physics.kick;
    const lunatic = a.type === "lunatic" ? a : b.type === "lunatic" ? b : null;
    if (lunatic) {
      this.lunaticBump(lunatic, lunatic === a ? b : a, lunatic === a ? { x: nx, y: ny } : { x: -nx, y: -ny });
    } else {
      // Original GUMM repulsion depends on mass ratio, not impact velocity.
      // Separation above makes each contact a bump, including stationary overlaps.
      const ratio = a.mass / b.mass;
      const approach = inspector ? { vx: ship.vx, vy: ship.vy } : null;
      a.vx -= nx * kick / ratio;
      a.vy -= ny * kick / ratio;
      b.vx += nx * kick * ratio;
      b.vy += ny * kick * ratio;
      if (inspector) {
        // The inspector stays put. A ship running into it keeps the bump's push
        // and bounces back the way it came at twice its speed.
        inspector.vx = 0;
        inspector.vy = 0;
        const sign = ship === a ? 1 : -1;
        if ((approach.vx * nx + approach.vy * ny) * sign > 0) {
          ship.vx -= 3 * approach.vx;
          ship.vy -= 3 * approach.vy;
        }
      }
    }
    for (const ship of [a, b]) {
      if (ship.shield > 0) { ship.vx = 0; ship.vy = 0; }
    }
    this.playSound("collision");
  }

  lunaticBump(lunatic, other, normal) {
    // The source bumps lunatics with a negative mass ratio, so they never bounce
    // off. Against a ship, or anything older, both lunge along the line from
    // the lunatic: the other object is shoved away and the lunatic chases it
    // in, staying in contact to shove again. Against anything newer, both
    // head the other way instead. Masses are fixed, so upgrades do not help.
    const ratio = this.tuning.rocketMass / LUNATIC_MASS;
    const kick = this.physics.kick;
    const ahead = other.type === "rocket" || (lunatic.type !== "rocket" && other.id < lunatic.id) ? 1 : -1;
    other.vx += normal.x * ahead * kick / ratio;
    other.vy += normal.y * ahead * kick / ratio;
    lunatic.vx += normal.x * ahead * kick * ratio;
    lunatic.vy += normal.y * ahead * kick * ratio;
  }

  steal(a, b) {
    // The thief toolkit's single theft, from colisions(). Two thieves swap
    // masses. A thief takes a heavy ball's extra weight, or another ship's
    // upgrades, leaving that ship below base acceleration.
    const base = { mass: this.tuning.rocketMass, acceleration: this.tuning.rocketSpeed };
    if (a.thief && b.thief) {
      [a.mass, b.mass] = [b.mass, a.mass];
      a.thief = b.thief = false;
    } else {
      const thief = a.thief ? a : b.thief ? b : null;
      const victim = thief === a ? b : a;
      if (!thief) return;
      if (victim.type === "ball_large") {
        thief.mass += victim.mass - TYPES.ball_small.mass;
        victim.mass = TYPES.ball_small.mass;
      } else if (victim.type === "rocket") {
        thief.mass += victim.mass - base.mass;
        thief.acceleration += victim.acceleration - base.acceleration;
        victim.mass = base.mass;
        victim.acceleration = base.acceleration - ACCELERATION_BONUS;
      } else return;
      thief.thief = false;
    }
    this.playSound("theft");
    for (const ship of [a, b]) if (ship.type === "rocket") this.emitPilot(ship, "theft");
  }

  scoreBump(a, b) {
    // As in the source's colisions(), each ship contact pays once per tick:
    // a quick bump earns a point, and holding a push keeps earning them.
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (this.bumpContacts.has(key)) return false;
    this.bumpContacts.add(key);
    if (!this.sectorPlan.deathmatch) this.addScore(BUMP_POINTS);
    return true;
  }

  collectLetter(ship, ball) {
    const upgrade = ball.upgrade;
    if (upgrade === "A") ship.acceleration += ACCELERATION_BONUS;
    else if (upgrade === "M") ship.mass += MASS_BONUS;
    else if (upgrade === "T") {
      // The thief takes every upgrade and a little acceleration besides.
      ship.mass = this.tuning.rocketMass;
      ship.acceleration = this.tuning.rocketSpeed - ACCELERATION_BONUS;
    } else if (upgrade === "G") {
      // The goodie returns stolen goods: 0–4 acceleration and 0–9 mass bonuses.
      ship.acceleration += ACCELERATION_BONUS * Math.floor(this.random() * 5);
      ship.mass += MASS_BONUS * Math.floor(this.random() * 10);
    } else ship.thief = true;
    ball.upgrade = null; // Back to an ordinary Koule, which can drop another letter later.
    if (this.sectorPlan.deathmatch) this.addPilotScore(ship.playerId, LETTER_POINTS[upgrade]);
    else this.addScore(LETTER_POINTS[upgrade]);
    this.playSound(upgrade === "T" ? "theft" : "powerUp");
    this.emit("effect", { kind: "spark", x: ball.x, y: ball.y, color: LETTER_COLORS[upgrade] });
    this.emitPilot(ship, "upgradeCollected", { upgrade });
  }

  emitPilot(ship, name, data = {}) {
    this.emit(name, {
      playerId: ship.playerId, mass: ship.mass, acceleration: ship.acceleration, thief: ship.thief, ...data,
    });
  }

  rollLetter() {
    if (this.sectorPlan.deathmatch) return rollDeathmatchLetter(this.random);
    return rollLetter(this.level, this.random, this.sectorTicks > this.sectorPlan.graceTicks);
  }

  makeLetterBall(ball, upgrade) {
    // Like the source's destroy(), the Koule survives the wall: it returns just
    // inside the arena with its outward velocity reversed, as a small letter ball.
    const { radius, mass } = TYPES.ball_small;
    if (ball.x <= ball.radius) {
      ball.x = radius + 1;
      ball.vx = Math.abs(ball.vx);
    } else if (ball.x >= WORLD.width - ball.radius) {
      ball.x = WORLD.width - radius - 1;
      ball.vx = -Math.abs(ball.vx);
    }
    if (ball.y <= ball.radius) {
      ball.y = radius + 1;
      ball.vy = Math.abs(ball.vy);
    } else if (ball.y >= WORLD.height - ball.radius) {
      ball.y = WORLD.height - radius - 1;
      ball.vy = -Math.abs(ball.vy);
    }
    Object.assign(ball, { type: "ball_small", radius, mass, baseMass: mass, upgrade });
  }

  destroyObject(obj, cause) {
    if (!obj.live) return;
    const points = this.sectorPlan.deathmatch ? 0 : (KILL_POINTS[obj.type] ?? 0) * (cause === "hole" ? 2 : 1);
    const impact = { x: obj.x, y: obj.y, radius: obj.radius };
    const color = obj.type === "rocket" ? PLAYER_COLORS[obj.playerId] :
      LETTER_COLORS[obj.upgrade] ?? EXPLOSION_COLORS[obj.type];
    // Koules, lunatics, inspectors, and collapsing magnetic holes may come back
    // as letters; a hole swallows them whole. Letter balls explode, except that
    // from sector 52 a thief comes back as a goodie.
    let letter = null;
    if (cause !== "hole") {
      if (LETTER_CARRIERS.has(obj.type) && !obj.upgrade) letter = this.rollLetter();
      else if (obj.upgrade === "T" && (this.sectorPlan.deathmatch || this.level > 51)) letter = "G";
    }
    const caughtThief = obj.upgrade === "T" && letter === "G";
    if (letter) this.makeLetterBall(obj, letter);
    else obj.live = false;
    if (points) this.addScore(points);
    this.playSound(obj.type === "rocket" || obj.type === "apple" ? "rocketDeath" :
      cause === "hole" ? "ballInHole" : "objectDeath");
    // The source explodes whatever dies, but a Koule turning into a letter
    // survives: it only flashes in its new color as it bounces back.
    this.emit("effect", letter && !caughtThief ?
      { kind: "spark", ...impact, color: LETTER_COLORS[letter] } :
      { kind: "explosion", ...impact, color });
    if (obj.type === "rocket") {
      // Each pilot flies on alone: a wreck costs one of their ships, and any
      // ship left arrives in a warning ring while the rest of the crew plays on.
      const ships = this.ships[obj.playerId] = Math.max(0, this.ships[obj.playerId] - 1);
      if (ships > 0) this.queueShipArrival(obj.playerId);
      if (this.sectorPlan.deathmatch && !this.sectorPlan.solo) this.paySurvivors();
      this.emit("shipLost", { playerId: obj.playerId, ships });
    }
    this.notify();
  }

  paySurvivors() {
    const survivors = this.rockets.filter((rocket) => rocket.live);
    for (const ship of survivors) this.addPilotScore(ship.playerId, SURVIVOR_POINTS);
    if (survivors.length === 1) this.addPilotScore(survivors[0].playerId, LAST_PILOT_POINTS);
  }

  addPilotScore(playerId, points) {
    // Unlike the crew score, deathmatch scores can go negative, as in the original.
    this.scores[playerId] = (this.scores[playerId] ?? 0) + points;
    this.notify();
  }

  checkRound() {
    // A round ends when at most one ship is left, or for a lone pilot, when
    // either the pilot or every lunatic is gone. The next round replays it.
    if (!this.objects.some((obj) => obj.live && obj.type === "ball_small") &&
      !this.pendingSpawns.some((spawn) => spawn.type === "ball_small")) this.secondPart = true;
    const alive = this.rockets.filter((rocket) => rocket.live);
    let result = null;
    if (this.sectorPlan.solo) {
      const lunatics = this.objects.some((obj) => obj.live && obj.type === "lunatic") ||
        this.pendingSpawns.some((spawn) => spawn.type === "lunatic");
      if (!alive.length || !lunatics) {
        const points = (lunatics ? 0 : SOLO_ROUND_POINTS) - (alive.length ? 0 : SOLO_ROUND_POINTS);
        this.addPilotScore(0, points);
        result = { winner: alive.length && !lunatics ? 0 : null, points };
      }
    } else if (alive.length <= 1) result = { winner: alive[0]?.playerId ?? null };
    if (!result) return;
    this.gameState = "roundOver";
    this.pendingSpawns = [];
    this.playSound(result.winner === null ? "gameOver" : "levelComplete");
    this.emit("roundOver", { ...this.snapshot(), ...result });
    this.notify();
  }

  nextRound() {
    if (this.gameState !== "roundOver") return;
    this.level++;
    this.initLevel();
    this.gameState = "running";
    this.notify();
  }

  checkGameState() {
    if (this.sectorPlan.deathmatch) {
      this.checkRound();
      return;
    }
    // A ship in a warning ring still counts: the crew lasts while anyone can fly.
    const crewFlying = this.rockets.some((rocket) => rocket.live) ||
      this.pendingSpawns.some((spawn) => spawn.type === "rocket");
    if (!crewFlying) {
      this.gameState = "sectorLost";
      this.pendingSpawns = [];
      const penalty = this.chargeSectorLoss();
      this.playSound("gameOver");
      this.emit("sectorLost", { ...this.snapshot(), penalty });
      this.notify();
    } else if (this.sectorPlan.finale ? !this.objects.some((obj) => obj.live && obj.type === "apple") :
      !this.balls.some((ball) => ball.live) && !this.pendingSpawns.some(isEnemySpawn)) {
      // The finale ends when the Applepolisher goes, however many balls remain.
      const final = this.sectorPlan.finale;
      this.gameState = final ? "missionComplete" : "levelComplete";
      this.pendingSpawns = [];
      const shipsLeft = this.ships.reduce((sum, ships) => sum + ships, 0);
      const shipBonus = shipsLeft * SHIP_BONUS;
      this.addScore(SECTOR_CLEAR_BONUS + shipBonus);
      this.playSound("levelComplete");
      this.emit(final ? "missionComplete" : "levelComplete",
        { ...this.snapshot(), sectorBonus: SECTOR_CLEAR_BONUS, shipsLeft, shipBonus });
    }
  }

  chargeSectorLoss() {
    // The source takes 100 points from every pilot. A crew shares one score,
    // which never drops below zero.
    const penalty = Math.min(this.score, SECTOR_LOSS_PENALTY * this.playerCount);
    this.score -= penalty;
    return penalty;
  }

  addScore(points) {
    // A thief letter can cost points, but the crew's score never goes negative.
    this.score = Math.max(0, this.score + points);
    this.notify();
  }

  nextLevel() {
    if (this.gameState !== "levelComplete" || this.level >= FINAL_SECTOR) return;
    this.level++;
    this.initLevel();
    this.gameState = "running";
    this.notify();
  }

  restartLevel() {
    this.initLevel();
    this.gameState = "running";
    this.notify();
  }

  abandonSector() {
    // Restarting by choice costs the same as losing every ship, so a fresh
    // set of five ships is never free. Deathmatch rounds cannot be abandoned.
    if (this.gameState !== "running" || this.sectorPlan.deathmatch) return 0;
    const penalty = this.chargeSectorLoss();
    this.restartLevel();
    return penalty;
  }

  pause() {
    if (this.gameState === "running") this.gameState = "paused";
    this.accumulator = 0;
    this.inputManager.resetKeys();
    this.rockets.forEach((rocket) => { rocket.reverseHeld = false; });
  }

  resume() {
    if (this.gameState === "paused") this.gameState = "running";
    this.accumulator = 0;
    this.inputManager.resetKeys();
  }

  snapshot() {
    return {
      mode: this.mode, score: this.score, scores: [...this.scores], level: this.level, ships: [...this.ships],
      remainingBalls: this.balls.filter((ball) => ball.live).length + this.pendingSpawns.filter(isEnemySpawn).length,
      ...this.pressureStatus(),
      pilots: this.rockets.map(({ playerId, mass, baseMass, acceleration, live, shield, thief }) =>
        ({ playerId, mass, baseMass, acceleration, live, shield, thief })),
    };
  }

  notify() {
    this.emit("scoreUpdate", this.snapshot());
  }
}
