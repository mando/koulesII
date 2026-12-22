import { test, expect } from "@playwright/test";
import { SOUNDTRACKS } from "../../src/audio/styles/index.js";

// Audio checks run on the sound-check page, which loads the game's audio
// modules through the development server and plays them through the game's
// own mixer. Offline renders measure what each soundtrack actually outputs.
test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") errors.push(message.text());
  });
  page.errors = errors;
  await page.goto("/sounds.html");
});
test.afterEach(async ({ page }) => {
  expect(page.errors).toEqual([]);
});

const soundCheck = (page, read) => page.evaluate(read);

for (const { id, name } of SOUNDTRACKS) {
  test(`${name}: every effect, song layer, jingle, and the engine sound right through its own effects`, async ({ page }) => {
    test.setTimeout(120_000);
    const levels = await page.evaluate(async (id) => {
      const { soundtrack } = await import("/src/audio/styles/index.js");
      const { MusicPlayer } = await import("/src/audio/MusicPlayer.js");
      const { buildChain } = await import("/src/audio/fx.js");
      const { JINGLE_IDS } = await import("/src/audio/music.js");
      const style = soundtrack(id);
      const measure = async (seconds, schedule) => {
        const ctx = new OfflineAudioContext(2, Math.ceil(48000 * seconds), 48000);
        schedule(ctx);
        const buffer = await ctx.startRendering();
        let peak = 0;
        let sum = 0;
        let finite = true;
        for (let channel = 0; channel < 2; channel++) {
          for (const value of buffer.getChannelData(channel)) {
            if (!Number.isFinite(value)) finite = false;
            else {
              peak = Math.max(peak, Math.abs(value));
              sum += value * value;
            }
          }
        }
        return { peak, rms: Math.sqrt(sum / buffer.length / 2), finite };
      };
      // Music plays at its in-game level, through the soundtrack's effects.
      const music = (song, options) => measure(8, (ctx) => {
        const bus = ctx.createGain();
        bus.gain.value = 0.4;
        bus.connect(ctx.destination);
        new MusicPlayer(ctx, buildChain(ctx, style.chains?.music, bus).input, style, { autoStart: false }).render(song, { t: 0.01, ...options });
      });
      const effects = {};
      for (const [sound, , variants] of window.koulesSoundCheck.effects) {
        for (const variant of variants) {
          effects[`${sound} ${variant.label}`] = await measure(4, (ctx) => {
            const player = new MusicPlayer(ctx, ctx.destination, style, { autoStart: false });
            style.sounds[sound].play(ctx, buildChain(ctx, style.chains?.sfx, ctx.destination).input, 0.01, { ...variant, x: 480 }, player);
          });
        }
      }
      const songs = {};
      for (const song of ["title", "flight-a", "flight-b", "flight-c", "finale"]) {
        for (const intensity of [0, 1, 2, 3]) songs[`${song} at ${intensity}`] = await music(song, { intensity, steps: 64 });
      }
      const jingles = {};
      for (const jingle of JINGLE_IDS) jingles[jingle] = await music(jingle, {});
      const engine = await measure(4, (ctx) => {
        const bus = ctx.createGain();
        bus.gain.value = 0.9;
        bus.connect(ctx.destination);
        style.engine.create(ctx, buildChain(ctx, style.chains?.sfx, bus).input).level.gain.value = style.engine.level;
      });
      return { effects, songs, jingles, engine };
    }, id);

    expect(Object.keys(levels.effects).length).toBeGreaterThan(30);
    for (const [label, { peak, finite }] of Object.entries(levels.effects)) {
      expect(finite, label).toBe(true);
      expect(peak, label).toBeGreaterThan(0.04);
      // Before the limiter, no single effect goes far past full scale.
      expect(peak, label).toBeLessThan(1.15);
    }
    for (const [label, { peak, rms, finite }] of Object.entries(levels.songs)) {
      expect(finite, label).toBe(true);
      // Every soundtrack's music sits at about the same level under the effects.
      expect(rms, label).toBeGreaterThan(0.025);
      expect(rms, label).toBeLessThan(0.09);
      expect(peak, label).toBeLessThan(0.7);
    }
    for (const [label, { peak, finite }] of Object.entries(levels.jingles)) {
      expect(finite, label).toBe(true);
      expect(peak, label).toBeGreaterThan(0.08);
      expect(peak, label).toBeLessThan(0.7);
    }
    // The engine is audible but stays well under the calmest flight music.
    expect(levels.engine.rms).toBeGreaterThan(0.006);
    expect(levels.engine.rms).toBeLessThan(levels.songs["flight-a at 0"].rms / 2);
  });
}

