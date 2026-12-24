import { LETTER_COLORS, OBJECT_RADII } from "../game/GameEngine.js";

// The host sends the whole arena many times a second, packed small enough that
// a usual sector fits one network packet. A lost snapshot is never sent again:
// the next one replaces it.
const TYPES = Object.keys(OBJECT_RADII);
const LETTERS = Object.keys(LETTER_COLORS);
const HEADER_BYTES = 20;
const OBJECT_BYTES = 28;
const SHIP_BYTES = 12;
const SPAWN_BYTES = 14;
const THRUSTING = 1;
const THIEF = 2;
const TETHERED = 4;
const ECHO_OFFSET = 8;

/** Packs the arena. `epoch` counts sector starts, so a late snapshot of the last sector is not mistaken for this one. */
export function packSnapshot(engine, { epoch, sequence }) {
  const objects = engine.objects.filter((obj) => obj.live);
  const spawns = engine.pendingSpawns;
  const ships = objects.filter((obj) => obj.type === "rocket").length;
  const tethers = objects.filter((obj) => obj.tether !== null).length;
  const view = new DataView(new ArrayBuffer(
    HEADER_BYTES + objects.length * OBJECT_BYTES + ships * SHIP_BYTES + tethers * 4 + spawns.length * SPAWN_BYTES));
  view.setUint32(0, sequence);
  view.setUint16(4, epoch & 0xffff);
  view.setFloat64(ECHO_OFFSET, NaN);
  view.setUint16(16, objects.length);
  view.setUint16(18, spawns.length);
  let at = HEADER_BYTES;
  for (const obj of objects) {
    const ship = obj.type === "rocket";
    view.setUint32(at, obj.id);
    view.setUint8(at + 4, TYPES.indexOf(obj.type));
    view.setUint8(at + 5, LETTERS.indexOf(obj.upgrade) + 1);
    view.setUint8(at + 6, (obj.thrusting ? THRUSTING : 0) | (obj.thief ? THIEF : 0) | (obj.tether !== null ? TETHERED : 0));
    view.setUint8(at + 7, ship ? obj.pilot : 0);
    [obj.x, obj.y, obj.vx, obj.vy, obj.mass].forEach((value, i) => view.setFloat32(at + 8 + i * 4, value));
    at += OBJECT_BYTES;
    if (ship) {
      [obj.rotation, obj.shield, obj.acceleration].forEach((value, i) => view.setFloat32(at + i * 4, value));
      at += SHIP_BYTES;
    }
    if (obj.tether !== null) {
      view.setUint32(at, obj.tether);
      at += 4;
    }
  }
  for (const spawn of spawns) {
    view.setUint32(at, spawn.id);
    view.setUint8(at + 4, TYPES.indexOf(spawn.type));
    view.setUint8(at + 5, spawn.pilot ?? 0);
    view.setUint16(at + 6, Math.round(spawn.x * 16));
    view.setUint16(at + 8, Math.round(spawn.y * 16));
    view.setFloat32(at + 10, spawn.remaining);
    at += SPAWN_BYTES;
  }
  return view.buffer;
}

/** A copy for one guest, with the time on that guest's clock whose controls it shows. */
export function addressSnapshot(buffer, echo) {
  const copy = buffer.slice(0);
  new DataView(copy).setFloat64(ECHO_OFFSET, echo);
  return copy;
}

/** Unpacks a snapshot, or returns null if it is not one. */
export function unpackSnapshot(buffer) {
  try {
    const view = new DataView(buffer);
    const snapshot = { sequence: view.getUint32(0), epoch: view.getUint16(4), echo: view.getFloat64(ECHO_OFFSET), objects: [], spawns: [] };
    const objects = view.getUint16(16);
    const spawns = view.getUint16(18);
    let at = HEADER_BYTES;
    for (let i = 0; i < objects; i++) {
      const type = TYPES[view.getUint8(at + 4)];
      if (!type) return null;
      const flags = view.getUint8(at + 6);
      const [x, y, vx, vy, mass] = [0, 1, 2, 3, 4].map((n) => view.getFloat32(at + 8 + n * 4));
      const obj = {
        id: view.getUint32(at), type, upgrade: LETTERS[view.getUint8(at + 5) - 1] ?? null, x, y, vx, vy, mass,
        thrusting: Boolean(flags & THRUSTING), thief: Boolean(flags & THIEF), tether: null,
      };
      if (type === "rocket") obj.pilot = view.getUint8(at + 7);
      at += OBJECT_BYTES;
      if (type === "rocket") {
        [obj.rotation, obj.shield, obj.acceleration] = [0, 1, 2].map((n) => view.getFloat32(at + n * 4));
        at += SHIP_BYTES;
      }
      if (flags & TETHERED) {
        obj.tether = view.getUint32(at);
        at += 4;
      }
      snapshot.objects.push(obj);
    }
    for (let i = 0; i < spawns; i++) {
      const type = TYPES[view.getUint8(at + 4)];
      if (!type) return null;
      snapshot.spawns.push({
        id: view.getUint32(at), type, pilot: view.getUint8(at + 5),
        x: view.getUint16(at + 6) / 16, y: view.getUint16(at + 8) / 16, remaining: view.getFloat32(at + 10),
      });
      at += SPAWN_BYTES;
    }
    return snapshot;
  } catch {
    return null;
  }
}

const INPUT_BYTES = 17;

/** Packs a guest's controls: when, for which ship, the heading, thrust, and brake. */
export function packInput({ time, ship, heading, thrust, brake }) {
  const view = new DataView(new ArrayBuffer(INPUT_BYTES));
  view.setFloat64(0, time);
  view.setUint32(8, ship);
  view.setFloat32(12, heading);
  view.setUint8(16, (thrust ? 1 : 0) | (brake ? 2 : 0));
  return view.buffer;
}

export function unpackInput(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== INPUT_BYTES) return null;
  const view = new DataView(buffer);
  const input = { time: view.getFloat64(0), ship: view.getUint32(8), heading: view.getFloat32(12),
    thrust: Boolean(view.getUint8(16) & 1), brake: Boolean(view.getUint8(16) & 2) };
  return Number.isFinite(input.time) && Number.isFinite(input.heading) ? input : null;
}
