import { WORLD_SCALE } from "./world.js";

// One outline defines the rendered ship and its contact boundary. Coordinates
// match the mesh: the nose points up before conversion to simulation space.
// The outline is drawn in original 640-wide units and scales with the arena.
export const SHIP_OUTLINE = [
  { x: 0, y: 16 }, { x: -11, y: -11 }, { x: 0, y: -6 }, { x: 11, y: -11 },
].map(({ x, y }) => ({ x: x * WORLD_SCALE, y: y * WORLD_SCALE }));
export const SHIP_BEVEL_SIZE = 0.8 * WORLD_SCALE;

// Match the extrusion's outer bevel, including its capped corner miters.
const SHIP_HULL = SHIP_OUTLINE.map((point, i) => {
  const previous = SHIP_OUTLINE[(i + SHIP_OUTLINE.length - 1) % SHIP_OUTLINE.length];
  const next = SHIP_OUTLINE[(i + 1) % SHIP_OUTLINE.length];
  const edgeNormal = (a, b) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.y - a.y) / length, y: (a.x - b.x) / length };
  };
  const a = edgeNormal(previous, point);
  const b = edgeNormal(point, next);
  const length = Math.hypot(a.x + b.x, a.y + b.y);
  const nx = (a.x + b.x) / length;
  const ny = (a.y + b.y) / length;
  const offset = Math.min(SHIP_BEVEL_SIZE / (nx * a.x + ny * a.y), SHIP_BEVEL_SIZE * Math.SQRT2);
  return { x: point.x + nx * offset, y: point.y + ny * offset };
});
export const SHIP_BOUNDING_RADIUS = Math.max(...SHIP_HULL.map(({ x, y }) => Math.hypot(x, y)));

function shipHull(ship) {
  const cos = Math.cos(ship.rotation);
  const sin = Math.sin(ship.rotation);
  return SHIP_HULL.map(({ x, y }) => ({
    x: ship.x + x * cos + y * sin,
    y: ship.y + x * sin - y * cos,
  }));
}

function shipCircleContact(ship, circle) {
  if (Math.hypot(circle.x - ship.x, circle.y - ship.y) >= SHIP_BOUNDING_RADIUS + circle.radius) return null;
  const hull = shipHull(ship);
  let inside = false;
  let nearestDistance = Infinity;
  let nearest;
  let edge;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    if ((a.y > circle.y) !== (b.y > circle.y) &&
        circle.x < (b.x - a.x) * (circle.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((circle.x - a.x) * dx + (circle.y - a.y) * dy) / (dx * dx + dy * dy)));
    const point = { x: a.x + t * dx, y: a.y + t * dy };
    const distance = Math.hypot(circle.x - point.x, circle.y - point.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = point;
      edge = { x: dx, y: dy };
    }
  }
  const overlap = circle.radius + (inside ? nearestDistance : -nearestDistance);
  if (overlap <= 1e-9) return null;
  if (nearestDistance < 1e-9) {
    const length = Math.hypot(edge.x, edge.y);
    return { nx: -edge.y / length, ny: edge.x / length, overlap };
  }
  const direction = inside ? -1 : 1;
  return {
    nx: (circle.x - nearest.x) / nearestDistance * direction,
    ny: (circle.y - nearest.y) / nearestDistance * direction,
    overlap,
  };
}

export function getContact(a, b) {
  // Use the hull against round objects. Ship-to-ship repulsion retains the
  // existing circular footprint, as do ball-to-ball contacts.
  if (a.type === "rocket" && b.type !== "rocket") return shipCircleContact(a, b);
  if (b.type === "rocket" && a.type !== "rocket") {
    const contact = shipCircleContact(b, a);
    return contact && { ...contact, nx: -contact.nx, ny: -contact.ny };
  }
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  const overlap = a.radius + b.radius - distance;
  if (overlap <= 1e-9) return null;
  return { nx: distance > 0 ? (b.x - a.x) / distance : 1, ny: distance > 0 ? (b.y - a.y) / distance : 0, overlap };
}

export function touchesWall(obj, world) {
  if (obj.type === "rocket") {
    return shipHull(obj).some(({ x, y }) => x <= 0 || x >= world.width || y <= 0 || y >= world.height);
  }
  return obj.x <= obj.radius || obj.x >= world.width - obj.radius ||
    obj.y <= obj.radius || obj.y >= world.height - obj.radius;
}
