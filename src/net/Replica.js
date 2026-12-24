import { GameEngine, HOLE_TYPES, steer } from "../game/GameEngine.js";
import { getSectorPlan } from "../game/progression.js";

// The furthest a guest guesses ahead of the host, however slow the connection.
const MAX_LEAD_MS = 250;
// A corrected guess slides into place this quickly, unless it was this far off.
const SETTLE_RATE = 12;
const SNAP_DISTANCE = 90;

/** Moves and bumps things like the real engine, but decides nothing: only the
 * host's arena scores, destroys, or upgrades.
 */
class Predictor extends GameEngine {
  notify() {}
  playSound() {}
  addScore() {}
  scoreBump() { return false; }
  collectLetter() {}
  destroyObject() {}
  checkGameState() {}
  updateReinforcements() {}
  handleCollision(a, b, contact) {
    if (!HOLE_TYPES.has(a.type) && !HOLE_TYPES.has(b.type)) super.handleCollision(a, b, contact);
  }

  load({ objects }) {
    this.objects = [];
    this.fleet = [];
    for (const obj of objects) this.createGameObject(obj);
  }
}

/** The guest's side of an online game. The host's snapshots arrive late, so the
 * replica starts from each one and plays the pilot's own controls since then
 * over it. The pilot's ship answers at once, and bumps land where they look.
 */
export class Replica extends GameEngine {
  constructor(inputManager, { now = () => performance.now(), send = () => {} } = {}) {
    super(inputManager, null);
    this.now = now;
    this.send = send;
    this.me = 1;
    // The size of the host's arena.
    this.arena = null;
    this.epoch = 0;
    this.history = [];
    this.offsets = new Map();
    this.pressure = { reinforcementSeconds: null, reinforcementsActive: false };
    this.current = { thrust: false };
    this.predictor = new Predictor({
      resetKeys() {},
      getControls: (pilot) => {
        if (pilot === this.me) return this.current;
        // Other pilots keep doing what they were last seen doing.
        const ship = this.predictor.fleet[pilot];
        return { heading: ship.rotation, thrust: ship.thrusting };
      },
    }, null);
  }

  /** Starts a sector the host has started. */
  begin({ epoch, level, crew, you, difficulty, arena }) {
    this.arena = arena;
    this.epoch = epoch;
    this.level = level;
    this.crewSize = crew;
    this.me = you;
    this.setDifficulty(difficulty);
    this.applyDifficulty();
    this.predictor.setDifficulty(difficulty);
    this.predictor.applyDifficulty();
    this.predictor.crewSize = crew;
    this.predictor.sectorPlan = { ...getSectorPlan(level, crew), spitOdds: 0 };
    this.predictor.objects = [];
    this.predictor.fleet = [];
    this.incoming = null;
    this.sequence = -1;
    this.history = [];
    this.offsets.clear();
    this.objects = [];
    this.fleet = [];
    this.pendingSpawns = [];
    this.emit("clear");
    this.gameState = "running";
  }

  /** Makes room for a pilot who joined during a sector. */
  setCrew(crew) {
    this.crewSize = crew;
    this.predictor.crewSize = crew;
  }

  receive(snapshot) {
    if (snapshot.epoch !== this.epoch || snapshot.sequence <= this.sequence) return;
    this.sequence = snapshot.sequence;
    this.incoming = snapshot;
  }

  update(seconds) {
    if (this.gameState === "paused" && this.incoming) {
      this.predictor.load(this.incoming);
      this.pendingSpawns = this.incoming.spawns;
      this.incoming = null;
      this.offsets.clear();
      this.show(0);
    }
    if (this.gameState !== "running") return;
    const now = this.now();
    this.readControls(now, seconds);
    this.advance(seconds);
    if (this.incoming) this.correct(this.incoming, now);
    this.incoming = null;
    this.show(seconds);
  }

  readControls(time, seconds) {
    const flips = this.inputManager.consumeReversePresses?.() ?? 0;
    const ship = this.predictor.fleet[this.me];
    if (!ship) return;
    const controls = this.inputManager.getControls();
    const { rotation, forward } = steer(this.controlMode, controls, flips, ship.rotation, seconds);
    this.current = { heading: rotation, thrust: forward === 1, brake: Boolean(controls.brake) };
    this.history.push({ time, ship: ship.id, controls: this.current });
    this.history = this.history.filter((entry) => time - entry.time <= MAX_LEAD_MS * 2);
    this.send({ time, ship: ship.id, ...this.current });
  }

  advance(seconds) {
    // Long frames only happen after a stall, and the next snapshot covers those.
    if (seconds > 0) this.predictor.step(Math.min(seconds, MAX_LEAD_MS / 1000));
  }

  correct(snapshot, now) {
    const before = new Map(this.predictor.objects.map((obj) => {
      const offset = this.offsets.get(obj.id);
      return [obj.id, { x: obj.x + (offset?.x ?? 0), y: obj.y + (offset?.y ?? 0) }];
    }));
    this.predictor.load(snapshot);
    this.pendingSpawns = snapshot.spawns;
    // Replay what the pilot did after the moment the host had heard about.
    const { current } = this;
    const id = this.predictor.fleet[this.me]?.id;
    let time = Number.isFinite(snapshot.echo) ? Math.min(now, Math.max(snapshot.echo, now - MAX_LEAD_MS)) : now;
    // Each entry holds the controls for the frame that ended at its time.
    for (const entry of this.history) {
      if (entry.time <= time) continue;
      if (entry.ship === id) this.current = entry.controls;
      this.advance((entry.time - time) / 1000);
      time = entry.time;
    }
    this.advance((now - time) / 1000);
    this.current = current;
    this.offsets.clear();
    for (const obj of this.predictor.objects) {
      const old = before.get(obj.id);
      if (!old) continue;
      const offset = { x: old.x - obj.x, y: old.y - obj.y };
      if (Math.hypot(offset.x, offset.y) < SNAP_DISTANCE) this.offsets.set(obj.id, offset);
    }
  }

  /** Copies the guess to where the renderer looks, easing out past errors. */
  show(seconds) {
    const keep = Math.exp(-SETTLE_RATE * seconds);
    this.fleet = [];
    this.objects = this.predictor.objects.map((obj) => {
      const offset = this.offsets.get(obj.id);
      if (offset) { offset.x *= keep; offset.y *= keep; }
      const shown = { ...obj, x: obj.x + (offset?.x ?? 0), y: obj.y + (offset?.y ?? 0) };
      if (obj.type === "rocket") this.fleet[obj.pilot] = shown;
      return shown;
    });
    this.pendingSpawns = this.pendingSpawns.map((spawn) => ({ ...spawn, remaining: Math.max(0, spawn.remaining - seconds) }));
  }

  pressureStatus() {
    return this.pressure;
  }

  // Only the host can restart a sector.
  get canRestart() {
    return false;
  }
}
