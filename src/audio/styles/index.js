import { JINGLE_IDS, compileSong } from "../music.js";
import chiptune from "./chiptune.js";
import ambient from "./ambient.js";
import synthwave from "./synthwave.js";
import acid from "./acid.js";
import resonance from "./resonance.js";
import industrial from "./industrial.js";
import lofi from "./lofi.js";

// Every soundtrack plays the same songs at the same moments and has a recipe
// for every game sound, so the player can switch between them at any time.
export const SONG_IDS = ["title", "flight-a", "flight-b", "flight-c", "finale", ...JINGLE_IDS];
export const SOUND_NAMES = ["bump", "knock", "wallKill", "letterReturn", "letter", "steal", "swallow", "collapse", "shipExplode",
  "appleExplode", "warn", "shipWarn", "arrive", "shipArrive", "tether", "shieldDrop", "ui"];
export const DEFAULT_SOUNDTRACK = "acid";

function compileStyle(style) {
  const fail = (problem) => {
    throw new Error(`Soundtrack "${style.id}" ${problem}`);
  };
  if (!style.name || !style.blurb) fail("needs a name and a blurb for the menu");
  for (const id of SONG_IDS) if (!style.songs[id]) fail(`has no "${id}" song`);
  for (const name of SOUND_NAMES) {
    const sound = style.sounds[name];
    if (!sound || typeof sound.play !== "function" || !(sound.cooldown > 0) || !(sound.voices >= 1)) fail(`has no proper "${name}" sound`);
  }
  for (const name of Object.keys(style.sounds)) if (!SOUND_NAMES.includes(name)) fail(`has an unknown sound "${name}"`);
  const songs = Object.fromEntries(SONG_IDS.map((id) => [id, compileSong(id, style.songs[id])]));
  for (const song of Object.values(songs)) {
    for (const event of song.parts.flatMap((part) => part.steps.flat())) {
      if (event.voice === "drums") {
        for (const hit of event.hits) if (!style.drums[hit]) fail(`has no "${hit}" drum for ${song.id}`);
      } else if (!style.instruments[event.voice]) {
        fail(`has no "${event.voice}" instrument for ${song.id}`);
      }
    }
  }
  return { ...style, songs };
}

export const SOUNDTRACKS = [chiptune, synthwave, acid, resonance, ambient, industrial, lofi].map(compileStyle);
const BY_ID = new Map(SOUNDTRACKS.map((style) => [style.id, style]));

export const hasSoundtrack = (id) => BY_ID.has(id);
/** The soundtrack with this id, or the default one. */
export const soundtrack = (id) => BY_ID.get(id) ?? BY_ID.get(DEFAULT_SOUNDTRACK);
