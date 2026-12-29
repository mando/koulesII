import { cleanName } from "./scoreEntry.js";

// A short net for the worst names. `npm run scores:admin` removes what slips through.
const BLOCKED = ["nigger", "nigga", "faggot", "tranny", "hitler", "fuck", "cunt"];
const LOOKALIKES = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };

export function isBlocked(name) {
  const letters = name.toLowerCase().normalize("NFD").replace(/[013457@$!]/g, (c) => LOOKALIKES[c]).replace(/[^a-z]/g, "");
  return BLOCKED.some((word) => letters.includes(word));
}

/** A name from another player, tidied, or empty if there is none fit to show. */
export function safeName(name) {
  const clean = cleanName(name);
  return isBlocked(clean) ? "" : clean;
}
