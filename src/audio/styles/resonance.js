import { chord, fm, midiFrequency, noise, noiseLoop, tone } from "../synth.js";
import { chordTones, pentatonic } from "../music.js";
import { WORLD } from "../../game/world.js";

// Resonance: generative physics music. A slow drone and pad hold the harmony,
// and the game plays the melody over it. Every bump strikes a note from a
// scale that fits the current chord, pitched by where it happens (low on the
// left, high on the right) and how heavy the Koule is; holes ring gongs and
// letters chime. No two sectors sound the same.

const WEIGHT = { ball_small: 0, ball_large: -12, lunatic: 12, inspector: -5, apple: -24, rocket: 0, magnet: -12, hole: -24 };
const clamp01 = (value) => Math.min(1, Math.max(0, value ?? 0.5));
const SCALE_NOTES = 10;

/** The note a collision plays: across two octaves of the chord's scale by position, shifted by weight. */
export function collisionNote(harmony, x = WORLD.width / 2, type = "ball_small") {
  const tones = pentatonic(harmony, 60 + (WEIGHT[type] ?? 0), SCALE_NOTES);
  const index = Math.round(clamp01(x / WORLD.width) * (tones.length - 1));
  return tones[index];
}

// A struck mallet: a sine with a brief bright overtone, like a kalimba or marimba bar.
function mallet(ctx, out, { t, midi, gain, dur = 1.1 }) {
  const freq = midiFrequency(midi);
  fm(ctx, out, { t, dur: dur * 0.25, freq, ratio: 4, index: 0.6, gain: gain * 0.4 });
  return tone(ctx, out, { t, dur, freq, wave: "sine", gain, attack: 0.003 });
}

// A gong: inharmonic FM with a long shimmer two octaves up.
function gong(ctx, out, { t, midi, gain, dur = 4 }) {
  const freq = midiFrequency(midi);
  fm(ctx, out, { t, dur: dur * 0.6, freq: midiFrequency(midi + 24), ratio: 1.41, index: 1.2, gain: gain * 0.3 });
  return fm(ctx, out, { t, dur, freq, ratio: 1.41, index: 3.5, indexTo: 0.4, gain, attack: 0.01, vibrato: 6, vibratoRate: 3 });
}

const chime = (ctx, out, { t, midi, gain, dur = 2.2 }) => fm(ctx, out, { t, dur, freq: midiFrequency(midi), ratio: 3.01, index: 1.4, gain });

const DRONE = "R . . . . . . . . . . . . . . .";
const PAD = "C . . . . . . . . . . . . . . .";
const PULSE = "1 - - - 3 - - - 2 - - - 3 - - -";
const PULSE_QUICK = "1 - 3 - 2 - 3 - 1 - 3 - 4 - 3 -";
const GLINT = "- - - - - - 5 - - - - - - - - 4";

function layers({ pulse = PULSE } = {}) {
  return [
    { voice: "drone", pattern: DRONE },
    { voice: "pad", pattern: PAD },
    { voice: "pulse", pattern: pulse, from: 1, to: 2 },
    { voice: "pulse", pattern: PULSE_QUICK, from: 3 },
    { voice: "bell", pattern: GLINT, from: 2 },
    { voice: "drums", pattern: "k . . . . . . . k . . . . . . .", from: 3 },
  ];
}

