import * as THREE from 'three';
import { type BuildableDef, SELL_RATIO } from '../config/Buildables';
import { AMMO, COLORS } from '../config/GameConfig';
import type { MaterialsManager } from '../systems/MaterialsManager';
import type { ProjectileSystem } from '../systems/ProjectileSystem';
import type { Effects } from '../effects/Effects';
import type { AudioManager } from '../core/AudioManager';
import type { Enemy } from './Enemy';
import type { Placeable } from './Placeable';

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export interface CombatContext {
  enemies: Enemy[];
  projectiles: ProjectileSystem;
  effects: Effects;
  audio: AudioManager;
}

let ammoTexture: THREE.Texture | null = null;
function getAmmoTexture(): THREE.Texture {
  if (ammoTexture) return ammoTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(30,18,10,0.85)';
  ctx.beginPath();
  ctx.roundRect(8, 34, 112, 60, 16);
  ctx.fill();
  ctx.fillStyle = '#f0c040';
  ctx.font = 'bold 30px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('◈', 40, 64);
  ctx.strokeStyle = '#e0424d';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(40, 64, 26, 0, Math.PI * 2);
  ctx.moveTo(22, 46);
  ctx.lineTo(58, 82);
  ctx.stroke();
  ctx.fillStyle = '#ffdca0';
  ctx.font = 'bold 20px Trebuchet MS, sans-serif';
  ctx.fillText('AMMO', 86, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  ammoTexture = tex;
  return tex;
}

/**
 * Tower — a placed defensive structure with live, upgradeable stats. It handles placement pop-in
 * and idle motion, and (during a wave) targets the nearest enemy in range, aims its turret/barrel,
 * and fires at its fire rate. Upgrading applies additive stat deltas and grows the tower slightly.
 *
 * Ammo towers (archer/cannon) hold a local magazine (`ammo`, capped at `maxAmmo`) that continuously
 * tops up from the matching shared material stockpile (see `resupply`) and drains a shot's worth
 * each time it fires; empty it and the tower stops firing until more material arrives. Collector
 * towers (harvester/lumber mill/quarry) instead expose `passiveContribution` for Game.ts to route
 * into the right pool (gold/wood/ore) via `def.resource`.
 */
export class Tower implements Placeable {
  readonly object: THREE.Object3D;
  readonly def: BuildableDef;
  readonly col: number;
  readonly row: number;

  // Live stats (start from the def, mutated by upgrades).
  private damage: number;
  private range: number;
  private fireRate: number;
  private splash: number;
  private harvestRate: number;

  // Local ammo magazine (archer/cannon only — ammoType is null for everything else).
  private readonly ammoType: 'wood' | 'ore' | null;
  private readonly ammoPerShot: number;
  private ammo: number;
  private maxAmmo: number;

  level = 1;
  private spent: number;

  private readonly turret: THREE.Object3D | null;
  private readonly barrel: THREE.Object3D | null;
  private readonly drill: THREE.Object3D | null;
  private readonly muzzleHeight: number;

  private inT = 0;
  private scaleTarget = 1;
  private fireCd = 0;
  private aimYaw = 0;
  private hasTarget = false;
  private ammoIcon: THREE.Sprite | null = null;

  constructor(def: BuildableDef, object: THREE.Object3D, col: number, row: number) {
    this.def = def;
    this.object = object;
    this.col = col;
    this.row = row;
    this.damage = def.damage ?? 0;
    this.range = def.range ?? 0;
    this.fireRate = def.fireRate ?? 1;
    this.splash = def.splash ?? 0;
    this.harvestRate = def.harvestRate ?? 0;
    this.ammoType = def.ammoType ?? null;
    this.ammoPerShot = def.ammoPerShot ?? 1;
    this.maxAmmo = def.maxAmmo ?? 0;
    this.ammo = Math.min(this.maxAmmo, def.startAmmo ?? 0);
    this.spent = def.cost;
    this.object.scale.setScalar(0.001);
    this.turret = object.getObjectByName('Turret') ?? null;
    this.barrel = object.getObjectByName('Barrel') ?? null;
    this.drill = object.getObjectByName('Drill') ?? null;
    this.muzzleHeight = def.id === 'cannon' ? 0.6 : 1.12;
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
    return this.def.resource ? this.harvestRate : 0;
  }

  /** Local magazine snapshot (verification / world-UI helper). Null ammoType = no magazine. */
  get ammoState(): { ammo: number; maxAmmo: number; ammoType: 'wood' | 'ore' | null } {
    return { ammo: this.ammo, maxAmmo: this.maxAmmo, ammoType: this.ammoType };
  }

  get selectionRadius(): number {
    return this.range > 0 ? this.range : 0.7;
  }

  statsText(): string {
    if (this.def.resource) {
      const icon = this.def.resource === 'gold' ? 'gold' : this.def.resource;
      return `Lv ${this.level} · +${this.harvestRate.toFixed(1)} ${icon}/s`;
    }
    const ammo = this.ammoType ? ` · ${this.ammoType === 'wood' ? '🪵' : '🪨'}${Math.floor(this.ammo)}/${this.maxAmmo}` : '';
    return `Lv ${this.level} · ⚔${this.damage} · ◎${this.range.toFixed(1)} · ${this.fireRate.toFixed(1)}/s${ammo}`;
  }

  upgrade(): number {
    const up = this.def.upgrades[this.level - 1];
    if (!up) return 0;
    this.damage += up.damage ?? 0;
    this.range += up.range ?? 0;
    this.fireRate += up.fireRate ?? 0;
    this.splash += up.splash ?? 0;
    this.maxAmmo += up.maxAmmo ?? 0;
    const harvestDelta = up.harvestRate ?? 0;
    this.harvestRate += harvestDelta;
    this.spent += up.cost;
    this.level += 1;
    this.scaleTarget = 1 + (this.level - 1) * 0.12;
    this.inT = Math.min(this.inT, 0.55); // replay a small grow-pop
    return harvestDelta;
  }

  // --- Update / combat ---------------------------------------------------------

  update(dt: number, elapsed: number, materials: MaterialsManager): void {
    if (this.inT < 1) {
      this.inT = Math.min(this.inT + dt / 0.3, 1);
      this.object.scale.setScalar(Math.max(0.001, easeOutBack(this.inT) * this.scaleTarget));
    }
    if (this.drill) this.drill.rotation.y += dt * 3.2;
    if (!this.hasTarget && this.turret) this.turret.rotation.y = Math.sin(elapsed * 0.6 + this.col * 0.7) * 0.3;
    this.resupply(dt, materials);
  }

  /** Draw from the shared material stockpile to top up the local magazine, at all times (not just combat). */
  private resupply(dt: number, materials: MaterialsManager): void {
    if (!this.ammoType || this.ammo >= this.maxAmmo) return;
    const ratePerSec = this.maxAmmo / AMMO.refillSeconds;
    const want = Math.min(this.maxAmmo - this.ammo, ratePerSec * dt);
    if (want <= 0) return;
    this.ammo += materials.spendUpTo(this.ammoType, want);
  }

  combat(dt: number, ctx: CombatContext): void {
    this.fireCd -= dt;
    if (this.def.kind !== 'tower' || !this.def.projectile || this.range <= 0) {
      this.setAmmoIcon(false);
      this.hasTarget = false;
      return;
    }

    const target = this.findTarget(ctx.enemies);
    this.hasTarget = !!target;
    if (!target) {
      this.setAmmoIcon(false);
      return;
    }

    this.aimAt(target);
    if (this.fireCd > 0) return;

    if (this.ammoType && this.ammo < this.ammoPerShot) {
      this.setAmmoIcon(true);
      return;
    }
    this.setAmmoIcon(false);
    if (this.ammoType) this.ammo -= this.ammoPerShot;

    const projKey = this.def.projectile;
    const origin = this.muzzleWorld();
    const impact = projKey === 'proj_ice_shard' ? COLORS.iceGlow : COLORS.spark;
    ctx.projectiles.spawn(projKey, origin, target, this.damage, this.splash, impact);
    const muzzleColor = projKey === 'proj_ice_shard' ? COLORS.iceGlow : COLORS.arrowGlow;
    ctx.effects.flash(origin, muzzleColor, 0.45, 0.12);
    ctx.audio.play(this.def.id === 'cannon' ? 'cannon' : 'archer');
    this.fireCd = 1 / this.fireRate;
  }

  private findTarget(enemies: Enemy[]): Enemy | null {
    let best: Enemy | null = null;
    let bestD = this.range * this.range;
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.position.x - this.object.position.x;
      const dz = e.position.z - this.object.position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= bestD) {
        bestD = d2;
        best = e;
      }
    }
    return best;
  }

  private aimAt(target: Enemy): void {
    const dx = target.position.x - this.object.position.x;
    const dz = target.position.z - this.object.position.z;
    this.aimYaw = Math.atan2(dx, dz);
    if (this.turret) this.turret.rotation.y = this.aimYaw;
    if (this.barrel) this.barrel.rotation.set(-0.3, this.aimYaw, 0);
  }

  private muzzleWorld(): THREE.Vector3 {
    const fwd = new THREE.Vector3(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw));
    return this.object.position
      .clone()
      .add(new THREE.Vector3(0, this.muzzleHeight, 0))
      .addScaledVector(fwd, 0.35);
  }

  private setAmmoIcon(on: boolean): void {
    if (on && !this.ammoIcon) {
      const mat = new THREE.SpriteMaterial({ map: getAmmoTexture(), transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(0.9, 0.45, 1);
      sprite.position.set(0, 1.75, 0);
      sprite.renderOrder = 30;
      this.object.add(sprite);
      this.ammoIcon = sprite;
    }
    if (this.ammoIcon) this.ammoIcon.visible = on;
  }
}
