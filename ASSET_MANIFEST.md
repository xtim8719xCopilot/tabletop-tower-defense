# Tabletop Siege — Asset Creation Manifest

Every 3D asset the game loads, with a hyper-detailed generation prompt tuned for your local
**ComfyUI + Trellis 2** pipeline. Until a `.glb` exists, the game renders a hand-built
**procedural stylized fallback** (see `src/core/ProceduralFactory.ts`) so nothing is ever a bare
box or sphere. Drop a finished `.glb` into `public/assets/models/` under the exact `key` filename
and the `AssetManager` swaps it in automatically on next load — no code change.

---

## Pipeline (how to turn a prompt into a `.glb`)

Trellis 2 is **image-to-3D**, not text-to-3D. Each asset below therefore lists an **image prompt**
(what you feed your image generator) plus the **Trellis settings** to reconstruct the mesh:

1. **Generate a hero image** from the *image prompt* (any generator — SDXL, Flux, GPT-Image).
   Aim for: single object, centered, 3/4 hero angle, **plain neutral background**, even soft light,
   no ground shadow bleed, no text.
2. **Remove background** — set `Trellis2PreProcessImage.remove_background = True` (routes through
   rembg). This matters: an opaque background produces a "slab" behind the model.
3. **Reconstruct** with `Trellis2ShapeGenerator` on your known-good config:
   - `Trellis2 - LoadModel`: `backend = sdpa` (**required** — cu130/py313 has no flash_attn),
     `conv_backend = flex_gemm`, `sparse_backend = xformers` (falls back to SDPA).
   - Model: `microsoft/TRELLIS.2-4B`; if you hit OOM on the RTX 4080 16 GB, switch to the un-gated
     `visualbruno/TRELLIS.2-4B-FP8`.
4. **Export GLB**, then **normalize** (see conventions) and save to
   `public/assets/models/<key>.glb`.

> ComfyUI Desktop server: `127.0.0.1:8188`. Pack: `visualbruno/ComfyUI-Trellis2`
> (nodes `Trellis2LoadModel`, `Trellis2ShapeGenerator`, `Trellis2PreProcessImage`).
> If SDPA attention breaks after a pack update, re-apply the `windowed_attn.py` SDPA patch.

## Global conventions (apply to every exported mesh)

| Property        | Value |
|-----------------|-------|
| Up axis         | **+Y** |
| Origin          | **base-center** (model sits on the tabletop at its origin; enemies/towers anchor here) |
| Scale unit      | 1 grid tile ≈ **1.0 world unit**. Normalize to the target height in each entry below. |
| Facing          | +Z is "forward" (towers face their firing arc, enemies face travel direction) |
| Mesh            | Single mesh where possible; **baked hand-painted texture** (albedo). Emissive map only where "glowing" is noted. |
| Budget          | ~5k–20k tris. Enable **Draco** compression on export if available. |
| Style (all)     | Stylized cartoon **tabletop miniature**: chunky rounded silhouettes, exaggerated proportions, soft ambient occlusion, vibrant saturated hand-painted colors, gentle bevels, readable at small on-screen size. |

Filename = the `key`. Example: `tower_archer` → `public/assets/models/tower_archer.glb`.

---

## 1. Environment

### `env_board_frame` → `models/env_board_frame.glb`
- **Role:** the tabletop the whole match sits on. Footprint = full board + border; height ~0.6u.
- **Image prompt:** "Ornately carved wooden tabletop game board frame, empty rectangular tray with a raised beveled rim, hand-painted dark walnut wood grain, carved rope-and-leaf molding along the edges, brass corner brackets, soft ambient occlusion, vibrant storybook colors, tabletop miniature style, single object, plain neutral background, 3/4 top-down hero view, high fidelity game asset."
- **Trellis:** `backend=sdpa`, `conv_backend=flex_gemm`, model `TRELLIS.2-4B` (FP8 if OOM), `remove_background=True`.
- **Export:** Y-up, origin at tray-floor center, interior sized so a 15×10 tile grid fits flush; rim taller than tiles.

### `tile_grass` → `models/tile_grass.glb`
- **Role:** buildable tile. 1×1 footprint, top ~0.3u above tray floor.
- **Image prompt:** "Stylized cartoon grass terrain tile, square with softly rounded beveled edges, lush hand-painted green grass on a soil base, tiny scattered flowers and grass tufts, tabletop miniature style, vibrant saturated colors, soft ambient occlusion, single object, plain neutral background, top hero view, high fidelity game asset."
- **Trellis:** as above, `remove_background=True`.
- **Export:** Y-up, base-center origin, exactly 1.0×1.0u footprint, top face flat for building.

### `tile_path` → `models/tile_path.glb`
- **Role:** the enemy road. 1×1 footprint, top ~0.2u (slightly recessed vs grass).
- **Image prompt:** "Stylized cartoon cobblestone path tile, square with rounded edges, worn hand-painted grey and tan stones with mortar gaps, faint dirt, tabletop miniature style, vibrant colors, soft ambient occlusion, single object, plain neutral background, top hero view, high fidelity game asset."
- **Export:** Y-up, base-center origin, 1.0×1.0u, flat walkable top.

