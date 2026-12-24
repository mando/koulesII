/**
 * InputManager.js - Input for the pilot: arrow keys steer and Space brakes, as
 * in the original Koules. Touch controls add a heading of their own.
 */

const CONTROL_KEYS = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  brake: " ",
};

const idle = () => ({ up: false, down: false, left: false, right: false, brake: false, heading: null });
const untouched = () => ({ heading: null, brake: false });

export class InputManager {
  constructor() {
    this.keys = {};
    this.touch = untouched();
    this.controls = idle();
    this.reversePresses = 0;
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
    const { key } = event;
    if (Object.values(CONTROL_KEYS).includes(key)) event.preventDefault();
    // Rotate steering flips once per press of the down key.
    if (key === CONTROL_KEYS.down && !this.keys[key]) this.reversePresses++;
    this.keys[key] = true;
    this.updateControls();
  }

  handleKeyUp(event) {
    this.keys[event.key] = false;
    this.updateControls();
  }

  updateControls() {
    if (this.disabled) return;
    for (const [control, key] of Object.entries(CONTROL_KEYS)) this.controls[control] = Boolean(this.keys[key]);
    this.controls.brake ||= this.touch.brake;
    this.controls.heading = this.touch.heading;
  }

  /** What the fingers ask for: a heading to thrust along, or null, and the brake. */
  setTouch({ heading, brake }) {
    if (this.disabled) return;
    this.touch = { heading, brake };
    this.updateControls();
  }

  consumeReversePresses() {
    const count = this.reversePresses;
    this.reversePresses = 0;
    return count;
  }

  getControls() {
    return this.controls;
  }

  // Forget held keys, for game state changes.
  resetKeys() {
    this.keys = {};
    this.touch = untouched();
    this.reversePresses = 0;
    this.controls = idle();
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
