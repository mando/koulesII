import { MAX_CREW } from "../game/GameEngine.js";
import { readCode } from "../game/roomCode.js";
import { safeName } from "../game/names.js";
import { cleanName } from "../game/scoreEntry.js";
import { GuestSession } from "../net/GuestSession.js";
import { HostSession } from "../net/HostSession.js";
import { Peer } from "../net/Peer.js";
import { answerGuest, closeRoom, createRoom, joinRoom, listGame, listGames, waitForGuests } from "../net/roomApi.js";

const $ = (id) => document.getElementById(id);
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;
const COLORS = ["blue", "red", "green", "yellow", "violet"];
const gameName = (host) => host ? `${host}’s game` : "Online game";
const describePilot = (pilot, name) => `${name || `Pilot ${pilot + 1}`} (${COLORS[pilot]})`;
const REFUSALS = { full: "That game is full." };
// How long to keep knocking when the host does not answer.
const KNOCK_MS = 3 * 60_000;
// How long to wait for a new guest to say their name.
const HELLO_MS = 1500;
// How often the menus check for open games.
const LIST_MS = 10_000;
const sentenceCase = (id) => id[0].toUpperCase() + id.slice(1).replace("-", " ");

/** Starting, finding, joining, and sharing online games. The menus ask the
 * server which games are open, and say nothing about the player. No address
 * reaches another player until this one starts or joins a game.
 */
