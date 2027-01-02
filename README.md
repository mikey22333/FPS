# Saintgits FPS

A browser first-person shooter set on the Saintgits College campus at Pathamuttom, built with three.js. The campus geometry is modelled from OpenStreetMap outlines and drone/satellite imagery, and everything else (materials, robots, weapons, audio) is generated procedurally.

## Play

```sh
npm install
npm run build     # writes public/ and the offline single file saintgits-fps.html
npm start         # serves public/ at http://localhost:8080
```

Open `saintgits-fps.html` directly for offline single-player. Select **Campaign** to choose a mode, weather and difficulty. Use the mouse, touch, or ↑/↓ and Enter to select an item. Esc returns to the previous menu.

**Profiles** sets the name used in multiplayer and your character. **Options** contains graphics, sound and camera settings. **Extras** shows your best scores on this device.

**Options → Motion blur on fast turns** softens the edges of the view during quick mouse or touch turns. The weapon and crosshair stay sharp, and the effect stops when you slow down or aim down sights. It defaults to off if your device requests reduced motion. The game saves your choice on this device.

**Options → Music** adjusts *Relay Six* independently of footsteps, gunfire and alerts. Press an arrow key or click the main menu background to hear the theme. It stops when you open a submenu, start a game or hide the tab, and resumes where you left off when you return to the main menu.

### Weapons

Single-player and multiplayer use the same base damage and ranges. Damage drops linearly between the two listed distances, then stays at the minimum until the shot reaches its range limit. Hit zones can change the damage. Multiplayer headshots deal 1.5× damage.

| Slot | Weapon | Full damage | Minimum damage | Range limit |
| --- | --- | ---: | ---: | ---: |
| 1 | M4A1 | 28 through 40 m | 16 at 120 m | 200 m |
| 2 | Remington 870 | 16 × 9 pellets through 9 m | 3 × 9 pellets at 32 m | 45 m |
| 3 | AWM | 150 through 180 m | 90 at 400 m | 420 m |
| 4 | SIG Sauer P226 | 36 through 20 m | 14 at 65 m | 90 m |

The M4A1 climbs during sustained fire. Fire in short bursts to let the sights settle. Aiming down sights reduces recoil by 28%, and crouching reduces it by another 20%. The Remington 870 deals damage for each pellet that connects. The AWM kicks hardest and can hit two targets in a line.

### Multiplayer

