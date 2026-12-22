import { arpeggio, fm, noise, noiseLoop, tone } from "../synth.js";
import { JINGLES } from "../music.js";
import { below, chordNotes, clamp01, hz, letterFigure, near, noteFor, onBeat, rootNote, steps, weight } from "../key.js";

// Industrial: distorted kicks, clanking metal, a grinding bass, and glitchy
// stutters, all through bit-crushed grit. Effects are clanks, shrieks, and
// crunchy, stuttering blasts, in the music's key. Glitches stutter in time
// with it, and wall kills, arrivals, and jingles land on its beat.

// A metal hit: inharmonic FM, short and bright.
const clank = (ctx, out, { t, freq, gain, dur = 0.25 }) => fm(ctx, out, { t, dur, freq, ratio: 1.41, index: 5, indexTo: 0.5, gain });

// A stutter: one sound retriggered in quick, shortening bursts, cycling through `freqs`.
function stutter(ctx, out, { t, count = 6, gap = 0.03, gain = 0.2, freqs }) {
  let end = t;
  for (let i = 0; i < count; i++) {
    end = Math.max(end, noise(ctx, out, { t: t + i * gap, dur: gap * 0.7, gain: gain * (1 - i / (count + 2)), mode: i % 2 ? "short" : "long",
      rate: 0.5, filter: "bandpass", freq: freqs[i % freqs.length], q: 2 }));
  }
  return end;
}

// The effects' glitches lock to the music: bursts a quarter of a sixteenth
// apart (or `division` sixteenths), on chord tones from `midi` up.
const glitch = (ctx, out, music, { t, count, division = 0.25, gain, midi }) => stutter(ctx, out, { t, count, gain,
  gap: steps(music, division, division * 0.12), freqs: chordNotes(music, midi, 3).map(hz) });

const BASS = {
  chug: "R . R . R . R . R . R . R . F .",
  grind: "R R R . R R R . R R F . R R O .",
  drive: "R R O R R R O R R R O R F F O R",
};
const DRUMS = {
  slow: "k . . . m . . . k . k . m . . .",
  beat: "k . h . s . h m k . k h s . h .",
  drive: "kh h kh h sh h kh m kh h kh h sh m kh g",
  fill: "k . h . s . h . k . s . g . g g",
};
const RIFF = "1 - - 1 - - 2 - 1 - - 1 - 3 - 2";

function flight({ riff = RIFF } = {}) {
  return [
    { voice: "bass", pattern: BASS.chug, to: 1 },
    { voice: "bass", pattern: BASS.grind, from: 2, to: 2 },
    { voice: "bass", pattern: BASS.drive, from: 3 },
    { voice: "drums", pattern: DRUMS.slow, to: 0 },
    { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, from: 1, to: 2 },
    { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 3 },
    { voice: "arp", pattern: riff, from: 2 },
  ];
}

