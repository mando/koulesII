import { randomBytes, randomInt } from "node:crypto";
import { DIFFICULTIES, MAX_CREW } from "../src/game/GameEngine.js";
import { FINAL_SECTOR } from "../src/game/progression.js";
import { CODE_LETTERS, CODE_LENGTH } from "../src/game/roomCode.js";
import { HttpError } from "./http.js";

const MAX_ROOMS = 200;
const MAX_WAITING = 8;
const MAX_SDP = 8000;
// A room lasts while its host keeps asking who is at the door. Phones go quiet
// while the host is in another app, often to send someone the link.
const ROOM_SECONDS = 600;
// An open game is listed only while its host is there to answer.
const PRESENT_SECONDS = 15;
const MAX_LISTED = 20;

const isSdp = (value) => typeof value === "string" && value.length <= MAX_SDP && value.startsWith("v=0");

const isCount = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;

/** What the list says about an open game, or null if it is not valid. */
function readGame({ pilots, sector, difficulty } = {}) {
  if (!isCount(pilots, MAX_CREW) || !isCount(sector, FINAL_SECTOR) || !Object.hasOwn(DIFFICULTIES, difficulty ?? "")) return null;
  return { pilots, sector, difficulty };
}

/** Introduces players to each other, then gets out of the way. A guest leaves
 * an offer to connect, the host's browser answers it, and from then on they
 * talk directly. Rooms live only in memory. The offers and answers hold the
 * players' network addresses, so each is dropped as soon as it is delivered.
 */
export class Rooms {
  constructor({ now = () => Date.now(), waitSeconds = 25 } = {}) {
    this.now = now;
    this.waitMs = waitSeconds * 1000;
    this.rooms = new Map();
  }

  /** Opens a room. The host's pilot name comes only with a game to be listed. */
  create(name = "") {
    this.sweep();
    if (this.rooms.size >= MAX_ROOMS) throw new HttpError(503, "Every room is taken. Try again later.");
    let code;
    do code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    while (this.rooms.has(code));
    const key = randomBytes(16).toString("hex");
    this.rooms.set(code, { key, seen: this.now(), guests: new Map(), nextGuest: 1, knock: null, waiting: 0, game: null, name });
    return { code, key };
  }

  /** Lists a game for anyone to join, or updates its line. Other rooms stay private. */
  update(code, key, game) {
    const room = this.ownRoom(code, key);
    const listed = readGame(game ?? {});
    if (!listed) throw new HttpError(400, "Not a valid game.");
    room.game = listed;
    return { listed: true };
  }

  /** The open games whose hosts are there, newest first. */
  list() {
    const here = (room) => room.waiting > 0 || this.now() - room.seen <= PRESENT_SECONDS * 1000;
    const games = [...this.rooms].filter(([, room]) => room.game && here(room)).map(([code, room]) => ({ code, name: room.name, ...room.game }));
    return { games: games.reverse().slice(0, MAX_LISTED) };
  }

  /** Resolves with the guests at the door, or with none after a while, so the host asks again. */
  async waitForGuests(code, key, gone) {
    const room = this.ownRoom(code, key);
    if (![...room.guests.values()].some((guest) => guest.offer)) {
      room.knock?.();
      room.waiting++;
      await this.pause((wake) => { room.knock = wake; }, gone);
      room.waiting--;
      room.seen = this.now();
    }
    if (gone?.aborted) return { guests: [] };
    const guests = [];
    for (const [id, guest] of room.guests) {
      if (!guest.offer) continue;
      guests.push({ id, offer: guest.offer });
      guest.offer = null;
    }
    return { guests };
  }

  answer(code, key, id, { answer, refused }) {
    const guest = this.ownRoom(code, key).guests.get(id);
    if (!guest) throw new HttpError(404, "That player left.");
    if (refused === "full") guest.reply({ refused });
    else if (isSdp(answer)) guest.reply({ answer });
    else throw new HttpError(400, "Not a valid answer.");
    return { sent: true };
  }

  async join(code, offer, gone) {
    this.sweep();
    const room = this.rooms.get(code);
    if (!room) throw new HttpError(404, "There’s no open room with that code.");
    if (!isSdp(offer)) throw new HttpError(400, "Not a valid offer.");
    if (room.guests.size >= MAX_WAITING) throw new HttpError(429, "That room is busy. Try again in a moment.");
    const id = room.nextGuest++;
    let reply = null;
    try {
      await this.pause((wake) => {
        room.guests.set(id, { offer, reply: (answer) => { reply = answer; wake(); } });
        room.knock?.();
      }, gone);
    } finally {
      room.guests.delete(id);
    }
    if (!reply) throw new HttpError(504, "The host didn’t answer.");
    return reply;
  }

  close(code, key) {
    this.ownRoom(code, key);
    this.drop(code);
    return { closed: true };
  }

  /** Lets every waiting request finish, for a quick shutdown. */
  closeAll() {
    for (const code of [...this.rooms.keys()]) this.drop(code);
  }

  drop(code) {
    const room = this.rooms.get(code);
    this.rooms.delete(code);
    room.knock?.();
    for (const guest of room.guests.values()) guest.reply(null);
  }

  ownRoom(code, key) {
    const room = this.rooms.get(code);
    if (!room || room.key !== key) throw new HttpError(404, "That room has closed.");
    room.seen = this.now();
    return room;
  }

  sweep() {
    for (const [code, room] of this.rooms) {
      if (this.now() - room.seen > ROOM_SECONDS * 1000) this.drop(code);
    }
  }

  /** Waits until woken, until the caller hangs up, or for the longest wait. */
  pause(start, gone) {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, this.waitMs);
      const wake = () => { clearTimeout(timer); resolve(); };
      gone?.addEventListener("abort", wake, { once: true });
      start(wake);
    });
  }
}
