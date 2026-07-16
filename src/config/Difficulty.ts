/**
 * Difficulty — the three trials the player chooses from on the title screen. Each scales the
 * levers that matter for survival: how much punishment the keep can take (coreHp), the opening war
 * chest (startingGold), how tough enemies are (enemyHpMul, multiplied on top of the per-round HP
 * scaling), how fast they close the distance (enemySpeedMul), and how generous the gold drops are
 * (rewardMul). Everything is endless, so these mostly change how quickly the pressure ramps.
 */

export type DifficultyId = 'easy' | 'medium' | 'hard';

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  blurb: string;
  coreHp: number;
  startingGold: number;
  enemyHpMul: number;
  enemySpeedMul: number;
  rewardMul: number;
}

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'easy',
    name: 'Squire',
    blurb: 'A sturdy keep and a full purse. Learn the ropes.',
    coreHp: 25,
    startingGold: 100,
    enemyHpMul: 0.8,
    enemySpeedMul: 0.5, // 50% slower
    rewardMul: 1.2,
  },
  {
    id: 'medium',
    name: 'Knight',
    blurb: 'A fair fight. The board as it was meant to be played.',
    coreHp: 20,
    startingGold: 75,
    enemyHpMul: 1.0,
    enemySpeedMul: 0.7, // 30% slower
    rewardMul: 1.0,
  },
  {
    id: 'hard',
    name: 'Warlord',
    blurb: 'A brittle keep, lean coffers, and enemies that do not die easily.',
    coreHp: 14,
    startingGold: 55,
    enemyHpMul: 1.4,
    enemySpeedMul: 1.0, // full speed
    rewardMul: 0.85,
  },
];

export const DEFAULT_DIFFICULTY: DifficultyId = 'medium';

export const DIFFICULTY_MAP: Record<string, DifficultyDef> = Object.fromEntries(
  DIFFICULTIES.map((d) => [d.id, d]),
);

export function difficultyById(id: string): DifficultyDef {
  return DIFFICULTY_MAP[id] ?? DIFFICULTY_MAP[DEFAULT_DIFFICULTY];
}
