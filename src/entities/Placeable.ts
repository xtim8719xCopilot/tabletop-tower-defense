import type * as THREE from 'three';
import type { BuildableDef } from '../config/Buildables';

/**
 * Placeable — the common surface a placed tower or trap exposes so the selection / upgrade UI can
 * treat them uniformly.
 */
export interface Placeable {
  readonly object: THREE.Object3D;
  readonly def: BuildableDef;
  readonly col: number;
  readonly row: number;

  level: number;
  readonly maxLevel: number;
  /** Cost of the next upgrade, or null if already at max level. */
  readonly upgradeCost: number | null;
  /** Description of the next upgrade, or null if maxed. */
  readonly upgradeDesc: string | null;
  /** Gold returned when sold. */
  readonly sellValue: number;
  /** Ongoing passive gold rate this contributes (harvesters), else 0. */
  readonly passiveContribution: number;
  /** Radius to draw for the selection ring. */
  readonly selectionRadius: number;

  /** One-line current stats for the panel. */
  statsText(): string;
  /** Apply the next upgrade; returns the change to passive gold rate (harvester), else 0. */
  upgrade(): number;
}
