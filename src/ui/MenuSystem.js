/** One menu controller shared by every entry point. */
export class MenuSystem {
  constructor(game) {
    this.game = game;
    this.currentMenu = null;
  }

  show(id) {
    document.querySelectorAll(".menu").forEach((menu) => menu.classList.add("hidden"));
    document.getElementById(id).classList.remove("hidden");
    document.getElementById("resume-game").classList.toggle("hidden", this.game.gameEngine.gameState !== "paused");
    document.getElementById("ui-overlay").classList.add("hidden");
    this.currentMenu = id;
    document.getElementById(id).querySelector("button:not(.hidden), select")?.focus({ preventScroll: true });
  }

  hide() {
    document.querySelectorAll(".menu").forEach((menu) => menu.classList.add("hidden"));
    document.getElementById("ui-overlay").classList.remove("hidden");
    this.currentMenu = null;
    document.activeElement?.blur();
  }
}