test("every soundtrack's flight themes add layers as the danger grows", async ({ page }) => {
  const growth = await page.evaluate(async () => {
    const { SOUNDTRACKS } = await import("/src/audio/styles/index.js");
    const { stepEvents } = await import("/src/audio/music.js");
    const result = {};
    for (const style of SOUNDTRACKS) {
      for (const id of ["flight-a", "flight-b", "flight-c", "finale"]) {
        const song = style.songs[id];
        const at = (intensity) => {
          const voices = new Set();
          let events = 0;
          for (let step = 0; step < song.length; step++) {
            for (const event of stepEvents(song, step, intensity)) {
              voices.add(event.voice);
              events += event.hits?.length ?? 1;
            }
          }
          return { voices: [...voices], events };
        };
        result[`${style.id} ${id}`] = { loop: song.loop, calm: at(0), last: at(3), notes: song.parts.flatMap((part) => part.steps.flat())
          .flatMap((event) => event.midis ?? (event.midi ? [event.midi] : [])) };
      }
    }
    return result;
  });
  for (const [label, { loop, calm, last, notes }] of Object.entries(growth)) {
    expect(loop, label).toBe(true);
    expect(last.events, label).toBeGreaterThan(calm.events);
    for (const voice of calm.voices) expect(last.voices, label).toContain(voice);
    for (const midi of notes) {
      expect(midi, label).toBeGreaterThanOrEqual(24);
      expect(midi, label).toBeLessThanOrEqual(100);
    }
  }
});

test("the mixer keeps the loudest pile-up the rate limits allow from clipping, in every soundtrack", async ({ page }) => {
  const peaks = await page.evaluate(async () => {
    const { AudioManager } = await import("/src/audio/AudioManager.js");
    const { SOUNDTRACKS } = await import("/src/audio/styles/index.js");
    const result = {};
    for (const { id } of SOUNDTRACKS) {
      const ctx = new OfflineAudioContext(2, 48000 * 3, 48000);
      const audio = new AudioManager(ctx, { soundtrack: id });
      audio.music.stop();
      audio.music.render("flight-b", { t: 0, intensity: 3, steps: 32 });
      // One of each explosion, and as many heavy wall kills as may overlap.
      const { sounds } = audio.style;
      const play = (name, t, data = {}) => sounds[name].play(ctx, audio.sfxInput, t, data, audio.music);
      play("shipExplode", 0.2);
      play("appleExplode", 0.2);
      for (let i = 0; i < sounds.wallKill.voices; i++) play("wallKill", 0.2 + i * sounds.wallKill.cooldown, { type: "ball_large" });
      play("collapse", 0.2);
      play("swallow", 0.2, { type: "ball_large" });
      const buffer = await ctx.startRendering();
      let max = 0;
      for (let channel = 0; channel < 2; channel++) {
        for (const value of buffer.getChannelData(channel)) max = Math.max(max, Math.abs(value));
      }
      result[id] = max;
    }
    return result;
  });
  for (const [id, peak] of Object.entries(peaks)) {
    expect(peak, id).toBeGreaterThan(0.3);
    expect(peak, id).toBeLessThanOrEqual(1);
  }
});

