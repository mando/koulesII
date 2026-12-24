/** The arena is Koules 1.4's 640-wide field scaled up 1.5×. Object sizes,
 * speeds and bump strength all scale by the same factor, so the field keeps
 * the original's density: Koules crowd each other and walls are close.
 */
export const WORLD_SCALE = 1.5;
const ORIGINAL = { width: 960, height: 720 };

/** The current arena size. Only resizeWorld() changes it, between sectors. */
export const WORLD = { ...ORIGINAL };

// Sides are whole grid cells, so the background's lines meet the walls.
export const GRID_SPACING = 48;
// On a small screen the arena gives up some area, down to this share of the
// original's, to draw each arena unit at least this many pixels wide.
const TARGET_SCALE = 0.6;
const MIN_AREA = 0.7;
const MIN_ASPECT = 0.6;
const MAX_ASPECT = 16 / 9;

/** The arena that fills a space of CSS pixels, for touch screens. Objects never
 * change size, so a better-fitting arena is what makes them larger on screen.
 */
export function fitWorld({ width, height }) {
  if (!(width > 0 && height > 0)) return { ...ORIGINAL };
  const aspect = Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, width / height));
  const fullArea = ORIGINAL.width * ORIGINAL.height;
  const shownWidth = Math.min(width, height * aspect);
  const targetArea = shownWidth * shownWidth / aspect / TARGET_SCALE ** 2;
  const area = Math.min(fullArea, Math.max(fullArea * MIN_AREA, targetArea));
  const snap = (length) => Math.round(length / GRID_SPACING) * GRID_SPACING;
  return { width: snap(Math.sqrt(area * aspect)), height: snap(Math.sqrt(area / aspect)) };
}

/** Whether something from another player is a size fitWorld() could give. */
export function isArena(size) {
  const fits = (length) => Number.isInteger(length) && length % GRID_SPACING === 0 && length >= 480 && length <= 1200;
  return fits(size?.width) && fits(size?.height);
}

/** Changes the arena; returns whether it is a new size. */
export function resizeWorld({ width, height }) {
  if (WORLD.width === width && WORLD.height === height) return false;
  Object.assign(WORLD, { width, height });
  return true;
}
