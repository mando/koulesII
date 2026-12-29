import test from "node:test";
import assert from "node:assert/strict";
import { cleanName, readEntry } from "../src/game/scoreEntry.js";
import { readPosted, POSTED_KEY } from "../src/ui/scoreApi.js";
import { ScoreStore, BOARD_SIZE } from "../server/ScoreStore.js";
import { createApp } from "../server/app.js";
import { isBlocked, safeName } from "../src/game/names.js";

const ENTRY = { mode: "solo", difficulty: "medium", names: ["Ada"], score: 1200, sector: 7 };

async function serve(t, options) {
  const store = new ScoreStore(":memory:");
  const server = createApp(store, options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.close(); server.closeAllConnections(); store.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api/scores`;
  const send = async (path, method, body, headers = { "Content-Type": "application/json" }) => {
    const response = await fetch(base + path, { method, headers, body: body && (typeof body === "string" ? body : JSON.stringify(body)) });
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  return { store, post: (entry) => send("", "POST", entry), get: (difficulty) => send(`?mode=solo&difficulty=${difficulty}`, "GET", undefined, {}), send };
}

test("names lose padding, invisible characters, and stacked accents, and stop at 12 characters", () => {
  assert.equal(cleanName("  Ada \n Lovelace  "), "Ada Lovelace");
  assert.equal(cleanName("a\u202eb\u200bc\u0000"), "abc");
  assert.equal(cleanName("x" + "\u0336".repeat(9)), "x\u0336\u0336");
  assert.equal(cleanName("🚀".repeat(20)), "🚀".repeat(12));
  assert.equal(cleanName("\u200b "), "");
  assert.equal(cleanName(7), "");
});

test("an entry keeps only its own fields, and anything malformed is refused", () => {
  assert.deepEqual(readEntry({ ...ENTRY, names: [" Ada "], email: "x" }), ENTRY);
  for (const change of [{ mode: "co-op" }, { mode: "toString" }, { difficulty: "constructor" }, { names: [] }, { names: ["a", "b"] },
    { names: "Ada" }, { names: [" "] }, { score: 0 }, { score: 1.5 }, { score: "9" }, { score: 1e9 }, { sector: 0 }, { sector: 101 }]) {
    assert.equal(readEntry({ ...ENTRY, ...change }), null, JSON.stringify(change));
  }
  for (const junk of [null, "x", 3, []]) assert.equal(readEntry(junk), null);
});

test("the blocklist sees through simple disguises and leaves ordinary names alone", () => {
  assert.ok(isBlocked("F.u-c k") && isBlocked("h1tl3r"));
  for (const name of ["Ada", "Jan Hubička", "R2D2", "山田", "🚀"]) assert.equal(isBlocked(name), false);
});

test("scores rank by points, then by who came first, on their own difficulty's board", async (t) => {
  const { post, get } = await serve(t, { now: () => Date.UTC(2026, 11, 24, 23, 30) });
  assert.equal((await post(ENTRY)).body.rank, 1);
  assert.equal((await post({ ...ENTRY, names: ["Bo"], score: 2000 })).body.rank, 1);
  assert.equal((await post({ ...ENTRY, names: ["Cy"] })).body.rank, 3);
  assert.equal((await post({ ...ENTRY, difficulty: "easy" })).body.rank, 1);
  const { body, headers } = await get("medium");
  assert.deepEqual(body.scores.map(({ names }) => names[0]), ["Bo", "Ada", "Cy"]);
  assert.deepEqual(Object.keys(body.scores[0]).sort(), ["day", "id", "names", "score", "sector"]);
  assert.equal(body.scores[0].day, "2026-12-24");
  assert.equal(headers.get("set-cookie"), null);
  assert.equal((await get("nope")).status, 400);
});

test("a full board drops its last score for a better one and does not store a worse one", async (t) => {
  const { store, get, post } = await serve(t);
  for (let i = 1; i <= BOARD_SIZE; i++) store.add({ ...ENTRY, score: i * 10 }, "2026-12-24");
  assert.deepEqual((await post({ ...ENTRY, score: 10 })).body, { rank: null });
  assert.equal((await post({ ...ENTRY, score: 15 })).body.rank, BOARD_SIZE);
  const { scores } = (await get("medium")).body;
  assert.equal(scores.length, BOARD_SIZE);
  assert.equal(scores.at(-1).score, 15);
  assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM scores").get().n, BOARD_SIZE);
});

test("only the code given to the player removes a score, and the code is not stored", async (t) => {
  const { store, post, get, send } = await serve(t);
  const { id, code } = (await post(ENTRY)).body;
  assert.ok(!JSON.stringify(store.db.prepare("SELECT * FROM scores").all()).includes(code));
  assert.equal((await send(`/${id}`, "DELETE", { code: "0".repeat(32) })).status, 404);
  assert.equal((await send(`/${id}`, "DELETE", "null")).status, 404);
  assert.equal((await get("medium")).body.scores.length, 1);
  assert.equal((await send(`/${id}`, "DELETE", { code })).status, 200);
  assert.equal((await get("medium")).body.scores.length, 0);
});

test("bad requests are refused without breaking the service", async (t) => {
  const { post, send, get } = await serve(t);
  assert.equal((await send("", "POST", "{")).status, 400);
  assert.equal((await send("", "POST", "null")).status, 400);
  assert.equal((await send("", "POST", JSON.stringify(ENTRY), { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await send("", "POST", { ...ENTRY, pad: "x".repeat(5000) })).status, 413);
  assert.equal((await post({ ...ENTRY, names: ["fuck"] })).status, 422);
  assert.equal((await send("/../secret", "GET", undefined, {})).status, 404);
  assert.equal((await get("medium")).status, 200);
});

test("posting is limited for everyone together and recovers with time", async (t) => {
  let time = 0;
  const { post } = await serve(t, { now: () => time, postsPerMinute: 2 });
  assert.deepEqual([(await post(ENTRY)).status, (await post(ENTRY)).status, (await post(ENTRY)).status], [200, 200, 429]);
  time = 30_000;
  assert.equal((await post(ENTRY)).status, 200);
});

test("a damaged list of posted scores is ignored", () => {
  const storage = (value) => ({ getItem: (key) => key === POSTED_KEY ? value : null });
  assert.deepEqual(readPosted(storage("{")), { name: "", scores: [] });
  assert.deepEqual(readPosted(storage('{"name":" Ada ","scores":[{"id":1,"code":"a"},{"id":"2"},null]}')), { name: "Ada", scores: [{ id: 1, code: "a" }] });
  assert.deepEqual(readPosted(null), { name: "", scores: [] });
});

test("names from other players are tidied, and unfit ones are dropped", () => {
  assert.equal(safeName("  Ada\u200b  Lovelace the first "), "Ada Lovelace");
  for (const name of ["H1tler", "", null, 5, {}, ["Ada"]]) assert.equal(safeName(name), "");
});
