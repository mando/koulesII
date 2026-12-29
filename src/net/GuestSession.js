import { Replica } from "./Replica.js";
import { packInput, unpackSnapshot } from "./snapshot.js";
import { DIFFICULTIES, MAX_CREW } from "../game/GameEngine.js";
import { FINAL_SECTOR } from "../game/progression.js";
import { isArena } from "../game/world.js";

const EVENTS = new Set(["shipLost", "levelComplete", "gameOver", "missionComplete"]);
const OUTCOMES = new Set(["levelComplete", "gameOver", "missionComplete"]);
const isWhole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/** A guest's side of an online game: sends controls to the host, and turns what
 * comes back into the events a local engine would have sent.
 */
export class GuestSession {
  isHost = false;

  constructor({ peer, inputManager, audioManager, now, onRoster = () => {}, onRefused = () => {}, onSector = () => {}, onState = () => {}, onAway = () => {}, onLeave = () => {} }) {
    this.peer = peer;
    this.audio = audioManager;
    Object.assign(this, { onRoster, onRefused, onSector, onState, onAway });
    this.engine = new Replica(inputManager, { now, send: (input) => peer.sendFast(packInput(input)) });
    peer.onFast = (data) => {
      const snapshot = unpackSnapshot(data);
      if (snapshot) this.engine.receive(snapshot);
    };
    peer.onClose = onLeave;
  }

  /** Starts listening, once the page is ready to show a game that may be under way. */
  start() {
    this.peer.onMessage = (message) => this.hear(message);
  }

  hear(message) {
    const { engine } = this;
    if (message.type === "roster") {
      if (!Array.isArray(message.pilots)) return;
      if (isWhole(message.crew, 1, MAX_CREW)) engine.setCrew(message.crew);
      const names = Array.isArray(message.names) ? message.names : [message.name];
      const crew = message.pilots.map((pilot, i) => ({ pilot, name: names[i] })).filter(({ pilot }) => isWhole(pilot, 0, MAX_CREW - 1));
      this.onRoster(crew.map(({ pilot }) => pilot), crew.map(({ name }) => name), message);
    } else if (message.type === "refused") {
      this.onRefused(message.reason);
    } else if (message.type === "sector") {
      if (!isWhole(message.level, 1, FINAL_SECTOR) || !isWhole(message.crew, 1, MAX_CREW) || !isWhole(message.you, 1, MAX_CREW - 1) ||
        !Object.hasOwn(DIFFICULTIES, message.difficulty) || !isArena(message.arena)) return;
      engine.begin(message);
      this.peer.patient = false;
      this.onSector();
    } else if (message.type === "state") {
      if (message.state !== "running" && message.state !== "paused") return;
      if (engine.gameState !== "running" && engine.gameState !== "paused") return;
      engine.gameState = message.state;
      // A paused host may be in another app, where browsers go quiet.
      this.peer.patient = message.state === "paused";
      this.onState(message.state);
    } else if (message.type === "away") {
      this.onAway();
    } else if (message.type === "hud") {
      const { hud } = message;
      Object.assign(engine, { score: hud.score, ships: hud.ships });
      engine.pressure = { reinforcementSeconds: hud.reinforcementSeconds, reinforcementsActive: hud.reinforcementsActive };
      engine.emit("scoreUpdate", hud);
    } else if (message.type === "feedback") {
      for (const effect of message.effects) engine.emit("effect", effect);
      for (const [name, data] of message.sounds) this.audio?.playSound(name, data);
    } else if (message.type === "event" && EVENTS.has(message.name)) {
      if (OUTCOMES.has(message.name)) {
        engine.gameState = message.name;
        engine.score = message.data.score;
      }
      engine.emit(message.name, message.data);
    }
  }

  request(action) {
    this.peer.send({ type: "request", action });
  }

  tick() {}

  close() {
    this.peer.onClose = null;
    this.peer.close();
    this.engine.listeners.clear();
  }
}
