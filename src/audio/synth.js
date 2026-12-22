// Synth voices shared by every soundtrack's effects and music: oscillators
// (including chip-style pulse waves at any duty cycle), detuned unison stacks,
// per-note filters, FM bells and keys, and noise, either from a 15-bit shift
// register like an 8-bit sound chip or smooth white noise. Everything works
// with any BaseAudioContext, so sounds can also be rendered offline.

const NOISE_RATE = 48000;
const SILENT = 0.0001;
const caches = new WeakMap();

function cacheFor(ctx) {
  let cache = caches.get(ctx);
  if (!cache) {
    cache = { waves: new Map(), noise: new Map() };
    caches.set(ctx, cache);
  }
  return cache;
}

/** A band-limited pulse wave with the given duty cycle (0–1). */
export function pulseWave(ctx, duty) {
  const { waves } = cacheFor(ctx);
  if (!waves.has(duty)) {
    const harmonics = 64;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) real[n] = 2 / (n * Math.PI) * Math.sin(n * Math.PI * duty);
    waves.set(duty, ctx.createPeriodicWave(real, imag));
  }
  return waves.get(duty);
}

/** A small seeded generator, so noise and impulses are the same every time. */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Noise buffers. "long" is a shift register's hiss; "short" repeats every 93
 * steps for a metallic buzz; "white" is smooth. Each loops cleanly. Playing
 * chip noise slower than 1 holds each step longer, for a crunchier sound.
 */
export function noiseBuffer(ctx, mode = "long") {
  const { noise } = cacheFor(ctx);
  if (!noise.has(mode)) {
    const length = mode === "short" ? 93 * 64 : mode === "white" ? NOISE_RATE * 2 : 32767;
    const buffer = ctx.createBuffer(1, length, NOISE_RATE);
    const data = buffer.getChannelData(0);
    if (mode === "white") {
      const random = seededRandom(7);
      for (let i = 0; i < length; i++) data[i] = random() * 2 - 1;
    } else {
      const tap = mode === "short" ? 6 : 1;
      let register = 1;
      for (let i = 0; i < length; i++) {
        const feedback = (register ^ (register >> tap)) & 1;
        register = (register >> 1) | (feedback << 14);
        data[i] = register & 1 ? 1 : -1;
      }
    }
    noise.set(mode, buffer);
  }
  return noise.get(mode);
}

export const midiFrequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

function envelope(ctx, out, { t, dur, gain, attack = 0.002, release = 0.02, shape = "decay", sustain = 0.7 }) {
  const amp = ctx.createGain();
  const peak = Math.max(gain, SILENT * 2);
  const length = Math.max(dur, attack + 0.005);
  amp.gain.setValueAtTime(SILENT, t);
  amp.gain.linearRampToValueAtTime(peak, t + attack);
  if (shape === "decay") {
    // Punchy: straight down to silence over the note.
    amp.gain.exponentialRampToValueAtTime(SILENT, t + length);
  } else {
    // Held notes sag toward the sustain level, then release when the note ends.
    amp.gain.exponentialRampToValueAtTime(Math.max(peak * sustain, SILENT * 2), t + length);
    amp.gain.linearRampToValueAtTime(0, t + length + release);
  }
  amp.connect(out);
  return { amp, end: t + length + (shape === "decay" ? 0 : release) + 0.02 };
}

// An optional per-note filter, which can sweep over `slide` seconds.
function noteFilter(ctx, amp, t, dur, filter) {
  if (!filter) return amp;
  const biquad = ctx.createBiquadFilter();
  biquad.type = filter.type ?? "lowpass";
  biquad.Q.value = filter.q ?? 0.8;
  biquad.frequency.setValueAtTime(filter.freq, t);
  if (filter.to) biquad.frequency.exponentialRampToValueAtTime(filter.to, t + (filter.slide ?? dur));
  biquad.connect(amp);
  return biquad;
}

function addVibrato(ctx, target, { t, end, vibrato, vibratoRate = 6, vibratoDelay = 0 }) {
  if (!vibrato) return;
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  lfo.frequency.value = vibratoRate;
  depth.gain.setValueAtTime(0, t);
  if (vibratoDelay) depth.gain.setValueAtTime(0, t + vibratoDelay);
  depth.gain.linearRampToValueAtTime(vibrato, t + vibratoDelay + 0.05);
  lfo.connect(depth).connect(target);
  lfo.start(t);
  lfo.stop(end);
}

/**
 * Schedules one tone. `wave` is pulse (with `duty`), sine, triangle,
 * sawtooth, or square; `unison` stacks detuned copies `spread` cents apart.
 * `to` slides the pitch over `slide` seconds; vibrato is in cents.
 */
