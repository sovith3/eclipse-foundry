<div align="center">

# ✦ Eclipse Foundry

### Forge, playtest, and ship offline-first 3D roguelites — entirely in your browser.

[![Live Demo](https://img.shields.io/badge/Live_Demo-sovith3.github.io%2Feclipse--foundry-57ffe3?style=for-the-badge&logo=githubpages&logoColor=white)](https://sovith3.github.io/eclipse-foundry/)
[![GitHub](https://img.shields.io/badge/GitHub-sovith3-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/sovith3)
[![License](https://img.shields.io/badge/License-ISC-ffb06b?style=for-the-badge)](./LICENSE)

**[▶ Play the live demo](https://sovith3.github.io/eclipse-foundry/)** · [Report an issue](https://github.com/sovith3/eclipse-foundry/issues) · [Author](https://github.com/sovith3)

</div>

---

## Overview

**Eclipse Foundry** is a browser-native **studio for isometric action roguelites**. Tune a recipe, generate a playable build, test it on the spot, and export either the recipe or a complete static game that runs offline.

There is no backend, no database and no account system. The deterministic forge always works; an optional local Qwen model through WebLLM can add procedural flavour and plan enemy tactics before each room when WebGPU is available, and falls back automatically when it is not.

> **Live demo:** <https://sovith3.github.io/eclipse-foundry/>

## Highlights

| | |
| --- | --- |
| **Game Forge studio** | Mix bodies, elements, patterns, mutations, arenas, physics, hazards, gates, triggers, effects and drops into a validated game recipe. |
| **Playable 3D roguelite** | Three.js isometric renderer, procedural rooms, waves, boons, altars, bosses, shards and permanent Nexus upgrades. |
| **Articulated 3D cast** | A low-poly hero and eight enemy archetypes built from instanced Three.js parts, with reusable source models in `art/characters/`. |
| **Telegraphed enemy attacks** | Enemies lock their aim, paint red ground marks or aiming lines, and fire after a short windup so every attack can be read and dodged. |
| **Ward & Lance boons** | Ward absorbs one hit and recharges after four seconds; Lance pierces enemies in a straight line through the nearest target. |
| **Press any key to start** | Each generated game loads behind a title screen and waits for a key press or tap before Room 1 begins. |
| **Fullscreen mode** | A compact fullscreen button lives in the game's top bar. `Esc` leaves fullscreen cleanly and returns to the inline playtest. |
| **Level completed beat** | Clearing a room shows a `LEVEL COMPLETED` card for 2 seconds before the boon, altar and next-gate options open. |
| **Local AI, optional** | Qwen2.5 via `@mlc-ai/web-llm` when WebGPU is available; deterministic recipes and enemy tactics otherwise. No inference runs inside the combat loop. |
| **Offline-first export** | Export a standalone `.zip` containing the complete static game, service worker, assets and manifest. |
| **Installable PWA** | The studio registers a generated service worker, precaches its shell and can be installed to a home screen. |
| **Zero backend** | Everything runs in the browser, including validation, generation, rendering and local saves. |

## Tech stack

- **TypeScript** · **Vite 8** · **Three.js**
- **Web Workers** for scene geometry and optional WebLLM inference
- **`fflate`** for standalone `.zip` export
- **Service Worker + Web App Manifest** for offline/PWA support
- **GitHub Pages + GitHub Actions** for the public demo

## Quick start

Requires **Node.js 22+** (Vite 8 also supports Node 20.19+) and npm.

```bash
git clone https://github.com/sovith3/eclipse-foundry.git
cd eclipse-foundry
npm install
npm run dev
```

Open <http://localhost:5173>.

### Production build

```bash
npm run build
npm run preview
```

Open <http://localhost:4173>.

`npm run build` runs the TypeScript check, bundles the studio with Vite and runs `pack.mjs`, which generates:

- `dist/sw.js` — the service worker with the precache list
- `dist/foundry.pack.json` — the text pack used by the **Export offline game (.zip)** button

> **Use the production build for offline tests.** The dev server does not serve `sw.js` or `foundry.pack.json`, so offline ZIP export and offline reloads should be verified with `npm run build && npm run preview` (or on the deployed GitHub Pages demo).

## How to play a generated build

1. Adjust the recipe in the studio.
2. Press **Generate game**.
3. The game appears below the studio behind the title screen: **press any key or tap the card to start**.
4. Use the **fullscreen** button in the top-right corner of the game bar for a bigger view. Press `Esc` to exit fullscreen.
5. Clear the room; a **LEVEL COMPLETED** card appears for 2 seconds, then claim a boon, choose the next gate and keep going. Dying returns you to the Nexus with Eclipse Shards for permanent upgrades.

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `W A S D` or arrow keys | Drag the **MOVE** joystick |
| Strike | Hold `Space` or `J` | Hold **STRIKE** |
| Nova | `E` or `K` | **NOVA** button |
| Dash | `Shift` or `L` | **DASH** button |
| Start run | Any key on the title screen | Tap the title card |
| Fullscreen | Fullscreen button in the game bar | Fullscreen button in the game bar |
| Leave fullscreen | `Esc` | System back gesture / fullscreen button |

## Offline export and PWA

- Build first (`npm run build`), then either use `npm run preview` or the deployed GitHub Pages demo.
- In step **05 · Ship it offline**, press **Export offline game (.zip)**. The ZIP contains `index.html`, `game.json`, `assets/`, `app.webmanifest`, `sw.js` and `START-HERE.txt` with the selected recipe already baked in.
- Unzip it and serve over `localhost` or HTTPS (for example `npx serve .`). The first visit caches the app shell, then reloads work offline.
- On the studio itself, the generated service worker precaches the shell and assets after the first production visit.

## Local AI (optional)

- Choose **Qwen2.5 0.5B** or **1.5B** in the studio to let WebLLM propose room recipes locally and, before each room activates, plan a bounded enemy tactics profile (stance, focus, spacing, prediction, evasion and retreat).
- Requires WebGPU, sufficient device memory and a non-Data-Saver connection. Model weights are large, are downloaded on demand and live in the browser Cache API — they are not bundled in the repo or the exported ZIP.
- If WebGPU is unavailable, a request is late, or a reply fails schema validation, the deterministic forge and rule-based enemy tactics fill the same contracts. Combat never waits on inference.
- Room-entry inference is capped: at most 1.6 s for the next-room lookahead (interrupted by player input) and 1.2 s for enemy tactics before the room activates. Tactic replies are clamped to safe ranges.
- To inspect the model path without a GPU, leave the default **Disabled · deterministic forge only**.

## Deploy to GitHub Pages

The workflow at [`.github/workflows/pages.yml`](.github/workflows/pages.yml) deploys the demo automatically:

- **Trigger:** push to `main` or manual `workflow_dispatch`
- **Build:** Node 22 · `npm ci` · `npm run build`
- **Publish:** uploads `dist/` with `actions/upload-pages-artifact` and deploys with `actions/deploy-pages`

One-time repository setup:

1. Push to `main`.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Wait for the **Deploy to GitHub Pages** workflow to finish.

The demo is then available at **<https://sovith3.github.io/eclipse-foundry/>**.

> Vite uses `base: './'`, so the same build works from a GitHub Pages subpath without rewriting asset URLs. The service worker and offline pack are generated with relative paths as well.

## Project structure

```text
eclipse-foundry/
├─ .github/workflows/pages.yml  # Build + deploy to GitHub Pages
├─ public/                      # Starter recipes, floor textures, manifest, icon
├─ src/
│  ├─ main.ts                   # Studio UI, game mounting, ZIP export, boot/PWA
│  ├─ game.ts                   # Game lifecycle, start screen, fullscreen, overlays
│  ├─ combat.ts                 # Isometric combat loop driven by tactical profiles
│  ├─ tactics.ts                # Bounded enemy tactics schema, validation and fallback
│  ├─ characters.ts             # Instanced low-poly hero and enemy models with joint poses
│  ├─ factory.ts                # Seeded rooms, boons, gates and bosses
│  ├─ arena.ts                  # Procedural room layouts
│  ├─ view.ts                   # Three.js renderer and resize handling
│  ├─ brain.ts                  # Optional WebLLM bridge with safe fallback
│  ├─ mcp.ts                    # In-memory MCP validation server
│  ├─ contracts.ts              # Project recipe schema and defaults
│  └─ style.css                 # Studio + game interface
├─ pack.mjs                     # Service worker + foundry.pack.json generator
├─ art/characters/              # GLB character models, roster preview and export script
├─ vite.config.ts
├─ index.html
└─ package.json
```

## Author

Built and maintained by **[sovith3](https://github.com/sovith3)**.

- GitHub: <https://github.com/sovith3>
- Repository: <https://github.com/sovith3/eclipse-foundry>
- Live demo: <https://sovith3.github.io/eclipse-foundry/>

If Eclipse Foundry is useful to you, consider starring the repository or opening an issue with ideas and feedback.

## License

Released under the [ISC License](./LICENSE).


