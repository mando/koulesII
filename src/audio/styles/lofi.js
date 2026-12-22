import { chord, fm, noise, noiseLoop, tone } from "../synth.js";
import { below, chordNotes, clamp01, hz, letterFigure, near, noteFor, onBeat, rootNote, weight } from "../key.js";

// Lo-fi: lazy, swung beats, warm electric-piano chords, a round bass, and a
// soft flute-like lead, all on wobbly, dusty tape. Effects are muted and
// soft: wood-block taps, muffled thumps, and gentle chords in the music's
// key; letter and ship chords land on its swung beat.

// An electric piano: a sine carrier with a soft, decaying FM bark.
const keys = (ctx, out, { t, dur, freq, gain }) => fm(ctx, out, { t, dur, freq, ratio: 1, index: 1.2, indexTo: 0.15, gain, attack: 0.004 });
// A muted wood block.
const block = (ctx, out, { t, freq, gain }) => {
  noise(ctx, out, { t, dur: 0.015, gain: gain * 0.4, mode: "white", filter: "bandpass", freq: freq * 3, q: 3 });
  return tone(ctx, out, { t, dur: 0.14, freq, wave: "sine", gain, attack: 0.002 });
};

const DRUMS = {
  lazy: "k . . . . . . . . . k . . . . .",
  beat: "k . h . s . h . . k k . s . h c",
  busy: "kh . h h sh . h k . k kh . sh h h c",
  fill: "k . h . s . h . k . s . s . s s",
};
const KEYS = "C . . . . . . . . . . . C . . .";
const KEYS_PUSH = "C . . . . . C . . . . . C . . .";
const BASS = {
  lazy: "R . . . . . . . . . F . . . . .",
  walk: "R . . . . . R . F . . . O . F .",
};

function flight(lead) {
  return [
    { voice: "keys", pattern: KEYS, to: 2 },
    { voice: "keys", pattern: KEYS_PUSH, from: 3 },
    { voice: "bass", pattern: BASS.lazy, to: 0 },
    { voice: "bass", pattern: BASS.walk, from: 1 },
    { voice: "drums", pattern: DRUMS.lazy, to: 0 },
    { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, from: 1, to: 2 },
    { voice: "drums", pattern: DRUMS.busy, fill: DRUMS.fill, from: 3 },
    { voice: "lead", melody: lead, from: 2 },
  ];
}

