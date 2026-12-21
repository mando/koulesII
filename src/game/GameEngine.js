/** Fixed-timestep arena simulation, independent of the renderer. */
import { getSectorPlan, getStartingShipMass, SPAWN_WARNING_SECONDS, MAX_LIVE_OBJECTS } from "./progression.js";
import { getContact, touchesWall, SHIP_BOUNDING_RADIUS } from "./collisions.js";
import { selectKouleTarget, getKouleSteering } from "./steering.js";
export const WORLD = { width: 960, height: 720 };
export const PHYSICS_STEP = 1 / 120;
export const PLAYER_COLORS = [0x54c7ff, 0xff6b7c, 0x89e6a4, 0xffcf70, 0xc49bff];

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
const MASS_BONUS = 0.8;
const ACCELERATION_BONUS = 0.13;
const COLLISION_COLOR_CHANGE_CHANCE = 0.01;
const DESTRUCTION_COLOR_CHANGE_CHANCE = 0.2;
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
    this.kouleContacts = new Map();
    this.gameState = "menu";
    this.level = 1;
    this.score = 0;
    this.lives = 3;
    this.nextLifeAt = 500;
    this.playerCount = 1;
    this.rocketMasses = Array(5).fill(4); // Base mass plus earned upgrades, excluding sector assistance.
    this.rocketAccelerations = Array(5).fill(BASE_ACCELERATION);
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
    this.rocketMasses.fill(4);
    this.rocketAccelerations.fill(BASE_ACCELERATION);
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
    this.kouleContacts.clear();
    this.pendingSpawns = [];
    this.sectorElapsed = 0;
    this.sectorTicks = 0;
    this.spawnAccumulator = 0;
    this.pressureKey = null;
    this.sectorPlan = getSectorPlan(this.level, this.playerCount, this.rocketMasses.map((mass, id) => ({
      mass, acceleration: this.rocketAccelerations[id],
    })));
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
      ...Array(this.sectorPlan.initialHoles).fill("hole"),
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
    const startingMass = getStartingShipMass(this.level);
    return this.createGameObject({
      type: "rocket", ...position, playerId, rotation,
      mass: startingMass + (this.rocketMasses[playerId] - 4),
      baseMass: startingMass,
      acceleration: this.rocketAccelerations[playerId],
    });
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
      acceleration: BASE_ACCELERATION, upgrade: null,
      hasChangedColor: false,
      lastHitPlayerId: null,
      lastHitObjectId: null,
      targetId: null,
      baseMass: TYPES[type].mass,
      baseAcceleration: BASE_ACCELERATION,
      ...config,
    };
    if (upgrade) this.changeKouleColor(obj, upgrade);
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
    this.persistUpgrades();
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
      rocket.rotation += ((controls.right ? 1 : 0) - (controls.left ? 1 : 0)) * TURN_SPEED * seconds;
      // Reverse once per press, then keep thrusting along the new heading.
      const reversePresses = this.inputManager.consumeReversePresses?.(rocket.playerId)
        ?? (controls.down && !rocket.reverseHeld ? 1 : 0);
      rocket.rotation += reversePresses * Math.PI;
      rocket.reverseHeld = Boolean(controls.down);
      rocket.rotation = (rocket.rotation + Math.PI * 2) % (Math.PI * 2);
      const forward = controls.up || controls.down ? 1 : 0;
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
        const target = selectKouleTarget(obj, this.balls, this.rockets) || { x: WORLD.width / 2, y: WORLD.height / 2 };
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
    // An ongoing contact gets one roll, regardless of physics substeps. Require
    // a small separation before allowing another roll, avoiding contact jitter.
    for (const [key, [a, b]] of this.kouleContacts) {
      if (!a.live || !b.live || this.distance(a, b) > a.radius + b.radius + 0.01) this.kouleContacts.delete(key);
    }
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
    const ship = a.type === "rocket" ? a : b.type === "rocket" ? b : null;
    const ball = ship === a ? b : a;
    if (ship && ball.type.startsWith("ball_")) {
      ball.lastHitPlayerId = ship.playerId;
      ball.lastHitObjectId = ship.id;
    }
    if (!ship) {
      a.lastHitObjectId = b.id;
      b.lastHitObjectId = a.id;
      this.handleKouleContact(a, b);
    }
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

  handleKouleContact(a, b) {
    if (!a.live || !b.live || !a.type.startsWith("ball_") || !b.type.startsWith("ball_")) return;
    const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
    if (this.kouleContacts.has(key)) return;
    this.kouleContacts.set(key, [a, b]);
    // A carrier keeps its bonus until destruction. Random betrayal applies
    // only to contacts between ordinary Koules.
    if (a.upgrade || b.upgrade) return;
    const eligible = [a, b].filter((ball) => !ball.hasChangedColor && !ball.upgrade);
    if (!eligible.length || this.random() >= COLLISION_COLOR_CHANGE_CHANCE) return;
    const ball = eligible.length === 1 ? eligible[0] : eligible[Math.floor(this.random() * eligible.length)];
    this.changeKouleColor(ball, this.random() < 0.5 ? "M" : "A");
  }

  changeKouleColor(ball, upgrade) {
    if (!ball.live || !ball.type.startsWith("ball_") || ball.hasChangedColor || ball.upgrade) return;
    if (upgrade !== "M" && upgrade !== "A") return;
    if (upgrade === "M") ball.mass += MASS_BONUS;
    else ball.acceleration += ACCELERATION_BONUS;
    ball.upgrade = upgrade;
    ball.hasChangedColor = true;
  }

  transferKouleBonus(source, target) {
    const upgrade = source.upgrade;
    if (source.live || (upgrade !== "M" && upgrade !== "A") || !target.live || source === target) return false;
    const toShip = target.type === "rocket";
    if (!toShip && (!target.type.startsWith("ball_") || target.upgrade)) return false;
    if (upgrade === "M") {
      target.mass += Math.max(0, source.mass - source.baseMass);
      source.mass = source.baseMass;
    } else {
      target.acceleration += Math.max(0, source.acceleration - source.baseAcceleration);
      source.acceleration = source.baseAcceleration;
    }
    source.upgrade = null;
    source.hasChangedColor = true;
    if (!toShip) {
      target.upgrade = upgrade;
      target.hasChangedColor = true;
    }
    return true;
  }

  destroyObject(obj, cause) {
    if (!obj.live) return;
    obj.live = false;
    if (obj.type !== "rocket") {
      this.awardDestructionBonus(obj);
      // Fewer new bonuses: 10% A, 10% M, 80% none. A Koule can randomly
      // change only once; inherited bonuses cannot create replacement drops.
      let upgrade = null;
      if (!obj.upgrade && !obj.hasChangedColor) {
        const roll = this.random();
        if (roll < DESTRUCTION_COLOR_CHANGE_CHANCE) upgrade = roll < DESTRUCTION_COLOR_CHANGE_CHANCE / 2 ? "A" : "M";
      }
      if (upgrade) this.spawnUpgrade(obj, upgrade, cause);
      this.addScore((obj.type === "ball_large" ? 10 : 5) * (cause === "hole" ? 2 : 1));
    }
    this.playSound(obj.type === "rocket" ? "rocketDeath" : cause === "hole" ? "ballInHole" : "objectDeath");
    this.emit("effect", {
      x: obj.x, y: obj.y,
      color: obj.type === "rocket" ? PLAYER_COLORS[obj.playerId] : 0xffbf69, count: 16,
    });
    this.notify();
  }

  spawnUpgrade(source, upgrade, cause) {
    const margin = TYPES.ball_small.radius + 3;
    const isSafe = (point) => this.objects.every((obj) =>
      !obj.live || this.distance(point, obj) > obj.radius + TYPES.ball_small.radius + 4,
    );
    let position;
    // Keep the colored ball near the impact, clear of the wall or absorbing hole.
    for (let attempt = 0; attempt < 96; attempt++) {
      const angle = attempt * 2.399963229728653;
      const radius = Math.ceil(attempt / 12) * 16;
      const point = {
        x: Math.max(margin, Math.min(WORLD.width - margin, source.x + Math.cos(angle) * radius)),
        y: Math.max(margin, Math.min(WORLD.height - margin, source.y + Math.sin(angle) * radius)),
      };
      if (isSafe(point)) { position = point; break; }
    }
    position ??= this.findPosition(margin, isSafe);
    const pickup = this.createGameObject({
      type: "ball_small", ...position, upgrade, vx: source.vx, vy: source.vy,
      lastHitPlayerId: source.lastHitPlayerId,
      lastHitObjectId: source.lastHitObjectId,
    });
    if (cause === "hole") pickup.vx = pickup.vy = 0;
    if (cause === "wall") {
      if (source.x <= source.radius) pickup.vx = Math.abs(pickup.vx);
      if (source.x >= WORLD.width - source.radius) pickup.vx = -Math.abs(pickup.vx);
      if (source.y <= source.radius) pickup.vy = Math.abs(pickup.vy);
      if (source.y >= WORLD.height - source.radius) pickup.vy = -Math.abs(pickup.vy);
    }
    return pickup;
  }

  awardDestructionBonus(ball) {
    if (ball.live) return;
    const upgrade = ball.upgrade;
    if (upgrade !== "M" && upgrade !== "A") return;
    const playerId = ball.lastHitPlayerId ?? (this.playerCount === 1 ? 0 : null);
    const recipient = ball.lastHitObjectId === null ?
      this.rockets.find((rocket) => rocket.live && rocket.playerId === playerId) :
      this.objects.find((obj) => obj.id === ball.lastHitObjectId);
    if (!recipient || !this.transferKouleBonus(ball, recipient)) {
      ball.hasChangedColor = true;
      ball.upgrade = null;
      return;
    }
    if (recipient.type !== "rocket") return;
    this.addScore(10);
    this.persistUpgrades();
    this.playSound("powerUp");
    this.emit("upgradeCollected", {
      playerId: recipient.playerId, upgrade, mass: recipient.mass, acceleration: recipient.acceleration,
    });
  }

  persistUpgrades() {
    this.rockets.forEach((rocket) => {
      this.rocketMasses[rocket.playerId] = rocket.live ? 4 + Math.max(0, rocket.mass - rocket.baseMass) : 4;
      this.rocketAccelerations[rocket.playerId] = rocket.live ? rocket.acceleration : BASE_ACCELERATION;
    });
  }

  checkGameState() {
    if (!this.rockets.some((rocket) => rocket.live)) {
      this.lives--;
      this.rocketMasses.fill(4);
      this.rocketAccelerations.fill(BASE_ACCELERATION);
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
    this.persistUpgrades();
    this.level++;
    this.initLevel();
    this.gameState = "running";
    this.notify();
  }

  restartLevel() {
    this.persistUpgrades();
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
