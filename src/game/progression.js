/** Koules 1.4's cooperative progression, from gameplan.c.
 * Sector numbers are one-based; the original level counter was zero-based.
 */
export const SPAWN_WARNING_SECONDS = 2;
export const MAX_LIVE_OBJECTS = 255;
// Sector 100 is the original's level 99: the Dark Applepolisher's base.
export const FINAL_SECTOR = 100;

export function getStartingShipMass(sector, rocketMass = 4) {
  const level = Math.max(0, Math.trunc(sector) - 1);
  let mass = rocketMass;
  if (level < 5) mass *= 1 + (5 - level) / 15;
  if (level < 25) mass *= 1 + level / 120;
  return mass;
}

/** The odds for each letter a Koule can return as, from create_letter().
 * A quarter return as A and a quarter as M. The last quarter can carry the
 * later letters, each tried in turn: T from sector 42, S from 62, and G from
 * 52 once reinforcements start.
 */
export function rollLetter(sector, random, pastGrace) {
  const level = Math.max(0, Math.trunc(sector) - 1);
  const roll = random();
  if (roll < 0.25) return "A";
  if (roll < 0.5) return "M";
  if (roll < 0.75) return null;
  if (level > 40 && random() * 400 < level) return "T";
  if (level > 60 && random() * 600 < level - 20) return "S";
  if (level > 50 && pastGrace && random() * 700 < level - 10) return "G";
  return null;
}

/** Deathmatch letters, from create_letter(): 80% of knockouts return as a
 * letter, drawn from all five: 30% A, 30% M, 10% S, 10% T, and 20% G.
 */
export function rollDeathmatchLetter(random) {
  if (random() >= 0.8) return null;
  const draw = random();
  if (draw < 0.3) return "A";
  if (draw < 0.6) return "M";
  if (draw < 0.7) return "S";
  if (draw < 0.8) return "T";
  return "G";
}

/** Deathmatch rounds, from init_objects1() and update_game(). Every pilot flies
 * one ship. A crew starts among 2 balls per pilot and 3 more, with an
 * inspector, a magnetic hole, and holes on the way. Lunatics keep coming; once
 * the small balls are gone, heavy balls, holes, inspectors, and magnetic holes
 * pour in. A lone pilot fights one lunatic tied to the ship while holes appear.
 */
export function getDeathmatchPlan(playerCount = 1) {
  const crew = Math.max(1, Math.min(5, Math.trunc(playerCount)));
  const shared = { deathmatch: true, finale: false, initialHeavy: 0, graceTicks: 0, graceSeconds: 0, spitOdds: 40, magnetPull: 50 };
  if (crew === 1) {
    return { ...shared, solo: true, initialSmall: 0, openingArrivals: [],
      reinforcements: [{ type: "hole", limit: Infinity, roll: 60 }] };
  }
  return {
    ...shared, solo: false, initialSmall: 2 * crew + 3,
    openingArrivals: [...Array(Math.floor(crew / 3) + 1).fill("hole"), "inspector", "magnet"],
    reinforcements: [
      { type: "lunatic", limit: crew, roll: 150 },
      { type: "ball_large", limit: Infinity, roll: 100, afterClear: true },
      { type: "hole", limit: Infinity, roll: 60, afterClear: true },
      { type: "ball_large", limit: Infinity, roll: 400, afterClear: true },
      { type: "inspector", limit: Infinity, roll: 400, afterClear: true },
      { type: "magnet", limit: Infinity, roll: 600, afterClear: true },
    ],
  };
}

export function getSectorPlan(sector, playerCount = 1) {
  const level = Math.min(FINAL_SECTOR - 1, Math.max(0, Math.trunc(sector) - 1));
  const crew = Math.max(1, Math.min(5, Math.trunc(playerCount)));
  // From sector 32, a ball touched by a ship may spit a tether at it: one
  // chance in this many for each tick of contact.
  const spitOdds = level > 30 ? 40 - Math.floor(level / 3) : 0;
  if (level === FINAL_SECTOR - 1) {
    // The Applepolisher waits in the middle of nine balls. Balls keep coming
    // with no grace period, and heavy balls now and then.
    return {
      finale: true, initialSmall: 9, initialHeavy: 0, graceTicks: 0, graceSeconds: 0, spitOdds, magnetPull: 200,
      reinforcements: [
        { type: "ball_small", limit: 15, roll: 40 },
        { type: "ball_large", limit: 3, roll: 3000 },
      ],
    };
  }
  const total = Math.min(30, Math.floor(3 + Math.sqrt(level) * Math.floor((crew + 1) / 2) + 2 * crew));
  const heavyThreshold = crew === 1 ? 12 : 10;
  const initialHeavy = Math.floor(level / 90);
  const graceTicks = 100 + Math.floor(1000 / (level + 1));
  // Rolls follow the order of update_game(), which fixes their use of random numbers.
  const reinforcements = [];
  if (level > 0) reinforcements.push({
    type: "ball_small", limit: 4 * level,
    roll: (crew === 1 ? 200 : 150) + 110 - level,
  });
  if (level > 80) reinforcements.push({
    type: "lunatic", limit: Math.min(level - 80, 3),
    roll: (crew === 1 ? 800 : 450) + 110 - level,
  });
  if (level > 5) reinforcements.push({
    type: "hole", limit: 4 * (level - 5), roll: 412 + Math.floor(512 / level),
  });
  if (level > heavyThreshold) reinforcements.push({
    type: "ball_large", limit: 4 * (level - heavyThreshold),
    roll: (crew === 1 ? 700 : 500) + Math.floor((110 - level) / 3) + Math.floor(2024 / level),
  });
  if (level >= 70) reinforcements.push({
    type: "inspector", limit: Math.floor(level / 70), roll: 1500 + 10 * (110 - level),
  });
  if (level >= 20) reinforcements.push({
    type: "magnet", limit: Math.floor(level / 20) + 1, roll: 500 + Math.floor(1000 / level),
  });
  return {
    finale: false,
    initialSmall: total - crew - initialHeavy,
    initialHeavy,
    graceTicks,
    graceSeconds: graceTicks / 25,
    spitOdds,
    // Magnetic holes pull ships at 200 / distance pixels a tick per tick.
    magnetPull: 200,
    reinforcements,
  };
}
