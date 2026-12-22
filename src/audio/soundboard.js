import { AudioManager } from "./AudioManager.js";
import { JINGLE_IDS } from "./music.js";
import { DEFAULT_SOUNDTRACK, SOUNDTRACKS } from "./styles/index.js";
import { WORLD } from "../game/world.js";

// A page for auditioning every soundtrack's effects, song layers, and jingles
// by ear, through the same mixer the game uses. Effects keep their in-game
// rate limits.

const LETTERS = ["A", "M", "T", "G", "S"].map((letter) => ({ label: letter, letter }));
const TYPES = (types) => types.map(([label, type]) => ({ label, type }));
const EFFECTS = [
  ["bump", "Ship bump", [
    { label: "light", other: "ball_small", strength: 0.15 }, { label: "hard", other: "ball_small", strength: 1 },
    { label: "heavy ball", other: "ball_large", strength: 0.8 }, { label: "lunatic", other: "lunatic", strength: 0.8 },
    { label: "inspector", other: "inspector", strength: 0.8 }]],
  ["knock", "Koules knocking", [{ label: "small", other: "ball_small", strength: 0.8 }, { label: "heavy", other: "ball_large", strength: 0.8 }]],
  ["wallKill", "Wall kill", TYPES([["small", "ball_small"], ["heavy", "ball_large"], ["lunatic", "lunatic"], ["inspector", "inspector"]])],
  ["letterReturn", "Letter returns from a wall", LETTERS],
  ["letter", "Letter collected", LETTERS],
  ["steal", "Thief toolkit steals", [{ label: "play" }]],
  ["swallow", "Black hole swallows", TYPES([["small", "ball_small"], ["heavy", "ball_large"], ["ship", "rocket"]])],
  ["collapse", "Magnetic hole collapses", [{ label: "play" }]],
  ["shipExplode", "Ship destroyed", [{ label: "play" }]],
  ["appleExplode", "Applepolisher destroyed", [{ label: "play" }]],
  ["warn", "Arrival ring appears", TYPES([["ball", "ball_small"], ["heavy", "ball_large"], ["hole", "hole"]])],
  ["arrive", "Arrival lands", TYPES([["ball", "ball_small"], ["heavy", "ball_large"], ["lunatic", "lunatic"]])],
  ["shipWarn", "Replacement ship's ring", [{ label: "play" }]],
  ["shipArrive", "Replacement ship lands", [{ label: "play" }]],
  ["tether", "Tether spat", [{ label: "play" }]],
  ["shieldDrop", "Shield drops", [{ label: "play" }]],
  ["ui", "Menu click", [{ label: "play" }]],
];
const SONG_CHOICES = [["title", "Title"], ["flight-a", "Flight A (sectors 1–10)"], ["flight-b", "Flight B (11–20)"],
  ["flight-c", "Flight C (21–30)"], ["finale", "Finale (100)"]];
const INTENSITIES = ["0 · calm", "1 · reinforcements", "2 · busy", "3 · last ship"];

const style = `
  body { margin: 0; background: #07111b; color: #cfe3ec; font: 13px/1.5 ui-monospace, Menlo, monospace; }
  main { max-width: 880px; margin: 0 auto; padding: 28px 20px 60px; }
  h1 { font: 700 24px Arial, sans-serif; letter-spacing: 2px; margin: 0 0 4px; }
  h2 { font-size: 11px; letter-spacing: 1.5px; color: #8fb3c4; margin: 28px 0 10px; border-bottom: 1px solid #1e2f3d; padding-bottom: 6px; }
  p { color: #7f9bad; margin: 0 0 8px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0; }
  .row > span:first-child { width: 220px; color: #a9c3d0; }
  button { background: #0f2130; color: #d8eef5; border: 1px solid #2d4659; border-radius: 4px; padding: 6px 10px; font: inherit; cursor: pointer; }
  button:hover, button.active { background: #a0dce4; color: #0b212b; border-color: #a0dce4; }
  label { display: inline-flex; align-items: center; gap: 4px; margin-right: 10px; }
`;