### `deco_border_corner` → `models/deco_border_corner.glb`
- **Role:** ornamental turned post at each board corner. ~1.0u tall.
- **Image prompt:** "Ornately carved wooden corner post finial for a board game, turned wood spindle with a glowing faceted gemstone on top, brass banding, hand-painted, tabletop miniature style, vibrant colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `deco_border_edge` → `models/deco_border_edge.glb`
- **Role:** repeating carved molding segment along the rim. ~1.0u long, low profile.
- **Image prompt:** "Carved wooden decorative molding segment, rope-and-leaf relief pattern, hand-painted walnut, brass accents, tabletop miniature trim piece, vibrant colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `env_spawn_portal` → `models/env_spawn_portal.glb`
- **Role:** where enemies enter, at the path's start edge. ~1.4u tall. **Glowing.**
- **Image prompt:** "Stylized fantasy stone archway portal with a swirling glowing magic vortex inside, mossy carved runestones, emissive teal-purple energy, tabletop miniature style, vibrant saturated colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Export:** mark the vortex material **emissive**; origin at base center on the path.

### `env_core_keep` → `models/env_core_keep.glb`
- **Role:** the player's stronghold enemies attack; losing its HP ends the match. ~1.8u tall.
- **Image prompt:** "Stylized cartoon fantasy castle keep miniature, round stone tower with crenellations, a conical blue-tiled roof, wooden door, a fluttering red pennant flag, hand-painted stone and moss, tabletop miniature style, vibrant colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `res_gold_crystal` → `models/res_gold_crystal.glb`
- **Role:** collectible resource that pops up in the Prep phase and drops from enemies. ~0.6u. **Glowing.**
- **Image prompt:** "Cluster of glowing golden crystal shards growing from a small grey rock base, faceted gem facets, warm emissive amber glow, stylized cartoon, tabletop miniature style, vibrant saturated colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Export:** crystal material **emissive**; origin at base of the rock.

### `prop_tree` → `models/prop_tree.glb`
- **Role:** decorative scatter on grass. ~1.0u.
- **Image prompt:** "Stylized cartoon pine tree miniature, chunky rounded stacked-cone foliage, hand-painted layered greens, short tapered brown trunk, tabletop miniature style, vibrant colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `prop_rock` → `models/prop_rock.glb`
- **Role:** decorative scatter. ~0.5u.
- **Image prompt:** "Stylized cartoon boulder cluster, faceted low-poly rocks with soft rounded edges, hand-painted grey stone with moss patches, tabletop miniature style, vibrant colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `prop_mushroom` → `models/prop_mushroom.glb`
- **Role:** decorative scatter. ~0.4u.
- **Image prompt:** "Cluster of stylized cartoon toadstool mushrooms, red domed caps with white spots, cream stems, storybook style, tabletop miniature, vibrant saturated colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `prop_banner` → `models/prop_banner.glb`
- **Role:** decorative scatter / team marker. ~1.0u.
- **Image prompt:** "Stylized fantasy heraldic banner on a wooden pole staked into the ground, triangular pennant cloth with a simple crest, hand-painted fabric folds, tabletop miniature style, vibrant colors, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

---

## 2. Towers

### `tower_archer` → `models/tower_archer.glb`
- **Role:** cheap single-target ranged tower. 1×1 footprint, ~1.2u tall. Faces +Z (rotating turret arm).
- **Image prompt:** "Stylized cartoon wooden arrow turret, tabletop miniature, chunky rounded silhouette, a small timber watchtower base with a mounted crossbow/ballista arm, coiled rope, hand-painted wood grain and iron fittings, vibrant saturated colors, soft ambient occlusion, single object centered, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Trellis:** `backend=sdpa`, `conv_backend=flex_gemm`, `TRELLIS.2-4B` (FP8 if OOM), `remove_background=True`.
- **Note:** if you can, export the rotating **arm as a separate node** named `Turret` so code can spin it; otherwise the whole model rotates to aim.

### `tower_harvester` → `models/tower_harvester.glb`
- **Role:** passive economy tower — increases gold generation. 1×1, ~1.2u.
- **Image prompt:** "Stylized cartoon golden crystal harvester machine, a whimsical brass-and-wood drill mill straddling a glowing gold crystal, spinning gears and a collection hopper, hand-painted, tabletop miniature style, vibrant colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Note:** mark the crystal/gears **emissive** where they glow.

### `tower_cannon` → `models/tower_cannon.glb`
- **Role:** heavy splash tower; consumes gold as ammo. 1×1, ~1.3u. Faces +Z.
- **Image prompt:** "Stylized cartoon heavy cannon turret miniature, chunky cast-iron barrel on a rotating wooden carriage, stacked cannonballs and a powder keg, brass bands, hand-painted, tabletop miniature style, vibrant saturated colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Note:** export the **barrel as a separate node** named `Barrel` if possible (for recoil + aim).

