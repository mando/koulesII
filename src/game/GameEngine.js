/** Fixed-timestep arena simulation, independent of the renderer. */
import { getSectorPlan, getStartingShipMass, SPAWN_WARNING_SECONDS, MAX_LIVE_OBJECTS } from "./progression.js";
import { getContact, touchesWall, SHIP_BOUNDING_RADIUS } from "./collisions.js";
import { selectKouleTarget, getKouleSteering } from "./steering.js";
export const WORLD = { width: 960, height: 720 };
export const PHYSICS_STEP = 1 / 120;
export const PLAYER_COLORS = [0x54c7ff, 0xff6b7c, 0x89e6a4, 0xffcf70, 0xc49bff];
export const LETTER_COLORS = { A: 0x62ed96, M: 0x54b6ff };
export const CONTROL_MODES = ["direct", "rotate"];

// Koules 1.4 Medium: 25 Hz, accel=1.2, SLOWDOWN=0.8, ROTSTEP=10°, GUMM=20.
// Scale movement from its 640-wide arena into world units per second. Match the
// original steady speed and exponential decay while retaining 120 Hz integration.
const ORIGINAL_HZ = 25;
const ORIGINAL_DRAG = 0.8;
const WORLD_SCALE = WORLD.width / 640;
const DAMPING_RATE = -Math.log(ORIGINAL_DRAG) * ORIGINAL_HZ;
const CRUISE_SPEED = 1.2 * ORIGINAL_DRAG / (1 - ORIGINAL_DRAG) * ORIGINAL_HZ * WORLD_SCALE;
const THRUST_ACCELERATION = CRUISE_SPEED * DAMPING_RATE;
const TURN_SPEED = 10 * Math.PI / 180 * ORIGINAL_HZ;
// Original order: add thrust, apply drag, then move using the new velocity.
// This fractional-tick factor matches that position update at every 40 ms
// checkpoint and composes exactly across adaptive collision substeps.
const MOTION_RESPONSE_SCALE = DAMPING_RATE / ORIGINAL_HZ * ORIGINAL_DRAG / (1 - ORIGINAL_DRAG);
// Bumps happen after drag in the source, so their first movement is undamped.
const COLLISION_KICK = 20 * ORIGINAL_HZ * WORLD_SCALE / ORIGINAL_DRAG;
const BASE_ACCELERATION = 1.2;
// Letter balls follow the original cooperative create_letter(): an ordinary
// Koule knocked into a wall returns as A 25% of the time and as M 25%.
const MASS_BONUS = 0.8;
const ACCELERATION_BONUS = 0.13;
const LETTER_CHANCE = { A: 0.25, M: 0.25 };
const LETTER_POINTS = 10;
const SHIP_START_CLEARANCE = 150;
const CREW_START_SPACING = 130;
const TYPES = {
  rocket: { radius: 14, mass: 4 },
  ball_small: { radius: 8, mass: 3 },
  ball_large: { radius: 16, mass: 8 },
  hole: { radius: 12, mass: 100 },
};

