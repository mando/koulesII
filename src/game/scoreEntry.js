import { DIFFICULTIES } from "./GameEngine.js";
import { FINAL_SECTOR } from "./progression.js";

// The rules for a high score entry, shared by the game and the score server.
export const MAX_NAME = 12;
export const MAX_SCORE = 10_000_000;
// Each mode has its own boards. Co-op will add one here, with up to five names.
export const CREW_SIZE = { solo: 1 };

/** Tidies a typed name: no invisible characters or stacked accents, and at most 12 characters. */
export function cleanName(name) {
  if (typeof name !== "string") return "";
  const visible = name.normalize("NFKC").replace(/\s+/gu, " ").replace(/\p{C}/gu, "").replace(/(\p{M}{2})\p{M}+/gu, "$1");
  return [...visible.trim()].slice(0, MAX_NAME).join("").trim();
}

const isCount = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;

export const isBoard = ({ mode, difficulty }) => Object.hasOwn(CREW_SIZE, mode ?? "") && Object.hasOwn(DIFFICULTIES, difficulty ?? "");

/** Returns the entry with clean names and nothing extra, or null if it is not a valid one. */
export function readEntry(entry) {
  if (!entry || typeof entry !== "object" || !isBoard(entry)) return null;
  const { mode, difficulty, names, score, sector } = entry;
  if (!Array.isArray(names) || names.length < 1 || names.length > CREW_SIZE[mode]) return null;
  const clean = names.map(cleanName);
  if (clean.includes("") || !isCount(score, MAX_SCORE) || !isCount(sector, FINAL_SECTOR)) return null;
  return { mode, difficulty, names: clean, score, sector };
}
