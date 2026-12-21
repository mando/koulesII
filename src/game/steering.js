const TARGET_DISTANCE_BIAS = 50;
const OPPONENT_PRIORITY = 1.2;
const TARGET_SWITCH_RATIO = 1.2;

export function selectKouleTarget(koule, balls, rockets) {
  let best = null;
  let bestScore = 0;
  let current = null;
  let currentScore = 0;
  for (const candidate of [...rockets, ...balls]) {
    if (!candidate.live || candidate === koule) continue;
    const isPlayer = candidate.type === "rocket";
    if (!isPlayer && Boolean(candidate.upgrade) === Boolean(koule.upgrade)) continue;
    const priority = isPlayer ? 1 : OPPONENT_PRIORITY;
    const score = priority / (Math.hypot(candidate.x - koule.x, candidate.y - koule.y) + TARGET_DISTANCE_BIAS);
    if (score > bestScore) { best = candidate; bestScore = score; }
    if (candidate.id === koule.targetId) { current = candidate; currentScore = score; }
  }
  const target = current && bestScore <= currentScore * TARGET_SWITCH_RATIO ? current : best;
  koule.targetId = target?.id ?? null;
  return target;
}

export function getKouleSteering(koule, target) {
  const distance = target ? Math.hypot(target.x - koule.x, target.y - koule.y) : 0;
  return {
    x: distance > 0 ? (target.x - koule.x) / distance : 0,
    y: distance > 0 ? (target.y - koule.y) / distance : 0,
  };
}
