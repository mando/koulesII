import { arpeggio, chord, noise, noiseLoop, tone } from "../synth.js";
import { below, chordNotes, clamp01, hz, near, onBeat, rootNote, weight } from "../key.js";

// Acid pulse: minimal electro with a four-on-the-floor kick, offbeat hats, and
// a squelching resonant bassline that opens up as danger grows. The effects
// are clicks and blips that land on the music's sixteenth-note grid and in
// its key, so play adds to the groove; the echoes repeat in time with it.

// Heavier objects take lower chord tones.
const register = (type) => (weight(type) < 0 ? 60 : 72);

// The acid line climbs and rests; "." slides a note into the next step.
const ACID = {
  low: "R - R - - R - O R - - R - R F -",
  busy: "R R O R - R F . R O - R T R O F",
  roll: "R O R F O R T O R O F R O T F O",
};
const DRUMS = {
  floor: "k . . . k . . . k . . . k . . .",
  hats: "k . o . kc . o . k . o . kc . o .",
  drive: "kh h oh h kch h oh h kh h oh h kch h oh r",
  fill: "k . o . kc . o . k . c . c c c c",
};
const STAB = "- - - C - - - - - - C - - - - -";
const STAB_BUSY = "- - - C - - C - - - C - - C - -";

function flight({ chordsHeld = false } = {}) {
  return [
    { voice: "drums", pattern: DRUMS.floor, to: 0 },
    { voice: "drums", pattern: DRUMS.hats, fill: DRUMS.fill, from: 1, to: 2 },
    { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 3 },
    { voice: "acid", pattern: ACID.low, opts: { cutoff: 380, sweep: 900, q: 8 }, to: 1 },
    { voice: "acid", pattern: ACID.busy, opts: { cutoff: 520, sweep: 2600, q: 12 }, from: 2, to: 2 },
    { voice: "acid", pattern: ACID.roll, opts: { cutoff: 700, sweep: 4200, q: 16 }, from: 3 },
    { voice: "stab", pattern: chordsHeld ? STAB_BUSY : STAB, from: 2 },
  ];
}

