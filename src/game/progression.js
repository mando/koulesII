/** Implemented threats from Koules 1.4's cooperative progression.
 * Sector numbers are one-based; the original level counter was zero-based.
 */
export const SPAWN_WARNING_SECONDS = 2;
export const MAX_LIVE_OBJECTS = 255;

export function getStartingShipMass(sector) {
  const level = Math.max(0, Math.trunc(sector) - 1);
  let mass = 4;
  if (level < 5) mass *= 1 + (5 - level) / 15;
  if (level < 25) mass *= 1 + level / 120;
  return mass;
}

export function getSectorPlan(sector, playerCount = 1) {
  // The original final APPLE encounter is not implemented. Later sectors retain
  // sector 99 pressure until that encounter is restored.
  const level = Math.min(98, Math.max(0, Math.trunc(sector) - 1));
  const crew = Math.max(1, Math.min(5, Math.trunc(playerCount)));
  const total = Math.min(30, Math.floor(3 + Math.sqrt(level) * Math.floor((crew + 1) / 2) + 2 * crew));
  const heavyThreshold = crew === 1 ? 12 : 10;
  const initialHeavy = Math.floor(level / 90);
  const graceTicks = 100 + Math.floor(1000 / (level + 1));
  const reinforcements = [];
  if (level > 0) reinforcements.push({
    type: "ball_small", limit: 4 * level,
    roll: (crew === 1 ? 200 : 150) + 110 - level,
  });
  if (level > 5) reinforcements.push({
    type: "hole", limit: 4 * (level - 5), roll: 412 + Math.floor(512 / level),
  });
  if (level > heavyThreshold) reinforcements.push({
    type: "ball_large", limit: 4 * (level - heavyThreshold),
    roll: (crew === 1 ? 700 : 500) + Math.floor((110 - level) / 3) + Math.floor(2024 / level),
  });
  return {
    initialSmall: total - crew - initialHeavy,
    initialHeavy,
    graceTicks,
    graceSeconds: graceTicks / 25,
    reinforcements,
  };
}
