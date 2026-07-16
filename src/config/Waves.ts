/**
 * Waves — the spawn schedule for each round. A wave is a set of groups, each of which emits
 * `count` enemies of a type every `interval` seconds after an initial `delay`. On top of the
 * authored composition, enemy HP scales up continuously with the global round (see hpScale), so
 * later rounds stay threatening.
 *
 * A fresh procedural battlefield is forged every round now, so there's no persistent "map" to key
 * difficulty off. The first WAVE_CYCLE rounds are hand-authored below to introduce each archetype
 * at a good pace and climax on a boss; after that, generateWave() composes waves on the fly. Its
 * enemy-mix pattern cycles every WAVE_CYCLE rounds (light swarm building to a boss) purely for
 * variety — the actual difficulty (HP + enemy counts) is driven by the true, ever-increasing global
 * round number and never resets, so the game escalates endlessly.
 */

export interface WaveGroup {
  enemy: string;
  count: number;
  interval: number; // seconds between spawns in this group
  delay: number; // seconds before this group starts
}

export interface WaveDef {
  groups: WaveGroup[];
}

/** Length of the enemy-mix pattern (light swarm → boss) that generateWave() cycles through for variety. */
const WAVE_CYCLE = 10;

/**
 * Enemy headcount multiplier applied to every group's `count` (composition, HP, and each group's
 * own authored interval/delay are untouched) — supersedes an earlier approach that stretched the
 * spawn cadence 5x to make rounds last longer. That made waves 5x longer but just as sparse (the
 * same handful of enemies trickling in slower); this instead spawns 5x as many enemies at each
 * wave's original cadence, so a now-longer round (every map forges fresh each round) stays full and
 * busy rather than empty, and the extra headcount is itself what stretches the wave's duration.
 */
const ENEMY_COUNT_MULT = 5;

export const WAVES: WaveDef[] = [
  // 1 — a gentle trickle of goblins.
  { groups: [{ enemy: 'goblin', count: 8, interval: 0.8, delay: 0.4 }] },
  // 2 — goblins, now with a skittering sprite pack.
  {
    groups: [
      { enemy: 'goblin', count: 10, interval: 0.6, delay: 0 },
      { enemy: 'sprite', count: 8, interval: 0.35, delay: 2 },
    ],
  },
  // 3 — the first drones (bring reach).
  {
    groups: [
      { enemy: 'goblin', count: 10, interval: 0.55, delay: 0 },
      { enemy: 'drone', count: 6, interval: 0.7, delay: 1.5 },
    ],
  },
  // 4 — an ogre brute lumbers in behind a sprite swarm.
  {
    groups: [
      { enemy: 'sprite', count: 16, interval: 0.3, delay: 0 },
      { enemy: 'brute', count: 3, interval: 2.4, delay: 1.5 },
    ],
  },
  // 5 — the first golems, screened by goblins.
  {
    groups: [
      { enemy: 'goblin', count: 14, interval: 0.5, delay: 0 },
      { enemy: 'golem', count: 3, interval: 2.5, delay: 1.5 },
    ],
  },
  // 6 — a fast aerial strike: drones and the first wraiths.
  {
    groups: [
      { enemy: 'drone', count: 10, interval: 0.6, delay: 0 },
      { enemy: 'wraith', count: 4, interval: 1.2, delay: 2 },
    ],
  },
  // 7 — a brute-and-golem armour push behind a goblin screen.
  {
    groups: [
      { enemy: 'goblin', count: 16, interval: 0.45, delay: 0 },
      { enemy: 'brute', count: 4, interval: 1.8, delay: 1 },
      { enemy: 'golem', count: 3, interval: 2.4, delay: 3 },
    ],
  },
  // 8 — heavy air: wraiths lead the drones.
  {
    groups: [
      { enemy: 'wraith', count: 7, interval: 1, delay: 0 },
      { enemy: 'drone', count: 12, interval: 0.55, delay: 1.5 },
      { enemy: 'sprite', count: 14, interval: 0.3, delay: 3 },
    ],
  },
  // 9 — everything at once, staggered. The armoured Juggernaut appears.
  {
    groups: [
      { enemy: 'goblin', count: 18, interval: 0.4, delay: 0 },
      { enemy: 'brute', count: 5, interval: 1.6, delay: 1 },
      { enemy: 'wraith', count: 6, interval: 1, delay: 2 },
      { enemy: 'juggernaut', count: 1, interval: 1, delay: 4 },
    ],
  },
  // 10 — the Warlord and his host. Survive to march on the next battlefield.
  {
    groups: [
      { enemy: 'warlord', count: 1, interval: 1, delay: 0 },
      { enemy: 'sprite', count: 20, interval: 0.3, delay: 1 },
      { enemy: 'golem', count: 5, interval: 2, delay: 3 },
      { enemy: 'drone', count: 12, interval: 0.55, delay: 5 },
      { enemy: 'juggernaut', count: 2, interval: 3, delay: 8 },
    ],
  },
];