test("the sound check page switches soundtracks and plays effects, the engine, songs, and jingles", async ({ page }) => {
  await page.getByLabel("Resonance").check();
  await expect(page.locator("#soundtrack-blurb")).toHaveText(/collisions/);
  expect(await soundCheck(page, () => window.koulesSoundCheck.audio.style.id)).toBe("resonance");
  await page.getByRole("button", { name: "hard" }).click();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.audioContext.state)).toBe("running");
  for (const button of await page.locator("[data-sound]").all()) await button.click();
  const engine = page.locator("#engine");
  await engine.hover();
  await page.mouse.down();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.engine?.on)).toBe(true);
  await page.mouse.up();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.engine.on)).toBe(false);
  await page.getByRole("button", { name: "Flight A (sectors 1–10)" }).click();
  await page.getByLabel("3 · last ship").check();
  await expect.poll(() => soundCheck(page, () => {
    const { music } = window.koulesSoundCheck.audio;
    return [music.style.id, music.song?.id, music.intensity];
  })).toEqual(["resonance", "flight-a", 3]);
  // Switching mid-song restarts the song in the new soundtrack.
  await page.getByLabel("Synthwave").check();
  await expect.poll(() => soundCheck(page, () => {
    const { music } = window.koulesSoundCheck.audio;
    return [music.style.id, music.song?.id];
  })).toEqual(["synthwave", "flight-a"]);
  await page.getByLabel("muffle the music").check();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.filter.frequency.value), { timeout: 3000 }).toBeLessThan(1000);
  await page.getByRole("button", { name: "clear" }).click();
  expect(await soundCheck(page, () => window.koulesSoundCheck.audio.music.song)).toBe(null);
  // The song comes back from the top once the jingle ends.
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.song?.id), { timeout: 6000 }).toBe("flight-a");
  await page.getByRole("button", { name: "stop" }).click();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.song)).toBe(null);
});

test("the music calms down one layer at a time after two quieter bars", async ({ page }) => {
  await page.getByLabel("Chiptune").check();
  await page.getByRole("button", { name: "Flight B (11–20)" }).click();
  await page.getByLabel("3 · last ship").check();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.intensity), { timeout: 4000 }).toBe(3);
  await page.getByLabel("0 · calm").check();
  // Chiptune's flight B runs at 144 beats a minute, so a bar lasts 1.67 seconds; the first step down comes two bars later.
  await page.waitForTimeout(1200);
  expect(await soundCheck(page, () => window.koulesSoundCheck.audio.music.intensity)).toBe(3);
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.intensity), { timeout: 5000 }).toBeLessThan(3);
  expect(await soundCheck(page, () => window.koulesSoundCheck.audio.music.intensity)).toBe(2);
  // Danger returning brings the full layer straight back at the next bar.
  await page.getByLabel("3 · last ship").check();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.intensity), { timeout: 2500 }).toBe(3);
});

test("Resonance plays collisions in the current chord's scale, low on the left, high on the right, and lower for heavy Koules", async ({ page }) => {
  const notes = await page.evaluate(async () => {
    const { collisionNote } = await import("/src/audio/styles/resonance.js");
    const { soundtrack } = await import("/src/audio/styles/index.js");
    const { pentatonic } = await import("/src/audio/music.js");
    const style = soundtrack("resonance");
    return style.songs["flight-a"].chords.map((harmony) => {
      const scale = new Set(pentatonic(harmony, 24, 40).map((midi) => midi % 12));
      const left = collisionNote(harmony, 0);
      const right = collisionNote(harmony, 960);
      const heavy = collisionNote(harmony, 0, "ball_large");
      return { inScale: [left, right, heavy, collisionNote(harmony, 333, "lunatic")].every((midi) => scale.has(midi % 12)), left, right, heavy };
    });
  });
  for (const { inScale, left, right, heavy } of notes) {
    expect(inScale).toBe(true);
    expect(right - left).toBeGreaterThanOrEqual(12);
    expect(heavy).toBeLessThan(left);
  }
  // In play, the scale follows the song's chords.
  await page.getByLabel("Resonance").check();
  await page.getByRole("button", { name: "Flight A (sectors 1–10)" }).click();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.song?.id)).toBe("flight-a");
  const harmony = await soundCheck(page, () => window.koulesSoundCheck.audio.music.harmony());
  expect(harmony).toEqual({ root: 2, intervals: [0, 3, 7] });
});

