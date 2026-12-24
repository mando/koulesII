/** Koules 1.4's progression for a single pilot, from gameplan.c.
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

// A cleared sector earns a steady pilot 300 to 400 points, so skipping one is
// worth a little less than flying it.
const START_BONUS_PER_SECTOR = 250;

/** Points for starting a game at this sector, paid once that sector is cleared. */
export function getStartBonus(sector) {
  return START_BONUS_PER_SECTOR * (sector - 1);
}

/** How hard ordinary holes pull at their center, in original pixels a tick per
 * tick (a ball's thrust is 1.2): gentle at sector 7, full from sector 21.
 */
export function getHoleGravity(sector) {
  const ramp = Math.min(1, Math.max(0, (Math.trunc(sector) - 7) / 14));
  return 0.3 + 0.3 * ramp;
}

/** How many times rarer heavy balls are than in the original: 2.5 when they
 * first appear at sector 14, easing to the original's rate by sector 30, so
 * their arrival is not a sudden jump in difficulty.
 */
export function getHeavyRarity(sector) {
  return 1 + 1.5 * Math.min(1, Math.max(0, (30 - Math.trunc(sector)) / 16));
}

/** What a sector holds. More pilots meet more balls, arriving faster, at the
 * original's rates for a crew.
 */
export function getSectorPlan(sector, crew = 1) {
  const level = Math.min(FINAL_SECTOR - 1, Math.max(0, Math.trunc(sector) - 1));
  // From sector 32, a ball touched by a ship may spit a tether at it: one
  // chance in this many for each tick of contact.
  const spitOdds = level > 30 ? 40 - Math.floor(level / 3) : 0;
  if (level === FINAL_SECTOR - 1) {
    // The Applepolisher waits in the middle of nine balls. Balls keep coming
    // with no grace period, and heavy balls now and then.
    return {
      finale: true, initialSmall: 9, initialHeavy: 0, graceTicks: 0, graceSeconds: 0, spitOdds, gravity: 0,
      reinforcements: [
        { type: "ball_small", limit: 15, roll: 40 },
        { type: "ball_large", limit: 3, roll: 3000 },
      ],
    };
  }
  // Starting objects, ships included.
  const total = Math.min(30, Math.floor(3 + Math.sqrt(level) * Math.floor((crew + 1) / 2) + 2 * crew));
  // The original sent a crew heavy balls two sectors early; here their briefing
  // always comes first.
  const heavyThreshold = 12;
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
    // Ordinary holes never leave. The original allowed 4 × (level − 5) of them,
    // far too many now that they pull.
    type: "hole", limit: Math.min(4 * (level - 5), 4 + Math.floor(level / 20)), roll: 412 + Math.floor(512 / level),
  });
  if (level > heavyThreshold) reinforcements.push({
    type: "ball_large", limit: 4 * (level - heavyThreshold),
    roll: Math.round(((crew === 1 ? 700 : 500) + Math.floor((110 - level) / 3) + Math.floor(2024 / level)) * getHeavyRarity(sector)),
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
    gravity: getHoleGravity(sector),
    reinforcements,
  };
}