/** Deterministic PRNG so a given round always composes the same wave. */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clampCount = (n: number, max: number): number => Math.max(1, Math.min(max, Math.round(n)));

/**
 * Compose a wave for a global round. `tier` (1..WAVE_CYCLE) picks where in the light-swarm→boss
 * pattern this round sits, purely for enemy-mix variety; `round` (the true, ever-increasing round
 * number) scales counts and boss size upward so the game keeps getting busier the longer you
 * survive, with no reset.
 */
export function generateWave(tier: number, round: number): WaveDef {
  const r = Math.max(1, Math.min(WAVE_CYCLE, tier));
  const rng = mulberry32(((r * 73856093) ^ (round * 19349663)) >>> 0);
  const intensity = 1 + (round - 1) * 0.02;
  const cc = (n: number, max: number): number => clampCount(n * intensity, max);
  const groups: WaveGroup[] = [];

  // A ground swarm every round, growing through the pattern.
  groups.push({ enemy: rng() < 0.5 ? 'sprite' : 'goblin', count: cc(6 + r * 2, 40), interval: 0.38, delay: 0 });

  // Air wing from mid-pattern on.
  if (r >= 3) groups.push({ enemy: rng() < 0.5 ? 'wraith' : 'drone', count: cc(2 + r, 18), interval: 0.6, delay: 1.2 });

  // Bruisers.
  if (r >= 4) groups.push({ enemy: 'brute', count: cc((r - 2) * 0.7, 12), interval: 1.5, delay: 2 });

  // Heavy armour late in the pattern.
  if (r >= 5) groups.push({ enemy: 'golem', count: cc((r - 3) * 0.5, 10), interval: 2, delay: 3 });

  if (r >= WAVE_CYCLE) {
    // Pattern finale: a boss (bigger the deeper you are) with an armoured escort.
    groups.push({ enemy: 'warlord', count: clampCount(1 + round * 0.05, 4), interval: 4, delay: 3 });
    groups.push({ enemy: 'juggernaut', count: clampCount(1 + round * 0.06, 6), interval: 2.5, delay: 6 });
  } else if (r === 5) {
    // Mid-pattern armoured spike.
    groups.push({ enemy: 'juggernaut', count: clampCount(1 + round * 0.04, 3), interval: 2, delay: 3 });
  }

  return { groups };
}

/** Scale up a wave's enemy headcount by ENEMY_COUNT_MULT — same composition, cadence, and HP scaling. */
function bulked(def: WaveDef): WaveDef {
  return { groups: def.groups.map((g) => ({ ...g, count: Math.round(g.count * ENEMY_COUNT_MULT) })) };
}

/** The wave for a round: the hand-authored campaign for the first WAVE_CYCLE rounds, procedural after. */
export function waveFor(round: number): WaveDef {
  const def = round <= WAVES.length ? WAVES[round - 1] : generateWave(((round - 1) % WAVE_CYCLE) + 1, round);
  return bulked(def);
}

/**
 * Enemy HP multiplier for the global round — grows continuously and without bound, never resetting,
 * so a fresh procedural battlefield each round still keeps escalating in difficulty over time.
 */
export function hpScale(round: number): number {
  return 1 + (round - 1) * 0.09;
}