test("Acid pulse effects land on the music's sixteenth-note grid", async ({ page }) => {
  await page.getByLabel("Acid pulse").check();
  await page.getByRole("button", { name: "Flight A (sectors 1–10)" }).click();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.song?.id)).toBe("flight-a");
  const timing = await soundCheck(page, () => {
    const { audio } = window.koulesSoundCheck;
    const { music } = audio;
    const now = audio.audioContext.currentTime;
    const beat = music.nextBeat(now);
    const played = audio.playSound("bump", { x: 480, strength: 0.9, other: "ball_small" });
    return { now, beat, step: music.song.stepSeconds, offset: (music.nextTime - beat) / music.song.stepSeconds, played };
  });
  expect(timing.played).toBe(true);
  expect(timing.beat).toBeGreaterThanOrEqual(timing.now);
  expect(timing.beat - timing.now).toBeLessThan(timing.step);
  // A whole number of sixteenths before the sequencer's next scheduled step.
  expect(Math.abs(timing.offset - Math.round(timing.offset))).toBeLessThan(1e-6);
  // With no music, effects play at once.
  await page.getByRole("button", { name: "stop" }).click();
  await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.song)).toBe(null);
  expect(await soundCheck(page, () => {
    const { audio } = window.koulesSoundCheck;
    return audio.music.nextBeat(12.5);
  })).toBe(12.5);
});

test("every soundtrack's effects play in the chord the music is on", async ({ page }) => {
  const effects = await page.evaluate(async () => {
    const { SOUNDTRACKS } = await import("/src/audio/styles/index.js");
    const { MusicPlayer } = await import("/src/audio/MusicPlayer.js");
    const { pentatonic } = await import("/src/audio/music.js");
    // Oscillators that drive another sound's pitch or level (FM modulators,
    // vibrato) aren't notes; only the ones that reach the speakers are.
    const modulating = new WeakSet();
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      (this.targets ??= []).push(target);
      if (target instanceof AudioParam) modulating.add(this);
      return connect.call(this, target, ...rest);
    };
    const notesOf = (style, sound, variant, harmony) => {
      const ctx = new OfflineAudioContext(2, 48000, 48000);
      const oscillators = [];
      const create = ctx.createOscillator.bind(ctx);
      ctx.createOscillator = () => {
        const oscillator = create();
        const set = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
        oscillator.frequency.setValueAtTime = (value, time) => {
          oscillator.note ??= value;
          return set(value, time);
        };
        oscillators.push(oscillator);
        return oscillator;
      };
      const music = new MusicPlayer(ctx, ctx.destination, style, { autoStart: false });
      music.harmony = () => harmony;
      style.sounds[sound].play(ctx, ctx.destination, 0.01, { ...variant, x: 480 }, music);
      const scale = new Set(pentatonic(harmony, 0, 60).map((midi) => midi % 12));
      const notes = oscillators
        .filter((oscillator) => oscillator.note && !oscillator.targets?.some((target) => target instanceof AudioParam || modulating.has(target)))
        .map((oscillator) => 69 + 12 * Math.log2(oscillator.note / 440));
      return { notes, outOfKey: notes.filter((midi) => Math.abs(midi - Math.round(midi)) > 0.01 || !scale.has(Math.round(midi) % 12)) };
    };
    const results = [];
    try {
      for (const style of SOUNDTRACKS) {
        for (const [sound, , variants] of window.koulesSoundCheck.effects) {
          for (const variant of variants) {
            // D minor, then E major, which shares no notes with it.
            const [minor, major] = [{ root: 2, intervals: [0, 3, 7] }, { root: 4, intervals: [0, 4, 7] }]
              .map((harmony) => notesOf(style, sound, variant, harmony));
            results.push({ style: style.id, sound, variant: variant.label, minor, major });
          }
        }
      }
    } finally {
      AudioNode.prototype.connect = connect;
    }
    return results;
  });
  const pitched = new Set();
  for (const { style, sound, variant, minor, major } of effects) {
    const name = `${style} ${sound} (${variant})`;
    // The shield and the menu click sound the same whatever plays.
    if (sound === "shieldDrop" || sound === "ui") continue;
    // Two sounds clash with the chord on purpose: Chiptune's hole warning and
    // Resonance's gong cluster for a lost ship.
    const clash = (style === "chiptune" && sound === "warn" && variant === "hole") || (style === "resonance" && sound === "shipExplode");
    if (!clash) {
      expect(minor.outOfKey, name).toEqual([]);
      expect(major.outOfKey, name).toEqual([]);
    }
    if (minor.notes.length) {
      pitched.add(`${style} ${sound}`);
      expect(minor.notes, `${name} follows the chord`).not.toEqual(major.notes);
    }
  }
  // Every other effect has notes, so none ignores the music.
  for (const { id } of SOUNDTRACKS) {
    for (const [sound] of await page.evaluate(() => window.koulesSoundCheck.effects)) {
      if (sound !== "shieldDrop" && sound !== "ui") expect(pitched.has(`${id} ${sound}`), `${id} ${sound}`).toBe(true);
    }
  }
});