export default {
  id: "resonance",
  name: "Resonance",
  blurb: "a drone your collisions play in tune with",
  key: { root: 2, intervals: [0, 3, 7] },
  chains: {
    music: [{ type: "reverb", seconds: 4, decay: 2.2, wet: 0.4 }],
    sfx: [{ type: "delay", time: 0.45, steps: 2, feedback: 0.3, wet: 0.14, tone: 2000 }, { type: "reverb", seconds: 3.5, decay: 2.4, wet: 0.3 }],
  },
  instruments: {
    drone: (ctx, out, { t, dur, freq }) => {
      tone(ctx, out, { t, dur, freq: freq * 1.5, wave: "sine", gain: 0.06, attack: 1, shape: "hold", sustain: 0.9, release: 1.2 });
      return tone(ctx, out, { t, dur, freq, wave: "triangle", gain: 0.16, attack: 1, shape: "hold", sustain: 0.9, release: 1.2 });
    },
    pad: (ctx, out, { t, dur, midis }) => chord(ctx, out, { t, notes: midis.map((midi) => midi + 12), dur, wave: "sine", gain: 0.035,
      attack: dur * 0.4, shape: "hold", sustain: 0.8, release: 1.5, vibrato: 5, vibratoRate: 0.3 }),
    pulse: (ctx, out, { t, midi }) => mallet(ctx, out, { t, midi, gain: 0.08 }),
    bell: (ctx, out, { t, midi, opts }) => chime(ctx, out, { t, midi: midi + 12, gain: opts.gain ?? 0.04 }),
    arp: (ctx, out, { t, midi }) => mallet(ctx, out, { t, midi: midi + 12, gain: 0.08, dur: 0.8 }),
    lead: (ctx, out, { t, midi }) => chime(ctx, out, { t, midi, gain: 0.07 }),
    bass: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur, freq, wave: "sine", gain: 0.25, attack: 0.02, shape: "hold", sustain: 0.8, release: 0.4 }),
  },
  drums: {
    k: (ctx, out, t) => tone(ctx, out, { t, dur: 0.4, freq: 65, to: 40, wave: "sine", gain: 0.4 }),
    s: (ctx, out, t) => noise(ctx, out, { t, dur: 0.4, gain: 0.06, mode: "white", filter: "bandpass", freq: 2000, q: 1 }),
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.05, gain: 0.03, mode: "white", filter: "highpass", freq: 7000 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.5, gain: 0.03, mode: "white", filter: "highpass", freq: 6000 }),
  },
  songs: {
    title: { bpm: 60, chords: ["Dm", "Bb", "F", "C"], parts: [
      { voice: "drone", pattern: DRONE },
      { voice: "pad", pattern: PAD },
      { voice: "bell", pattern: "1 - - - - - - - - - 3 - - - - -" },
    ] },
    "flight-a": { bpm: 64, chords: ["Dm", "Dm", "Bb", "C", "Dm", "Dm", "Gm", "A"], parts: layers() },
    "flight-b": { bpm: 62, chords: ["Em", "C", "Em", "D", "Em", "C", "Am", "B"], parts: layers({ pulse: "1 - - 3 - - 2 - - - 3 - - - - -" }) },
    "flight-c": { bpm: 66, chords: ["Am", "F", "G", "Em", "Am", "F", "Dm", "E"], parts: layers({ pulse: "3 - - - 1 - - - 4 - - - 2 - - -" }) },
    finale: { bpm: 70, chords: ["Cm", "Cm", "Ab", "G", "Cm", "Cm", "Db", "G"], parts: [
      { voice: "drone", pattern: DRONE },
      { voice: "pad", pattern: PAD },
      { voice: "pulse", pattern: PULSE_QUICK },
      { voice: "bell", pattern: GLINT },
      { voice: "drums", pattern: "k . . . . . . . k . . . k . . .", from: 3 },
    ] },
    launch: { bpm: 90, loop: false, chords: ["D"], parts: [
      { voice: "pulse", pattern: "1 - 2 - 3 - 4 - 5 - 6 - - - - -" },
      { voice: "drone", pattern: DRONE },
    ] },
    clear: { bpm: 84, loop: false, chords: ["F", "C"], parts: [
      { voice: "bell", pattern: ["1 - 2 - 3 - 4 - 5 - 6 - - - - -", "4 - - - - - - - - - - - - - - -"], opts: { gain: 0.12 } },
      { voice: "pad", pattern: PAD },
    ] },
    lost: { bpm: 60, loop: false, chords: ["Dm", "Bbm"], parts: [
      { voice: "pulse", pattern: ["4 - - - 3 - - - 2 - - - 1 - - -", "1 - - - - - - - - - - - - - - -"] },
      { voice: "drone", pattern: DRONE },
    ] },
    complete: { bpm: 76, loop: false, chords: ["D", "G", "A", "D"], parts: [
      { voice: "bell", pattern: ["1 - 2 - 3 - 5 - 4 - 3 - 2 - - -", "1 - 2 - 3 - 5 - 4 - 3 - 2 - - -", "1 - 3 - 5 - 6 - 5 - 3 - - - - -",
        "1 - - - - - - - - - - - - - - -"], opts: { gain: 0.1 } },
      { voice: "pulse", pattern: PULSE },
      { voice: "pad", pattern: PAD },
      { voice: "drone", pattern: DRONE },
    ] },
  },
  // A breath of air, tuned near the drone.
  engine: { level: 0.34, create: (ctx, out) => noiseLoop(ctx, out, { mode: "white", filter: "bandpass", freq: 300, q: 4 }) },
  sounds: {
    // The ship striking a note: louder and brighter for harder hits.
    bump: {
      cooldown: 0.05, voices: 4,
      play(ctx, out, t, { strength, other = "ball_small", x }, music) {
        const midi = collisionNote(music.harmony(), x, other);
        const level = 0.3 + 0.7 * clamp01(strength);
        if (other === "inspector") {
          const end = mallet(ctx, out, { t, midi, gain: 0.25 * level });
          // Thrown back: a second note about a fifth up the scale.
          const [answer] = pentatonic(music.harmony(), midi + 6, 1);
          return Math.max(end, mallet(ctx, out, { t: t + 0.09, midi: answer, gain: 0.18 * level }));
        }
        if (clamp01(strength) > 0.7) chime(ctx, out, { t, midi: midi + 12, gain: 0.06 * level });
        return mallet(ctx, out, { t, midi, gain: 0.3 * level });
      },
    },
    // Koules knocking each other: quieter notes, an octave up.
    knock: {
      cooldown: 0.06, voices: 3,
      play: (ctx, out, t, { strength, other = "ball_small", x }, music) => mallet(ctx, out, { t, midi: collisionNote(music.harmony(), x, other) + 12,
        gain: 0.05 + 0.1 * clamp01(strength), dur: 0.7 }),
    },
    // A Koule lost to the wall: a deep note on the chord's root and a puff.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const [root] = chordTones(music.harmony(), 36 + Math.max(0, (WEIGHT[type] ?? 0) + 12), 1);
        noise(ctx, out, { t, dur: 0.4, gain: 0.14, mode: "white", filter: "lowpass", freq: 1500, freqTo: 200 });
        return mallet(ctx, out, { t, midi: root, gain: 0.45, dur: 1.8 });
      },
    },
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { x }, music) {
        const midi = collisionNote(music.harmony(), x);
        mallet(ctx, out, { t, midi: midi - 12, gain: 0.3 });
        return chime(ctx, out, { t: t + 0.08, midi: midi + 12, gain: 0.08 });
      },
    },
    // Letters chime the chord, each with its own figure.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const tones = pentatonic(music.harmony(), 72, 8);
        const figure = { A: [0, 2, 4], M: [0, 1, 2], T: [4, 3, 2, 0], G: [0, 2, 4, 5, 7], S: [1, 3, 5, 7] }[letter] ?? [0, 2, 4];
        if (letter === "M") gong(ctx, out, { t, midi: tones[0] - 24, gain: 0.12, dur: 2.5 });
        let end = t;
        figure.forEach((index, step) => {
          end = Math.max(end, chime(ctx, out, { t: t + step * 0.09, midi: tones[index], gain: 0.09 }));
        });
        return end;
      },
    },
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const tones = pentatonic(music.harmony(), 60, 10);
        let end = t;
        tones.forEach((midi, i) => {
          end = Math.max(end, mallet(ctx, out, { t: t + i * 0.035, midi, gain: 0.1, dur: 0.6 }));
        });
        return end;
      },
    },
    // A black hole rings a gong on the chord's root.
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, data, music) {
        const [root] = chordTones(music.harmony(), 36, 1);
        noise(ctx, out, { t, dur: 0.6, gain: 0.1, mode: "white", filter: "bandpass", freq: 1500, freqTo: 100, q: 3 });
        return gong(ctx, out, { t: t + 0.15, midi: root, gain: 0.3 });
      },
    },
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        const [root, , fifth] = chordTones(music.harmony(), 36, 3);
        tone(ctx, out, { t, dur: 0.4, freq: midiFrequency(root + 24), to: midiFrequency(root + 36), wave: "sine", gain: 0.08, attack: 0.35, shape: "hold", sustain: 1 });
        gong(ctx, out, { t: t + 0.4, midi: fifth, gain: 0.2 });
        return gong(ctx, out, { t: t + 0.4, midi: root, gain: 0.25 });
      },
    },
    // The ship lost: a low gong cluster under a rush of air.
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const [root] = chordTones(music.harmony(), 28, 1);
        noise(ctx, out, { t, dur: 1.6, gain: 0.35, mode: "white", filter: "lowpass", freq: 4000, freqTo: 80 });
        tone(ctx, out, { t, dur: 0.6, freq: midiFrequency(root + 12), to: 35, wave: "sine", gain: 0.45 });
        // The tritone above the root makes the cluster: the one deliberate clash.
        gong(ctx, out, { t, midi: root + 6, gain: 0.12, dur: 3 });
        return gong(ctx, out, { t, midi: root, gain: 0.3, dur: 4 });
      },
    },
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        const tones = chordTones(music.harmony(), 28, 4);
        let end = noise(ctx, out, { t, dur: 3, gain: 0.32, mode: "white", filter: "lowpass", freq: 4000, freqTo: 50 });
        tones.forEach((midi, i) => {
          tone(ctx, out, { t: t + i * 0.35, dur: 0.6, freq: midiFrequency(midi + 12), to: 35, wave: "sine", gain: 0.36 });
          end = Math.max(end, gong(ctx, out, { t: t + i * 0.35, midi, gain: 0.18, dur: 5 }));
        });
        return end;
      },
    },
    // Something about to arrive: a soft swell on a chord tone.
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small", x }, music) {
        if (type === "hole" || type === "magnet") {
          const [root] = chordTones(music.harmony(), 36, 1);
          return gong(ctx, out, { t, midi: root, gain: 0.16, dur: 3 });
        }
        const midi = collisionNote(music.harmony(), x, type);
        return tone(ctx, out, { t, dur: 0.7, freq: midiFrequency(midi), wave: "sine", gain: 0.08, attack: 0.5 });
      },
    },
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play(ctx, out, t, data, music) {
        const tones = pentatonic(music.harmony(), 67, 4);
        let end = t;
        tones.forEach((midi, i) => {
          end = Math.max(end, chime(ctx, out, { t: t + i * 0.12, midi, gain: 0.07 }));
        });
        return end;
      },
    },
    arrive: {
      cooldown: 0.06, voices: 2,
      play: (ctx, out, t, { type = "ball_small", x }, music) => mallet(ctx, out, { t, midi: collisionNote(music.harmony(), x, type),
        gain: 0.18, dur: 0.6 }),
    },
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => chord(ctx, out, { t, notes: chordTones(music.harmony(), 60, 4), strum: 0.04, play: fm, dur: 2,
        ratio: 3.01, index: 1, gain: 0.06 }),
    },
    tether: {
      cooldown: 0.1, voices: 1,
      play: (ctx, out, t, { x }, music) => {
        const midi = collisionNote(music.harmony(), x);
        return tone(ctx, out, { t, dur: 0.8, freq: midiFrequency(midi), to: midiFrequency(midi - 5), wave: "triangle", gain: 0.12, vibrato: 40, vibratoRate: 9 });
      },
    },
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => chime(ctx, out, { t, midi: chordTones(music.harmony(), 84, 1)[0], gain: 0.05, dur: 1 }),
    },
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => mallet(ctx, out, { t, midi: 84, gain: 0.08, dur: 0.3 }),
    },
  },
};
