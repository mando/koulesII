import { readCode } from "../game/roomCode.js";
import { GuestSession } from "../net/GuestSession.js";
import { HostSession } from "../net/HostSession.js";
import { Peer } from "../net/Peer.js";
import { answerGuest, closeRoom, createRoom, joinRoom, waitForGuests } from "../net/roomApi.js";

const $ = (id) => document.getElementById(id);
const PILOT_NAMES = ["blue", "red", "green", "yellow", "violet"];
export const pilotName = (pilot) => `Pilot ${pilot + 1} (${PILOT_NAMES[pilot]})`;
const REFUSALS = { full: "That room is full.", flying: "They’re already flying. Try again after their game." };

/** The menus for opening, joining, and waiting in an online room. Nothing is
 * sent, and no address is shared, until the player hosts or joins.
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
    $("launch-room").addEventListener("click", () => game.launchOnline(), options);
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
    this.open($("room-code").value ? "You’re invited. Join when you’re ready." : "That invitation link is incomplete. Ask for the room code.");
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
    this.say("Opening a room…");
    try {
      const room = await createRoom(signal);
      if (signal.aborted) {
        closeRoom(room);
        return;
      }
      this.session = new HostSession({
        engine: this.game.gameEngine,
        onRoster: (pilots) => this.showRoster(pilots, 0),
        onLeave: (pilot) => this.game.pilotLeft(pilot),
        onRequest: (action) => this.game.handleRequest(action),
      });
      this.game.online = this.session;
      this.showRoom(room);
      this.showRoster([0], 0);
      this.game.menuSystem.show("room-menu");
      this.greet(this.session, signal);
    } catch (error) {
      if (!signal.aborted) this.say(error.message);
    } finally {
      this.busy(false);
    }
  }

  showRoom(room) {
    this.room = room;
    $("room-link").value = `${window.location.origin}${window.location.pathname}#room=${room.code}`;
    $("room-title").textContent = `Room ${room.code.slice(0, 3)} ${room.code.slice(3)}`;
  }

  /** Answers the door for as long as the room is open. */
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
          else if (room) this.showRoom(room);
        }
      }
    }
  }

  async welcome(session, { id, offer }, signal) {
    const { room } = this;
    if (session.refusal) {
      answerGuest(room, id, { refused: session.refusal }).catch(() => {});
      return;
    }
    const peer = new Peer();
    signal.addEventListener("abort", () => peer.close(), { once: true });
    try {
      await answerGuest(room, id, { answer: await peer.answer(offer) });
      await peer.opened;
      // Things may have changed while they were connecting.
      if (session.refusal) {
        peer.send({ type: "refused", reason: session.refusal });
        setTimeout(() => peer.close(), 1000);
      } else session.addGuest(peer);
    } catch {
      peer.close();
    }
  }

  async join(text) {
    const code = readCode(text);
    if (!code) {
      this.say("Type the six-letter room code, or paste the link.");
      $("room-code").focus();
      return;
    }
    const signal = this.begin();
    this.busy(true);
    this.say("Finding the room…");
    const peer = new Peer();
    signal.addEventListener("abort", () => peer.close(), { once: true });
    try {
      const { answer, refused } = await joinRoom(code, await peer.offer(), signal);
      if (refused) throw new Error(REFUSALS[refused] ?? "The host turned you away.");
      this.say("Connecting…");
      await peer.accept(answer);
      await peer.opened;
      this.enter(peer, code);
    } catch (error) {
      peer.close();
      if (!signal.aborted) this.say(error.message);
    } finally {
      this.busy(false);
    }
  }

  enter(peer, code) {
    const { game } = this;
    this.session = new GuestSession({
      peer, inputManager: game.inputManager, audioManager: game.audioManager,
      onRoster: (pilots, you) => this.showRoster(pilots, you),
      onRefused: (reason) => game.leaveOnline(REFUSALS[reason] ?? "The host turned you away."),
      onSector: () => game.enterOnlineSector(),
      onState: (state) => game.showOnlineState(state),
      onLeave: () => game.leaveOnline("You lost the connection to the host."),
    });
    game.joinOnline(this.session);
    $("room-title").textContent = `Room ${code.slice(0, 3)} ${code.slice(3)}`;
    game.menuSystem.show("room-menu");
  }

  showRoster(pilots, you) {
    const { isHost } = this.session;
    $("room-pilots").replaceChildren(...pilots.map((pilot) => {
      const row = document.createElement("li");
      row.className = `pilot-${pilot + 1}`;
      const notes = [pilot === you && "you", pilot === 0 && "host"].filter(Boolean);
      row.textContent = pilotName(pilot) + (notes.length ? ` · ${notes.join(", ")}` : "");
      return row;
    }));
    $("room-invite").classList.toggle("hidden", !isHost);
    $("launch-room").classList.toggle("hidden", !isHost);
    $("launch-room").disabled = pilots.length < 2;
    $("room-status").textContent = !isHost ? "Waiting for the host to launch." :
      pilots.length < 2 ? "Send a friend the link or the code. Up to five can fly." : "Launch when everyone is here.";
  }

  async copyLink() {
    const link = $("room-link");
    try {
      await navigator.clipboard.writeText(link.value);
      $("room-status").textContent = "Link copied.";
    } catch {
      link.select();
      $("room-status").textContent = "Copy the selected link.";
    }
  }

  /** Closes the room or the connection, or stops trying to make one. */
  leave() {
    this.attempt?.abort();
    this.attempt = null;
    if (this.room) closeRoom(this.room);
    this.room = null;
    this.session?.close();
    this.session = null;
  }

  destroy() {
    this.leave();
    this.events.abort();
  }
}
