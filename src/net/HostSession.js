import { MAX_CREW } from "../game/GameEngine.js";
import { addressSnapshot, packSnapshot, unpackInput } from "./snapshot.js";

const SNAPSHOT_MS = 1000 / 30;
// A guest who goes quiet stops thrusting after this long.
const STALE_MS = 500;
const FORWARDED = ["shipLost", "levelComplete", "gameOver", "missionComplete"];
const REQUESTS = new Set(["pause", "resume", "next", "again"]);

/** Runs an online game in the host's browser. The host's engine is the only
 * real one: guests send their controls and get back what happened.
 */
export class HostSession {
  isHost = true;

  constructor({ engine, now = () => performance.now(), onRoster = () => {}, onLeave = () => {}, onRequest = () => {} }) {
    Object.assign(this, { engine, now, onRoster, onLeave, onRequest });
    this.guests = [];
    this.flying = false;
    this.epoch = 0;
    this.sequence = 0;
    this.lastSnapshot = -Infinity;
    this.sectorDue = false;
    this.hudDue = false;
    this.effects = [];
    this.sounds = [];
    this.attach();
  }

  attach() {
    const { engine } = this;
    const { inputManager: local, audioManager: audio } = engine;
    engine.inputManager = {
      resetKeys: () => local.resetKeys(),
      getControls: (pilot) => pilot === 0 ? local.getControls() : this.remoteControls(pilot),
      consumeReversePresses: (pilot) => pilot === 0 ? local.consumeReversePresses?.() : 0,
    };
    engine.audioManager = {
      playSound: (name, data) => {
        audio?.playSound(name, data);
        this.sounds.push([name, data]);
      },
    };
    const off = [
      engine.on("clear", () => {
        this.sectorDue = true;
        this.effects = [];
        this.sounds = [];
      }),
      engine.on("effect", (effect) => this.effects.push(effect)),
      engine.on("scoreUpdate", () => { this.hudDue = true; }),
      engine.on("pressureUpdate", () => { this.hudDue = true; }),
      ...FORWARDED.map((name) => engine.on(name, (data) => {
        this.flush();
        this.tell({ type: "event", name, data });
        if (name === "gameOver" || name === "missionComplete") this.flying = false;
      })),
    ];
    this.detach = () => {
      off.forEach((stop) => stop());
      engine.inputManager = local;
      engine.audioManager = audio;
      engine.crewSize = 1;
      engine.absent.clear();
    };
  }

  /** Why nobody can join right now, or null. */
  get refusal() {
    if (this.flying) return "flying";
    return this.guests.length >= MAX_CREW - 1 ? "full" : null;
  }

  /** Adds a player who connected. Only between games: see `refusal`. */
  addGuest(peer) {
    const guest = { peer, pilot: 0, input: null, arrived: -Infinity };
    peer.onFast = (data) => this.hear(guest, unpackInput(data));
    peer.onMessage = (message) => {
      if (message.type === "request" && REQUESTS.has(message.action)) this.onRequest(message.action);
    };
    peer.onClose = () => this.dropGuest(guest);
    this.guests.push(guest);
    this.assignPilots();
    this.shareRoster();
  }

  dropGuest(guest) {
    if (!this.guests.includes(guest)) return;
    this.guests = this.guests.filter((other) => other !== guest);
    if (this.flying) this.engine.removePilot(guest.pilot);
    // Numbers close up only between games, since each pilot's ship has one.
    if (!this.flying) this.assignPilots();
    this.shareRoster();
    this.onLeave(guest.pilot);
  }

  assignPilots() {
    this.guests.forEach((guest, i) => {
      guest.pilot = i + 1;
    });
  }

  /** Settles who flies which ship in the next game, and returns the crew's size. */
  launch() {
    this.assignPilots();
    this.flying = true;
    return this.guests.length + 1;
  }

  shareRoster() {
    const pilots = [0, ...this.guests.map(({ pilot }) => pilot)];
    for (const guest of this.guests) guest.peer.send({ type: "roster", pilots, you: guest.pilot });
    this.onRoster(pilots);
  }

  hear(guest, input) {
    // Packets can arrive out of order; only the newest counts.
    if (!input || (guest.input && input.time <= guest.input.time)) return;
    guest.input = input;
    guest.arrived = this.now();
  }

  remoteControls(pilot) {
    const guest = this.guests.find((candidate) => candidate.pilot === pilot);
    const ship = this.engine.fleet[pilot];
    // Controls meant for a wrecked ship must not steer its replacement.
    if (!guest?.input || !ship || guest.input.ship !== ship.id || this.now() - guest.arrived > STALE_MS) return {};
    return guest.input;
  }

  tell(message) {
    for (const { peer } of this.guests) peer.send(message);
  }

  flush() {
    if (this.effects.length || this.sounds.length) this.tell({ type: "feedback", effects: this.effects, sounds: this.sounds });
    this.effects = [];
    this.sounds = [];
    if (!this.hudDue) return;
    this.hudDue = false;
    const { ship, ...hud } = this.engine.snapshot();
    this.tell({ type: "hud", hud });
  }

  /** Call every frame, after the engine moves. */
  tick() {
    const { engine } = this;
    if (!this.flying) return;
    const { gameState } = engine;
    if (this.sectorDue && gameState === "running") {
      this.sectorDue = false;
      this.epoch = (this.epoch + 1) & 0xffff;
      this.state = "running";
      this.hudDue = true;
      for (const { peer, pilot } of this.guests) {
        peer.send({ type: "sector", epoch: this.epoch, level: engine.level, crew: engine.crewSize, you: pilot, difficulty: engine.gameDifficulty });
      }
    }
    if (gameState !== this.state && (gameState === "running" || gameState === "paused")) {
      this.tell({ type: "state", state: gameState });
    }
    this.state = gameState;
    const now = this.now();
    if (this.sectorDue || now - this.lastSnapshot < SNAPSHOT_MS - 4) return;
    this.lastSnapshot = now;
    this.flush();
    if (gameState !== "running") return;
    const packed = packSnapshot(engine, { epoch: this.epoch, sequence: this.sequence++ });
    for (const { peer, input, arrived } of this.guests) {
      peer.sendFast(addressSnapshot(packed, input ? input.time + now - arrived : NaN));
    }
  }

  close() {
    const { guests } = this;
    this.guests = [];
    this.flying = false;
    this.detach();
    for (const { peer } of guests) peer.close();
  }
}
