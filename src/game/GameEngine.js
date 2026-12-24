/** Fixed-timestep arena simulation, independent of the renderer. */
import { getSectorPlan, getStartBonus, getStartingShipMass, rollLetter, SPAWN_WARNING_SECONDS, MAX_LIVE_OBJECTS, FINAL_SECTOR } from "./progression.js";
import { getContact, touchesWall, SHIP_BOUNDING_RADIUS } from "./collisions.js";
import { selectKouleTarget, getKouleSteering } from "./steering.js";
import { WORLD, WORLD_SCALE } from "./world.js";
export { WORLD };
export const PHYSICS_STEP = 1 / 120;
// One color for each pilot, in order.
export const PILOT_COLORS = [0x54c7ff, 0xff6b7c, 0x89e6a4, 0xffcf70, 0xc49bff];
export const MAX_CREW = PILOT_COLORS.length;
// A and M upgrade the ship; T (thief) strips it; G (goodie) pays a random
// bonus; S (thief toolkit) arms the ship to steal once.
export const LETTER_COLORS = { A: 0x62ed96, M: 0x54b6ff, T: 0xff5a68, G: 0xffd65a, S: 0xc58cff };
export const CONTROL_MODES = ["direct", "rotate"];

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

// Letter balls follow the original create_letter() (see rollLetter).
const MASS_BONUS = 0.8;
const ACCELERATION_BONUS = 0.13;
const LETTERS = ["A", "M", "T", "G", "S"];
const LETTER_POINTS = { A: 10, M: 10, T: -30, G: 30, S: 30 };
// Magnetic holes pull an unshielded ship toward them: 200 / distance pixels a
// tick per tick, at most 80% of a ball's thrust (update_forces()).
const MAGNET_PULL = 200;
const MAGNET_MAX_PULL = 0.8;
// Ordinary holes, unlike the original's, pull ships and enemies alike, but only
// within this many original pixels. The pull rises evenly from nothing at the
// edge to the sector's full gravity at the center. Overlapping holes together
// never pull harder than one, so there is always thrust left to escape with.
export const GRAVITY_REACH = 110;
// A spit tether is a spring with a rest length of 64 pixels: 1/8 pixel a tick
// per tick for each pixel stretched, three times as stiff when compressed.
const SPIT_LENGTH = 64;
const SPIT_STIFFNESS = 1 / 8;
// Lunatic bumps use fixed masses: the ship's base mass against the lunatic's.
const LUNATIC_MASS = 3.14;
// Points for knocking each enemy out, doubled in a hole. The original paid
// only bump and letter points; this edition also pays for each kill.
const KILL_POINTS = { ball_small: 5, ball_large: 10, lunatic: 10, inspector: 20, apple: 500 };
// Unlike the original, which gave five ships per sector and no game over, one
// supply of ships lasts the whole game, shared by the crew. Clearing a sector
// pays 20 points for each ship left, then returns some ships. They come from
// clears rather than points, so stalling for score never earns lives. All
// three counts are for each pilot.
export const STARTING_SHIPS = 5;
export const MAX_SHIPS = 5;
export const SHIPS_PER_CLEAR = 2;
const SHIP_BONUS = 20;
const SECTOR_CLEAR_BONUS = 100;
// Balls ignore a ship, and bumps cannot move it, until it first thrusts or its
// shield runs out: 100 ticks at sector start and 200 after a replacement arrives.
export const START_SHIELD_SECONDS = 100 / 25;
export const ARRIVAL_SHIELD_SECONDS = 200 / 25;
// Koules pays a point for every tick the ship touches something. This edition
// stops paying after this many a sector, so leaning on a ball is not a living.
const BUMP_POINTS = 1;
export const MAX_BUMP_POINTS = 150;
// Bumps make a sound only above this closing speed (arena units per second),
// scaled to full strength at BUMP_LOUD_SPEED, so a steady push stays quiet.
const BUMP_SOUND_SPEED = 25;
const BUMP_LOUD_SPEED = 240;
const SHIP_START_CLEARANCE = 150;
// The distance between neighboring ships when a crew starts a sector.
const CREW_SPACING = 130;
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
// Koules and lunatics chase ships; inspectors and the Applepolisher drift
// only where they are bumped.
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

