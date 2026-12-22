/** Koules hunt the living ship, as in the original update_forces(). Letter
 * balls hunt the same way, which is what brings each pickup to the pilot.
 * A shielded ship (one that has not thrust since arriving) is ignored.
 */
export function selectKouleTarget(ship) {
  return ship?.live && ship.shield <= 0 ? ship : null;
}

export function getKouleSteering(koule, target) {
  const distance = target ? Math.hypot(target.x - koule.x, target.y - koule.y) : 0;
  return {
    x: distance > 0 ? (target.x - koule.x) / distance : 0,
    y: distance > 0 ? (target.y - koule.y) / distance : 0,
  };
}
