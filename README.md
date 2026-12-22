# KoulesII — Three.js Edition

A top-down physics space game inspired by Jan Hubička’s original Koules (1995), rewritten with Three.js. Pilot a small rocket, push pursuing balls into black holes, and survive an arena whose walls destroy everything they touch. Play solo or share a keyboard with up to five pilots, clearing a hundred sectors together or fighting a deathmatch.

The arena uses an orthographic camera, lit 3D ships and faceted balls, animated accretion rings, and a starfield. Sparks follow the original’s point effects: explosions that spray across the arena, exhaust plumes behind thrusting ships, and clouds that gather onto each arrival. Gameplay stays on a two-dimensional plane.

## Run locally

Use Node.js 22+ and npm:

```sh
npm ci
npm run dev
```

Open `http://localhost:3000`. Skip or read the opening transmission, choose a crew size, and select **Launch mission**. The flight manual is available from the menu. A browser with WebGL 2 and hardware acceleration is required.

```sh
npm run build       # Production site and a single-file offline game in dist/
npm run preview     # Preview the production site
npm run serve       # Preview on port 3000
```

For offline play, run `npm run build` and open **`dist/koules-standalone.html`** directly in your browser. Three.js, the game, and styles are embedded; no CDN or network connection is required. `npm run build:standalone` rebuilds just that file. The root `koules-standalone.html` is a development entry served by Vite.

## Controls

The main menu sets four options:

