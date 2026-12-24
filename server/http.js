export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function readJson(request, maxBytes) {
  // Other sites' pages cannot send JSON here without permission, which is never given.
  if (!/^application\/json\b/i.test(request.headers["content-type"] ?? "")) throw new HttpError(415, "Send JSON.");
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, "Too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Not valid JSON.");
  }
}

/** One limit for everyone together: a limit per player would mean tracking addresses. */
export function rateLimit(perMinute, now, message) {
  let allowance = perMinute;
  let checked = now();
  return () => {
    const time = now();
    allowance = Math.min(perMinute, allowance + Math.max(0, time - checked) / 60_000 * perMinute);
    checked = time;
    if (allowance < 1) throw new HttpError(429, message);
    allowance--;
  };
}
