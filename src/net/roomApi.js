const UNREACHABLE = "Couldn’t reach the room service. Try again later.";

export class RoomError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function call(path, body, signal, method = "POST") {
  let response;
  let result;
  try {
    // Waiting requests are held for up to 25 seconds.
    const limit = AbortSignal.timeout(35_000);
    response = await fetch(`/api/rooms${path}`, {
      method, credentials: "omit", headers: body && { "Content-Type": "application/json" },
      body: body && JSON.stringify(body), signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    result = await response.json();
  } catch {
    throw new RoomError(UNREACHABLE);
  }
  if (!response.ok) throw new RoomError(result?.error ?? UNREACHABLE, response.status);
  return result;
}

/** Opens a room. Only a game to be listed sends its host's name. */
export const createRoom = (name, signal) => call("", name ? { name } : {}, signal);
/** The open games, as { code, name, pilots, sector, difficulty }. */
export const listGames = (signal) => call("", undefined, signal, "GET");
/** Lists a game for anyone to join. Private games never call this. */
export const listGame = ({ code, key }, game) => call(`/${code}/update`, { key, game });
export const waitForGuests = ({ code, key }, signal) => call(`/${code}/wait`, { key }, signal);
export const answerGuest = ({ code, key }, id, reply) => call(`/${code}/answer`, { key, id, ...reply });
export const joinRoom = (code, offer, signal) => call(`/${code}/join`, { offer }, signal);
/** Closes a room even while the page is going away. */
export function closeRoom({ code, key }) {
  fetch(`/api/rooms/${code}/close`, {
    method: "POST", credentials: "omit", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
  }).catch(() => {});
}
