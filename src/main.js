import { GameEngine } from "./game/GameEngine.js";
import { ThreeRenderer } from "./rendering/ThreeRenderer.js";
import { InputManager } from "./input/InputManager.js";
import { AudioManager } from "./audio/AudioManager.js";
import { MenuSystem } from "./ui/MenuSystem.js";
import { StorySystem } from "./ui/StorySystem.js";
import { OPENING_STORY, FINALE_STORY, getSectorStory } from "./ui/storyContent.js";
import { layout, CONTROL_HINTS } from "./ui/layout.js";
import { readProgress, recordSector, writeProgress } from "./game/progress.js";
import "./style.css";

const $ = (id) => document.getElementById(id);

function browserStorage() {
  // Some browsers refuse storage outright, for example in a sandboxed frame.
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class KoulesGame {
  constructor() {
    $("app").innerHTML = layout;
    this.displayStats = false;
    this.lastTime = null;
    this.events = new AbortController();
    try {
      this.view = new ThreeRenderer($("game-container"));
      this.inputManager = new InputManager();
      this.audioManager = new AudioManager();
      this.gameEngine = new GameEngine(this.inputManager, this.audioManager);
      this.menuSystem = new MenuSystem(this);
      this.story = new StorySystem(this);
      this.storage = browserStorage();
      this.progress = readProgress(this.storage);
      this.renderSectorPicker();
      this.setupEvents();
      this.setControlMode($("control-mode").value);
      this.gameEngine.initLevel();
      this.view.sync(this.gameEngine, 0, false);
      $("loading").classList.add("hidden");
      this.view.renderer.setAnimationLoop((time) => this.frame(time));
      this.showOpening();
    } catch (error) {
      console.error("KoulesII could not start:", error);
      this.story?.destroy();
      this.view?.dispose();
      this.inputManager?.destroy();
      this.audioManager?.destroy();
      this.events.abort();
      $("loading").textContent = "Unable to start the game. Please use a browser with WebGL 2 and hardware acceleration enabled, then reload.";
    }
  }

  setupEvents() {
    const listen = (target, event, callback) => target.addEventListener(event, callback, { signal: this.events.signal });
    listen($("start-game"), "click", () => this.startGame(Number($("start-sector").value)));
    listen($("control-mode"), "change", (event) => this.setControlMode(event.target.value));
    // Like the original menu, a new setting applies from the next sector start.
    listen($("difficulty"), "change", (event) => this.gameEngine.setDifficulty(event.target.value));
    listen($("play-again"), "click", () => this.startGame(1));
    listen($("resume-game"), "click", () => this.resumeGame());
    listen($("show-controls"), "click", () => this.menuSystem.show("controls-menu"));
    listen($("replay-opening"), "click", () => this.showOpening());
    listen($("back-to-menu"), "click", () => this.menuSystem.show("main-menu"));
    listen($("retry-sector"), "click", () => this.retrySector());
    listen($("next-level"), "click", () => {
      this.gameEngine.nextLevel();
      this.beginSector();
    });
    document.querySelectorAll(".return-menu").forEach((button) => listen(button, "click", () => {
      this.gameEngine.gameState = "menu";
      this.menuSystem.show("main-menu");
      this.updateStatus();
    }));
    listen($("toggle-audio"), "click", () => {
      this.audioManager.enabled = !this.audioManager.enabled;
      $("toggle-audio").textContent = this.audioManager.enabled ? "Sound on" : "Sound off";
      $("toggle-audio").setAttribute("aria-pressed", String(!this.audioManager.enabled));
      this.audioManager.audioContext?.resume().catch(() => {});
      $("toggle-audio").blur();
    });
    listen(document, "keydown", (event) => this.handleKey(event));
    listen(window, "blur", () => this.pauseGame());
    listen(window, "focus", () => this.story.resume());
    listen(document, "visibilitychange", () => {
      if (document.hidden) this.pauseGame();
      else this.story.resume();
    });
    this.gameEngine.on("scoreUpdate", (data) => this.updateScore(data));
    this.gameEngine.on("pressureUpdate", (data) => this.updatePressure(data));
    this.gameEngine.on("effect", (data) => this.view.createExplosion(data));
    this.gameEngine.on("clear", () => this.view.clear());
    this.gameEngine.on("shipLost", ({ ships }) => this.notify(`Ship lost · ${
      ships === 0 ? "no ships left" : ships === 1 ? "last ship incoming" : `${ships} ships left`}`));
    this.gameEngine.on("sectorLost", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      $("loss-penalty").textContent = data.penalty ? `SECTOR LOST / −${data.penalty} POINTS` : "SECTOR LOST";
      $("lost-score").textContent = data.score.toLocaleString();
      this.menuSystem.show("sector-lost");
      this.updateStatus();
    });
    this.gameEngine.on("missionComplete", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      $("mission-bonus").textContent = `APPLEPOLISHER DESTROYED / +${data.sectorBonus + data.shipBonus} BONUS`;
      $("mission-score").textContent = data.score.toLocaleString();
      // As in the original, finishing the mission sets the next start back to sector 1.
      this.recordProgress({ ...this.progress, lastSector: 1 });
      const finish = () => {
        this.gameEngine.gameState = "missionComplete";
        this.menuSystem.show("mission-complete");
        this.updateStatus();
      };
      if ($("show-stories").checked) this.story.show(FINALE_STORY, finish);
      else finish();
    });
    this.gameEngine.on("levelComplete", (data) => {
      $("level-bonus").textContent = data.shipBonus ?
        `ARENA CLEARED / +${data.sectorBonus} + ${data.shipsLeft} ${data.shipsLeft === 1 ? "SHIP" : "SHIPS"} × 20` :
        `ARENA CLEARED / +${data.sectorBonus} POINTS`;
      $("level-score").textContent = data.score.toLocaleString();
      // Clearing a sector earns the next one, even if the pilot stops here.
      this.recordProgress(recordSector(this.progress, data.level + 1));
      this.menuSystem.show("level-complete");
      this.updateStatus();
    });
  }

  handleKey(event) {
    if (this.story.active) {
      this.story.handleKey(event);
      return;
    }
    if (event.repeat || ["SELECT", "INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (this.menuSystem.currentMenu === "controls-menu") this.menuSystem.show("main-menu");
      else if (this.gameEngine.gameState === "running") this.pauseGame();
      else if (this.gameEngine.gameState === "paused") this.resumeGame();
    } else if (event.key === "?") {
      this.displayStats = !this.displayStats;
    } else if (event.key.toLowerCase() === "r" && this.gameEngine.gameState === "running") {
      const penalty = this.gameEngine.abandonSector();
      this.notify(penalty ? `Sector restarted · −${penalty} points` : "Sector restarted");
    }
  }

  retrySector() {
    if (this.gameEngine.gameState !== "sectorLost") return;
    this.gameEngine.restartLevel();
    this.enterFlight();
  }

  setControlMode(mode) {
    this.gameEngine.setControlMode(mode);
    $("control-mode").value = this.gameEngine.controlMode;
    $("controls-info").innerHTML = CONTROL_HINTS[this.gameEngine.controlMode];
  }

  startGame(sector = 1) {
    this.story.cancel();
    clearTimeout(this.notificationTimer);
    $("notification").classList.add("hidden");
    this.audioManager.audioContext?.resume().catch(() => {});
    this.gameEngine.startGame({ difficulty: $("difficulty").value, sector });
    this.beginSector();
  }

  showOpening() {
    const previousState = this.gameEngine.gameState;
    this.story.show(OPENING_STORY, () => {
      this.gameEngine.gameState = previousState;
      this.menuSystem.show("main-menu");
      this.updateStatus();
    });
  }

  recordProgress(progress) {
    this.progress = progress;
    writeProgress(this.storage, progress);
    this.renderSectorPicker();
  }

  renderSectorPicker() {
    // Like the original's LEVEL item: any sector up to the furthest reached,
    // starting from the last one flown. Hidden until there is a choice.
    const picker = $("start-sector");
    const { maxSector, lastSector } = this.progress;
    if (picker.options.length !== maxSector) {
      picker.replaceChildren(...Array.from({ length: maxSector }, (_, i) => new Option(`Sector ${i + 1}`, String(i + 1))));
    }
    picker.value = String(lastSector);
    picker.classList.toggle("hidden", maxSector < 2);
  }

  beginSector() {
    this.recordProgress(recordSector(this.progress, this.gameEngine.level));
    const briefing = getSectorStory(this.gameEngine.level);
    if (briefing && $("show-stories").checked) {
      this.story.show(briefing, () => this.enterFlight());
    } else this.enterFlight();
  }

  enterFlight() {
    this.gameEngine.gameState = "running";
    this.gameEngine.accumulator = 0;
    this.inputManager.resetKeys();
    this.lastTime = null;
    this.menuSystem.hide();
    this.updateStatus();
  }

  pauseGame() {
    if (this.story.active) {
      this.story.pause();
      return;
    }
    if (this.gameEngine.gameState !== "running") return;
    this.gameEngine.pause();
    this.menuSystem.show("main-menu");
    this.updateStatus();
  }

  resumeGame() {
    if (this.gameEngine.gameState !== "paused") return;
    this.gameEngine.resume();
    this.lastTime = null;
    this.menuSystem.hide();
    this.updateStatus();
  }

  frame(time) {
    const seconds = this.lastTime === null ? 0 : (time - this.lastTime) / 1000;
    this.lastTime = time;
    this.gameEngine.update(seconds);
    this.view.sync(this.gameEngine, seconds, this.displayStats);
    this.view.render();
  }

  updateScore(data) {
    this.updatePressure(data);
    $("score").textContent = String(data.score).padStart(6, "0");
    $("level").textContent = String(data.level).padStart(2, "0");
    $("ships").textContent = data.ships;
    $("balls-left").textContent = data.remainingBalls;
  }

  updatePressure(data) {
    $("pressure-status").textContent = data.reinforcementSeconds === null ? "NO REINFORCEMENTS" :
      data.reinforcementsActive ? "REINFORCEMENTS ACTIVE · WATCH THE ARRIVAL RINGS" :
      `REINFORCEMENTS IN ${data.reinforcementSeconds}s`;
  }

  updateStatus() {
    const states = { menu: "AWAITING PILOT", running: "FLIGHT IN PROGRESS", paused: "FLIGHT PAUSED", interlude: "INCOMING TRANSMISSION", sectorLost: "SECTOR LOST", levelComplete: "SECTOR CLEARED", missionComplete: "MISSION COMPLETE" };
    $("game-status").textContent = states[this.gameEngine.gameState];
  }

  notify(message) {
    clearTimeout(this.notificationTimer);
    $("notification").textContent = message;
    $("notification").classList.remove("hidden");
    this.notificationTimer = setTimeout(() => $("notification").classList.add("hidden"), 3000);
  }

  getGameEngine() { return this.gameEngine; }
  getInputManager() { return this.inputManager; }
  getAudioManager() { return this.audioManager; }

  destroy() {
    this.events.abort();
    clearTimeout(this.notificationTimer);
    this.story?.destroy();
    this.inputManager?.destroy();
    this.audioManager?.destroy();
    this.view?.dispose();
    this.gameEngine?.listeners.clear();
  }
}

window.koulesGame = new KoulesGame();
if (import.meta.hot) import.meta.hot.dispose(() => window.koulesGame.destroy());
