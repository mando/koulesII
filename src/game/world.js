/** The arena is Koules 1.4's 640-wide field scaled up 1.5×. Object sizes,
 * speeds and bump strength all scale by the same factor, so the field keeps
 * the original's density: Koules crowd each other and walls are close.
 */
export const WORLD = { width: 960, height: 720 };
export const WORLD_SCALE = WORLD.width / 640;
