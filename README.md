# KoulesII — Three.js Edition

A top-down physics space game inspired by Jan Hubička’s original Koules (1995), rewritten with Three.js. Pilot a small rocket, push pursuing balls into black holes, and survive an arena whose walls destroy everything they touch. Play solo or share a keyboard with up to five pilots.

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

Choose **Steering** in the main menu; the setting applies to every pilot and can be changed while paused.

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
- **R** gives up and restarts the current sector. It costs the same as losing the sector (100 points per pilot) and restores every pilot’s five ships; upgrades reset. With five pilots, use **Shift+R**, leaving R available as pilot 5’s brake.
- **?** toggles mass and speed labels, including black-hole mass. Speed is shown in arena units per second.
- **Sound on / off** toggles procedural Web Audio effects.

## Gameplay

Clear all balls to advance. Every ball chases the nearest unshielded ship, falling back toward the center if none remain. Walls destroy balls and ships. Ordinary black holes are passive hazards: they absorb anything that touches them without attracting nearby objects.

### Letter balls

As in the original, an ordinary ball knocked into a wall survives half the time as a letter ball: **25% green (A)** and **25% blue (M)**. It bounces back just inside the wall, keeps its speed, and still chases the nearest ship. A heavy ball returns as a small letter ball. Touch one with any ship to collect it:

- **Green (A)**: +0.13 acceleration, for a faster ship.
- **Blue (M)**: +0.8 mass, for harder shoves and less recoil.

Each pickup is worth **10 points**. The collected ball becomes ordinary again; it still has to be cleared and can return as another letter the next time it hits a wall. Letter balls count toward the balls left. A letter ball destroyed before collection is gone for good, and black holes swallow balls without returning letters. Upgrades stack for the rest of the sector. Each new sector, sector restart, and replacement life starts every ship at base stats.

| Action | Small ball | Large ball |
| --- | --- | --- |
| Absorbed by a black hole | 10 points | 20 points |
| Destroyed at a wall | 5 points | 10 points |
| Letter ball collected | 10 points | — |
| Ship in contact, per 25 Hz tick | 1 point | 1 point |

As in the original cooperative game, every tick a ship touches a ball or another ship pays a point: a quick bump earns one, and holding a push keeps earning them. Black holes pay nothing for contact.

### Ships and shields

As in the original cooperative game, every pilot gets **five ships per sector**, and there is no game over:

- A wrecked ship costs only that pilot a ship. While any ships remain, the replacement arrives after a **two-second** warning ring in the pilot’s color. Meanwhile the rest of the crew plays on, and the sector, its surviving Koules, and its reinforcement timers carry on.
- A pilot with no ships left sits out the rest of the sector.
- When nobody is flying or arriving, the sector is lost. The crew pays **100 points per pilot** (never going below zero) and retries the same sector from **Retry sector**. Enter retries straight away.
- Ships start each sector shielded for **4 seconds**, and replacements for **8 seconds**. A ring marks the shield. Koules ignore a shielded ship, and bumps cannot move it. Firing the engine drops the shield at once; turning and braking do not. Walls and black holes still destroy shielded ships.

Each cleared sector awards **100 bonus points**, plus **20 points for every ship left** across the crew, counting ships still in their arrival rings. A crew shares one score. Every sector, retry, and restart gives each pilot five fresh ships. A new mission resets all progress.

Movement is tuned to Koules 1.4’s Medium settings, converted from its 25 Hz simulation to smooth 120 Hz physics:

- Rotation (rotate steering): **250° per second**. Direct steering changes heading instantly, as the original keyboard mode did.
- Passive drag: retains **80% of velocity every 40 ms**; speed halves in about **0.124 seconds**.
- Arena scale: the **960 × 720** logical arena is the original’s 640-wide field scaled **1.5×**. Object sizes scale with it (ship radius 21, small ball 12, heavy ball 24, black hole 18, from the original 14, 8, 16, and 12), so Koules crowd each other and the walls are as close as in the original.
- Base sustained thrust: approaches **180 arena units per second**, scaled from the original. There is no hard cap; collision bursts can travel faster.
- Thrust response: matches the original’s thrust-then-drag-then-move ordering, including its first movement from rest. Fractional ticks preserve that response with smooth rendering and collision detection.
- Impacts: strong mass-ratio repulsion based on the original `GUMM = 20`, including bumps between stationary overlapping objects. Bump strength is calibrated to the original coasting distance under drag. Routine mass transfer is disabled.
- Starting mass: the original sector assistance gives a first-sector ship **5.33 mass** instead of the unassisted base **4**, making opening shoves stronger with less recoil. The bonus varies through sector 25 and ends at sector 26.

