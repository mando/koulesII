/**
 * InputManager.js - Handles keyboard input for the Koules game
 *
 * Manages keyboard input for multiple players with different control schemes
 * Based on the original Koules control system
 */

export class InputManager {
  constructor() {
    this.keys = {};
    this.playerControls = [];
    this.reversePresses = Array(5).fill(0);

    // Define control schemes for different players
    this.controlSchemes = [
      // Player 1 - Arrow keys
      {
        up: "ArrowUp",
        down: "ArrowDown",
        left: "ArrowLeft",
        right: "ArrowRight",
        brake: " ", // Space bar
      },
      // Player 2 - WASD
      {
        up: "w",
        down: "s",
        left: "a",
        right: "d",
        brake: "Shift", // Left Shift
      },
      // Player 3 - IJKL
      {
        up: "i",
        down: "k",
        left: "j",
        right: "l",
        brake: "u",
      },
      // Player 4 - Numpad
      {
        up: "8",
        down: "2",
        left: "4",
        right: "6",
        brake: "0",
      },
      // Player 5 - TFGH
      {
        up: "t",
        down: "g",
        left: "f",
        right: "h",
        brake: "r",
      },
    ];

    this.init();
  }

  init() {
    // Initialize player controls
    for (let i = 0; i < 5; i++) {
      this.playerControls[i] = {
        up: false,
        down: false,
        left: false,
        right: false,
        brake: false,
      };
    }

    this.events = new AbortController();
    const options = { signal: this.events.signal };
    document.addEventListener("keydown", this.handleKeyDown.bind(this), options);
    document.addEventListener("keyup", this.handleKeyUp.bind(this), options);
    window.addEventListener("blur", () => this.resetKeys(), options);
  }

  normalizeKey(event) {
    // Physical numpad codes also work when Num Lock is off.
    if (/^Numpad[0-9]$/.test(event.code)) return event.code.slice(6);
    return event.key.length === 1 ? event.key.toLowerCase() : event.key;
  }

  handleKeyDown(event) {
    if (this.disabled) return;
    if (["SELECT", "INPUT", "TEXTAREA", "BUTTON"].includes(event.target.tagName)) return;
    const key = this.normalizeKey(event);
    if (this.isGameKey(key)) event.preventDefault();
    if (!this.keys[key]) {
      this.controlSchemes.forEach((scheme, playerId) => {
        if (scheme.down === key) this.reversePresses[playerId]++;
      });
    }
    this.keys[key] = true;

    // Update player controls
    this.updatePlayerControls();

    // Handle special keys
    if (key === "Escape") {
      // Let the main game handle escape
      return;
    }
  }

  handleKeyUp(event) {
    const key = this.normalizeKey(event);
    this.keys[key] = false;

    // Update player controls
    this.updatePlayerControls();
  }

  updatePlayerControls() {
    if (this.disabled) {
      return;
    }

    for (let i = 0; i < this.controlSchemes.length; i++) {
      const scheme = this.controlSchemes[i];
      const controls = this.playerControls[i];

      controls.up = this.keys[scheme.up] || false;
      controls.down = this.keys[scheme.down] || false;
      controls.left = this.keys[scheme.left] || false;
      controls.right = this.keys[scheme.right] || false;
      controls.brake = this.keys[scheme.brake] || false;
    }
  }

  isGameKey(key) {
    // Check if the key is used by any player
    for (const scheme of this.controlSchemes) {
      if (Object.values(scheme).includes(key)) {
        return true;
      }
    }
    return false;
  }

  consumeReversePresses(playerId) {
    const count = this.reversePresses[playerId] || 0;
    this.reversePresses[playerId] = 0;
    return count;
  }

  getPlayerControls(playerId) {
    if (playerId < 0 || playerId >= this.playerControls.length) {
      return {
        up: false,
        down: false,
        left: false,
        right: false,
        brake: false,
      };
    }
    return this.playerControls[playerId];
  }

  isKeyPressed(key) {
    return this.keys[key] || false;
  }

  // Method to check if any movement key is pressed for a player
  isPlayerMoving(playerId) {
    const controls = this.getPlayerControls(playerId);
    return controls.up || controls.down || controls.left || controls.right;
  }

  // Method to customize controls for a player
  setPlayerControls(playerId, controlScheme) {
    if (playerId >= 0 && playerId < this.controlSchemes.length) {
      this.controlSchemes[playerId] = { ...controlScheme };
    }
  }

  // Method to get current control scheme for a player
  getPlayerControlScheme(playerId) {
    if (playerId >= 0 && playerId < this.controlSchemes.length) {
      return { ...this.controlSchemes[playerId] };
    }
    return null;
  }

  // Method to reset all keys (useful for game state changes)
  resetKeys() {
    this.keys = {};
    this.reversePresses.fill(0);
    for (let i = 0; i < this.playerControls.length; i++) {
      this.playerControls[i] = {
        up: false,
        down: false,
        left: false,
        right: false,
        brake: false,
      };
    }
  }

  // Method to temporarily disable input (useful for menus)
  disable() {
    this.disabled = true;
    this.resetKeys();
  }

  // Method to re-enable input
  enable() {
    this.disabled = false;
  }

  destroy() {
    this.events.abort();
    this.resetKeys();
  }
}
