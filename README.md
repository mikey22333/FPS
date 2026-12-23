# Saintgits FPS

A browser first-person shooter set on the Saintgits College campus at Pathamuttom, built with three.js. The campus geometry is modelled from OpenStreetMap outlines and drone/satellite imagery, and everything else (materials, robots, weapons, audio) is generated procedurally.

## Play

```sh
npm install
npm run build     # writes public/ and the offline single file saintgits-fps.html
npm start         # serves public/ at http://localhost:8080
```

Or just open `saintgits-fps.html` in a browser - it is the whole game inlined into one file and needs no server.

## Modes

- **Relay run** - shut down six relays across the campus, then destroy the Warden.
- **Hold out** - endless waves of robots, restocking between waves.
- **Walk the campus** - no robots, no weapons; press `M` for the map and click anywhere to go there.

Weather (morning / evening / monsoon), difficulty, graphics quality, FOV, sensitivity and audio are set in the menu and remembered in `localStorage`.

## Controls

`WASD` move, mouse look, left click fire, right click aim, `Shift` sprint, `C` crouch (slide while sprinting), `Space` jump, `R` reload, `1-4`/wheel weapons, `Q` last weapon, `G` pulse grenade, `V` melee, `E` use, `M` map, `Esc`/`P` pause.

## Project layout

- `src/` - game source, bundled with esbuild
  - `game.js` - bootstrap, loading, input, loop, menus
  - `world.js` - assembles the scene; `campus*.js` build the buildings from `layout.js` outlines
  - `terrain.js` - height field, RTIN mesh and splat-painted ground material
  - `player.js`, `solid.js`, `nav.js` - movement, collision, baked navigation graph
  - `enemies.js`, `robots.js` - robot AI and their procedural models
  - `weapons.js`, `guns.js`, `models.js`, `props.js`, `fx.js`, `audio.js`, `hud.js` - the rest of the game
- `tools/` - build and offline bakes
  - `build.mjs` - bundles the game and inlines everything into `public/` and `saintgits-fps.html`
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
