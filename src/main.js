import { getStartBonus } from "./game/progression.js";
import { GameEngine } from "./game/GameEngine.js";
import { WORLD, fitWorld, resizeWorld } from "./game/world.js";
import { ThreeRenderer } from "./rendering/ThreeRenderer.js";
import { InputManager } from "./input/InputManager.js";
import { TouchControls } from "./input/TouchControls.js";
import { AudioManager } from "./audio/AudioManager.js";
import { MenuSystem } from "./ui/MenuSystem.js";
import { OnlineLobby } from "./ui/OnlineLobby.js";
import { ScoreBoard } from "./ui/ScoreBoard.js";
import { StorySystem } from "./ui/StorySystem.js";
import { OPENING_STORY, FINALE_STORY, getSectorStory } from "./ui/storyContent.js";
import { layout, CONTROL_HINTS, onlineHint } from "./ui/layout.js";
import { readProgress, recordSector, writeProgress } from "./game/progress.js";
import { readSettings, writeSettings } from "./ui/settings.js";
import { SOUNDTRACKS } from "./audio/styles/index.js";
import { musicCue } from "./audio/cue.js";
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

/** The value of the checked radio button in a group. */
const checkedChoice = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value;
const checkChoice = (name, value) => {
  const input = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
};

export class KoulesGame {
  constructor() {
    $("app").innerHTML = layout;
    this.displayStats = false;
    this.lastTime = null;
    this.events = new AbortController();
    try {
      this.view = new ThreeRenderer($("game-container"));
      this.inputManager = new InputManager();
      this.storage = browserStorage();
      this.settings = readSettings(this.storage);
      this.audioManager = new AudioManager(undefined, { soundtrack: this.settings.soundtrack });
      this.gameEngine = new GameEngine(this.inputManager, this.audioManager);
      // An online guest flies a copy of the host's game; this one waits.
      this.soloEngine = this.gameEngine;
      this.online = null;
      this.touchControls = new TouchControls({
        inputManager: this.inputManager,
        stick: $("touch-stick"),
        brakeButton: $("touch-brake"),
        isFlying: () => this.gameEngine.gameState === "running",
      });
      this.menuSystem = new MenuSystem(this);
      this.scoreBoard = new ScoreBoard({ menuSystem: this.menuSystem, storage: this.storage });
      this.story = new StorySystem(this);
      this.lobby = new OnlineLobby(this);
      this.progress = readProgress(this.storage);
      this.renderSectorPicker();
      this.renderSoundtrackPicker();
      this.applyAudioSettings();
      this.setupEvents();
      this.bindEngine(this.gameEngine);
      this.applyFlightSettings();
      this.gameEngine.initLevel();
      this.view.sync(this.gameEngine, 0, false);
      $("loading").classList.add("hidden");
      this.view.renderer.setAnimationLoop((time) => this.frame(time));
      if (!this.lobby.openInvitation()) this.showOpening();
    } catch (error) {
      console.error("KoulesII could not start:", error);
      this.story?.destroy();
      this.scoreBoard?.destroy();
      this.lobby?.destroy();
      this.view?.dispose();
      this.touchControls?.destroy();
      this.inputManager?.destroy();
      this.audioManager?.destroy();
      this.events.abort();
      $("loading").textContent = "Unable to start the game. Please use a browser with WebGL 2 and hardware acceleration enabled, then reload.";
    }
  }