---

## 3. Traps

### `trap_frost` → `models/trap_frost.glb`
- **Role:** floor trap; slows enemies in an area. 1×1, low profile (~0.3u). States: set / triggered / resetting.
- **Image prompt:** "Stylized cartoon frost trap floor rune, a circular carved ice-blue glyph plate embedded in stone with frosted crystal spikes at the rim, emissive cyan glow, tabletop miniature style, vibrant colors, single object, top hero view, plain neutral background, high fidelity game asset."
- **Note:** emissive glyph. Code animates the crystal spikes rising on trigger; keep spikes a distinct node `Spikes` if feasible.

### `trap_spike` → `models/trap_spike.glb`
- **Role:** floor trap; burst damage. 1×1, low profile (~0.3u). States: set / triggered / resetting.
- **Image prompt:** "Stylized cartoon spike floor trap, a square stone plate with hidden iron spikes, weathered metal and rust, danger notches, tabletop miniature style, vibrant colors, single object, top hero view, plain neutral background, high fidelity game asset."
- **Note:** export the **spike cluster as a node** named `Spikes` so code can pop it up on trigger.

---

## 4. Enemies

### `enemy_goblin` → `models/enemy_goblin.glb`
- **Role:** fast, weak swarm unit. ~0.8u tall. Faces +Z (travel direction).
- **Image prompt:** "Stylized cartoon goblin miniature, small mischievous green creature with big ears and a crude dagger, leather scraps, exaggerated chunky proportions, hand-painted, tabletop miniature style, vibrant saturated colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `enemy_golem` → `models/enemy_golem.glb`
- **Role:** slow, high-HP tank. ~1.4u tall. Faces +Z.
- **Image prompt:** "Stylized cartoon stone orc golem miniature, hulking mossy boulder body with glowing rune cracks, heavy fists, tiny legs, hand-painted rock and moss, tabletop miniature style, vibrant colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Note:** rune cracks **emissive**.

### `enemy_drone` → `models/enemy_drone.glb`
- **Role:** flying unit (hovers ~0.9u above path; only some towers hit it). Body ~0.7u.
- **Image prompt:** "Stylized cartoon mechanical flying drone miniature, a whimsical brass-and-copper orb with spinning rotor blades, a single glowing eye lens, riveted panels, hand-painted metal, tabletop miniature style, vibrant colors, soft ambient occlusion, single object, plain neutral background, 3/4 hero view, high fidelity game asset."
- **Note:** eye lens **emissive**; export rotor as node `Rotor` if possible.

---

## 5. Projectiles

### `proj_arrow` → `models/proj_arrow.glb`
- **Role:** archer projectile. Small, ~0.5u long. **Glowing.** Faces +Z (flight direction).
- **Image prompt:** "Stylized cartoon glowing magic arrow, wooden shaft with a bright emissive energy tip and feather fletching, warm golden glow trail, tabletop miniature style, single object, plain neutral background, side hero view, high fidelity game asset."
- **Export:** tip **emissive**; long axis along +Z.

### `proj_cannonball` → `models/proj_cannonball.glb`
- **Role:** cannon projectile. ~0.35u. Faceted so it reads at small size (never a plain sphere).
- **Image prompt:** "Stylized cartoon iron cannonball, faceted low-poly sphere with chipped hand-painted black-iron paint and a subtle rim highlight, tabletop miniature style, single object, plain neutral background, 3/4 hero view, high fidelity game asset."

### `proj_ice_shard` → `models/proj_ice_shard.glb`
- **Role:** frost projectile. ~0.5u. **Glowing.** Faces +Z.
- **Image prompt:** "Stylized cartoon ice shard projectile, a sharp faceted crystal spike with emissive pale-cyan glow and frost mist, translucent tabletop miniature style, single object, plain neutral background, side hero view, high fidelity game asset."
- **Export:** **emissive**, long axis along +Z.

---

## Batch checklist

- [ ] Environment (12): `env_board_frame`, `tile_grass`, `tile_path`, `deco_border_corner`, `deco_border_edge`, `env_spawn_portal`, `env_core_keep`, `res_gold_crystal`, `prop_tree`, `prop_rock`, `prop_mushroom`, `prop_banner`
- [ ] Towers (3): `tower_archer`, `tower_harvester`, `tower_cannon`
- [ ] Traps (2): `trap_frost`, `trap_spike`
- [ ] Enemies (3): `enemy_goblin`, `enemy_golem`, `enemy_drone`
- [ ] Projectiles (3): `proj_arrow`, `proj_cannonball`, `proj_ice_shard`

Generate in that order — the environment set is what the board renders first. Each finished `.glb`
dropped in `public/assets/models/` replaces its procedural stand-in with zero code changes.
