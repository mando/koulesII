import { arpeggio, chord, noise, noiseLoop, tone } from "../synth.js";
import { JINGLES } from "../music.js";
import { below, chordNotes, clamp01, hz, letterFigure, near, noteFor, onBeat, rootNote, weight } from "../key.js";

// Synthwave: pumping octave bass, lush detuned pads, a sparkling arpeggio,
// big gated snares, and a singing saw lead through chorus, echo, and reverb.
// Effects are analog synth: filter sweeps, laser zaps, and resonant swooshes,
// all in the music's key; letter and ship jingles land on its beat, and the
// echoes repeat in time with it.

const BASS = {
  pulse: "R . . . R . . . R . . . R . . .",
  octaves: "R O R O R O R O R O R O R O R O",
  drive: "R R O R R R O R R R O R R O R O",
};
const DRUMS = {
  half: "k . . . . . . . s . . . . . . .",
  beat: "k . h . s . h . k . h k s . h .",
  drive: "kh h h h sh h h h kh h kh h sh h h o",
  fill: "k . h . s . h . k . s . s s s s",
};
const ARP = "1 3 2 4 1 3 2 4 1 3 2 4 1 3 2 4";
const PAD = "C . . . . . . . . . . . . . . .";

function flight(lead, { arp = ARP } = {}) {
  return [
    { voice: "pad", pattern: PAD },
    { voice: "bass", pattern: BASS.pulse, to: 0 },
    { voice: "bass", pattern: BASS.octaves, from: 1, to: 2 },
    { voice: "bass", pattern: BASS.drive, from: 3 },
    { voice: "drums", pattern: DRUMS.half, to: 0 },
    { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, from: 1, to: 2 },
    { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 3 },
    { voice: "arp", pattern: arp, from: 1 },
    { voice: "lead", melody: lead, from: 2 },
  ];
}

