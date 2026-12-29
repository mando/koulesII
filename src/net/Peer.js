// Finding addresses normally takes well under a second; without the address
// helper, go on with the ones found so far.
const GATHER_MS = 2500;
const CONNECT_MS = 15_000;
const PING_MS = 1000;
const SILENCE_MS = 10_000;
const PATIENT_SILENCE_MS = 30_000;
// Old arenas are worthless: skip some rather than queue them on a slow line.
const MAX_QUEUED_BYTES = 64 * 1024;

/** A direct connection to one other player's browser, with two channels: a
 * reliable one for messages, and a fast one that drops what arrives late.
 */
export class Peer {
  constructor() {
    this.connection = new RTCPeerConnection({ iceServers: [{ urls: `stun:${window.location.hostname}:3478` }] });
    this.sure = this.connection.createDataChannel("sure", { negotiated: true, id: 0 });
    this.fast = this.connection.createDataChannel("fast", { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    this.fast.binaryType = "arraybuffer";
    this.early = [];
    // Set to allow the other side a longer silence.
    this.patient = false;
    this.onFast = null;
    this.onClose = null;
    this.sure.onmessage = ({ data }) => this.read(data);
    this.fast.onmessage = ({ data }) => {
      this.heard = performance.now();
      this.onFast?.(data);
    };
    this.sure.onclose = () => this.lose();
    this.connection.onconnectionstatechange = () => {
      if (["failed", "closed"].includes(this.connection.connectionState)) this.lose();
    };
    this.opened = new Promise((resolve, reject) => {
      this.fail = reject;
      const check = () => {
        if (this.sure.readyState !== "open" || this.fast.readyState !== "open") return;
        clearTimeout(this.timer);
        this.heard = performance.now();
        this.pinger = setInterval(() => {
          if (performance.now() - this.heard > (this.patient ? PATIENT_SILENCE_MS : SILENCE_MS)) this.lose();
          else this.send({ type: "ping" });
        }, PING_MS);
        resolve();
      };
      this.sure.onopen = check;
      this.fast.onopen = check;
    });
    this.opened.catch(() => {});
  }

  /** Messages that arrive before anyone listens are kept for whoever does. */
  set onMessage(listener) {
    this.listener = listener;
    this.early.splice(0).forEach(listener);
  }

  /** The next message, or null if none comes in time. Later ones wait for onMessage. */
  next(ms) {
    if (this.early.length) return Promise.resolve(this.early.shift());
    return new Promise((resolve) => {
      const finish = (message) => {
        clearTimeout(timer);
        this.listener = null;
        resolve(message);
      };
      const timer = setTimeout(() => finish(null), ms);
      this.listener = finish;
    });
  }

  read(data) {
    this.heard = performance.now();
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (!message || typeof message !== "object" || message.type === "ping") return;
    if (this.listener) this.listener(message);
    else this.early.push(message);
  }

  send(message) {
    if (this.sure.readyState === "open") this.sure.send(JSON.stringify(message));
  }

  sendFast(data) {
    if (this.fast.readyState === "open" && this.fast.bufferedAmount < MAX_QUEUED_BYTES) this.fast.send(data);
  }

  async offer() {
    await this.connection.setLocalDescription(await this.connection.createOffer());
    return this.describe();
  }

  async answer(offer) {
    await this.connection.setRemoteDescription({ type: "offer", sdp: offer });
    await this.connection.setLocalDescription(await this.connection.createAnswer());
    this.expect();
    return this.describe();
  }

  accept(answer) {
    this.expect();
    return this.connection.setRemoteDescription({ type: "answer", sdp: answer });
  }

  /** Both sides know each other now, so they should connect soon or not at all. */
  expect() {
    this.timer = setTimeout(() => this.lose(), CONNECT_MS);
  }

  /** This side's description once it holds every address found in time. */
  async describe() {
    const { connection } = this;
    if (connection.iceGatheringState !== "complete") {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, GATHER_MS);
        connection.addEventListener("icegatheringstatechange", () => {
          if (connection.iceGatheringState !== "complete") return;
          clearTimeout(timer);
          resolve();
        });
      });
    }
    return connection.localDescription.sdp;
  }

  lose() {
    if (this.over) return;
    this.close();
    this.onClose?.();
  }

  close() {
    if (this.over) return;
    this.over = true;
    clearTimeout(this.timer);
    clearInterval(this.pinger);
    this.connection.close();
    this.fail(new Error("Couldn’t connect directly. One of your networks may not allow it; trying another, like a phone hotspot, can help."));
  }
}