// When each effect's first note starts, and when its noise bursts start.
const timeEffect = (page, sound, data) => page.evaluate(({ sound, data }) => {
  const { audio } = window.koulesSoundCheck;
  const ctx = audio.audioContext;
  const notes = [];
  const bursts = [];
  const createOscillator = ctx.createOscillator;
  const createBufferSource = ctx.createBufferSource;
  ctx.createOscillator = () => {
    const oscillator = createOscillator.call(ctx);
    const start = oscillator.start.bind(oscillator);
    oscillator.start = (time) => {
      notes.push(time);
      return start(time);
    };
    return oscillator;
  };
  ctx.createBufferSource = () => {
    const source = createBufferSource.call(ctx);
    const start = source.start.bind(source);
    source.start = (time, ...rest) => {
      bursts.push(time);
      return start(time, ...rest);
    };
    return source;
  };
  const { music } = audio;
  const now = ctx.currentTime;
  audio.lastPlayed.clear();
  const played = audio.playSound(sound, { x: 480, ...data });
  delete ctx.createOscillator;
  delete ctx.createBufferSource;
  return { played, now, notes, bursts, nextTime: music.nextTime, step: music.step, stepSeconds: music.song.stepSeconds, swing: music.style.swing ?? 0 };
}, { sound, data });

// Where a time falls on the music's sixteenth grid: a whole number when on it.
const gridPosition = ({ nextTime, step, stepSeconds, swing }, time) => {
  const steps = (time - nextTime) / stepSeconds;
  const straight = Math.round(steps);
  if (Math.abs(steps - straight) < 1e-6) return { onGrid: (step + straight) % 2 === 0 || swing === 0, steps };
  // Swung offbeats sit late by the swing.
  const swung = Math.round(steps - swing);
  return { onGrid: Math.abs(steps - swing - swung) < 1e-6 && Math.abs(step + swung) % 2 === 1, steps };
};

