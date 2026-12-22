import { chord, fm, noise, noiseLoop, tone } from "../synth.js";
import { below, chordNotes, clamp01, hz, letterFigure, near, rootNote, weight } from "../key.js";

// Deep space: slow, dark pads and a sub drone in a big reverb, with a
// heartbeat that quickens as danger grows. Effects are heavy and physical:
// thuds, booms, and long tails, as if the arena had mass and air, pitched
// to the chord the music is on but free of its slow beat.

// Slow progressions; each chord lasts a bar (about 3.5 s at these tempos).
const PAD = "C . . . . . . . . . . . . . . .";
const DRONE = "R . . . . . . . . . . . . . . .";
const PULSE = "k . . . . . . . k . . k . . . .";
const QUICK = "k . . . k . . . k . . k k . . .";
const TICKS = "- - t - - - t - - - t - - - t t";
const BELLS = "1 - - - - - 3 - - - - - 5 - - -";
const BELLS_HIGH = "5 - - 3 - - 6 - - - 4 - - 2 - -";

function layers({ bells = BELLS } = {}) {
  return [
    { voice: "pad", pattern: PAD },
    { voice: "drone", pattern: DRONE },
    { voice: "drums", pattern: PULSE, from: 1, to: 2 },
    { voice: "bell", pattern: bells, from: 2 },
    { voice: "drums", pattern: QUICK, from: 3 },
    { voice: "drums", pattern: TICKS, from: 3 },
    { voice: "bell", pattern: BELLS_HIGH, from: 3 },
  ];
}

