/**
 * GameConfig — the single source of truth for board dimensions, camera behaviour,
 * and the game's colour palette. Tuning the feel of the game should mostly happen here.
 */

export const BOARD = {
  /** Grid columns (X) and rows (Z). */
  cols: 15,
  rows: 10,
  /** World size of one tile edge. 1 tile = 1 world unit. */
  tile: 1.0,
  /** Visual gap baked between tiles so the grid reads as separate pieces. */
  tileGap: 0.06,
  /** Top surface height (world Y) of a buildable grass tile. */
  grassTop: 0.3,
  /** Top surface height of a (slightly recessed) path tile. */
  pathTop: 0.18,
  /** Extra flat margin of board frame around the tile grid, in tiles. */
  frameMargin: 1.15,
} as const;

/** Half-extents of the tile grid in world units (handy for camera bounds & centring). */
export const BOARD_HALF = {
  x: (BOARD.cols * BOARD.tile) / 2,
  z: (BOARD.rows * BOARD.tile) / 2,
};

export const CAMERA = {
  fov: 42,
  near: 0.1,
  far: 200,

  /** Zoom distance (orbit radius) constraints and start. */
  minRadius: 8,
  maxRadius: 30,
  startRadius: 19,

  /** Polar angle from +Y, in radians. Small = closer to top-down. Clamped for an iso lean. */
  minPhi: 0.6, //  ~34deg
  maxPhi: 1.05, // ~60deg
  startPhi: 0.8, // ~46deg

  /** Azimuth start (radians). */
  startTheta: Math.PI * 0.25,

  /** Higher = snappier; lower = heavier/floatier. Frame-rate independent. */
  panDamping: 11,
  orbitDamping: 12,
  zoomDamping: 10,

  /** Radians of orbit per pixel of right-drag. */
  orbitSpeed: 0.005,
  /** Wheel zoom sensitivity. */
  zoomSpeed: 0.0012,

  /** How far past the board edge the camera target may pan, in world units. */
  panMargin: 2.0,
} as const;

/** Cartoon storybook palette, shared by the renderer and the procedural mesh factory. */
export const COLORS = {
  // Background / atmosphere (deep, dusky — the scene reads dark and moody)
  bgTop: 0x211a13,
  bgBottom: 0x080503,
  fog: 0x140e08,

  // Board
  frameWood: 0x744322,
  frameWoodDark: 0x4d2c14,
  frameBrass: 0xcaa04a,
  felt: 0x2f5e3a,

  // Tiles
  grass: 0x6dae43,
  grassDark: 0x4f8f34,
  grassTuft: 0x83c457,
  flower: 0xf2d24b,
  pathStone: 0x9c948a,
  pathStoneDark: 0x746c62,
  pathDirt: 0x7d6a4f,

  // Structures
  portalStone: 0x6f7a86,
  portalGlow: 0x59e6d8,
  keepStone: 0xb9ab92,
  keepStoneDark: 0x8c7f68,
  keepRoof: 0x3f7fb0,
  keepDoor: 0x5a3b1f,
  bannerRed: 0xd23b46,

  // Resource
  crystalGold: 0xffcf4d,
  crystalGoldDeep: 0xf0a828,
  rockBase: 0x8a8f96,

  // Props
  treeFoliage: 0x4f9b46,
  treeFoliageDark: 0x3c7d38,
  treeTrunk: 0x6b4426,
  rock: 0x8b9099,
  rockMoss: 0x5f8a4b,
  mushroomCap: 0xd6382f,
  mushroomStem: 0xf0e6cf,
  mushroomSpot: 0xfbf5e6,

  // Towers / traps
  iron: 0x454b55,
  ironDark: 0x282d34,
  brass: 0xcaa04a,
  string: 0xe8dcc0,
  frost: 0x79def0,
  frostDeep: 0x2ba0d0,
  rune: 0x5fe6d8,

  // Material collectors (wood/ore ammo economy)
  woodLog: 0x8a5a34,
  woodLogDark: 0x6b4426,
  woodAmber: 0xd9a352,
  oreRock: 0x8a8f96,
  oreGlint: 0xbfc8d6,

  // Placement holograms
  holoValid: 0x63ffa0,
  holoInvalid: 0xff5a5a,

  // Enemies
  goblinSkin: 0x77b53f,
  goblinSkinDk: 0x5c9130,
  orcRock: 0x808a6c,
  orcRockDk: 0x5e6b4c,
  orcRune: 0xff7a3c,
  droneBody: 0xba7d3c,
  droneDark: 0x6e4a22,
  droneEye: 0xff4d4d,
  eyeDark: 0x231a12,
  // New enemy archetypes (M7 endless).
  spriteChitin: 0x6b4bd6, // fast beetle swarm — violet carapace
  spriteChitinDk: 0x452a9c,
  spriteGlow: 0xc39bff,
  bruteSkin: 0x8a9a4c, // ogre bruiser — olive hide
  bruteSkinDk: 0x63713a,
  bruteTusk: 0xf0e6cf,
  wraithCloak: 0x516488, // spectral flyer — slate-blue shroud
  wraithCloakDk: 0x303c56,
  wraithGlow: 0x9be7ff,

  // Projectiles / FX
  arrowGlow: 0xffd257,
  iceGlow: 0x8ff0ff,
  spark: 0xffd98a,
  poof: 0xf2e6c8,
} as const;

