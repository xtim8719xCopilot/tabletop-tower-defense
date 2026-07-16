/** Enemy archetypes. Combat/pathing tuning lives here so Waves.ts just references ids. */

export interface EnemyDef {
  id: string;
  name: string;
  meshKey: string;
  hp: number;
  speed: number; // world units per second
  reward: number; // gold dropped on death
  coreDamage: number; // HP removed from the core if it reaches the keep
  flying: boolean;
  scale?: number; // visual scale multiplier (default 1)
  tint?: number; // multiplies the mesh's colours — recolours a shared mesh into a variant
}

export const ENEMIES: Record<string, EnemyDef> = {
  // Fast, fragile foot soldier — the bread-and-butter swarm.
  goblin: { id: 'goblin', name: 'Goblin', meshKey: 'enemy_goblin', hp: 26, speed: 2.1, reward: 6, coreDamage: 1, flying: false },
  // Skittering beetle — even faster and cheaper, but dies to a stiff breeze. Overwhelms by numbers.
  sprite: { id: 'sprite', name: 'Cave Sprite', meshKey: 'enemy_sprite', hp: 15, speed: 3.0, reward: 5, coreDamage: 1, flying: false, scale: 0.85 },
  // Mechanical flyer — needs towers with reach; ignores ground traps.
  drone: { id: 'drone', name: 'Mechanical Drone', meshKey: 'enemy_drone', hp: 50, speed: 1.75, reward: 11, coreDamage: 2, flying: true },
  // Fast spectral flyer — quicker than the drone and hits harder. Anti-air had better keep up.
  wraith: { id: 'wraith', name: 'Wraith', meshKey: 'enemy_wraith', hp: 74, speed: 2.35, reward: 16, coreDamage: 2, flying: true },
  // Mid-weight bruiser — a wall of muscle between goblin and golem. Soaks single-target fire.
  brute: { id: 'brute', name: 'Ogre Brute', meshKey: 'enemy_brute', hp: 105, speed: 1.15, reward: 19, coreDamage: 2, flying: false, scale: 1.12 },
  // Heavy tank — slow, punishing, and a real gold sink to bring down.
  golem: { id: 'golem', name: 'Orc Golem', meshKey: 'enemy_golem', hp: 175, speed: 0.85, reward: 24, coreDamage: 3, flying: false },
  // Armoured mini-boss — a steel-plated golem. Headlines later battlefields.
  juggernaut: { id: 'juggernaut', name: 'Juggernaut', meshKey: 'enemy_golem', hp: 460, speed: 0.72, reward: 60, coreDamage: 4, flying: false, scale: 1.42, tint: 0x8a93a6 },
  // The boss: a colossal warlord. A wall of HP for the map finales.
  warlord: { id: 'warlord', name: 'Orc Warlord', meshKey: 'enemy_golem', hp: 1200, speed: 0.7, reward: 150, coreDamage: 6, flying: false, scale: 1.85, tint: 0xd6884a },
};
