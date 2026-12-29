# Changelog

All notable changes to KoulesII are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [2026-12-23]

### Added
- Open online games. The main menu shows when people are playing, and **Play together** lists their games to join without a code. Each game is named after the pilot who started it. Private games stay off the list, and the server never gets their names. Everyone who joins picks a pilot name too, shown to the other players.
- Online co-op for up to five, each on their own device. Start a game from **Play together**, and friends can join at any time through its link or code. Browsers connect directly to each other, so no game data passes through the server. The crew shares one score and one supply of ships, and meets the original’s larger, faster crowds. The high score boards stay solo.
- Global high scores, with a top 50 for each difficulty. Posting is optional and shares only a name, score, sector, difficulty, and date; there are no accounts, cookies, or tracking, and you can remove your own scores.
- Touch controls for phones and tablets. Drag anywhere to fly: the ship faces the way you drag, at any angle, and thrusts until you let go. A second finger or the **Brake** button brakes, and a **Pause** button opens the menu, which can also restart the sector for one ship.
- Full-screen layouts for touch screens. At the start of each sector the arena takes the screen’s shape, tall when upright and wide on its side, so ships and Koules are as large as they can be. On small screens it also gives up as much as 30% of its area. Object sizes, speeds, and rules are the same, and other screens keep the 960 × 720 arena. Text and buttons are larger, and the sound controls stay reachable from the menu.

### Changed
- A new difficulty now applies to the next game instead of the next sector, so every score belongs to one difficulty.
- A simpler launch screen: the sector picker, **Launch mission**, **Settings**, and **How to play**. Steering, difficulty, and transmissions moved to **Settings**, and the browser now remembers them. Pausing now shows **Resume flight** and **Main menu** in place of the launch controls.

### Fixed
- Sound and music come back at the first tap after switching to another app on a phone.

## [2026-12-22]

### Added
- A Tempest-style start bonus: starting at a later sector pays 250 points for each sector skipped, once the starting sector is cleared.
- A gentler introduction to heavy balls. They arrive 2.5 times less often than in the original at sector 14, easing back to its rate by sector 30, because their debut made sectors abruptly harder.
- Gravity for ordinary black holes. They pull ships, balls, lunatics, and inspectors within 165 arena units, at up to 25% of a ball’s thrust in sector 7, rising to 50% from sector 21. Shielded ships are immune, and overlapping holes never pull harder than one. To balance it, at most 4 ordinary holes can be open at once, rising to 8 by the last sectors, instead of the original’s 4 more every sector.
- An animated background. The grid bends around black holes, more so around magnetic ones, and ripples when something explodes; three layers of stars drift, twinkle, and slide against the ship. It freezes on pause, and with the system's reduced-motion setting the ripples, drift, and twinkle are off.
- Sparks modeled on the original’s point effects, drawn in one batch. Deaths explode into one spark per square pixel of the object at original size (about 200 for a ball, 800 for a heavy ball, and 600 for a ship) that fly up to 450 arena units per second and last up to 4.4 seconds. Thrusting ships spray an exhaust plume, and arrivals gather a cloud of sparks onto their landing point during the two-second warning. A ball returning as a letter flashes in its letter color instead of exploding.
- Bump points from the original cooperative game: every 25 Hz tick the ship touches a ball pays 1 point.
- The original’s later threats, each announced by a new transmission:
  - Magnetic holes (sector 21) pull unshielded ships and collapse after swallowing one object.
  - Spit tethers (sector 32): a touched ball can tie itself to a ship with a spring line.
  - Inspectors (sector 71) cannot be pushed by ships and bounce them back at twice their speed.
  - Lunatics (sector 82) shove whatever they touch and chase it in, regardless of mass.
