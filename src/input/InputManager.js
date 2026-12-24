/**
 * InputManager.js - Input for the pilots at this computer. Arrow keys steer and
 * Space brakes, as in the original Koules; a second pilot flies with W A S D
 * and left Shift. Touch controls give the first pilot a heading of their own.
 */

// The second pilot's keys are named by position, so they stay in place on any
// keyboard layout and while Shift is down.
const PILOT_KEYS = [
  { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", brake: " " },
  { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", brake: "ShiftLeft" },
];

const idle = () => ({ up: false, down: false, left: false, right: false, brake: false, heading: null });
const untouched = () => ({ heading: null, brake: false });

export class InputManager {
  constructor() {
    this.keys = {};
    this.touch = untouched();
    this.controls = PILOT_KEYS.map(idle);
    this.reversePresses = PILOT_KEYS.map(() => 0);
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    document.addEventListener("keydown", this.handleKeyDown.bind(this), options);
    document.addEventListener("keyup", this.handleKeyUp.bind(this), options);
    window.addEventListener("blur", () => this.resetKeys(), options);
  }

  handleKeyDown(event) {
    if (this.disabled) return;
    // Keys belong to a focused form control, including an option in an open list.
    if (event.target.closest?.("select, input, textarea, button")) return;
    const { key, code } = event;
    if (Object.values(PILOT_KEYS[0]).includes(key)) event.preventDefault();
    // Rotate steering flips once per press of the down key.
    PILOT_KEYS.forEach(({ down }, pilot) => {
      if ((key === down || code === down) && !this.keys[down]) this.reversePresses[pilot]++;
    });
    this.keys[key] = this.keys[code] = true;
    this.updateControls();
  }

  handleKeyUp(event) {
    this.keys[event.key] = this.keys[event.code] = false;
    this.updateControls();
  }

  updateControls() {
    if (this.disabled) return;
    PILOT_KEYS.forEach((keys, pilot) => {
      for (const [control, key] of Object.entries(keys)) this.controls[pilot][control] = Boolean(this.keys[key]);
    });
    this.controls[0].brake ||= this.touch.brake;
    this.controls[0].heading = this.touch.heading;
  }

  /** What the fingers ask for: a heading to thrust along, or null, and the brake. */
  setTouch({ heading, brake }) {
    if (this.disabled) return;
    this.touch = { heading, brake };
    this.updateControls();
  }

  consumeReversePresses(pilot = 0) {
    const count = this.reversePresses[pilot];
    this.reversePresses[pilot] = 0;
    return count;
  }

  getControls(pilot = 0) {
    return this.controls[pilot];
  }

  // Forget held keys, for game state changes.
  resetKeys() {
    this.keys = {};
    this.touch = untouched();
    this.reversePresses = PILOT_KEYS.map(() => 0);
    this.controls = PILOT_KEYS.map(idle);
  }

  // Temporarily ignore input, for menus.
  disable() {
    this.disabled = true;
    this.resetKeys();
  }

  enable() {
    this.disabled = false;
  }

  destroy() {
    this.events.abort();
    this.resetKeys();
  }
}
