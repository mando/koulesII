/**
 * TouchControls.js - A floating thumbstick. The first finger down sets its
 * center, and dragging points the ship and thrusts. While one finger steers,
 * any other finger brakes, as does the on-screen brake button.
 */

export const STICK_RADIUS = 44;
export const STICK_DEAD_ZONE = 10;

/** The ship heading for a drag, clockwise from straight up, or null inside the dead zone. */
export function getStickHeading(dx, dy) {
  return Math.hypot(dx, dy) < STICK_DEAD_ZONE ? null : Math.atan2(dx, -dy);
}

export class TouchControls {
  constructor({ inputManager, stick, brakeButton, isFlying }) {
    this.inputManager = inputManager;
    this.stick = stick;
    this.knob = stick.firstElementChild;
    this.brakeButton = brakeButton;
    this.isFlying = isFlying;
    this.steering = null;
    this.brakes = new Set();
    this.events = new AbortController();
    const { signal } = this.events;
    document.addEventListener("pointerdown", (event) => this.press(event), { signal });
    document.addEventListener("pointermove", (event) => this.move(event), { signal });
    for (const type of ["pointerup", "pointercancel"]) {
      document.addEventListener(type, (event) => this.release(event), { signal });
    }
    // Stops a held thumb from selecting text, zooming, or opening a callout.
    document.addEventListener("touchstart", (event) => {
      if (this.isFlying() && !this.isOtherControl(event.target)) event.preventDefault();
    }, { signal, passive: false });
  }

  /** Whether a touch belongs to a control of its own, such as the pause button. */
  isOtherControl(target) {
    const control = target.closest?.("button, a, select, input, label");
    return Boolean(control) && control !== this.brakeButton;
  }

  press(event) {
    if (event.pointerType === "mouse" || !this.isFlying() || this.isOtherControl(event.target)) return;
    if (this.steering || this.brakeButton.contains(event.target)) {
      this.brakes.add(event.pointerId);
    } else {
      this.steering = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
    }
    this.update();
  }

  move(event) {
    const { steering } = this;
    if (steering?.id !== event.pointerId) return;
    steering.dx = event.clientX - steering.x;
    steering.dy = event.clientY - steering.y;
    // Past its rim the stick follows the thumb, so turning back is always a short drag.
    const distance = Math.hypot(steering.dx, steering.dy);
    if (distance > STICK_RADIUS) {
      const scale = STICK_RADIUS / distance;
      steering.x += steering.dx * (1 - scale);
      steering.y += steering.dy * (1 - scale);
      steering.dx *= scale;
      steering.dy *= scale;
    }
    this.update();
  }

  release(event) {
    if (this.steering?.id === event.pointerId) this.steering = null;
    else if (!this.brakes.delete(event.pointerId)) return;
    this.update();
  }

  update() {
    const { steering } = this;
    const brake = this.brakes.size > 0;
    this.inputManager.setTouch({ heading: steering ? getStickHeading(steering.dx, steering.dy) : null, brake });
    this.stick.classList.toggle("hidden", !steering);
    this.brakeButton.classList.toggle("held", brake);
    if (!steering) return;
    this.stick.style.transform = `translate(${steering.x}px, ${steering.y}px)`;
    this.knob.style.transform = `translate(${steering.dx}px, ${steering.dy}px)`;
  }

  /** Lets go of everything, for pauses and menus. */
  reset() {
    this.steering = null;
    this.brakes.clear();
    this.update();
  }

  destroy() {
    this.reset();
    this.events.abort();
  }
}
