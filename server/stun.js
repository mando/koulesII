import { createSocket } from "node:dgram";

const MAGIC = 0x2112a442;

/** The reply to a STUN binding request (RFC 8489), or null for anything else. */
export function stunReply(message, { address, port }) {
  if (message.length < 20 || message.readUInt16BE(0) !== 0x0001 || message.readUInt32BE(4) !== MAGIC) return null;
  if (message.readUInt16BE(2) !== message.length - 20) return null;
  const parts = address.split(".").map(Number);
  if (parts.length !== 4) return null;
  const reply = Buffer.alloc(32);
  reply.writeUInt16BE(0x0101, 0);
  reply.writeUInt16BE(12, 2);
  message.copy(reply, 4, 4, 20);
  // XOR-MAPPED-ADDRESS, IPv4.
  reply.writeUInt16BE(0x0020, 20);
  reply.writeUInt16BE(8, 22);
  reply[25] = 1;
  reply.writeUInt16BE(port ^ (MAGIC >>> 16), 26);
  reply.writeUInt32BE((Buffer.from(parts).readUInt32BE() ^ MAGIC) >>> 0, 28);
  return reply;
}

/** Tells each browser the address its router gives it, which two players need
 * to reach each other directly. It keeps and logs nothing.
 */
export function startStun(port, ready) {
  const socket = createSocket("udp4");
  socket.on("message", (message, from) => {
    const reply = stunReply(message, from);
    if (reply) socket.send(reply, from.port, from.address, () => {});
  });
  // Rooms still work on one network without it, so the scores keep running.
  socket.on("error", (error) => console.error(`Address helper: ${error.message}`));
  socket.bind(port, ready);
  return socket;
}