- **Mode**: **Cooperative** clears the campaign’s hundred sectors together; **Deathmatch** is described [below](#deathmatch).
- **Flight crew**: one to five pilots on one keyboard.
- **Steering** applies to every pilot and can be changed while paused.
- **Difficulty**: the original’s five settings, described under [Difficulty](#difficulty). A change applies from the next sector start or restart.

Steering has two modes:

- **Direct** (default, the original’s keyboard mode): the ship instantly faces the direction you press and thrusts while you hold. Press two keys for one of the four diagonals. Opposing keys cancel, and releasing every key keeps the last heading.
- **Rotate** (the original’s rotation-keyboard option): **Up** thrusts forward, **Left/right** rotate without thrust, and **Down** flips the ship 180° once per press and thrusts along its new heading while held.

Either way, strong drag quickly settles the ship when you release thrust, and the brake remains available as an extra assist.

| Pilot | Up | Left | Down | Right | Brake |
| --- | --- | --- | --- | --- | --- |
| 1 · Blue | ↑ | ← | ↓ | → | Space |
| 2 · Red | W | A | S | D | Shift |
| 3 · Green | I | J | K | L | U |
| 4 · Gold | Numpad 8 | Numpad 4 | Numpad 2 | Numpad 6 | Numpad 0 |
| 5 · Purple | T | F | G | H | R |

- **Esc** pauses or resumes. Losing window focus also pauses the game and releases held keys.
- **R** gives up and restarts the current sector. It costs the same as losing the sector (100 points per pilot) and restores every pilot’s five ships; upgrades reset. With five pilots, use **Shift+R**, leaving R available as pilot 5’s brake. Deathmatch rounds cannot be restarted.
- **?** toggles mass and speed labels, including black-hole mass. Speed is shown in arena units per second.
- **Sound on / off** toggles procedural Web Audio effects.

## Gameplay

Clear all balls, lunatics, and inspectors to advance. Every ball chases the nearest unshielded ship, falling back toward the center if none remain. Walls destroy balls and ships. Ordinary black holes are passive hazards: they absorb anything that touches them without attracting nearby objects. Later sectors add the original’s other threats; see [Later threats](#later-threats).

### Letter balls

As in the original, an ordinary ball knocked into a wall survives half the time as a letter ball: **25% green (A)** and **25% blue (M)**. It bounces back just inside the wall, keeps its speed, and still chases the nearest ship. A heavy ball returns as a small letter ball, and so can a lunatic, an inspector, or a magnetic hole that collapses. Touch one with any ship to collect it:

- **Green (A)**: +0.13 acceleration, for a faster ship. 10 points.
- **Blue (M)**: +0.8 mass, for harder shoves and less recoil. 10 points.
- **Red (T, thief)**, from sector 42: resets the ship to base mass and 0.13 below base acceleration, and costs **30 points**.
- **Gold (G, goodie)**, from sector 52 once reinforcements start: 0–4 A bonuses and 0–9 M bonuses at random, and **30 points**. From sector 52, a red thief knocked into a wall also comes back gold.
- **Violet (S, thief toolkit)**, from sector 62: **30 points**, and the cockpit glows violet until the ship steals once. Touching a heavy ball takes its extra 5 mass, leaving it as light as a small ball. Touching another ship takes its upgrades and leaves it 0.13 below base acceleration; two armed ships swap masses instead.

The later letters share the last quarter of returns, which grows more generous with the sector, as in the original. The crew score never drops below zero. The collected ball becomes ordinary again; it still has to be cleared and can return as another letter the next time it hits a wall. Letter balls count toward the balls left. A letter ball destroyed before collection is gone for good, and black holes swallow balls without returning letters. Upgrades stack for the rest of the sector. Each new sector, sector restart, and replacement life starts every ship at base stats.

| Action | Small ball | Heavy ball or lunatic | Inspector |
| --- | --- | --- | --- |
| Absorbed by a black hole | 10 points | 20 points | 40 points |
| Destroyed at a wall | 5 points | 10 points | 20 points |
| Ship in contact, per 25 Hz tick | 1 point | 1 point | 1 point |

Knocking the Dark Applepolisher into a wall pays **500 points**. Magnetic holes pay nothing themselves; whatever they swallow pays as if it fell into a hole.

As in the original cooperative game, every tick a ship touches a ball or another ship pays a point: a quick bump earns one, and holding a push keeps earning them. Black holes pay nothing for contact.

### Ships and shields

As in the original cooperative game, every pilot gets **five ships per sector**, and there is no game over:

- A wrecked ship costs only that pilot a ship. While any ships remain, the replacement arrives after a **two-second** warning ring in the pilot’s color. Meanwhile the rest of the crew plays on, and the sector, its surviving Koules, and its reinforcement timers carry on.
- A pilot with no ships left sits out the rest of the sector.
- When nobody is flying or arriving, the sector is lost. The crew pays **100 points per pilot** (never going below zero) and retries the same sector from **Retry sector**. Enter retries straight away.
- Ships start each sector shielded for **4 seconds**, and replacements for **8 seconds**. A ring marks the shield. Koules ignore a shielded ship, and bumps cannot move it. Firing the engine drops the shield at once; turning and braking do not. Walls and black holes still destroy shielded ships.

Each cleared sector awards **100 bonus points**, plus **20 points for every ship left** across the crew, counting ships still in their arrival rings. A crew shares one score. Every sector, retry, and restart gives each pilot five fresh ships. A new mission resets all progress.

Movement is tuned to Koules 1.4’s Medium settings, converted from its 25 Hz simulation to smooth 120 Hz physics. Other difficulties change the figures below; see [Difficulty](#difficulty).

- Rotation (rotate steering): **250° per second**. Direct steering changes heading instantly, as the original keyboard mode did.
- Passive drag: retains **80% of velocity every 40 ms**; speed halves in about **0.124 seconds**.
- Arena scale: the **960 × 720** logical arena is the original’s 640-wide field scaled **1.5×**. Object sizes scale with it (ship radius 21, small ball 12, heavy ball 24, black and magnetic holes 18, inspector 21, lunatic 7.5, and Applepolisher 48, from the original 14, 8, 16, 12, 14, 5, and 32), so Koules crowd each other and the walls are as close as in the original.
- Base sustained thrust: approaches **180 arena units per second**, scaled from the original. There is no hard cap; collision bursts can travel faster.
- Thrust response: matches the original’s thrust-then-drag-then-move ordering, including its first movement from rest. Fractional ticks preserve that response with smooth rendering and collision detection.
- Impacts: strong mass-ratio repulsion based on the original `GUMM = 20`, including bumps between stationary overlapping objects. Bump strength is calibrated to the original coasting distance under drag. Routine mass transfer is disabled.
- Starting mass: the original sector assistance gives a first-sector ship **5.33 mass** instead of the unassisted base **4**, making opening shoves stronger with less recoil. The bonus varies through sector 25 and ends at sector 26.

Black holes still accumulate absorbed mass for debug statistics. Mass affects collision response without reducing thrust acceleration. The Down-to-flip action and optional brake are additions to the original controls.

Ship starts are randomized on each sector, retry, restart, or replacement ship. New sectors reserve at least 150 arena units of clear space beyond each hull before walls or starting enemies. Multiplayer crews start in a randomly positioned formation, with ships spaced apart and pointing outward. Replacement ships find clear positions among the surviving enemies and arrival rings, using a smaller buffer if the crowd requires it, and face the longest clear route when they land. Starting objects do not overlap. Network multiplayer and touch controls are not implemented.

### Difficulty

The five settings follow the original’s menu. Ball speed and mass are the same at every setting.

| Setting | Ship thrust | Ship mass | Drag every 40 ms | Bump strength | Applepolisher mass |
| --- | --- | --- | --- | --- | --- |
| Very hard | 0.8 | 2 | keeps 90% | 20 | 40 |
| Hard | 1.0 | 4 | keeps 90% | 20 | 40 |
| Medium (default) | 1.2 | 4 | keeps 80% | 20 | 34 |
| Easy | 2.0 | 5 | keeps 80% | 20 | 24 |
| Very easy | 2.0 | 7 | keeps 80% | 15 | 24 |

Thrust is in original pixels per tick per tick; balls always thrust at 1.2. The lighter drag on the two hardest settings lets everything, balls included, coast more than twice as fast. Early-sector mass assistance multiplies the ship mass for each setting.

## Later threats

- **Magnetic holes** (sector 21): blue-ringed holes that pull every unshielded ship toward them at 200 ÷ distance original pixels per tick per tick, capped at 80% of a ball’s thrust within 250 pixels. Balls do not feel the pull. Each one swallows a single object, ship or ball, then collapses and may return as a letter. Up to two at once from sector 21, rising by one every 20 sectors.
- **Spit** (sector 32): every tick a ship touches an ordinary small ball, there is a 1-in-30 chance (rising to 1-in-7 by sector 100) that the ball ties itself to the ship. The line is a spring with a rest length of 64 original pixels: it pulls the pair together when stretched and pushes three times as hard when squeezed, moving the lighter of the two more. It breaks when either end is destroyed.
- **Inspectors** (sector 71): mass-2 watchers that never chase. Ships cannot push them: a ship that runs into one bounces back the way it came at twice its speed, while the inspector stays put. Balls push them normally, so steer Koules into them until they reach a wall or a hole. One at a time.
- **Lunatics** (sector 82): small, pink, and chasing like Koules, but they never bounce. A lunatic shoves whatever it touches and lunges after it to shove again, with a fixed strength that extra mass cannot resist. Up to one in sector 82, two in 83, and three from 84.
- **The Dark Applepolisher** (sector 100): a mass-34 apple in the middle of the arena that never moves on its own. A base ship that touches it bounces violently away; balls that hit it are flung into the walls and often return as letters. Holes do not take it. Balls keep arriving with no grace period and heavy balls occasionally. Knocking it into a wall wins the mission, which ends with a final transmission and a **Mission complete** screen.

## Deathmatch

Deathmatch follows the original’s **DEATH MATCH** mode. Every pilot flies one ship per round and keeps a separate score, shown in their color. Ships get no early-sector mass assistance, and there are no transmissions.

- **Two to five pilots** start spread around the arena among 2 balls per pilot plus 3, while a magnetic hole, an inspector, and a black hole (two with three or more pilots) arrive in warning rings. Lunatics keep arriving, up to one per pilot. Once the small balls are gone, heavy balls, holes, inspectors, and magnetic holes pour in without limit.
- Whenever a ship is destroyed, every pilot still flying scores **100**, and the last one flying scores **50** more. The round ends when at most one ship is left.
- **One pilot** fights a lunatic tied to the ship while black holes keep appearing. Destroying the lunatic scores **100**; losing the ship costs **100**. Unlike the crew score, deathmatch scores can go negative.
- Letters are more generous: 80% of knockouts return as one, drawn from all five (30% A, 30% M, 10% S, 10% T, 20% G), and letter points go to the pilot who collects them. A red thief always comes back gold. There are no bump or knockout points.
- Spit is always on at 1-in-40, and ships touching each other can tie together at 1-in-80. Deathmatch lines stay slack until stretched to twice their rest length. Magnetic holes pull a quarter as hard as in the campaign.

After each round, **Next round** starts a fresh one with the same pilots and scores.

## Sector progression

The roster follows the original cooperative pacing. Collected upgrades never change it:

| Sector | Progression |
| --- | --- |
| 1 | Four ordinary balls in solo play; no holes, heavy balls, or reinforcements. Letter balls are available. |
| 2 onward | Delayed ordinary-ball reinforcements become eligible, subject to density limits. |
| 7 onward | Passive holes can arrive after the reinforcement grace period. |
| 14 solo / 12 with a crew | Heavy-ball reinforcements become eligible. They have mass 8 versus an ordinary ball’s 3. |
| 21 onward | Magnetic holes can arrive. |
| 32 onward | Balls can spit tethers at ships. |
| 42 / 52 / 62 onward | Thief (T), goodie (G), and thief-toolkit (S) letters can appear. |
| 71 onward | An inspector can arrive. |
| 82 onward | Lunatics can arrive. |
| 91 onward | Starting formations include a heavy ball for every crew. |
| 100 | The Dark Applepolisher, the final sector. |

Starting crowds grow roughly with the square root of the sector and scale with crew size, capped at 30 starting objects including ships. Solo examples: 4 balls in sector 1, 7 in sector 10, 11 in sector 50, and 13 in sector 99. Sector 100 starts with the Applepolisher and nine balls, with the crew spread around it. Counts follow the original standard-arena formula; the browser scales that arena to fit the display.

The base reinforcement grace period shrinks from **24 seconds in sector 2**, to **8 seconds in sector 10**, to **4.8 seconds in sector 50**. Afterward, spawn rolls use the original 25 Hz cadence and type-specific population limits.

Fast clears advance immediately; there is no mandatory wait for additional waves.

The arena footer shows the countdown and when reinforcements are active. Pulsing rings mark arrivals **two seconds in advance**, while a cloud of sparks gathers onto each arrival point. An occupied arrival point cancels that spawn instead of materializing a hazard on top of a ship. Pending balls, lunatics, and inspectors count toward clearing the sector; pending holes do not. Pausing and story transmissions freeze timers, while a sector restart resets them.

Sector 100 is the last: destroying the Applepolisher completes the mission, and **Fly again** starts a new one from sector 1.

## Story transmissions

A new perspective crawl opens the game over the Three.js starfield. Its original script revisits the Dark Applepolisher and Earth’s deeply underfunded pilots. Shorter flight-control transmissions appear before sectors **1, 3, 7, 10, 20, 21, 30, 32, 41, 51, 61, 71, 81, 91, and 100**, plus **14 solo / 12 with a crew**, introducing each new threat and letter just before it appears. Several retell the original’s own briefings: SUBWAY’s thieves, the lost+found method, the escaped lunatics, and the Mighty Mega Super Ultra HEAVY Dark Applepolisher. A final transmission follows the Applepolisher’s destruction.

- **Enter, Space, or Esc** skips a transmission; the on-screen button works with a mouse or touch.
- Crawls finish automatically. Gameplay, scoring, and input remain frozen until the transmission ends.
- **Read without motion** displays a static, scrollable transcript. Reduced-motion preferences select this view automatically; use its continue button or a skip key when ready.
- **Replay opening transmission** is available from the main menu, including while a mission is paused. Replaying preserves that mission’s progress.
- Uncheck **Show sector transmissions** in the menu to launch directly for the current page session. The opening remains available to replay.

Returning from a background tab resumes the crawl; it does not run past while the page is hidden. Losing a ship, retrying a lost sector, or manually restarting does not replay its briefing. All text and visual effects are bundled into the offline export, with no font or asset downloads.

## Architecture

```text
index.html                      Main Vite entry
koules-standalone.html           Alternate development entry
src/main.js                     Application, HUD, and lifecycle
src/game/GameEngine.js           Rendering-independent physics and rules
src/game/world.js                Arena size and its scale from the original
src/game/collisions.js           Shared ship outline and hull contact geometry
src/game/progression.js          Original sector and deathmatch plans, letter odds, and reinforcement rules
src/rendering/ThreeRenderer.js   Three.js scene, meshes, effects, and disposal
src/rendering/ParticleField.js   Spark buffer for explosions, exhaust, and arrival clouds
src/rendering/smoke.js           Browser smoke-page diagnostics
src/input/InputManager.js       Five keyboard schemes and input cleanup
src/audio/AudioManager.js       Procedural Web Audio effects
src/ui/MenuSystem.js            Menu visibility and focus
src/ui/StorySystem.js           Narrative playback, skipping, and reading mode
src/ui/storyContent.js          Opening and milestone transmission scripts
src/ui/layout.js                Shared interface markup
src/style.css                   Responsive interface styles
scripts/build-standalone.mjs    Single-file offline export
tests/                          Simulation and browser regression tests
```

Every entry point runs the same game. The simulation uses a fixed 120 Hz timestep, fractional original movement ticks with exact velocity decay, and adaptive motion increments for fast collisions; rendering runs at the browser’s refresh rate. Logical arena dimensions are 960 × 720, with a 4:3 canvas that scales to fit the viewport. Resizing does not move objects or reset progress. Removed meshes, materials, and label textures release their GPU resources. Sparks live in one preallocated buffer drawn in a single batch; when it is full, new sparks replace the oldest, as in the original.

Slow frames advance the full elapsed simulation time, preserving movement and turn rates. Paused time is excluded when a mission resumes.

## Validation

```sh
npm test                         # Node's built-in simulation tests
npx playwright install chromium  # One-time browser installation
npm run test:browser             # Real browser rendering and interaction tests
npm run build
```

Browser tests build the game, then start development and production preview servers on ports 3000 and 4173. They cover progression gates, arrival warnings, countdowns, crawls, reading mode, frozen transitions, menus, controls, multiplayer, pause/restart, debug labels, audio toggling, progression, later threats, the finale, difficulty, deathmatch, resizing, GPU cleanup, and `/test.html`. Production tests also verify the built site and offline export. Screenshots are written to the ignored `test-results/` directory.

For a manual rendering check, visit `http://localhost:3000/test.html`; it reports whether the shared Three.js scene rendered. Inspect the browser console for errors and check thrust, rotation, braking, hazards, scoring, ships, shields, and progression after gameplay changes.

## Credits and license

Based on **Koules**, created by **Jan Hubička** in 1995, with original graphics by Jan Hubička and Kamil Toman. This project retains the **GPL-2.0** license. `CONVERSION_NOTES.md` records the historical C-to-JavaScript/Pixi.js conversion; current rendering and build instructions are documented here.
