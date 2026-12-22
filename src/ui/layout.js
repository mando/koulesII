export const layout = `
  <main class="shell">
    <header class="masthead">
      <a class="brand" href="./" aria-label="KoulesII home"><span class="brand-mark" aria-hidden="true">◉</span> KOULES<span>II</span></a>
      <span class="edition">ORBITAL PHYSICS / THREE.JS</span>
      <button id="toggle-audio" class="quiet-button" aria-pressed="false">Sound on</button>
    </header>
    <section class="arena-heading" aria-label="Mission status">
      <div><span class="eyebrow">DEEP SPACE / SURVIVAL SIMULATION</span><h1>A delicate balance.</h1></div>
      <div class="status"><span class="status-light"></span><span id="game-status">AWAITING PILOT</span></div>
    </section>
    <div class="arena-frame">
      <div id="game-container">
        <div id="loading" class="loading">Preparing the arena…</div>
        <div id="ui-overlay" class="hud hidden">
          <div><span class="eyebrow">SCORE</span><strong id="score">000000</strong></div>
          <div><span class="eyebrow" id="level-label">SECTOR</span><strong id="level">01</strong></div>
          <div><span class="eyebrow">SHIPS</span><strong id="ships" class="ships">5</strong></div>
          <div><span class="eyebrow">BALLS LEFT</span><strong id="balls-left">4</strong></div>
        </div>
        <section id="main-menu" class="menu hidden" aria-labelledby="menu-title">
          <div class="panel">
            <div class="eyebrow accent">SMALL SHIP. UNFORGIVING UNIVERSE.</div>
            <h2 id="menu-title">KOULES<span>II</span></h2>
            <p>Bounce the balls out of your sector.<br>Keep your ship away from the edges.</p>
            <div class="mission-rules"><span><i class="ball-dot"></i> Clear the arena</span><span><i class="danger-dot"></i> Walls are deadly</span></div>
            <button id="resume-game" class="primary-button hidden">Resume flight <span>↗</span></button>
            <div class="flight-settings">
              <label class="crew-label" for="game-mode">MODE <select id="game-mode"><option value="cooperative">Cooperative</option><option value="deathmatch">Deathmatch</option></select></label>
              <label class="crew-label" for="player-count">FLIGHT CREW <select id="player-count"><option value="1">1 pilot — solo</option><option value="2">2 pilots — co-op</option><option value="3">3 pilots — co-op</option><option value="4">4 pilots — co-op</option><option value="5">5 pilots — co-op</option></select></label>
              <label class="crew-label" for="control-mode">STEERING <select id="control-mode"><option value="direct">Direct — point</option><option value="rotate">Rotate — turn</option></select></label>
              <label class="crew-label" for="difficulty">DIFFICULTY <select id="difficulty"><option value="very-hard">Very hard</option><option value="hard">Hard</option><option value="medium" selected>Medium (original)</option><option value="easy">Easy</option><option value="very-easy">Very easy</option></select></label>
            </div>
            <button id="start-game" class="primary-button">Launch mission <span>↗</span></button>
            <button id="show-controls" class="secondary-button">Flight manual / controls</button>
            <button id="replay-opening" class="story-replay">Replay opening transmission</button>
            <label class="story-preference"><input id="show-stories" type="checkbox" checked /> Show sector transmissions</label>
            <span class="panel-note">MOMENTUM IS YOUR FRIEND. UNTIL IT ISN’T.</span>
          </div>
        </section>
        <section id="controls-menu" class="menu hidden" aria-labelledby="controls-title">
          <div class="panel controls-panel">
            <span class="eyebrow accent">FLIGHT MANUAL / 01</span>
            <h2 id="controls-title">Stay in control.</h2>
            <p><strong>Direct steering</strong> (default): your ship turns to face the way you press and thrusts while you hold. Press two keys for a diagonal. <strong>Rotate steering</strong>: up thrusts forward, left/right rotate, and down flips 180° once per press. Release thrust to settle quickly; brake for extra control.</p>
            <table><caption class="sr-only">Keyboard controls by player</caption><thead><tr><th>Pilot</th><th>Up</th><th>Left</th><th>Down</th><th>Right</th><th>Brake</th></tr></thead><tbody>
              <tr><th class="pilot-1">01</th><td>↑</td><td>←</td><td>↓</td><td>→</td><td>Space</td></tr>
              <tr><th class="pilot-2">02</th><td>W</td><td>A</td><td>S</td><td>D</td><td>Shift</td></tr>
              <tr><th class="pilot-3">03</th><td>I</td><td>J</td><td>K</td><td>L</td><td>U</td></tr>
              <tr><th class="pilot-4">04</th><td>Numpad 8</td><td>4</td><td>2</td><td>6</td><td>0</td></tr>
              <tr><th class="pilot-5">05</th><td>T</td><td>F</td><td>G</td><td>H</td><td>R</td></tr>
            </tbody></table>
            <p class="manual-notes"><kbd>Esc</kbd> Pause / resume &nbsp; <kbd>R</kbd> Restart sector* &nbsp; <kbd>?</kbd> Debug stats<br><small>*Costs the same as losing the sector. Use Shift + R with five pilots; R is pilot 5’s brake.</small></p>
            <p class="manual-notes">Balls: 5 / 10 points at a wall, 10 / 20 in a hole, 1 per bump. A cleared sector pays 100 + 20 per ship left. Each pilot has five ships per sector, each shielded until it thrusts. Losing them all costs 100 points per pilot. Black holes absorb on contact.</p>
            <p class="manual-notes">New threats arrive with a transmission: holes (sector 7), heavy balls (14, or 12 with a crew), magnetic holes (21), spit (32), thieves (42), inspectors (71), lunatics (82), and the Applepolisher (100). Reinforcements appear in warning rings after the countdown.</p>
            <p class="manual-notes">Deathmatch: one ship each per round. A wreck pays every pilot still flying 100, the last one 50 more. Alone, you fight a tethered lunatic for ±100.</p>
            <button id="back-to-menu" class="secondary-button">← Back to mission</button>
          </div>
        </section>
        <section id="sector-lost" class="menu hidden" aria-labelledby="sector-lost-title"><div class="panel">
          <span class="eyebrow danger" id="loss-penalty">SECTOR LOST</span><h2 id="sector-lost-title">Out of ships.</h2><p>Flight control has spares. It is billing your score.</p><div class="result-score" id="lost-score">0</div><span class="eyebrow">SCORE</span>
          <button id="retry-sector" class="primary-button">Retry sector <span>↻</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="level-complete" class="menu hidden" aria-labelledby="level-complete-title"><div class="panel">
          <span class="eyebrow accent" id="level-bonus">ARENA CLEARED / +100 POINTS</span><h2 id="level-complete-title">Still in orbit.</h2><p>Flight control has another assignment.</p><div class="result-score" id="level-score">0</div>
          <button id="next-level" class="primary-button">Next sector <span>↗</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="round-over" class="menu hidden" aria-labelledby="round-over-title"><div class="panel">
          <span class="eyebrow accent" id="round-result">ROUND OVER</span><h2 id="round-over-title">Round over.</h2><p id="round-summary">Last ship flying.</p><div class="result-score scores" id="round-scores">0</div><span class="eyebrow">SCORES</span>
          <button id="next-round" class="primary-button">Next round <span>↗</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="mission-complete" class="menu hidden" aria-labelledby="mission-complete-title"><div class="panel">
          <span class="eyebrow accent" id="mission-bonus">APPLEPOLISHER DESTROYED</span><h2 id="mission-complete-title">Mission complete.</h2><p>The invoice has been marked paid.</p><div class="result-score" id="mission-score">0</div><span class="eyebrow">FINAL SCORE</span>
          <button id="play-again" class="primary-button">Fly again <span>↻</span></button><button class="secondary-button return-menu">Main menu</button>
        </div></section>
        <section id="story-screen" class="story-screen hidden" role="dialog" aria-modal="true" aria-labelledby="story-title" tabindex="-1">
          <header class="story-heading"><span id="story-kicker" class="eyebrow"></span><h2 id="story-title"></h2></header>
          <div id="story-viewport" class="story-viewport" aria-hidden="true"><div class="story-tilt"><div id="story-crawl" class="story-crawl"></div></div></div>
          <div id="story-readable" class="story-readable sr-only"></div>
          <footer class="story-footer"><span id="story-hint"></span><div><button id="story-read" class="quiet-button" aria-pressed="false">Read without motion</button><button id="story-skip" class="quiet-button">Skip transmission →</button></div></footer>
        </section>
        <div id="notification" class="notification hidden" role="status" aria-live="polite"></div>
        <div id="pressure-status" class="arena-coordinate coordinate-left pressure-status" aria-live="polite">NO REINFORCEMENTS</div><div class="arena-coordinate coordinate-right" aria-hidden="true">BOUNDARY / LETHAL</div>
      </div>
    </div>
    <footer class="flight-footer"><div id="controls-info"></div><div><kbd>Esc</kbd> Pause <kbd>?</kbd> Stats</div></footer>
    <div class="credits"><span>INSPIRED BY JAN HUBIČKA’S KOULES, 1995</span><span>CLASSIC MOMENTUM. MODERN ORBIT.</span></div>
  </main>`;

export const CONTROL_HINTS = {
  direct: "<kbd>↑ ← ↓ →</kbd> Steer + thrust <kbd>Space</kbd> Brake",
  rotate: "<kbd>↑</kbd> Forward <kbd>↓</kbd> Flip + thrust <kbd>← →</kbd> Rotate <kbd>Space</kbd> Brake",
};
