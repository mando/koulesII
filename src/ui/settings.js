import { DEFAULT_SOUNDTRACK, hasSoundtrack } from "../audio/styles/index.js";

// Remembered player settings, kept in the browser's local storage.
export const SETTINGS_KEY = "koulesII.settings";

/** Reads saved settings, keeping only values of the right kind. */
export function readSettings(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? "null");
  } catch {
    // Unreadable storage or a damaged save keeps the defaults.
  }
  return {
    sound: typeof saved?.sound === "boolean" ? saved.sound : true,
    music: typeof saved?.music === "boolean" ? saved.music : true,
    soundtrack: hasSoundtrack(saved?.soundtrack) ? saved.soundtrack : DEFAULT_SOUNDTRACK,
  };
}

/** Saves settings; returns false when the browser refuses. */
export function writeSettings(storage, settings) {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