Black holes still accumulate absorbed mass for debug statistics. Mass affects collision response without reducing thrust acceleration. The Down-to-flip action and optional brake are additions to the original controls.

Ship starts are randomized on each sector, retry, restart, or replacement ship. New sectors reserve at least 150 arena units of clear space beyond each hull before walls or starting enemies. Multiplayer crews start in a randomly positioned formation, with ships spaced apart and pointing outward. Replacement ships find clear positions among the surviving enemies and arrival rings, using a smaller buffer if the crowd requires it, and face the longest clear route when they land. Starting objects do not overlap. Special magnetic holes (`EHOLE`), springs, thieves/finders/stealing chips, inspectors, lunatics, deathmatch, network multiplayer, and touch controls are not implemented.

## Sector progression

The roster follows the original cooperative pacing. Collected upgrades never change it:

| Sector | Progression |
| --- | --- |
| 1 | Four ordinary balls in solo play; no holes, heavy balls, or reinforcements. Letter balls are available. |
| 2 onward | Delayed ordinary-ball reinforcements become eligible, subject to density limits. |
| 7 onward | Passive holes can arrive after the reinforcement grace period. |
| 14 solo / 12 with a crew | Heavy-ball reinforcements become eligible. They have mass 8 versus an ordinary ball’s 3. |
| 91 onward | Starting formations include a heavy ball for every crew. |

Starting crowds grow roughly with the square root of the sector and scale with crew size, capped at 30 starting objects including ships. Solo examples: 4 balls in sector 1, 7 in sector 10, 11 in sector 50, and 13 in sector 99. Counts follow the original standard-arena formula; the browser scales that arena to fit the display.

The base reinforcement grace period shrinks from **24 seconds in sector 2**, to **8 seconds in sector 10**, to **4.8 seconds in sector 50**. Afterward, spawn rolls use the original 25 Hz cadence and type-specific population limits.

Fast clears advance immediately; there is no mandatory wait for additional waves.

The arena footer shows the countdown and when reinforcements are active. Pulsing rings mark arrivals **two seconds in advance**, while a cloud of sparks gathers onto each arrival point. An occupied arrival point cancels that spawn instead of materializing a hazard on top of a ship. Pending enemy balls count toward clearing the sector; pending holes do not. Pausing and story transmissions freeze timers, while a sector restart resets them.

Only implemented enemy types are scheduled. The original’s later special-enemy stages and final APPLE encounter remain unimplemented; sectors 100 onward currently retain sector 99’s bounded pacing instead of providing the original finale.

## Story transmissions

A new perspective crawl opens the game over the Three.js starfield. Its original script revisits the Dark Applepolisher and Earth’s deeply underfunded pilots. Shorter flight-control transmissions appear before sectors **1, 3, 7, 10, 20, 30, and 91**, plus **14 solo / 12 with a crew**, discussing controls, strange encounters, delayed holes, heavy reinforcements, and survival. They introduce only mechanics already implemented in this edition.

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
src/game/progression.js          Original sector gates, counts, and reinforcement rules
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

Browser tests build the game, then start development and production preview servers on ports 3000 and 4173. They cover progression gates, arrival warnings, countdowns, crawls, reading mode, frozen transitions, menus, controls, multiplayer, pause/restart, debug labels, audio toggling, progression, resizing, GPU cleanup, and `/test.html`. Production tests also verify the built site and offline export. Screenshots are written to the ignored `test-results/` directory.

For a manual rendering check, visit `http://localhost:3000/test.html`; it reports whether the shared Three.js scene rendered. Inspect the browser console for errors and check thrust, rotation, braking, hazards, scoring, ships, shields, and progression after gameplay changes.

## Credits and license

Based on **Koules**, created by **Jan Hubička** in 1995, with original graphics by Jan Hubička and Kamil Toman. This project retains the **GPL-2.0** license. `CONVERSION_NOTES.md` records the historical C-to-JavaScript/Pixi.js conversion; current rendering and build instructions are documented here.
