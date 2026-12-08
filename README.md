# Tidevault

**Tidevault** is a procedural 3D underwater Hide-and-Seek multiplayer game built natively for Reddit with **Devvit Web**, **Three.js**, **GLSL Shaders**, **Hono**, and **Redis**.

Dive into a living coral canyon packed with sunken shipwrecks, a breached submarine, a crashed plane reef, cliff alcoves, schooling fish, gliding manta rays, and dynamic daylight-to-bioluminescent-night cycles. Track down **2 deeply hidden relics** (`🪴 Flower Pot` & `⛵ Wooden Boat`) stashed by real Redditors using **Sonar**, **hydrophone clicks**, and a hidden **Dive Torch** — then re-hide them anywhere, including **on gliding Manta Rays or Dolphins** or **behind pulled boulders, coral, and kelp**, before calling out the subreddit with classic Reddit ragebait!

## Gameplay & Features

- **Scroll-Stopping Inline 3D Feed Tile**:
  - Live 3D aquarium preview right inside the Reddit feed with an animated Snoovatar scuba diver and a high-contrast **VS Ragebait Card** pitting a rival's real clear time and classic Reddit humblebrag directly against the scrolling viewer's own Snoovatar.
- **100% Procedural 3D Underwater World & Atmospheric Audio**:
  - Adaptive 3D Surface Nets coral canyon terrain across **6 daily rotating ocean biomes** (`Sunlit Coral Canyon`, `Emerald Kelp Cathedral`, `Twilight Sapphire Trench`, `Violet Biolume Grotto`, `Sunken Galleon Shoal`, `Thermal Vent Rift`) with sunken shipwrecks, breached submarine, crashed plane reef, overhead arches, flowing moss, and vertical kelp forests.
  - Custom GLSL underwater lighting: dynamic Sunlit → Shadows → Dusk → Bioluminescent Night cycle, Snell's window surface refraction, animated caustics, volumetric dive flashlight beam, and camouflaged 3D relic shaders.
  - Procedural Web Audio API underwater soundscape (ocean ambience, sonar echo pings, directional hydrophone clicks, bubble splashes) paired with royalty-free ambient music and independent Music (`B`) & Master Sound (`M`) toggles.
- **2 Deeply Hidden Relics, Moving Creatures & Movable Cover**:
  - **Seek & Re-Hide:** Find both relics across the canyon, then tap the wiggling 2-slot right-hand relic dock anytime to stash them somewhere sneakier.
  - **Moving Creature Hides:** Attach relics directly to gliding **Manta Rays** or **Dolphins** so they roam the canyon.
  - **Physical Cover Props:** Pull movable **boulders, large coral, and vertical kelp** (`G` / click) over your hidden relic — seekers receive sonar echoes but must physically move your cover aside before collecting.
- **Smart Auto-Matchmaker & Native Reddit Community Loop**:
  - Single **Dive Into the Reef** entry powered by a **Smart Auto-Matchmaker** that pairs players into 3-diver background cohorts and balances continuing lively rival banter against fresh divers using recent-rival cooldowns.
  - **Found-Spot `?` Bottles & Two-Way Banter:** Leave in-game bottle notes at found spots, exchange two-way threaded banter synced directly between the in-game `💬` Nudges panel and today's latest Reddit thread, and post end-screen ragebait.
  - **Twice-Daily Threads & 3× Daily Pinned Top-5 Leaderboard:** Automated **Asia Morning (`03:00 UTC`)** and **EST Morning (`13:00 UTC`)** game threads with a single pinned Markdown Top-5 leaderboard comment updated in place 3× daily (`08:00`, `16:00`, and `23:55 UTC`).
  - **Player Safety Built-In:** Quiet Reef solo mode, one-tap **Block (`🚫`)**, automatic harassment/slur screening, strict daily banter comment cap (5/day), and once-daily unbeaten-relic crack & recap notifications.

## Controls

| Input | Action |
| :--- | :--- |
| `Mouse Drag` / `Double-Click` | Look around (drag or pointer lock) |
| `W` / `A` / `S` / `D` or Arrows | Swim forward / strafe / back |
| `Space` / `E` | Ascend toward surface |
| `Q` / `C` | Descend toward seabed |
| `Shift` | Hydro-Fin boost |
| `L` | Toggle Dive Torch (once found) |
| `F` | Pulse Sonar (locates Dive Torch & hidden relics) |
| `G` | Grab / place movable boulder, coral, or kelp cover |
| `Click` / `Enter` | Collect relic / Hide relic / Open `?` bottle / Grab Torch |
| `M` / `B` | Toggle Master Sound (`M`) / Ocean Music (`B`) |
| Touch (Mobile) | Left swim joystick, right vertical `UP`/`DN` slider, 2-slot relic dock, swipe to look, circular `🔦` / `📡` / `⚡` icons |

## Devvit Permissions, Privacy & Compliance

- **Declared Permissions (`devvit.json`)**:
  - `media: true` — Optional procedural Dive Postcard image sharing when explicitly requested by a player (`media.upload`).
  - `reddit.asUser: ["SUBMIT_COMMENT"]` — Used strictly upon explicit player action (`runAs: 'USER'`) to post ragebait or banter replies on the latest daily thread. Gameplay is never gated behind commenting, flair, or notifications.
  - `reddit.scope: "moderator"` — Used strictly by Reddit-authenticated `/internal/*` endpoints for moderator post creation (`/internal/menu/post-create`), scheduled Asia/EST morning posts & pinned Top-5 leaderboard comments (`/internal/scheduler/*`), and optional player-requested flair updates.
- **External HTTP Fetch Domains**: **None.** Tidevault makes zero external third-party HTTP calls; all 3D geometry, shaders, audio, and visuals run locally in the browser and store state solely in Devvit's managed Redis & Reddit APIs.
- **Data Minimization & Retention**: Daily cohort/leaderboard keys automatically expire after 72 hours, recent-match history after 7 days, and weekly leaderboards after 21 days. No user data is exported, sold, or shared.

## Local Development

Local overrides and credentials stay outside Git (`.env` is gitignored):

```bash
# Install dependencies (Node.js >= 24)
npm install

# Log in to Reddit Devvit CLI
npm run login

# Set your playtest subreddit locally in .env (ignored by Git)
# DEVVIT_SUBREDDIT=your_test_subreddit

# Run local Devvit playtest
npm run dev
```

### Verification Commands

- `npm run test:types` — TypeScript typecheck (`tsc --build`)
- `npm run lint` — ESLint check (`eslint "src/**/*.{ts,tsx}"`)
- `npm run test:unit` — Unit tests (`src/**/*.test.ts`)
- `npm run build` — Build client (`dist/client`) and server (`dist/server`) bundles
- `npm run deploy` — Typecheck, lint, and upload to Devvit
- `npm run launch` — Deploy and publish on Devvit

## License & Third-Party Attribution

Licensed under the **BSD-3-Clause License** — see [LICENSE](LICENSE).

Original game code, procedural 3D geometry, GLSL shaders, SVG artwork, and Web Audio synthesis are original works by the Tidevault Contributors. Built using:

- **Reddit Devvit Web SDK** (`@devvit/web`, `@devvit/start`, `@devvit/analytics`, `devvit`) — BSD-3-Clause
- **Three.js** (`three`) — MIT License
- **Hono** (`hono`, `@hono/node-server`) — MIT License
- **Ambient Ocean Soundtrack**: `"Wondrous Waters"` (`src/client/assets/wondrous-waters.mp3`), royalty-free audio licensed under the **Pixabay Content License**