export default {
  id: "ambient",
  name: "Deep space",
  blurb: "dark ambient pads and heavy, physical effects",
  key: { root: 4, intervals: [0, 3, 7] },
  chains: {
    music: [{ type: "lowpass", freq: 5200 }, { type: "reverb", seconds: 5, decay: 2, wet: 0.5 }],
    sfx: [{ type: "reverb", seconds: 3, decay: 3, wet: 0.22 }],
  },
  instruments: {
    // A wide, slow pad of detuned saws behind a dark filter.
    pad: (ctx, out, { t, dur, midis }) => chord(ctx, out, { t, notes: midis, dur: dur * 0.98, wave: "sawtooth", unison: 3, spread: 14,
      gain: 0.045, attack: dur * 0.3, shape: "hold", sustain: 0.8, release: 1.2, filter: { freq: 420, to: 900, slide: dur } }),
    // A sine sub an octave below the chord's root.
    drone: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur, freq: freq / 2, wave: "sine", gain: 0.22, attack: 0.8,
      shape: "hold", sustain: 0.9, release: 0.9 }),
    bell: (ctx, out, { t, freq, opts }) => fm(ctx, out, { t, dur: 2.4, freq, ratio: 3.5, index: 1.6, gain: opts.gain ?? 0.07, attack: 0.004 }),
    bass: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur, freq, wave: "sine", gain: 0.25, attack: 0.02, shape: "hold", sustain: 0.8, release: 0.3 }),
    arp: (ctx, out, { t, freq }) => fm(ctx, out, { t, dur: 1.2, freq, ratio: 3.5, index: 1.2, gain: 0.05 }),
    lead: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur, freq, wave: "triangle", gain: 0.1, attack: 0.08, shape: "hold",
      sustain: 0.8, release: 0.5, vibrato: 12, vibratoRate: 4, vibratoDelay: 0.3, filter: { freq: 2400 } }),
  },
  drums: {
    // A soft heartbeat.
    k: (ctx, out, t) => tone(ctx, out, { t, dur: 0.35, freq: 70, to: 38, wave: "sine", gain: 0.5, attack: 0.004 }),
    // A distant metallic tick.
    t: (ctx, out, t) => noise(ctx, out, { t, dur: 0.05, gain: 0.05, mode: "white", filter: "bandpass", freq: 5200, q: 6 }),
    s: (ctx, out, t) => noise(ctx, out, { t, dur: 0.5, gain: 0.12, mode: "white", filter: "bandpass", freq: 900, q: 0.8 }),
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.06, gain: 0.04, mode: "white", filter: "highpass", freq: 6000 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.8, gain: 0.05, mode: "white", filter: "highpass", freq: 5000 }),
  },
  songs: {
    title: { bpm: 66, chords: ["Em", "Cmaj7", "Am7", "Bsus4"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "drone", pattern: DRONE },
      { voice: "bell", pattern: BELLS },
    ] },
    "flight-a": { bpm: 72, chords: ["Em", "Em", "Cmaj7", "Bsus4", "Em", "Am7", "Cmaj7", "B"], parts: layers() },
    "flight-b": { bpm: 70, chords: ["Dm", "Bb", "Gm", "A", "Dm", "Bb", "F", "Asus4"], parts: layers({ bells: "1 - - 3 - - - - 5 - - - 3 - - -" }) },
    "flight-c": { bpm: 74, chords: ["Am", "F", "Dm", "Esus4", "Am", "F", "G", "E"], parts: layers({ bells: "5 - - - 3 - - - 1 - - - - - 2 -" }) },
    finale: { bpm: 78, chords: ["Cm", "Ab", "Cm", "Db", "Cm", "Ab", "Fm", "G"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "drone", pattern: DRONE },
      { voice: "drums", pattern: PULSE, to: 2 },
      { voice: "drums", pattern: QUICK, from: 3 },
      { voice: "drums", pattern: TICKS, from: 2 },
      { voice: "bell", pattern: BELLS_HIGH, from: 2 },
    ] },
    launch: { bpm: 90, loop: false, chords: ["Esus4"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "bell", pattern: "1 - - - 3 - - - 5 - - - - - - -", transpose: 12, opts: { gain: 0.14 } },
      { voice: "drums", pattern: "k . . . . . . . . . . . . . . ." },
    ] },
    clear: { bpm: 80, loop: false, chords: ["Cmaj7", "G"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "bell", pattern: ["1 - 2 - 3 - 4 - 5 - - - - - - -", "5 - - - - - - - - - - - - - - -"], transpose: 12, opts: { gain: 0.16 } },
    ] },
    lost: { bpm: 60, loop: false, chords: ["Em", "Cm"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "drone", pattern: DRONE },
      { voice: "drums", pattern: ["k . . . . . . . . . . . . . . .", "- - - - - - - - - - - - - - - -"] },
    ] },
    complete: { bpm: 72, loop: false, chords: ["C", "Am7", "F", "G", "C"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "drone", pattern: DRONE },
      { voice: "bell", pattern: ["1 - - 3 - - 5 - - - - - - - - -", "5 - - 3 - - 1 - - - - - - - - -", "1 - - 3 - - 5 - - - - - - - - -",
        "2 - - 4 - - 5 - - - - - - - - -", "6 - - - - - - - - - - - - - - -"], opts: { gain: 0.16 } },
    ] },
  },
  engine: { level: 0.22, create: (ctx, out) => noiseLoop(ctx, out, { mode: "white", freq: 220, q: 1.2 }) },
  sounds: {
    // A deep, soft thud on a low chord tone, heavier for bigger objects.
    bump: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const level = 0.35 + 0.65 * clamp01(strength);
        if (other === "inspector") {
          const low = rootNote(music, 42);
          return tone(ctx, out, { t, dur: 0.5, freq: hz(low), to: hz(near(music, low + 16)), slide: 0.12, wave: "sine", gain: 0.4 * level,
            vibrato: 30, vibratoRate: 9 });
        }
        const midi = near(music, 48 + weight(other));
        noise(ctx, out, { t, dur: 0.08, gain: 0.18 * level, mode: "white", filter: "lowpass", freq: hz(midi) * 7 });
        return tone(ctx, out, { t, dur: 0.3, freq: hz(midi), to: hz(midi) * 0.37, wave: "sine", gain: 0.55 * level });
      },
    },
    // A dull, hollow knock that drops to the next chord tone.
    knock: {
      cooldown: 0.07, voices: 2,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const midi = near(music, 59 + weight(other));
        return tone(ctx, out, { t, dur: 0.12, freq: hz(midi), to: hz(below(music, midi)), wave: "triangle", gain: 0.08 + 0.12 * clamp01(strength),
          filter: { freq: 900 } });
      },
    },
    // A boom on a low chord tone with a long, dark tail.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const midi = near(music, 45 + weight(type));
        noise(ctx, out, { t, dur: 0.9, gain: 0.32, mode: "white", filter: "lowpass", freq: hz(midi) * 18, freqTo: 120 });
        return tone(ctx, out, { t, dur: 0.6, freq: hz(midi), to: 32, wave: "sine", gain: 0.5 });
      },
    },
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { letter = "A" }, music) {
        const root = hz(rootNote(music, 45));
        tone(ctx, out, { t, dur: 0.25, freq: root, to: root / 2, wave: "sine", gain: 0.35 });
        return chord(ctx, out, { t: t + 0.05, notes: letterFigure(music, letter, 69).slice(0, 4), strum: 0.07, play: fm, dur: 1.2,
          ratio: 3.5, index: 1.2, gain: 0.08 });
      },
    },
    // A shimmering bloom in the chord, different for each letter.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const notes = letterFigure(music, letter, 69).slice(0, 4);
        if (letter === "M") tone(ctx, out, { t, dur: 0.4, freq: hz(rootNote(music, 40)), to: 45, wave: "sine", gain: 0.5 });
        if (letter === "S") {
          const low = near(music, 57);
          tone(ctx, out, { t, dur: 0.8, freq: hz(low), to: hz(low + 24), slide: 0.6, wave: "sine", gain: 0.12, shape: "hold", sustain: 0.5 });
        }
        chord(ctx, out, { t, notes: notes.map((midi) => midi + 12), strum: 0.05, play: fm, dur: 1.6, ratio: 2.01, index: 0.8, gain: 0.05 });
        return chord(ctx, out, { t, notes, strum: 0.08, play: fm, dur: 2, ratio: 3.5, index: 1.4, gain: 0.09 });
      },
    },
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 0.4, gain: 0.15, mode: "white", filter: "bandpass", freq: 400, freqTo: 3000, q: 4 });
        return fm(ctx, out, { t: t + 0.35, dur: 1.2, freq: hz(near(music, 88)), ratio: 3.5, index: 1, gain: 0.08 });
      },
    },
    // A falling howl into the hole, landing on the root.
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { type = "ball_small" }, music) {
        noise(ctx, out, { t, dur: 0.8, gain: 0.25, mode: "white", filter: "bandpass", freq: hz(near(music, 91 + weight(type))), freqTo: 80, q: 5 });
        return tone(ctx, out, { t: t + 0.6, dur: 0.6, freq: hz(rootNote(music, 38)), to: 30, wave: "sine", gain: 0.5 });
      },
    },
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 46);
        noise(ctx, out, { t, dur: 0.35, gain: 0.2, mode: "white", filter: "bandpass", freq: hz(root), freqTo: hz(root + 48), q: 4,
          shape: "hold", sustain: 1 });
        noise(ctx, out, { t: t + 0.35, dur: 1, gain: 0.3, mode: "white", filter: "lowpass", freq: 1200, freqTo: 60 });
        return tone(ctx, out, { t: t + 0.35, dur: 0.6, freq: hz(rootNote(music, 40)), to: 30, wave: "sine", gain: 0.5 });
      },
    },
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 2.2, gain: 0.42, mode: "white", filter: "lowpass", freq: 3500, freqTo: 60 });
        tone(ctx, out, { t, dur: 1.2, freq: hz(rootNote(music, 41)), to: 25, wave: "sine", gain: 0.55 });
        return fm(ctx, out, { t, dur: 2.4, freq: hz(rootNote(music, 31)), ratio: 1.41, index: 3, gain: 0.12 });
      },
    },
    // Booms down through the chord, over a metallic groan on the root.
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        let end = noise(ctx, out, { t, dur: 4, gain: 0.38, mode: "white", filter: "lowpass", freq: 3000, freqTo: 40 });
        const [low, mid, high] = chordNotes(music, 40, 3);
        for (const [delay, midi] of [[0, mid], [0.4, low], [0.9, high], [1.5, below(music, low)]]) {
          end = Math.max(end, tone(ctx, out, { t: t + delay, dur: 1, freq: hz(midi), to: 24, wave: "sine", gain: 0.42 }));
        }
        return Math.max(end, fm(ctx, out, { t, dur: 4, freq: hz(rootNote(music, 26)), ratio: 1.41, index: 4, gain: 0.12 }));
      },
    },
    // A low swell on a chord tone where something is about to arrive.
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        if (type === "hole" || type === "magnet") {
          return fm(ctx, out, { t, dur: 2.2, freq: hz(rootNote(music, 31)), ratio: 1.41, index: 2.5, gain: 0.22, attack: 0.3 });
        }
        return tone(ctx, out, { t, dur: 0.7, freq: hz(near(music, 52 + weight(type))), wave: "sawtooth", gain: 0.1, attack: 0.35,
          filter: { freq: 300, to: 1400, slide: 0.6 } });
      },
    },
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 62);
        const fifth = near(music, root + 6);
        return chord(ctx, out, { t, notes: [root, fifth, root + 12, fifth + 12], strum: 0.12, play: fm, dur: 1.4, ratio: 2.01, index: 0.9, gain: 0.08 });
      },
    },
    // A whoosh in, then a dull landing on a chord tone.
    arrive: {
      cooldown: 0.06, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        noise(ctx, out, { t, dur: 0.25, gain: 0.14, mode: "white", filter: "bandpass", freq: 600, freqTo: 3000, q: 2 });
        return tone(ctx, out, { t: t + 0.18, dur: 0.25, freq: hz(near(music, 50 + weight(type))), to: 60, wave: "sine", gain: 0.35 });
      },
    },
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 50);
        const fifth = near(music, root + 6);
        return chord(ctx, out, { t, notes: [root, fifth, root + 12, fifth + 12], wave: "sawtooth", unison: 3, spread: 12, dur: 1.2, gain: 0.06,
          attack: 0.2, shape: "hold", sustain: 0.6, release: 0.8, filter: { freq: 600, to: 2400 } });
      },
    },
    tether: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const top = near(music, 51);
        return tone(ctx, out, { t, dur: 0.6, freq: hz(top), to: hz(top - 12), wave: "sawtooth", gain: 0.12, vibrato: 60, vibratoRate: 14,
          filter: { freq: 1400, q: 5 } });
      },
    },
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t) => noise(ctx, out, { t, dur: 0.3, gain: 0.15, mode: "white", filter: "bandpass", freq: 3000, freqTo: 500, q: 3 }),
    },
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.08, freq: 880, wave: "sine", gain: 0.08 }),
    },
  },
};