/** The player's stronghold. */
export const CORE = {
  maxHp: 20,
} as const;

/** Resource economy tuning. Gold is the sole build currency; wood/ore fuel tower ammo instead. */
export const ECONOMY = {
  /** A small nest egg so the first round is buildable even before gathering much. */
  startingGold: 75,
  crystalValue: 10,
  woodCrystalValue: 4,
  oreCrystalValue: 3,
} as const;

/**
 * Ammo economy. Archer/Cannon towers each hold a local magazine (startAmmo..maxAmmo, maxAmmo grows
 * with upgrades) that they can't fire below empty. Lumber Mills / Ore Quarries produce wood/ore into
 * a shared stockpile; each tower continuously draws from it to top up its own magazine, at a rate
 * scaled so a fully-depleted magazine refills in about AMMO_REFILL_SECONDS of steady supply.
 */
export const AMMO = {
  refillSeconds: 6,
} as const;

/** Preparation-phase resource gathering. */
export const PREP = {
  /** Seconds before the phase auto-advances (a manual button can end it early). */
  duration: 22,
  /** Seconds between crystal spawns. */
  spawnInterval: 0.9,
  /** Maximum crystals on the board at once. */
  maxCrystals: 9,
  /** Crystals seeded the instant the phase begins — high, since the window is short. */
  initialCrystals: 6,
  /** Odds a given spawn is gold vs. wood vs. ore (must sum to 1). Gold stays the most common since
   *  it's the sole build currency; wood/ore are secondary, click-to-collect top-ups on top of
   *  whatever Lumber Mills / Ore Quarries are passively producing. */
  resourceWeights: { gold: 0.5, wood: 0.25, ore: 0.25 } as const,
} as const;

/** Active-wave combat tuning. */
export const COMBAT = {
  /** How high flying enemies (drones) hover above the path surface. */
  droneHover: 0.75,
  /** Projectile travel speed (world units/sec) by mesh key. */
  projectileSpeed: {
    proj_arrow: 10,
    proj_cannonball: 7.5,
    proj_ice_shard: 8.5,
  } as Record<string, number>,
  /** Distance at which a projectile is considered to have hit its target. */
  hitRadius: 0.35,
} as const;

/** High-level phase names for the state machine (fleshed out in M2+). */
export enum Phase {
  Boot = 'boot',
  Prep = 'prep',
  Build = 'build',
  Wave = 'wave',
  Won = 'won',
  Lost = 'lost',
}
