/** Koules hunt the nearest living ship, as in the original update_forces().
 * Letter balls hunt the same way, which is what brings each pickup to a pilot.
 * A shielded ship (one that has not thrust since arriving) is ignored.
 */
export function selectKouleTarget(koule, ships) {
  let best = null;
  let bestDistance = Infinity;
  for (const ship of ships) {
    if (!ship?.live || ship.shield > 0) continue;
    const distance = Math.hypot(ship.x - koule.x, ship.y - koule.y);
    if (distance < bestDistance) { best = ship; bestDistance = distance; }
  }
  return best;
}

export function getKouleSteering(koule, target) {
  const distance = target ? Math.hypot(target.x - koule.x, target.y - koule.y) : 0;
  return {
    x: distance > 0 ? (target.x - koule.x) / distance : 0,
    y: distance > 0 ? (target.y - koule.y) / distance : 0,
  };
}