/** Where held controls point a ship, and whether they thrust (1 or 0). */
export function steer(mode, controls, reversePresses, rotation, seconds) {
  let forward;
  if (controls.heading != null) {
    // A thumbstick points anywhere, not just at the keyboard's eight headings.
    // An online pilot's heading also comes without thrust, while they turn.
    forward = controls.thrust === false ? 0 : 1;
    rotation = controls.heading;
  } else if (mode === "rotate") {
    rotation += ((controls.right ? 1 : 0) - (controls.left ? 1 : 0)) * TURN_SPEED * seconds;
    // Reverse once per press, then keep thrusting along the new heading.
    rotation += reversePresses * Math.PI;
    forward = controls.up || controls.down ? 1 : 0;
  } else {
    // The original's default keyboard mode: the held keys pick one of eight
    // headings, which the ship takes at once while it thrusts. Opposing
    // keys cancel; with nothing held, the ship keeps its last heading.
    const dx = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
    const dy = (controls.down ? 1 : 0) - (controls.up ? 1 : 0);
    forward = dx || dy ? 1 : 0;
    if (forward) rotation = Math.atan2(dx, -dy);
  }
  return { rotation: (rotation % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), forward };
}

export class GameEngine {
  constructor(inputManager, audioManager, random = Math.random) {
    this.inputManager = inputManager;
    this.audioManager = audioManager;
    this.random = random;
    this.listeners = new Map();
    this.objects = [];
    this.crewSize = 1;
    // Pilots who left an online game. Their numbers stay taken until the next one.
    this.absent = new Set();
    // Each pilot's current ship, in pilot order. A wreck stays here until its
    // replacement lands.
    this.fleet = [];
    this.gameState = "menu";
    this.setDifficulty("medium");
    this.applyDifficulty();
    this.controlMode = "direct";
    this.level = 1;
    this.score = 0;
    this.ships = STARTING_SHIPS;
    this.startBonus = 0;
    this.bumpPoints = 0;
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
    this.sectorPlan = getSectorPlan(this.level);
  }

  on(name, listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(listener);
    return () => this.listeners.get(name).delete(listener);
  }

  emit(name, data) {
    this.listeners.get(name)?.forEach((listener) => listener(data));
  }

  playSound(name, data) {
    this.audioManager?.playSound(name, data);
  }

  /** The numbers of the pilots still in the game. */
  get pilots() {
    return Array.from({ length: this.crewSize }, (_, pilot) => pilot).filter((pilot) => !this.absent.has(pilot));
  }

  /** The first pilot's ship. */
  get ship() {
    return this.fleet[0] ?? null;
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
    // Takes effect with the next game. The original allowed changes between
    // sectors, but a score belongs to one difficulty's board.
    this.difficulty = name in DIFFICULTIES ? name : "medium";
  }

  applyDifficulty() {
    this.gameDifficulty = this.difficulty;
    this.tuning = DIFFICULTIES[this.difficulty];
    this.physics = physicsFor(this.tuning);
  }

  startGame({ difficulty = this.difficulty, sector = 1, crew = 1, absent = [] } = {}) {
    this.crewSize = Math.min(Math.max(Math.trunc(crew) || 1, 1), MAX_CREW);
    this.setDifficulty(difficulty);
    this.applyDifficulty();
    // The original's menu could start any sector up to the furthest reached.
    this.level = Number.isInteger(sector) ? Math.min(Math.max(sector, 1), FINAL_SECTOR) : 1;
    // Online, a pilot's number can be free while a later one is taken.
    this.absent = new Set(absent);
    this.score = 0;
    this.ships = STARTING_SHIPS * this.pilots.length;
    // Paid when the first sector is cleared, to make up for those skipped.
    this.startBonus = getStartBonus(this.level);
    this.initLevel();
    this.gameState = "running";
    this.notify();
  }

  clearGame() {
    this.objects = [];
    this.fleet = [];
    this.pendingSpawns = [];
    this.sectorElapsed = 0;
    this.sectorTicks = 0;
    this.spawnAccumulator = 0;
    this.bumpClock = 0;
    this.bumpContacts.clear();
    this.bumpPoints = 0;
    this.pressureKey = null;
    this.sectorPlan = getSectorPlan(this.level, this.pilots.length);
    this.accumulator = 0;
    this.inputManager.resetKeys();
    this.emit("clear");
  }

