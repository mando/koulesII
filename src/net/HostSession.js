import { MAX_CREW, WORLD } from "../game/GameEngine.js";
import { addressSnapshot, packSnapshot, unpackInput } from "./snapshot.js";

const SNAPSHOT_MS = 1000 / 30;
// Now and then while paused, so anyone who joins sees the arena.
const PAUSED_SNAPSHOT_MS = 500;
// A guest who goes quiet stops thrusting after this long.
const STALE_MS = 500;
const FORWARDED = ["shipLost", "levelComplete", "gameOver", "missionComplete"];
const REQUESTS = new Set(["pause", "resume", "next", "again"]);

/** Runs an online game in the host's browser. The host's engine is the only
 * real one: guests send their controls and get back what happened.
 */
export class HostSession {
  isHost = true;

  constructor({ engine, name = "", open = false, now = () => performance.now(), onRoster = () => {}, onRequest = () => {}, onSector = () => {} }) {
    // Anyone can find and join an open game.
    Object.assign(this, { engine, name, open, now, onRoster, onRequest, onSector });
    this.code = null;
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
        if (name === "levelComplete") this.cleared = data;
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

  get full() {
    return this.guests.length >= MAX_CREW - 1;
  }

  /** The lowest number no guest has. Pilots keep theirs for as long as they stay. */
  get freePilot() {
    return Array.from({ length: MAX_CREW }, (_, pilot) => pilot)
      .find((pilot) => pilot > 0 && !this.guests.some((guest) => guest.pilot === pilot));
  }

  /** Adds a player who connected. They fly at once if a game is on. */
  addGuest(peer, name = "") {
    const guest = { peer, name, pilot: this.freePilot, input: null, arrived: -Infinity };
    peer.onFast = (data) => this.hear(guest, unpackInput(data));
    peer.onMessage = (message) => {
      if (message.type === "request" && REQUESTS.has(message.action)) this.onRequest(message.action);
    };
    peer.onClose = () => this.dropGuest(guest);
    this.guests.push(guest);
    if (this.flying) this.engine.addPilot(guest.pilot);
    this.shareRoster();
    // A sector about to start is announced to everyone by tick().
    if (!this.flying || this.sectorDue) return;
    this.announceSector(guest);
    const { gameState } = this.engine;
    if (gameState === "paused") peer.send({ type: "state", state: "paused" });
    if (gameState === "levelComplete") peer.send({ type: "event", name: "levelComplete", data: this.cleared });
    this.hudDue = true;
  }

  announceSector({ peer, pilot }) {
    const { engine } = this;
    peer.send({ type: "sector", epoch: this.epoch, level: engine.level, crew: engine.crewSize, you: pilot, difficulty: engine.gameDifficulty, arena: { ...WORLD } });
  }

  dropGuest(guest) {
    if (!this.guests.includes(guest)) return;
    this.guests = this.guests.filter((other) => other !== guest);
    if (this.flying) this.engine.removePilot(guest.pilot);
    this.shareRoster();
  }

  /** Starts a game with whoever is here: how many ships' numbers, and which are free. */
  launch() {
    this.flying = true;
    const taken = this.pilots;
    const crew = Math.max(...taken) + 1;
    return { crew, absent: Array.from({ length: crew }, (_, pilot) => pilot).filter((pilot) => !taken.includes(pilot)) };
  }

  get pilots() {
    return [0, ...this.guests.map(({ pilot }) => pilot)].sort((a, b) => a - b);
  }

  /** The pilots' names, in the order of their numbers. */
  get names() {
    return this.pilots.map((pilot) => pilot === 0 ? this.name : this.guests.find((guest) => guest.pilot === pilot).name);
  }

  shareRoster() {
    const { pilots, names, code, name, open } = this;
    const crew = this.engine.crewSize;
    for (const guest of this.guests) guest.peer.send({ type: "roster", pilots, you: guest.pilot, crew, code, name, names, open });
    this.onRoster(pilots, names);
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
    // A sector can be paused before its first frame.
    if (this.sectorDue && (gameState === "running" || gameState === "paused")) {
      this.sectorDue = false;
      this.epoch = (this.epoch + 1) & 0xffff;
      this.state = "running";
      this.hudDue = true;
      for (const guest of this.guests) this.announceSector(guest);
      this.onSector();
    }
    if (gameState !== this.state && (gameState === "running" || gameState === "paused")) {
      this.tell({ type: "state", state: gameState });
    }
    this.state = gameState;
    const now = this.now();
    const wait = gameState === "paused" ? PAUSED_SNAPSHOT_MS : SNAPSHOT_MS;
    if (this.sectorDue || now - this.lastSnapshot < wait - 4) return;
    this.lastSnapshot = now;
    this.flush();
    if (gameState !== "running" && gameState !== "paused") return;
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