export default {
  id: "synthwave",
  name: "Synthwave",
  blurb: "neon pads, octave bass, and analog zaps",
  key: { root: 9, intervals: [0, 3, 7] },
  chains: {
    music: [{ type: "chorus", rate: 0.4, depth: 0.004, wet: 0.5 }, { type: "delay", time: 0.32, steps: 3, feedback: 0.3, wet: 0.16 },
      { type: "reverb", seconds: 2.4, decay: 2.2, wet: 0.22 }],
    sfx: [{ type: "delay", time: 0.18, steps: 2, feedback: 0.25, wet: 0.12 }, { type: "reverb", seconds: 1.4, decay: 3, wet: 0.1 }],
  },
  instruments: {
    pad: (ctx, out, { t, dur, midis }) => chord(ctx, out, { t, notes: midis, dur: dur * 0.98, wave: "sawtooth", unison: 3, spread: 12,
      gain: 0.05, attack: 0.25, shape: "hold", sustain: 0.85, release: 0.4, filter: { freq: 1400 } }),
    bass: (ctx, out, { t, stepSeconds, freq }) => tone(ctx, out, { t, dur: stepSeconds * 0.9, freq, wave: "sawtooth", gain: 0.2,
      shape: "hold", sustain: 0.7, release: 0.02, filter: { freq: 1600, to: 260, slide: stepSeconds, q: 2 } }),
    arp: (ctx, out, { t, stepSeconds, freq }) => tone(ctx, out, { t, dur: stepSeconds * 0.8, freq: freq * 2, wave: "square", gain: 0.035,
      filter: { freq: 3200 } }),
    lead: (ctx, out, { t, dur, steps, freq }) => tone(ctx, out, { t, dur: dur * 0.95, freq, wave: "sawtooth", unison: 2, spread: 8, gain: 0.09,
      attack: 0.01, shape: "hold", sustain: 0.8, release: 0.08, filter: { freq: 2800 },
      vibrato: steps >= 4 ? 16 : 0, vibratoRate: 5, vibratoDelay: Math.min(0.2, dur * 0.4) }),
  },
  drums: {
    k(ctx, out, t) {
      tone(ctx, out, { t, dur: 0.22, freq: 120, to: 42, wave: "sine", gain: 0.6, attack: 0.001 });
      noise(ctx, out, { t, dur: 0.012, gain: 0.1, mode: "white", filter: "highpass", freq: 4000 });
    },
    // A big snare with a gated tail.
    s(ctx, out, t) {
      noise(ctx, out, { t, dur: 0.26, gain: 0.2, mode: "white", filter: "bandpass", freq: 1800, q: 0.6, shape: "hold", sustain: 0.6, release: 0.01 });
      tone(ctx, out, { t, dur: 0.1, freq: 220, to: 160, wave: "triangle", gain: 0.25 });
    },
    h: (ctx, out, t) => noise(ctx, out, { t, dur: 0.035, gain: 0.05, mode: "white", filter: "highpass", freq: 8000 }),
    o: (ctx, out, t) => noise(ctx, out, { t, dur: 0.22, gain: 0.045, mode: "white", filter: "highpass", freq: 7000 }),
  },
  songs: {
    title: { bpm: 96, chords: ["Am", "F", "C", "G", "Am", "F", "Dm", "Esus4"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "bass", pattern: BASS.pulse },
      { voice: "arp", pattern: ARP },
      { voice: "drums", pattern: DRUMS.half },
      { voice: "lead", melody:
        "A4:6 C5:2 E5:8 | F5:6 E5:2 C5:8 | E5:6 G5:2 C6:4 B5:4 | G5:12 r:4 | " +
        "A5:4 G5:4 E5:4 C5:4 | F5:6 A5:2 C6:8 | D6:4 C6:4 A5:4 F5:4 | E5:8 G#5:8" },
    ] },
    "flight-a": { bpm: 112, chords: ["Am", "Am", "F", "G", "Am", "Am", "Dm", "E"], parts: flight(
      "E5:4 A5:4 B5:2 C6:6 | B5:4 A5:4 E5:8 | F5:4 A5:4 C6:4 F6:4 | D6:8 B5:8 | " +
      "C6:4 B5:4 A5:4 E5:4 | A5:6 B5:2 C6:4 E6:4 | D6:4 C6:2 A5:2 F5:4 D5:4 | E5:4 G#5:4 B5:8") },
    "flight-b": { bpm: 116, chords: ["Dm", "Bb", "F", "C", "Dm", "Bb", "Gm", "A"], parts: flight(
      "D5:4 F5:4 A5:8 | Bb5:4 A5:4 F5:8 | C6:4 A5:4 F5:4 C5:4 | E5:8 G5:8 | " +
      "A5:6 G5:2 F5:4 D5:4 | F5:4 Bb5:4 D6:8 | D6:4 C6:4 Bb5:4 G5:4 | A5:4 C#6:4 E6:8", { arp: "1 2 3 2 4 3 2 3 1 2 3 2 4 3 2 3" }) },
    "flight-c": { bpm: 108, chords: ["Em", "C", "G", "D", "Em", "C", "Am", "B"], parts: flight(
      "B4:4 E5:4 G5:4 B5:4 | C6:8 G5:8 | D6:4 B5:4 G5:4 D5:4 | F#5:8 A5:8 | " +
      "G5:4 F#5:4 E5:4 B4:4 | E5:4 G5:4 C6:8 | C6:4 B5:4 A5:4 E5:4 | D#5:4 F#5:4 B5:8") },
    finale: { bpm: 124, chords: ["Cm", "Cm", "Ab", "Bb", "Cm", "Cm", "Db", "G"], parts: [
      { voice: "pad", pattern: PAD },
      { voice: "bass", pattern: BASS.octaves, to: 2 },
      { voice: "bass", pattern: BASS.drive, from: 3 },
      { voice: "drums", pattern: DRUMS.beat, fill: DRUMS.fill, to: 2 },
      { voice: "drums", pattern: DRUMS.drive, fill: DRUMS.fill, from: 3 },
      { voice: "arp", pattern: ARP },
      { voice: "lead", from: 2, melody:
        "C5:4 Eb5:4 G5:4 C6:4 | Bb5:4 G5:4 Eb5:8 | Ab5:4 C6:4 Eb6:8 | D6:8 Bb5:8 | " +
        "C6:4 G5:4 Eb5:4 G5:4 | C6:6 D6:2 Eb6:8 | Db6:4 Ab5:4 F5:4 Db5:4 | D5:4 G5:4 B5:8" },
    ] },
    ...JINGLES,
  },
  engine: { level: 0.12, create: (ctx, out) => noiseLoop(ctx, out, { mode: "white", freq: 500, q: 3 }) },
  sounds: {
    // A filtered saw blip that closes as it falls, from a chord tone picked by how hard it hit.
    bump: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const level = 0.35 + 0.65 * clamp01(strength);
        if (other === "inspector") {
          const low = rootNote(music, 48);
          return tone(ctx, out, { t, dur: 0.25, freq: hz(low), to: hz(low + 24), slide: 0.08, wave: "sawtooth", gain: 0.2 * level,
            vibrato: 40, vibratoRate: 18, filter: { freq: 3000, q: 6 } });
        }
        const midi = noteFor(music, 65 + weight(other), strength, 4);
        return tone(ctx, out, { t, dur: 0.12, freq: hz(midi), to: hz(midi - 24), wave: "sawtooth", gain: 0.26 * level,
          filter: { freq: 4000, to: 300, q: 6 } });
      },
    },
    knock: {
      cooldown: 0.07, voices: 2,
      play(ctx, out, t, { strength, other = "ball_small" }, music) {
        const midi = near(music, 81 + weight(other));
        return tone(ctx, out, { t, dur: 0.05, freq: hz(midi), to: hz(below(music, midi)), wave: "square", gain: 0.04 + 0.06 * clamp01(strength),
          filter: { freq: 2500 } });
      },
    },
    // A laser zap from a chord tone and a resonant noise sweep.
    wallKill: {
      cooldown: 0.03, voices: 4,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const top = near(music, 88 + weight(type));
        noise(ctx, out, { t, dur: 0.35, gain: 0.26, mode: "white", filter: "bandpass", freq: hz(top) * 3.5, freqTo: 200, q: 5 });
        return tone(ctx, out, { t, dur: 0.25, freq: hz(top), to: hz(top - 48), wave: "sawtooth", gain: 0.16, filter: { freq: 5000, q: 3 } });
      },
    },
    // A light hit now, and the letter's arpeggio on the next beat.
    letterReturn: {
      cooldown: 0.04, voices: 3,
      play(ctx, out, t, { letter = "A" }, music) {
        const hit = near(music, 74);
        tone(ctx, out, { t, dur: 0.1, freq: hz(hit), to: hz(hit - 24), wave: "sawtooth", gain: 0.12, filter: { freq: 2000 } });
        return arpeggio(ctx, out, { t: onBeat(music, t + 0.06), notes: letterFigure(music, letter, 69), step: 0.07, dur: 0.12,
          wave: "square", gain: 0.08, filter: { freq: 3500 } });
      },
    },
    // A chord swell and an arpeggio in key, on the beat; each letter has its own figure.
    letter: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, { letter = "A" }, music) {
        const at = onBeat(music, t);
        const notes = letterFigure(music, letter, 69);
        if (letter === "M") tone(ctx, out, { t: at, dur: 0.18, freq: hz(rootNote(music, 43)), to: 45, wave: "sine", gain: 0.5 });
        if (letter === "S") {
          const low = near(music, 57);
          return tone(ctx, out, { t: at, dur: 0.45, freq: hz(low), to: hz(low + 36), slide: 0.35, wave: "sawtooth", unison: 2, gain: 0.12,
            filter: { freq: 800, to: 6000, slide: 0.35, q: 4 } });
        }
        chord(ctx, out, { t: at, notes: notes.slice(0, 3).map((midi) => midi - 12), wave: "sawtooth", unison: 2, dur: 0.6, gain: 0.05,
          shape: "hold", sustain: 0.5, release: 0.2, filter: { freq: 900, to: 4000, slide: 0.3 } });
        return arpeggio(ctx, out, { t: at, notes: [...notes, notes[0] + 12], step: 0.05, dur: 0.1, wave: "square", gain: 0.1, filter: { freq: 5000 } });
      },
    },
    // A rising sweep now, and a ka-ching on the beat.
    steal: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const low = rootNote(music, 50);
        tone(ctx, out, { t, dur: 0.25, freq: hz(low), to: hz(low + 36), wave: "sawtooth", gain: 0.12, filter: { freq: 500, to: 6000, q: 6 } });
        return arpeggio(ctx, out, { t: onBeat(music, t + 0.22), notes: chordNotes(music, 93, 2), step: 0.07, dur: 0.15, wave: "square", gain: 0.08 });
      },
    },
    swallow: {
      cooldown: 0.05, voices: 3,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const top = near(music, 81 + weight(type));
        tone(ctx, out, { t: t + 0.45, dur: 0.2, freq: hz(rootNote(music, 43)), to: 40, wave: "sine", gain: 0.5 });
        return tone(ctx, out, { t, dur: 0.55, freq: hz(top), to: hz(top - 48), wave: "sawtooth", gain: 0.14, shape: "hold", sustain: 0.5,
          vibrato: 80, vibratoRate: 20, filter: { freq: 4000, to: 200, q: 8 } });
      },
    },
    collapse: {
      cooldown: 0.05, voices: 2,
      play(ctx, out, t, data, music) {
        const root = rootNote(music, 38);
        tone(ctx, out, { t, dur: 0.25, freq: hz(root), to: hz(root + 36), wave: "sawtooth", gain: 0.12, shape: "hold", sustain: 1,
          filter: { freq: 300, to: 5000, q: 8 } });
        noise(ctx, out, { t: t + 0.25, dur: 0.4, gain: 0.28, mode: "white", filter: "lowpass", freq: 6000, freqTo: 100 });
        return tone(ctx, out, { t: t + 0.25, dur: 0.25, freq: hz(rootNote(music, 46)), to: 40, wave: "sine", gain: 0.5 });
      },
    },
    shipExplode: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        noise(ctx, out, { t, dur: 1.3, gain: 0.4, mode: "white", filter: "lowpass", freq: 8000, freqTo: 120, q: 4 });
        tone(ctx, out, { t, dur: 0.3, freq: hz(rootNote(music, 45)), to: 35, wave: "sine", gain: 0.42 });
        return tone(ctx, out, { t, dur: 0.9, freq: hz(near(music, 74)), to: 30, wave: "sawtooth", unison: 3, spread: 30, gain: 0.14,
          filter: { freq: 3000, to: 150 } });
      },
    },
    // A chain of blasts, each from a chord tone.
    appleExplode: {
      cooldown: 1, voices: 1,
      play(ctx, out, t, data, music) {
        let end = noise(ctx, out, { t, dur: 2.8, gain: 0.36, mode: "white", filter: "lowpass", freq: 7000, freqTo: 60, q: 3 });
        const [low, mid, high] = chordNotes(music, 71, 3);
        for (const [delay, midi] of [[0, mid], [0.3, low], [0.65, high], [1.05, below(music, low)]]) {
          tone(ctx, out, { t: t + delay, dur: 0.3, freq: hz(midi - 24), to: 35, wave: "sine", gain: 0.42 });
          end = Math.max(end, tone(ctx, out, { t: t + delay, dur: 0.7, freq: hz(midi), to: 30, wave: "sawtooth", unison: 2, spread: 25,
            gain: 0.1, filter: { freq: 3000, to: 150 } }));
        }
        return end;
      },
    },
    warn: {
      cooldown: 0.12, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        if (type === "hole" || type === "magnet") {
          const root = hz(rootNote(music, 31));
          return tone(ctx, out, { t, dur: 0.7, freq: root, to: root * 0.91, wave: "sawtooth", unison: 3, spread: 20, gain: 0.16,
            filter: { freq: 200, to: 900, q: 6 } });
        }
        const tones = chordNotes(music, 69 + weight(type), 3);
        return arpeggio(ctx, out, { t, notes: [tones[0], tones[2]], step: 0.07, dur: 0.07, wave: "square", gain: 0.07, filter: { freq: 3000 } });
      },
    },
    shipWarn: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => arpeggio(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 69, 4), step: 0.08, dur: 0.14,
        wave: "sawtooth", unison: 2, gain: 0.09, filter: { freq: 3000 } }),
    },
    arrive: {
      cooldown: 0.06, voices: 2,
      play(ctx, out, t, { type = "ball_small" }, music) {
        const low = near(music, 55 + weight(type));
        return tone(ctx, out, { t, dur: 0.12, freq: hz(low), to: hz(low + 24), wave: "sawtooth", gain: 0.1, filter: { freq: 400, to: 5000, q: 8 } });
      },
    },
    shipArrive: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t, data, music) => chord(ctx, out, { t: onBeat(music, t), notes: chordNotes(music, 57, 5), wave: "sawtooth", unison: 3,
        spread: 12, dur: 0.6, gain: 0.04, shape: "hold", sustain: 0.6, release: 0.4, filter: { freq: 600, to: 5000, slide: 0.4 } }),
    },
    tether: {
      cooldown: 0.1, voices: 1,
      play(ctx, out, t, data, music) {
        const top = near(music, 67);
        return tone(ctx, out, { t, dur: 0.35, freq: hz(top), to: hz(top - 12), wave: "sawtooth", gain: 0.12, vibrato: 70, vibratoRate: 16,
          filter: { freq: 2400, q: 8 } });
      },
    },
    shieldDrop: {
      cooldown: 0.2, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.1, freq: 1800, to: 500, wave: "sawtooth", gain: 0.06, filter: { freq: 4000 } }),
    },
    ui: {
      cooldown: 0.03, voices: 1,
      play: (ctx, out, t) => tone(ctx, out, { t, dur: 0.04, freq: 1320, wave: "square", gain: 0.06, filter: { freq: 3000 } }),
    },
  },
};