  initLevel() {
    this.clearGame();
    if (this.sectorPlan.finale) this.placeFinaleCrew();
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
    this.notify();
  }

  placeFinaleCrew() {
    // The Applepolisher sits in the middle; ships start a third of the arena's
    // shorter side away, spread evenly and facing along the circle around it.
    this.createGameObject({ type: "apple", x: WORLD.width / 2, y: WORLD.height / 2 });
    const start = this.random() * Math.PI * 2;
    const distance = Math.min(WORLD.width, WORLD.height) / 3;
    this.pilots.forEach((pilot, i, { length }) => {
      const angle = start + i * Math.PI * 2 / length;
      const position = {
        x: WORLD.width / 2 + Math.sin(angle) * distance,
        y: WORLD.height / 2 - Math.cos(angle) * distance,
      };
      this.createShip({ pilot, ...position }, angle + Math.PI / 2, START_SHIELD_SECONDS);
    });
  }

  placeCrew() {
    // Leave the crew room to maneuver, so enemy placement keeps its distance
    // even with a full late-sector crowd. A lone ship faces the arena center; a
    // crew starts in a ring, facing outward.
    const { pilots } = this;
    const alone = pilots.length === 1;
    const formation = alone ? 0 : CREW_SPACING / (2 * Math.sin(Math.PI / pilots.length));
    const margin = SHIP_START_CLEARANCE + SHIP_BOUNDING_RADIUS + formation;
    const center = {
      x: margin + this.random() * (WORLD.width - margin * 2),
      y: margin + this.random() * (WORLD.height - margin * 2),
    };
    if (alone) {
      this.createShip({ pilot: pilots[0], ...center }, Math.atan2(WORLD.width / 2 - center.x, center.y - WORLD.height / 2), START_SHIELD_SECONDS);
      return;
    }
    const start = this.random() * Math.PI * 2;
    pilots.forEach((pilot, i) => {
      const angle = start + i * Math.PI * 2 / pilots.length;
      const position = { x: center.x + Math.sin(angle) * formation, y: center.y - Math.cos(angle) * formation };
      this.createShip({ pilot, ...position }, angle, START_SHIELD_SECONDS);
    });
  }

  createShip(position, rotation, shield = 0) {
    // Every ship starts a sector, restart, or replacement with base stats,
    // as in the original: letter upgrades last only for the current sector.
    const startingMass = getStartingShipMass(this.level, this.tuning.rocketMass);
    return this.createGameObject({
      type: "rocket", ...position, rotation, mass: startingMass, baseMass: startingMass, shield,
      acceleration: this.tuning.rocketSpeed,
    });
  }

  setControlMode(mode) {
    this.controlMode = CONTROL_MODES.includes(mode) ? mode : "direct";
  }

  queueShipArrival(pilot = 0) {
    // Like the source's creator_rocket(), a replacement materializes after the
    // same two-second warning as reinforcements, while the arena keeps moving.
    let position;
    // A moving crowd may no longer have room for the opening clearance.
    // Relax the buffer when needed, without moving enemies or arrival rings.
    for (const padding of [SHIP_START_CLEARANCE, 100, 50, 24, 0]) {
      // Crewmates need less room than enemies do.
      const paddingFrom = ({ type }) => type === "rocket" ? Math.min(padding, CREW_SPACING - 2 * SHIP_BOUNDING_RADIUS) : padding;
      position = this.tryFindPosition(SHIP_BOUNDING_RADIUS + padding, (point) =>
        this.objects.every((obj) => !obj.live || this.distance(point, obj) > SHIP_BOUNDING_RADIUS + spawnRadius(obj) + paddingFrom(obj)) &&
        this.pendingSpawns.every((spawn) => this.distance(point, spawn) > SHIP_BOUNDING_RADIUS + spawnRadius(spawn) + paddingFrom(spawn)),
      );
      if (position) break;
    }
    if (!position) throw new Error("Unable to find a safe ship arrival position.");
    const spawn = { id: this.nextSpawnId++, type: "rocket", pilot, ...position, remaining: SPAWN_WARNING_SECONDS };
    this.pendingSpawns.push(spawn);
    this.playSound("shipWarn", { x: spawn.x });
    return spawn;
  }

