const UNREACHABLE = "Couldn’t reach the room service. Try again later.";

export class RoomError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function call(path, body, signal) {
  let response;
  let result;
  try {
    // Waiting requests are held for up to 25 seconds.
    const limit = AbortSignal.timeout(35_000);
    response = await fetch(`/api/rooms${path}`, {
      method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    result = await response.json();
  } catch {
    throw new RoomError(UNREACHABLE);
  }
  if (!response.ok) throw new RoomError(result?.error ?? UNREACHABLE, response.status);
  return result;
}

export const createRoom = (signal) => call("", {}, signal);
export const waitForGuests = ({ code, key }, signal) => call(`/${code}/wait`, { key }, signal);
export const answerGuest = ({ code, key }, id, reply) => call(`/${code}/answer`, { key, id, ...reply });
export const joinRoom = (code, offer, signal) => call(`/${code}/join`, { offer }, signal);
/** Closes a room even while the page is going away. */
export function closeRoom({ code, key }) {
  fetch(`/api/rooms/${code}/close`, {
    method: "POST", credentials: "omit", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
  }).catch(() => {});
}
