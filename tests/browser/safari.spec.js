import { test, expect } from "@playwright/test";
import { showStories } from "./menu.js";

// Safari's audio starts differently from Chrome's: its AudioContext can begin
// "interrupted" rather than "suspended", and still needs the player's first
// click or key to start. These checks run in WebKit, Safari's engine.
test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.errors = errors;
  await page.goto("/");
});
test.afterEach(async ({ page }) => {
  expect(page.errors).toEqual([]);
});

test("sound starts on the first click, and every soundtrack plays music and effects", async ({ page }) => {
  const audio = (read) => page.evaluate(read);
  const state = () => audio(() => window.koulesGame.audioManager.audioContext.state);
  // Nothing plays before the player interacts with the page.
  expect(await state()).not.toBe("running");
  await page.locator("#story-skip").click();
  await expect.poll(state).toBe("running");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.song?.id)).toBe("title");
  await showStories(page, false);
  await page.getByRole("button", { name: "Launch mission" }).click();
  await expect.poll(() => audio(() => window.koulesGame.audioManager.music.song?.id), { timeout: 5000 }).toBe("flight-a");
  for (const value of await page.locator("#soundtrack option").evaluateAll((options) => options.map((option) => option.value))) {
    await page.locator("#soundtrack").selectOption(value);
    // Picking a soundtrack hands the keys straight back to the ship.
    expect(await audio(() => document.activeElement === document.body), value).toBe(true);
    await expect.poll(() => audio(() => {
      const { music } = window.koulesGame.audioManager;
      return [music.style.id, music.song?.id];
    }), { timeout: 6000 }).toEqual([value, "flight-a"]);
    // The live game may have just played a bump of its own; clear the rate limits first.
    expect(await audio(() => {
      const { audioManager } = window.koulesGame;
      audioManager.lastPlayed.clear();
      audioManager.voices.clear();
      return audioManager.playSound("bump", { x: 300, strength: 0.8, other: "ball_small" });
    }), value).toBe(true);
  }
});

test("sound comes back after Safari interrupts it", async ({ page }) => {
  const audio = (read) => page.evaluate(read);
  await page.locator("#story-skip").click();
  await expect.poll(() => audio(() => window.koulesGame.audioManager.audioContext.state)).toBe("running");
  // An interruption, such as another app taking the audio, stops the context
  // without the game asking; the next click or key starts it again.
  await audio(() => window.koulesGame.audioManager.audioContext.suspend());
  expect(await audio(() => window.koulesGame.audioManager.playSound("ui"))).toBe(false);
  await page.keyboard.press("Shift");
  await expect.poll(() => audio(() => window.koulesGame.audioManager.audioContext.state)).toBe("running");
  expect(await audio(() => window.koulesGame.audioManager.playSound("ui"))).toBe(true);
});