const requested = new URLSearchParams(location.search).get("soundtrack");
const audio = new AudioManager(undefined, { soundtrack: requested ?? DEFAULT_SOUNDTRACK });
const state = { x: WORLD.width / 2, song: null, intensity: 0, muffled: false };
const root = document.getElementById("soundboard");
root.innerHTML = `<style>${style}</style>
  <h1>KOULES<span style="color:#7fd3df">II</span> SOUND CHECK</h1>
  <p>Every soundtrack's effects, songs, and jingles, through the game's own mixer. Effects keep their in-game rate limits.</p>
  <h2>SOUNDTRACK</h2>
  <div class="row">${SOUNDTRACKS.map(({ id, name }) =>
    `<label><input type="radio" name="soundtrack" value="${id}" ${id === audio.style.id ? "checked" : ""}> ${name}</label>`).join("")}</div>
  <p id="soundtrack-blurb">${audio.style.blurb}</p>
  <h2>EFFECTS</h2>
  <div class="row"><span>Position in the arena</span>
    ${[["left", 0], ["center", WORLD.width / 2], ["right", WORLD.width]].map(([label, x]) =>
      `<label><input type="radio" name="pan" value="${x}" ${label === "center" ? "checked" : ""}> ${label}</label>`).join("")}
  </div>
  ${EFFECTS.map(([name, title, variants]) => `<div class="row"><span>${title}</span>${variants.map((variant, index) =>
    `<button data-sound="${name}" data-variant="${index}">${variant.label}</button>`).join("")}</div>`).join("")}
  <div class="row"><span>Engine thrust</span><button id="engine">hold to thrust</button></div>
  <h2>MUSIC</h2>
  <div class="row"><span>Song</span>${SONG_CHOICES.map(([id, label]) => `<button data-song="${id}">${label}</button>`).join("")}
    <button id="stop-music">stop</button></div>
  <div class="row"><span>Intensity (flight themes)</span>${INTENSITIES.map((label, level) =>
    `<label><input type="radio" name="intensity" value="${level}" ${level === 0 ? "checked" : ""}> ${label}</label>`).join("")}</div>
  <div class="row"><span>Paused</span><label><input type="checkbox" id="muffled"> muffle the music</label></div>
  <div class="row"><span>Jingles</span>${JINGLE_IDS.map((id) => `<button data-jingle="${id}">${id}</button>`).join("")}</div>
`;

// Browsers allow audio only after a click; wait for it before the first sound.
async function ready() {
  if (audio.audioContext?.state !== "running") await audio.audioContext?.resume();
}

function updateMusic() {
  audio.setMusicCue({ song: state.song, intensity: state.intensity, muffled: state.muffled });
  root.querySelectorAll("[data-song]").forEach((button) => button.classList.toggle("active", button.dataset.song === state.song));
}

root.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  await ready();
  if (button.dataset.sound) {
    const variants = EFFECTS.find(([name]) => name === button.dataset.sound)[2];
    audio.playSound(button.dataset.sound, { ...variants[Number(button.dataset.variant)], x: state.x });
  } else if (button.dataset.song) {
    state.song = button.dataset.song;
    updateMusic();
  } else if (button.id === "stop-music") {
    state.song = null;
    updateMusic();
  } else if (button.dataset.jingle) {
    audio.playJingle(button.dataset.jingle);
  }
});
root.addEventListener("change", (event) => {
  if (event.target.name === "pan") state.x = Number(event.target.value);
  if (event.target.name === "intensity") state.intensity = Number(event.target.value);
  if (event.target.id === "muffled") state.muffled = event.target.checked;
  if (event.target.name === "soundtrack") {
    audio.setSoundtrack(event.target.value);
    document.getElementById("soundtrack-blurb").textContent = audio.style.blurb;
  }
  updateMusic();
});
const engineButton = document.getElementById("engine");
const thrust = async (on) => {
  if (on) await ready();
  audio.updateEngine({ thrusting: on, x: state.x });
  engineButton.classList.toggle("active", on);
};
engineButton.addEventListener("pointerdown", () => thrust(true));
for (const end of ["pointerup", "pointerleave"]) engineButton.addEventListener(end, () => thrust(false));

// Exposed for automated checks.
window.koulesSoundCheck = { audio, effects: EFFECTS };
