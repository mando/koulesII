import { seededRandom } from "./synth.js";

// Effect chains that give each soundtrack its space and texture. A chain is a
// list of stages, e.g. [{ type: "drive", amount: 3 }, { type: "reverb", seconds: 3, wet: 0.3 }].
// Reverbs use a generated impulse, so there are no files to load.

function impulse(ctx, seconds, decay) {
  const length = Math.max(1, Math.round(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const random = seededRandom(31 + channel);
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (random() * 2 - 1) * (1 - i / length) ** decay;
  }
  return buffer;
}

function shaper(ctx, curve) {
  const node = ctx.createWaveShaper();
  node.curve = curve;
  node.oversample = "2x";
  return node;
}

function curveOf(transfer) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) curve[i] = transfer(i / (curve.length - 1) * 2 - 1);
  return curve;
}

// Each stage takes the node feeding it and returns the node it feeds onward.
const STAGES = {
  // A level trim, e.g. after heavy saturation.
  gain(ctx, from, { value = 1 }, nodes) {
    const node = ctx.createGain();
    node.gain.value = value;
    nodes.push(node);
    return from.connect(node);
  },
  // Warm saturation (low amounts) to hard grit (high amounts), at the same peak level.
  drive(ctx, from, { amount = 2 }, nodes) {
    const node = shaper(ctx, curveOf((x) => Math.tanh(amount * x) / Math.tanh(amount)));
    nodes.push(node);
    return from.connect(node);
  },
  // Fewer amplitude steps for a gritty, digital edge.
  crush(ctx, from, { bits = 6 }, nodes) {
    const steps = 2 ** bits / 2;
    const node = shaper(ctx, curveOf((x) => Math.round(x * steps) / steps));
    nodes.push(node);
    return from.connect(node);
  },
  lowpass(ctx, from, { freq = 4000, q = 0.7 }, nodes) {
    const node = ctx.createBiquadFilter();
    node.type = "lowpass";
    node.frequency.value = freq;
    node.Q.value = q;
    nodes.push(node);
    return from.connect(node);
  },
  highpass(ctx, from, { freq = 80, q = 0.7 }, nodes) {
    const node = ctx.createBiquadFilter();
    node.type = "highpass";
    node.frequency.value = freq;
    node.Q.value = q;
    nodes.push(node);
    return from.connect(node);
  },
  reverb(ctx, from, { seconds = 2, decay = 2.5, wet = 0.25 }, nodes) {
    const out = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse(ctx, seconds, decay);
    const send = ctx.createGain();
    send.gain.value = wet;
    from.connect(out);
    from.connect(convolver).connect(send).connect(out);
    nodes.push(out, convolver, send);
    return out;
  },
  // Echoes that darken as they repeat. With `steps`, they repeat in time
  // with the music: every that many sixteenths of the song playing.
  delay(ctx, from, { time = 0.375, steps, feedback = 0.35, wet = 0.2, tone = 3000 }, nodes, lfos, tempos) {
    const out = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = time;
    if (steps) tempos.push((stepSeconds, at) => delay.delayTime.setTargetAtTime(Math.min(1.9, steps * stepSeconds), at, 0.08));
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = tone;
    const loop = ctx.createGain();
    loop.gain.value = feedback;
    const send = ctx.createGain();
    send.gain.value = wet;
    from.connect(out);
    from.connect(delay).connect(filter).connect(loop).connect(delay);
    filter.connect(send).connect(out);
    nodes.push(out, delay, filter, loop, send);
    return out;
  },
  // A slowly swept copy mixed with the dry sound, for width and shimmer.
  chorus(ctx, from, { rate = 0.6, depth = 0.003, delay = 0.014, wet = 0.5 }, nodes, lfos) {
    const out = ctx.createGain();
    const line = ctx.createDelay(0.1);
    line.delayTime.value = delay;
    const send = ctx.createGain();
    send.gain.value = wet;
    const lfo = ctx.createOscillator();
    const amount = ctx.createGain();
    lfo.frequency.value = rate;
    amount.gain.value = depth;
    lfo.connect(amount).connect(line.delayTime);
    lfo.start();
    from.connect(out);
    from.connect(line).connect(send).connect(out);
    nodes.push(out, line, send, amount);
    lfos.push(lfo);
    return out;
  },
  // Tape wow: the whole sound drifts gently in pitch.
  wow(ctx, from, { rate = 0.5, depth = 0.002 }, nodes, lfos) {
    const line = ctx.createDelay(0.1);
    line.delayTime.value = 0.02;
    const lfo = ctx.createOscillator();
    const amount = ctx.createGain();
    lfo.frequency.value = rate;
    amount.gain.value = depth;
    lfo.connect(amount).connect(line.delayTime);
    lfo.start();
    nodes.push(line, amount);
    lfos.push(lfo);
    return from.connect(line);
  },
};

/** Builds a chain into `destination`; feed it through `input`, and dispose of it when switching. */
export function buildChain(ctx, stages, destination) {
  const input = ctx.createGain();
  const nodes = [input];
  const lfos = [];
  const tempos = [];
  let node = input;
  for (const stage of stages ?? []) {
    const build = STAGES[stage.type];
    if (!build) throw new Error(`Unknown effect stage "${stage.type}"`);
    node = build(ctx, node, stage, nodes, lfos, tempos);
  }
  node.connect(destination);
  return {
    input,
    /** Retimes tempo-synced echoes from time `at` to a song whose sixteenths last `stepSeconds`. */
    setTempo(stepSeconds, at) {
      for (const retime of tempos) retime(stepSeconds, at);
    },
    dispose() {
      for (const lfo of lfos) lfo.stop();
      for (const each of nodes) each.disconnect();
    },
  };
}