export class OnlineLobby {
  constructor(game) {
    this.game = game;
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    // The offline export has no server to introduce anyone.
    this.available = /^https?:$/.test(window.location.protocol) && typeof RTCPeerConnection === "function";
    $("show-together").classList.toggle("hidden", !this.available);
    $("show-together").addEventListener("click", () => this.open(), options);
    $("show-open-games").addEventListener("click", () => this.open(), options);
    $("host-open").addEventListener("click", () => this.host({ open: true }), options);
    $("host-private").addEventListener("click", () => this.host({ open: false }), options);
    $("open-games-list").addEventListener("click", (event) => {
      const { code } = event.target.closest("button")?.dataset ?? {};
      if (code) this.join(code);
    }, options);
    // The name used for high scores is a good first guess.
    $("pilot-name").value = game.settings.pilotName || game.scoreBoard.posted.name;
    this.listTimer = setInterval(() => this.refreshGames(), LIST_MS);
    document.addEventListener("visibilitychange", () => this.refreshGames(), options);
    $("join-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.join($("room-code").value);
    }, options);
    // Enter goes on to join an invitation, or a code already typed.
    $("pilot-name").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && $("room-code").value) this.join($("room-code").value);
    }, options);
    $("copy-link").addEventListener("click", () => this.copyLink(), options);
    $("copy-code").addEventListener("click", () => {
      // Otherwise Space, the brake, would press it again.
      $("copy-code").blur();
      this.copyLink();
    }, options);
    $("leave-room").addEventListener("click", () => game.leaveOnline(), options);
    window.addEventListener("hashchange", () => this.openInvitation(), options);
    window.addEventListener("pagehide", () => this.leave(), options);
  }

  open(message = "") {
    this.say(message);
    this.game.menuSystem.show("together-menu");
  }

  /** Asks which games are open, while a menu that shows them is up. */
  async refreshGames() {
    const { game } = this;
    if (!this.available || document.hidden || this.listing || game.online || game.gameEngine.gameState !== "menu"
      || !["main-menu", "together-menu"].includes(game.menuSystem.currentMenu)) return;
    this.listing = true;
    // Without an answer there is nothing to show; the buttons explain if the service is down.
    const games = await listGames(this.events.signal).then((result) => result.games, () => null);
    this.listing = false;
    if (!this.events.signal.aborted) this.showGames(Array.isArray(games) ? games.filter(({ code }) => code !== this.closed) : null);
  }

  showGames(games) {
    // Rebuilding an unchanged list could pull a button from under a finger.
    const shown = JSON.stringify(games);
    if (shown === this.shownGames) return;
    this.shownGames = shown;
    $("open-games").classList.toggle("hidden", !games);
    $("no-open-games").classList.toggle("hidden", !games || games.length > 0);
    $("show-open-games").classList.toggle("hidden", !games?.length);
    const pilots = games?.reduce((sum, game) => sum + game.pilots, 0);
    $("show-open-games").textContent = `${pilots} ${pilots === 1 ? "pilot" : "pilots"} playing now · Join in`;
    $("open-games-list").replaceChildren(...(games ?? []).map(({ code, name, pilots, sector, difficulty }) => {
      const row = document.createElement("li");
      const about = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = gameName(safeName(name));
      const details = document.createElement("small");
      details.textContent = `${pilots} ${pilots === 1 ? "pilot" : "pilots"} · Sector ${sector} · ${sentenceCase(difficulty)}`;
      about.append(title, details);
      const button = document.createElement("button");
      button.className = "secondary-button";
      const full = pilots >= MAX_CREW;
      button.textContent = full ? "Full" : "Join";
      button.disabled = full || this.isBusy;
      button.dataset.code = code;
      button.setAttribute("aria-label", `${title.textContent}: ${full ? "full" : "join"}`);
      row.append(about, button);
      return row;
    }));
  }

  /** Opens an invitation link's room code, ready to join. The player still chooses to. */
  openInvitation() {
    const { hash } = window.location;
    if (!this.available || !hash.startsWith("#room=")) return false;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (this.game.online || this.game.gameEngine.gameState !== "menu") return false;
    this.game.story.cancel();
    this.game.gameEngine.gameState = "menu";
    $("room-code").value = readCode(hash);
    const named = Boolean($("pilot-name").value);
    const invited = named ? "You’re invited. Join when you’re ready." : "You’re invited. Type your pilot name, then join.";
    this.open($("room-code").value ? invited : "That invitation link is incomplete. Ask for the code.");
    $(named ? "join-room" : "pilot-name").focus();
    return true;
  }

  say(message) {
    $("together-status").textContent = message;
  }

  begin() {
    this.leave();
    this.attempt = new AbortController();
    return this.attempt.signal;
  }

  busy(on) {
    this.isBusy = on;
    for (const id of ["host-open", "host-private", "join-room"]) $(id).disabled = on;
    // Rebuild the list with its buttons on or off.
    const games = JSON.parse(this.shownGames ?? "null");
    this.shownGames = undefined;
    this.showGames(games);
  }

  /** The player's name, remembered for next time, or empty after asking for one. */
  takeName() {
    const name = cleanName($("pilot-name").value);
    $("pilot-name").value = name;
    if (name) this.game.saveSettings({ pilotName: name });
    else {
      this.say("Type your pilot name first.");
      $("pilot-name").focus();
    }
    return name;
  }

  async host({ open }) {
    const name = this.takeName();
    if (!name) return;
    const signal = this.begin();
    this.busy(true);
    this.say("Starting a game…");
    try {
      const listedAs = open ? name : "";
      const room = await createRoom(listedAs, signal);
      if (signal.aborted) {
        closeRoom(room);
        return;
      }
      this.session = new HostSession({
        engine: this.game.gameEngine, name, open,
        onSector: () => this.advertise(),
        onRoster: (pilots, names) => {
          this.showRoster(pilots, names, { you: 0, open });
          this.advertise();
        },
        onRequest: (action) => this.game.handleRequest(action),
      });
      this.game.online = this.session;
      this.openRoom(room);
      this.showRoster([0], [name], { you: 0, open });
      this.game.launchOnline();
      this.game.notify(`${open ? "Anyone" : "Friends"} can join · code ${spaced(room.code)}`);
      this.greet(this.session, signal);
    } catch (error) {
      if (!signal.aborted) this.say(error.message);
    } finally {
      this.busy(false);
    }
  }

  /** Keeps an open game's line in the list current. A private game is never listed. */
  advertise() {
    const { room, session } = this;
    if (!room || !session?.open) return;
    const { level: sector, gameDifficulty: difficulty } = this.game.gameEngine;
    listGame(room, { pilots: session.pilots.length, sector, difficulty }).catch(() => {});
  }

  openRoom(room) {
    this.room = room;
    this.session.code = room.code;
    this.showCode(room.code);
  }

  showCode(code) {
    $("room-link").value = `${window.location.origin}${window.location.pathname}#room=${code}`;
    $("room-code-shown").textContent = spaced(code);
    $("copy-code").textContent = spaced(code);
  }

  /** Shows the invitation in the pause menu and beside the score while online. */
  showInvitation(shown) {
    for (const id of ["room-panel", "hud-room"]) $(id).classList.toggle("hidden", !shown);
  }

  /** Answers the door for as long as the game is open. */
  async greet(session, signal) {
    while (!signal.aborted) {
      try {
        const { guests } = await waitForGuests(this.room, signal);
        for (const guest of guests) this.welcome(session, guest, signal);
      } catch (error) {
        if (signal.aborted) return;
        await new Promise((resolve) => setTimeout(resolve, 2000));
        // The service restarted and forgot the room, so open another.
        if (error.status === 404 && !signal.aborted) {
          const room = await createRoom(session.open ? session.name : "", signal).catch(() => null);
          if (room && signal.aborted) closeRoom(room);
          else if (room) {
            this.openRoom(room);
            session.shareRoster();
          }
        }
      }
    }
  }

  async welcome(session, { id, offer }, signal) {
    const { room } = this;
    if (session.full) {
      answerGuest(room, id, { refused: "full" }).catch(() => {});
      return;
    }
    const peer = new Peer();
    signal.addEventListener("abort", () => peer.close(), { once: true });
    try {
      await answerGuest(room, id, { answer: await peer.answer(offer) });
      await peer.opened;
      const hello = await peer.next(HELLO_MS);
      if (peer.over) return;
      // Someone else may have taken the last place while they were connecting.
      if (session.full) {
        peer.send({ type: "refused", reason: "full" });
        setTimeout(() => peer.close(), 1000);
      } else session.addGuest(peer, hello?.type === "hello" ? safeName(hello.name) : "");
    } catch {
      peer.close();
      if (!signal.aborted) this.game.notify("Someone tried to join, but your networks wouldn’t connect directly.");
    }
  }

  async join(text) {
    const code = readCode(text);
    if (!code) {
      this.say("Type the six-letter code, or paste the link.");
      $("room-code").focus();
      return;
    }
    const name = this.takeName();
    if (!name) return;
    const signal = this.begin();
    this.busy(true);
    this.say("Finding the game…");
    try {
      const peer = await this.knock(code, signal);
      // Names go straight to the host, never through the server.
      peer.send({ type: "hello", name });
      this.enter(peer, code);
    } catch (error) {
      if (!signal.aborted) this.say(error.message);
    } finally {
      this.busy(false);
    }
  }

  /** Connects to the host, trying again while they are away from the game. */
  async knock(code, signal) {
    const giveUp = performance.now() + KNOCK_MS;
    while (true) {
      const peer = new Peer();
      signal.addEventListener("abort", () => peer.close(), { once: true });
      try {
        const { answer, refused } = await joinRoom(code, await peer.offer(), signal);
        if (refused) throw new Error(REFUSALS[refused] ?? "The host turned you away.");
        this.say("Connecting…");
        await peer.accept(answer);
        await peer.opened;
        return peer;
      } catch (error) {
        peer.close();
        if (error.status !== 504 || signal.aborted || performance.now() > giveUp) throw error;
        this.say("The host is away from the game. Still trying…");
      }
    }
  }

  enter(peer, code) {
    const { game } = this;
    this.session = new GuestSession({
      peer, inputManager: game.inputManager, audioManager: game.audioManager,
      onRoster: (pilots, names, { you, code: current, open }) => {
        // The code changes if the service had to start over.
        if (readCode(current)) this.showCode(readCode(current));
        this.showRoster(pilots, names.map(safeName), { you, open: open === true });
      },
      onRefused: (reason) => game.leaveOnline(REFUSALS[reason] ?? "The host turned you away."),
      onSector: () => game.enterOnlineSector(),
      onState: (state) => game.showOnlineState(state),
      onAway: () => game.notify("The host is away. The game can go on when they’re back."),
      onLeave: () => game.leaveOnline("You lost the connection to the host."),
    });
    game.joinOnline(this.session);
    this.showCode(code);
    this.showInvitation(true);
    // A game under way replaces this at once.
    game.menuSystem.show("room-menu");
    this.session.start();
  }

  pilotName(pilot) {
    return describePilot(pilot, this.names?.get(pilot));
  }

  showRoster(pilots, names, { you, open }) {
    $("room-name").textContent = gameName(names[pilots.indexOf(0)]);
    $("room-open").classList.toggle("hidden", !open);
    const before = this.pilots;
    const leaver = before?.find((pilot) => !pilots.includes(pilot));
    const farewell = leaver !== undefined && `${this.pilotName(leaver)} left`;
    this.pilots = pilots;
    this.names = new Map(pilots.map((pilot, i) => [pilot, names[i]]));
    $("room-pilots").replaceChildren(...pilots.map((pilot) => {
      const row = document.createElement("li");
      row.className = `pilot-${pilot + 1}`;
      const notes = [pilot === you && "you", pilot === 0 && "host"].filter(Boolean);
      row.textContent = this.pilotName(pilot) + (notes.length ? ` · ${notes.join(", ")}` : "");
      return row;
    }));
    this.showInvitation(true);
    if (!before) return;
    const joined = pilots.find((pilot) => !before.includes(pilot));
    if (joined !== undefined) this.game.notify(`${this.pilotName(joined)} joined`);
    else if (farewell) this.game.notify(farewell);
  }

  async copyLink() {
    const link = $("room-link");
    try {
      await navigator.clipboard.writeText(link.value);
      this.game.notify("Link copied");
    } catch {
      // Without permission to copy, select it where it can be seen.
      this.game.pauseGame();
      link.select();
      this.game.notify("Copy the selected link");
    }
  }

  /** Ends the game for others if this is the host, or leaves it, or stops trying to join. */
  leave() {
    this.attempt?.abort();
    this.attempt = null;
    if (this.room) {
      closeRoom(this.room);
      // The list can still hold it for a moment.
      this.closed = this.room.code;
    }
    this.room = null;
    this.session?.close();
    this.session = null;
    this.pilots = null;
    this.names = null;
    this.showInvitation(false);
  }

  destroy() {
    clearInterval(this.listTimer);
    this.leave();
    this.events.abort();
  }
}
