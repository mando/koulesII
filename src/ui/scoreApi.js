import { cleanName } from "../game/scoreEntry.js";

// The name last posted, and the codes that let this browser remove its own scores.
export const POSTED_KEY = "koulesII.posted";
const MAX_POSTED = 100;

export function readPosted(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage?.getItem(POSTED_KEY) ?? "null");
  } catch {
    // A damaged save only loses the shortcuts.
  }
  const scores = Array.isArray(saved?.scores) ? saved.scores : [];
  return {
    name: cleanName(saved?.name),
    scores: scores.filter((entry) => Number.isInteger(entry?.id) && typeof entry.code === "string").slice(-MAX_POSTED),
  };
}

export function writePosted(storage, posted) {
  try {
    storage.setItem(POSTED_KEY, JSON.stringify(posted));
  } catch {
    // Scores still post when the browser refuses storage.
  }
}

async function request(path = "", { method = "GET", body } = {}) {
  let response;
  let result;
  try {
    response = await fetch(`/api/scores${path}`, {
      method,
      credentials: "omit",
      signal: AbortSignal.timeout(10_000),
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    result = await response.json();
  } catch {
    throw new Error("Couldn't reach the high scores. Try again later.");
  }
  if (!response.ok) throw new Error(result?.error ?? "Couldn't reach the high scores. Try again later.");
  return result;
}

export const fetchScores = (mode, difficulty) => request(`?${new URLSearchParams({ mode, difficulty })}`);
export const postScore = (entry) => request("", { method: "POST", body: entry });
export const removeScore = (id, code) => request(`/${id}`, { method: "DELETE", body: { code } });
