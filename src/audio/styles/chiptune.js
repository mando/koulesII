import { arpeggio, noise, noiseLoop, tone } from "../synth.js";
import { ARPS, BASS, JINGLES } from "../music.js";
import { below, chordNotes, clamp01, hz, letterFigure, near, noteFor, onBeat, rootNote, weight } from "../key.js";

// Chiptune: four chip channels (a pulse lead, a thin pulse arpeggio, a
// triangle bass, and shift-register noise drums) with punchy arcade effects.
// Every effect plays in the music's key; letter and ship jingles land on its beat.

const DRUMS = {
  beat: "k . h . s . h . k . k h s . h .",
  drive: "kh h h h sh h h h kh h kh h sh h o h",
  boss: "kh h kh h sh h kh h kh h kh h sh h sh o",
  fill: "k . h . s . h . k . s s s s s s",
};

const FLIGHT_LAYERS = (lead, { bass = BASS.eighths, arp = ARPS.rise } = {}) => [
  { voice: "bass", pattern: BASS.quarters, to: 0 },
  { voice: "bass", pattern: bass, from: 1, to: 2 },
  { voice: "bass", pattern: BASS.octaves, from: 3 },
  { voice: "arp", pattern: arp, to: 2 },
  { voice: "arp", pattern: arp, from: 3, transpose: 12 },
  { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, from: 1, to: 2 },
  { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 3 },
  { voice: "lead", melody: lead, opts: { duty: 0.25 }, from: 2 },
];

