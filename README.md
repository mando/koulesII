# KoulesII — Three.js Edition

A top-down physics space game inspired by Jan Hubička’s original Koules (1995), rewritten with Three.js. Pilot a small rocket, push pursuing balls into black holes, and survive an arena whose walls destroy everything they touch. Clear a hundred sectors to reach the Dark Applepolisher.

The arena uses an orthographic camera, lit 3D ships and faceted balls, animated accretion rings, and a starfield. Sparks follow the original’s point effects: explosions that spray across the arena, exhaust plumes behind thrusting ships, and clouds that gather onto each arrival. Gameplay stays on a two-dimensional plane.

## Run locally

Use Node.js 22+ and npm:

```sh
npm ci
npm run dev
```

Open `http://localhost:3000`. Skip or read the opening transmission, then select **Launch mission**. **How to play** in the menu covers the controls and rules. A browser with WebGL 2 and hardware acceleration is required.

```sh
npm run build       # Production site and a single-file offline game in dist/
npm run preview     # Preview the production site
npm run serve       # Preview on port 3000
```

For offline play, run `npm run build` and open **`dist/koules-standalone.html`** directly in your browser. Three.js, the game, and styles are embedded; no CDN or network connection is required. `npm run build:standalone` rebuilds just that file. The root `koules-standalone.html` is a development entry served by Vite.

## Controls

**Settings**, in the main and pause menus, has two flight options, which the browser remembers:

- **Steering** can be changed while paused.
- **Difficulty**: the original’s five settings, described under [Difficulty](#difficulty). A change applies to your next game.

Once you have reached sector 2, a sector picker appears beside **Launch mission**: step with **−** and **+**, or type a number and press **Enter** to launch. As with the original’s LEVEL menu item, a new mission can start at any sector up to the furthest one reached. The picker defaults to the last sector you started, or the next one if you cleared it. The browser saves both numbers in this site’s local storage, so clearing site data resets them. Completing sector 100 sets the next start back to sector 1 and keeps the furthest sector.

Steering has two modes:

- **Direct** (default, the original’s keyboard mode): the ship instantly faces the direction you press and thrusts while you hold. Press two keys for one of the four diagonals. Opposing keys cancel, and releasing every key keeps the last heading.
- **Rotate** (the original’s rotation-keyboard option): **Up** thrusts forward, **Left/right** rotate without thrust, and **Down** flips the ship 180° once per press and thrusts along its new heading while held.

Either way, strong drag quickly settles the ship when you release thrust, and the brake remains available as an extra assist.

| Up | Left | Down | Right | Brake |
| --- | --- | --- | --- | --- |
| ↑ | ← | ↓ | → | Space |

On a phone or tablet, **drag anywhere** to fly. The stick appears under your thumb, and the ship faces the way you drag, at any angle, and thrusts until you let go. While steering, put a second finger anywhere or hold **Brake** to brake. **Pause** opens the menu, where **Restart** does the same as **R**. The steering setting is hidden there, since dragging works the same in both modes.

- **Esc** pauses or resumes. Losing window focus also pauses the game and releases held keys.
- **R** gives up and restarts the current sector. When you fly with others, use **Restart** in the pause menu instead. It costs one ship, so it is unavailable on your last one; upgrades reset.
- **?** toggles mass and speed labels, including black-hole mass. Speed is shown in arena units per second.
- **Soundtrack** in the header switches the music and every effect between seven styles at any time, even mid-flight. **Sound on / off** and **Music on / off** switch the effects and the music separately. The browser remembers all three. See [Sound and music](#sound-and-music).

## Gameplay

Clear all balls, lunatics, and inspectors to advance. Every ball chases your ship, falling back toward the center while it is shielded or gone. Walls destroy balls and ships. Ordinary black holes absorb anything that touches them and pull ships and enemies within 165 arena units, a change from the original. The pull rises evenly from the edge to the center, where it is 25% of a ball’s thrust at sector 7 and 50% from sector 21. Overlapping holes never pull harder than one, a shielded ship is immune, and at most 4 holes (8 by the last sectors) can be open at once. Later sectors add the original’s other threats; see [Later threats](#later-threats).

### Playing together

**Play together** on the main menu is for co-op games of up to five pilots, each on their own device. See [Online games](#online-games) for how to start and join one. A new game starts at the sector the picker shows.

- The crew shares one score and one supply of ships: five for each pilot to start, and two for each pilot back when a sector is cleared, up to where it started. A wrecked pilot flies again after the usual warning ring as long as there is a ship nobody else is flying. The game ends when no ship is left.
- Balls chase the nearest unshielded ship. Letters upgrade only the ship that touches them, and crewmates bounce off each other for no points.
- Sectors start with more balls, and small balls, heavy balls, and lunatics arrive faster, at the original’s rates for a crew. New threats still debut in the same sectors as in a solo game, so heavy balls come two sectors later than the original’s crews met them.
- Restarting a sector costs one ship and must leave one for each pilot.
- Crew games do not go on the high score boards, which rank solo games.

### Online games

Choose **Play together**, type your pilot name, then choose **New open game** or **New private game**. The game is called after you, as in “Ada’s game”, and the browser remembers the name. Joining asks for a pilot name too, and everyone in the game sees who is flying. Anyone can find and join an open game: the main menu says when people are playing, and **Play together** lists their games. A private game is never listed and needs its link or code. Either way, you start flying at once, and others can join at any time with the link or the six-letter code, on a computer, phone, or tablet. The code stays beside the score (select it to copy the link), and the pause menu shows both.

- A friend who joins lands through a warning ring, even mid-sector, and brings five ships for everyone to share, up to five for each pilot. The current sector stays as it is; the next one sends a crowd for the new crew. Someone who joins after a game over flies in the next game.
- Anyone can pause, resume, start the next sector, or fly again. While you are alone, looking away pauses the game, so you can send the link.
- If a guest leaves, the others play on, and the guest can join again. If the host leaves, the game ends. A game also waits while the host's browser is in the background.
- The host picks the starting sector and difficulty. The arena takes the shape of the host's screen, as in a solo game, and everyone sees the same one. Transmissions are off.

The players' browsers connect directly to each other over WebRTC, and the host's browser runs the game. The server only introduces them: it passes along each side's connection details, which include network addresses, and forgets them once delivered. No game data goes through it, and it keeps no record of rooms. For an open game it also lists the host's pilot name, the code, number of pilots, sector, and difficulty while the host is there. Solo games are not reported to anyone. Guests' names, and the name of a private game, go only between the players. Direct connections let everyone in a game see each other's IP address, and the menu says so before anyone starts or joins. Some networks do not allow direct connections. There is no relay to fall back on, so the game says when it could not connect.

### Letter balls

As in the original, an ordinary ball knocked into a wall survives half the time as a letter ball: **25% green (A)** and **25% blue (M)**. It bounces back just inside the wall, keeps its speed, and still chases your ship. A heavy ball returns as a small letter ball, and so can a lunatic, an inspector, or a magnetic hole that collapses. Touch one with your ship to collect it:

- **Green (A)**: +0.13 acceleration, for a faster ship. 10 points.
- **Blue (M)**: +0.8 mass, for harder shoves and less recoil. 10 points.
- **Red (T, thief)**, from sector 42: resets the ship to base mass and 0.13 below base acceleration, and costs **30 points**.
- **Gold (G, goodie)**, from sector 52 once reinforcements start: 0–4 A bonuses and 0–9 M bonuses at random, and **30 points**. From sector 52, a red thief knocked into a wall also comes back gold.
- **Violet (S, thief toolkit)**, from sector 62: **30 points**, and the cockpit glows violet until the ship steals once. Touching a heavy ball takes its extra 5 mass, leaving it as light as a small ball.

The later letters share the last quarter of returns, which grows more generous with the sector, as in the original. The score never drops below zero. The collected ball becomes ordinary again; it still has to be cleared and can return as another letter the next time it hits a wall. Letter balls count toward the balls left. A letter ball destroyed before collection is gone for good, and black holes swallow balls without returning letters. Upgrades stack for the rest of the sector. Each new sector, sector restart, and replacement ship starts at base stats.

| Action | Small ball | Heavy ball or lunatic | Inspector |
| --- | --- | --- | --- |
| Absorbed by a black hole | 10 points | 20 points | 40 points |
| Destroyed at a wall | 5 points | 10 points | 20 points |
| Ship in contact, per 25 Hz tick | 1 point | 1 point | 1 point |

Knocking the Dark Applepolisher into a wall pays **500 points**. Magnetic holes pay nothing themselves; whatever they swallow pays as if it fell into a hole.

As in the original cooperative game, every tick your ship touches a ball pays a point: a quick bump earns one, and holding a push keeps earning them, up to **150 points** a sector. Black holes pay nothing for contact.

### Ships and shields

You start each game with **five ships**, and unlike the original they have to last:

- While any ships remain, a wreck's replacement arrives after a **two-second** warning ring. Meanwhile the sector, its surviving Koules, and its reinforcement timers carry on.
- Clearing a sector returns **two ships**, up to five.
- When no ship is flying or arriving, the **game is over** and your score is final. **Fly again** (or Enter) starts a new game at the sector you were lost in.
- Ships start each sector shielded for **4 seconds**, and replacements for **8 seconds**. A ring marks the shield. Koules ignore a shielded ship, and bumps cannot move it. Firing the engine drops the shield at once; turning and braking do not. Walls and black holes still destroy shielded ships.

Each cleared sector awards **100 bonus points**, plus **20 points for every ship left**, counting a ship still in its arrival ring. A new game starts the score at zero.

As in Tempest, starting at a later sector pays a **start bonus** of **250 points for each sector skipped**, once you clear the sector you started at. It is a little less than those sectors usually earn, so skipping ahead saves time without beating a full run. The menu shows the bonus for the chosen sector.

Movement is tuned to Koules 1.4’s Medium settings, converted from its 25 Hz simulation to smooth 120 Hz physics. Other difficulties change the figures below; see [Difficulty](#difficulty).

- Rotation (rotate steering): **250° per second**. Direct steering changes heading instantly, as the original keyboard mode did.
- Passive drag: retains **80% of velocity every 40 ms**; speed halves in about **0.124 seconds**.
- Arena scale: the **960 × 720** logical arena is the original’s 640-wide field scaled **1.5×**. Object sizes scale with it (ship radius 21, small ball 12, heavy ball 24, black and magnetic holes 18, inspector 21, lunatic 7.5, and Applepolisher 48, from the original 14, 8, 16, 12, 14, 5, and 32), so Koules crowd each other and the walls are as close as in the original.
- On touch screens, each sector starts with an arena shaped to fill the screen, with about the same area, or as little as 70% of it on small phones. Object sizes and speeds do not change. Turning the device mid-flight keeps the current arena until the next sector start or restart.
- Base sustained thrust: approaches **180 arena units per second**, scaled from the original. There is no hard cap; collision bursts can travel faster.
- Thrust response: matches the original’s thrust-then-drag-then-move ordering, including its first movement from rest. Fractional ticks preserve that response with smooth rendering and collision detection.
- Impacts: strong mass-ratio repulsion based on the original `GUMM = 20`, including bumps between stationary overlapping objects. Bump strength is calibrated to the original coasting distance under drag. Routine mass transfer is disabled.
- Starting mass: the original sector assistance gives a first-sector ship **5.33 mass** instead of the unassisted base **4**, making opening shoves stronger with less recoil. The bonus varies through sector 25 and ends at sector 26.

Black holes still accumulate absorbed mass for debug statistics. Mass affects collision response without reducing thrust acceleration. The Down-to-flip action and optional brake are additions to the original controls.

Ship starts are randomized on each sector, restart, or replacement ship. New sectors reserve at least 150 arena units of clear space beyond the hull before walls or starting enemies, with the ship facing the arena center. Replacement ships find clear positions among the surviving enemies and arrival rings, using a smaller buffer if the crowd requires it, and face the longest clear route when they land. Starting objects do not overlap. Multiplayer and touch controls are not implemented.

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

## Sector progression

The roster follows the original cooperative pacing. Collected upgrades never change it:

| Sector | Progression |
| --- | --- |
| 1 | Four ordinary balls; no holes, heavy balls, or reinforcements. Letter balls are available. |
| 2 onward | Delayed ordinary-ball reinforcements become eligible, subject to density limits. |
| 7 onward | Black holes, which pull anything nearby, can arrive after the reinforcement grace period. |
| 14 onward | Heavy-ball reinforcements become eligible. They have mass 8 versus an ordinary ball’s 3. They start 2.5 times rarer than in the original and reach its rate by sector 30. |
| 21 onward | Magnetic holes can arrive. |
| 32 onward | Balls can spit tethers at ships. |
| 42 / 52 / 62 onward | Thief (T), goodie (G), and thief-toolkit (S) letters can appear. |
| 71 onward | An inspector can arrive. |
| 82 onward | Lunatics can arrive. |
| 91 onward | Starting formations include a heavy ball. |
| 100 | The Dark Applepolisher, the final sector. |

Starting crowds grow roughly with the square root of the sector: 4 balls in sector 1, 7 in sector 10, 11 in sector 50, and 13 in sector 99. Sector 100 starts with the Applepolisher and nine balls, with the ship a third of the arena away. Counts follow the original standard-arena formula; the browser scales that arena to fit the display.

The base reinforcement grace period shrinks from **24 seconds in sector 2**, to **8 seconds in sector 10**, to **4.8 seconds in sector 50**. Afterward, spawn rolls use the original 25 Hz cadence and type-specific population limits.

Fast clears advance immediately; there is no mandatory wait for additional waves.

The arena footer shows the countdown and when reinforcements are active. Pulsing rings mark arrivals **two seconds in advance**, while a cloud of sparks gathers onto each arrival point. An occupied arrival point cancels that spawn instead of materializing a hazard on top of a ship. Pending balls, lunatics, and inspectors count toward clearing the sector; pending holes do not. Pausing and story transmissions freeze timers, while a sector restart resets them.

Sector 100 is the last: destroying the Applepolisher completes the mission, and **Fly again** starts a new one from sector 1.

## Sound and music

All audio is synthesized in the browser: oscillators, FM, filters, noise, and generated reverb. There are no sample files. The original Koules played seven sampled effects and no music; this edition composes its own.

Pick a **Soundtrack** from the header. Each one restyles the music and every effect:

| Soundtrack | Music | Effects |
| --- | --- | --- |
| **Chiptune** | 8-bit pulse leads, arpeggios, and a triangle bass | Punchy arcade blips and crunches; letter and ship jingles land on the beat |
| **Synthwave** | Lush pads, octave bass, gated snares, and a saw lead | Analog zaps, laser sweeps, and resonant swooshes; letter and ship jingles land on the beat, and echoes repeat in time |
| **Acid pulse** (default) | Minimal four-on-the-floor electro with a squelching bassline | Clicks and blips; bumps, wall kills, letters, theft, and arrivals land on the beat, and echoes repeat in time |
| **Resonance** | A slow drone and pad | Your collisions play the melody: bumps strike notes from the current chord's scale, low on the left and high on the right; holes ring gongs; letters chime; echoes repeat in time |
| **Deep space** | Dark ambient pads, a sub drone, and a heartbeat | Heavy thuds, booms, and long tails, free of the beat |
| **Industrial** | Distorted drums, metal clanks, and a grinding bass, bit-crushed | Clanks, glitch stutters in time with the music, and crunchy blasts; wall kills, arrivals, and letter and ship jingles land on the beat |
| **Lo-fi** | Swung, dusty beats, electric piano, and a soft flute lead, on wobbly tape | Muted wood blocks, soft chords, and muffled thumps; letter and ship chords land on the swung beat |

Every soundtrack works the same way:

- **Effects** follow the action. Ship bumps depend on what you hit and are louder for harder hits, and Koules knocking together sound quieter. Wall kills, black-hole swallows, magnetic-hole collapses, and explosions each have their own sound. Each letter sounds different when it returns from a wall and when it is collected. Arrival rings warn as they appear and sound again when they land, and the engine sounds while you thrust. Effects pan with their position in the arena, and each one is rate-limited so a crowded sector never turns into noise.
- **Effects play in the music's key.** Each note comes from the chord the music is playing, so the same bump sounds different as the chords change; harder hits take higher notes and heavier objects lower ones. Only the shield dropping and menu clicks keep a fixed pitch, and two sounds clash on purpose: Chiptune's black-hole warning and Resonance's lost-ship gong. With the music off, effects use the soundtrack's home key. Sounds that land on the beat wait at most about a sixteenth note, and outside Acid pulse, ship bumps and other collisions sound at once.
- **Music** has a title theme for the menus and transmissions. Three flight themes rotate every ten sectors (1–10, 11–20, 21–30, then again), and sector 100 has its own boss theme.
- **Flight music builds with the danger.** Layers join once reinforcements start arriving; when the crowd reaches eight; when a lunatic, inspector, magnetic hole, or tether is in play; or when only two Koules remain. Your last ship brings the most intense layer. Changes land on bar lines, and the music calms down one layer at a time.
- **Jingles** mark launching a sector, clearing it, losing the game, and completing the mission. Pausing muffles the music.

To audition everything by ear, visit `http://localhost:3000/sounds.html`. It plays every soundtrack's effect variants, each song at each intensity, and the jingles through the game's own mixer.

## High scores

After a game over or a completed mission you can type a name of up to 12 characters and post your score. **High scores** in the menu shows the top 50 for each difficulty, and a whole game is flown on one difficulty so its scores compare.

The boards are built to know as little as possible:

- Nothing is requested until you open a board, and nothing is sent until you press **Post high score**.
- An entry is a name, score, sector, difficulty, and date. There are no accounts, cookies, player IDs, or analytics, and the service neither reads nor logs addresses.
- A score that misses the top 50 is not stored. **Remove** beside your own scores deletes them; it works in the browser that posted them, which keeps the removal code in local storage.

Scores are taken on trust, so the boards are for fun. The offline export has none.

To run the service in development, use `npm run scores` beside `npm run dev`. It needs Node.js 22.13 or later, listens on `127.0.0.1:8787`, and saves to `.data/scores.db`; `KOULESII_SCORES_PORT` and `KOULESII_SCORES_DB` change those. In production, a web server must pass `/api/` to it. The same service introduces online players and helps their browsers find their public addresses (STUN) on UDP port 3478, or `KOULESII_STUN_PORT`; that port must be reachable from the internet, and requests to it are not logged. Without it, only players on the same network can connect. To moderate, run `npm run scores:admin -- list` or `npm run scores:admin -- remove <id>` with the same `KOULESII_SCORES_DB`.

## Story transmissions

A new perspective crawl opens the game over the Three.js starfield. Its original script revisits the Dark Applepolisher and Earth’s deeply underfunded pilots. Shorter flight-control transmissions appear before sectors **1, 3, 7, 10, 14, 20, 21, 30, 32, 41, 51, 61, 71, 81, 91, and 100**, introducing each new threat and letter just before it appears. Several retell the original’s own briefings: SUBWAY’s thieves, the lost+found method, the escaped lunatics, and the Mighty Mega Super Ultra HEAVY Dark Applepolisher. A final transmission follows the Applepolisher’s destruction.

- **Enter, Space, or Esc** skips a transmission; the on-screen button works with a mouse or touch.
- Crawls finish automatically. Gameplay, scoring, and input remain frozen until the transmission ends.
- **Read without motion** displays a static, scrollable transcript. Reduced-motion preferences select this view automatically; use its continue button or a skip key when ready.
- **Replay opening transmission** is in **Settings**, including while a mission is paused. Replaying preserves that mission’s progress.
- Uncheck **Show sector transmissions** in **Settings** to launch directly. The browser remembers the choice, and the opening remains available to replay.

Returning from a background tab resumes the crawl; it does not run past while the page is hidden. Losing a ship, flying again after a game over, or manually restarting does not replay its briefing. All text and visual effects are bundled into the offline export, with no font or asset downloads.

## Architecture

```text
index.html                      Main Vite entry
koules-standalone.html           Alternate development entry
src/main.js                     Application, HUD, and lifecycle
src/game/GameEngine.js           Rendering-independent physics and rules
src/game/world.js                Arena size and its scale from the original
src/game/collisions.js           Shared ship outline and hull contact geometry
src/game/progression.js          Original sector plans, letter odds, and reinforcement rules
src/game/progress.js             Saved furthest and last sectors
src/game/scoreEntry.js           High score rules shared by the game and the service
src/rendering/ThreeRenderer.js   Three.js scene, meshes, effects, and disposal
src/rendering/ParticleField.js   Spark buffer for explosions, exhaust, and arrival clouds
src/rendering/smoke.js           Browser smoke-page diagnostics
src/input/InputManager.js       Keyboard controls and input cleanup
src/input/TouchControls.js       Floating thumbstick and brake for touch screens
src/audio/AudioManager.js       Mixer, effect rate limits, engine sound, and soundtrack switching
src/audio/synth.js              Oscillator, pulse, FM, and noise voices
src/audio/fx.js                 Reverb, echo, chorus, tape wow, drive, and bit-crush chains
src/audio/music.js              Song format: chords, patterns, melodies, and shared jingles
src/audio/MusicPlayer.js        Look-ahead music sequencer with intensity layers
src/audio/styles/               The seven soundtracks: instruments, songs, and effect recipes
src/audio/cue.js                Which song plays, and how intensely
src/audio/soundboard.js         The /sounds.html audition page
src/ui/settings.js              Remembered sound, soundtrack, steering, difficulty, and story choices
src/ui/MenuSystem.js            Menu visibility and focus
src/ui/ScoreBoard.js            Posting, viewing, and removing high scores
src/ui/scoreApi.js              Requests to the high score service
src/ui/StorySystem.js           Narrative playback, skipping, and reading mode
src/ui/storyContent.js          Opening and milestone transmission scripts
src/ui/layout.js                Shared interface markup
src/style.css                   Responsive interface styles
scripts/build-standalone.mjs    Single-file offline export
server/                         High score service, its SQLite storage, and moderation
tests/                          Simulation and browser regression tests
```

Every entry point runs the same game. The simulation uses a fixed 120 Hz timestep, fractional original movement ticks with exact velocity decay, and adaptive motion increments for fast collisions; rendering runs at the browser’s refresh rate. Logical arena dimensions are 960 × 720, with a 4:3 canvas that scales to fit the viewport. Resizing does not move objects or reset progress. Removed meshes, materials, and label textures release their GPU resources. Sparks live in one preallocated buffer drawn in a single batch; when it is full, new sparks replace the oldest, as in the original.

Slow frames advance the full elapsed simulation time, preserving movement and turn rates. Paused time is excluded when a mission resumes.

## Validation

```sh
npm test                         # Node's built-in simulation tests
npx playwright install chromium webkit  # One-time browser installation
npm run test:browser             # Real browser rendering and interaction tests
npm run build
```

Browser tests build the game, then start development and production preview servers on ports 3000 and 4173. They run in Chromium; the audio checks also run in WebKit, Safari's engine. They cover progression gates, arrival warnings, countdowns, crawls, reading mode, frozen transitions, menus, saved progress, controls, pause/restart, debug labels, sound and music switches, the soundtrack picker, offline renders of every soundtrack's sounds and levels, game events sounding in every soundtrack, effects following the music's key, beat, and tempo, sound starting in Safari, the sound-check page, progression, later threats, the finale, difficulty, resizing, GPU cleanup, and `/test.html`. Production tests also verify the built site and offline export. Screenshots are written to the ignored `test-results/` directory.

For a manual rendering check, visit `http://localhost:3000/test.html`; it reports whether the shared Three.js scene rendered. For a listening check, visit `http://localhost:3000/sounds.html`. Inspect the browser console for errors and check thrust, rotation, braking, hazards, scoring, ships, shields, and progression after gameplay changes.

## Credits and license

Based on **Koules**, created by **Jan Hubička** in 1995, with original graphics by Jan Hubička and Kamil Toman. This project retains the **GPL-2.0** license. `CONVERSION_NOTES.md` records the historical C-to-JavaScript/Pixi.js conversion; current rendering and build instructions are documented here.