export default {
  id: "industrial",
  name: "Industrial",
  blurb: "distorted drums, metal clanks, and glitches",
  key: { root: 4, intervals: [0, 3, 7] },
  chains: {
    music: [{ type: "drive", amount: 2.4 }, { type: "crush", bits: 7 }, { type: "lowpass", freq: 7500 },
      { type: "reverb", seconds: 1.2, decay: 4, wet: 0.14 }, { type: "gain", value: 0.5 }],
    sfx: [{ type: "drive", amount: 1.8 }, { type: "crush", bits: 6 }, { type: "lowpass", freq: 9000 }, { type: "gain", value: 0.75 }],
  },
  instruments: {
    bass: (ctx, out, { t, dur, stepSeconds, freq }) => tone(ctx, out, { t, dur: Math.max(stepSeconds * 0.8, dur * 0.9), freq, wave: "square",
      unison: 2, spread: 18, gain: 0.16, shape: "hold", sustain: 0.8, release: 0.02, filter: { freq: 900, to: 300, q: 3 } }),
    // The riff: metallic hits on chord tones.
    arp: (ctx, out, { t, freq }) => clank(ctx, out, { t, freq: freq * 2, gain: 0.07, dur: 0.18 }),
    lead: (ctx, out, { t, dur, freq }) => tone(ctx, out, { t, dur: dur * 0.9, freq, wave: "sawtooth", unison: 2, spread: 25, gain: 0.07,
      shape: "hold", sustain: 0.8, release: 0.03, filter: { freq: 2400, q: 4 } }),
  },
  drums: {
    k(ctx, out, t) {
      tone(ctx, out, { t, dur: 0.2, freq: 160, to: 40, slide: 0.06, wave: "sine", gain: 0.6, attack: 0.001 });
      noise(ctx, out, { t, dur: 0.02, gain: 0.16, mode: "short", rate: 0.5 });
    },
    s(ctx, out, t) {
      noise(ctx, out, { t, dur: 0.16, gain: 0.2, mode: "short", rate: 0.35, filter: "bandpass", freq: 2500, q: 0.8 });
      clank(ctx, out, { t, freq: 330, gain: 0.08, dur: 0.12 });
    },
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.03, gain: 0.05, mode: "short", rate: 1, filter: "highpass", freq: 6000 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.15, gain: 0.05, mode: "short", rate: 1, filter: "highpass", freq: 5000 }),
    m: (ctx, out, t) => clank(ctx, out, { t, freq: 520, gain: 0.1, dur: 0.22 }),
    g: (ctx, out, t) => stutter(ctx, out, { t, count: 4, gap: 0.022, gain: 0.12, freqs: [3000, 4200, 5400] }),
  },
  songs: {
    title: { bpm: 90, chords: ["Em", "Em", "C", "B"], parts: [
      { voice: "bass", pattern: "R . . . . . . . R . . . R . . ." },
      { voice: "drums", pattern: "k . . . m . . . . . k . m . . ." },
      { voice: "arp", pattern: "1 - - - - - 2 - - - - - 3 - - -" },
    ] },
    "flight-a": { bpm: 116, chords: ["Em", "Em", "C", "D", "Em", "Em", "C", "B"], parts: flight() },
    "flight-b": { bpm: 120, chords: ["Dm", "Dm", "Bb", "A", "Dm", "Dm", "Gm", "A"], parts: flight({ riff: "1 - 1 - 2 - - 1 - 1 - 3 - 2 - -" }) },
    "flight-c": { bpm: 112, chords: ["Am", "Am", "F", "E", "Am", "Am", "Dm", "E"], parts: flight({ riff: "3 - - 2 - - 1 - 3 - - 2 - 1 - -" }) },
    finale: { bpm: 128, chords: ["Cm", "Cm", "Ab", "G", "Cm", "Cm", "Db", "G"], parts: [
      { voice: "bass", pattern: BASS.grind, to: 2 },
      { voice: "bass", pattern: BASS.drive, from: 3 },
      { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, to: 1 },
      { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 2 },
      { voice: "arp", pattern: RIFF },
      { voice: "lead", from: 2, melody:
        "C5:4 r:2 C5:2 Eb5:4 D5:4 | C5:4 r:2 G4:2 C5:8 | Ab4:4 r:2 Ab4:2 C5:4 Eb5:4 | D5:8 B4:8 | " +
        "C5:4 r:2 C5:2 G5:4 F5:4 | Eb5:4 D5:4 C5:8 | Db5:4 r:2 Db5:2 F5:4 Ab5:4 | G5:8 B4:8" },
    ] },
    ...JINGLES,
  },
  engine: { level: 0.012, create: (ctx, out) => noiseLoop(ctx, out, { mode: "short", rate: 0.12, freq: 900, q: 2 }) },
  sounds: {
    // A clank on a chord tone, lower for heavier things and higher for harder hits.
    bump: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const level = 0.35 + 0.65 * clamp01(strength);
        if (other === "inspector") return glitch(ctx, out, music, { t, count: 5, division: 0.2, gain: 0.22 * level, midi: 90 });
        noise(ctx, out, { t, dur: 0.04, gain: 0.14 * level, mode: "short", rate: 0.4 });
        return clank(ctx, out, { t, freq: hz(noteFor(music, 58 + weight(other), strength, 3)), gain: 0.24 * level });
      },
    },
    knock: {
      cooldown: 0.07, voices: 2,
      play: (ctx, out, t, { strength, other = "ball_small" }, music) => clank(ctx, out, { t, freq: hz(near(music, 77 + weight(other))),
        gain: 0.04 + 0.07 * clamp01(strength), dur: 0.08 }),
    },
    // A glitching crunch, locked to the beat.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const at = onBeat(music, t);
        glitch(ctx, out, music, { t: at, count: weight(type) <= -4 ? 7 : 5, gain: 0.24, midi: 98 + weight(type) });
        return tone(ctx, out, { t: at, dur: 0.3, freq: hz(near(music, 62 + weight(type))), to: 40, wave: "square", gain: 0.14 });
      },
    },
    // A glitch now, and the letter's clanks in time from the next beat.
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { letter = "A" }, music) {
        glitch(ctx, out, music, { t, count: 3, division: 0.2, gain: 0.14, midi: 95 });
        const at = onBeat(music, t + 0.08);
        const gap = steps(music, 0.5, 0.07);
        let end = at;
        letterFigure(music, letter, 76).slice(0, 3).forEach((midi, i) => {
          end = Math.max(end, clank(ctx, out, { t: at + i * gap, freq: hz(midi), gain: 0.1, dur: 0.2 }));
        });
        return end;
      },
    },
    // Clanks in key and in time, on the beat; each letter has its own figure.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const at = onBeat(music, t);
        if (letter === "M") {
          tone(ctx, out, { t: at, dur: 0.2, freq: hz(rootNote(music, 45)), to: 40, wave: "sine", gain: 0.5 });
          return clank(ctx, out, { t: at, freq: hz(rootNote(music, 46)), gain: 0.25, dur: 0.6 });
        }
        if (letter === "S") {
          const low = near(music, 55);
          return tone(ctx, out, { t: at, dur: 0.4, freq: hz(low), to: hz(low + 36), wave: "square", gain: 0.1, filter: { freq: 800, to: 6000, q: 6 } });
        }
        const gap = steps(music, 0.5, 0.055);
        let end = at;
        letterFigure(music, letter, 64).forEach((midi, i) => {
          end = Math.max(end, clank(ctx, out, { t: at + i * gap, freq: hz(midi), gain: 0.13, dur: 0.25 }));
        });
        return end;
      },
    },
    // A glitch now, and a clank on the beat.
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        glitch(ctx, out, music, { t, count: 8, division: 1 / 6, gain: 0.12, midi: 107 });
        return clank(ctx, out, { t: onBeat(music, t + 0.18), freq: hz(near(music, 86)), gain: 0.12, dur: 0.4 });
      },
    },
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { type = "ball_small" }, music) {
        tone(ctx, out, { t: t + 0.35, dur: 0.2, freq: hz(rootNote(music, 43)), to: 35, wave: "sine", gain: 0.5 });
        return tone(ctx, out, { t, dur: 0.5, freq: hz(near(music, 77 + weight(type))), to: 40, wave: "square", gain: 0.12, vibrato: 120,
          vibratoRate: 30 });
      },
    },
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        glitch(ctx, out, music, { t, count: 8, gain: 0.14, midi: 79 });
        noise(ctx, out, { t: t + 0.25, dur: 0.4, gain: 0.28, mode: "long", rate: 0.2, rateTo: 0.05 });
        return clank(ctx, out, { t: t + 0.25, freq: hz(rootNote(music, 40)), gain: 0.3, dur: 0.8 });
      },
    },
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 1.2, gain: 0.4, mode: "long", rate: 0.3, rateTo: 0.03, filter: "lowpass", freq: 8000, freqTo: 200 });
        glitch(ctx, out, music, { t: t + 0.1, count: 8, division: 1 / 3, gain: 0.16, midi: 90 });
        tone(ctx, out, { t, dur: 0.25, freq: hz(rootNote(music, 48)), to: 35, wave: "sine", gain: 0.5 });
        return clank(ctx, out, { t, freq: hz(rootNote(music, 35)), gain: 0.25, dur: 1.2 });
      },
    },
    // Blasts down the chord, in time with the music.
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        let end = noise(ctx, out, { t, dur: 2.6, gain: 0.34, mode: "long", rate: 0.25, rateTo: 0.02, filter: "lowpass", freq: 7000, freqTo: 80 });
        const [low, mid, high] = chordNotes(music, 37, 3);
        for (const [sixteenths, midi] of [[0, mid], [3, low], [5, high], [8, below(music, low)]]) {
          const at = t + steps(music, sixteenths, sixteenths * 0.12);
          tone(ctx, out, { t: at, dur: 0.25, freq: hz(midi + 12), to: 35, wave: "sine", gain: 0.42 });
          glitch(ctx, out, music, { t: at, count: 5, division: 0.3, gain: 0.12, midi: midi + 53 });
          end = Math.max(end, clank(ctx, out, { t: at, freq: hz(midi), gain: 0.18, dur: 1 }));
        }
        return end;
      },
    },
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        if (type === "hole" || type === "magnet") return clank(ctx, out, { t, freq: hz(rootNote(music, 34)), gain: 0.3, dur: 1.2 });
        const midi = near(music, 76 + weight(type));
        return arpeggio(ctx, out, { t, notes: [midi, midi], step: steps(music, 0.5, 0.07), dur: 0.04, wave: "square", gain: 0.06 });
      },
    },
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => arpeggio(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 64, 4), step: steps(music, 0.5, 0.08),
        dur: 0.1, wave: "square", gain: 0.07, filter: { freq: 3000 } }),
    },
    // A glitch and a clank, on the beat.
    arrive: {
      cooldown: 0.06, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const at = onBeat(music, t);
        glitch(ctx, out, music, { t: at, count: 3, division: 1 / 6, gain: 0.1, midi: 102 });
        return clank(ctx, out, { t: at + steps(music, 0.5, 0.06), freq: hz(near(music, 67 + weight(type))), gain: 0.14 });
      },
    },
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play(ctx, out, t, data, music) {
        const at = onBeat(music, t);
        const root = rootNote(music, 64);
        const gap = steps(music, 1 / 3, 0.04);
        let end = at;
        for (const [i, midi] of [root, near(music, root + 6), root + 12].entries()) {
          end = Math.max(end, clank(ctx, out, { t: at + i * gap, freq: hz(midi), gain: 0.08, dur: 0.6 }));
        }
        return end;
      },
    },
    tether: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const top = near(music, 67);
        return tone(ctx, out, { t, dur: 0.3, freq: hz(top), to: hz(top - 12), wave: "square", gain: 0.1, vibrato: 90, vibratoRate: 25 });
      },
    },
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t) => stutter(ctx, out, { t, count: 3, gap: 0.02, gain: 0.08, freqs: [5000, 7000, 9000] }),
    },
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => clank(ctx, out, { t, freq: 1400, gain: 0.05, dur: 0.05 }),
    },
  },
};