for (const [id, name] of [["chiptune", "Chiptune"], ["synthwave", "Synthwave"], ["industrial", "Industrial"], ["lofi", "Lo-fi"]]) {
  test(`${name} plays letter and ship jingles on the music's beat, but collisions at once`, async ({ page }) => {
    await page.getByLabel(name, { exact: true }).check();
    await page.getByRole("button", { name: "Flight A (sectors 1–10)" }).click();
    await expect.poll(() => soundCheck(page, () => window.koulesSoundCheck.audio.music.song?.id)).toBe("flight-a");
    for (const [sound, data] of [["letter", { letter: "A" }], ["shipWarn", {}], ["shipArrive", {}]]) {
      const timing = await timeEffect(page, sound, data);
      expect(timing.played, sound).toBe(true);
      const first = Math.min(...timing.notes);
      expect(first - timing.now, sound).toBeLessThan(timing.stepSeconds * (1 + timing.swing) + 0.01);
      expect(gridPosition(timing, first).onGrid, `${sound} starts on the beat`).toBe(true);
    }
    const bump = await timeEffect(page, "bump", { other: "ball_small", strength: 0.8 });
    expect(Math.min(...bump.notes) - bump.now).toBeLessThan(0.01);
    if (id === "industrial") {
      // Industrial also lands wall kills on the beat, and its glitches stutter a
      // quarter of a sixteenth apart.
      const kill = await timeEffect(page, "wallKill", { type: "ball_small" });
      const first = Math.min(...kill.bursts);
      expect(gridPosition(kill, first).onGrid).toBe(true);
      const gaps = kill.bursts.slice(1).map((time, i) => time - kill.bursts[i]);
      for (const gap of gaps) expect(gap).toBeCloseTo(kill.stepSeconds / 4, 6);
    }
  });
}

test("echoes in Synthwave, Acid pulse, and Resonance repeat in time with the song playing", async ({ page }) => {
  const echoes = await page.evaluate(async () => {
    const { buildChain } = await import("/src/audio/fx.js");
    // A click through a two-sixteenth echo; the echo is the loudest sample after it.
    const echoAfter = async (stepSeconds) => {
      const ctx = new OfflineAudioContext(1, 48000 * 1.5, 48000);
      const chain = buildChain(ctx, [{ type: "delay", time: 0.3, steps: 2, feedback: 0, wet: 1, tone: 20000 }], ctx.destination);
      if (stepSeconds) chain.setTempo(stepSeconds, 0);
      const click = ctx.createBufferSource();
      click.buffer = ctx.createBuffer(1, 1, 48000);
      click.buffer.getChannelData(0)[0] = 1;
      click.connect(chain.input);
      click.start(0.5);
      const samples = (await ctx.startRendering()).getChannelData(0);
      let loudest = Math.round(0.5 * 48000) + 100;
      for (let i = loudest; i < samples.length; i++) if (Math.abs(samples[i]) > Math.abs(samples[loudest])) loudest = i;
      return loudest / 48000 - 0.5;
    };
    return { free: await echoAfter(null), fast: await echoAfter(0.1), slow: await echoAfter(0.25) };
  });
  expect(echoes.free).toBeCloseTo(0.3, 2);
  expect(echoes.fast).toBeCloseTo(0.2, 2);
  expect(echoes.slow).toBeCloseTo(0.5, 2);
  // Each song retimes both effect chains as it starts.
  await page.getByLabel("Synthwave").check();
  await soundCheck(page, () => {
    const { audio } = window.koulesSoundCheck;
    window.retimed = [];
    for (const chain of Object.values(audio.chains)) {
      const setTempo = chain.setTempo;
      chain.setTempo = (stepSeconds, at) => {
        window.retimed.push(stepSeconds);
        setTempo(stepSeconds, at);
      };
    }
  });
  await page.getByRole("button", { name: "Flight B (11–20)" }).click();
  await expect.poll(() => soundCheck(page, () => window.retimed.length)).toBe(2);
  const { retimed, stepSeconds } = await soundCheck(page, () => ({ retimed: window.retimed, stepSeconds: window.koulesSoundCheck.audio.music.song.stepSeconds }));
  expect(retimed).toEqual([stepSeconds, stepSeconds]);
});