export default {
  id: "chiptune",
  name: "Chiptune",
  blurb: "8-bit chip music and punchy arcade effects",
  key: { root: 9, intervals: [0, 3, 7] },
  instruments: {
    bass: (ctx, out, { t, dur, freq }) =>
      tone(ctx, out, { t, dur: dur * 0.85, freq, wave: "triangle", gain: 0.32, shape: "hold", sustain: 0.85, release: 0.015 }),
    arp: (ctx, out, { t, dur, stepSeconds, freq }) =>
      tone(ctx, out, { t, dur: Math.min(dur, stepSeconds) * 0.9, freq, wave: "pulse", duty: 0.125, gain: 0.05 }),
    lead: (ctx, out, { t, dur, steps, freq, opts }) =>
      tone(ctx, out, { t, dur: dur * 0.92, freq, wave: "pulse", duty: opts.duty ?? 0.5, gain: 0.1, shape: "hold", sustain: 0.7,
        release: 0.03, vibrato: steps >= 6 ? 18 : 0, vibratoRate: 5.5, vibratoDelay: Math.min(0.18, dur * 0.4) }),
  },
  drums: {
    k(ctx, out, t) {
      tone(ctx, out, { t, dur: 0.13, freq: 160, to: 42, wave: "triangle", gain: 0.55 });
      noise(ctx, out, { t, dur: 0.015, gain: 0.08, filter: "highpass", freq: 3000 });
    },
    s(ctx, out, t) {
      noise(ctx, out, { t, dur: 0.14, gain: 0.2, rate: 0.45, filter: "bandpass", freq: 2200, q: 0.7 });
      tone(ctx, out, { t, dur: 0.05, freq: 210, to: 140, wave: "triangle", gain: 0.25 });
    },
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.03, gain: 0.06, filter: "highpass", freq: 7000 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.16, gain: 0.055, filter: "highpass", freq: 6500 }),
  },
  songs: {
    // Menus, briefings, and the crawls: slow and wistful.
    title: {
      bpm: 92,
      chords: ["Am", "F", "C", "G", "Am", "F", "Dm", "E"],
      parts: [
        { voice: "arp", pattern: ARPS.wave },
        { voice: "bass", pattern: BASS.half },
        { voice: "lead", melody:
          "E5:8 A5:4 B5:4 | C6:8 A5:4 F5:4 | G5:8 E5:4 C5:4 | D5:12 r:4 | " +
          "E5:4 A5:4 C6:4 E6:4 | F6:8 E6:4 C6:4 | D6:6 C6:2 A5:4 F5:4 | G#5:4 B5:4 E5:8" },
      ],
    },
    // Sectors 1–10, 31–40, …: heroic, in E minor.
    "flight-a": {
      bpm: 140,
      chords: ["Em", "C", "G", "D", "Em", "C", "D", "B"],
      parts: FLIGHT_LAYERS(
        "B4:2 E5:2 G5:2 B5:4 A5:2 G5:2 F#5:2 | E5:4 G5:2 E5:2 C5:6 r:2 | D5:2 G5:2 B5:2 D6:4 C6:2 B5:2 A5:2 | A5:6 F#5:2 D5:6 r:2 | " +
        "B4:2 E5:2 G5:2 B5:4 C6:2 B5:2 G5:2 | E6:4 D6:2 C6:2 G5:4 E5:4 | F#5:2 A5:2 D6:2 C6:2 B5:2 A5:2 F#5:2 D5:2 | D#5:4 F#5:4 B5:6 r:2"),
    },
    // Sectors 11–20, …: a galloping D minor.
    "flight-b": {
      bpm: 144,
      chords: ["Dm", "Bb", "C", "A", "Dm", "Bb", "Gm", "A"],
      parts: FLIGHT_LAYERS(
        "A4:2 D5:2 F5:2 A5:2 G5:2 F5:2 E5:2 F5:2 | D5:6 F5:2 Bb5:4 A5:2 G5:2 | G5:2 E5:2 C5:2 E5:2 G5:4 C6:4 | C#6:4 A5:4 E5:4 C#5:4 | " +
        "D6:4 C6:2 A5:2 F5:4 A5:2 C6:2 | D6:2 C6:2 Bb5:2 A5:2 Bb5:4 F5:4 | G5:2 Bb5:2 D6:2 Bb5:2 G5:2 D5:2 Bb4:2 G4:2 | A4:2 C#5:2 E5:2 A5:2 C#6:6 r:2",
        { bass: BASS.gallop, arp: ARPS.wave }),
    },
    // Sectors 21–30, …: a descending A minor.
    "flight-c": {
      bpm: 136,
      chords: ["Am", "G", "F", "E", "Am", "G", "F", "E"],
      parts: FLIGHT_LAYERS(
        "E5:4 A5:4 C6:2 B5:2 A5:4 | B5:2 G5:2 D5:2 G5:2 B5:4 D6:4 | C6:6 A5:2 F5:4 A5:4 | G#5:4 B5:4 E6:6 r:2 | " +
        "A5:2 C6:2 E6:2 C6:2 A5:2 E5:2 C5:2 E5:2 | D5:2 G5:2 B5:2 D6:2 B5:4 G5:4 | A5:2 C6:2 F6:4 E6:2 D6:2 C6:4 | B5:4 G#5:4 E5:4 r:4",
        { arp: ARPS.sparse }),
    },
    // Sector 100: the Applepolisher.
    finale: {
      bpm: 152,
      chords: ["Cm", "Cm", "Ab", "G", "Cm", "Cm", "Db", "G"],
      parts: [
        { voice: "bass", pattern: BASS.eighths, to: 2 },
        { voice: "bass", pattern: BASS.octaves, from: 3 },
        { voice: "arp", pattern: ARPS.rise },
        { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, to: 1 },
        { voice: "drums", pattern: DRUMS.boss, fill: DRUMS.fill, from: 2 },
        { voice: "lead", from: 2, melody:
          "C5:2 C5:2 Eb5:2 C5:2 G5:4 F#5:2 G5:2 | Ab5:4 G5:2 Eb5:2 C5:8 | Eb5:2 Ab5:2 C6:2 Ab5:2 Eb6:4 C6:4 | B5:4 D6:4 G5:4 B4:4 | " +
          "C6:2 Bb5:2 G5:2 Eb5:2 C5:2 Eb5:2 G5:2 Bb5:2 | C6:4 Eb6:4 D6:2 C6:2 G5:4 | Db6:4 F5:4 Ab5:4 Db6:4 | D6:2 C6:2 B5:2 G5:2 F5:2 D5:2 B4:4" },
      ],
    },
    ...JINGLES,
  },
  engine: { level: 0.028, create: (ctx, out) => noiseLoop(ctx, out, { mode: "long", rate: 0.07, freq: 700 }) },
  sounds: {
    // The ship bumping anything: a snappy downward blip from a chord tone,
    // higher and louder for harder hits, lower for heavier things.
    bump: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const level = 0.35 + 0.65 * clamp01(strength);
        if (other === "inspector") {
          // Inspectors throw the ship back: a rubbery boing up two octaves.
          const low = rootNote(music, 53);
          return tone(ctx, out, { t, dur: 0.16, freq: hz(low), to: hz(low + 24), slide: 0.05, wave: "pulse", duty: 0.25, gain: 0.24 * level,
            vibrato: 40, vibratoRate: 22 });
        }
        const midi = noteFor(music, 69 + weight(other), strength, 4);
        noise(ctx, out, { t, dur: 0.025, gain: 0.1 * level, rate: 0.7, filter: "highpass", freq: 2500 });
        return tone(ctx, out, { t, dur: 0.075, freq: hz(midi), to: hz(midi - 24), wave: "pulse", duty: 0.25, gain: 0.26 * level });
      },
    },
    // Koules knocking into each other: quieter and higher, so ship hits stand out.
    knock: {
      cooldown: 0.07, voices: 2,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const midi = near(music, 84 + weight(other));
        return tone(ctx, out, { t, dur: 0.035, freq: hz(midi), to: hz(midi - 12), wave: "pulse", duty: 0.125,
          gain: 0.05 + 0.08 * clamp01(strength) });
      },
    },
    // A Koule destroyed at a wall: crunchy noise over a zap falling from a chord tone.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const heavy = weight(type) <= -4;
        const dur = heavy ? 0.34 : 0.2;
        const top = near(music, 81 + weight(type));
        noise(ctx, out, { t, dur, gain: heavy ? 0.36 : 0.28, rate: heavy ? 0.16 : 0.32, rateTo: 0.05, mode: type === "inspector" ? "short" : "long" });
        return tone(ctx, out, { t, dur: dur * 0.8, freq: hz(top), to: hz(top - 48), wave: "pulse", duty: 0.5, gain: 0.2 });
      },
    },
    // A Koule surviving the wall as a letter ball: a light hit now, and its
    // letter's call on the next beat.
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { letter = "A" }, music) {
        const hit = near(music, 78);
        tone(ctx, out, { t, dur: 0.07, freq: hz(hit), to: hz(hit - 24), wave: "pulse", duty: 0.5, gain: 0.13 });
        noise(ctx, out, { t, dur: 0.05, gain: 0.09, rate: 0.4 });
        return arpeggio(ctx, out, { t: onBeat(music, t + 0.05), notes: letterFigure(music, letter, 79).slice(0, 3), step: 0.06,
          dur: 0.07, wave: "pulse", duty: 0.25, gain: 0.13 });
      },
    },
    // Collecting a letter: a different jingle for each, on the beat and in key.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const at = onBeat(music, t);
        if (letter === "A") {
          return arpeggio(ctx, out, { t: at, notes: chordNotes(music, 72, 5), step: 0.04, dur: 0.06, wave: "pulse", duty: 0.25, gain: 0.2 });
        }
        if (letter === "M") {
          tone(ctx, out, { t: at, dur: 0.12, freq: hz(rootNote(music, 44)), to: 50, wave: "triangle", gain: 0.45 });
          return arpeggio(ctx, out, { t: at, notes: chordNotes(music, 55, 3), step: 0.08, dur: 0.1, wave: "pulse", duty: 0.5, gain: 0.15 });
        }
        if (letter === "G") {
          arpeggio(ctx, out, { t: at + 0.12, notes: chordNotes(music, 84, 6), step: 0.035, dur: 0.05, wave: "pulse", duty: 0.125, gain: 0.07 });
          return arpeggio(ctx, out, { t: at, notes: chordNotes(music, 72, 7), step: 0.035, dur: 0.06, wave: "pulse", duty: 0.125, gain: 0.2 });
        }
        if (letter === "S") {
          const low = near(music, 64);
          return tone(ctx, out, { t: at, dur: 0.32, freq: hz(low), to: hz(low + 24), slide: 0.24, wave: "pulse", duty: 0.25, gain: 0.15,
            shape: "hold", vibrato: 50, vibratoRate: 9, vibratoDelay: 0.18 });
        }
        // T: a fall down the chord over a sagging hum.
        const root = rootNote(music, 40);
        tone(ctx, out, { t: at, dur: 0.36, freq: hz(root), to: hz(root - 5), wave: "pulse", duty: 0.125, gain: 0.08, shape: "hold" });
        return arpeggio(ctx, out, { t: at, notes: letterFigure(music, "T", 72), step: 0.08, dur: 0.09, wave: "pulse", duty: 0.125, gain: 0.15 });
      },
    },
    // A thief toolkit stealing a heavy ball's weight: a whoop now, and a
    // ka-ching on the beat.
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const low = rootNote(music, 53);
        tone(ctx, out, { t, dur: 0.18, freq: hz(low), to: hz(low + 31), wave: "pulse", duty: 0.25, gain: 0.14 });
        return arpeggio(ctx, out, { t: onBeat(music, t + 0.17), notes: chordNotes(music, 93, 2), step: 0.06, dur: 0.12, wave: "pulse",
          duty: 0.5, gain: 0.12 });
      },
    },
    // A black hole swallowing something: a wobbling slide down the drain to a thump on the root.
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const top = near(music, 78 + weight(type));
        tone(ctx, out, { t: t + 0.38, dur: 0.12, freq: hz(rootNote(music, 43)), to: 38, wave: "triangle", gain: 0.4 });
        return tone(ctx, out, { t, dur: 0.46, freq: hz(top), to: hz(top - 48), wave: "pulse", duty: 0.5, gain: 0.17,
          shape: "hold", sustain: 0.5, vibrato: 90, vibratoRate: 24 });
      },
    },
    // A magnetic hole collapsing after its meal: a rising suck up three octaves of the root, then a pop.
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 42);
        tone(ctx, out, { t, dur: 0.22, freq: hz(root), to: hz(root + 36), wave: "pulse", duty: 0.125, gain: 0.13, shape: "hold", sustain: 1 });
        noise(ctx, out, { t: t + 0.22, dur: 0.25, gain: 0.3, rate: 0.25, rateTo: 0.06 });
        return tone(ctx, out, { t: t + 0.22, dur: 0.18, freq: hz(rootNote(music, 46)), to: 40, wave: "triangle", gain: 0.45 });
      },
    },
    // The ship destroyed: a gritty roar, a tone diving from a chord tone, and a thump on the root.
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 1.0, gain: 0.42, rate: 0.3, rateTo: 0.035, filter: "lowpass", freq: 7000, freqTo: 180 });
        tone(ctx, out, { t, dur: 0.18, freq: hz(rootNote(music, 47)), to: 38, wave: "triangle", gain: 0.38 });
        return tone(ctx, out, { t, dur: 0.7, freq: hz(near(music, 70)), to: 28, wave: "pulse", duty: 0.5, gain: 0.18 });
      },
    },
    // The Applepolisher destroyed: a chain of blasts, each on a chord tone, and a long rumble.
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        let end = noise(ctx, out, { t, dur: 2.6, gain: 0.38, rate: 0.22, rateTo: 0.02, filter: "lowpass", freq: 6000, freqTo: 90 });
        const [low, mid, high] = chordNotes(music, 66, 3);
        for (const [delay, midi] of [[0, mid], [0.28, low], [0.6, high], [1.0, below(music, low)]]) {
          tone(ctx, out, { t: t + delay, dur: 0.22, freq: hz(midi - 24), to: 35, wave: "triangle", gain: 0.42 });
          end = Math.max(end, tone(ctx, out, { t: t + delay, dur: 0.6, freq: hz(midi), to: 30, wave: "pulse", duty: 0.5, gain: 0.16 }));
        }
        return end;
      },
    },
    // An arrival ring appearing: a quiet alert in the chord; holes clash with it.
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        if (type === "hole" || type === "magnet") {
          const root = rootNote(music, 43);
          return arpeggio(ctx, out, { t, notes: [root, root + 6], step: 0.11, dur: 0.14, wave: "triangle", gain: 0.3 });
        }
        const tones = chordNotes(music, 69 + weight(type), 3);
        return arpeggio(ctx, out, { t, notes: [tones[0], tones[2]], step: 0.06, dur: 0.05, wave: "pulse", duty: 0.125, gain: 0.12 });
      },
    },
    // The replacement ship's ring appearing: a friendly call up the chord, on the beat.
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => arpeggio(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 72, 4), step: 0.07, dur: 0.09,
        wave: "triangle", gain: 0.35 }),
    },
    // An enemy materializing: a pop with a zap up two octaves.
    arrive: {
      cooldown: 0.06, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const low = near(music, 60 + weight(type));
        noise(ctx, out, { t, dur: 0.06, gain: 0.12, rate: 0.6, filter: "bandpass", freq: 3000 });
        return tone(ctx, out, { t, dur: 0.08, freq: hz(low), to: hz(low + 24), wave: "pulse", duty: 0.25, gain: 0.1 });
      },
    },
    // The replacement ship landing: a bright shimmering chord on the beat.
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play(ctx, out, t, data, music) {
        const at = onBeat(music, t);
        const root = rootNote(music, 72);
        let end = at;
        for (const midi of [root, near(music, root + 6), root + 12]) {
          end = Math.max(end, tone(ctx, out, { t: at, dur: 0.35, freq: hz(midi), wave: "pulse", duty: 0.125,
            gain: 0.07, shape: "hold", sustain: 0.4, release: 0.1, vibrato: 25, vibratoRate: 12 }));
        }
        return end;
      },
    },
    // A ball spitting a tether at the ship: a springy twang down an octave.
    tether: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const top = near(music, 67);
        return tone(ctx, out, { t, dur: 0.28, freq: hz(top), to: hz(top - 12), wave: "pulse", duty: 0.25, gain: 0.16,
          shape: "hold", sustain: 0.3, vibrato: 70, vibratoRate: 18 });
      },
    },
    // The shield dropping on the first thrust.
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.07, freq: 1500, to: 600, wave: "pulse", duty: 0.125, gain: 0.08 }),
    },
    // Menu buttons.
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.03, freq: 1760, wave: "pulse", duty: 0.125, gain: 0.06 }),
    },
  },
};
