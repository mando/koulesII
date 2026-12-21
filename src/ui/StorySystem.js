import { storyDuration } from "./storyContent.js";

/** A skippable perspective crawl with a readable, reduced-motion alternative. */
export class StorySystem {
  constructor(game) {
    this.game = game;
    this.screen = document.getElementById("story-screen");
    this.crawl = document.getElementById("story-crawl");
    this.readable = document.getElementById("story-readable");
    this.viewport = document.getElementById("story-viewport");
    this.readButton = document.getElementById("story-read");
    this.skipButton = document.getElementById("story-skip");
    this.active = false;
    this.events = new AbortController();
    this.readButton.addEventListener("click", () => this.setReadMode(!this.readMode), { signal: this.events.signal });
    this.skipButton.addEventListener("click", () => this.finish(), { signal: this.events.signal });
  }

  show(story, onComplete) {
    this.cancel();
    this.story = story;
    this.onComplete = onComplete;
    this.active = true;
    this.game.gameEngine.pause();
    this.game.gameEngine.gameState = "interlude";
    this.game.inputManager.disable();
    this.game.menuSystem.hide();
    document.getElementById("ui-overlay").classList.add("hidden");
    document.getElementById("notification").classList.add("hidden");
    this.game.view.setCinematic(true);
    document.getElementById("story-kicker").textContent = story.kicker;
    document.getElementById("story-title").textContent = story.title;
    this.crawl.replaceChildren();
    this.readable.replaceChildren();
    for (const text of story.paragraphs) {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      this.crawl.appendChild(paragraph);
      this.readable.appendChild(paragraph.cloneNode(true));
    }
    this.screen.classList.remove("hidden");
    this.screen.dataset.story = story.id;
    this.setReadMode(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    this.game.updateStatus();
    this.screen.focus({ preventScroll: true });
  }

  setReadMode(readMode) {
    this.stopAnimation();
    this.readMode = readMode;
    this.screen.classList.toggle("reading", readMode);
    this.viewport.classList.toggle("hidden", readMode);
    // In crawl mode the static transcript stays available to screen readers.
    this.readable.classList.toggle("sr-only", !readMode);
    this.readable.scrollTop = 0;
    this.readable.tabIndex = readMode ? 0 : -1;
    this.readButton.textContent = readMode ? "Watch crawl" : "Read without motion";
    this.readButton.setAttribute("aria-pressed", String(readMode));
    this.skipButton.textContent = readMode ? this.story.continueLabel : "Skip transmission →";
    document.getElementById("story-hint").textContent = readMode ? "READ AT YOUR OWN PACE" : "ENTER / SPACE / ESC TO SKIP";
    if (readMode) return;
    this.frameRequest = requestAnimationFrame(() => {
      this.frameRequest = null;
      if (!this.active) return;
      const distance = this.crawl.scrollHeight + this.viewport.clientHeight + 120;
      const animation = this.crawl.animate([
        { transform: "translateY(0)" },
        { transform: `translateY(-${distance}px)` },
      ], { duration: storyDuration(this.story), easing: "linear", fill: "forwards" });
      this.animation = animation;
      if (document.hidden || this.suspended) animation.pause();
      animation.finished.then(() => {
        if (this.animation === animation && this.active) this.finish();
      }).catch(() => {}); // Cancelling or replacing a crawl is expected.
    });
  }

  handleKey(event) {
    if (event.key === "Tab") {
      const targets = this.readMode ? [this.readable, this.readButton, this.skipButton] : [this.readButton, this.skipButton];
      const current = targets.indexOf(document.activeElement);
      const next = current < 0 ? (event.shiftKey ? targets.length - 1 : 0) : (current + (event.shiftKey ? -1 : 1) + targets.length) % targets.length;
      event.preventDefault();
      targets[next].focus();
    } else if (!event.repeat && (event.key === "Escape" ||
      (["Enter", " "].includes(event.key) && event.target.tagName !== "BUTTON"))) {
      event.preventDefault();
      this.finish();
    }
  }

  pause() {
    this.suspended = true;
    this.animation?.pause();
  }

  resume() {
    this.suspended = false;
    if (this.active && !this.readMode) this.animation?.play();
  }

  finish() {
    if (!this.active) return;
    const onComplete = this.onComplete;
    this.cancel();
    onComplete?.();
  }

  stopAnimation() {
    if (this.frameRequest != null) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = null;
    this.animation?.cancel();
    this.animation = null;
  }

  cancel() {
    this.active = false;
    this.onComplete = null;
    this.suspended = false;
    this.stopAnimation();
    this.screen.classList.add("hidden");
    this.game.view.setCinematic(false);
    this.game.inputManager.enable();
    this.game.inputManager.resetKeys();
  }

  destroy() {
    this.cancel();
    this.events.abort();
  }
}
