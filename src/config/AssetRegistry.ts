/**
 * AssetRegistry — maps a logical asset `key` to an optional GLB path and normalization
 * hints. The AssetManager tries the GLB first (auto-swap when you drop a Trellis export in
 * public/assets/models/<key>.glb) and falls back to a ProceduralFactory build otherwise.
 *
 * `targetHeight` normalizes an imported GLB to a consistent on-board scale. It is ignored by
 * the procedural fallbacks, which are authored at the correct size already.
 */

export interface AssetEntry {
  /** Path served by Vite from /public. Absent = procedural only. */
  glb?: string;
  /** Desired world height (Y) for an imported GLB; used to auto-scale it. */
  targetHeight?: number;
  /** If true, shift an imported GLB so its lowest point sits at y = 0. */
  anchorBottom?: boolean;
}

const model = (key: string): string => `assets/models/${key}.glb`;

export const ASSET_REGISTRY: Record<string, AssetEntry> = {
  // Environment
  env_board_frame: { glb: model('env_board_frame') },
  tile_grass: { glb: model('tile_grass') },
  tile_path: { glb: model('tile_path') },
  deco_border_corner: { glb: model('deco_border_corner'), targetHeight: 1.0, anchorBottom: true },
  deco_border_edge: { glb: model('deco_border_edge'), targetHeight: 0.5, anchorBottom: true },
  env_spawn_portal: { glb: model('env_spawn_portal'), targetHeight: 1.4, anchorBottom: true },
  env_core_keep: { glb: model('env_core_keep'), targetHeight: 1.8, anchorBottom: true },
  res_gold_crystal: { glb: model('res_gold_crystal'), targetHeight: 0.6, anchorBottom: true },
  res_wood_bundle: { glb: model('res_wood_bundle'), targetHeight: 0.5, anchorBottom: true },
  res_ore_chunk: { glb: model('res_ore_chunk'), targetHeight: 0.55, anchorBottom: true },
  prop_tree: { glb: model('prop_tree'), targetHeight: 1.0, anchorBottom: true },
  prop_rock: { glb: model('prop_rock'), targetHeight: 0.5, anchorBottom: true },
  prop_mushroom: { glb: model('prop_mushroom'), targetHeight: 0.4, anchorBottom: true },
  prop_banner: { glb: model('prop_banner'), targetHeight: 1.0, anchorBottom: true },

  // Towers
  tower_archer: { glb: model('tower_archer'), targetHeight: 1.2, anchorBottom: true },
  tower_harvester: { glb: model('tower_harvester'), targetHeight: 1.2, anchorBottom: true },
  tower_cannon: { glb: model('tower_cannon'), targetHeight: 1.3, anchorBottom: true },
  tower_lumbermill: { glb: model('tower_lumbermill'), targetHeight: 1.2, anchorBottom: true },
  tower_quarry: { glb: model('tower_quarry'), targetHeight: 1.2, anchorBottom: true },

  // Traps
  trap_frost: { glb: model('trap_frost'), targetHeight: 0.3, anchorBottom: true },
  trap_spike: { glb: model('trap_spike'), targetHeight: 0.3, anchorBottom: true },

  // Enemies
  enemy_goblin: { glb: model('enemy_goblin'), targetHeight: 0.8, anchorBottom: true },
  enemy_golem: { glb: model('enemy_golem'), targetHeight: 1.4, anchorBottom: true },
  enemy_drone: { glb: model('enemy_drone'), targetHeight: 0.7, anchorBottom: true },
  enemy_sprite: { glb: model('enemy_sprite'), targetHeight: 0.5, anchorBottom: true },
  enemy_brute: { glb: model('enemy_brute'), targetHeight: 1.15, anchorBottom: true },
  enemy_wraith: { glb: model('enemy_wraith'), targetHeight: 0.95, anchorBottom: true },

  // Projectiles
  proj_arrow: { glb: model('proj_arrow'), targetHeight: 0.5, anchorBottom: false },
  proj_cannonball: { glb: model('proj_cannonball'), targetHeight: 0.35, anchorBottom: false },
  proj_ice_shard: { glb: model('proj_ice_shard'), targetHeight: 0.5, anchorBottom: false },
};

export type AssetKey = keyof typeof ASSET_REGISTRY;