export class GameEngine {
  constructor(inputManager, audioManager, random = Math.random) {
    this.inputManager = inputManager;
    this.audioManager = audioManager;
    this.random = random;
    this.listeners = new Map();
    this.objects = [];
    this.rockets = [];
    this.balls = [];
    this.holes = [];
    this.gameState = "menu";
    this.controlMode = "direct";
    this.level = 1;
    this.score = 0;
    this.lives = 3;
    this.nextLifeAt = 500;
    this.playerCount = 1;
    this.accumulator = 0;
    this.nextObjectId = 0;
    this.nextSpawnId = 0;
    this.pendingSpawns = [];
    this.sectorElapsed = 0;
    this.sectorTicks = 0;
    this.spawnAccumulator = 0;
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

  startGame({ playerCount = 1 } = {}) {
    this.playerCount = Math.max(1, Math.min(5, Math.trunc(playerCount) || 1));
    this.level = 1;
    this.score = 0;
    this.lives = 3;
    this.nextLifeAt = 500;
    this.initLevel();
    this.gameState = "running";
    this.playSound("gameStart");
    this.notify();
  }

  clearGame() {
    this.objects = [];
    this.rockets = [];
    this.balls = [];
    this.holes = [];
    this.pendingSpawns = [];
    this.sectorElapsed = 0;
    this.sectorTicks = 0;
    this.spawnAccumulator = 0;
    this.pressureKey = null;
    this.sectorPlan = getSectorPlan(this.level, this.playerCount);
    this.accumulator = 0;
    this.inputManager.resetKeys();
    this.emit("clear");
  }

  initLevel() {
    this.clearGame();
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
        Math.atan2(position.x - center.x, center.y - position.y));
    });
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

  createRocket(position, playerId, rotation) {
    // Every ship starts a sector, restart, or replacement life with base stats,
    // as in the original: letter upgrades last only for the current sector.
    const startingMass = getStartingShipMass(this.level);
    return this.createGameObject({
      type: "rocket", ...position, playerId, rotation, mass: startingMass, baseMass: startingMass,
    });
  }

  setControlMode(mode) {
    this.controlMode = CONTROL_MODES.includes(mode) ? mode : "direct";
  }

  respawnShips() {
    // Keep the arena and its clocks intact; only replace the destroyed crew.
    this.objects = this.objects.filter((obj) => obj.type !== "rocket");
    this.rockets = [];
    this.inputManager.resetKeys();
    for (let playerId = 0; playerId < this.playerCount; playerId++) {
      let position;
      // A moving crowd may no longer have room for the opening clearance.
      // Relax the buffer when needed, without moving enemies or arrival rings.
      for (const padding of [SHIP_START_CLEARANCE, 100, 50, 24, 0]) {
        position = this.tryFindPosition(SHIP_BOUNDING_RADIUS + padding, (point) =>
          this.objects.every((obj) => !obj.live || this.distance(point, obj) > SHIP_BOUNDING_RADIUS +
            (obj.type === "rocket" ? SHIP_BOUNDING_RADIUS + Math.min(padding, CREW_START_SPACING - 2 * SHIP_BOUNDING_RADIUS) :
              obj.radius + padding)) &&
          this.pendingSpawns.every((spawn) => this.distance(point, spawn) > SHIP_BOUNDING_RADIUS + TYPES[spawn.type].radius + padding),
        );
        if (position) break;
      }
      if (!position) throw new Error("Unable to find a safe ship respawn position.");
      const rotation = Math.atan2(WORLD.width / 2 - position.x, position.y - WORLD.height / 2);
      const ship = this.createRocket(position, playerId, rotation);
      // Face the longest clear route, preferring the arena center on ties.
      let bestDistance = -1;
      for (let direction = 0; direction < 16; direction++) {
        const heading = rotation + direction * Math.PI / 8;
        let distance = 0;
        for (let travel = 12; travel <= 120; travel += 12) {
          const ahead = { ...ship, rotation: heading,
            x: ship.x + Math.sin(heading) * travel, y: ship.y - Math.cos(heading) * travel };
          if (touchesWall(ahead, WORLD) || this.objects.some((obj) => obj !== ship && obj.live && getContact(ahead, obj)) ||
            this.pendingSpawns.some((spawn) => this.distance(ahead, spawn) <= SHIP_BOUNDING_RADIUS + TYPES[spawn.type].radius)) break;
          distance = travel;
        }
        if (distance > bestDistance) { bestDistance = distance; ship.rotation = heading; }
      }
    }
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
    const obj = {
      id: this.nextObjectId++, type, ...TYPES[type],
      x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 0,
      rotation: 0, playerId: -1, live: true, thrusting: false, reverseHeld: false,
      acceleration: BASE_ACCELERATION,
      // Letter balls ("A" or "M") are physically ordinary Koules carrying a pickup.
      upgrade: type.startsWith("ball_") && upgrade in LETTER_CHANCE ? upgrade : null,
      baseMass: TYPES[type].mass,
      ...config,
    };
    this.objects.push(obj);
    if (type === "rocket") this.rockets.push(obj);
    else if (type === "hole") this.holes.push(obj);
    else this.balls.push(obj);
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
      const speed = Math.max(1, ...this.objects.filter((obj) => obj.live && obj.type !== "hole").map((obj) =>
        Math.max(Math.hypot(obj.vx, obj.vy), CRUISE_SPEED * obj.acceleration / BASE_ACCELERATION),
      ));
      const delta = Math.min(remaining, 6 / speed);
      this.processInput(delta);
      this.updatePhysics(delta);
      this.checkCollisions();
      remaining -= delta;
    }
    this.checkGameState();
    if (this.gameState === "running") this.updateReinforcements(seconds);
  }

  canSpawnAt(point, type, padding = 24) {
    const radius = TYPES[type].radius;
    return this.objects.every((obj) => !obj.live || this.distance(point, obj) > radius + obj.radius + padding) &&
      this.pendingSpawns.every((spawn) => this.distance(point, spawn) > radius + TYPES[spawn.type].radius + padding);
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
      // A pilot or ball may have entered the warning ring. Cancel that arrival
      // instead of materializing an enemy on top of an existing object.
      if (this.canSpawnAt(spawn, spawn.type, 4)) this.createGameObject({ type: spawn.type, x: spawn.x, y: spawn.y });
      changed = true;
    }
    this.spawnAccumulator += seconds;
    while (this.spawnAccumulator + 1e-10 >= 1 / ORIGINAL_HZ) {
      this.spawnAccumulator -= 1 / ORIGINAL_HZ;
      this.sectorTicks++;
      if (this.sectorTicks <= this.sectorPlan.graceTicks) continue;
      for (const rule of this.sectorPlan.reinforcements) {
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
      const thrust = THRUST_ACCELERATION * rocket.acceleration / BASE_ACCELERATION * rocket.mass;
      const sin = Math.sin(rocket.rotation);
      const cos = Math.cos(rocket.rotation);
      rocket.fx = sin * forward * thrust;
      rocket.fy = -cos * forward * thrust;
      rocket.thrusting = forward !== 0;
      if (controls.brake) {
        rocket.vx *= Math.pow(0.95, seconds * 60);
        rocket.vy *= Math.pow(0.95, seconds * 60);
        rocket.fx -= rocket.vx * 6;
        rocket.fy -= rocket.vy * 6;
      }
    });
  }

  updatePhysics(seconds) {
    const drag = Math.exp(-DAMPING_RATE * seconds);
    const response = (1 - drag) / DAMPING_RATE;
    const motionResponse = response * MOTION_RESPONSE_SCALE;
    this.objects.forEach((obj) => {
      if (!obj.live || obj.type === "hole") return;
      if (obj.type === "ball_small" || obj.type === "ball_large") {
        const target = selectKouleTarget(obj, this.rockets) || { x: WORLD.width / 2, y: WORLD.height / 2 };
        const steering = getKouleSteering(obj, target);
        const thrust = THRUST_ACCELERATION * obj.acceleration / BASE_ACCELERATION * obj.mass;
        obj.fx = steering.x * thrust;
        obj.fy = steering.y * thrust;
      }
      // Fractional original ticks: velocity matches geometric drag, while
      // position includes the immediate movement caused by fresh thrust.
      const ax = obj.fx / obj.mass;
      const ay = obj.fy / obj.mass;
      obj.x += obj.vx * motionResponse + ax / DAMPING_RATE * (seconds - motionResponse);
      obj.y += obj.vy * motionResponse + ay / DAMPING_RATE * (seconds - motionResponse);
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
        if (!a.live || !b.live || (a.type === "hole" && b.type === "hole")) continue;
        const contact = getContact(a, b);
        if (contact) this.handleCollision(a, b, contact);
      }
    }
  }

  handleCollision(a, b, contact = getContact(a, b)) {
    if (!contact) return;
    if (a.type === "hole" || b.type === "hole") {
      const hole = a.type === "hole" ? a : b;
      const victim = a === hole ? b : a;
      this.destroyObject(victim, "hole");
      hole.mass += victim.mass;
      return;
    }
    // A ship collects a letter ball on contact, then bumps it like any Koule.
    const ship = a.type === "rocket" ? a : b.type === "rocket" ? b : null;
    const ball = ship === a ? b : a;
    if (ship && ball.upgrade) this.collectLetter(ship, ball);
    const { nx, ny, overlap } = contact;
    const totalMass = a.mass + b.mass;
    a.x -= nx * overlap * b.mass / totalMass;
    a.y -= ny * overlap * b.mass / totalMass;
    b.x += nx * overlap * a.mass / totalMass;
    b.y += ny * overlap * a.mass / totalMass;
    // Original GUMM repulsion depends on mass ratio, not impact velocity.
    // Separation above makes each contact a bump, including stationary overlaps.
    const ratio = a.mass / b.mass;
    a.vx -= nx * COLLISION_KICK / ratio;
    a.vy -= ny * COLLISION_KICK / ratio;
    b.vx += nx * COLLISION_KICK * ratio;
    b.vy += ny * COLLISION_KICK * ratio;
    this.playSound("collision");
  }

  collectLetter(ship, ball) {
    const upgrade = ball.upgrade;
    if (upgrade === "M") ship.mass += MASS_BONUS;
    else ship.acceleration += ACCELERATION_BONUS;
    ball.upgrade = null; // Back to an ordinary Koule, which can drop another letter later.
    this.addScore(LETTER_POINTS);
    this.playSound("powerUp");
    this.emit("effect", { x: ball.x, y: ball.y, color: LETTER_COLORS[upgrade], count: 12 });
    this.emit("upgradeCollected", {
      playerId: ship.playerId, upgrade, mass: ship.mass, acceleration: ship.acceleration,
    });
  }

  rollLetter() {
    const roll = this.random();
    if (roll < LETTER_CHANCE.A) return "A";
    if (roll < LETTER_CHANCE.A + LETTER_CHANCE.M) return "M";
    return null;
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
    const isBall = obj.type.startsWith("ball_");
    const points = isBall ? (obj.type === "ball_large" ? 10 : 5) * (cause === "hole" ? 2 : 1) : 0;
    const impact = { x: obj.x, y: obj.y };
    // Only an ordinary Koule can come back as a letter; a hole swallows it whole.
    const letter = isBall && cause === "wall" && !obj.upgrade ? this.rollLetter() : null;
    if (letter) this.makeLetterBall(obj, letter);
    else obj.live = false;
    if (points) this.addScore(points);
    this.playSound(obj.type === "rocket" ? "rocketDeath" : cause === "hole" ? "ballInHole" : "objectDeath");
    this.emit("effect", {
      ...impact,
      color: obj.type === "rocket" ? PLAYER_COLORS[obj.playerId] : 0xffbf69, count: 16,
    });
    this.notify();
  }

  checkGameState() {
    if (!this.rockets.some((rocket) => rocket.live)) {
      this.lives--;
      if (this.lives <= 0) {
        this.gameState = "gameOver";
        this.pendingSpawns = [];
        this.playSound("gameOver");
        this.emit("gameOver", this.snapshot());
      } else {
        this.respawnShips();
        this.emit("lifeLost", this.snapshot());
      }
      this.notify();
    } else if (!this.balls.some((ball) => ball.live) && !this.pendingSpawns.some((spawn) => spawn.type !== "hole")) {
      this.gameState = "levelComplete";
      this.pendingSpawns = [];
      this.addScore(100);
      this.playSound("levelComplete");
      this.emit("levelComplete", this.snapshot());
    }
  }

  addScore(points) {
    this.score += points;
    while (this.score >= this.nextLifeAt) {
      this.lives++;
      this.nextLifeAt += 500;
      this.playSound("levelComplete");
      this.emit("extraLife", this.snapshot());
    }
    this.notify();
  }

  nextLevel() {
    if (this.gameState !== "levelComplete") return;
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
      score: this.score, level: this.level, lives: this.lives,
      nextLifeAt: this.nextLifeAt, remainingBalls: this.balls.filter((ball) => ball.live).length + this.pendingSpawns.filter((spawn) => spawn.type !== "hole").length,
      ...this.pressureStatus(),
      pilots: this.rockets.map(({ playerId, mass, baseMass, acceleration, live }) => ({ playerId, mass, baseMass, acceleration, live })),
    };
  }

  notify() {
    this.emit("scoreUpdate", this.snapshot());
  }
}