export default {
  id: "acid",
  name: "Acid pulse",
  blurb: "minimal electro; effects click in time and in key",
  key: { root: 9, intervals: [0, 3, 7] },
  chains: {
    music: [{ type: "drive", amount: 1.6 }, { type: "delay", time: 0.36, steps: 3, feedback: 0.35, wet: 0.14, tone: 2500 }],
    sfx: [{ type: "delay", time: 0.24, steps: 2, feedback: 0.3, wet: 0.12, tone: 3000 }],
  },
  instruments: {
    // A saw through a resonant lowpass that snaps open on each note.
    acid: (ctx, out, { t, dur, stepSeconds, freq, opts }) => {
      const { cutoff = 450, sweep = 1500, q = 10 } = opts;
      return tone(ctx, out, { t, dur: Math.max(dur - stepSeconds * 0.1, stepSeconds * 0.7), freq, wave: "sawtooth", gain: 0.16,
        shape: "hold", sustain: 0.8, release: 0.015, filter: { freq: cutoff + sweep, to: cutoff, slide: stepSeconds * 1.2, q } });
    },
    stab: (ctx, out, { t, stepSeconds, midis }) => chord(ctx, out, { t, notes: midis.map((midi) => midi + 12), dur: stepSeconds * 1.3,
      wave: "square", gain: 0.035, filter: { freq: 2600, to: 700, q: 4 } }),
    bass: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur: dur * 0.9, freq, wave: "sawtooth", gain: 0.16, shape: "hold",
      sustain: 0.8, release: 0.02, filter: { freq: 1600, to: 400, q: 8 } }),
    arp: (ctx, out, { t, stepSeconds, freq }) => tone(ctx, out, { t, dur: stepSeconds * 0.6, freq, wave: "square", gain: 0.05,
      filter: { freq: 3000, to: 800, q: 5 } }),
    lead: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur: dur * 0.9, freq, wave: "square", gain: 0.07, shape: "hold",
      sustain: 0.6, release: 0.04, filter: { freq: 3500, to: 1200, q: 6 } }),
  },
  drums: {
    k(ctx, out, t) {
      tone(ctx, out, { t, dur: 0.24, freq: 150, to: 45, slide: 0.08, wave: "sine", gain: 0.62, attack: 0.001 });
      noise(ctx, out, { t, dur: 0.01, gain: 0.1, mode: "white", filter: "highpass", freq: 3000 });
    },
    // A clap: three quick bursts and a tail.
    c(ctx, out, t) {
      for (const delay of [0, 0.011, 0.022]) noise(ctx, out, { t: t + delay, dur: 0.012, gain: 0.16, mode: "white", filter: "bandpass", freq: 1500, q: 1.2 });
      noise(ctx, out, { t: t + 0.03, dur: 0.18, gain: 0.14, mode: "white", filter: "bandpass", freq: 1300, q: 1.2 });
    },
    s: (ctx, out, t) => noise(ctx, out, { t, dur: 0.18, gain: 0.16, mode: "white", filter: "bandpass", freq: 1500, q: 1 }),
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.025, gain: 0.05, mode: "white", filter: "highpass", freq: 9000 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.12, gain: 0.05, mode: "white", filter: "highpass", freq: 8000 }),
    r: (ctx, out, t) => tone(ctx, out, { t, dur: 0.03, freq: 1700, wave: "triangle", gain: 0.12 }),
  },
  songs: {
    title: { bpm: 118, chords: ["Am", "Am", "F", "G"], parts: [
      { voice: "drums", pattern: "- - o - - - o - - - o - - - o -" },
      { voice: "acid", pattern: ACID.low, opts: { cutoff: 300, sweep: 600, q: 6 } },
      { voice: "stab", pattern: "- - - - - - - - - - C - - - - -" },
    ] },
    "flight-a": { bpm: 124, chords: ["Am", "Am", "Am", "Am", "F", "F", "G", "G"], parts: flight() },
    "flight-b": { bpm: 126, chords: ["Dm", "Dm", "Bb", "Bb", "Dm", "Dm", "C", "A"], parts: flight({ chordsHeld: true }) },
    "flight-c": { bpm: 122, chords: ["Em", "Em", "C", "D", "Em", "Em", "C", "B"], parts: flight() },
    finale: { bpm: 132, chords: ["Cm", "Cm", "Cm", "Cm", "Ab", "Ab", "G", "G"], parts: [
      { voice: "drums", pattern: DRUMS.hats, fill: DRUMS.fill, to: 2 },
      { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 3 },
      { voice: "acid", pattern: ACID.busy, opts: { cutoff: 520, sweep: 2600, q: 12 }, to: 2 },
      { voice: "acid", pattern: ACID.roll, opts: { cutoff: 700, sweep: 4400, q: 17 }, from: 3 },
      { voice: "stab", pattern: STAB_BUSY, from: 2 },
    ] },
    launch: { bpm: 128, loop: false, chords: ["A"], parts: [
      { voice: "drums", pattern: "k . . . k . . . k . c . c c c c" },
      { voice: "acid", pattern: "R . . . O . . . R O R O R O R O", opts: { cutoff: 400, sweep: 3000, q: 14 } },
    ] },
    clear: { bpm: 126, loop: false, chords: ["C", "C"], parts: [
      { voice: "drums", pattern: ["k . o . kc . o . k . o . kc . o .", "k . . . . . . . . . . . . . . ."] },
      { voice: "arp", pattern: ["1 2 3 4 5 4 3 2 1 2 3 4 5 6 5 6", "6 . . . . . . . - - - - - - - -"], transpose: 12 },
      { voice: "acid", pattern: ["R - R - O - R - R - O - R O R O", "R . . . - - - - - - - - - - - -"], opts: { cutoff: 500, sweep: 2500, q: 12 } },
    ] },
    lost: { bpm: 100, loop: false, chords: ["Am", "Am"], parts: [
      { voice: "acid", pattern: ["O . . . F . . . T . . . R . . .", "R . . . . . . . - - - - - - - -"], opts: { cutoff: 900, sweep: 200, q: 12 } },
      { voice: "drums", pattern: ["k . . . . . . . k . . . . . . .", "- - - - - - - - - - - - - - - -"] },
    ] },
    complete: { bpm: 126, loop: false, chords: ["Am", "F", "G", "A"], parts: [
      { voice: "drums", pattern: ["k . o . kc . o . k . o . kc . o .", "k . o . kc . o . k . o . kc . o .", "k . o . kc . o . k . c . c c c c",
        "k . . . . . . . . . . . . . . ."] },
      { voice: "acid", pattern: [ACID.busy, ACID.busy, ACID.roll, "R . . . - - - - - - - - - - - -"], opts: { cutoff: 600, sweep: 3500, q: 14 } },
      { voice: "stab", pattern: [STAB, STAB, STAB_BUSY, "C - - - - - - - - - - - - - - -"] },
      { voice: "arp", pattern: ["- - - - - - - - - - - - - - - -", "- - - - - - - - - - - - - - - -", "1 2 3 4 1 2 3 4 1 2 3 4 1 2 3 4",
        "1 . . . . . . . - - - - - - - -"], transpose: 12 },
    ] },
  },
  engine: { level: 0.28, create: (ctx, out) => noiseLoop(ctx, out, { mode: "white", filter: "bandpass", freq: 700, q: 6 }) },
  sounds: {
    // A blip on the next sixteenth, on a chord tone picked by how hard it hit.
    bump: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const at = onBeat(music, t);
        const level = 0.35 + 0.65 * clamp01(strength);
        const tones = chordNotes(music, register(other), 5);
        const midi = tones[Math.min(tones.length - 1, Math.floor(clamp01(strength) * tones.length))];
        if (other === "inspector") {
          return tone(ctx, out, { t: at, dur: 0.2, freq: hz(midi - 12), to: hz(midi + 12), slide: 0.06, wave: "sawtooth",
            gain: 0.18 * level, filter: { freq: 600, to: 5000, q: 12 } });
        }
        noise(ctx, out, { t: at, dur: 0.012, gain: 0.08 * level, mode: "white", filter: "highpass", freq: 5000 });
        return tone(ctx, out, { t: at, dur: 0.11, freq: hz(midi), wave: "square", gain: 0.16 * level,
          filter: { freq: 5000, to: 600, q: 8 } });
      },
    },
    // A rimshot click on the grid, on a high chord tone.
    knock: {
      cooldown: 0.07, voices: 2,
      play: (ctx, out, t, { strength, other = "ball_small" }, music) => tone(ctx, out, { t: onBeat(music, t), dur: 0.03,
        freq: hz(near(music, 93 + weight(other))), wave: "triangle", gain: 0.05 + 0.08 * clamp01(strength) }),
    },
    // A squelch down from the chord's root.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const at = onBeat(music, t);
        const root = chordNotes(music, register(type) - 12, 1)[0];
        noise(ctx, out, { t: at, dur: 0.2, gain: 0.2, mode: "white", filter: "bandpass", freq: 6000, freqTo: 400, q: 4 });
        return tone(ctx, out, { t: at, dur: 0.3, freq: hz(root + 12), to: hz(root - 12), wave: "sawtooth", gain: 0.2,
          filter: { freq: 6000, to: 200, q: 16 } });
      },
    },
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { letter = "A" }, music) {
        const at = onBeat(music, t);
        const tones = chordNotes(music, 72, 4);
        noise(ctx, out, { t: at, dur: 0.05, gain: 0.1, mode: "white", filter: "bandpass", freq: 3000, q: 2 });
        return arpeggio(ctx, out, { t: at, notes: letter === "T" ? [...tones].reverse() : tones, step: 0.05, dur: 0.06, wave: "square",
          gain: 0.08, filter: { freq: 4000, to: 900, q: 6 } });
      },
    },
    // A rising arpeggio in key, faster and longer for the rarer letters.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const at = onBeat(music, t);
        const count = { A: 4, M: 3, T: 4, G: 6, S: 5 }[letter] ?? 4;
        const tones = chordNotes(music, letter === "M" ? 48 : 72, count);
        if (letter === "M") tone(ctx, out, { t: at, dur: 0.2, freq: hz(rootNote(music, 46)), to: 45, wave: "sine", gain: 0.5 });
        if (letter === "S") {
          return tone(ctx, out, { t: at, dur: 0.5, freq: hz(tones[0]), to: hz(tones[0] + 24), slide: 0.4, wave: "sawtooth",
            gain: 0.12, filter: { freq: 500, to: 7000, slide: 0.4, q: 14 } });
        }
        return arpeggio(ctx, out, { t: at, notes: letter === "T" ? [...tones].reverse() : tones, step: 0.045, dur: 0.08, wave: "sawtooth",
          gain: 0.12, filter: { freq: 5000, to: 1000, q: 10 } });
      },
    },
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const at = onBeat(music, t);
        const low = rootNote(music, 45);
        tone(ctx, out, { t: at, dur: 0.22, freq: hz(low), to: hz(low + 43), wave: "sawtooth", gain: 0.12, filter: { freq: 400, to: 6000, q: 14 } });
        return arpeggio(ctx, out, { t: at + 0.2, notes: chordNotes(music, 84, 2), step: 0.06, dur: 0.1, wave: "square", gain: 0.08 });
      },
    },
    // A squelching dive from a chord tone into the hole, and a kick on the root.
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const top = near(music, 74 + weight(type));
        tone(ctx, out, { t: t + 0.4, dur: 0.2, freq: hz(rootNote(music, 45)), to: 40, wave: "sine", gain: 0.5 });
        return tone(ctx, out, { t, dur: 0.5, freq: hz(top), to: hz(top - 48), wave: "sawtooth", gain: 0.15, vibrato: 90, vibratoRate: 22,
          filter: { freq: 3000, to: 150, q: 18 } });
      },
    },
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 33);
        tone(ctx, out, { t, dur: 0.22, freq: hz(root), to: hz(root + 36), wave: "sawtooth", gain: 0.14, shape: "hold", sustain: 1,
          filter: { freq: 200, to: 6000, q: 18 } });
        noise(ctx, out, { t: t + 0.22, dur: 0.3, gain: 0.26, mode: "white", filter: "lowpass", freq: 5000, freqTo: 100 });
        return tone(ctx, out, { t: t + 0.22, dur: 0.25, freq: hz(rootNote(music, 48)), to: 45, wave: "sine", gain: 0.55 });
      },
    },
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 1.1, gain: 0.34, mode: "white", filter: "lowpass", freq: 9000, freqTo: 100, q: 8 });
        tone(ctx, out, { t, dur: 0.3, freq: hz(rootNote(music, 48)), to: 40, wave: "sine", gain: 0.46 });
        return tone(ctx, out, { t, dur: 0.8, freq: hz(near(music, 57)), to: 27, wave: "sawtooth", gain: 0.16, filter: { freq: 5000, to: 100, q: 14 } });
      },
    },
    // Squelching blasts down the chord.
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        let end = noise(ctx, out, { t, dur: 2.6, gain: 0.34, mode: "white", filter: "lowpass", freq: 9000, freqTo: 60, q: 6 });
        const [low, mid, high] = chordNotes(music, 57, 3);
        for (const [delay, midi] of [[0, mid], [0.24, low], [0.48, high], [0.96, below(music, low)]]) {
          tone(ctx, out, { t: t + delay, dur: 0.25, freq: hz(midi - 12), to: 40, wave: "sine", gain: 0.45 });
          end = Math.max(end, tone(ctx, out, { t: t + delay, dur: 0.6, freq: hz(midi), to: 30, wave: "sawtooth", gain: 0.1,
            filter: { freq: 5000, to: 100, q: 14 } }));
        }
        return end;
      },
    },
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const at = onBeat(music, t);
        if (type === "hole" || type === "magnet") {
          const root = chordNotes(music, 36, 1)[0];
          return tone(ctx, out, { t: at, dur: 0.6, freq: hz(root), wave: "sawtooth", gain: 0.18, filter: { freq: 150, to: 1600, q: 18 } });
        }
        const tones = chordNotes(music, register(type), 3);
        return arpeggio(ctx, out, { t: at, notes: [tones[0], tones[2]], step: 0.06, dur: 0.05, wave: "square", gain: 0.06, filter: { freq: 3000 } });
      },
    },
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => arpeggio(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 69, 4), step: 0.08,
        dur: 0.1, wave: "square", gain: 0.08, filter: { freq: 3500, to: 1000, q: 6 } }),
    },
    arrive: {
      cooldown: 0.06, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const at = onBeat(music, t);
        const low = near(music, 55 + weight(type));
        noise(ctx, out, { t: at, dur: 0.05, gain: 0.1, mode: "white", filter: "bandpass", freq: 4000, q: 3 });
        return tone(ctx, out, { t: at, dur: 0.1, freq: hz(low), to: hz(low + 24), wave: "sawtooth", gain: 0.08,
          filter: { freq: 500, to: 6000, q: 14 } });
      },
    },
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => chord(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 60, 4), wave: "square",
        dur: 0.5, gain: 0.04, filter: { freq: 600, to: 5000, slide: 0.3, q: 6 } }),
    },
    tether: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const top = near(music, 62);
        return tone(ctx, out, { t, dur: 0.3, freq: hz(top), to: hz(top - 12), wave: "sawtooth", gain: 0.12, vibrato: 70, vibratoRate: 16,
          filter: { freq: 2400, q: 14 } });
      },
    },
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.08, freq: 1500, to: 500, wave: "square", gain: 0.05, filter: { freq: 4000 } }),
    },
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.025, freq: 1700, wave: "triangle", gain: 0.08 }),
    },
  },
};