- Thief (red T), goodie (gold G), and thief-toolkit (violet S) letters from sectors 42, 52, and 62. A thief strips upgrades for −30 points, a goodie pays a random bonus and 30 points, and the toolkit lets the ship steal a heavy ball’s weight once. A thief ship’s cockpit glows violet. From sector 52, thieves knocked into a wall come back as goodies. Lunatics, inspectors, and collapsing magnetic holes can also return as letters.
- Sector 100: the Dark Applepolisher, a mass-34 apple that only moves when bumped and that holes cannot take. Knocking it into a wall pays 500 points, plays a final transmission, and shows a **Mission complete** screen with **Fly again**.
- A **Difficulty** menu setting with the original’s five settings, from Very hard (slow, light ship; less drag) to Very easy (fast, heavy ship; softer bumps). Medium remains the default; a change applies from the next sector start or restart.
- Knockout points for inspectors (20) and lunatics (10), doubled in a hole.
- Original chiptune music: a title theme, three flight themes that rotate every ten sectors, a boss theme for sector 100, and jingles for launching, clearing, and losing a sector and for completing the mission. Flight music adds drums, a lead, and a double-time drive as reinforcements arrive, the arena gets crowded or dangerous, and you reach your last ship. Pausing muffles it.
- New chip-style sound effects: bumps pitched by what you hit and louder for harder hits, wall kills, black-hole swallows, magnetic-hole collapses, ship and Applepolisher explosions, a call and a jingle for each letter, arrival warnings and landings, tethers, the shield dropping, the engine rumble, and menu clicks. Effects pan with their position in the arena and are rate-limited in a crowd.
- Seven soundtracks, picked from the header at any time, even mid-flight, and remembered between visits. Each restyles the music and every effect: **Acid pulse** (the default), **Chiptune**, **Synthwave**, **Resonance** (a drone that your collisions play in tune with), **Deep space** (dark ambient), **Industrial**, and **Lo-fi**.
- Effects follow the music in every soundtrack. Their notes come from the chord playing at that moment (or the soundtrack's home key when the music is off); harder hits take higher notes and heavier objects lower ones. Chiptune, Synthwave, Industrial, Lo-fi, and Acid pulse land letter and ship jingles on the beat (swung in Lo-fi); Acid pulse and Industrial also land wall kills and arrivals on it, and Industrial's glitches stutter in time. Collisions in all but Acid pulse sound at once. Echoes in Synthwave, Acid pulse, and Resonance repeat in time with the song.
- Separate **Sound** and **Music** switches, remembered between visits, and a `/sounds.html` page for auditioning every soundtrack's effects, songs, and jingles.
- Saved progress, as in the original’s `.koules-levels` file. The browser remembers the furthest sector reached and the last one started, and once you reach sector 2 a − / + sector picker beside **Launch mission** can start a new mission at any sector up to the furthest; you can also type the number and press Enter. Clearing a sector earns the next one even if you stop there, and completing sector 100 sets the next start back to sector 1.

### Fixed
- The Soundtrack picker no longer holds on to the keyboard. Choosing a soundtrack, closing the list, or clicking anywhere else hands the arrow keys back to the ship, and while the list is open its keys no longer steer the ship or pause the game.
- Sound and music now start in Safari. Safari can start its audio as interrupted rather than suspended, which the game didn't recognize, so clicks never turned the sound on. On phones and tablets, sound now also starts when a tap ends, which is the only point at which those browsers allow it.

### Changed
- Losing every ship now ends the game. Five ships last the whole game instead of one sector; clearing a sector returns two, up to five. The 100-point bill for a lost sector is gone, and **R** costs a ship instead of points.
- Contact with balls stops paying after 150 points a sector.
- The old square-wave beeps are gone, along with the collision click that played on every contact.
- The main menu shows every steering and difficulty choice as a row of buttons instead of a dropdown, so they match the game’s look in every browser. In Chrome and Edge, the Soundtrack list opens in the game’s style too; other browsers show their standard list.
- Sectors past 99 no longer repeat sector 99’s pacing; sector 100 is the final sector.
- The flight manual lists the sector where each threat first arrives.
- The score never drops below zero, including after a thief letter.
- Ships, balls, and black holes are 1.5× larger, matching the scale the 960 × 720 arena already applies to speed and bump strength. The arena is now as crowded relative to its objects as the original 640 × 460 field, and walls are as close.

### Removed
- Shared-keyboard multiplayer, for now; it will return in a later version. The game is single-pilot: the **Flight crew** setting, the key layouts for pilots 2–5, per-pilot ships and colors, and Shift+R are gone, and R always restarts the sector. Starting crowds, reinforcement rates, and the heavy-ball transmission (sector 14) follow the original’s single-pilot values. Sector losses and restarts cost 100 points. The thief toolkit steals only from heavy balls.

## [2026-12-21]

### Added
- Every pilot has five ships per sector, as in the original cooperative game. A wreck costs only that pilot a ship. The replacement arrives alone after a two-second warning ring in the pilot’s color while the crew plays on, and a pilot with no ships left sits out the sector.
- Ship shields, from the original: ships start a sector shielded for 4 seconds and replacements for 8. Koules ignore a shielded ship and bumps cannot move it. Firing the engine drops the shield at once, and a pulsing ring shows it.
- Losing every ship now loses the sector instead of ending the mission. The crew pays 100 points per pilot (never below zero), and a **Retry sector** screen restarts the same sector.
- Cleared sectors pay 20 points for every ship left, on top of the 100-point sector bonus.
- The HUD shows each pilot’s ships in their color.
- Direct steering, the original Koules keyboard mode, is now the default: the ship instantly faces the pressed direction (including diagonals) and thrusts while held. Opposing keys cancel, and releasing keeps the last heading.
- A **Steering** menu setting switches every pilot between direct and rotate steering, even while paused. The footer hint and flight manual describe both modes.
- Letter balls return from the original: an ordinary ball knocked into a wall comes back 25% of the time as green (A) and 25% as blue (M). It bounces just inside the wall and keeps chasing the nearest ship. Touching it grants +0.13 acceleration or +0.8 mass and 10 points, and the ball becomes ordinary again.

### Changed
- Upgrades now last for the current sector only. Every new sector, sector retry or restart, and replacement ship starts at base stats, including the original early-sector mass assistance.
- Balls chase the nearest unshielded ship, as in the original, and ignore other balls.
- Updated sector transmissions and the flight manual for direct steering, letter balls, ships, and shields.

### Removed
- Shared crew lives, extra lives every 500 points, and game over.
- Free sector restarts: **R** now costs the same 100 points per pilot as losing the sector.
- Traitor Koules: random color changes on ball-to-ball contact, bonuses carried and transferred only on destruction, and ball-versus-ball targeting.
- Reinforcement pressure that scaled with carried upgrades, including upgrade-triggered starting holes and heavy balls. Sector plans again depend only on the sector and crew size.

## [2026-12-11]

### Changed
- Reduced random bonus transformations: new ordinary Koule contacts now have a 1% chance (previously 5%), and ordinary destruction has a 20% chance (previously 50%). Both remain evenly split between blue and green, with one random transformation per Koule and bonus transfer only on destruction.

## [2026-12-09]

### Changed
- Traitors now attack players and ordinary Koules using the same distance scoring, slight opponent preference, 20% target-switch threshold, and direct pursuit as ordinary Koules. Removed their special fleeing, roaming, and wall avoidance; destruction-only bonus transfers remain intact.
- Traitors use the same full thrust while roaming, fleeing, and attacking. Blended escape and pursuit directions no longer reduce their acceleration, and balanced forces trigger a sidestep instead of stopping them.
- Traitors keep roaming when no ordinary Koules remain, with distinct headings and gradual turns instead of stopping until a player approaches. Player and wall avoidance still guide their motion, and enemy pursuit resumes as soon as a valid target appears.
- Traitors anticipate arena edges while fleeing players, steering inward and along walls instead of driving themselves out of bounds. Corners and their current outward momentum influence the escape route; collision physics and wall deaths remain unchanged.
- Ordinary Koules weigh both players and traitors by distance, with a slight preference for traitors and a 20% improvement required to switch targets. Traitors blend enemy pursuit with smooth player avoidance, anticipating approaching ships while keeping their existing thrust and momentum.
- Green and blue traitors now pursue the nearest living ordinary Koule, leaving ships and fellow traitors alone. With no ordinary enemies left, they coast without thrust. Ordinary Koules continue hunting traitors; bonuses still transfer only on destruction.
- Traitor bonuses now transfer only on destruction, to the last ship or eligible living Koule to shove the carrier. Ordinary contact leaves the carrier's color and physical attributes intact; Koules inherit the bonus only after a successful kill.
- Losing a shared life now replaces only the ships, preserving surviving Koules, their attributes and motion, black holes, and reinforcement timers. Replacement ships seek clear positions without relocating enemies; manual restart still rebuilds the sector.
- Ordinary Koules prioritize nearby traitors and steal their existing bonus on a new contact. The thief becomes the new traitor, with the carried attribute transferred intact. Former traitors can steal back a bonus while random color changes remain once-only.
- Colored Koules keep their attributes through ship contact and transfer their bonus only when destroyed. Solo awards go to the surviving pilot; co-op awards go to the last pilot to hit the Koule if that pilot is still alive. Destruction-created colored Koules inherit that credit.
- Matched original thrust response and 40 ms movement checkpoints by restoring thrust-then-drag-then-move behavior in the fractional-tick integrator. Cruising speed and velocity decay retain their Medium settings.
- Removed the 100 ms elapsed-time caps from rendering and simulation so slow frames no longer reduce game speed. Resuming a paused mission starts a fresh clock.
- Randomized ship starting positions, reserving 150 units of maneuvering space beyond each hull before walls and initial enemies. Crews use a randomly positioned, separated formation with outward headings.
- Koules and black holes now contact the ship’s rotating, beveled hull instead of an oversized circular boundary. Ship-wall contact follows the same outline.
- Returned to the earlier 960 × 720 logical arena and 4:3 display proportions, with movement and collision travel scaled to the larger field.
- Blue Koules physically carry extra mass, and green Koules use extra acceleration while pursuing ships. Collection transfers the carried bonus and restores the Koule’s original attribute.
- New Koule-to-Koule contacts have a 5% chance to change one eligible Koule, split evenly between blue and green. Ongoing contact cannot reroll, and the once-only color-change rule still applies.
- Each Koule can turn green or blue only once. Collecting its benefit does not let it change again when later destroyed.
- Removed letter badges, upgrade stats, menu legends, collection popups, and advance explanations. Green and blue balls reveal their effects through play, with their first explanation in the sector 3 crawl.
- Made reinforcement pressure respond to carried M/A upgrades: shorter grace periods and more frequent spawn rolls, capped at 4× pressure. Strong builds start with an unlocked hole and heavy ball, while opening sectors, warning durations, and population limits remain protected.
- Restored the original 640 × 460 logical arena, with matching camera, borders, and responsive proportions, so balls are larger relative to the field and walls are easier to reach.
- Restored original sector-dependent starting mass (5.33 in sector 1), kept earned upgrades separate, and calibrated collision kicks to the original coasting distance. Opening hits give balls more push and ships less recoil.
- Matched the original cooperative starting-crowd curve: solo starts with four ordinary balls, growing gradually with sector and crew size.
- Removed opening-sector holes and random heavy balls. Holes become eligible at sector 7; heavy reinforcements at sector 14 solo / 12 with a crew; starting heavies appear at sector 91.
- Restored heavy-ball mass 8 and original reinforcement grace periods, 25 Hz spawn rolls, and type-specific population limits.
- Aligned story introductions with the implemented progression; later special enemies and the final APPLE encounter remain deferred.

### Added
- Two-second reinforcement arrival rings, an arena countdown, safe cancellation of blocked arrivals, and cleanup on sector transitions.
- Regression coverage for counts, gates, timing, population limits, paused warnings, sector completion, and crew-specific briefings.

## [2026-12-08]

### Changed
- Tuned movement to Koules 1.4 Medium: 250°/second rotation, 80% velocity retained per 40 ms, and cruising speed scaled to 180 arena units/second.
- Ordinary holes are passive absorption hazards; removed their gravity-field visuals.
- Balls now pursue the nearest living ship, with the arena center as a fallback.
- Replaced elastic collision impulses and routine mass transfer with original-style mass-ratio repulsion (`GUMM = 20`).
- Converted velocity/debug values to arena units per second and integrated linear drag exactly across adaptive collision substeps.
- Simplified controls: up thrusts forward, down flips 180° once per press and thrusts, and left/right rotate. Removed strafing and separate rotation keys for every pilot.
- Replaced Pixi.js with Three.js, an orthographic camera, lit 3D meshes, animated black holes, and particle effects.
- Consolidated the inline and modular games into one implementation shared by all entry points.
- Preserved independent rotation and directional thrust for all five pilots.
- Moved physics to a fixed timestep with motion substeps for fast collisions.
- Retained per-pilot mass persistence, scoring, extra lives, and deadly hazards.
- Rebuilt the interface with crew selection, pause/resume, non-blocking result screens, and responsive canvas scaling.
- Changed five-player restart to Shift+R so R remains available for braking.
- Replaced the root index symlink with a Vite entry and generate the offline game at `dist/koules-standalone.html`.

### Added
- New opening perspective crawl and original milestone transmission scripts for sectors 1, 2, 3, 4, 7, 10, 20, and 30.
- Skipping by keyboard/button, automatic completion, opening replay, and a session-level preference to disable sector transmissions.
- Static transcripts with reduced-motion support, keyboard navigation, and animation suspension when the page loses focus.
- Frozen gameplay during transmissions, with progress and upgrades preserved on return.
- Original basic upgrade balls: blue M grants +0.8 mass; green A grants +0.13 acceleration. Each has a 25% drop chance when an ordinary ball is destroyed.
- Collecting a letter ball awards 10 points and returns it to an ordinary ball; uncollected letters do not drop further upgrades when destroyed.
- Per-pilot mass/acceleration HUD values, labeled glowing pickups, collection notifications, and an upgrade sound.
- Both upgrade types stack, persist across sector advances and manual restarts, and reset after a shared life is lost or a new mission starts.
- Node simulation regression tests and Playwright browser checks.
- Single-file offline export with Three.js and styles embedded, without CDN dependencies.
- Safe initial placement, blur-to-pause, normalized keyboard input, and GPU resource cleanup.

## [2025-07-01]

### Added
- Mass transfer system between objects
- Black hole mass accumulation when objects collide with them
- Debug mode with '?' key toggle for displaying game statistics
- Mass and velocity display in debug mode
- Black hole mass display in debug mode
- Scoring system with points for destroying balls and completing levels
- Extra life system (awarded at 500 points)
- Level completion bonus (100 points per level)
- Different point values for large vs small balls
- Mixed ball sizes (large and small) for varied gameplay
- Mass persistence across levels for rockets

### Changed
- Removed velocity cap for faster gameplay ("mama im going fast")
- Improved extra life notification system
- Enhanced mass transfer logic with better debugging
- Thrust force scaling to maintain constant acceleration regardless of mass
- Mass transfer now occurs before velocity changes for more accurate physics
- Debug stats are now hidden by default
- Larger playing canvas for better gameplay experience
- Better spawn positioning to reduce cheap deaths near black holes

### Fixed
- Mass transfer timing issues
- Cleaner mass transfer logic implementation

## [2025-06-27]

### Added
- GitHub Pages deployment support
- Symlink configuration for web hosting
- Centered div styling improvements

### Changed
- Project renamed from "koulespixi" to "koulesII"

## [2025-06-18 to 2025-06-20]

### Added
- Initial game implementation
- Player death on wall collision
- Universal wall collision death (all objects die when hitting walls)
- Black hole gravity system
- Black hole collision death for players
- Basic game physics and rendering
- Multi-player support
- Core game mechanics

### Features Implemented
- Acceleration-based rocket controls
- Deadly environment (walls kill everything)
- Gravitational black holes
- Ball physics and collision detection
- Multi-player input system (up to 5 players)
- Pixi.js rendering engine integration
- Web Audio API sound system
- Menu system
- Level progression

### Technical Achievements
- Modern JavaScript ES6+ implementation
- Hardware-accelerated 2D graphics
- Real-time physics simulation
- Cross-platform browser compatibility
- Responsive design scaling

---

## Release History Summary

- **2025-06-18 to 2025-06-20**: Initial release with core gameplay mechanics
- **2025-06-27**: Project rebranding and deployment setup  
- **2025-07-01**: Major gameplay enhancements with mass system, scoring, and improved physics

## Development Notes

The game has evolved from a basic physics implementation to a sophisticated system featuring:
- Dynamic mass transfer between objects
- Realistic gravitational physics
- Advanced scoring and progression systems
- Enhanced debugging capabilities
- Improved player experience through better spawn mechanics and notifications

Each update has focused on making the game more challenging and physically accurate while maintaining the fast-paced, precision-based gameplay that defines the Koules experience.