  landShip({ x, y, pilot = 0 }) {
    // Swap out the pilot's wreck; its replacement starts at rest.
    this.objects = this.objects.filter((obj) => obj !== this.fleet[pilot]);
    const rotation = Math.atan2(WORLD.width / 2 - x, y - WORLD.height / 2);
    const ship = this.createShip({ pilot, x, y }, rotation, ARRIVAL_SHIELD_SECONDS);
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
    this.playSound("shipArrive", { x });
    this.emit("shipArrived", { pilot, ships: this.ships });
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
      rotation: 0, live: true, thrusting: false, reverseHeld: false, shield: 0,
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
    if (type === "rocket") this.fleet[obj.pilot ??= 0] = obj;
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
    this.playSound("warn", { type, x: spawn.x });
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
      // The ship or a ball may have entered the warning ring. Cancel that arrival
      // instead of materializing an enemy on top of an existing object.
      else if (this.canSpawnAt(spawn, spawn.type, 4)) {
        this.createGameObject({ type: spawn.type, x: spawn.x, y: spawn.y });
        this.playSound("arrive", { type: spawn.type, x: spawn.x });
      }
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
    for (const pilot of this.pilots) {
      const ship = this.fleet[pilot];
      if (ship?.live) this.steerShip(ship, seconds);
      // Drop flips pressed while waiting for a ship, so none fire on arrival.
      else this.inputManager.consumeReversePresses?.(pilot);
    }
  }

  steerShip(ship, seconds) {
    const controls = this.inputManager.getControls(ship.pilot);
    // Always drain queued flips so a press made while steering directly
    // cannot fire later after switching to rotate mode.
    const reversePresses = this.inputManager.consumeReversePresses?.(ship.pilot)
      ?? (controls.down && !ship.reverseHeld ? 1 : 0);
    ship.reverseHeld = Boolean(controls.down);
    const { rotation, forward } = steer(this.controlMode, controls, reversePresses, ship.rotation, seconds);
    ship.rotation = rotation;
    const thrust = this.physics.thrust * ship.acceleration / BASE_ACCELERATION * ship.mass;
    const sin = Math.sin(ship.rotation);
    const cos = Math.cos(ship.rotation);
    ship.fx = sin * forward * thrust;
    ship.fy = -cos * forward * thrust;
    ship.thrusting = forward !== 0;
    // Thrust drops the shield at once, as accel() cleared the source's timer.
    if (ship.thrusting && ship.shield > 0) this.playSound("shieldDrop", { x: ship.x });
    ship.shield = ship.thrusting ? 0 : Math.max(0, ship.shield - seconds);
    if (controls.brake) {
      ship.vx *= Math.pow(0.95, seconds * 60);
      ship.vy *= Math.pow(0.95, seconds * 60);
      ship.fx -= ship.vx * 6;
      ship.fy -= ship.vy * 6;
    }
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
    this.pullGravity(pulls, add);
    this.pullTethers(add);
    return pulls;
  }

  pullMagnets(add) {
    const magnets = this.objects.filter((obj) => obj.live && obj.type === "magnet");
    for (const ship of this.fleet) {
      if (ship?.live && !(ship.shield > 0)) this.pullShip(ship, magnets, add);
    }
  }

