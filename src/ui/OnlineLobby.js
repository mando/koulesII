import { readCode } from "../game/roomCode.js";
import { GuestSession } from "../net/GuestSession.js";
import { HostSession } from "../net/HostSession.js";
import { Peer } from "../net/Peer.js";
import { answerGuest, closeRoom, createRoom, joinRoom, waitForGuests } from "../net/roomApi.js";

const $ = (id) => document.getElementById(id);
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;
const PILOT_NAMES = ["blue", "red", "green", "yellow", "violet"];
export const pilotName = (pilot) => `Pilot ${pilot + 1} (${PILOT_NAMES[pilot]})`;
const REFUSALS = { full: "That game is full." };
// How long to keep knocking when the host does not answer.
const KNOCK_MS = 3 * 60_000;

/** Starting, joining, and sharing online games. Nothing is sent, and no
 * address is shared, until the player starts or joins one.
 */
export class OnlineLobby {
  constructor(game) {
    this.game = game;
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    // The offline export has no server to introduce anyone.
    this.available = /^https?:$/.test(window.location.protocol) && typeof RTCPeerConnection === "function";
    $("online-options").classList.toggle("hidden", !this.available);
    // With no keyboard and no server, there is no way to play together.
    $("show-together").classList.toggle("keyboard-only", !this.available);
    $("show-together").addEventListener("click", () => this.open(), options);
    $("host-room").addEventListener("click", () => this.host(), options);
    $("join-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.join($("room-code").value);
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

  /** Opens an invitation link's room code, ready to join. The player still chooses to. */
  openInvitation() {
    const { hash } = window.location;
    if (!this.available || !hash.startsWith("#room=")) return false;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (this.game.online || this.game.gameEngine.gameState !== "menu") return false;
    this.game.story.cancel();
    this.game.gameEngine.gameState = "menu";
    $("room-code").value = readCode(hash);
    this.open($("room-code").value ? "You’re invited. Join when you’re ready." : "That invitation link is incomplete. Ask for the code.");
    $("join-room").focus();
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
    for (const id of ["host-room", "join-room"]) $(id).disabled = on;
  }

  async host() {
    const signal = this.begin();
    this.busy(true);
    this.say("Starting a game…");
    try {
      const room = await createRoom(signal);
      if (signal.aborted) {
        closeRoom(room);
        return;
      }
      this.session = new HostSession({
        engine: this.game.gameEngine,
        onRoster: (pilots) => this.showRoster(pilots, 0),
        onRequest: (action) => this.game.handleRequest(action),
      });
      this.game.online = this.session;
      this.openRoom(room);
      this.showRoster([0], 0);
      this.game.launchOnline();
      this.game.notify(`Friends can join with code ${spaced(room.code)}`);
      this.greet(this.session, signal);
    } catch (error) {
      if (!signal.aborted) this.say(error.message);
    } finally {
      this.busy(false);
    }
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
          const room = await createRoom(signal).catch(() => null);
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
      // Someone else may have taken the last place while they were connecting.
      if (session.full) {
        peer.send({ type: "refused", reason: "full" });
        setTimeout(() => peer.close(), 1000);
      } else session.addGuest(peer);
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
    const signal = this.begin();
    this.busy(true);
    this.say("Finding the game…");
    try {
      this.enter(await this.knock(code, signal), code);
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
      onRoster: (pilots, you, current) => {
        // The code changes if the service had to start over.
        if (readCode(current)) this.showCode(readCode(current));
        this.showRoster(pilots, you);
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

  showRoster(pilots, you) {
    const before = this.pilots;
    this.pilots = pilots;
    $("room-pilots").replaceChildren(...pilots.map((pilot) => {
      const row = document.createElement("li");
      row.className = `pilot-${pilot + 1}`;
      const notes = [pilot === you && "you", pilot === 0 && "host"].filter(Boolean);
      row.textContent = pilotName(pilot) + (notes.length ? ` · ${notes.join(", ")}` : "");
      return row;
    }));
    this.showInvitation(true);
    if (!before) return;
    const joined = pilots.find((pilot) => !before.includes(pilot));
    const left = before.find((pilot) => !pilots.includes(pilot));
    if (joined !== undefined) this.game.notify(`${pilotName(joined)} joined`);
    else if (left !== undefined) this.game.notify(`${pilotName(left)} left`);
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
    if (this.room) closeRoom(this.room);
    this.room = null;
    this.session?.close();
    this.session = null;
    this.pilots = null;
    this.showInvitation(false);
  }

  destroy() {
    this.leave();
    this.events.abort();
  }
}
