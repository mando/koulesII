export const layout = `
  <main class="shell">
    <header class="masthead">
      <a class="brand" href="./" aria-label="KoulesII home"><span class="brand-mark" aria-hidden="true">◉</span> KOULES<span>II</span></a>
      <span class="edition">ORBITAL PHYSICS / THREE.JS</span>
      <div class="audio-toggles">
        <label class="soundtrack-picker"><span>Soundtrack</span><select id="soundtrack" aria-label="Soundtrack"></select></label>
        <button id="toggle-audio" class="quiet-button" aria-pressed="false">Sound on</button>
        <button id="toggle-music" class="quiet-button" aria-pressed="false">Music on</button>
      </div>
    </header>
    <section class="arena-heading" aria-label="Mission status">
      <div><span class="eyebrow">DEEP SPACE / SURVIVAL SIMULATION</span><h1>A delicate balance.</h1></div>
      <div class="status"><span class="status-light"></span><span id="game-status">AWAITING PILOT</span></div>
    </section>
    <div id="arena-space" class="touch-only" aria-hidden="true"></div>
    <div class="arena-frame">
      <div id="game-container">
        <div id="loading" class="loading">Preparing the arena…</div>
        <div id="ui-overlay" class="hud hidden">
          <div><span class="eyebrow">SCORE</span><strong id="score">000000</strong></div>
          <div id="hud-room" class="keyboard-only hidden"><span class="eyebrow">JOIN CODE</span><button id="copy-code" title="Copy the link to this game"></button></div>
          <div><span class="eyebrow">SECTOR</span><strong id="level">01</strong></div>
          <div><span class="eyebrow">SHIPS</span><strong id="ships">5</strong></div>
          <div><span class="eyebrow">BALLS LEFT</span><strong id="balls-left">4</strong></div>
        </div>
        <section id="main-menu" class="menu hidden" aria-labelledby="menu-title">
          <div class="panel">
            <h2 id="menu-title">KOULES<span>II</span></h2>
            <div class="when-idle">
              <p>Bounce the balls out of your sector.<br>Keep your ship away from the edges.</p>
              <div class="launch-row">
                <div id="start-sector" class="sector-stepper hidden">
                  <button type="button" class="step-button" data-step="-1" aria-label="Earlier sector">−</button>
                  <label><span>SECTOR</span><input id="start-sector-input" type="number" inputmode="numeric" min="1" max="1" value="1" aria-label="Starting sector"></label>
                  <button type="button" class="step-button" data-step="1" aria-label="Later sector">+</button>
                </div>
                <button id="start-game" class="primary-button">Launch mission <span>↗</span></button>
              </div>
              <p id="start-bonus" class="start-bonus hidden" aria-live="polite"></p>
            </div>
            <div id="room-panel" class="hidden">
              <p id="room-open" class="hidden">This is an open game. Anyone can find it and join.</p>
              <p>Friends can join any time with the code <strong id="room-code-shown"></strong> or this link.</p>
              <div class="score-entry">
                <input id="room-link" type="text" readonly aria-label="Link to this game">
                <button id="copy-link" type="button" class="secondary-button">Copy link</button>
              </div>
              <ol id="room-pilots" class="room-pilots" aria-label="Pilots in this game"></ol>
            </div>
            <button id="resume-game" class="primary-button when-paused" data-autofocus>Resume flight <span>↗</span></button>
            <div class="button-row">
              <button id="show-settings" class="secondary-button">Settings</button>
              <button id="show-controls" class="secondary-button">How to play</button>
            </div>
            <div class="button-row when-idle">
              <button id="show-together" class="secondary-button">Play together</button>
              <button id="show-scores" class="secondary-button">High scores</button>
            </div>
            <div class="when-idle"><button id="show-open-games" class="open-games-hint hidden"></button></div>
            <div class="button-row when-paused">
              <button id="restart-sector" class="secondary-button touch-only">Restart · −1 ship</button>
              <button id="quit-game" class="secondary-button return-menu">Main menu</button>
            </div>
          </div>
        </section>
        <section id="settings-menu" class="menu hidden" aria-labelledby="settings-title">
          <div class="panel">
            <h2 id="settings-title">Settings</h2>
            <div class="flight-settings">
              <fieldset class="setting-group keyboard-only">
                <legend class="setting-label">STEERING</legend>
                <div id="control-mode" class="segmented"><label><input type="radio" name="control-mode" value="direct" checked><span>Direct — point</span></label><label><input type="radio" name="control-mode" value="rotate"><span>Rotate — turn</span></label></div>
              </fieldset>
              <fieldset class="setting-group">
                <legend class="setting-label">DIFFICULTY <span class="setting-hint">· MEDIUM IS THE ORIGINAL</span></legend>
                <div id="difficulty" class="segmented"><label><input type="radio" name="difficulty" value="very-hard"><span>Very hard</span></label><label><input type="radio" name="difficulty" value="hard"><span>Hard</span></label><label><input type="radio" name="difficulty" value="medium" checked><span>Medium</span></label><label><input type="radio" name="difficulty" value="easy"><span>Easy</span></label><label><input type="radio" name="difficulty" value="very-easy"><span>Very easy</span></label></div>
              </fieldset>
            </div>
            <label class="story-preference"><input id="show-stories" type="checkbox" checked /> Show sector transmissions</label>
            <button id="replay-opening" class="story-replay">Replay opening transmission</button>
            <button class="primary-button back-to-menu">Done</button>
          </div>
        </section>
        <section id="together-menu" class="menu hidden" aria-labelledby="together-title">
          <div class="panel">
            <h2 id="together-title">Play together</h2>
            <button id="start-crew" class="secondary-button keyboard-only">Two players, one keyboard</button>
            <div id="online-options">
              <div id="open-games" class="hidden">
                <h3 class="setting-label">PLAYING NOW</h3>
                <p id="no-open-games">No open games right now. Start one!</p>
                <ul id="open-games-list" class="open-games-list"></ul>
              </div>
              <div class="button-row">
                <button id="host-open" class="secondary-button">New open game</button>
                <button id="host-private" class="secondary-button">New private game</button>
              </div>
              <p class="online-notice">Anyone can find and join an open game. A private game needs your link or code. Browsers connect directly, so everyone in a game can see each other’s IP address.</p>
              <form id="join-form" class="score-entry">
                <input id="room-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="Room code" aria-label="Room code or link">
                <button id="join-room" class="secondary-button">Join</button>
              </form>
              <p id="together-status" role="status"></p>
            </div>
            <button class="secondary-button back-to-menu">← Back</button>
          </div>
        </section>
        <section id="room-menu" class="menu hidden" aria-labelledby="room-title">
          <div class="panel">
            <h2 id="room-title">You’re in.</h2>
            <p role="status">The last game is over. You’ll fly when the next one starts.</p>
            <button id="leave-room" class="secondary-button">Leave</button>
          </div>
        </section>
        <section id="scores-menu" class="menu hidden" aria-labelledby="scores-title">
          <div class="panel">
            <h2 id="scores-title">High scores</h2>
            <div id="score-tabs" class="segmented" role="radiogroup" aria-label="Difficulty"><label><input type="radio" name="score-board" value="very-hard"><span>Very hard</span></label><label><input type="radio" name="score-board" value="hard"><span>Hard</span></label><label><input type="radio" name="score-board" value="medium"><span>Medium</span></label><label><input type="radio" name="score-board" value="easy"><span>Easy</span></label><label><input type="radio" name="score-board" value="very-easy"><span>Very easy</span></label></div>
            <p id="scores-status" role="status"></p>
            <ol id="scores-list" class="scores-list"></ol>
            <button id="scores-back" class="secondary-button">← Back</button>
          </div>
        </section>
        <section id="controls-menu" class="menu hidden" aria-labelledby="controls-title">
          <div class="panel controls-panel">
            <span class="eyebrow accent">FLIGHT MANUAL / 01</span>
            <h2 id="controls-title">Stay in control.</h2>
            <p class="touch-only"><strong>Drag anywhere</strong> to fly. Your ship turns to face the way you drag and thrusts until you let go. While you steer, hold <strong>Brake</strong> or put a second finger anywhere to slow down.</p>
            <p class="keyboard-only"><strong>Direct steering</strong> (default): your ship turns to face the way you press and thrusts while you hold. Press two keys for a diagonal. <strong>Rotate steering</strong>: up thrusts forward, left/right rotate, and down flips 180° once per press. Release thrust to settle quickly; brake for extra control.</p>
            <table class="keyboard-only"><caption class="sr-only">Keyboard controls</caption><thead><tr><th>Pilot</th><th>Up</th><th>Left</th><th>Down</th><th>Right</th><th>Brake</th></tr></thead><tbody>
              <tr><th class="pilot-1">1</th><td>↑</td><td>←</td><td>↓</td><td>→</td><td>Space</td></tr>
              <tr><th class="pilot-2">2</th><td>W</td><td>A</td><td>S</td><td>D</td><td>Left Shift</td></tr>
            </tbody></table>
            <p class="manual-notes keyboard-only"><kbd>Esc</kbd> Pause / resume &nbsp; <kbd>R</kbd> Restart sector* &nbsp; <kbd>?</kbd> Debug stats<br><small>*Costs one ship. With two players, restart from the pause menu.</small></p>
            <p class="manual-notes keyboard-only"><strong>Two players</strong> share one keyboard, one score, and ten ships. Expect more balls. A wrecked pilot flies again while a spare ship is left.</p>
            <p class="manual-notes"><strong>Online</strong>, up to five fly together, each on their own device, sharing one supply of ships. Join an open game from the list, or a private one with its link or code. Others can join at any time and bring five more ships; the next sector grows to match. The host picks the starting sector and difficulty. Anyone can pause, resume, or start the next sector.</p>
            <p class="manual-notes">Balls: 5 / 10 points at a wall, 10 / 20 in a hole, 1 per bump. Bumps stop paying after 150 points a sector. A cleared sector pays 100 + 20 per ship left, then returns two ships for each pilot, up to five each. Each ship is shielded until it thrusts. Lose them all and the game is over. Starting at a later sector pays a bonus once you clear it. Black holes pull ships and balls that come close and absorb them on contact.</p>
            <p class="manual-notes">New threats arrive with a transmission: holes (sector 7), heavy balls (14), magnetic holes (21), spit (32), thieves (42), inspectors (71), lunatics (82), and the Applepolisher (100). Reinforcements appear in warning rings after the countdown.</p>
            <button class="secondary-button back-to-menu">← Back</button>
          </div>
        </section>
        <section id="game-over" class="menu hidden" aria-labelledby="game-over-title"><div class="panel">
          <span class="eyebrow danger" id="final-sector">LOST IN SECTOR 1</span><h2 id="game-over-title">Game over.</h2><p>You are out of ships. Flight control is out of patience.</p><div class="result-score" id="final-score">0</div><span class="eyebrow">FINAL SCORE</span>
          <div class="score-slot">
            <form id="score-form" class="score-form hidden">
              <div id="score-entry" class="score-entry">
                <input id="score-name" type="text" maxlength="12" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="Your name" aria-label="Name for the high scores">
                <button id="score-post" class="secondary-button">Post high score</button>
              </div>
              <p id="score-message" role="status"></p>
              <button id="score-view" type="button" class="secondary-button hidden">See the board</button>
            </form>
          </div>
          <button id="fly-again" class="primary-button" data-autofocus><b id="fly-again-label">Fly again</b> <span>↻</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="level-complete" class="menu hidden" aria-labelledby="level-complete-title"><div class="panel">
          <span class="eyebrow accent" id="level-bonus">ARENA CLEARED / +100 POINTS</span><h2 id="level-complete-title">Still in orbit.</h2><p id="level-note">Flight control has another assignment.</p><div class="result-score" id="level-score">0</div>
          <button id="next-level" class="primary-button">Next sector <span>↗</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="mission-complete" class="menu hidden" aria-labelledby="mission-complete-title"><div class="panel">
          <span class="eyebrow accent" id="mission-bonus">APPLEPOLISHER DESTROYED</span><h2 id="mission-complete-title">Mission complete.</h2><p>The invoice has been marked paid.</p><div class="result-score" id="mission-score">0</div><span class="eyebrow">FINAL SCORE</span>
          <div class="score-slot"></div>
          <button id="play-again" class="primary-button" data-autofocus>Fly again <span>↻</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="story-screen" class="story-screen hidden" role="dialog" aria-modal="true" aria-labelledby="story-title" tabindex="-1">
          <header class="story-heading"><span id="story-kicker" class="eyebrow"></span><h2 id="story-title"></h2></header>
          <div id="story-viewport" class="story-viewport" aria-hidden="true"><div class="story-tilt"><div id="story-crawl" class="story-crawl"></div></div></div>
          <div id="story-readable" class="story-readable sr-only"></div>
          <footer class="story-footer"><span id="story-hint"></span><div><button id="story-read" class="quiet-button" aria-pressed="false">Read without motion</button><button id="story-skip" class="quiet-button">Skip transmission →</button></div></footer>
        </section>
        <button id="pause-game" class="touch-only" aria-label="Pause"><span aria-hidden="true"></span></button>
        <div id="notification" class="notification hidden" role="status" aria-live="polite"></div>
        <div id="pressure-status" class="arena-coordinate coordinate-left pressure-status" aria-live="polite">NO REINFORCEMENTS</div><div class="arena-coordinate coordinate-right" aria-hidden="true">BOUNDARY / LETHAL</div>
      </div>
    </div>
    <div id="touch-hint" class="touch-only" aria-hidden="true">Drag anywhere to fly</div>
    <button id="touch-brake" class="touch-only" tabindex="-1">Brake</button>
    <div id="touch-stick" class="touch-stick hidden" aria-hidden="true"><i></i></div>
    <footer class="flight-footer"><div id="controls-info"></div><div><kbd>Esc</kbd> Pause <kbd>?</kbd> Stats</div></footer>
    <div class="credits"><span>INSPIRED BY JAN HUBIČKA’S KOULES, 1995</span><span>CLASSIC MOMENTUM. MODERN ORBIT.</span></div>
  </main>`;

export const CREW_HINT = "<span class=\"pilot-1\">Pilot 1</span> <kbd>↑ ← ↓ →</kbd> <kbd>Space</kbd> Brake <span class=\"pilot-2\">Pilot 2</span> <kbd>W A S D</kbd> <kbd>Left Shift</kbd> Brake";

const ownKeys = "<kbd>↑ ← ↓ →</kbd> Steer <kbd>Space</kbd> Brake";
export const onlineHint = (pilot, name) => `<span class="pilot-${pilot + 1}">You are ${name}</span> ${ownKeys}`;

export const CONTROL_HINTS = {
  direct: "<kbd>↑ ← ↓ →</kbd> Steer + thrust <kbd>Space</kbd> Brake",
  rotate: "<kbd>↑</kbd> Forward <kbd>↓</kbd> Flip + thrust <kbd>← →</kbd> Rotate <kbd>Space</kbd> Brake",
};
