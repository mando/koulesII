import { midiFrequency } from "./synth.js";
import { nextIntensity } from "./cue.js";
import { STEPS_PER_BAR, stepEvents } from "./music.js";

// Schedules notes a little ahead on the audio clock, so timing stays exact even
// when frames stutter. Songs change and intensity moves only at bar lines.
// The soundtrack supplies the songs and the instruments that play them.
const LOOKAHEAD = 0.15;
const TICK_MS = 25;
const MUFFLED_HZ = 650;
const OPEN_HZ = 18000;

export class MusicPlayer {
  constructor(ctx, output, style, { autoStart = true } = {}) {
    this.ctx = ctx;
    this.enabled = true;
    this.cue = { song: null, intensity: 0, muffled: false };
    this.song = null;
    this.step = 0;
    this.nextTime = 0;
    this.intensity = 0;
    this.quietBars = 0;
    this.jingleUntil = 0;
    // Songs pass through a duck (for jingles) and a muffling filter (for pause).
    this.level = ctx.createGain();
    this.level.connect(output);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = OPEN_HZ;
    this.filter.connect(this.level);
    this.songBus = ctx.createGain();
    this.songBus.connect(this.filter);
    this.jingleBus = ctx.createGain();
    this.jingleBus.connect(output);
    this.setStyle(style);
    this.timer = autoStart ? setInterval(() => this.schedule(), TICK_MS) : null;
  }

  /** Switches soundtracks: ringing notes fade out, and the song restarts in the new style. */
  setStyle(style) {
    const now = this.ctx.currentTime;
    for (const voice of [this.songVoices, this.jingleVoices]) {
      if (!voice) continue;
      voice.gain.setTargetAtTime(0, now, 0.03);
      setTimeout(() => voice.disconnect(), 400);
    }
    this.style = style;
    this.songVoices = this.ctx.createGain();
    this.songVoices.connect(this.songBus);
    this.jingleVoices = this.ctx.createGain();
    this.jingleVoices.connect(this.jingleBus);
    this.song = null;
    this.jingleUntil = 0;
  }

  setCue(cue) {
    const muffledChanged = cue.muffled !== this.cue.muffled;
    this.cue = cue;
    if (muffledChanged) {
      const now = this.ctx.currentTime;
      this.filter.frequency.setTargetAtTime(cue.muffled ? MUFFLED_HZ : OPEN_HZ, now, 0.06);
      this.level.gain.setTargetAtTime(cue.muffled ? 0.6 : 1, now, 0.06);
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    const now = this.ctx.currentTime;
    this.songBus.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.03);
    this.jingleBus.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.03);
    if (!enabled) {
      this.song = null;
      this.jingleUntil = 0;
    }
  }

  begin(id, time) {
    this.song = this.style.songs[id];
    this.step = 0;
    this.nextTime = time;
    this.intensity = this.cue.intensity;
    this.quietBars = 0;
    this.songBus.gain.cancelScheduledValues(time);
    this.songBus.gain.setValueAtTime(1, time);
    // Echoes that follow the music retime to each song.
    this.onTempo?.(this.song.stepSeconds, time);
  }

  schedule() {
    const now = this.ctx.currentTime;
    if (this.ctx.state !== "running" || !this.enabled || now < this.jingleUntil) return;
    if (!this.song) {
      if (!this.cue.song) return;
      this.begin(this.cue.song, now + 0.05);
    }
    // After a long stall (a suspended tab), pick up from now instead of catching up.
    if (this.nextTime < now - 0.25) this.nextTime = now + 0.02;
    while (this.song && this.nextTime < now + LOOKAHEAD) {
      if (this.step % STEPS_PER_BAR === 0) {
        if (this.cue.song !== this.song.id) {
          if (!this.cue.song) {
            this.song = null;
            break;
          }
          this.begin(this.cue.song, this.nextTime);
        }
        ({ intensity: this.intensity, quietBars: this.quietBars } = nextIntensity(this.intensity, this.cue.intensity, this.quietBars));
      }
      this.play(stepEvents(this.song, this.step, this.intensity), this.nextTime, this.song.stepSeconds, this.songVoices, this.step);
      this.nextTime += this.song.stepSeconds;
      this.step++;
      if (this.step >= this.song.length) {
        if (this.song.loop) this.step = 0;
        else this.song = null;
      }
    }
  }

  /** The chord the music is on (or the soundtrack's home key), for effects that play in tune. */
  harmony() {
    if (!this.song) return this.style.key;
    const bar = Math.floor(((this.step - 1 + this.song.length) % this.song.length) / STEPS_PER_BAR);
    return this.song.chords[bar];
  }

  /** The length of a sixteenth in the song playing now, or null when no song plays. */
  tempo() {
    return this.song && this.ctx.currentTime >= this.jingleUntil ? this.song.stepSeconds : null;
  }

  /**
   * The time of the next sixteenth on the music's grid at or after t (t itself
   * if nothing plays). Swung soundtracks push every second sixteenth late, as
   * their music does.
   */
  nextBeat(t) {
    const stepSeconds = this.tempo();
    if (!stepSeconds) return t;
    const swing = (this.style.swing ?? 0) * stepSeconds;
    const at = (step) => this.nextTime + (step - this.step) * stepSeconds + (Math.abs(step % 2) === 1 ? swing : 0);
    let step = this.step - Math.floor((this.nextTime - t) / stepSeconds + 1e-9);
    // A swung offbeat just before t's grid step may still be ahead of t.
    if (at(step - 1) >= t - 1e-9) step--;
    return at(step);
  }

  /** Plays a jingle once, ducking the song; the cue's song restarts from the top afterwards. */
  playJingle(id) {
    if (!this.enabled || this.ctx.state !== "running") return 0;
    const now = this.ctx.currentTime;
    this.songBus.gain.cancelScheduledValues(now);
    this.songBus.gain.setTargetAtTime(0, now, 0.015);
    const end = this.render(id, { t: now + 0.04, bus: this.jingleVoices });
    this.jingleUntil = end;
    this.song = null;
    return end;
  }

  /** Schedules a whole song (or its first `steps`) from time t; also used to render offline. */
  render(id, { t, intensity = 3, steps, bus = this.songVoices }) {
    const song = this.style.songs[id];
    const count = steps ?? song.length;
    for (let step = 0; step < count; step++) {
      this.play(stepEvents(song, step % song.length, intensity), t + step * song.stepSeconds, song.stepSeconds, bus, step);
    }
    return t + count * song.stepSeconds + 0.3;
  }

  play(events, t, stepSeconds, bus, step) {
    const { instruments, drums, swing = 0 } = this.style;
    // Swing pushes every second sixteenth late.
    const time = t + (step % 2 === 1 ? swing * stepSeconds : 0);
    for (const event of events) {
      if (event.voice === "drums") {
        for (const hit of event.hits) drums[hit](this.ctx, bus, time);
        continue;
      }
      instruments[event.voice](this.ctx, bus, {
        t: time, dur: event.steps * stepSeconds, stepSeconds, steps: event.steps,
        midi: event.midi, midis: event.midis, freq: midiFrequency(event.midi), opts: event.opts,
      });
    }
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.song = null;
  }
}