  setupEvents() {
    const listen = (target, event, callback, options = {}) =>
      target.addEventListener(event, callback, { ...options, signal: this.events.signal });
    listen($("start-game"), "click", () => this.startGame(this.chosenSector()));
    listen($("start-sector"), "click", (event) => {
      const step = Number(event.target.closest("[data-step]")?.dataset.step);
      if (step) this.chooseSector(this.chosenSector() + step);
    });
    listen($("start-sector-input"), "change", () => this.chooseSector(this.chosenSector()));
    listen($("start-sector-input"), "input", () => this.renderStartBonus());
    // Enter in the sector box launches, like the button beside it.
    listen($("start-sector-input"), "keydown", (event) => {
      if (event.key === "Enter") this.startGame(this.chosenSector());
    });
    listen($("control-mode"), "change", (event) => {
      this.setControlMode(event.target.value);
      this.saveSettings({ controlMode: this.gameEngine.controlMode });
    });
    // A new difficulty applies to the next game.
    listen($("difficulty"), "change", (event) => {
      this.gameEngine.setDifficulty(event.target.value);
      this.saveSettings({ difficulty: this.gameEngine.difficulty });
    });
    listen($("show-stories"), "change", (event) => this.saveSettings({ stories: event.target.checked }));
    listen($("play-again"), "click", () => this.playAgain());
    listen($("resume-game"), "click", () => this.resumeGame());
    listen($("pause-game"), "click", () => this.pauseGame());
    listen($("restart-sector"), "click", () => {
      this.resumeGame();
      this.restartSector();
    });
    listen($("show-settings"), "click", () => this.menuSystem.show("settings-menu"));
    listen($("show-controls"), "click", () => this.menuSystem.show("controls-menu"));
    listen($("replay-opening"), "click", () => this.showOpening());
    document.querySelectorAll(".back-to-menu").forEach((button) =>
      listen(button, "click", () => this.menuSystem.show("main-menu")));
    listen($("fly-again"), "click", () => this.flyAgain());
    listen($("next-level"), "click", () => this.nextSector());
    document.querySelectorAll(".return-menu").forEach((button) => listen(button, "click", () => {
      if (this.online) {
        this.leaveOnline();
        return;
      }
      this.gameEngine.gameState = "menu";
      this.menuSystem.show("main-menu");
      this.updateStatus();
    }));
    listen($("toggle-audio"), "click", () => this.changeAudio({ sound: !this.settings.sound }));
    listen($("toggle-music"), "click", () => this.changeAudio({ music: !this.settings.music }));
    listen($("soundtrack"), "change", (event) => {
      this.changeAudio({ soundtrack: event.target.value });
      this.releaseFocus(event.target);
    });
    // Closing the list, even on the same soundtrack or with Escape, moves focus
    // from an option back to the select: release it then too.
    listen($("soundtrack"), "focus", (event) => {
      if ($("soundtrack").contains(event.relatedTarget)) this.releaseFocus(event.target);
    });
    // While the soundtrack list has focus it takes the arrow keys, so clicking
    // anywhere else hands them back to the ship.
    for (const type of ["pointerdown", "pointerup"]) {
      listen(document, type, (event) => {
        if (!$("soundtrack").contains(event.target)) this.releaseFocus($("soundtrack"));
      }, { capture: true });
    }
    // Browsers start audio only after the player interacts with the page.
    // Touch browsers count a tap only once the finger lifts.
    listen(document, "pointerdown", () => this.audioManager.resume(), { capture: true });
    for (const type of ["pointerup", "touchend", "click", "keydown"]) {
      listen(document, type, () => this.audioManager.refresh(), { capture: true });
    }
    listen(document, "click", (event) => {
      if (event.target.closest?.("button")) this.audioManager.playSound("ui");
    });
    listen(document, "keydown", (event) => this.handleKey(event));
    // Looking away does not stop an online game for the others. A host still
    // alone is probably sending someone the link.
    listen(window, "blur", () => {
      if (!this.online || this.online.guests?.length === 0) this.pauseGame();
    });
    listen(window, "focus", () => this.story.resume());
    listen(document, "visibilitychange", () => {
      this.audioManager.setHidden(document.hidden);
      // A hidden host cannot run the game, so it pauses for the crew.
      if (document.hidden) {
        if (this.online?.isHost !== false) this.pauseGame();
        if (this.online?.isHost) this.online.tick();
      }
      else this.story.resume();
    });
  }

