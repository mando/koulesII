// Songs are plain data: chords per bar, chord-relative patterns for the
// accompaniment, and hand-written melodies. Each soundtrack supplies the
// instruments that play them. Parts can be limited to an intensity range
// (0–3), so flight themes grow layers as a sector gets more dangerous.

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITIES = {
  "": [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11],
  dim: [0, 3, 6], sus2: [0, 2, 7], sus4: [0, 5, 7], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], 5: [0, 7, 12],
};
export const STEPS_PER_BAR = 16;

/** "C#4" → MIDI 61. */
export function noteNumber(name) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`Unknown note "${name}"`);
  const accidental = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
  return 12 * (Number(match[3]) + 1) + NOTE_INDEX[match[1]] + accidental;
}

export function parseChord(name) {
  const match = /^([A-G])([#b]?)(maj7|madd9|add9|m7|m|7|dim|sus2|sus4|5)?$/.exec(name);
  if (!match) throw new Error(`Unknown chord "${name}"`);
  const accidental = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
  return { root: (NOTE_INDEX[match[1]] + accidental + 12) % 12, intervals: QUALITIES[match[3] ?? ""] };
}

/** Melodies list notes (or r for a rest) with lengths in sixteenths: "E5:4 r:2". Bar lines are for reading only. */
export function parseMelody(text) {
  const notes = [];
  let step = 0;
  for (const token of text.split(/\s+/).filter((part) => part && part !== "|")) {
    const match = /^(r|[A-G][#b]?-?\d):(\d+)$/.exec(token);
    if (!match || Number(match[2]) < 1) throw new Error(`Bad melody token "${token}"`);
    if (match[1] !== "r") notes.push({ step, midi: noteNumber(match[1]), steps: Number(match[2]) });
    step += Number(match[2]);
  }
  return { notes, length: step };
}

/**
 * The chord's tones, lowest first, from `low` upward. Effects use this to
 * play in tune with whatever chord the music is on.
 */
export function chordTones(harmony, low, count) {
  const classes = new Set(harmony.intervals.map((interval) => (harmony.root + interval) % 12));
  const tones = [];
  for (let midi = low; tones.length < count && midi < low + 60; midi++) {
    if (classes.has(midi % 12)) tones.push(midi);
  }
  return tones;
}

/**
 * A five-note scale that fits the chord (minor or major pentatonic from its
 * root), lowest first from `low`. Any of its notes sounds right over the chord.
 */
export function pentatonic(harmony, low, count) {
  const steps = harmony.intervals.includes(3) ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
  const classes = new Set(steps.map((step) => (harmony.root + step) % 12));
  const tones = [];
  for (let midi = low; tones.length < count && midi < low + 60; midi++) {
    if (classes.has(midi % 12)) tones.push(midi);
  }
  return tones;
}

function patternTokens(text) {
  const tokens = text.trim().split(/\s+/);
  if (tokens.length !== STEPS_PER_BAR) throw new Error(`Pattern needs ${STEPS_PER_BAR} steps: "${text}"`);
  return tokens;
}

// Pattern steps. Bass-style: R root, T third, F fifth, O octave. 1–6 climb
// the chord's tones; C plays the whole chord. "." holds, "-" rests.
// Drum steps are letters naming hits in the soundtrack's kit, together if combined.
function chordTone(chord, symbol) {
  if (symbol === "R") return 0;
  if (symbol === "O") return 12;
  if (symbol === "T") return chord.intervals[1];
  if (symbol === "F") return chord.intervals[2];
  const index = Number(symbol) - 1;
  if (!Number.isInteger(index) || index < 0 || index > 5) throw new Error(`Unknown pattern step "${symbol}"`);
  const { intervals } = chord;
  return intervals[index % intervals.length] + 12 * Math.floor(index / intervals.length);
}

// Default registers: the chord's root lands in the octave starting here.
const REGISTERS = { bass: 43, acid: 36, drone: 33, arp: 60, pad: 55, keys: 55, stab: 55, bell: 64, pulse: 57 };
const rootIn = (base, root) => base + (root - base % 12 + 12) % 12;

function compilePart(part, chords, length) {
  const steps = Array.from({ length }, () => []);
  const event = (step, data) => steps[step].push({ voice: part.voice, opts: part.opts ?? {}, ...data });
  if (part.melody) {
    const { notes, length: melodyLength } = parseMelody(part.melody);
    if (melodyLength !== length) throw new Error(`Melody is ${melodyLength} steps; the song is ${length}`);
    for (const note of notes) event(note.step, { midi: note.midi + (part.transpose ?? 0), steps: note.steps });
    return steps;
  }
  chords.forEach((name, bar) => {
    const last = bar === chords.length - 1;
    const text = Array.isArray(part.pattern) ? part.pattern[bar] : last && part.fill ? part.fill : part.pattern;
    const tokens = patternTokens(text);
    const chord = parseChord(name);
    const base = rootIn(part.base ?? REGISTERS[part.voice] ?? 60, chord.root) + (part.transpose ?? 0);
    tokens.forEach((token, index) => {
      const step = bar * STEPS_PER_BAR + index;
      if (token === "." || token === "-") return;
      if (part.voice === "drums") {
        if (!/^[a-z]+$/.test(token)) throw new Error(`Unknown drum "${token}"`);
        event(step, { hits: token });
        return;
      }
      let held = 1;
      while (index + held < STEPS_PER_BAR && tokens[index + held] === ".") held++;
      if (token === "C") event(step, { midis: chord.intervals.map((interval) => base + interval), midi: base, steps: held });
      else event(step, { midi: base + chordTone(chord, token), steps: held });
    });
  });
  return steps;
}

/** Turns a song's data into per-step note events. */
export function compileSong(id, song) {
  const length = song.chords.length * STEPS_PER_BAR;
  return {
    id, bpm: song.bpm, loop: song.loop !== false, length,
    stepSeconds: 60 / song.bpm / 4,
    chords: song.chords.map(parseChord),
    parts: song.parts.map((part) => ({ from: part.from ?? 0, to: part.to ?? 3, steps: compilePart(part, song.chords, length) })),
  };
}

/** The notes and drum hits that start on one step at the given intensity. */
export function stepEvents(song, step, intensity) {
  return song.parts.flatMap((part) => intensity >= part.from && intensity <= part.to ? part.steps[step] : []);
}

// Shared accompaniment patterns, one bar each.
export const BASS = {
  whole: "R . . . . . . . . . . . . . . .",
  half: "R . . . . . . - F . . . . . . -",
  quarters: "R . . - R . . - R . . - F . . -",
  eighths: "R . R . R . R . R . R . F . R .",
  gallop: "R . R R R . R R R . R R F . F F",
  octaves: "R . O . R . O . R . O . F . O .",
  sixteenths: "R R O R R R O R R R O R R R O R",
};
export const ARPS = {
  rise: "1 2 3 4 1 2 3 4 1 2 3 4 1 2 3 4",
  wave: "1 2 3 4 5 4 3 2 1 2 3 4 5 4 3 2",
  sparse: "1 - 3 - 4 - 3 - 1 - 3 - 4 - 3 -",
};
export const HOLD = "C . . . . . . . . . . . . . . .";

// Jingles play once, over everything else. Every soundtrack can play these
// with its own lead, arpeggio, bass, and drums (k kick, s snare, h hat, o open hat).
export const JINGLE_IDS = ["launch", "clear", "lost", "complete"];
export const JINGLES = {
  launch: {
    bpm: 160, loop: false,
    chords: ["E"],
    parts: [
      { voice: "lead", melody: "E5:2 G#5:2 B5:2 E6:6 r:4" },
      { voice: "bass", melody: "E3:2 r:2 E3:2 r:2 E2:6 r:2" },
      { voice: "drums", pattern: "k . . . k . . . k . s s s s s ." },
    ],
  },
  clear: {
    bpm: 150, loop: false,
    chords: ["C", "C"],
    parts: [
      { voice: "lead", melody: "G5:2 C6:2 E6:2 G6:4 E6:2 G6:4 | C7:10 r:6" },
      { voice: "arp", pattern: ARPS.wave, transpose: 12 },
      { voice: "bass", melody: "C3:4 G2:4 C3:2 C3:2 G2:4 | C3:8 r:8" },
      { voice: "drums", pattern: ["k . h . s . h . k . s s s s s s", "ko . . . . . . . . . . . . . . ."] },
    ],
  },
  lost: {
    bpm: 108, loop: false,
    chords: ["A", "A"],
    parts: [
      { voice: "lead", melody: "E5:4 D#5:4 D5:4 C#5:12 r:8" },
      { voice: "bass", melody: "A3:4 G#3:4 G3:4 F#3:12 r:8" },
    ],
  },
  complete: {
    bpm: 132, loop: false,
    chords: ["C", "F", "G", "C"],
    parts: [
      { voice: "lead", melody:
        "C5:2 E5:2 G5:2 C6:4 B5:2 C6:2 D6:2 | C6:2 A5:2 F5:2 A5:2 C6:4 F6:4 | D6:2 B5:2 G5:2 B5:2 D6:2 F6:2 E6:2 D6:2 | C6:2 G5:2 E5:2 G5:2 C6:8" },
      { voice: "arp", pattern: ARPS.rise },
      { voice: "bass", pattern: BASS.eighths },
      { voice: "drums", pattern: ["k . h . s . h . k . k h s . h .", "k . h . s . h . k . k h s . h .", "k . h . s . h . k . s s s s s s", "ko . . . . . . . . . . . . . . ."] },
    ],
  },
};
