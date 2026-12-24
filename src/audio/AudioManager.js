import { WORLD } from "../game/world.js";
import { buildChain } from "./fx.js";
import { MusicPlayer } from "./MusicPlayer.js";
import { soundtrack } from "./styles/index.js";

// Mixes sound effects and music through a limiter, with separate switches for
// each. The soundtrack decides how everything sounds and can change at any
// time. Effects pan with their position in the arena.
const STEREO_WIDTH = 0.6;
// Reverb and echo tails from the old soundtrack ring out this long after a switch.
const TAIL_MS = 4000;

export class AudioManager {
  constructor(context, { soundtrack: id } = {}) {
    this.soundEnabled = true;
    this.musicEnabled = true;
    this.hidden = false;
    this.style = soundtrack(id);
    this.open(context);
  }

  /** Builds the whole mixer on an audio context, a new one unless given. */
  open(context) {
    // Set when the system may have cut the audio off; see refresh().
    this.stale = false;
    this.lastPlayed = new Map();
    this.voices = new Map();
    this.engine = null;
    this.chains = null;
    try {
      const ctx = context ?? new (window.AudioContext || window.webkitAudioContext)();
      this.audioContext = ctx;
      // Calls and alarms interrupt Safari's audio without hiding the page. New
      // audio can also pass through "interrupted" before it first plays.
      let played = false;
      ctx.onstatechange = () => {
        if (ctx.state === "running") played = true;
        else if (ctx.state === "interrupted" && played) this.stale = true;
      };
      // A limiter keeps a crowd of explosions from clipping.
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.001;
      this.limiter.release.value = 0.2;
      // A little headroom after the limiter catches what its attack lets through.
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.limiter.connect(this.master).connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.limiter);
      this.musicBus = ctx.createGain();
      // Music sits a little under the effects, so hits always cut through.
      this.musicBus.gain.value = 0.4;
      this.musicBus.connect(this.limiter);
      // Sounds enter here and pass through the soundtrack's effect chains.
      this.sfxInput = ctx.createGain();
      this.musicInput = ctx.createGain();
      this.routeChains();
      this.music = new MusicPlayer(ctx, this.musicInput, this.style);
      this.music.onTempo = (stepSeconds, at) => {
        this.chains.sfx.setTempo(stepSeconds, at);
        this.chains.music.setTempo(stepSeconds, at);
      };
    } catch (error) {
      console.warn("Audio is unavailable:", error);
      this.audioContext = null;
      this.music = null;
    }
  }

  get running() {
    return this.audioContext?.state === "running";
  }

  /** Builds the soundtrack's reverbs, echoes, and grit; the old ones finish ringing first. */
  routeChains() {
    const ctx = this.audioContext;
    const old = this.chains;
    this.sfxInput.disconnect();
    this.musicInput.disconnect();
    this.chains = {
      sfx: buildChain(ctx, this.style.chains?.sfx, this.sfxBus),
      music: buildChain(ctx, this.style.chains?.music, this.musicBus),
    };
    this.sfxInput.connect(this.chains.sfx.input);
    this.musicInput.connect(this.chains.music.input);
    if (old) {
      setTimeout(() => {
        old.sfx.dispose();
        old.music.dispose();
      }, TAIL_MS);
    }
  }

  /** Switches every sound and the music to another soundtrack. */
  setSoundtrack(id) {
    const style = soundtrack(id);
    if (style === this.style) return;
    this.style = style;
    if (!this.audioContext) return;
    this.routeChains();
    this.music.setStyle(style);
    this.lastPlayed.clear();
    this.voices.clear();
    if (this.engine) {
      const old = this.engine;
      old.level.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.03);
      setTimeout(() => {
        old.stop();
        old.panner.disconnect();
      }, 300);
      this.engine = null;
    }
  }

  /**
   * Browsers start audio only after the player interacts with the page. Safari
   * can also report "interrupted", so anything short of running gets a nudge.
   */
  resume() {
    const state = this.audioContext?.state;
    if (state && state !== "running" && state !== "closed" && !this.hidden) this.audioContext.resume().catch(() => {});
  }

  /**
   * After a trip to another app, a phone's audio can stay silent for good while
   * claiming to run. Only a new context surely plays, and it has to be opened
   * during a tap, so call this from one.
   */
  refresh() {
    // Audio opened when the browser doesn't count the touch as a tap would stay silent.
    const allowed = globalThis.navigator?.userActivation?.isActive !== false;
    if (this.stale && allowed && !this.hidden && this.audioContext) {
      this.music.stop();
      this.audioContext.onstatechange = null;
      this.audioContext.close().catch(() => {});
      this.open();
      this.music?.setEnabled(this.musicEnabled);
    }
    this.resume();
  }

  setHidden(hidden) {
    this.hidden = hidden;
    if (hidden && globalThis.matchMedia?.("(pointer: coarse)").matches) this.stale = true;
    if (!this.audioContext) return;
    if (hidden) this.audioContext.suspend().catch(() => {});
    else this.audioContext.resume().catch(() => {});
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = enabled;
    if (!enabled) this.updateEngine({ thrusting: false });
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = enabled;
    this.music?.setEnabled(enabled);
  }

  playSound(name, data = {}) {
    const ctx = this.audioContext;
    // Sounds requested while audio is suspended would all burst out on resume.
    if (!this.soundEnabled || !this.running) return false;
    const sound = this.style.sounds[name];
    if (!sound) {
      console.warn(`Unknown sound "${name}"`);
      return false;
    }
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < sound.cooldown) return false;
    const playing = (this.voices.get(name) ?? []).filter((end) => end > now);
    if (playing.length >= sound.voices) return false;
    // Some soundtracks play effects in the music's key, or on its beat.
    playing.push(sound.play(ctx, this.output(data.x), now + 0.005, data, this.music));
    this.voices.set(name, playing);
    this.lastPlayed.set(name, now);
    return true;
  }

  output(x) {
    if (x === undefined) return this.sfxInput;
    const panner = this.audioContext.createStereoPanner();
    panner.pan.value = this.pan(x);
    panner.connect(this.sfxInput);
    return panner;
  }

  pan(x) {
    return Math.max(-1, Math.min(1, x / WORLD.width * 2 - 1)) * STEREO_WIDTH;
  }

  /** The ship's engine, a soft rumble while it thrusts. */
  updateEngine({ thrusting, x }) {
    const ctx = this.audioContext;
    const on = Boolean(thrusting && this.soundEnabled && this.running);
    if (!ctx || (!this.engine && !on)) return;
    if (!this.engine) {
      const panner = ctx.createStereoPanner();
      panner.connect(this.sfxInput);
      this.engine = { ...this.style.engine.create(ctx, panner), panner, on: false, pan: 0 };
    }
    const now = ctx.currentTime;
    if (on !== this.engine.on) {
      this.engine.on = on;
      this.engine.level.gain.setTargetAtTime(on ? this.style.engine.level : 0, now, on ? 0.015 : 0.05);
    }
    const pan = x === undefined ? this.engine.pan : this.pan(x);
    if (Math.abs(pan - this.engine.pan) > 0.01) {
      this.engine.pan = pan;
      this.engine.panner.pan.setTargetAtTime(pan, now, 0.05);
    }
  }

  setMusicCue(cue) {
    this.music?.setCue(cue);
  }

  playJingle(name) {
    if (this.musicEnabled) this.music?.playJingle(name);
  }

  destroy() {
    this.music?.stop();
    this.engine?.stop();
    this.audioContext?.close().catch(() => {});
  }
}
