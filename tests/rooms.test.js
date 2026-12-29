import test from "node:test";
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createApp } from "../server/app.js";
import { Rooms } from "../server/rooms.js";
import { startStun, stunReply } from "../server/stun.js";
import { CODE_LENGTH, readCode } from "../src/game/roomCode.js";

const OFFER = "v=0\r\noffer";
const ANSWER = "v=0\r\nanswer";
const status = (code) => (error) => error.status === code;

async function serve(t, options) {
  const rooms = new Rooms(options);
  const server = createApp(null, { rooms });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { rooms.closeAll(); server.close(); server.closeAllConnections(); });
  const post = async (path, body = {}, signal) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/rooms${path}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    return { status: response.status, body: await response.json() };
  };
  const list = async () => (await (await fetch(`http://127.0.0.1:${server.address().port}/api/rooms`)).json()).games;
  return { rooms, post, list };
}

test("room codes are read from links and loose typing, and nothing else", () => {
  for (const text of ["ABC234", " abc 234 ", "abc-234", "https://example.test/#room=ABC234"]) assert.equal(readCode(text), "ABC234");
  for (const text of ["", null, "ABC23", "ABC2345", "ABCDE0", "ABCDEI", "#room=", "<b>x</b>"]) assert.equal(readCode(text), "");
});

test("a guest's offer reaches the host, the answer comes back, and neither is kept", async (t) => {
  const { rooms, post } = await serve(t);
  const { body: room } = await post("");
  assert.equal(room.code.length, CODE_LENGTH);
  assert.equal(readCode(room.code), room.code);
  const waiting = post(`/${room.code}/wait`, { key: room.key });
  const joining = post(`/${room.code}/join`, { offer: OFFER });
  const { body: { guests: [guest] } } = await waiting;
  assert.equal(guest.offer, OFFER);
  assert.equal([...rooms.rooms.get(room.code).guests.values()][0].offer, null);
  assert.deepEqual((await post(`/${room.code}/answer`, { key: room.key, id: guest.id, answer: ANSWER })).body, { sent: true });
  assert.deepEqual(await joining, { status: 200, body: { answer: ANSWER } });
  assert.equal(rooms.rooms.get(room.code).guests.size, 0);
  assert.equal((await post(`/${room.code}/close`, { key: room.key })).status, 200);
  assert.equal((await post(`/${room.code}/join`, { offer: OFFER })).status, 404);
});

test("only the host's key works a room, and malformed requests are refused", async (t) => {
  const { post } = await serve(t, { waitSeconds: 0.05 });
  const { body: { code, key } } = await post("");
  for (const action of ["wait", "answer", "close"]) assert.equal((await post(`/${code}/${action}`, { key: "wrong", id: 1, answer: ANSWER })).status, 404);
  assert.equal((await post(`/${code}/answer`, { key, id: 9, answer: ANSWER })).status, 404);
  for (const offer of [undefined, 5, "hello", "v=0" + "x".repeat(9000)]) assert.equal((await post(`/${code}/join`, { offer })).status, 400);
  assert.equal((await post(`/${code}/join`, { offer: "v=0" + "x".repeat(20_000) })).status, 413);
  assert.equal((await post(`/${code}/explode`, { key })).status, 404);
  assert.equal((await post(`/${code}/join`, null)).status, 400);
  // Nobody at the door, and nobody to answer it.
  assert.deepEqual((await post(`/${code}/wait`, { key })).body, { guests: [] });
  assert.equal((await post(`/${code}/join`, { offer: OFFER })).status, 504);
});

test("a guest who hangs up is forgotten, and a host who hangs up misses nobody", async (t) => {
  const { rooms, post } = await serve(t);
  const { body: { code, key } } = await post("");
  const door = () => rooms.rooms.get(code).guests.size;
  const quitter = new AbortController();
  const quit = post(`/${code}/join`, { offer: OFFER }, quitter.signal);
  while (!door()) await new Promise((resolve) => setTimeout(resolve, 5));
  quitter.abort();
  await assert.rejects(quit);
  while (door()) await new Promise((resolve) => setTimeout(resolve, 5));
  const lost = new AbortController();
  const poll = post(`/${code}/wait`, { key }, lost.signal);
  await new Promise((resolve) => setTimeout(resolve, 30));
  lost.abort();
  await assert.rejects(poll);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const joining = post(`/${code}/join`, { offer: OFFER });
  const { body: { guests } } = await post(`/${code}/wait`, { key });
  assert.equal(guests.length, 1);
  await post(`/${code}/answer`, { key, id: guests[0].id, refused: "full" });
  assert.deepEqual((await joining).body, { refused: "full" });
});