  /** Shows what an engine reports, whether it is the real one or an online guest's copy. */
  bindEngine(engine) {
    engine.on("scoreUpdate", (data) => this.updateScore(data));
    engine.on("pressureUpdate", (data) => this.updatePressure(data));
    engine.on("effect", (data) => this.view.createExplosion(data));
    engine.on("clear", () => {
      this.view.clear();
      this.shapeArena();
    });
    engine.on("shipLost", ({ ships, replaced }) => this.notify(`Ship lost · ${
      ships === 0 ? "no ships left" : !replaced ? "no replacement left" : ships === 1 ? "last ship incoming" : `${ships} ships left`}`));
    engine.on("gameOver", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      this.audioManager.playJingle("lost");
      $("final-sector").textContent = `LOST IN SECTOR ${data.level}`;
      $("fly-again-label").textContent = data.level > 1 ? `Fly again from sector ${data.level}` : "Fly again";
      $("final-score").textContent = data.score.toLocaleString();
      this.offerScore("game-over", data);
      this.menuSystem.show("game-over");
      this.updateStatus();
    });
    engine.on("missionComplete", (data) => {
      clearTimeout(this.notificationTimer);
      $("notification").classList.add("hidden");
      this.audioManager.playJingle("complete");
      $("mission-bonus").textContent = `APPLEPOLISHER DESTROYED / +${data.sectorBonus + data.shipBonus + (data.startBonus ?? 0)} BONUS`;
      $("mission-score").textContent = data.score.toLocaleString();
      // As in the original, finishing the mission sets the next start back to sector 1.
      this.recordProgress({ ...this.progress, lastSector: 1 });
      const finish = () => {
        this.gameEngine.gameState = "missionComplete";
        this.offerScore("mission-complete", data);
        this.menuSystem.show("mission-complete");
        this.updateStatus();
      };
      if ($("show-stories").checked && !this.online) this.story.show(FINALE_STORY, finish);
      else finish();
    });
    engine.on("levelComplete", (data) => {
      this.audioManager.playJingle("clear");
      $("level-bonus").textContent = data.shipBonus ?
        `ARENA CLEARED / +${data.sectorBonus} + ${data.shipsLeft} ${data.shipsLeft === 1 ? "SHIP" : "SHIPS"} × 20` :
        `ARENA CLEARED / +${data.sectorBonus} POINTS`;
      $("level-score").textContent = data.score.toLocaleString();
      const notes = [];
      if (data.startBonus) notes.push(`Start bonus: +${data.startBonus.toLocaleString()} points.`);
      if (data.shipsEarned) notes.push(`Flight control found you ${data.shipsEarned === 1 ? "another ship" : `${data.shipsEarned} more ships`}.`);
      $("level-note").textContent = notes.join(" ") || "Flight control has another assignment.";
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
    // Lists and typing keep their keys; radio buttons and checkboxes have no use for these.
    if (event.repeat || event.target.closest?.("select, textarea, input:not([type=radio], [type=checkbox])")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (["controls-menu", "settings-menu", "together-menu"].includes(this.menuSystem.currentMenu)) this.menuSystem.show("main-menu");
      else if (this.menuSystem.currentMenu === "scores-menu") this.scoreBoard.close();
      else if (this.gameEngine.gameState === "running") this.pauseGame();
      else if (this.gameEngine.gameState === "paused") this.resumeGame();
    } else if (event.key === "?") {
      this.displayStats = !this.displayStats;
    } else if (event.key.toLowerCase() === "r" && this.gameEngine.gameState === "running" && this.gameEngine.crewSize === 1) {
      // A restart costs the whole crew a ship, so with company it takes a trip to the pause menu.
      this.restartSector();
    }
  }

  restartSector() {
    const restarted = this.gameEngine.abandonSector();
    this.notify(restarted ? "Sector restarted · −1 ship" : this.gameEngine.crewSize === 1 ? "Last ship · no restarts" : "Too few ships to restart");
  }

  /** Starts a new game at the sector the last one ended in, without repeating its briefing. */
  flyAgain() {
    if (this.gameEngine.gameState !== "gameOver") return;
    if (this.askHost("again")) return;
    this.gameEngine.startGame({ difficulty: checkedChoice("difficulty"), sector: this.gameEngine.level, ...this.nextCrew() });
    this.enterFlight();
  }

  /** Fits the arena to a touch screen at the start of each sector, so turning
   * the device mid-flight never moves the walls. Elsewhere the space is hidden,
   * and the arena keeps the original's shape.
   */
  shapeArena() {
    // Online, everyone shares one arena, so guests take the host's.
    const { clientWidth: width, clientHeight: height } = $("arena-space");
    if (!resizeWorld(this.gameEngine.arena ?? fitWorld({ width, height }))) return;
    document.documentElement.style.setProperty("--arena-aspect", WORLD.width / WORLD.height);
    this.view.rebuildArena();
  }

  offerScore(menuId, { score, level }) {
    // The boards rank solo flights; a crew's score would not compare.
    if (this.gameEngine.crewSize > 1) {
      this.scoreBoard.withdraw();
      return;
    }
    this.scoreBoard.offer(menuId, { score, sector: level, difficulty: this.gameEngine.gameDifficulty });
  }

  setControlMode(mode) {
    this.gameEngine.setControlMode(mode);
    checkChoice("control-mode", this.gameEngine.controlMode);
    this.renderControlHints();
  }

  renderControlHints() {
    const me = this.gameEngine.me ?? 0;
    $("controls-info").innerHTML = this.online ? onlineHint(me) : CONTROL_HINTS[this.gameEngine.controlMode];
    // Names come from players, so they are only ever set as text.
    if (this.online) $("controls-info").querySelector("span").textContent = `You are ${this.lobby.pilotName(me)}`;
  }

  startGame(sector = 1, crew = { crew: 1 }) {
    this.story.cancel();
    clearTimeout(this.notificationTimer);
    $("notification").classList.add("hidden");
    this.audioManager.resume();
    this.gameEngine.startGame({ difficulty: checkedChoice("difficulty"), sector, ...crew });
    this.renderControlHints();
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

  playAgain() {
    if (this.gameEngine.gameState === "missionComplete" && !this.askHost("again")) this.startGame(1, this.nextCrew());
  }

  nextSector() {
    if (this.gameEngine.gameState !== "levelComplete" || this.askHost("next")) return;
    this.gameEngine.nextLevel();
    this.beginSector();
  }

  /** Online guests ask the host's game to do things. Returns whether this did. */
  askHost(action) {
    if (this.online?.isHost !== false) return false;
    this.online.request(action);
    return true;
  }

  /** Does what an online guest asked for, if the game is at that point. */
  handleRequest(action) {
    if (action === "pause") this.pauseGame();
    // A hidden page draws no frames, so its game would not move.
    else if (document.hidden) this.online.tell({ type: "away" });
    else if (action === "resume") this.resumeGame();
    else if (action === "next") this.nextSector();
    else if (this.gameEngine.gameState === "gameOver") this.flyAgain();
    else this.playAgain();
  }

  /** Who flies in the next game: online, whoever is here now. */
  nextCrew() {
    return this.online ? this.online.launch() : { crew: 1 };
  }

  launchOnline() {
    this.startGame(this.chosenSector(), this.nextCrew());
  }

  joinOnline(session) {
    this.online = session;
    this.gameEngine = session.engine;
    this.gameEngine.setControlMode(this.settings.controlMode);
    this.bindEngine(this.gameEngine);
    this.updateStatus();
  }

  enterOnlineSector() {
    this.recordProgress(recordSector(this.progress, this.gameEngine.level));
    this.renderControlHints();
    this.enterFlight();
    this.notify(`You are ${this.lobby.pilotName(this.gameEngine.me)}`);
  }

  showOnlineState(state) {
    if (state === "paused") this.menuSystem.show("main-menu");
    else this.menuSystem.hide();
    this.inputManager.resetKeys();
    this.lastTime = null;
    this.updateStatus();
  }

  /** Leaves the online game and goes back to solo play, saying why if it was not the player's choice. */
  leaveOnline(reason = "") {
    this.lobby.leave();
    this.online = null;
    this.gameEngine = this.soloEngine;
    this.gameEngine.crewSize = 1;
    this.gameEngine.initLevel();
    this.gameEngine.gameState = "menu";
    clearTimeout(this.notificationTimer);
    $("notification").classList.add("hidden");
    this.setControlMode(this.settings.controlMode);
    this.lobby.open(reason);
    this.updateStatus();
  }

  recordProgress(progress) {
    this.progress = progress;
    writeProgress(this.storage, progress);
    this.renderSectorPicker();
  }

  renderSectorPicker() {
    // Like the original's LEVEL item: any sector up to the furthest reached,
    // starting from the last one flown. Hidden until there is a choice.
    const { maxSector, lastSector } = this.progress;
    $("start-sector-input").max = String(maxSector);
    $("start-sector").classList.toggle("hidden", maxSector < 2);
    this.chooseSector(lastSector);
  }

  /** The sector the picker shows, kept to a whole number from 1 to the furthest reached. */
  chosenSector() {
    const value = Math.round(Number($("start-sector-input").value));
    if (!Number.isFinite(value)) return this.progress.lastSector;
    return Math.min(Math.max(value, 1), this.progress.maxSector);
  }

  chooseSector(sector) {
    const input = $("start-sector-input");
    const value = Math.min(Math.max(sector, 1), this.progress.maxSector);
    input.value = String(value);
    for (const button of $("start-sector").querySelectorAll("[data-step]")) {
      button.disabled = value + Number(button.dataset.step) < 1 || value + Number(button.dataset.step) > this.progress.maxSector;
    }
    this.renderStartBonus();
  }

  renderStartBonus() {
    const bonus = getStartBonus(this.chosenSector());
    $("start-bonus").classList.toggle("hidden", !bonus);
    $("start-bonus").textContent = `+${bonus.toLocaleString()} points when you clear sector ${this.chosenSector()}`;
  }

  beginSector() {
    this.recordProgress(recordSector(this.progress, this.gameEngine.level));
    const briefing = getSectorStory(this.gameEngine.level);
    if (briefing && $("show-stories").checked && !this.online) {
      this.story.show(briefing, () => this.enterFlight());
    } else this.enterFlight();
  }

  enterFlight() {
    this.audioManager.playJingle("launch");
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
    if (this.gameEngine.gameState !== "running" || this.askHost("pause")) return;
    this.gameEngine.pause();
    this.menuSystem.show("main-menu");
    this.updateStatus();
  }

  resumeGame() {
    if (this.gameEngine.gameState !== "paused" || this.askHost("resume")) return;
    this.gameEngine.resume();
    this.lastTime = null;
    this.menuSystem.hide();
    this.updateStatus();
  }

  frame(time) {
    const seconds = this.lastTime === null ? 0 : (time - this.lastTime) / 1000;
    this.lastTime = time;
    this.gameEngine.update(seconds);
    this.online?.tick();
    this.view.sync(this.gameEngine, seconds, this.displayStats);
    this.view.render();
    this.updateAudio();
  }

  updateAudio() {
    const engine = this.gameEngine;
    // One engine rumble covers the crew, from the middle of whoever is thrusting.
    const thrusting = engine.gameState === "running" ? engine.fleet.filter((ship) => ship?.live && ship.thrusting) : [];
    this.audioManager.updateEngine({
      thrusting: thrusting.length > 0,
      x: thrusting.length ? thrusting.reduce((sum, ship) => sum + ship.x, 0) / thrusting.length : engine.ship?.x,
    });
    const live = engine.objects.filter((obj) => obj.live);
    this.audioManager.setMusicCue(musicCue({
      storyActive: this.story.active,
      gameState: engine.gameState,
      level: engine.level,
      reinforcementsActive: engine.pressureStatus().reinforcementsActive,
      liveEnemies: engine.balls.filter((ball) => ball.live).length,
      hazards: live.some((obj) => ["lunatic", "inspector", "magnet"].includes(obj.type) || obj.tether != null),
      ships: engine.ships,
    }));
  }

  /**
   * Takes focus off a control, including after the browser hands it back: a
   * closing list returns focus to its select once the choice is made.
   */
  releaseFocus(element) {
    const release = () => {
      if (document.activeElement === element) element.blur();
    };
    release();
    setTimeout(release);
  }

  renderSoundtrackPicker() {
    $("soundtrack").innerHTML = SOUNDTRACKS.map(({ id, name, blurb }) => `<option value="${id}" title="${blurb}">${name}</option>`).join("");
  }

  applyAudioSettings() {
    const { sound, music, soundtrack } = this.settings;
    this.audioManager.setSoundtrack(soundtrack);
    this.audioManager.setSoundEnabled(sound);
    this.audioManager.setMusicEnabled(music);
    $("soundtrack").value = soundtrack;
    $("toggle-audio").textContent = sound ? "Sound on" : "Sound off";
    $("toggle-audio").setAttribute("aria-pressed", String(!sound));
    $("toggle-music").textContent = music ? "Music on" : "Music off";
    $("toggle-music").setAttribute("aria-pressed", String(!music));
  }

  applyFlightSettings() {
    const { controlMode, difficulty, stories } = this.settings;
    this.setControlMode(controlMode);
    checkChoice("difficulty", difficulty);
    this.gameEngine.setDifficulty(difficulty);
    $("show-stories").checked = stories;
  }

  saveSettings(change) {
    this.settings = { ...this.settings, ...change };
    writeSettings(this.storage, this.settings);
  }

  changeAudio(change) {
    this.saveSettings(change);
    this.applyAudioSettings();
    this.audioManager.resume();
    document.activeElement?.blur();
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
    const states = { menu: "AWAITING PILOT", running: "FLIGHT IN PROGRESS", paused: "FLIGHT PAUSED", interlude: "INCOMING TRANSMISSION", gameOver: "GAME OVER", levelComplete: "SECTOR CLEARED", missionComplete: "MISSION COMPLETE" };
    $("game-status").textContent = states[this.gameEngine.gameState];
    // The touch layout shows its flight controls only while flying.
    document.body.dataset.state = this.gameEngine.gameState;
    if (this.gameEngine.gameState !== "running") this.touchControls.reset();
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
    this.scoreBoard?.destroy();
    this.lobby?.destroy();
    this.touchControls?.destroy();
    this.inputManager?.destroy();
    this.audioManager?.destroy();
    this.view?.dispose();
    this.gameEngine?.listeners.clear();
  }
}

window.koulesGame = new KoulesGame();
if (import.meta.hot) import.meta.hot.dispose(() => window.koulesGame.destroy());