export function tone(ctx, out, {
  t, dur, freq, to, slide, wave = "pulse", duty = 0.5, gain = 0.2, detune = 0, unison = 1, spread = 10,
  filter, vibrato = 0, vibratoRate, vibratoDelay, ...shape
}) {
  const { amp, end } = envelope(ctx, out, { t, dur, gain, ...shape });
  const input = noteFilter(ctx, amp, t, dur, filter);
  const level = unison > 1 ? ctx.createGain() : null;
  if (level) {
    level.gain.value = 1 / Math.sqrt(unison);
    level.connect(input);
  }
  for (let voice = 0; voice < unison; voice++) {
    const osc = ctx.createOscillator();
    if (wave === "pulse") osc.setPeriodicWave(pulseWave(ctx, duty));
    else osc.type = wave;
    osc.detune.value = detune + (unison > 1 ? (voice / (unison - 1) - 0.5) * spread * 2 : 0);
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + (slide ?? dur));
    addVibrato(ctx, osc.detune, { t, end, vibrato, vibratoRate, vibratoDelay });
    osc.connect(level ?? input);
    osc.start(t);
    osc.stop(end);
  }
  return end;
}

/**
 * Two-operator FM: a sine carrier modulated by a sine at `ratio` times its
 * pitch. A high `index` that falls to `indexTo` gives bells, gongs, and
 * electric-piano tines; odd ratios sound metallic.
 */
export function fm(ctx, out, { t, dur, freq, to, ratio = 3.5, index = 2, indexTo = 0.01, gain = 0.1, filter, vibrato = 0, vibratoRate, vibratoDelay, ...shape }) {
  const { amp, end } = envelope(ctx, out, { t, dur, gain, ...shape });
  const input = noteFilter(ctx, amp, t, dur, filter);
  const carrier = ctx.createOscillator();
  const modulator = ctx.createOscillator();
  const depth = ctx.createGain();
  carrier.frequency.setValueAtTime(freq, t);
  modulator.frequency.setValueAtTime(freq * ratio, t);
  if (to) {
    carrier.frequency.exponentialRampToValueAtTime(to, t + dur);
    modulator.frequency.exponentialRampToValueAtTime(to * ratio, t + dur);
  }
  depth.gain.setValueAtTime(index * freq * ratio, t);
  depth.gain.exponentialRampToValueAtTime(Math.max(indexTo, 0.001) * freq * ratio, t + dur);
  addVibrato(ctx, carrier.detune, { t, end, vibrato, vibratoRate, vibratoDelay });
  modulator.connect(depth).connect(carrier.frequency);
  carrier.connect(input);
  for (const osc of [carrier, modulator]) {
    osc.start(t);
    osc.stop(end);
  }
  return end;
}

/**
 * Schedules a burst of noise. `rate` sets chip noise's pitch (1 is the
 * brightest), optionally sliding to `rateTo`; an optional filter shapes it.
 */
export function noise(ctx, out, {
  t, dur, gain = 0.2, rate = 1, rateTo, mode = "long",
  filter, freq = 1000, freqTo, q = 0.8, ...shape
}) {
  const { amp, end } = envelope(ctx, out, { t, dur, gain, ...shape });
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, mode);
  source.loop = true;
  source.playbackRate.setValueAtTime(rate, t);
  if (rateTo) source.playbackRate.exponentialRampToValueAtTime(rateTo, t + dur);
  const input = filter ? noteFilter(ctx, amp, t, dur, { type: filter, freq, to: freqTo, q }) : amp;
  source.connect(input);
  // Start each burst somewhere different in the buffer, so repeats differ.
  source.start(t, (t * 7.31) % source.buffer.duration);
  source.stop(end);
  return end;
}

/** Plays notes (MIDI numbers) one after another with any voice function. */
export function arpeggio(ctx, out, { t, notes, step, dur = step, play = tone, ...voice }) {
  let end = t;
  notes.forEach((midi, i) => {
    end = Math.max(end, play(ctx, out, { t: t + i * step, dur, freq: midiFrequency(midi), ...voice }));
  });
  return end;
}

/** Plays notes together, optionally strummed `strum` seconds apart. */
export function chord(ctx, out, { t, notes, strum = 0, play = tone, ...voice }) {
  return arpeggio(ctx, out, { t, notes, step: strum, play, ...voice });
}

/** A continuous noise loop for engines and beds; returns its level and a stop function. */
export function noiseLoop(ctx, out, { mode = "white", rate = 1, filter = "lowpass", freq = 800, q = 0.8 }) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, mode);
  source.loop = true;
  source.playbackRate.value = rate;
  const biquad = ctx.createBiquadFilter();
  biquad.type = filter;
  biquad.frequency.value = freq;
  biquad.Q.value = q;
  const level = ctx.createGain();
  level.gain.value = 0;
  source.connect(biquad).connect(level).connect(out);
  source.start();
  return { level, stop: () => source.stop() };
}
