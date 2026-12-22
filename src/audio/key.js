import { chordTones, pentatonic } from "./music.js";
import { midiFrequency } from "./synth.js";

// Helpers for effects that follow the music. `music` is the music player: its
// harmony() is the chord playing now (or the soundtrack's home key when no
// music plays), nextBeat(t) the next sixteenth on its grid, and tempo() the
// length of a sixteenth, or null when nothing plays.

export const hz = midiFrequency;
export const clamp01 = (value) => Math.min(1, Math.max(0, value ?? 0.5));

// Heavier objects sound lower, lunatics higher: semitones from a small Koule.
const WEIGHT = { ball_small: 0, ball_large: -8, lunatic: 8, inspector: -4, apple: -14, rocket: 0, magnet: -6, hole: -6 };
export const weight = (type) => WEIGHT[type] ?? 0;

/** The chord's tones, lowest first, from `low` up. */
export const chordNotes = (music, low, count) => chordTones(music.harmony(), low, count);
/** A five-note scale that fits the chord, from `low` up. */
export const scaleNotes = (music, low, count) => pentatonic(music.harmony(), low, count);
/** The chord tone at or above `midi`. */
export const near = (music, midi) => chordNotes(music, midi, 1)[0];
/** The chord tone just below `midi`. */
export const below = (music, midi) => chordNotes(music, midi - 12, 6).filter((tone) => tone < midi).pop();
/** The chord's root, at or above `low`. */
export const rootNote = (music, low) => {
  const { root } = music.harmony();
  return low + ((root - low) % 12 + 12) % 12;
};
/** The chord in root position from its root at or above `low`, sevenths included. */
export const voicing = (music, low) => {
  const root = rootNote(music, low);
  return music.harmony().intervals.map((interval) => root + interval);
};
/** A chord tone from `low` up, chosen by how hard something hit: harder hits play higher. */
export const noteFor = (music, low, strength, count = 5) => {
  const tones = chordNotes(music, low, count);
  return tones[Math.min(tones.length - 1, Math.floor(clamp01(strength) * tones.length))];
};
/**
 * Each letter's figure in the current chord, from `low` up: A climbs, M sits
 * an octave down, T falls, G runs up twice as far, and S leaps.
 */
export function letterFigure(music, letter, low) {
  const tones = chordNotes(music, low, 8);
  if (letter === "M") return chordNotes(music, low - 12, 3);
  if (letter === "T") return tones.slice(0, 4).reverse();
  if (letter === "G") return tones.slice(0, 6);
  if (letter === "S") return [tones[0], tones[2], tones[4]];
  return tones.slice(0, 4);
}
/** When an effect on the beat should start: the next sixteenth, or at once with no music. */
export const onBeat = (music, t) => music.nextBeat(t);
/** A length in sixteenths of the playing song, or `fallback` seconds with no music. */
export const steps = (music, count, fallback) => {
  const step = music.tempo?.();
  return step ? step * count : fallback;
};
