import { cleanName } from "../game/scoreEntry.js";
import { fetchScores, postScore, removeScore, readPosted, writePosted } from "./scoreApi.js";

const $ = (id) => document.getElementById(id);

function cell(className, text) {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

/** The global high scores. Nothing is requested until the player opens the
 * boards, and nothing is sent until they post a score themselves.
 */
export class ScoreBoard {
  constructor({ menuSystem, storage }) {
    this.menuSystem = menuSystem;
    this.storage = storage;
    this.posted = readPosted(storage);
    // The offline export has no server to talk to.
    this.online = /^https?:$/.test(window.location.protocol);
    this.result = null;
    this.loading = 0;
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    $("show-scores").classList.toggle("hidden", !this.online);
    $("show-scores").addEventListener("click", () => this.open(document.querySelector("#difficulty input:checked").value), options);
    $("score-view").addEventListener("click", () => this.open(this.result.difficulty), options);
    $("scores-back").addEventListener("click", () => this.close(), options);
    $("score-tabs").addEventListener("change", (event) => this.load(event.target.value), options);
    $("score-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.post();
    }, options);
  }

  /** Offers to post a finished game, inside the panel that shows its score. */
  offer(menuId, result) {
    this.result = result;
    const form = $("score-form");
    $(menuId).querySelector(".score-slot").append(form);
    form.classList.toggle("hidden", !this.online || result.score < 1);
    $("score-entry").classList.remove("hidden");
    $("score-name").value = this.posted.name;
    $("score-post").disabled = false;
    $("score-view").classList.add("hidden");
    $("score-message").textContent = "Shares only this name, score, sector, difficulty, and today’s date.";
  }

  /** Takes back the offer, for a finished game that has no board. */
  withdraw() {
    this.result = null;
    $("score-form").classList.add("hidden");
  }

  async post() {
    const { result } = this;
    const name = cleanName($("score-name").value);
    if (!name) {
      $("score-message").textContent = "Type a name first.";
      $("score-name").focus();
      return;
    }
    $("score-post").disabled = true;
    $("score-message").textContent = "Posting…";
    try {
      const { rank, id, code } = await postScore({ mode: "solo", names: [name], ...result });
      this.save({ name, scores: rank ? [...this.posted.scores, { id, code }] : this.posted.scores });
      // The player may have started another game meanwhile.
      if (this.result !== result) return;
      $("score-entry").classList.add("hidden");
      $("score-message").textContent = rank ? `You’re number ${rank} on this board.` : "Not enough for this board’s top 50, so it wasn’t saved.";
      $("score-view").classList.remove("hidden");
    } catch (error) {
      if (this.result !== result) return;
      $("score-message").textContent = error.message;
      $("score-post").disabled = false;
    }
  }

  save(posted) {
    this.posted = { ...posted, scores: posted.scores.slice(-100) };
    writePosted(this.storage, this.posted);
  }

  open(difficulty) {
    this.returnTo = this.menuSystem.currentMenu;
    document.querySelector(`input[name="score-board"][value="${difficulty}"]`).checked = true;
    this.menuSystem.show("scores-menu");
    this.load(difficulty);
  }

  close() {
    this.menuSystem.show(this.returnTo ?? "main-menu");
  }

  async load(difficulty) {
    const loading = ++this.loading;
    const say = (message) => { $("scores-status").textContent = message; };
    $("scores-list").replaceChildren();
    say("Loading…");
    try {
      const { scores } = await fetchScores("solo", difficulty);
      // A slow answer must not replace a board picked since.
      if (loading !== this.loading) return;
      say(scores.length ? "" : "No scores yet. The first one is yours to take.");
      $("scores-list").replaceChildren(...scores.map((entry, i) => this.row(entry, i + 1, difficulty)));
    } catch (error) {
      if (loading === this.loading) say(error.message);
    }
  }

  row({ id, names, score, sector, day }, rank, difficulty) {
    const row = document.createElement("li");
    const mine = this.posted.scores.find((entry) => entry.id === id);
    row.append(cell("score-rank", rank), cell("score-name", names.join(" + ")), cell("score-points", score.toLocaleString()),
      cell("score-detail", `Sector ${sector} · ${day}`));
    if (mine) {
      row.classList.add("mine");
      const button = document.createElement("button");
      button.className = "score-remove";
      button.textContent = "Remove";
      button.addEventListener("click", async () => {
        if (!button.dataset.sure) {
          button.dataset.sure = "yes";
          button.textContent = "Really remove?";
          return;
        }
        button.disabled = true;
        try {
          await removeScore(id, mine.code);
          this.save({ ...this.posted, scores: this.posted.scores.filter((entry) => entry !== mine) });
          this.load(difficulty);
        } catch (error) {
          $("scores-status").textContent = error.message;
          button.disabled = false;
        }
      });
      row.append(button);
    }
    return row;
  }

  destroy() {
    this.loading++;
    this.result = null;
    this.events.abort();
  }
}
