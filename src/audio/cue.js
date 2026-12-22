import { FINAL_SECTOR } from "../game/progression.js";

// Chooses the music for the moment. Flight themes rotate every ten sectors and
// grow more intense as the sector does:
//   0  calm: no reinforcements yet, and a modest crowd.
//   1  reinforcements are arriving: drums come in.
//   2  a big crowd (8+), a lunatic, inspector, magnetic hole, or tether, or the
//      last two Koules: the lead joins.
//   3  the last ship: double-time drive.
export const FLIGHT_SONGS = ["flight-a", "flight-b", "flight-c"];
const BUSY_CROWD = 8;
const CLOSING_IN = 2;

export function flightSong(level) {
  if (level >= FINAL_SECTOR) return "finale";
  return FLIGHT_SONGS[Math.floor((level - 1) / 10) % FLIGHT_SONGS.length];
}

export function musicCue({ storyActive, gameState, level, reinforcementsActive, liveEnemies, hazards, ships }) {
  if (storyActive || gameState === "menu") return { song: "title", intensity: 0, muffled: false };
  if (gameState !== "running" && gameState !== "paused") {
    // Result screens stay quiet after their jingle.
    return { song: null, intensity: 0, muffled: false };
  }
  const song = flightSong(level);
  let intensity = reinforcementsActive ? 1 : 0;
  if (hazards || liveEnemies >= BUSY_CROWD || (liveEnemies > 0 && liveEnemies <= CLOSING_IN)) intensity = 2;
  if (ships === 1) intensity = 3;
  if (song === "finale") intensity = Math.max(intensity, 2);
  return { song, intensity, muffled: gameState === "paused" };
}

/**
 * Moves the playing intensity toward the target at a bar line: up at once, but
 * down one layer at a time after two quieter bars, so the music never flickers.
 */
export function nextIntensity(current, target, quietBars) {
  if (target >= current) return { intensity: target, quietBars: 0 };
  if (quietBars + 1 < 2) return { intensity: current, quietBars: quietBars + 1 };
  return { intensity: current - 1, quietBars: 0 };
}