[Play on Render](https://saintgits-fps.onrender.com/). The first load after inactivity can take a minute while the free server starts.

Use Node 24. Run `npm ci`, `npm run build`, then `npm run mp`. Open `http://localhost:8090` (or the server's address), select **Multiplayer**, create a room and share the four-character code. Guests join and mark themselves ready. The host starts the round. The same process serves the site and `/ws`; HTTPS pages automatically use WSS.

Free-for-all supports up to ten players. First to 30 kills wins, or the highest score after ten minutes. Every match shuffles the spawn points, and everyone starts and respawns with only the sidearm. Fourteen weapon chests each hold one random gun, and eliminated players drop every gun they were carrying. Opening a chest or a dropped gun shows a preview before anything changes: confirm with `E` to take it or restock a gun you already carry, or when already carrying two guns choose which one to swap out (it drops at your feet). `Esc` leaves the item untouched. A dropped connection reserves its slot for 20 seconds. Keep the game tab open for automatic recovery. The host role passes to another connected player. Leaving explicitly releases the slot; fresh players wait for the next lobby. A restart clears all rooms and returns active clients to the menu.

Clients send movement at up to 30 Hz. The server sends snapshots at 20 Hz. Opponents animate between snapshots with a 38–82 ms buffer that adapts to jitter and shrinks further when ping consumes the rewind window. The client can project observed motion up to 32 ms ahead for display. Collision and hit checks still use server positions.

Opponents show directional steps, aiming, recoil, reloads and weapon changes. Each confirmed shot produces a muzzle flash and moving tracer. The server provides the actual endpoints, including up to three pellet paths for a shotgun. Tracer travel is visual; damage resolves immediately on the server. Older clients can keep using `/ws`; the new client requests endpoints with `/ws?traces=1`.

### Render

Use the repository-root `render.yaml` Blueprint. It selects a single free Singapore web service with manual deploys. The app binds to `0.0.0.0` on Render's `PORT`. Keep one instance because room state is in memory. Deploy between matches. A free service can sleep when idle, so allow for cold starts. `/health` returns 503 until campus collision is ready, then 200 with the active player/room counts and snapshot tick. Confirm HTTPS loads the campus and WSS joins a room on the same host.

### Multiplayer checks

- `npm test`: movement, AI, rooms, combat, collision, reconnects, restart and controlled WebSocket delay at 50/100/150/200 ms RTT.
- `npm run test:online -- https://saintgits-fps.onrender.com` starts a private room with ten WebSocket clients. It checks moving rifle hits, pistol damage, three shotgun volleys, sniper penetration, collision, host migration, late joins and reconnects. Append a number such as `80` to add 80 ms of round-trip delay to the shooter. The reported RTT includes that delay. These clients do not render graphics.
- The two Chrome suites also accept the deployment URL in place of the port. Run the combat suite on a quiet server because it compares player and room counts before and after the test.
- On an otherwise empty local multiplayer server: `node tools/mp-sim.mjs 8090`, `node tools/mp-combat-e2e.cjs 8090`, then `node tools/mp-e2e.cjs 8090`. The last check intentionally terminates a browser; allow the slot reservation to expire before another empty-server check. The two browser suites use Chrome on Windows.
- `npm run test:clients`: starts its own temporary server and ten full Chrome windows with High graphics, checks scene rendering, avatars, input and snapshot rates, ping, then restarts the server. Set `CHROME_PATH` for another Chrome location. A memory-limited partial run or any client averaging below 20 FPS fails the test.
- `npm run test:clients -- local profile` measures one Chrome player at 1920×1080 High with nine idle WebSocket peers. The player walks for two seconds, then stands still while the camera continues panning. The test verifies High settings, active post-processing, the full roster and an average above 30 FPS. Set `FPS_MOOD` to `morning` (default), `evening` or `monsoon`, `FPS_SECONDS` to 10–120 (default 10), `FPS_FIRE=1` for rifle bursts, and optionally `FPS_CAPTURE` to an existing directory for four camera snapshots. Use the same hardware, weather, firing setting and duration for comparisons. Use the distributed test below to measure ten rendered clients.
- Set `FPS_INCOMING=1` in profile mode to replace one idle peer with a rifleman who aims just above the camera. The `received` column counts incoming tracer paths. A 30-second local Monsoon run with both firing options enabled averaged 34.6 FPS at 1080p High (34 ms at the 95th percentile, 127 ms slowest frame), with 120 local shots and 108 incoming tracers on the integrated Radeon GPU.
- Set `FPS_TURNS=1` in profile mode to enable motion blur and sweep the view using look input. The test counts `blurFrames` and checks that blur activates during fast turns and clears as each turn slows.

### 1080p High measurements

Chrome used the Ryzen 5 5600H's integrated Radeon GPU with 4096-pixel shadows, full vegetation and painterly post-processing. Each run below measured 30 seconds with one renderer and nine idle peers. The two morning runs used the same local test back to back. Frame times are in milliseconds; at 30 FPS the budget is 33.3 ms per frame.

| Build | Scene | Average FPS | 95th percentile frame | Slowest frame |
| --- | --- | ---: | ---: | ---: |
| `8b6cfac` | Morning, local | 32.4 | 35 | 83 |
| `741a232` | Morning, local | 45.1 | 26 | 38 |
| `741a232` | Monsoon, local, rifle bursts | 36.8 | 31 | 107 |
| `741a232` | Evening, Render, rifle bursts | 42.3 | 28 | 101 |

The morning scene went from 729 to 521 world draw calls. Across two captures of four fixed morning views, more than 99.75% of pixels in each view matched the original RGB values after the startup effects expired. Small differences were visible around bus windows when magnified. Frame rates vary with the view, hardware and other applications.

### Ten rendered clients

- To split the load across machines, run `npm run test:clients -- https://saintgits-fps.onrender.com 2 10` on one, then append the printed room code to that command on four other machines. Start within three minutes. Each machine measures its own two players. Check all five reports for ten distinct IDs, nine peers apiece, active post-processing and at least eight seconds (160 ticks) of overlap across all five tick ranges. Collect real network results separately from simulated delays; repeat on different networks while players strafe, shoot, disconnect and reconnect.

### Surface notes

The paved lane west of the Admin Block, from the RB Block approach to the South Block approach, is sand. It follows the existing paving edges around the curved steps and seating, leaving adjacent lawns, roads and buildings unchanged. Footsteps and landings use the gritty surface sound, impact dust is sand-colored, and the map shows the lane in tan. The sand texture (`assets/tex/g_sand_d.jpg` and `g_sand_n.jpg`) is adapted from [Playground Sand](https://polyhaven.com/a/playground_sand) by eye-candy.xyz, CC0, and generated with `tools/make_textures.py`.

Two rough ground sections west of the Admin Block marked on the campus plan are now cement: a diamond below the Amphitheatre near the RB Block approach and one in front of the VB Block. They reuse the existing concrete texture and surface settings, with hard-surface footsteps and grey dust; the surrounding paving, sand, lawns, buildings and vegetation are unchanged. Both overlays split their source layer in the terrain shader and keep the base navigation costs distinct.

## Modes

- **Relay run** - shut down six relays across the campus, then destroy the Warden.
- **Hold out** - endless waves of robots, restocking between waves.
- **Walk the campus** - no robots, no weapons; press `M` for the map and click anywhere to go there.

Weather (morning / evening / monsoon), difficulty, graphics quality, FOV, sensitivity and audio are set in the menu and remembered in `localStorage`.

## Art style

Painterly "Arcane" treatment over the whole campus: the world renders into an HDR target and `src/arcane.js` finishes every frame with a Kuwahara brush-smear, soft posterised tone bands, inked luminance/depth edges, warm-gold/indigo-teal split toning, chromatic fringe, painted aerial perspective, vignette and grain. Materials carry brushy broken colour and a sun-tinted fresnel rim light (`src/textures.js`, `src/geo.js`); skies are banded gradients with flat-shaped clouds and a ringed sun (`src/sky.js`); foliage is chunky saturated leaf cards with rim-lit edges and scattered painted grass tufts (`src/flora.js`, `src/world.js`). On top of that: procedural micro-noise and roughness variation on surfaces, depth-based ambient occlusion and height fog with sun forward-scatter in the post pass (`src/arcane.js`), a wrap-light subsurface-scatter tint on skin, walls and leaves (`src/textures.js`, `src/geo.js`, `src/flora.js`), and soft PCF shadow edges (`src/sky.js`). Strength scales with the graphics setting - the lowest level renders direct.

## Controls

`WASD` move, mouse look, left click fire, right click aim, `Shift` sprint, `C` crouch (slide while sprinting), `Space` jump, `R` reload, `1-4`/wheel weapons, `Q` last weapon, `G` frag grenade, `V` melee, `E` use (take or restock in a loot preview, `1`–`4` swaps a carried gun, `Esc` leaves it), `M` map, `Esc`/`P` pause.

## Project layout

- `src/` - game source, bundled with esbuild
  - `game.js` - bootstrap, loading, input, loop, menus
  - `world.js` - assembles the scene; `campus*.js` build the buildings from `layout.js` outlines
  - `terrain.js` - height field, RTIN mesh and splat-painted ground material
  - `arcane.js` - painterly post pipeline (brush-smear, posterise, ink edges, split-tone grade)
  - `sky.js`, `textures.js`, `flora.js` - banded skies and weather moods, brushy materials with rim light, leaf-card trees and palms
  - `player.js`, `solid.js`, `nav.js` - movement, collision, baked navigation graph
  - `enemies.js`, `robots.js` - robot AI and their procedural models
  - `weapons.js`, `guns.js`, `models.js`, `props.js`, `fx.js`, `audio.js`, `hud.js` - the rest of the game
- `tools/` - build and offline bakes
  - `build.mjs` - bundles the game and inlines everything into `public/` and `saintgits-fps.html`
  - `score.py` - composes and renders the two synchronized 96-second loops in `assets/music/`. The build uses the checked-in MP3s. To regenerate them and export a listening version with its own ending, run `uv run tools/score.py --mix "../Relay Six.mp3"`, then `npm run build`.
  - `bake.mjs` - bakes `nav.bin.gz`, `ao.bin.gz` and `roof.bin.gz` from the campus geometry (run `npm run bake` after changing buildings, trees or terrain)
  - `ptest.mjs` - drives the player through the campus and fuzzes movement against real collision
  - `aitest.mjs` - robots against a simulated player at ten sites: arrival, shooting, stucks, frame cost
  - `serve.mjs`, `build-dev.mjs` - local server and the browser test harnesses (`dev.html`, `bottest.html`, `guntest.html`)
- `assets/` - baked binaries, textures and tree instances consumed by the build
- `research/` - OSM extract, reference photos and satellite imagery the campus was traced from

## Test

```sh
npm test
```

runs the player/navigation test (walking routes across the campus plus 54,000 fuzzed movement updates) and the robot AI test.
