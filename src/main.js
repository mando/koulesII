import { GameEngine } from "./game/GameEngine.js";
import { ThreeRenderer } from "./rendering/ThreeRenderer.js";
import { InputManager } from "./input/InputManager.js";
import { AudioManager } from "./audio/AudioManager.js";
import { MenuSystem } from "./ui/MenuSystem.js";
import { StorySystem } from "./ui/StorySystem.js";
import { OPENING_STORY, FINALE_STORY, getSectorStory } from "./ui/storyContent.js";
import { layout, CONTROL_HINTS } from "./ui/layout.js";
import "./style.css";

const $ = (id) => document.getElementById(id);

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
    listen($("start-game"), "click", () => this.startGame(Number($("player-count").value)));
    listen($("control-mode"), "change", (event) => this.setControlMode(event.target.value));
    // Like the original menu, a new setting applies from the next sector start.
    listen($("difficulty"), "change", (event) => this.gameEngine.setDifficulty(event.target.value));
    listen($("play-again"), "click", () => this.startGame(Number($("player-count").value)));
    listen($("game-mode"), "change", () => this.labelCrews());
    listen($("next-round"), "click", () => {
      this.gameEngine.nextRound();
      this.enterFlight();
    });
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
    this.gameEngine.on("shipLost", ({ playerId, ships }) => this.notify(this.describeShipLoss(playerId, ships)));
    this.gameEngine.on("sectorLost", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      $("loss-penalty").textContent = data.penalty ? `SECTOR LOST / −${data.penalty} POINTS` : "SECTOR LOST";
      $("lost-score").textContent = data.score.toLocaleString();
      this.menuSystem.show("sector-lost");
      this.updateStatus();
    });
    this.gameEngine.on("roundOver", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      const solo = data.scores.length === 1;
      $("round-result").textContent = solo ? (data.points > 0 ? `LUNATIC DOWN / +${data.points}` :
        data.points < 0 ? `SHIP LOST / −${-data.points}` : "ROUND OVER") :
        data.winner === null ? "ROUND OVER / NO SURVIVORS" : `ROUND OVER / PILOT ${data.winner + 1} WINS`;
      $("round-over-title").textContent = data.winner === null ? "Nobody flies home." : solo ? "Still flying." : "Last ship flying.";
      $("round-summary").textContent = solo ? "The next round sends another lunatic." : "Every pilot gets a fresh ship next round.";
      $("round-scores").innerHTML = this.formatScores(data.scores);
      this.menuSystem.show("round-over");
      this.updateStatus();
    });
    this.gameEngine.on("missionComplete", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      $("mission-bonus").textContent = `APPLEPOLISHER DESTROYED / +${data.sectorBonus + data.shipBonus} BONUS`;
      $("mission-score").textContent = data.score.toLocaleString();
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
    } else if (event.key.toLowerCase() === "r" && this.gameEngine.gameState === "running" &&
      this.gameEngine.mode !== "deathmatch" &&
      (this.gameEngine.playerCount < 5 || event.shiftKey)) {
      const penalty = this.gameEngine.abandonSector();
      this.notify(penalty ? `Sector restarted · −${penalty} points` : "Sector restarted");
    }
  }

  labelCrews() {
    // Crew sizes read differently in each mode; a lone deathmatch pilot faces a lunatic.
    const deathmatch = $("game-mode").value === "deathmatch";
    for (const option of $("player-count").options) {
      const pilots = Number(option.value);
      option.textContent = pilots === 1 ? (deathmatch ? "1 pilot vs lunatic" : "1 pilot — solo") :
        deathmatch ? `${pilots} pilots` : `${pilots} pilots — co-op`;
    }
  }

  formatScore(score, digits) {
    return score < 0 ? `−${String(-score).padStart(digits - 1, "0")}` : String(score).padStart(digits, "0");
  }

  formatScores(scores) {
    return scores.map((score, playerId) => `<span class="pilot-${playerId + 1}">${this.formatScore(score, 4)}</span>`).join("");
  }

  describeShipLoss(playerId, ships) {
    if (this.gameEngine.mode === "deathmatch") return `Pilot ${playerId + 1} is down`;
    const left = ships === 0 ? "no ships left" : ships === 1 ? "last ship incoming" : `${ships} ships left`;
    return this.gameEngine.playerCount === 1 ? `Ship lost · ${left}` : `Pilot ${playerId + 1} ship lost · ${left}`;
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

  startGame(playerCount) {
    this.story.cancel();
    clearTimeout(this.notificationTimer);
    $("notification").classList.add("hidden");
    this.audioManager.audioContext?.resume().catch(() => {});
    this.gameEngine.startGame({ playerCount, difficulty: $("difficulty").value, mode: $("game-mode").value });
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

  beginSector() {
    // Deathmatch has no transmissions; the original just said GET READY.
    const briefing = this.gameEngine.mode === "deathmatch" ? null :
      getSectorStory(this.gameEngine.level, this.gameEngine.playerCount);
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
    const deathmatch = data.mode === "deathmatch";
    // Deathmatch pilots keep their own scores, shown in their colors.
    if (deathmatch && data.scores.length > 1) $("score").innerHTML = this.formatScores(data.scores);
    else $("score").textContent = this.formatScore(deathmatch ? data.scores[0] : data.score, 6);
    $("score").classList.toggle("scores", deathmatch);
    $("level-label").textContent = deathmatch ? "ROUND" : "SECTOR";
    $("level").textContent = String(data.level).padStart(2, "0");
    // Solo shows one count; a crew sees each pilot's ships in their color.
    $("ships").innerHTML = data.ships.length === 1 ? String(data.ships[0]) :
      data.ships.map((ships, playerId) => `<span class="pilot-${playerId + 1}">${ships}</span>`).join("");
    $("balls-left").textContent = data.remainingBalls;
  }

  updatePressure(data) {
    $("pressure-status").textContent = data.reinforcementSeconds === null ? "NO REINFORCEMENTS" :
      data.reinforcementsActive ? "REINFORCEMENTS ACTIVE · WATCH THE ARRIVAL RINGS" :
      `REINFORCEMENTS IN ${data.reinforcementSeconds}s`;
  }

  updateStatus() {
    const states = { menu: "AWAITING PILOT", running: "FLIGHT IN PROGRESS", paused: "FLIGHT PAUSED", interlude: "INCOMING TRANSMISSION", sectorLost: "SECTOR LOST", levelComplete: "SECTOR CLEARED", missionComplete: "MISSION COMPLETE", roundOver: "ROUND OVER" };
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
