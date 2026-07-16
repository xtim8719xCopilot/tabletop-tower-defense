import * as THREE from 'three';
import { type BuildableDef, SELL_RATIO } from '../config/Buildables';
import { COLORS } from '../config/GameConfig';
import type { CombatContext } from './Tower';
import type { Enemy } from './Enemy';
import type { Placeable } from './Placeable';

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export enum TrapState {
  Set = 'set',
  Triggered = 'triggered',
  Resetting = 'resetting',
}

const TRIGGER_RADIUS = 0.6; // an enemy stepping onto the trap tile
const TRIGGERED_TIME = 0.25;

/**
 * Trap — a floor trap with live, upgradeable stats. It arms, waits for an enemy to step onto its
 * tile, then triggers (spike = burst damage, frost = slow), before cooling down and re-arming. The
 * `Spikes` node rises on trigger and retracts on reset.
 */
export class Trap implements Placeable {
  readonly object: THREE.Object3D;
  readonly def: BuildableDef;
  readonly col: number;
  readonly row: number;

  // Live stats.
  private damage: number;
  private slow: number;
  private slowDuration: number;
  private trapCooldown: number;
  private effectRadius: number;

  level = 1;
  private spent: number;

  private readonly spikes: THREE.Object3D | null;
  private readonly glow: THREE.MeshStandardMaterial | null;
  private readonly baseGlow: number;

  private state: TrapState = TrapState.Set;
  private inT = 0;
  private scaleTarget = 1;
  private stateT = 0;
  private raise = 0;

  constructor(def: BuildableDef, object: THREE.Object3D, col: number, row: number) {
    this.def = def;
    this.object = object;
    this.col = col;
    this.row = row;
    this.damage = def.damage ?? 0;
    this.slow = def.slow ?? 0.5;
    this.slowDuration = def.slowDuration ?? 2.5;
    this.trapCooldown = def.trapCooldown ?? 3;
    this.effectRadius = def.id === 'frost' ? 1.7 : 0.75;
    this.spent = def.cost;
    this.object.scale.setScalar(0.001);
    this.spikes = object.getObjectByName('Spikes') ?? null;
    const rune = object.getObjectByName('Rune') as THREE.Mesh | undefined;
    const mat = rune && rune.isMesh ? (rune.material as THREE.MeshStandardMaterial) : null;
    this.glow = mat && mat.isMeshStandardMaterial ? mat : null;
    this.baseGlow = this.glow ? this.glow.emissiveIntensity : 0;
    if (this.spikes) this.spikes.scale.y = 0.25;
  }

  get currentState(): TrapState {
    return this.state;
  }

  // --- Placeable ---------------------------------------------------------------

  get maxLevel(): number {
    return this.def.upgrades.length + 1;
  }

  get upgradeCost(): number | null {
    const up = this.def.upgrades[this.level - 1];
    return up ? up.cost : null;
  }

  get upgradeDesc(): string | null {
    const up = this.def.upgrades[this.level - 1];
    return up ? up.desc : null;
  }

  get sellValue(): number {
    return Math.floor(this.spent * SELL_RATIO);
  }

  get passiveContribution(): number {
    return 0;
  }

  get selectionRadius(): number {
    return this.effectRadius;
  }

  statsText(): string {
    if (this.def.id === 'frost') {
      return `Lv ${this.level} · slow ${Math.round((1 - this.slow) * 100)}% ${this.slowDuration.toFixed(1)}s · r${this.effectRadius.toFixed(1)}`;
    }
    return `Lv ${this.level} · ⚔${this.damage} · every ${this.trapCooldown.toFixed(1)}s`;
  }

  upgrade(): number {
    const up = this.def.upgrades[this.level - 1];
    if (!up) return 0;
    this.damage += up.damage ?? 0;
    this.slow = Math.max(0.1, this.slow + (up.slow ?? 0));
    this.slowDuration += up.slowDuration ?? 0;
    this.trapCooldown = Math.max(0.5, this.trapCooldown + (up.trapCooldown ?? 0));
    this.effectRadius += up.effectRadius ?? 0;
    this.spent += up.cost;
    this.level += 1;
    this.scaleTarget = 1 + (this.level - 1) * 0.1;
    this.inT = Math.min(this.inT, 0.55);
    return 0;
  }

  // --- Update / combat ---------------------------------------------------------

  update(dt: number, elapsed: number): void {
    if (this.inT < 1) {
      this.inT = Math.min(this.inT + dt / 0.3, 1);
      this.object.scale.setScalar(Math.max(0.001, easeOutBack(this.inT) * this.scaleTarget));
    }
    if (this.glow) {
      const boost = this.state === TrapState.Triggered ? 1.6 : 0;
      this.glow.emissiveIntensity = this.baseGlow + boost + Math.sin(elapsed * 3) * 0.2;
    }
    const targetRaise = this.state === TrapState.Triggered ? 1 : 0;
    this.raise += (targetRaise - this.raise) * Math.min(1, dt * 14);
    if (this.spikes) this.spikes.scale.y = 0.25 + this.raise * 1.15;
  }

  combat(dt: number, ctx: CombatContext): void {
    this.stateT += dt;
    switch (this.state) {
      case TrapState.Set:
        if (this.enemyOnTile(ctx.enemies)) this.trigger(ctx);
        break;
      case TrapState.Triggered:
        if (this.stateT >= TRIGGERED_TIME) this.enter(TrapState.Resetting);
        break;
      case TrapState.Resetting:
        if (this.stateT >= this.trapCooldown) this.enter(TrapState.Set);
        break;
    }
  }

  private trigger(ctx: CombatContext): void {
    const pos = this.object.position;
    for (const e of ctx.enemies) {
      if (e.dead) continue;
      if (e.position.distanceTo(pos) > this.effectRadius) continue;
      if (this.def.id === 'frost') {
        e.applySlow(this.slow, this.slowDuration);
      } else {
        e.damage(this.damage);
      }
    }
    const color = this.def.id === 'frost' ? COLORS.iceGlow : COLORS.spark;
    ctx.effects.burst(new THREE.Vector3(pos.x, pos.y + 0.2, pos.z), color, 10, { speed: 2.6, life: 0.45, size: 0.24 });
    ctx.audio.play(this.def.id === 'frost' ? 'frost' : 'spike');
    this.enter(TrapState.Triggered);
  }

  private enter(state: TrapState): void {
    this.state = state;
    this.stateT = 0;
  }

  private enemyOnTile(enemies: Enemy[]): boolean {
    const pos = this.object.position;
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.position.x - pos.x;
      const dz = e.position.z - pos.z;
      if (dx * dx + dz * dz <= TRIGGER_RADIUS * TRIGGER_RADIUS) return true;
    }
    return false;
  }
}