test("only open games are listed, with nothing but their code, name, pilots, sector, and difficulty", async (t) => {
  const { post, list } = await serve(t);
  const { body: secret } = await post("");
  const { body: open } = await post("", { name: "  Ada\u200b  Lovelace the first " });
  assert.deepEqual(await list(), []);
  const game = { pilots: 1, sector: 3, difficulty: "medium" };
  assert.equal((await post(`/${open.code}/update`, { key: open.key, game: { ...game, name: "extra" } })).status, 200);
  assert.deepEqual(await list(), [{ code: open.code, name: "Ada Lovelace", ...game }]);
  await post(`/${open.code}/update`, { key: open.key, game: { ...game, pilots: 5 } });
  assert.equal((await list())[0].pilots, 5);
  assert.equal((await post("", { name: "h1tler" })).status, 422);
  assert.equal((await post(`/${secret.code}/update`, { key: open.key, game })).status, 404);
  for (const bad of [undefined, null, 5, {}, { ...game, pilots: 6 }, { ...game, sector: 0 }, { ...game, sector: "3" }, { ...game, difficulty: "constructor" }]) {
    assert.equal((await post(`/${open.code}/update`, { key: open.key, game: bad })).status, 400);
  }
  await post(`/${open.code}/close`, { key: open.key });
  assert.deepEqual(await list(), []);
});

test("an open game is listed only while its host is there", async () => {
  let time = 0;
  const rooms = new Rooms({ now: () => time });
  const { code, key } = rooms.create();
  rooms.update(code, key, { pilots: 2, sector: 1, difficulty: "easy" });
  const gone = new AbortController();
  const waiting = rooms.waitForGuests(code, key, gone.signal);
  time = 24_000;
  assert.equal(rooms.list().games.length, 1);
  gone.abort();
  await waiting;
  time += 16_000;
  assert.deepEqual(rooms.list(), { games: [] });
  // Back from another app, and listed again.
  const back = rooms.waitForGuests(code, key);
  assert.equal(rooms.list().games.length, 1);
  rooms.closeAll();
  await back;
});

test("abandoned rooms close, and there is a limit to how many are open", async () => {
  let time = 0;
  const rooms = new Rooms({ now: () => time });
  const first = rooms.create();
  for (let i = 1; i < 200; i++) rooms.create();
  assert.throws(() => rooms.create(), status(503));
  time = 601_000;
  rooms.create();
  assert.equal(rooms.rooms.size, 1);
  await assert.rejects(rooms.join(first.code, OFFER), status(404));
});

test("the address helper tells a caller the address it sees, and ignores anything else", async (t) => {
  const helper = startStun(0);
  await once(helper, "listening");
  const caller = createSocket("udp4");
  t.after(() => { helper.close(); caller.close(); });
  const request = Buffer.alloc(20);
  request.writeUInt16BE(1, 0);
  request.writeUInt32BE(0x2112a442, 4);
  request.write("twelve bytes", 8);
  caller.send(request, helper.address().port, "127.0.0.1");
  const [reply] = await once(caller, "message");
  assert.equal(reply.readUInt16BE(0), 0x0101);
  assert.deepEqual(reply.subarray(4, 20), request.subarray(4, 20));
  assert.equal(reply.readUInt16BE(26) ^ 0x2112, caller.address().port);
  assert.equal((reply.readUInt32BE(28) ^ 0x2112a442) >>> 0, 0x7f000001);
  const from = { address: "127.0.0.1", port: 9 };
  for (const junk of [Buffer.alloc(0), Buffer.alloc(20), Buffer.from("GET / HTTP/1.1\r\n\r\n....."), Buffer.concat([request, Buffer.alloc(3)]), reply]) {
    assert.equal(stunReply(junk, from), null);
  }
});
