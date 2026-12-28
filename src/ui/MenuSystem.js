/** One menu controller shared by every entry point. */
export class MenuSystem {
  constructor(game) {
    this.game = game;
    this.currentMenu = null;
  }

  show(id) {
    document.querySelectorAll(".menu").forEach((menu) => menu.classList.add("hidden"));
    document.getElementById(id).classList.remove("hidden");
    document.getElementById(id).scrollTop = 0;
    const paused = this.game.gameEngine.gameState === "paused";
    document.querySelectorAll(".when-paused").forEach((part) => part.classList.toggle("hidden", !paused));
    document.querySelectorAll(".when-idle").forEach((part) => part.classList.toggle("hidden", paused));
    // Alone at a keyboard, R restarts; touch screens and crews use this button.
    const restart = document.getElementById("restart-sector");
    restart.disabled = !this.game.gameEngine.canRestart;
    restart.classList.toggle("touch-only", this.game.gameEngine.crewSize === 1);
    restart.classList.toggle("hidden", this.game.online?.isHost === false);
    document.getElementById("quit-game").textContent = this.game.online ? "Leave game" : "Main menu";
    // The opening would stop the game for everyone.
    document.getElementById("replay-opening").classList.toggle("hidden", Boolean(this.game.online));
    document.getElementById("ui-overlay").classList.add("hidden");
    this.currentMenu = id;
    this.game.lobby?.refreshGames();
    // Focus the panel's main control, or the first one the player can see.
    const menu = document.getElementById(id);
    const controls = [...menu.querySelectorAll("[data-autofocus]"), ...menu.querySelectorAll("button, select, input")];
    controls.find((control) => control.offsetParent !== null)?.focus({ preventScroll: true });
  }

  hide() {
    document.querySelectorAll(".menu").forEach((menu) => menu.classList.add("hidden"));
    document.getElementById("ui-overlay").classList.remove("hidden");
    this.currentMenu = null;
    document.activeElement?.blur();
  }
}
