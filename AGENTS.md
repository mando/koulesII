# Repository Guidelines

## Project Structure & Module Organization

KoulesII is a browser game built with JavaScript, Three.js, and Vite. `index.html` loads `src/main.js`:

- `src/game/GameEngine.js`: physics, collisions, scoring, and level progression.
- `src/rendering/ThreeRenderer.js`: scene, meshes, particles, and GPU cleanup.
- `src/input/InputManager.js`: multiplayer keyboard controls.
- `src/audio/AudioManager.js`: procedural Web Audio effects.
- `src/ui/`: menus, story crawls, and interface markup; `src/style.css` provides styling.

Graphics and sounds are procedural. All HTML entries share one implementation. `test.html` reports rendering diagnostics. `scripts/build-standalone.mjs` generates the offline game. Production output goes into `dist/`.

## Build, Test, and Development Commands

- `npm ci`: install locked dependencies; use Node.js 22+.
- `npm run dev`: start Vite at `http://localhost:3000` and open the browser.
- `npm run build`: generate the production site and offline HTML in `dist/`.
- `npm test`: run simulation regressions with Node’s test runner.
- `npm run test:browser`: build and run Playwright checks; install Chromium first with `npx playwright install chromium`.
- `npm run preview`: serve the production build locally.
- `npm run serve`: preview the production build on port 3000.

Run the build before submitting JavaScript or configuration changes. Keep generated output and `node_modules/` out of contributions.

## Coding Style & Naming Conventions

Use ES module imports with explicit `.js` extensions for local modules. Name classes and their files in PascalCase (`AudioManager.js`), methods and variables in camelCase, and game constants in UPPER_SNAKE_CASE.

Use two-space indentation, double quotes, and semicolons. No linter or formatter is configured; avoid unrelated formatting changes.

## Testing Guidelines

Simulation tests live in `tests/*.test.js`; Playwright tests live in `tests/browser/*.spec.js`. Cover physics and state transitions when changing rules. No coverage threshold is enforced. Check movement, rotation, braking, wall and black-hole collisions, scoring, level progression, pause/restart, multiplayer input, audio, and resizing as relevant. Inspect the browser console for errors.

Visit `/test.html` for shared-renderer diagnostics. Browser tests also verify the production site, offline export, and GPU cleanup. Keep test artifacts in ignored directories.

## Commit & Pull Request Guidelines

Use `jj` for all version control operations. History uses short, descriptive summaries without enforced prefixes, such as “persist rocket mass across levels.” Prefer focused changes and clear action-oriented messages: `jj commit -m "Fix rocket mass persistence"`.

PR descriptions should explain the behavior change, link related issues, and record build results and manual checks. Include screenshots or clips for visible changes. Update `README.md` or `CHANGELOG.md` when controls or gameplay change. Scope GitHub searches to `gradient-works` unless explicitly directed otherwise.
