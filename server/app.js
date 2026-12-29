import { createServer } from "node:http";
import { cleanName, readEntry, isBoard } from "../src/game/scoreEntry.js";
import { HttpError, rateLimit, readJson } from "./http.js";
import { isBlocked } from "../src/game/names.js";
import { Rooms } from "./rooms.js";

const MAX_BODY = 1024;
const MAX_ROOM_BODY = 12 * 1024;
const POSTS_PER_MINUTE = 60;
const ROOMS_PER_MINUTE = 30;
const JOINS_PER_MINUTE = 60;

/** The high scores and the online rooms. It keeps no log of requests and never reads a player's address. */
export function createApp(store, { now = () => Date.now(), postsPerMinute = POSTS_PER_MINUTE, rooms = new Rooms({ now }) } = {}) {
  const takePost = rateLimit(postsPerMinute, now, "Too many scores at once. Try again in a minute.");
  const takeRoom = rateLimit(ROOMS_PER_MINUTE, now, "Too many rooms at once. Try again in a minute.");
  const takeJoin = rateLimit(JOINS_PER_MINUTE, now, "Too many players at once. Try again in a minute.");

  async function handleRoom(request, path, gone) {
    if (path === "" && request.method === "GET") return rooms.list();
    if (request.method !== "POST") throw new HttpError(404, "Not found.");
    const body = await readJson(request, MAX_ROOM_BODY) ?? {};
    const [, code, action] = path.match(/^\/([A-Z0-9]{1,12})\/(join|wait|answer|update|close)$/) ?? [];
    if (path === "") {
      takeRoom();
      const name = cleanName(body.name);
      if (isBlocked(name)) throw new HttpError(422, "Please pick another name.");
      return rooms.create(name);
    }
    if (action === "join") {
      takeJoin();
      return rooms.join(code, body.offer, gone);
    }
    if (action === "wait") return rooms.waitForGuests(code, body.key, gone);
    if (action === "answer") return rooms.answer(code, body.key, body.id, body);
    if (action === "update") return rooms.update(code, body.key, body.game);
    if (action === "close") return rooms.close(code, body.key);
    throw new HttpError(404, "Not found.");
  }

  async function handle(request, gone) {
    const url = new URL(request.url, "http://localhost");
    if (/^\/api\/rooms(\/|$)/.test(url.pathname)) return handleRoom(request, url.pathname.slice("/api/rooms".length), gone);
    const id = url.pathname.match(/^\/api\/scores\/(\d{1,15})$/)?.[1];
    if (url.pathname === "/api/scores" && request.method === "GET") {
      const board = { mode: url.searchParams.get("mode") ?? "solo", difficulty: url.searchParams.get("difficulty") };
      if (!isBoard(board)) throw new HttpError(400, "No such board.");
      return { scores: store.list(board) };
    }
    if (url.pathname === "/api/scores" && request.method === "POST") {
      takePost();
      const entry = readEntry(await readJson(request, MAX_BODY));
      if (!entry) throw new HttpError(400, "Not a valid score.");
      if (entry.names.some(isBlocked)) throw new HttpError(422, "Please pick another name.");
      return store.add(entry, new Date(now()).toISOString().slice(0, 10));
    }
    if (id && request.method === "DELETE") {
      const { code } = await readJson(request, MAX_BODY) ?? {};
      if (typeof code !== "string" || !store.remove(Number(id), code)) throw new HttpError(404, "No such score.");
      return { removed: true };
    }
    throw new HttpError(404, "Not found.");
  }

  return createServer(async (request, response) => {
    const hangup = new AbortController();
    response.on("close", () => hangup.abort());
    let status = 200;
    let body;
    try {
      body = await handle(request, hangup.signal);
    } catch (error) {
      status = error.status ?? 500;
      body = { error: error.status ? error.message : "Something went wrong." };
      if (!error.status) console.error(error);
      // Anything left of a refused body is not worth reading.
      if (!request.complete) response.setHeader("Connection", "close");
    }
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(JSON.stringify(body));
  });
}
