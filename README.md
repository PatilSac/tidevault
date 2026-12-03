# Tidevault

**Tidevault** is a 100% procedural 3D underwater Hide-and-Seek multiplayer game built natively for Reddit with **Devvit Web**, **Three.js**, **GLSL Shaders**, **Hono**, and **Redis**.

Dive into a sunlit coral canyon with shifting shadow rays, dynamic dusk & night cycles, bioluminescent kelp & reef shrimp, schooling fish, gliding manta rays, dolphins, sunken shipwrecks, and sculpted underwater arches. Join a 4-player squad in every rotating 4-hour ocean trench: **Step 1 — Hide** your assigned 3D artifact (`🪴 Flower Pot`, `🐚 Seashell`, `🗿 Statue`, or `⛵ Wooden Boat`) camouflaged onto rock, coral, wreck wood, or sand; **Step 2 — Seek** the 3 artifacts hidden by opposing squadmates using **Sonar**, **Hydrophone clicks**, and the hidden **Dive Flashlight** before night falls!

## Gameplay & Features

- **100% Procedural 3D Underwater World & Atmospheric Audio**:
  - Adaptive 3D Surface Nets coral canyon terrain with curved rocky coves, East/West mid-canyon wings, overhead stone arches, crashed plane reef, shipwrecks, submarine hull, anchor chain, coral cathedral, flowing reef moss, and dense kelp forests.
  - Custom GLSL underwater lighting: dynamic day → shifting shadow rays → dusk → night cycle, organic fluid wavy water canopy (Snell's window + refraction), animated caustics, volumetric dive flashlight beam, bioluminescent kelp pearls & shrimp, and camouflaged 3D artifact shaders.
  - Synthesized Web Audio API underwater soundscape (depth-filtered ocean ambience, distant whale calls, gentle bubble pops, sonar echo pings, hydrophone relic clicks, and harmonic chimes) layered with a royalty-free ambient ocean soundtrack, featuring independent Music mute (`B`) plus Master Sound mute (`M`) that silences both audio & music.
- **4-Hour Rotating Ocean Trenches & Multi-Player Hide & Seek**:
  - Rotates across 6 deterministic ocean biomes (`Sunlit Coral Canyon`, `Emerald Kelp Cathedral`, `Twilight Sapphire Trench`, `Violet Biolume Grotto`, `Sunken Galleon Shoal`, `Thermal Vent Rift`) with rotating trench modifiers and unsolved spot bounties (`+400` bonus).
  - **Squads & Leaderboards**: 4-player squads with automatic backfill, **4-Hour Trench**, **Today**, and **Weekly** Redis leaderboards with Reddit Snoovatars, live realtime squad updates, and in-world message bottles.
- **Seamless Feed-to-Play Experience**:
  - Live single-pass 3D glass-wall inline preview in the Reddit feed with personalized callouts, Snoovatar scuba diver, explicit Today/Weekly leaderboards, and top mute button.
  - Biome-matched micro-bubble fade transition into an icon-first **Dive Insights** briefing card that stays readable until you start moving.
- **Optional Reddit Social Features (Strictly Opt-In)**:
  - **Postcard Comment Sharing**: Players may optionally share their dive summary and a procedurally rendered high-res Dive Postcard image to the post's comment thread via an explicit button click.
  - **Equippable Subreddit Flairs**: Players may optionally equip unlocked honor flairs on their own profile via an explicit button click.
  - **Crown Alerts**: Players may optionally opt into Devvit notifications when another diver beats their score or claims their trench crown.

## Controls

| Input | Action |
| :--- | :--- |
| `Mouse Drag` / `Double-Click` | Look around (drag or pointer lock) |
| `W` / `A` / `S` / `D` or Arrows | Swim forward / strafe / back |
| `Space` / `E` | Ascend toward surface |
| `Q` / `C` | Descend toward seabed |
| `Shift` | Hydro-Fin boost |
| `L` | Toggle Dive Flashlight (once found) |
| `F` | Pulse Sonar (locates hidden Dive Flashlight or squad artifacts) |
| `Click` / `Enter` | Hide artifact / Collect artifact / Grab Dive Flashlight |
| `M` | Toggle master audio mute (mutes ocean SFX & music) |
| `B` | Toggle ocean music independently |
| Touch (Mobile) | Left swim joystick (wide outer boost ring), right vertical `UP`/`DN` slider, swipe screen to look, compact circular `🔦` / `📡` / `⚡` icons |

## Devvit Permissions, Privacy & Compliance

- **Declared Permissions (`devvit.json`)**:
  - `media: true` — Used exclusively when a player explicitly clicks to share an optional procedural Dive Postcard image in a squad comment (`media.upload`).
  - `reddit.asUser: ["SUBMIT_COMMENT"]` — Used strictly upon explicit manual user button click (`runAs: 'USER'`) to post optional squad clues or dive scorecards. Gameplay is never gated behind commenting, flair, or notifications.
  - `reddit.scope: "moderator"` — Used for moderator-triggered post creation (`/internal/menu/post-create`), scheduled daily trench posts (`/internal/scheduler/daily-dive-post`), and optional user flair assignment when requested by the player.
- **External HTTP Fetch Domains**: **None.** Tidevault makes zero external third-party HTTP requests; all graphics, geometry, audio, and postcard captures are generated locally in the browser and stored exclusively within Reddit/Devvit's managed Redis & media APIs.
- **Data Minimization & Retention**: Trench squad and leaderboard keys automatically expire after 72 hours (`TRENCH_KEY_TTL_SEC`), and weekly leaderboard keys automatically expire after 21 days (`WEEKLY_KEY_TTL_SEC`). No user data is exported, shared, sold, or used for AI/ML training.

## Local Development & Git Setup

Per Devvit repository guidelines, `devvit.json` is tracked in Git while local overrides and secrets belong in `.env` (gitignored):

```bash
# Install dependencies (Node.js >= 24)
npm install

# Log in to Reddit Devvit CLI
npm run login

# Optional: override playtest subreddit locally via .env (ignored by Git)
# DEVVIT_SUBREDDIT=your_test_subreddit

# Run local Devvit playtest
npm run dev
```

### Verification Commands

- `npm run test:types` — TypeScript typecheck (`tsc --build`)
- `npm run lint` — ESLint check (`eslint "src/**/*.{ts,tsx}"`)
- `npm run test:unit` — Run unit tests (`src/**/*.test.ts`)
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