  pullShip(ship, magnets, add) {
    for (const magnet of magnets) {
      const dx = magnet.x - ship.x;
      const dy = magnet.y - ship.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) continue;
      const pull = Math.min(BASE_ACCELERATION * MAGNET_PULL / (distance / WORLD_SCALE), BASE_ACCELERATION * MAGNET_MAX_PULL);
      const force = this.tickForce(pull, ship.mass);
      add(ship, dx / distance * force, dy / distance * force);
    }
  }

  pullGravity(pulls, add) {
    const { gravity } = this.sectorPlan;
    const holes = this.objects.filter((obj) => obj.live && obj.type === "hole");
    if (!gravity || !holes.length) return;
    const reach = GRAVITY_REACH * WORLD_SCALE;
    for (const obj of this.objects) {
      // The Applepolisher is too heavy to care, and a shield holds a ship still.
      if (!obj.live || isHole(obj) || obj.type === "apple" || obj.shield > 0) continue;
      let x = 0;
      let y = 0;
      for (const hole of holes) {
        const dx = hole.x - obj.x;
        const dy = hole.y - obj.y;
        const distance = Math.hypot(dx, dy);
        if (distance === 0 || distance >= reach) continue;
        const pull = gravity * (1 - distance / reach);
        x += dx / distance * pull;
        y += dy / distance * pull;
      }
      const total = Math.hypot(x, y);
      if (total === 0) continue;
      const force = this.tickForce(Math.min(1, gravity / total), obj.mass);
      x *= force;
      y *= force;
      // Beside a magnet, the two together stay within a magnet's own strongest pull.
      const magnet = pulls.get(obj);
      if (magnet) {
        const limit = Math.max(Math.hypot(magnet.x, magnet.y), this.tickForce(BASE_ACCELERATION * MAGNET_MAX_PULL, obj.mass));
        const scale = Math.min(1, limit / Math.hypot(magnet.x + x, magnet.y + y));
        x = (magnet.x + x) * scale - magnet.x;
        y = (magnet.y + y) * scale - magnet.y;
      }
      add(obj, x, y);
    }
  }

  pullTethers(add) {
    // The spring pulls ball and ship together with equal speed changes scaled
    // by each one's mass, so it hauls a light ship more than a heavy one.
    for (const ball of this.objects) {
      if (ball.tether === null) continue;
      // A tether breaks with either end, including when a new ship replaces the old.
      const ship = this.fleet.find((candidate) => candidate?.id === ball.tether);
      if (!ball.live || !ship?.live) { ball.tether = null; continue; }
      const dx = ship.x - ball.x;
      const dy = ship.y - ball.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) continue;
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
        const target = selectKouleTarget(obj, this.fleet) || { x: WORLD.width / 2, y: WORLD.height / 2 };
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
    // How fast the pair closes, before the bump changes it, sets the sound's strength.
    const closing = Math.abs((b.vx - a.vx) * contact.nx + (b.vy - a.vy) * contact.ny);
    // A ship collects a letter ball on contact, then bumps it like any Koule.
    const ship = a.type === "rocket" ? a : b.type === "rocket" ? b : null;
    const ball = ship === a ? b : a;
    // Ship contacts pay a point, steal, and may spit once per original tick.
    // Crewmates bumping each other earn nothing.
    const newTick = ship && ball.type !== "rocket" ? this.scoreBump(a, b) : false;
    if (newTick) this.steal(ship, ball);
    if (ship && ball.upgrade) this.collectLetter(ship, ball);
    if (newTick && ball.type === "ball_small" && this.sectorPlan.spitOdds &&
      Math.floor(this.random() * this.sectorPlan.spitOdds) === 0) {
      ball.tether = ship.id;
      this.playSound("tether", { x: ball.x });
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
    if (closing >= BUMP_SOUND_SPEED) {
      // Ship hits get the punchy bump; Koules knocking together, a quieter knock.
      const other = ship ? ball : a.mass >= b.mass ? a : b;
      this.playSound(ship ? "bump" : "knock", { x: (a.x + b.x) / 2, strength: closing / BUMP_LOUD_SPEED, other: other.type });
    }
  }

  lunaticBump(lunatic, other, normal) {
    // The source bumps lunatics with a negative mass ratio, so they never bounce
    // off. Against a ship, or anything older, both lunge along the line from
    // the lunatic: the other object is shoved away and the lunatic chases it
    // in, staying in contact to shove again. Against anything newer, both
    // head the other way instead. Masses are fixed, so upgrades do not help.
    const ratio = this.tuning.rocketMass / LUNATIC_MASS;
    const kick = this.physics.kick;
    const ahead = other.type === "rocket" || other.id < lunatic.id ? 1 : -1;
    other.vx += normal.x * ahead * kick / ratio;
    other.vy += normal.y * ahead * kick / ratio;
    lunatic.vx += normal.x * ahead * kick * ratio;
    lunatic.vy += normal.y * ahead * kick * ratio;
  }

  steal(ship, victim) {
    // The thief toolkit's single theft, from colisions(): the ship takes a
    // heavy ball's extra weight, leaving it as light as a small ball.
    if (!ship.thief || victim.type !== "ball_large") return;
    ship.mass += victim.mass - TYPES.ball_small.mass;
    victim.mass = TYPES.ball_small.mass;
    ship.thief = false;
    this.playSound("steal", { x: ship.x });
    this.emitShip("theft", ship);
  }

  scoreBump(a, b) {
    // As in the source's colisions(), each ship contact pays once per tick:
    // a quick bump earns a point, and holding a push keeps earning them.
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (this.bumpContacts.has(key)) return false;
    this.bumpContacts.add(key);
    if (this.bumpPoints < MAX_BUMP_POINTS) {
      this.bumpPoints += BUMP_POINTS;
      this.addScore(BUMP_POINTS);
    }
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
    this.addScore(LETTER_POINTS[upgrade]);
    this.playSound("letter", { letter: upgrade, x: ball.x });
    this.emit("effect", { kind: "spark", x: ball.x, y: ball.y, color: LETTER_COLORS[upgrade] });
    this.emitShip("upgradeCollected", ship, { upgrade });
  }

  emitShip(name, { pilot, mass, acceleration, thief }, data = {}) {
    this.emit(name, { pilot, mass, acceleration, thief, ...data });
  }

  rollLetter() {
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
    const { type } = obj;
    const points = (KILL_POINTS[type] ?? 0) * (cause === "hole" ? 2 : 1);
    const impact = { x: obj.x, y: obj.y, radius: obj.radius };
    const color = obj.type === "rocket" ? PILOT_COLORS[obj.pilot] :
      LETTER_COLORS[obj.upgrade] ?? EXPLOSION_COLORS[obj.type];
    // Koules, lunatics, inspectors, and collapsing magnetic holes may come back
    // as letters; a hole swallows them whole. Letter balls explode, except that
    // from sector 52 a thief comes back as a goodie.
    let letter = null;
    if (cause !== "hole") {
      if (LETTER_CARRIERS.has(obj.type) && !obj.upgrade) letter = this.rollLetter();
      else if (obj.upgrade === "T" && this.level > 51) letter = "G";
    }
    const caughtThief = obj.upgrade === "T" && letter === "G";
    if (letter) this.makeLetterBall(obj, letter);
    else obj.live = false;
    if (points) this.addScore(points);
    this.playSound(type === "rocket" ? "shipExplode" : type === "apple" ? "appleExplode" :
      cause === "hole" ? "swallow" : cause === "collapse" ? "collapse" : letter ? "letterReturn" : "wallKill",
    { type, letter, x: impact.x });
    // The source explodes whatever dies, but a Koule turning into a letter
    // survives: it only flashes in its new color as it bounces back.
    this.emit("effect", letter && !caughtThief ?
      { kind: "spark", ...impact, color: LETTER_COLORS[letter] } :
      { kind: "explosion", ...impact, color });
    if (obj.type === "rocket") {
      // A wreck costs a ship. If the crew has one its other pilots are not
      // flying, it arrives in a warning ring while the arena keeps moving.
      this.ships = Math.max(0, this.ships - 1);
      const replaced = this.ships > this.shipsInPlay;
      if (replaced) this.queueShipArrival(obj.pilot);
      this.emit("shipLost", { pilot: obj.pilot, ships: this.ships, replaced });
    }
    this.notify();
  }

  /** Ships flying or about to land, so a ship in a warning ring counts. */
  get shipsInPlay() {
    return this.fleet.filter((ship) => ship?.live).length +
      this.pendingSpawns.filter((spawn) => spawn.type === "rocket").length;
  }

  checkGameState() {
    if (this.shipsInPlay === 0) {
      this.gameState = "gameOver";
      this.pendingSpawns = [];
      this.emit("gameOver", this.snapshot());
      this.notify();
    } else if (this.sectorPlan.finale ? !this.objects.some((obj) => obj.live && obj.type === "apple") :
      !this.balls.some((ball) => ball.live) && !this.pendingSpawns.some(isEnemySpawn)) {
      // The finale ends when the Applepolisher goes, however many balls remain.
      const final = this.sectorPlan.finale;
      this.gameState = final ? "missionComplete" : "levelComplete";
      this.pendingSpawns = [];
      const shipsLeft = this.ships;
      const shipBonus = shipsLeft * SHIP_BONUS;
      const { startBonus } = this;
      this.startBonus = 0;
      const shipsEarned = final ? 0 : Math.min(SHIPS_PER_CLEAR * this.pilots.length, Math.max(0, MAX_SHIPS * this.pilots.length - this.ships));
      this.ships += shipsEarned;
      this.addScore(SECTOR_CLEAR_BONUS + shipBonus + startBonus);
      this.emit(final ? "missionComplete" : "levelComplete",
        { ...this.snapshot(), sectorBonus: SECTOR_CLEAR_BONUS, shipsLeft, shipBonus, startBonus, shipsEarned });
    }
  }

  addScore(points) {
    // A thief letter can cost points, but the score never goes negative.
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

  /** Takes a pilot who left out of the game. Their ship goes at no cost, and a
   * pilot who was sitting out gets it. The crew keeps the ships it has, up to
   * the most a crew its size can hold.
   */
  removePilot(pilot) {
    if (!this.pilots.includes(pilot)) return;
    this.absent.add(pilot);
    const ship = this.fleet[pilot];
    this.fleet[pilot] = null;
    this.objects = this.objects.filter((obj) => obj !== ship);
    this.pendingSpawns = this.pendingSpawns.filter((spawn) => spawn.type !== "rocket" || spawn.pilot !== pilot);
    if (this.gameState === "running" || this.gameState === "paused") {
      if (ship?.live) this.emit("effect", { kind: "spark", x: ship.x, y: ship.y, color: PILOT_COLORS[pilot] });
      const waiting = this.pilots.find((other) => !this.fleet[other]?.live &&
        !this.pendingSpawns.some((spawn) => spawn.type === "rocket" && spawn.pilot === other));
      if (waiting !== undefined && this.ships > this.shipsInPlay) this.queueShipArrival(waiting);
    }
    this.ships = Math.min(this.ships, MAX_SHIPS * this.pilots.length);
    this.notify();
  }

  /** Brings a pilot into the game at any time, with ships for the crew to share.
   * They land through a warning ring; the next sector is sized for everyone.
   */
  addPilot(pilot) {
    if (this.pilots.includes(pilot) || pilot >= MAX_CREW) return;
    for (let number = this.crewSize; number < pilot; number++) this.absent.add(number);
    this.crewSize = Math.max(this.crewSize, pilot + 1);
    this.absent.delete(pilot);
    this.ships = Math.min(this.ships + STARTING_SHIPS, MAX_SHIPS * this.pilots.length);
    if (this.gameState === "running" || this.gameState === "paused") this.queueShipArrival(pilot);
    this.notify();
  }

  /** Restarting costs a ship and must leave one for every pilot. */
  get canRestart() {
    return this.ships > this.pilots.length;
  }

  abandonSector() {
    // Returns whether the sector restarted.
    if (this.gameState !== "running" || !this.canRestart) return false;
    this.ships--;
    this.restartLevel();
    return true;
  }

  pause() {
    if (this.gameState === "running") this.gameState = "paused";
    this.accumulator = 0;
    this.inputManager.resetKeys();
    for (const ship of this.fleet) if (ship) ship.reverseHeld = false;
  }

  resume() {
    if (this.gameState === "paused") this.gameState = "running";
    this.accumulator = 0;
    this.inputManager.resetKeys();
  }

  snapshot() {
    return {
      score: this.score, level: this.level, ships: this.ships,
      remainingBalls: this.balls.filter((ball) => ball.live).length + this.pendingSpawns.filter(isEnemySpawn).length,
      ...this.pressureStatus(),
      ship: this.ship && (({ mass, baseMass, acceleration, live, shield, thief }) =>
        ({ mass, baseMass, acceleration, live, shield, thief }))(this.ship),
    };
  }

  notify() {
    this.emit("scoreUpdate", this.snapshot());
  }
}
