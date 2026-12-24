import { createServer } from "node:http";
import { readEntry, isBoard } from "../src/game/scoreEntry.js";
import { isBlocked } from "./names.js";

const MAX_BODY = 1024;
// One limit for everyone together: a limit per player would mean tracking addresses.
const POSTS_PER_MINUTE = 60;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(request) {
  // Other sites' pages cannot send JSON here without permission, which is never given.
  if (!/^application\/json\b/i.test(request.headers["content-type"] ?? "")) throw new HttpError(415, "Send JSON.");
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "Too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Not valid JSON.");
  }
}

/** The score service. It keeps no log of requests and never reads a player's address. */
export function createApp(store, { now = () => Date.now(), postsPerMinute = POSTS_PER_MINUTE } = {}) {
  let allowance = postsPerMinute;
  let checked = now();
  const takePost = () => {
    const time = now();
    allowance = Math.min(postsPerMinute, allowance + Math.max(0, time - checked) / 60_000 * postsPerMinute);
    checked = time;
    if (allowance < 1) throw new HttpError(429, "Too many scores at once. Try again in a minute.");
    allowance--;
  };

  async function handle(request) {
    const url = new URL(request.url, "http://localhost");
    const id = url.pathname.match(/^\/api\/scores\/(\d{1,15})$/)?.[1];
    if (url.pathname === "/api/scores" && request.method === "GET") {
      const board = { mode: url.searchParams.get("mode") ?? "solo", difficulty: url.searchParams.get("difficulty") };
      if (!isBoard(board)) throw new HttpError(400, "No such board.");
      return { scores: store.list(board) };
    }
    if (url.pathname === "/api/scores" && request.method === "POST") {
      takePost();
      const entry = readEntry(await readJson(request));
      if (!entry) throw new HttpError(400, "Not a valid score.");
      if (entry.names.some(isBlocked)) throw new HttpError(422, "Please pick another name.");
      return store.add(entry, new Date(now()).toISOString().slice(0, 10));
    }
    if (id && request.method === "DELETE") {
      const { code } = await readJson(request) ?? {};
      if (typeof code !== "string" || !store.remove(Number(id), code)) throw new HttpError(404, "No such score.");
      return { removed: true };
    }
    throw new HttpError(404, "Not found.");
  }

  return createServer(async (request, response) => {
    let status = 200;
    let body;
    try {
      body = await handle(request);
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