export default {
  id: "lofi",
  name: "Lo-fi",
  blurb: "dusty, swung beats and soft, muted effects",
  key: { root: 2, intervals: [0, 3, 7, 10] },
  swing: 0.2,
  chains: {
    music: [{ type: "wow", rate: 0.45, depth: 0.0018 }, { type: "drive", amount: 1.3 }, { type: "lowpass", freq: 4200 },
      { type: "reverb", seconds: 1.8, decay: 3, wet: 0.16 }, { type: "gain", value: 0.6 }],
    sfx: [{ type: "lowpass", freq: 5000 }, { type: "reverb", seconds: 1.2, decay: 3, wet: 0.12 }],
  },
  instruments: {
    keys: (ctx, out, { t, dur, midis }) => chord(ctx, out, { t, notes: midis, strum: 0.012, play: keys, dur: Math.min(dur, 2.4), gain: 0.07 }),
    bass: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur: dur * 0.9, freq, wave: "sine", gain: 0.3, attack: 0.01, shape: "hold",
      sustain: 0.6, release: 0.08 }),
    arp: (ctx, out, { t, freq }) => keys(ctx, out, { t, dur: 0.6, freq: freq * 2, gain: 0.05 }),
    // A breathy flute: a triangle with a puff of noise and a lazy vibrato.
    lead: (ctx, out, { t, dur, steps, freq }) => {
      noise(ctx, out, { t, dur: 0.06, gain: 0.015, mode: "white", filter: "bandpass", freq: freq * 2, q: 2 });
      return tone(ctx, out, { t, dur: dur * 0.92, freq, wave: "triangle", gain: 0.1, attack: 0.04, shape: "hold", sustain: 0.75, release: 0.12,
        vibrato: steps >= 4 ? 14 : 0, vibratoRate: 4.5, vibratoDelay: 0.15, filter: { freq: 2200 } });
    },
  },
  drums: {
    k(ctx, out, t) {
      tone(ctx, out, { t, dur: 0.25, freq: 90, to: 48, wave: "sine", gain: 0.55, attack: 0.002 });
      noise(ctx, out, { t, dur: 0.02, gain: 0.05, mode: "white", filter: "lowpass", freq: 1500 });
    },
    s(ctx, out, t) {
      noise(ctx, out, { t, dur: 0.16, gain: 0.12, mode: "white", filter: "bandpass", freq: 1400, q: 0.9 });
      tone(ctx, out, { t, dur: 0.06, freq: 190, wave: "triangle", gain: 0.12 });
    },
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.04, gain: 0.035, mode: "white", filter: "bandpass", freq: 7000, q: 1 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.2, gain: 0.03, mode: "white", filter: "bandpass", freq: 6500, q: 1 }),
    // Vinyl crackle.
    c(ctx, out, t) {
      for (const delay of [0, 0.041, 0.13]) noise(ctx, out, { t: t + delay, dur: 0.004, gain: 0.05, mode: "white", filter: "highpass", freq: 2500 });
    },
  },
  songs: {
    title: { bpm: 76, chords: ["Dm7", "G7", "Cmaj7", "Am7"], parts: [
      { voice: "keys", pattern: KEYS },
      { voice: "bass", pattern: BASS.lazy },
      { voice: "drums", pattern: DRUMS.lazy },
      { voice: "drums", pattern: "- - - - - - - c - - - - - - c -" },
      { voice: "lead", melody: "A4:6 C5:2 F5:4 E5:4 | D5:8 B4:4 G4:4 | E5:6 D5:2 B4:4 G4:4 | A4:12 r:4" },
    ] },
    "flight-a": { bpm: 84, chords: ["Am7", "Dm7", "G7", "Cmaj7", "Fmaj7", "Dm7", "Esus4", "E7"], parts: flight(
      "E5:4 C5:2 A4:2 r:4 G4:2 A4:2 | C5:6 D5:2 F5:4 r:4 | D5:4 B4:2 G4:2 r:4 F4:2 G4:2 | B4:6 C5:2 E5:8 | " +
      "E5:4 F5:2 A5:2 r:4 G5:2 F5:2 | E5:6 D5:2 C5:4 A4:4 | B4:4 A4:2 G#4:2 r:4 E4:2 G#4:2 | B4:12 r:4") },
    "flight-b": { bpm: 82, chords: ["Dm7", "Gm7", "C7", "Fmaj7", "Bbmaj7", "Gm7", "A7", "A7"], parts: flight(
      "A4:4 F4:2 D4:2 r:4 C5:2 D5:2 | Bb4:6 A4:2 G4:4 r:4 | E4:4 G4:2 Bb4:2 r:4 C5:2 E5:2 | F5:6 E5:2 C5:8 | " +
      "D5:4 F5:2 A5:2 r:4 F5:2 D5:2 | Bb4:6 A4:2 G4:4 F4:4 | E4:4 G4:2 A4:2 r:4 C#5:2 E5:2 | E5:8 C#5:8") },
    "flight-c": { bpm: 86, chords: ["Em7", "Cmaj7", "Am7", "B7", "Em7", "Cmaj7", "Am7", "B7"], parts: flight(
      "B4:4 G4:2 E4:2 r:4 F#4:2 G4:2 | E5:6 D5:2 B4:4 r:4 | C5:4 A4:2 E4:2 r:4 G4:2 A4:2 | D#5:6 B4:2 F#4:8 | " +
      "G4:4 B4:2 E5:2 r:4 F#5:2 G5:2 | E5:6 D5:2 B4:4 G4:4 | A4:4 C5:2 E5:2 r:4 D5:2 C5:2 | B4:12 r:4") },
    finale: { bpm: 90, chords: ["Cm7", "Cm7", "Abmaj7", "G7", "Cm7", "Fm7", "Dbmaj7", "G7"], parts: [
      { voice: "keys", pattern: KEYS_PUSH },
      { voice: "bass", pattern: BASS.walk },
      { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, to: 2 },
      { voice: "drums", pattern: DRUMS.busy, fill: DRUMS.fill, from: 3 },
      { voice: "lead", from: 2, melody:
        "G4:4 Eb5:2 D5:2 r:4 C5:2 Bb4:2 | C5:8 G4:8 | Ab4:4 C5:2 Eb5:2 r:4 G5:2 F5:2 | D5:6 B4:2 G4:8 | " +
        "G4:4 Eb5:2 D5:2 r:4 C5:2 Bb4:2 | Ab4:6 C5:2 F5:8 | F5:4 Ab5:2 F5:2 r:4 Db5:2 C5:2 | B4:4 D5:4 G4:8" },
    ] },
    launch: { bpm: 96, loop: false, chords: ["Fmaj7"], parts: [
      { voice: "keys", pattern: "C . . . . . C . . . . . . . . ." },
      { voice: "lead", melody: "C5:2 E5:2 G5:2 C6:6 r:4" },
      { voice: "drums", pattern: "k . . . s . . . k . k . s . . ." },
    ] },
    clear: { bpm: 88, loop: false, chords: ["Cmaj7", "Fmaj7"], parts: [
      { voice: "keys", pattern: ["C . . . . . C . . . . . . . . .", "C . . . . . . . . . . . . . . ."] },
      { voice: "lead", melody: "G4:2 C5:2 E5:2 G5:6 E5:4 | A5:12 r:4" },
      { voice: "bass", pattern: ["R . . . . . . . F . . . . . . .", "R . . . . . . . - - - - - - - -"] },
      { voice: "drums", pattern: [DRUMS.beat, "k . . . . . . . . . . . . . . c"] },
    ] },
    lost: { bpm: 70, loop: false, chords: ["Am7", "Fmaj7"], parts: [
      { voice: "keys", pattern: ["C . . . . . . . . . . . . . . .", "C . . . . . . . . . . . . . . ."] },
      { voice: "lead", melody: "E5:4 D5:4 C5:4 B4:4 | A4:12 r:4" },
      { voice: "drums", pattern: ["- - - - - - - c - - - - - - c -", "- - - c - - - - - - - - - - - -"] },
    ] },
    complete: { bpm: 84, loop: false, chords: ["Fmaj7", "Em7", "Dm7", "Cmaj7"], parts: [
      { voice: "keys", pattern: KEYS_PUSH },
      { voice: "bass", pattern: BASS.walk },
      { voice: "drums", pattern: [DRUMS.beat, DRUMS.beat, DRUMS.fill, "k . . . . . . . . . . . . . . c"] },
      { voice: "lead", melody: "A4:4 C5:4 E5:4 G5:4 | G5:4 E5:4 D5:4 B4:4 | A4:4 C5:4 F5:4 A5:4 | G5:12 r:4" },
    ] },
  },
  engine: { level: 0.15, create: (ctx, out) => noiseLoop(ctx, out, { mode: "white", freq: 380, q: 0.7 }) },
  sounds: {
    // A wood-block tap on a chord tone, lower for heavier things and higher for harder hits.
    bump: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const level = 0.35 + 0.65 * clamp01(strength);
        if (other === "inspector") {
          const low = rootNote(music, 50);
          return tone(ctx, out, { t, dur: 0.3, freq: hz(low), to: hz(near(music, low + 15)), slide: 0.08, wave: "sine", gain: 0.3 * level,
            vibrato: 30, vibratoRate: 10 });
        }
        return block(ctx, out, { t, freq: hz(noteFor(music, 69 + weight(other), strength, 4)), gain: 0.36 * level });
      },
    },
    knock: {
      cooldown: 0.07, voices: 2,
      play: (ctx, out, t, { strength, other = "ball_small" }, music) => block(ctx, out, { t, freq: hz(near(music, 81 + weight(other))),
        gain: 0.06 + 0.1 * clamp01(strength) }),
    },
    // A muffled thump and a soft key, both on chord tones.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const key = near(music, 64 + weight(type));
        noise(ctx, out, { t, dur: 0.3, gain: 0.2, mode: "white", filter: "lowpass", freq: hz(key) * 4.2, freqTo: 150 });
        tone(ctx, out, { t, dur: 0.25, freq: hz(near(music, 45 + weight(type))), to: 45, wave: "sine", gain: 0.45 });
        return keys(ctx, out, { t, dur: 0.4, freq: hz(key), gain: 0.08 });
      },
    },
    // A tap now, and the letter's chord on the next (swung) beat.
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { letter = "A" }, music) {
        block(ctx, out, { t, freq: hz(near(music, 67)), gain: 0.2 });
        return chord(ctx, out, { t: onBeat(music, t + 0.05), notes: letterFigure(music, letter, 72), strum: 0.04, play: keys, dur: 0.6, gain: 0.05 });
      },
    },
    // A gentle chord for each letter, in the music's key and on its beat.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const at = onBeat(music, t);
        if (letter === "M") tone(ctx, out, { t: at, dur: 0.3, freq: hz(rootNote(music, 38)), to: 45, wave: "sine", gain: 0.45 });
        if (letter === "S") {
          const low = near(music, 72);
          tone(ctx, out, { t: at, dur: 0.5, freq: hz(low), to: hz(low + 12), slide: 0.3, wave: "triangle", gain: 0.08, shape: "hold", sustain: 0.6 });
        }
        return chord(ctx, out, { t: at, notes: letterFigure(music, letter, 60), strum: 0.035, play: keys, dur: 1.4, gain: 0.08 });
      },
    },
    // A brush now, and a two-note chime on the beat.
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 0.3, gain: 0.08, mode: "white", filter: "bandpass", freq: 800, freqTo: 4000, q: 2 });
        return chord(ctx, out, { t: onBeat(music, t + 0.25), notes: chordNotes(music, 84, 2), strum: 0.07, play: keys, dur: 0.8, gain: 0.07 });
      },
    },
    // Swallowed: a slowing, sinking wobble down three octaves, like a tape running down.
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const top = near(music, 72 + weight(type));
        tone(ctx, out, { t: t + 0.4, dur: 0.25, freq: hz(rootNote(music, 40)), to: 40, wave: "sine", gain: 0.45 });
        return tone(ctx, out, { t, dur: 0.55, freq: hz(top), to: hz(top - 36), wave: "triangle", gain: 0.14, shape: "hold", sustain: 0.6,
          vibrato: 50, vibratoRate: 7, filter: { freq: 2000, to: 300 } });
      },
    },
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 46);
        tone(ctx, out, { t, dur: 0.3, freq: hz(root), to: hz(near(music, root + 30)), wave: "triangle", gain: 0.1, shape: "hold", sustain: 1 });
        noise(ctx, out, { t: t + 0.3, dur: 0.4, gain: 0.2, mode: "white", filter: "lowpass", freq: 1800, freqTo: 120 });
        return tone(ctx, out, { t: t + 0.3, dur: 0.3, freq: hz(rootNote(music, 42)), to: 40, wave: "sine", gain: 0.5 });
      },
    },
    // A thump and a low, open chord left ringing.
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 1.2, gain: 0.38, mode: "white", filter: "lowpass", freq: 2500, freqTo: 80 });
        const root = rootNote(music, 43);
        tone(ctx, out, { t, dur: 0.4, freq: hz(root), to: 32, wave: "sine", gain: 0.55 });
        return chord(ctx, out, { t: t + 0.1, notes: [root, ...chordNotes(music, root + 6, 3)], play: keys, dur: 1.6, gain: 0.06 });
      },
    },
    // Thumps down the chord, then a lush chord on the beat.
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        let end = noise(ctx, out, { t, dur: 2.6, gain: 0.34, mode: "white", filter: "lowpass", freq: 2500, freqTo: 50 });
        const [low, mid, high] = chordNotes(music, 42, 3);
        for (const [delay, midi] of [[0, mid], [0.35, low], [0.75, high], [1.2, below(music, low)]]) {
          end = Math.max(end, tone(ctx, out, { t: t + delay, dur: 0.45, freq: hz(midi), to: 32, wave: "sine", gain: 0.45 }));
        }
        const root = rootNote(music, 46);
        return Math.max(end, chord(ctx, out, { t: onBeat(music, t + 1.4), notes: [root, ...chordNotes(music, root + 6, 4)], strum: 0.06,
          play: keys, dur: 2.4, gain: 0.06 }));
      },
    },
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        if (type === "hole" || type === "magnet") {
          const root = rootNote(music, 36);
          return chord(ctx, out, { t, notes: [root, near(music, root + 6), root + 12], play: keys, dur: 1.2, gain: 0.1 });
        }
        return keys(ctx, out, { t, dur: 0.4, freq: hz(near(music, 76 + weight(type))), gain: 0.06 });
      },
    },
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => chord(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 67, 4), strum: 0.09, play: keys,
        dur: 0.9, gain: 0.07 }),
    },
    arrive: {
      cooldown: 0.06, voices: 2,
      play: (ctx, out, t, { type = "ball_small" }, music) => block(ctx, out, { t, freq: hz(near(music, 77 + weight(type))), gain: 0.14 }),
    },
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 53);
        return chord(ctx, out, { t: onBeat(music, t), notes: [root, ...chordNotes(music, root + 6, 4)], strum: 0.03, play: keys, dur: 1.6, gain: 0.07 });
      },
    },
    tether: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const top = near(music, 64);
        return tone(ctx, out, { t, dur: 0.4, freq: hz(top), to: hz(below(music, below(music, top))), wave: "triangle", gain: 0.12,
          vibrato: 50, vibratoRate: 12 });
      },
    },
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t) => block(ctx, out, { t, freq: 1300, gain: 0.07 }),
    },
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => block(ctx, out, { t, freq: 1100, gain: 0.07 }),
    },
  },
};
