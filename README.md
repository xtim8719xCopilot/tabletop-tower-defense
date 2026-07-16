# Tabletop Siege

A stylized 3D **tabletop tower-defense** game that runs in the browser. Built with
**Three.js + Vite + TypeScript**. Cartoon miniatures on a carved wooden board: gather glowing
crystals, build towers and traps, and hold the line across waves of goblins, golems, and drones.

## Run

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # type-check (tsc) + production build to dist/
npm run preview  # serve the production build
```

## Controls (camera)

| Action | Input |
|--------|-------|
| Pan across the table | **Left-drag** |
| Orbit / rotate | **Right-drag** |
| Zoom | **Mouse wheel** / **pinch** |

Pan is clamped to the table, zoom is clamped to a comfortable min/max, and every motion is
damped so the camera feels heavy and physical.

## Assets — procedural now, GLB later

The game ships with **hand-built procedural stylized meshes** (see `src/core/ProceduralFactory.ts`)
so it looks good and plays immediately — no bare boxes or spheres anywhere.

To use your own high-fidelity models from the **ComfyUI + Trellis 2** pipeline:

1. Follow [`ASSET_MANIFEST.md`](./ASSET_MANIFEST.md) — it lists every asset `key`, a hyper-detailed
   image prompt, and the exact Trellis 2 settings.
2. Export each finished model as `public/assets/models/<key>.glb` (e.g. `tower_archer.glb`).
3. Reload — `AssetManager` detects the file and swaps it in automatically. No code change.

Audio works the same way: procedural Web Audio SFX are synthesized at runtime, and any real files
you drop into `public/assets/audio/` take priority. Recommended royalty-free (CC0) sources to pull
from: **Kenney.nl** (game SFX packs), **Pixabay** audio, and **Freesound** (filter to CC0).

## Project layout

```
src/
  config/    balance constants, asset registry, wave data
  core/      Game loop, Renderer, Camera rig, AssetManager, ProceduralFactory, AudioManager
  world/     Map, Grid, Path
  entities/  Tower, Trap, Enemy, Projectile, Resource, Core
  systems/   Waves, Economy, Towers, Projectiles, Placement
  effects/   particles & impact flashes
  ui/        HUD overlay + in-world labels
```

## Roadmap

- **M1 (done):** scaffold, asset manifest, live carved board + polished camera rig.
- **M2:** phase state machine + Prep-phase crystal gathering + economy + HUD shell.
- **M3:** Build phase — hologram placement, validation, towers & traps.
- **M4:** Active waves — enemy pathing, tower firing, ammo economy, health bars, impact FX.
- **M5:** audio + full thematic UI polish.
- **M6:** post-processing (bloom / outline / tilt-shift), particles, balancing, win/lose flow.
