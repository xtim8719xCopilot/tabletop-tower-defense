/**
 * Buildables — the towers and traps the player can place and upgrade. Base stats are used on
 * placement; each entry's `upgrades` list defines successive levels (additive stat deltas) bought
 * with gold. Selling refunds SELL_RATIO of everything spent.
 *
 * Towers place on grass; traps place on the path (they sit flush and trigger on passing enemies).
 *
 * Two parallel resource loops layer on top of gold: collectors (`resource` set) passively produce
 * wood or ore into a shared stockpile, and ammo towers (`ammoType` set) hold a local magazine that
 * continuously tops up from that stockpile and empties as they fire — run dry and the tower stops
 * shooting until more material arrives. See MaterialsManager and Tower.ts.
 */

export type BuildKind = 'tower' | 'trap';
export type ResourceType = 'gold' | 'wood' | 'ore';

/** An upgrade level: a cost plus additive deltas applied to the placeable's live stats. */
export interface UpgradeLevel {
  cost: number;
  desc: string;
  damage?: number;
  range?: number;
  fireRate?: number;
  splash?: number;
  maxAmmo?: number;
  harvestRate?: number;
  slow?: number; // additive to the slow multiplier (negative = stronger slow)
  slowDuration?: number;
  trapCooldown?: number; // additive (negative = faster re-arm)
  effectRadius?: number;
}

export interface BuildableDef {
  id: string;
  name: string;
  kind: BuildKind;
  icon: string; // emoji shown on the tray card
  cost: number;
  meshKey: string;
  placeOn: 'grass' | 'path';
  blurb: string;
  upgrades: UpgradeLevel[];

  // Tower combat
  range?: number;
  damage?: number;
  fireRate?: number; // shots per second
  projectile?: string;
  splash?: number; // splash radius (world units)

  // Local ammo magazine (Archer/Cannon). Drawn from the matching shared material stockpile.
  ammoType?: 'wood' | 'ore';
  ammoPerShot?: number; // magazine units consumed per shot
  startAmmo?: number; // magazine fill on placement
  maxAmmo?: number; // base magazine capacity (grows with upgrades' maxAmmo deltas)

  // Collector economy (Harvester/Lumber Mill/Ore Quarry)
  resource?: ResourceType; // which pool harvestRate feeds; defaults to 'gold'
  harvestRate?: number; // passive units/sec added to that pool when placed

  // Trap behaviour
  slow?: number; // fractional speed multiplier applied to enemies (0.5 = half speed)
  slowDuration?: number;
  trapCooldown?: number; // seconds between triggers
}

/** Fraction of total gold spent that selling refunds. */
export const SELL_RATIO = 0.6;

export const BUILDABLES: BuildableDef[] = [
  {
    id: 'archer',
    name: 'Archer Turret',
    kind: 'tower',
    icon: '🏹',
    cost: 50,
    meshKey: 'tower_archer',
    placeOn: 'grass',
    blurb: 'Fast single-target arrows. Needs wood for ammo.',
    range: 3.2,
    damage: 8,
    fireRate: 1.4,
    projectile: 'proj_arrow',
    ammoType: 'wood',
    ammoPerShot: 1,
    startAmmo: 20,
    maxAmmo: 20,
    upgrades: [
      { cost: 45, desc: 'Sharper bolts, faster draw', damage: 6, fireRate: 0.3, maxAmmo: 10 },
      { cost: 95, desc: 'Longbow: more damage & reach', damage: 9, range: 0.5, fireRate: 0.4, maxAmmo: 15 },
    ],
  },
  {
    id: 'cannon',
    name: 'Heavy Cannon',
    kind: 'tower',
    icon: '💣',
    cost: 80,
    meshKey: 'tower_cannon',
    placeOn: 'grass',
    blurb: 'Slow splash damage. Needs ore for cannonballs.',
    range: 2.6,
    damage: 26,
    fireRate: 0.5,
    projectile: 'proj_cannonball',
    splash: 1.3,
    ammoType: 'ore',
    ammoPerShot: 1,
    startAmmo: 8,
    maxAmmo: 8,
    upgrades: [
      { cost: 80, desc: 'Bigger shells, wider blast', damage: 16, splash: 0.3, maxAmmo: 4 },
      { cost: 160, desc: 'Siege mortar: devastating', damage: 30, range: 0.5, splash: 0.4, maxAmmo: 6 },
    ],
  },
  {
    id: 'harvester',
    name: 'Gold Harvester',
    kind: 'tower',
    icon: '⛏️',
    cost: 45,
    meshKey: 'tower_harvester',
    placeOn: 'grass',
    blurb: 'Generates passive gold over time.',
    resource: 'gold',
    harvestRate: 1.5,
    upgrades: [
      { cost: 55, desc: '+1.5 gold / sec', harvestRate: 1.5 },
      { cost: 110, desc: '+2.5 gold / sec', harvestRate: 2.5 },
    ],
  },
  {
    id: 'lumbermill',
    name: 'Lumber Mill',
    kind: 'tower',
    icon: '🪓',
    cost: 40,
    meshKey: 'tower_lumbermill',
    placeOn: 'grass',
    blurb: 'Generates passive wood — feeds Archer Turret ammo.',
    resource: 'wood',
    harvestRate: 1.2,
    upgrades: [
      { cost: 50, desc: '+1.2 wood / sec', harvestRate: 1.2 },
      { cost: 100, desc: '+2 wood / sec', harvestRate: 2 },
    ],
  },
  {
    id: 'quarry',
    name: 'Ore Quarry',
    kind: 'tower',
    icon: '🪨',
    cost: 55,
    meshKey: 'tower_quarry',
    placeOn: 'grass',
    blurb: 'Generates passive ore — feeds Heavy Cannon ammo.',
    resource: 'ore',
    harvestRate: 0.9,
    upgrades: [
      { cost: 65, desc: '+0.9 ore / sec', harvestRate: 0.9 },
      { cost: 130, desc: '+1.5 ore / sec', harvestRate: 1.5 },
    ],
  },
  {
    id: 'frost',
    name: 'Frost Trap',
    kind: 'trap',
    icon: '❄️',
    cost: 30,
    meshKey: 'trap_frost',
    placeOn: 'path',
    blurb: 'Chills enemies in range, slowing them.',
    slow: 0.5,
    slowDuration: 2.5,
    trapCooldown: 4,
    upgrades: [
      { cost: 40, desc: 'Deeper, longer chill', slow: -0.15, slowDuration: 1 },
      { cost: 85, desc: 'Blizzard: wider & quicker', slow: -0.1, effectRadius: 0.6, trapCooldown: -1 },
    ],
  },
  {
    id: 'spike',
    name: 'Spike Trap',
    kind: 'trap',
    icon: '🔻',
    cost: 25,
    meshKey: 'trap_spike',
    placeOn: 'path',
    blurb: 'Burst damage to everything on the tile.',
    damage: 20,
    trapCooldown: 3,
    upgrades: [
      { cost: 35, desc: 'Sharper spikes', damage: 18 },
      { cost: 75, desc: 'Impaler: faster & deadlier', damage: 32, trapCooldown: -1 },
    ],
  },
];

export const BUILDABLE_MAP: Record<string, BuildableDef> = Object.fromEntries(
  BUILDABLES.map((b) => [b.id, b]),
);
