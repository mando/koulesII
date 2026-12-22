import { FINAL_SECTOR } from "./progression.js";

// Koules 1.4 saved the furthest level reached and the last level started
// (~/.koules-levels), and its menu could start any level up to the furthest.
// This edition keeps the same two numbers in the browser's local storage.
export const PROGRESS_KEY = "koulesII.progress";

const isSector = (value) => Number.isInteger(value) && value >= 1 && value <= FINAL_SECTOR;

/** Reads saved progress, falling back to sector 1 when the save is missing or damaged. */
export function readProgress(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage?.getItem(PROGRESS_KEY) ?? "null");
  } catch {
    // Unreadable storage or a damaged save starts over, as the original did.
  }
  const maxSector = isSector(saved?.maxSector) ? saved.maxSector : 1;
  // Like the original, a last sector beyond the furthest one is not trusted.
  const lastSector = isSector(saved?.lastSector) && saved.lastSector <= maxSector ? saved.lastSector : 1;
  return { maxSector, lastSector };
}

/** Records that a sector was reached: it becomes the default start, and may extend the furthest. */
export function recordSector(progress, sector) {
  if (!isSector(sector)) return progress;
  return { maxSector: Math.max(progress.maxSector, sector), lastSector: sector };
}

/** Saves progress; returns false when the browser refuses (private mode, full or blocked storage). */
export function writeProgress(storage, progress) {
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
